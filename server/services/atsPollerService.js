const axios = require('axios');
const cheerio = require('cheerio');
const Company = require('../models/Company');
const Job = require('../models/Job');
const Profile = require('../models/Profile');
const {
  classifyRoleType,
  classifyWorkMode,
  detectPlatformAndToken,
  scoreJobAgainstProfile,
} = require('./skillDictionary');

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) JobFinderOS-ATSPoller/2.0';

function stripHtml(html = '') {
  if (!html) return '';
  try {
    // Same result as clean_text in job-agent/src/matching/text.py: Greenhouse HTML arrives escaped
    let raw = String(html);
    for (let i = 0; i < 3 && /&(?:amp;)*lt;\/?[a-z]/i.test(raw); i++) raw = cheerio.load(raw, null, false).text();
    const lines = raw.replace(/<\/?(?:p|div|li|ul|ol|br|h[1-6]|tr|td|th|table|section)\b[^>]*>/gi, '\n$&');
    return cheerio.load(lines, null, false).text().replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  } catch (_) {
    return String(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
}

// "Hybrid" / "In-Office" / "Remote" says nothing about where: the offices list does
function greenhouseLocation(item) {
  const { resolve } = require('./jobFilter');
  const placed = (s) => { const r = resolve(s); return r.countries.size > 0 || r.macro.size > 0 || r.global; };
  const name = item.location?.name || '';
  const offices = (item.offices || []).map((o) => o.name || '');
  if (placed(name) || !offices.some(placed)) return name;
  return offices.join('; ') + (name ? ` (${name})` : '');
}

async function fetchGreenhouse(boardToken, companyName, limit = 60) {
  const url = `https://boards-api.greenhouse.io/v1/boards/${boardToken}/jobs?content=true`;
  const { data } = await axios.get(url, {
    timeout: 15000,
    headers: { 'User-Agent': USER_AGENT },
  });
  const list = Array.isArray(data?.jobs) ? data.jobs : [];
  return list.map((item) => ({
    externalId: String(item.id),
    title: item.title || '',
    url: item.absolute_url || `https://boards.greenhouse.io/${boardToken}/jobs/${item.id}`,
    location: greenhouseLocation(item),
    description: stripHtml(item.content || ''),
    postedAt: new Date(item.first_published || item.updated_at || Date.now()),
    platform: 'greenhouse',
    company: companyName,
  }));
}

async function fetchLever(boardToken, companyName, limit = 60) {
  const url = `https://api.lever.co/v0/postings/${boardToken}?mode=json`;
  const { data } = await axios.get(url, {
    timeout: 15000,
    headers: { 'User-Agent': USER_AGENT },
  });
  const list = Array.isArray(data) ? data : [];
  return list.map((item) => ({
    externalId: String(item.id),
    title: item.text || '',
    url: item.hostedUrl || item.applyUrl || `https://jobs.lever.co/${boardToken}/${item.id}`,
    location: [
      (item.categories?.allLocations || [item.categories?.location]).filter(Boolean).join('; '),
      item.country || '',
      item.workplaceType === 'remote' ? 'Remote' : '',
    ].filter(Boolean).join(', '),
    employmentType: item.categories?.commitment || '',
    description: `${item.descriptionPlain || stripHtml(item.description || '')}\n${
      Array.isArray(item.lists)
        ? item.lists.map((l) => `${l.text}: ${stripHtml(l.content)}`).join('\n')
        : ''
    }`.trim(),
    postedAt: item.createdAt ? new Date(item.createdAt) : new Date(),
    platform: 'lever',
    company: companyName,
  }));
}

async function fetchAshby(boardToken, companyName, limit = 60) {
  const url = `https://api.ashbyhq.com/posting-api/job-board/${boardToken}?includeCompensation=true`;
  const { data } = await axios.get(url, {
    timeout: 15000,
    headers: { 'User-Agent': USER_AGENT },
  });
  const list = Array.isArray(data?.jobs) ? data.jobs : [];
  return list.filter((item) => item.isListed !== false).map((item) => ({
    externalId: String(item.id || item.jobUrl || item.title),
    title: item.title || '',
    url: item.jobUrl || item.applyUrl || `https://jobs.ashbyhq.com/${boardToken}`,
    location: [
      [item.location, ...(item.secondaryLocations || []).map((x) => x && x.location)].filter(Boolean).join('; '),
      item.address?.postalAddress?.addressCountry || '',
      item.isRemote ? 'Remote' : '',
    ].filter(Boolean).join(', '),
    employmentType: item.employmentType || '',
    compensationText: item.compensationTierSummary || '',
    description: stripHtml(item.descriptionHtml || item.descriptionPlain || ''),
    postedAt: item.publishedAt ? new Date(item.publishedAt) : new Date(),
    platform: 'ashby',
    company: companyName,
  }));
}

async function fetchSmartRecruiters(boardToken, companyName, limit = 60) {
  const url = `https://api.smartrecruiters.com/v1/companies/${boardToken}/postings?limit=100`;
  const { data } = await axios.get(url, {
    timeout: 15000,
    headers: { 'User-Agent': USER_AGENT },
  });
  const list = Array.isArray(data?.content) ? data.content : [];
  return list.map((item) => {
    const locParts = [item.location?.city, item.location?.region, item.location?.country, item.location?.remote ? 'Remote' : '']
      .filter(Boolean)
      .join(', ');
    return {
      externalId: String(item.id || item.uuid),
      title: item.name || '',
      url: `https://jobs.smartrecruiters.com/${boardToken}/${item.id}`,
      location: locParts,
      employmentType: item.typeOfEmployment?.label || '',
      description: `${item.name || ''} - ${item.department?.label || ''} (${locParts})`,
      postedAt: item.releasedDate ? new Date(item.releasedDate) : new Date(),
      platform: 'smartrecruiters',
      company: companyName,
    };
  });
}

async function pollCompanyAts(companyDoc, limitPerCompany = 40) {
  let platform = companyDoc.platform;
  let token = companyDoc.boardToken;

  if (!token || !['greenhouse', 'lever', 'ashby', 'smartrecruiters'].includes(platform)) {
    const detected = detectPlatformAndToken(companyDoc.careerUrl, companyDoc.name);
    platform = detected.platform;
    token = detected.boardToken;
  }

  if (!token) {
    throw new Error(`No direct ATS board token configured for ${companyDoc.name}`);
  }

  if (platform === 'greenhouse') {
    return fetchGreenhouse(token, companyDoc.name, limitPerCompany);
  }
  if (platform === 'lever') {
    return fetchLever(token, companyDoc.name, limitPerCompany);
  }
  if (platform === 'ashby') {
    return fetchAshby(token, companyDoc.name, limitPerCompany);
  }
  if (platform === 'smartrecruiters') {
    return fetchSmartRecruiters(token, companyDoc.name, limitPerCompany);
  }

  throw new Error(`Unsupported live ATS platform: ${platform}`);
}

async function pollAtsBoards({ companyIds = [], companyNames = [], limitPerCompany = 35 } = {}) {
  const profile = (await Profile.findOne().lean()) || {};

  let targetCompanies = [];
  if (Array.isArray(companyIds) && companyIds.length > 0) {
    targetCompanies = await Company.find({ _id: { $in: companyIds } }).lean();
  } else if (Array.isArray(companyNames) && companyNames.length > 0) {
    targetCompanies = await Company.find({
      name: { $in: companyNames.map((n) => new RegExp(`^${n}$`, 'i')) },
    }).lean();
  } else {
    // Pick top active ATS companies across Greenhouse, Lever, Ashby, SmartRecruiters
    targetCompanies = await Company.find({
      platform: { $in: ['greenhouse', 'lever', 'ashby', 'smartrecruiters'] },
      skipped: { $ne: true },
      boardToken: { $ne: '' },
    })
      .sort({ ctcBand: -1, jobCount: -1 })
      .limit(6)
      .lean();
  }

  const polledCompanies = [];
  const upsertedJobs = [];
  let newJobsFound = 0;

  // Poll concurrently with allSettled
  const results = await Promise.allSettled(
    targetCompanies.map(async (comp) => {
      const rawJobs = await pollCompanyAts(comp, limitPerCompany);
      return { comp, rawJobs };
    })
  );

  for (let i = 0; i < results.length; i++) {
    const res = results[i];
    const comp = targetCompanies[i];

    if (res.status === 'rejected') {
      polledCompanies.push({
        companyId: comp._id,
        name: comp.name,
        platform: comp.platform,
        boardToken: comp.boardToken,
        status: 'error',
        error: res.reason?.message || 'Failed to poll ATS',
        jobsFetched: 0,
      });
      continue;
    }

    const { rawJobs } = res.value;
    // Shared location + role rules (same as the Python agent) BEFORE any limit, so a big
    // board's first N postings (often abroad / senior) no longer crowd out the matches.
    const scoredJobs = rawJobs
      .filter((j) => j.title)
      .map((j) => ({ rj: j, score: scoreJobAgainstProfile({ title: j.title, description: j.description, location: j.location, company: comp.name, postedAt: j.postedAt }, profile) }))
      .filter((x) => x.score.keep)
      .sort((a, b) => b.score.matchScore - a.score.matchScore);
    const relevantJobs = scoredJobs.slice(0, limitPerCompany);
    let compNewCount = 0;

    for (const { rj, score } of relevantJobs) {
      const stableId = `${comp.name.toLowerCase().replace(/[^a-z0-9]/g, '')}::${rj.externalId}`;
      const roleType = classifyRoleType(rj.title, rj.employmentType || '', rj.description || '');
      const workMode = classifyWorkMode(rj.location, rj.title, rj.description || '');

      const existing = await Job.findOne({ stableId }).lean();
      if (!existing) {
        compNewCount++;
        newJobsFound++;
      }

      const compText =
        rj.compensationText ||
        (comp.approxCtcLPA
          ? roleType === 'Internship'
            ? `Est. PPO ~${comp.approxCtcLPA} LPA`
            : `~${comp.approxCtcLPA} LPA`
          : '');

      const saved = await Job.findOneAndUpdate(
        { stableId },
        {
          $set: {
            title: rj.title,
            company: comp.name,
            companyId: comp._id,
            url: rj.url,
            location: rj.location,
            workMode,
            roleType,
            ctcBand: comp.ctcBand || 'Other',
            approxCtcLPA: comp.approxCtcLPA || null,
            compensationText: compText,
            platform: rj.platform,
            postedAt: rj.postedAt,
            lastSeen: new Date(),
            description: (rj.description || '').slice(0, 10000),
            matchScore: score.matchScore,
            matchLevel: score.matchLevel,
            matchedSkills: score.matchedSkills,
            missingSkills: score.missingSkills,
            eligibility: score.eligibility,
            matchExplanation: score.matchExplanation,
            roleTier: score.roleTier,
            locationStatus: score.locationStatus,
            locationReason: score.locationReason,
          },
          $setOnInsert: {
            firstSeen: new Date(),
            status: 'NEW',
            isTracked: false,
          },
        },
        { upsert: true, new: true }
      ).lean();

      upsertedJobs.push(saved);
    }

    const totalForComp = await Job.countDocuments({ company: comp.name });
    await Company.updateOne(
      { _id: comp._id },
      { $set: { lastScrapedAt: new Date(), jobCount: totalForComp, jobsVisible: 'Jobs visible' } }
    );

    polledCompanies.push({
      companyId: comp._id,
      name: comp.name,
      platform: comp.platform,
      boardToken: comp.boardToken,
      status: 'ok',
      jobsFetched: rawJobs.length,
      techJobsMatched: scoredJobs.length,
      newJobs: compNewCount,
    });
  }

  upsertedJobs.sort((a, b) => b.matchScore - a.matchScore);

  return {
    polledCompanies,
    newJobsFound,
    totalUpserted: upsertedJobs.length,
    jobs: upsertedJobs.slice(0, 60),
  };
}

module.exports = {
  stripHtml,
  pollAtsBoards,
};
