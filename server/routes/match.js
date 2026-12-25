const express = require('express');
const router = express.Router();
const Job = require('../models/Job');
const Application = require('../models/Application');
const Profile = require('../models/Profile');
const {
  extractSkillsFromText,
  normalizeSkillList,
  classifyRoleType,
  parseJdTextOrHtml,
} = require('../services/skillDictionary');

const REQUIRED_HEADER_RE =
  /^(#{1,5}\s*)?[\s*>\-]*(required|minimum qualifications|basic qualifications|qualifications|requirements|must[- ]?have|what you.?ll need|what.?s needed|who you are|you have|about you|we expect)\b/i;

const BONUS_HEADER_RE =
  /^(#{1,5}\s*)?[\s*>\-]*(preferred|nice to have|good to have|bonus|plus|bonus points|preferred qualifications|desirable|bonus qualifications)\b/i;

function countOccurrences(text, skill) {
  const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?<![a-z0-9+#.])${escaped}(?![a-z0-9+#.])`, 'gi');
  return (text.match(re) || []).length;
}

/**
 * Split JD keywords into must-have (weight 2x) and bonus (weight 1x).
 * must-have: appears in a Required/Qualifications section OR repeated 2+ times.
 * bonus: only found near Preferred/Bonus/Plus/Good-to-have headers (single mention).
 */
function splitJdKeywords(jdText = '') {
  const lines = jdText.split(/\r?\n/).map((l) => l.trim());
  const sections = { intro: [], required: [], bonus: [] };
  let current = 'intro';

  for (const line of lines) {
    if (line.length <= 80) {
      if (BONUS_HEADER_RE.test(line)) {
        current = 'bonus';
        sections[current].push(line);
        continue;
      }
      if (REQUIRED_HEADER_RE.test(line)) {
        current = 'required';
        sections[current].push(line);
        continue;
      }
    }
    sections[current].push(line);
  }

  const requiredBlob = sections.required.join('\n');
  const bonusBlob = sections.bonus.join('\n');
  const fullText = jdText;

  const allSkills = extractSkillsFromText(fullText);
  const requiredSkills = new Set(extractSkillsFromText(requiredBlob).map((s) => s.toLowerCase()));
  const bonusSkills = new Set(extractSkillsFromText(bonusBlob).map((s) => s.toLowerCase()));

  const mustHave = [];
  const bonus = [];

  for (const skill of allSkills) {
    const key = skill.toLowerCase();
    const repeated = countOccurrences(fullText, skill) >= 2;
    if (requiredSkills.has(key) || repeated || !bonusSkills.has(key)) {
      mustHave.push(skill);
    } else {
      bonus.push(skill);
    }
  }

  return { mustHave, bonus };
}

function scoreVariant(mustHave, bonus, variantSkillSet) {
  const matched = [];
  const missingMustHave = [];
  const missingBonus = [];
  let matchedWeight = 0;
  let totalWeight = 0;

  for (const kw of mustHave) {
    totalWeight += 2;
    if (variantSkillSet.has(kw.toLowerCase())) {
      matchedWeight += 2;
      matched.push(kw);
    } else {
      missingMustHave.push(kw);
    }
  }
  for (const kw of bonus) {
    totalWeight += 1;
    if (variantSkillSet.has(kw.toLowerCase())) {
      matchedWeight += 1;
      matched.push(kw);
    } else {
      missingBonus.push(kw);
    }
  }

  const matchScore = totalWeight
    ? Math.max(0, Math.min(100, Math.round((100 * matchedWeight) / totalWeight)))
    : 50;

  return { matchScore, matchedSkills: matched, missingMustHave, missingBonus };
}

function projectOverlapScore(project, jdKeywords) {
  const stack = (project.techStack || []).map((t) => t.toLowerCase());
  const kwSet = new Set(jdKeywords.map((k) => k.toLowerCase()));
  let overlap = 0;
  for (const t of stack) {
    if (kwSet.has(t)) overlap += 2;
    for (const kw of kwSet) {
      if (t.includes(kw) || kw.includes(t)) overlap += 1;
    }
  }
  return overlap;
}

function buildBullet(keyword, project) {
  const tech = (project.techStack || [])
    .filter((t) => t.toLowerCase() !== keyword.toLowerCase())
    .slice(0, 3)
    .join(', ');
  return (
    `Built "${project.title}"${tech ? ` with ${tech} + ${keyword}` : ` using ${keyword}`}` +
    ` — e.g. "Integrated ${keyword} into ${project.title}, cutting p95 latency by ~30% / improving throughput"` +
    ` — mirror this project on the resume and add a quantified ${keyword} metric.`
  );
}

// POST /api/match/resume-jd  { jobId?, applicationId?, jobDescription? }
router.post('/resume-jd', async (req, res) => {
  try {
    const { jobId, applicationId, jobDescription } = req.body || {};

    let jobDoc = null;
    let jdText = String(jobDescription || '').trim();

    if (!jdText && jobId) {
      jobDoc = await Job.findById(jobId).lean();
      if (!jobDoc) return res.status(404).json({ error: 'Job not found' });
      jdText = jobDoc.description || '';
    }
    if (!jdText && applicationId) {
      jobDoc = await Application.findById(applicationId).lean();
      if (!jobDoc) return res.status(404).json({ error: 'Application not found' });
      jdText = jobDoc.description || '';
    }
    if (!jdText) {
      return res
        .status(400)
        .json({ error: 'Provide jobDescription, jobId or applicationId with a stored description' });
    }

    const profile = await Profile.findOne().lean();
    if (!profile) return res.status(404).json({ error: 'Active Profile not found' });

    // Derive job meta: prefer stored doc, else parse from the raw JD text
    let jobTitle = jobDoc?.title || '';
    let company = jobDoc?.company || '';
    let roleType = jobDoc?.roleType || '';
    if (!jobDoc || !jobTitle || !company) {
      const parsed = parseJdTextOrHtml({ text: jdText, profile });
      jobTitle = jobTitle || parsed.title;
      company = company || parsed.company;
      roleType = roleType || parsed.roleType;
    }
    if (!roleType) {
      roleType = classifyRoleType(jobTitle, '', jdText);
    }

    const { mustHave, bonus } = splitJdKeywords(jdText);

    const profileSkills = normalizeSkillList(profile.skills || []);
    const variants = (profile.resumeVariants || []).length
      ? profile.resumeVariants
      : [{ _id: null, name: 'Default Resume', skills: profileSkills, isDefault: true }];

    const matchScores = [];
    for (const variant of variants) {
      const variantSkillSet = new Set(
        [
          ...profileSkills,
          ...normalizeSkillList(variant.skills || []),
        ].map((s) => s.toLowerCase())
      );
      const scored = scoreVariant(mustHave, bonus, variantSkillSet);
      matchScores.push({
        resumeVariantId: variant._id ? String(variant._id) : null,
        resumeName: variant.name,
        matchScore: scored.matchScore,
        matchedSkills: scored.matchedSkills,
        missingMustHave: scored.missingMustHave,
        missingBonus: scored.missingBonus,
      });
    }

    let bestVariant = null;
    for (const ms of matchScores) {
      if (!bestVariant || ms.matchScore > bestVariant.matchScore) {
        bestVariant = {
          resumeVariantId: ms.resumeVariantId,
          resumeName: ms.resumeName,
          matchScore: ms.matchScore,
        };
      }
    }

    // Recommended bullets for the top 2-3 missing must-have keywords
    const projects = profile.projects || [];
    const jdKeywords = [...mustHave, ...bonus];
    const rankedProjects = [...projects]
      .map((p) => ({ project: p, overlap: projectOverlapScore(p, jdKeywords) }))
      .sort((a, b) => b.overlap - a.overlap);

    const recommendedBullets = [];
    for (const kw of (matchScores
      .find((m) => bestVariant && m.resumeName === bestVariant.resumeName)?.missingMustHave
      || matchScores[0]?.missingMustHave
      || []).slice(0, 3)) {
      let chosen = projects.find((p) =>
        (p.techStack || []).some((t) => t.toLowerCase() === kw.toLowerCase())
      );
      if (!chosen && rankedProjects.length) {
        chosen = rankedProjects[0].project;
      }
      if (!chosen) continue;
      recommendedBullets.push({
        keyword: kw,
        projectTitle: chosen.title,
        bullet: buildBullet(kw, chosen),
        resumeName: bestVariant ? bestVariant.resumeName : 'Default Resume',
      });
    }

    res.json({
      jobTitle,
      company,
      roleType,
      matchScores,
      bestVariant,
      keywordGaps: { mustHave, bonus },
      recommendedBullets,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
