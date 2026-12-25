const express = require('express');
const router = express.Router();
const Job = require('../models/Job');
const Application = require('../models/Application');
const Company = require('../models/Company');
const { DatabaseSync } = require('node:sqlite');
const { SQLITE_PATH } = require('../services/dataSyncService');
const { isScrapeRunning } = require('../services/pythonBridgeService');
const { extractCompensationAndMeta, SENIOR_TITLE_RE, ENTRY_TITLE_RE } = require('../services/skillDictionary');

// DELETE /api/jobs/expired  -> permanently remove EXPIRED jobs (website DB and scraper DB)
// Jobs you track as applications are never deleted. Not allowed while a scrape is running.
router.delete('/expired', async (req, res) => {
  try {
    if (isScrapeRunning()) {
      return res.status(409).json({ error: 'A scrape is running. Wait for it to finish, then try again.' });
    }
    const result = await Job.deleteMany({ status: 'EXPIRED', isTracked: { $ne: true } });
    // also remove them from jobs.db, otherwise the next sync would bring them back
    let sqliteDeleted = 0;
    try {
      const db = new DatabaseSync(SQLITE_PATH, { open: true });
      db.exec('BEGIN');
      const sub = "(SELECT id FROM jobs WHERE status = 'EXPIRED')";
      for (const t of ['job_matches', 'job_requirements']) {
        try { db.exec(`DELETE FROM ${t} WHERE job_id IN ${sub}`); } catch (_) { /* table optional */ }
      }
      sqliteDeleted = Number(db.prepare("DELETE FROM jobs WHERE status = 'EXPIRED'").run().changes || 0);
      db.exec('COMMIT');
      db.close();
    } catch (e) {
      console.error('[jobs] could not clean jobs.db:', e.message);
    }
    res.json({ deleted: result.deletedCount || 0, sqliteDeleted });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/jobs
router.get('/', async (req, res) => {
  try {
    const {
      page = 1,
      limit = 25,
      search,
      roleType,
      matchLevel,
      ctcBand,
      platform,
      workMode,
      status,
      includeExpired,
      company,
      isTracked,
      sortBy = 'matchScore',
    } = req.query;

    const filter = {};

    if (roleType && roleType !== 'All' && roleType !== 'all') {
      filter.roleType = roleType;
    }
    if (matchLevel && matchLevel !== 'All' && matchLevel !== 'all') {
      filter.matchLevel = String(matchLevel).toUpperCase();
    }
    if (ctcBand && ctcBand !== 'All' && ctcBand !== 'all') {
      filter.ctcBand = ctcBand;
    }
    if (platform && platform !== 'All' && platform !== 'all') {
      filter.platform = String(platform).toLowerCase();
    }
    if (workMode && workMode !== 'All' && workMode !== 'all') {
      filter.workMode = workMode;
    }
    if (status && status !== 'All' && status !== 'all') {
      filter.status = String(status).toUpperCase();
    } else if (includeExpired !== 'true') {
      // expired jobs are gone from the company's board: hidden unless the user opts in
      filter.status = { $ne: 'EXPIRED' };
    }
    if (company && company !== 'All' && company !== 'all') {
      filter.company = { $regex: String(company).trim(), $options: 'i' };
    }
    if (isTracked !== undefined && isTracked !== '') {
      filter.isTracked = isTracked === 'true' || isTracked === true;
    }

    if (search && String(search).trim()) {
      const q = String(search).trim();
      filter.$or = [
        { title: { $regex: q, $options: 'i' } },
        { company: { $regex: q, $options: 'i' } },
        { location: { $regex: q, $options: 'i' } },
        { matchedSkills: { $elemMatch: { $regex: q, $options: 'i' } } },
        { description: { $regex: q, $options: 'i' } },
      ];
    }

    // Hide senior-track roles from the feed (interns / fresh grads only); entry markers win.
    filter.$and = [{ $or: [{ title: { $not: SENIOR_TITLE_RE } }, { title: ENTRY_TITLE_RE }] }];

    let sortObj = { matchScore: -1, lastSeen: -1 };
    if (sortBy === 'recent' || sortBy === 'lastSeen' || sortBy === 'date') {
      sortObj = { lastSeen: -1, matchScore: -1 };
    } else if (sortBy === 'ctc' || sortBy === 'compensation') {
      sortObj = { approxCtcLPA: -1, matchScore: -1 };
    } else if (sortBy === 'company') {
      sortObj = { company: 1, matchScore: -1 };
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 25));
    const skip = (pageNum - 1) * limitNum;

    const [jobs, total] = await Promise.all([
      Job.find(filter).sort(sortObj).skip(skip).limit(limitNum).lean(),
      Job.countDocuments(filter),
    ]);

    res.json({
      jobs,
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum) || 1,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/jobs/:id
router.get('/:id', async (req, res) => {
  try {
    const job = await Job.findById(req.params.id).lean();
    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }
    res.json({ job });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/jobs/:id/track
router.post('/:id/track', async (req, res) => {
  try {
    const job = await Job.findById(req.params.id);
    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }

    // Check if already tracked
    if (job.isTracked && job.applicationId) {
      const existingApp = await Application.findById(job.applicationId);
      if (existingApp) {
        return res.json({
          alreadyTracked: true,
          application: existingApp,
          job,
        });
      }
    }

    const companyDoc = await Company.findOne({ name: job.company }).lean();
    const compMeta = extractCompensationAndMeta(
      `${job.title} ${job.description || ''}`,
      job.roleType,
      companyDoc || { ctcBand: job.ctcBand, approxCtcLPA: job.approxCtcLPA }
    );

    const stage = req.body?.stage || 'Wishlist';
    const priority =
      req.body?.priority ||
      (job.ctcBand === '60+ LPA' ? 'Dream' : job.matchScore >= 85 ? 'High' : 'Medium');

    const now = new Date();
    const nextFollowUpAt = new Date(now.getTime() + 3 * 24 * 3600 * 1000);

    const application = await Application.create({
      jobId: job._id,
      company: job.company,
      title: job.title,
      roleType: job.roleType,
      ctcBand: ['60+ LPA', '30-60 LPA', '20-30 LPA', 'Other'].includes(job.ctcBand)
        ? job.ctcBand
        : 'Other',
      workMode: job.workMode,
      location: job.location,
      url: job.url,
      platform: job.platform,
      source: 'Jobs Feed',
      stage,
      priority,
      matchScore: job.matchScore,
      matchedSkills: job.matchedSkills,
      missingSkills: job.missingSkills,
      appliedAt: stage === 'Applied' ? now : null,
      nextFollowUpAt,
      notes: req.body?.notes || job.matchExplanation || '',
      description: (job.description || '').slice(0, 8000),
      resumeVariant:
        job.roleType === 'Internship'
          ? 'Internship & New-Grad SWE/AI Resume'
          : 'AI / ML & GenAI Resume',
      internshipMeta: compMeta.internshipMeta,
      fullTimeMeta: compMeta.fullTimeMeta,
    });

    job.isTracked = true;
    job.applicationId = application._id;
    await job.save();

    res.status(201).json({
      application,
      job,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
