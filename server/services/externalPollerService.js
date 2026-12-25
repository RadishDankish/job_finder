const axios = require('axios');
const cheerio = require('cheerio');
const Job = require('../models/Job');
const Company = require('../models/Company');
const Profile = require('../models/Profile');
const {
  classifyRoleType,
  classifyWorkMode,
  scoreJobAgainstProfile,
} = require('./skillDictionary');

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) JobFinderOS-ExternalDiscovery/2.0';

function stripHtml(html = '') {
  if (!html) return '';
  try {
    const $ = cheerio.load(html);
    return $.text().replace(/\s+/g, ' ').trim();
  } catch (_) {
    return String(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
}

async function fetchSimplifyInternships(limit = 25) {
  const url =
    'https://raw.githubusercontent.com/SimplifyJobs/Summer2026-Internships/dev/.github/scripts/listings.json';
  const { data } = await axios.get(url, {
    timeout: 12000,
    headers: { 'User-Agent': USER_AGENT },
  });
  if (!Array.isArray(data)) return [];
  const active = data
    .filter((item) => item && item.active !== false && item.is_visible !== false && item.url)
    .slice(-limit * 2)
    .reverse()
    .slice(0, limit);

  return active.map((item) => ({
    source: 'SimplifyJobs Internships',
    externalId: String(item.id || `${item.company_name}-${item.title}`),
    title: item.title || 'Software Engineer Intern',
    company: item.company_name || 'Tech Company',
    url: item.url,
    location: Array.isArray(item.locations) ? item.locations.join(', ') : item.location || '',
    roleType: 'Internship',
    description: `SimplifyJobs Curated Internship: ${item.title} at ${item.company_name}. Terms: ${
      Array.isArray(item.terms) ? item.terms.join(', ') : 'Summer 2026/2027'
    }. Sponsorship: ${item.sponsorship || 'See listing'}.`,
    postedAt: item.date_updated ? new Date(item.date_updated * 1000) : new Date(),
  }));
}

async function fetchSimplifyNewGrad(limit = 20) {
  const url =
    'https://raw.githubusercontent.com/SimplifyJobs/New-Grad-Positions/dev/.github/scripts/listings.json';
  const { data } = await axios.get(url, {
    timeout: 12000,
    headers: { 'User-Agent': USER_AGENT },
  });
  if (!Array.isArray(data)) return [];
  const active = data
    .filter((item) => item && item.active !== false && item.is_visible !== false && item.url)
    .slice(-limit * 2)
    .reverse()
    .slice(0, limit);

  return active.map((item) => ({
    source: 'SimplifyJobs New-Grad',
    externalId: String(item.id || `${item.company_name}-${item.title}`),
    title: item.title || 'Software Engineer (New Grad)',
    company: item.company_name || 'Tech Company',
    url: item.url,
    location: Array.isArray(item.locations) ? item.locations.join(', ') : item.location || '',
    roleType: 'Full-Time',
    description: `SimplifyJobs Curated New Grad Role: ${item.title} at ${item.company_name}.`,
    postedAt: item.date_updated ? new Date(item.date_updated * 1000) : new Date(),
  }));
}

async function fetchRemotive(limit = 20) {
  const url = `https://remotive.com/api/remote-jobs?category=software-dev&limit=${limit}`;
  const { data } = await axios.get(url, {
    timeout: 12000,
    headers: { 'User-Agent': USER_AGENT },
  });
  const jobs = Array.isArray(data?.jobs) ? data.jobs.slice(0, limit) : [];
  return jobs.map((item) => ({
    source: 'Remotive',
    externalId: `remotive-${item.id}`,
    title: item.title || 'Remote Software Engineer',
    company: item.company_name || 'Remote Tech',
    url: item.url,
    location: item.candidate_required_location || 'Remote',
    compensationText: item.salary || '',
    roleType: classifyRoleType(item.title, item.job_type || '', ''),
    description: stripHtml(item.description || ''),
    postedAt: item.publication_date ? new Date(item.publication_date) : new Date(),
  }));
}

async function fetchTheMuse(limit = 20) {
  const url =
    'https://www.themuse.com/api/public/jobs?category=Software%20Engineering&page=1';
  const { data } = await axios.get(url, {
    timeout: 12000,
    headers: { 'User-Agent': USER_AGENT },
  });
  const results = Array.isArray(data?.results) ? data.results.slice(0, limit) : [];
  return results.map((item) => ({
    source: 'The Muse',
    externalId: `muse-${item.id}`,
    title: item.name || 'Software Engineer',
    company: item.company?.name || 'Tech Company',
    url: item.refs?.landing_page || 'https://www.themuse.com',
    location: Array.isArray(item.locations)
      ? item.locations.map((l) => l.name).join(', ')
      : '',
    roleType: classifyRoleType(
      item.name,
      Array.isArray(item.levels) ? item.levels.map((l) => l.name).join(' ') : '',
      ''
    ),
    description: stripHtml(item.contents || ''),
    postedAt: item.publication_date ? new Date(item.publication_date) : new Date(),
  }));
}

async function fetchArbeitnow(limit = 20) {
  const url = 'https://www.arbeitnow.com/api/job-board-api';
  const { data } = await axios.get(url, {
    timeout: 12000,
    headers: { 'User-Agent': USER_AGENT },
  });
  const list = Array.isArray(data?.data) ? data.data : [];
  const techRegex = /\b(engineer|developer|ai|ml|data|software|python|react|full[- ]?stack|backend|intern)\b/i;
  return list
    .filter((item) => techRegex.test(item.title || '') || (item.tags || []).some((t) => techRegex.test(t)))
    .slice(0, limit)
    .map((item) => ({
      source: 'Arbeitnow',
      externalId: `arbeitnow-${item.slug}`,
      title: item.title,
      company: item.company_name || 'Tech Company',
      url: item.url,
      location: item.location || (item.remote ? 'Remote' : ''),
      roleType: classifyRoleType(item.title, (item.job_types || []).join(' '), ''),
      description: stripHtml(item.description || ''),
      postedAt: item.created_at ? new Date(item.created_at * 1000) : new Date(),
    }));
}

async function pollExternalFeeds() {
  const profile = (await Profile.findOne().lean()) || {};
  const allCompanies = await Company.find().lean();
  const companyMap = new Map(allCompanies.map((c) => [c.name.toLowerCase(), c]));

  const feedTasks = [
    { name: 'SimplifyJobs Summer Internships', fn: () => fetchSimplifyInternships(150) },
    { name: 'SimplifyJobs New-Grad Tech', fn: () => fetchSimplifyNewGrad(150) },
    { name: 'Remotive Software Dev', fn: () => fetchRemotive(100) },
    { name: 'The Muse Software Engineering', fn: () => fetchTheMuse(20) },
    { name: 'Arbeitnow Tech Board', fn: () => fetchArbeitnow(100) },
  ];

  const settled = await Promise.allSettled(feedTasks.map((t) => t.fn()));
  const sourcesPolled = [];
  const allFetched = [];

  for (let i = 0; i < settled.length; i++) {
    const taskName = feedTasks[i].name;
    const outcome = settled[i];
    if (outcome.status === 'fulfilled') {
      const items = outcome.value || [];
      sourcesPolled.push({
        source: taskName,
        status: 'ok',
        count: items.length,
      });
      allFetched.push(...items);
    } else {
      sourcesPolled.push({
        source: taskName,
        status: 'error',
        count: 0,
        error: outcome.reason?.message || 'Fetch failed',
      });
    }
  }

  const savedJobs = [];
  let filteredOut = 0;
  for (const item of allFetched) {
    const compName = String(item.company || 'Tech Company').trim();
    const knownComp = companyMap.get(compName.toLowerCase());
    const stableId = `ext::${compName.toLowerCase().replace(/[^a-z0-9]/g, '')}::${String(item.externalId).slice(0, 60)}`;
    const roleType = item.roleType || classifyRoleType(item.title, '', item.description);
    const workMode = classifyWorkMode(item.location, item.title, item.description);
    const score = scoreJobAgainstProfile(
      {
        title: item.title,
        description: item.description,
        location: item.location,
        company: compName,
        postedAt: item.postedAt,
      },
      profile
    );
    // same location / role rules as everything else: Berlin (Arbeitnow), US-only remote
    // roles, sales titles ... never reach the feed
    if (!score.keep) {
      filteredOut++;
      continue;
    }

    const ctcBand = knownComp?.ctcBand || 'Other';
    const approxCtcLPA = knownComp?.approxCtcLPA || null;

    const doc = await Job.findOneAndUpdate(
      { stableId },
      {
        $set: {
          title: item.title,
          company: knownComp ? knownComp.name : compName,
          companyId: knownComp ? knownComp._id : null,
          url: item.url,
          location: item.location,
          workMode,
          roleType,
          ctcBand,
          approxCtcLPA,
          compensationText: item.compensationText || (approxCtcLPA ? `~${approxCtcLPA} LPA` : ''),
          platform: 'generic',
          postedAt: item.postedAt && !isNaN(item.postedAt) ? item.postedAt : new Date(),
          lastSeen: new Date(),
          description: (item.description || '').slice(0, 8000),
          matchScore: score.matchScore,
          matchLevel: score.matchLevel,
          matchedSkills: score.matchedSkills,
          missingSkills: score.missingSkills,
          eligibility: score.eligibility,
          matchExplanation: `[${item.source}] ${score.matchExplanation}`,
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

    savedJobs.push(doc);
  }

  savedJobs.sort((a, b) => b.matchScore - a.matchScore);

  return {
    sourcesPolled,
    totalFetched: allFetched.length,
    filteredOut,
    savedCount: savedJobs.length,
    savedJobs: savedJobs.slice(0, 60),
  };
}

module.exports = {
  pollExternalFeeds,
};
