const path = require('path');
const fs = require('fs');
const xlsx = require('xlsx');
const { DatabaseSync } = require('node:sqlite');

const Company = require('../models/Company');
const Job = require('../models/Job');
const Application = require('../models/Application');
const Profile = require('../models/Profile');

const {
  classifyRoleType,
  classifyWorkMode,
  detectPlatformAndToken,
  normalizeSkillList,
  scoreJobAgainstProfile,
  extractCompensationAndMeta,
  isSeniorTitle,
  isValidJobUrl,
} = require('./skillDictionary');
const { scoreJob, getPreferences, isSkippedCompany } = require('./jobFilter');
const { resumeFacts, applyResume } = require('./resumeProfile');

const JOB_AGENT_DIR = path.resolve(__dirname, '../../job-agent');
const EXCEL_PATH = path.join(JOB_AGENT_DIR, 'data', 'companies.xlsx');
const SQLITE_PATH = path.join(JOB_AGENT_DIR, 'data', 'jobs.db');

function inferCtcBand(sheetName, approxCtc) {
  if (['60+ LPA', '30-60 LPA', '20-30 LPA'].includes(sheetName)) {
    return sheetName;
  }
  const num = parseFloat(approxCtc);
  if (!isNaN(num)) {
    if (num >= 60) return '60+ LPA';
    if (num >= 30) return '30-60 LPA';
    if (num >= 20) return '20-30 LPA';
  }
  return 'Other';
}

function readExcelCompanies() {
  const companyMap = new Map();
  if (!fs.existsSync(EXCEL_PATH)) {
    console.warn('[DataSync] companies.xlsx not found at', EXCEL_PATH);
    return companyMap;
  }

  const wb = xlsx.readFile(EXCEL_PATH);
  // Read band tabs first so explicit band assignment wins, then Companies to Apply
  const sheetsToRead = ['60+ LPA', '30-60 LPA', '20-30 LPA', 'Companies to Apply'];

  for (const sheetName of sheetsToRead) {
    if (!wb.Sheets[sheetName]) continue;
    const rows = xlsx.utils.sheet_to_json(wb.Sheets[sheetName], { defval: '' });

    for (const row of rows) {
      const rawName = String(row['Company'] || '').trim();
      if (!rawName) continue;
      const key = rawName.toLowerCase();

      const approxRaw = row['Approx CTC (LPA)'];
      const approxNum = parseFloat(approxRaw);
      const approxCtcLPA = !isNaN(approxNum) ? approxNum : approxRaw ? String(approxRaw).trim() : null;
      const ctcBand = inferCtcBand(sheetName, approxCtcLPA);

      const careerUrl = String(row['Careers Page'] || row['Career URL'] || '').trim();
      const linkedinUrl = String(row['LinkedIn Page (unverified)'] || row['LinkedIn Page'] || '').trim();
      const appliedRaw = String(row['Applied? (Y/N)'] || row['Applied?'] || '').trim().toLowerCase();
      const appliedInSheet = ['y', 'yes', 'true', '1', 'applied'].includes(appliedRaw);
      const referralNotes = String(row['Referral?'] || '').trim();
      const sheetStatusNotes = String(
        row['Status / Notes'] || row['Notes / Other Reported Figures'] || ''
      ).trim();

      const visColKey = Object.keys(row).find((k) => k.toLowerCase().includes('jobs visible'));
      const jobsVisible = visColKey ? String(row[visColKey] || '').trim() : '';
      const jobsCheckNotes = String(row['Jobs Check Notes'] || '').trim();

      const { platform, boardToken } = detectPlatformAndToken(careerUrl, rawName);
      const priority = ctcBand === '60+ LPA' ? 'High' : ctcBand === '30-60 LPA' ? 'High' : 'Medium';

      const existing = companyMap.get(key);
      if (!existing) {
        companyMap.set(key, {
          name: rawName,
          ctcBand,
          approxCtcLPA,
          careerUrl,
          linkedinUrl,
          platform,
          boardToken,
          priority,
          locations: 'India',
          appliedInSheet,
          referralNotes,
          sheetStatusNotes,
          jobsVisible,
          jobsCheckNotes,
        });
      } else {
        // Merge non-empty values
        if (existing.ctcBand === 'Other' && ctcBand !== 'Other') existing.ctcBand = ctcBand;
        if (!existing.approxCtcLPA && approxCtcLPA) existing.approxCtcLPA = approxCtcLPA;
        if (!existing.careerUrl && careerUrl) existing.careerUrl = careerUrl;
        if (!existing.linkedinUrl && linkedinUrl) existing.linkedinUrl = linkedinUrl;
        if (existing.platform === 'unknown' || existing.platform === 'generic') {
          if (platform !== 'unknown') {
            existing.platform = platform;
            existing.boardToken = boardToken || existing.boardToken;
          }
        }
        if (appliedInSheet) existing.appliedInSheet = true;
        if (!existing.referralNotes && referralNotes) existing.referralNotes = referralNotes;
        if (!existing.sheetStatusNotes && sheetStatusNotes) existing.sheetStatusNotes = sheetStatusNotes;
        if (!existing.jobsVisible && jobsVisible) existing.jobsVisible = jobsVisible;
        if (!existing.jobsCheckNotes && jobsCheckNotes) existing.jobsCheckNotes = jobsCheckNotes;
      }
    }
  }

  // 'Not Auto-Tracked' sheet = companies the agent cannot read (block list, checked by hand).
  // Everything else is auto-tracked; flags are set explicitly so a company moved back to a band
  // becomes auto-tracked again on the next sync.
  for (const entry of companyMap.values()) {
    entry.autoTracked = true;
    entry.movedFromBand = '';
    entry.notTrackedReason = '';
    entry.whatToDo = '';
  }
  if (wb.Sheets['Not Auto-Tracked']) {
    const rows = xlsx.utils.sheet_to_json(wb.Sheets['Not Auto-Tracked'], { defval: '' });
    for (const row of rows) {
      const rawName = String(row['Company'] || '').trim();
      if (!rawName) continue;
      const key = rawName.toLowerCase();
      const band = String(row['Moved From Band'] || '').trim();
      const approxNum = parseFloat(row['Approx CTC (LPA)']);
      const base = companyMap.get(key) || {
        name: rawName,
        approxCtcLPA: !isNaN(approxNum) ? approxNum : null,
        careerUrl: String(row['Careers Page'] || '').trim(),
        linkedinUrl: String(row['LinkedIn Page (unverified)'] || row['LinkedIn Page'] || '').trim(),
        platform: 'generic',
        boardToken: '',
        priority: 'Medium',
        locations: 'India',
        appliedInSheet: false,
        referralNotes: String(row['Referral?'] || '').trim(),
        sheetStatusNotes: String(row['Status / Notes'] || '').trim(),
        jobsVisible: '',
        jobsCheckNotes: String(row['Jobs Check Notes'] || '').trim(),
      };
      base.autoTracked = false;
      base.movedFromBand = band;
      if (['60+ LPA', '30-60 LPA', '20-30 LPA'].includes(band)) base.ctcBand = band;
      else base.ctcBand = base.ctcBand || inferCtcBand('', base.approxCtcLPA);
      base.notTrackedReason = String(row['Why Not Auto-Tracked'] || '').trim();
      base.whatToDo = String(row['What To Do'] || '').trim();
      companyMap.set(key, base);
    }
  }

  return companyMap;
}

function getRecentScrapeRuns(limit = 15) {
  if (!fs.existsSync(SQLITE_PATH)) return [];
  try {
    const db = new DatabaseSync(SQLITE_PATH, { open: true });
    const rows = db
      .prepare(
        `SELECT sr.id, sr.started_at, sr.completed_at, sr.jobs_found, sr.new_jobs,
                sr.updated_jobs, sr.expired_jobs, sr.status, sr.error,
                c.name AS companyName
         FROM scrape_runs sr
         LEFT JOIN companies c ON c.id = sr.company_id
         ORDER BY sr.id DESC
         LIMIT ?`
      )
      .all(limit);
    db.close();
    return rows.map((r) => ({
      id: r.id,
      company: r.companyName || 'Batch Discovery',
      startedAt: r.started_at,
      completedAt: r.completed_at,
      jobsFound: r.jobs_found || 0,
      newJobs: r.new_jobs || 0,
      updatedJobs: r.updated_jobs || 0,
      expiredJobs: r.expired_jobs || 0,
      status: r.status || 'ok',
      error: r.error || null,
    }));
  } catch (err) {
    console.error('[DataSync] Error reading scrape_runs:', err.message);
    return [];
  }
}

async function syncProfileFromSqlite(db) {
  let resumeSkills = [];
  try {
    const row = db.prepare('SELECT skills FROM resume_profile ORDER BY id DESC LIMIT 1').get();
    resumeSkills = normalizeSkillList(JSON.parse(row?.skills || '[]'));
  } catch (_) {}

  const facts = resumeFacts();
  const profile = (await Profile.findOne()) || new Profile({ name: facts.name });
  Object.assign(profile, applyResume(profile.isNew ? {} : profile.toObject(), resumeSkills, facts));
  await profile.save();
  return profile;
}

const agentStableId = (company, row) =>
  `${String(company).trim().toLowerCase().replace(/[^a-z0-9]/g, '')}::${row.external_job_id || row.id}`;

/**
 * Remove untracked jobs that fail the current shared rules. Safe to run any time (server
 * start, after a sync, after preferences change).
 */
async function cleanupJobs({ syncedIds = null, knownIds = null, prefs = null, profile = null } = {}) {
  const p = prefs || getPreferences({ fresh: true });
  const prof = profile || (await Profile.findOne().lean()) || {};
  const recentCutoff = new Date(Date.now() - 2 * 24 * 3600 * 1000);
  const jobs = await Job.find(
    { isTracked: { $ne: true } },
    { title: 1, company: 1, url: 1, location: 1, description: 1, stableId: 1, lastSeen: 1, postedAt: 1 }
  ).lean();
  const reasons = { location: 0, role: 0, skipped: 0, stale: 0, url: 0 };
  const ids = [];
  for (const j of jobs) {
    if (!isValidJobUrl(j.url)) { reasons.url++; ids.push(j._id); continue; }
    const v = scoreJob({ title: j.title, company: j.company, location: j.location, description: j.description, postedAt: j.postedAt }, { skills: prof.skills || [], prefs: p });
    if (v.locationStatus === 'reject') { reasons.location++; ids.push(j._id); continue; }
    if (v.roleTier === 'reject') { reasons.role++; ids.push(j._id); continue; }
    if (v.skipped) { reasons.skipped++; ids.push(j._id); continue; }
    if (syncedIds && !String(j.stableId).startsWith('ext::') && !syncedIds.has(j.stableId) &&
        (knownIds?.has(j.stableId) || !(j.lastSeen && new Date(j.lastSeen) > recentCutoff))) {
      reasons.stale++; ids.push(j._id);
    }
  }
  if (ids.length) await Job.deleteMany({ _id: { $in: ids } });
  return { removed: ids.length, reasons };
}

const SYNC_STAMP = path.join(JOB_AGENT_DIR, 'data', '.last_sync');

/** True when the agent changed jobs.db after the last sync (e.g. it was run from a terminal). */
function sqliteChangedSinceSync() {
  try {
    const seen = Number(fs.readFileSync(SYNC_STAMP, 'utf8'));
    return Math.round(fs.statSync(SQLITE_PATH).mtimeMs) !== seen;
  } catch (_) {
    return fs.existsSync(SQLITE_PATH);
  }
}

async function runFullSync({ force = false } = {}) {
  const startTime = Date.now();
  const existingCompanies = await Company.countDocuments();
  const existingJobs = await Job.countDocuments();

  if (!force && existingCompanies > 0 && existingJobs > 0) {
    return {
      skipped: true,
      message: 'Database already populated. Pass force=true to re-sync.',
      companiesCount: existingCompanies,
      jobsCount: existingJobs,
      applicationsCount: await Application.countDocuments(),
    };
  }

  console.log('[DataSync] Starting Excel + SQLite -> MongoDB migration...');

  // Step A: Read companies.xlsx
  const excelCompanyMap = readExcelCompanies();

  // Open SQLite
  if (!fs.existsSync(SQLITE_PATH)) {
    throw new Error(`SQLite database not found at ${SQLITE_PATH}`);
  }
  const dbVersion = Math.round(fs.statSync(SQLITE_PATH).mtimeMs);
  const db = new DatabaseSync(SQLITE_PATH, { open: true });

  // Step B.1: Sync Profile
  const profile = await syncProfileFromSqlite(db);

  // Step B.2: Merge SQLite companies with Excel companies
  const sqliteCompanies = db.prepare('SELECT * FROM companies').all();
  const sqliteIdToName = new Map();

  for (const sc of sqliteCompanies) {
    const rawName = String(sc.name || '').trim();
    if (!rawName) continue;
    sqliteIdToName.set(sc.id, rawName);
    const key = rawName.toLowerCase();

    const { platform, boardToken } = detectPlatformAndToken(sc.career_url || '', rawName);
    const lastScrapedAt = sc.last_checked ? new Date(sc.last_checked) : null;

    if (!excelCompanyMap.has(key)) {
      excelCompanyMap.set(key, {
        name: rawName,
        ctcBand: 'Other',
        approxCtcLPA: null,
        careerUrl: sc.career_url || '',
        linkedinUrl: '',
        platform,
        boardToken,
        priority: ['High', 'Medium', 'Low'].includes(sc.priority) ? sc.priority : 'Medium',
        locations: sc.locations || 'India',
        appliedInSheet: false,
        referralNotes: '',
        sheetStatusNotes: '',
        jobsVisible: sc.status === 'ok' ? 'Jobs visible' : '',
        jobsCheckNotes: '',
        lastScrapedAt: lastScrapedAt && !isNaN(lastScrapedAt) ? lastScrapedAt : null,
      });
    } else {
      const entry = excelCompanyMap.get(key);
      if (!entry.careerUrl && sc.career_url) entry.careerUrl = sc.career_url;
      if ((entry.platform === 'unknown' || entry.platform === 'generic') && platform !== 'unknown') {
        entry.platform = platform;
        entry.boardToken = boardToken || entry.boardToken;
      }
      if (lastScrapedAt && !isNaN(lastScrapedAt)) {
        entry.lastScrapedAt = lastScrapedAt;
      }
    }
  }

  // Upsert all companies into MongoDB
  const prefs = getPreferences({ fresh: true });
  const companyOps = [];
  for (const comp of excelCompanyMap.values()) {
    comp.skipped = isSkippedCompany(comp.name, prefs); // set both ways, so un-skipping works
    companyOps.push({
      updateOne: {
        filter: { name: comp.name },
        update: { $set: comp },
        upsert: true,
      },
    });
  }
  if (companyOps.length > 0) {
    await Company.bulkWrite(companyOps, { ordered: false });
  }

  const allMongoCompanies = await Company.find().lean();
  const companiesByName = new Map();
  for (const mc of allMongoCompanies) {
    companiesByName.set(mc.name.toLowerCase(), mc);
  }

  // Step B.3: Read ONLY jobs the Python agent approved (job_matches = passed the shared
  // location + role filters) that are still listed on their board. Unfiltered "recent"
  // rows are never imported — that is how China / sales / support jobs used to leak in.
  const matchedRows = db
    .prepare(
      `SELECT j.*, c.name AS company_name,
              jm.match_level, jm.skill_match, jm.eligibility,
              jm.match_explanation, jm.matched_skills, jm.missing_skills,
              jm.fit_score, jm.role_tier, jm.location_status, jm.location_reason,
              jm.created_at AS match_created_at
       FROM job_matches jm
       JOIN jobs j ON j.id = jm.job_id
       JOIN companies c ON c.id = j.company_id
       WHERE j.status IN ('NEW', 'ACTIVE', 'UPDATED')
       ORDER BY jm.id DESC`
    )
    .all();

  // every job the agent has judged: one that is here but not approved goes at once
  const knownIds = new Set(
    db.prepare('SELECT j.id, j.external_job_id, c.name FROM jobs j JOIN companies c ON c.id = j.company_id').all()
      .map((r) => agentStableId(r.name, r))
  );
  db.close();

  const combinedJobMap = new Map();
  for (const r of matchedRows) {
    if (!combinedJobMap.has(r.id)) combinedJobMap.set(r.id, r);
  }

  // Filter out junk navigation titles from generic HTML scraper (like "Skip to main content", "Careers", "Read More")
  const junkTitleRegex = /^(skip to|careers?$|jobs?$|open positions?$|apply now$|read more$|learn more$|view all|search jobs|home$|about us$|sign in|log in)/i;
  const syncedIds = new Set();

  const jobOps = [];
  const now = new Date();

  for (const row of combinedJobMap.values()) {
    const title = String(row.title || '').trim();
    if (!title || title.length < 3 || junkTitleRegex.test(title)) continue;
    if (isSeniorTitle(title)) continue;

    const companyName = String(row.company_name || sqliteIdToName.get(row.company_id) || 'Unknown').trim();
    const companyDoc = companiesByName.get(companyName.toLowerCase());
    // Missing / non-web URLs (mailto:, empty) fall back to the company's career page; skip if none.
    const jobUrl = isValidJobUrl(row.canonical_url) ? row.canonical_url : (isValidJobUrl(companyDoc?.careerUrl) ? companyDoc.careerUrl : '');
    if (!jobUrl) continue;

    const stableId = agentStableId(companyName, row);
    const roleType = classifyRoleType(title, row.employment_type || '', row.description || '');
    const workMode = classifyWorkMode(row.location || '', title, row.description || '');

    let parsedMatched = [];
    let parsedMissing = [];
    try {
      if (row.matched_skills) parsedMatched = JSON.parse(row.matched_skills);
      if (row.missing_skills) parsedMissing = JSON.parse(row.missing_skills);
    } catch (_) {}

    // Python already judged this job; keep its verdict (one brain, one score). The Node
    // filter only re-checks location/role as a safety net (e.g. after preferences changed).
    const nodeView = scoreJob(
      { title, company: companyName, description: `${row.description || ''}\n${row.requirements || ''}`, location: row.location || '', postedAt: row.posted_date },
      { skills: profile.skills || [], prefs }
    );
    if (!nodeView.keep) continue;
    const pyFit = Number(row.fit_score || 0);
    const scoreResult = pyFit > 0
      ? {
          matchScore: Math.max(0, Math.min(100, Math.round(pyFit))),
          matchLevel: ['HIGH', 'MEDIUM', 'LOW'].includes(row.match_level) ? row.match_level : nodeView.matchLevel,
          matchedSkills: normalizeSkillList(parsedMatched),
          missingSkills: normalizeSkillList(parsedMissing).slice(0, 8),
          eligibility: row.eligibility || 'eligible',
          matchExplanation: String(row.match_explanation || '').replace(/\n+/g, ' ').trim(),
          roleTier: row.role_tier || nodeView.roleTier,
          locationStatus: row.location_status || nodeView.locationStatus,
          locationReason: row.location_reason || nodeView.locationReason,
        }
      : nodeView;
    syncedIds.add(stableId);

    const ctcBand = companyDoc?.ctcBand || 'Other';
    const approxCtcLPA = companyDoc?.approxCtcLPA || null;
    const { platform } = detectPlatformAndToken(jobUrl, companyName);

    let firstSeen = row.first_seen ? new Date(row.first_seen) : now;
    let lastSeen = row.last_seen ? new Date(row.last_seen) : now;
    if (isNaN(firstSeen.getTime())) firstSeen = now;
    if (isNaN(lastSeen.getTime())) lastSeen = now;

    const status = ['NEW', 'ACTIVE', 'UPDATED', 'SUSPECTED_CLOSED', 'EXPIRED'].includes(row.status)
      ? row.status
      : 'ACTIVE';

    const compText = approxCtcLPA
      ? roleType === 'Internship'
        ? `Est. PPO ~${approxCtcLPA} LPA`
        : `~${approxCtcLPA} LPA`
      : '';


    jobOps.push({
      updateOne: {
        filter: { stableId },
        update: {
          $set: {
            stableId,
            title,
            company: companyDoc ? companyDoc.name : companyName,
            companyId: companyDoc ? companyDoc._id : null,
            url: jobUrl,
            location: row.location || '',
            workMode,
            roleType,
            ctcBand,
            approxCtcLPA,
            compensationText: compText,
            platform: platform !== 'unknown' ? platform : companyDoc?.platform || 'generic',
            postedAt: row.posted_date ? new Date(row.posted_date) : firstSeen,
            firstSeen,
            lastSeen,
            status,
            description: (row.description || '').slice(0, 20000),
            experienceReq: row.experience_requirement || '0-2 years',
            matchScore: scoreResult.matchScore,
            matchLevel: scoreResult.matchLevel,
            matchedSkills: scoreResult.matchedSkills,
            missingSkills: scoreResult.missingSkills,
            eligibility: scoreResult.eligibility,
            matchExplanation: scoreResult.matchExplanation,
            roleTier: scoreResult.roleTier || '',
            locationStatus: scoreResult.locationStatus || '',
            locationReason: scoreResult.locationReason || '',
          },
          $setOnInsert: {
            isTracked: false,
            applicationId: null,
          },
        },
        upsert: true,
      },
    });
  }

  // Execute Job bulkWrite in batches of 500
  const BATCH_SIZE = 500;
  for (let i = 0; i < jobOps.length; i += BATCH_SIZE) {
    const batch = jobOps.slice(i, i + BATCH_SIZE);
    await Job.bulkWrite(batch, { ordered: false });
  }

  // Purge (never touches tracked jobs):
  //  - scraped jobs the agent no longer approves (not in job_matches any more)
  //  - jobs only a live poller knows, once it has not seen them for 2 days
  //  - anything that now fails the shared location / role / seniority rules
  const purge = await cleanupJobs({ syncedIds, knownIds, prefs, profile });
  console.log(`[DataSync] Purged ${purge.removed} jobs (${purge.reasons.location} location, ${purge.reasons.role} role, ${purge.reasons.skipped} skip list, ${purge.reasons.stale} no longer approved, ${purge.reasons.url} bad URL)`);

  // Count again from what is really stored, for EVERY company: one that no longer has any job
  // must drop to 0 instead of keeping the count of an earlier sync.
  const stored = await Job.aggregate([{ $group: { _id: { $toLower: '$company' }, n: { $sum: 1 } } }]);
  const storedCounts = new Map(stored.map((x) => [x._id, x.n]));
  await Company.bulkWrite(
    (await Company.find().select('name').lean()).map((co) => ({
      updateOne: { filter: { _id: co._id }, update: { $set: { jobCount: storedCounts.get(co.name.toLowerCase()) || 0 } } },
    })),
    { ordered: false }
  );

  fs.writeFileSync(SYNC_STAMP, String(dbVersion));
  const durationMs = Date.now() - startTime;
  const summary = {
    skipped: false,
    durationMs,
    companiesSynced: await Company.countDocuments(),
    jobsSynced: await Job.countDocuments(),
    totalApplications: await Application.countDocuments(),
  };

  console.log('[DataSync] Migration complete:', summary);
  return summary;
}

module.exports = {
  runFullSync,
  sqliteChangedSinceSync,
  cleanupJobs,
  getRecentScrapeRuns,
  EXCEL_PATH,
  SQLITE_PATH,
  JOB_AGENT_DIR,
};
