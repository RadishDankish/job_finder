const express = require('express');
const router = express.Router();
const axios = require('axios');
const cheerio = require('cheerio');
const Job = require('../models/Job');
const Application = require('../models/Application');
const Company = require('../models/Company');
const Profile = require('../models/Profile');
const { parseJdTextOrHtml } = require('../services/skillDictionary');

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36';

async function saveExtractedAndMaybeTrack(extracted, { addToTracker = false, stage = 'Wishlist', priority, source = 'Smart JD Importer' } = {}) {
  const companyDoc = await Company.findOne({
    name: { $regex: `^${extracted.company.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
  }).lean();

  const ctcBand =
    extracted.ctcBand !== 'Other'
      ? extracted.ctcBand
      : companyDoc?.ctcBand || 'Other';

  const jobDoc = await Job.findOneAndUpdate(
    { stableId: extracted.stableId },
    {
      $set: {
        title: extracted.title,
        company: companyDoc ? companyDoc.name : extracted.company,
        companyId: companyDoc ? companyDoc._id : null,
        url: extracted.url,
        location: extracted.location,
        workMode: extracted.workMode,
        roleType: extracted.roleType,
        ctcBand,
        approxCtcLPA: extracted.approxCtcLPA || companyDoc?.approxCtcLPA || null,
        compensationText: extracted.compensationText,
        platform: extracted.platform,
        lastSeen: new Date(),
        description: extracted.description,
        matchScore: extracted.matchScore,
        matchLevel: extracted.matchLevel,
        matchedSkills: extracted.matchedSkills,
        missingSkills: extracted.missingSkills,
        eligibility: extracted.eligibility,
        matchExplanation: extracted.matchExplanation,
      },
      $setOnInsert: {
        firstSeen: new Date(),
        postedAt: new Date(),
        status: 'NEW',
        isTracked: Boolean(addToTracker),
      },
    },
    { upsert: true, new: true }
  );

  let application = null;
  if (addToTracker) {
    application = await Application.create({
      jobId: jobDoc._id,
      company: jobDoc.company,
      title: jobDoc.title,
      roleType: jobDoc.roleType,
      ctcBand: ['60+ LPA', '30-60 LPA', '20-30 LPA', 'Other'].includes(ctcBand) ? ctcBand : 'Other',
      workMode: jobDoc.workMode,
      location: jobDoc.location,
      url: jobDoc.url,
      platform: jobDoc.platform,
      source,
      stage: stage || 'Wishlist',
      priority: priority || (ctcBand === '60+ LPA' ? 'Dream' : extracted.matchScore >= 80 ? 'High' : 'Medium'),
      matchScore: extracted.matchScore,
      matchedSkills: extracted.matchedSkills,
      missingSkills: extracted.missingSkills,
      appliedAt: stage === 'Applied' ? new Date() : null,
      nextFollowUpAt: new Date(Date.now() + 3 * 24 * 3600 * 1000),
      deadlineAt: extracted.deadlineAt,
      notes: extracted.matchExplanation,
      description: extracted.description,
      internshipMeta: extracted.internshipMeta,
      fullTimeMeta: extracted.fullTimeMeta,
    });

    jobDoc.isTracked = true;
    jobDoc.applicationId = application._id;
    await jobDoc.save();
  }

  return {
    extractedJob: {
      ...extracted,
      _id: jobDoc._id,
      ctcBand,
    },
    job: jobDoc,
    application,
  };
}

// POST /api/import/url
router.post('/url', async (req, res) => {
  try {
    const {
      url,
      addToTracker = false,
      stage = 'Wishlist',
      priority,
      companyHint = '',
      titleHint = '',
    } = req.body || {};

    if (!url || !String(url).trim()) {
      return res.status(400).json({ error: 'URL is required' });
    }

    const targetUrl = String(url).trim();
    let pageText = '';
    let pageTitle = titleHint;
    let companyFromMeta = companyHint;
    let locationFromMeta = '';

    try {
      const response = await axios.get(targetUrl, {
        timeout: 12000,
        headers: { 'User-Agent': USER_AGENT },
      });
      const html = typeof response.data === 'string' ? response.data : JSON.stringify(response.data);
      const $ = cheerio.load(html);

      $('script, style, noscript, nav, footer').remove();
      const rawTitle =
        $('meta[property="og:title"]').attr('content') ||
        $('h1').first().text().trim() ||
        $('title').text().trim() ||
        '';
      const siteName = $('meta[property="og:site_name"]').attr('content') || '';
      const descMeta =
        $('meta[property="og:description"]').attr('content') ||
        $('meta[name="description"]').attr('content') ||
        '';

      if (!pageTitle && rawTitle) {
        pageTitle = rawTitle.split('|')[0].split(' - ')[0].trim();
      }
      if (!companyFromMeta && siteName) {
        companyFromMeta = siteName.trim();
      }
      pageText = `${rawTitle}\n${descMeta}\n${$('body').text().replace(/\s+/g, ' ').trim()}`;
    } catch (fetchErr) {
      // Fallback: extract tokens from URL slug when page blocks automated fetch
      const slug = targetUrl
        .replace(/https?:\/\/[^/]+\//, '')
        .replace(/[-_/]+/g, ' ');
      pageText = `${titleHint} ${companyHint} ${slug}`;
    }

    const profile = (await Profile.findOne().lean()) || {};
    const extracted = parseJdTextOrHtml({
      text: pageText,
      url: targetUrl,
      titleHint: pageTitle,
      companyHint: companyFromMeta,
      locationHint: locationFromMeta,
      profile,
    });

    const result = await saveExtractedAndMaybeTrack(extracted, {
      addToTracker: Boolean(addToTracker),
      stage,
      priority,
      source: 'URL Importer',
    });

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/import/text
router.post('/text', async (req, res) => {
  try {
    const {
      text,
      jdText,
      rawText,
      url = '',
      company = '',
      title = '',
      location = '',
      addToTracker = false,
      stage = 'Wishlist',
      priority,
    } = req.body || {};

    const content = String(text || jdText || rawText || '').trim();
    if (!content) {
      return res.status(400).json({ error: 'Job description text is required' });
    }

    const profile = (await Profile.findOne().lean()) || {};
    let companyRecord = null;
    if (company) {
      companyRecord = await Company.findOne({
        name: { $regex: `^${String(company).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
      }).lean();
    }

    const extracted = parseJdTextOrHtml({
      text: content,
      url,
      titleHint: title,
      companyHint: company,
      locationHint: location,
      profile,
      companyRecord,
    });

    const result = await saveExtractedAndMaybeTrack(extracted, {
      addToTracker: Boolean(addToTracker),
      stage,
      priority,
      source: 'JD Text Analyzer',
    });

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---- Bookmarklet Clipper (accepts JSON AND x-www-form-urlencoded) ----

function escapeHtml(s = '') {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function bookmarkletHtml({ ok = true, heading, rows = [], message = '' }) {
  const rowHtml = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 14px;color:#94a3b8;font-size:13px;white-space:nowrap;">${escapeHtml(label)}</td><td style="padding:6px 0;color:#e2e8f0;font-size:14px;font-weight:600;">${escapeHtml(value)}</td></tr>`
    )
    .join('');
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>CareerOS Clipper</title></head>
<body style="margin:0;background:#0f172a;font-family:'Segoe UI',system-ui,-apple-system,sans-serif;min-height:100vh;display:flex;align-items:center;justify-content:center;">
  <div style="background:#1e293b;border:1px solid #334155;border-radius:16px;padding:36px 40px;max-width:520px;width:92%;box-shadow:0 20px 60px rgba(0,0,0,.45);">
    <div style="font-size:40px;text-align:center;margin-bottom:10px;">${ok ? '✅' : '⚠️'}</div>
    <h1 style="margin:0 0 6px;color:#f8fafc;font-size:22px;text-align:center;">${escapeHtml(heading)}</h1>
    ${message ? `<p style="margin:0 0 18px;color:#94a3b8;font-size:13px;text-align:center;">${escapeHtml(message)}</p>` : '<div style="height:18px;"></div>'}
    ${rowHtml ? `<table style="width:100%;border-collapse:collapse;background:#0f172a;border:1px solid #334155;border-radius:10px;padding:8px;">${rowHtml}</table>` : ''}
    <div style="text-align:center;margin-top:22px;">
      <a href="http://localhost:5173" style="display:inline-block;background:linear-gradient(90deg,#22d3ee,#6366f1);color:#0f172a;font-weight:700;font-size:14px;padding:10px 22px;border-radius:8px;text-decoration:none;">Open CareerOS Dashboard →</a>
    </div>
  </div>
</body></html>`;
}

router.post('/bookmarklet', async (req, res) => {
  const isFormPost = String(req.headers['content-type'] || '')
    .toLowerCase()
    .includes('application/x-www-form-urlencoded');

  const sendHtml = (opts, status = 200) => {
    res.status(status);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(bookmarkletHtml(opts));
  };

  try {
    const body = req.body || {};
    const url = String(body.url || '').trim();
    const title = String(body.title || '').trim();
    const text = String(body.text || '').trim();
    const stage = String(body.stage || 'Wishlist').trim() || 'Wishlist';

    let addToTracker = body.addToTracker;
    if (addToTracker === undefined || addToTracker === null || addToTracker === '') {
      addToTracker = true;
    } else if (typeof addToTracker === 'string') {
      addToTracker = ['true', '1', 'yes'].includes(addToTracker.toLowerCase());
    } else {
      addToTracker = Boolean(addToTracker);
    }

    if (!url) {
      const msg = 'Bookmarklet error: page URL was empty.';
      if (isFormPost) return sendHtml({ ok: false, heading: 'Clip failed — missing URL', message: msg }, 400);
      return res.status(400).json({ error: msg });
    }

    const profile = (await Profile.findOne().lean()) || {};
    const jdText = `${title}\n${text}`.trim();
    const extracted = parseJdTextOrHtml({
      text: jdText,
      url,
      titleHint: title,
      companyHint: '',
      locationHint: '',
      profile,
    });

    const result = await saveExtractedAndMaybeTrack(extracted, {
      addToTracker,
      stage,
      source: 'Bookmarklet Clipper',
    });

    const { extractedJob, application } = result;

    if (!isFormPost) {
      return res.json({ success: true, application, extracted: extractedJob });
    }

    if (!application) {
      return sendHtml({
        ok: true,
        heading: 'Job parsed — add it to your Tracker',
        message: 'Parsed and saved to the Jobs database (addToTracker was off, so no tracker card was created).',
        rows: [
          ['Company', extractedJob.company],
          ['Title', extractedJob.title],
          ['Role Type', extractedJob.roleType],
          ['Match Score', `${extractedJob.matchScore}%`],
          ['Link', url],
        ],
      });
    }

    return sendHtml({
      ok: true,
      heading: 'Clipped to CareerOS!',
      message: 'Saved to your Tracker in stage Wishlist — follow up within 48h for best conversion.',
      rows: [
        ['Company', extractedJob.company],
        ['Title', extractedJob.title],
        ['Role Type', extractedJob.roleType],
        ['Match Score', `${extractedJob.matchScore}%`],
        ['Stage', application.stage],
      ],
    });
  } catch (err) {
    if (isFormPost) {
      return sendHtml(
        { ok: false, heading: 'Clip failed', message: err.message },
        500
      );
    }
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
