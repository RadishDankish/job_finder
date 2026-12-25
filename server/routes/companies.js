const express = require('express');
const router = express.Router();
const Company = require('../models/Company');
const { detectPlatformAndToken } = require('../services/skillDictionary');

// GET /api/companies
router.get('/', async (req, res) => {
  try {
    const {
      ctcBand,
      platform,
      search,
      appliedInSheet,
      jobsVisible,
      hasJobs,
      priority,
      sortBy = 'ctc',
      limit = 500,
    } = req.query;

    const filter = { skipped: { $ne: true } };

    if (ctcBand && ctcBand !== 'All' && ctcBand !== 'all') {
      filter.ctcBand = ctcBand;
    }
    if (platform && platform !== 'All' && platform !== 'all') {
      filter.platform = String(platform).toLowerCase();
    }
    if (priority && priority !== 'All' && priority !== 'all') {
      filter.priority = priority;
    }
    if (appliedInSheet !== undefined && appliedInSheet !== '' && appliedInSheet !== 'all') {
      filter.appliedInSheet = appliedInSheet === 'true' || appliedInSheet === true;
    }
    if (jobsVisible && jobsVisible !== 'All' && jobsVisible !== 'all') {
      filter.jobsVisible = { $regex: String(jobsVisible).trim(), $options: 'i' };
    }
    if (hasJobs === 'true') filter.jobCount = { $gt: 0 };
    if (search && String(search).trim()) {
      const q = String(search).trim();
      filter.$or = [
        { name: { $regex: q, $options: 'i' } },
        { sheetStatusNotes: { $regex: q, $options: 'i' } },
        { jobsCheckNotes: { $regex: q, $options: 'i' } },
        { locations: { $regex: q, $options: 'i' } },
      ];
    }

    let sortObj = { approxCtcLPA: -1, jobCount: -1, name: 1 };
    if (sortBy === 'jobCount' || sortBy === 'jobs') {
      sortObj = { jobCount: -1, approxCtcLPA: -1 };
    } else if (sortBy === 'name') {
      sortObj = { name: 1 };
    }

    const companies = await Company.find(filter)
      .sort(sortObj)
      .limit(Math.min(1000, Number(limit) || 500))
      .lean();

    res.json({
      companies,
      total: companies.length,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/companies/manual-check
// Companies the job agent cannot read (workbook sheet 'Not Auto-Tracked'), for checking by hand.
// Never-checked first, then the longest-unchecked; "due" = not checked in the last 7 days.
router.get('/manual-check', async (req, res) => {
  try {
    const list = await Company.find({ autoTracked: false, skipped: { $ne: true } }).lean();
    const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
    const isDue = (c) => {
      const s = c.manualCheck?.status || 'Not checked';
      if (s === 'Skip' || s === 'Applied') return false;
      const t = c.manualCheck?.lastCheckedAt ? new Date(c.manualCheck.lastCheckedAt).getTime() : 0;
      return t < weekAgo;
    };
    const ctc = (c) => (typeof c.approxCtcLPA === 'number' ? c.approxCtcLPA : parseFloat(c.approxCtcLPA) || 0);
    list.sort((a, b) => {
      const ta = a.manualCheck?.lastCheckedAt ? new Date(a.manualCheck.lastCheckedAt).getTime() : 0;
      const tb = b.manualCheck?.lastCheckedAt ? new Date(b.manualCheck.lastCheckedAt).getTime() : 0;
      return ta - tb || ctc(b) - ctc(a) || a.name.localeCompare(b.name);
    });
    const companies = list.map((c) => ({ ...c, due: isDue(c) }));
    const counts = {
      total: companies.length,
      due: companies.filter((c) => c.due).length,
      neverChecked: companies.filter((c) => !c.manualCheck?.lastCheckedAt).length,
      foundRoles: companies.filter((c) => c.manualCheck?.status === 'Found roles').length,
      applied: companies.filter((c) => c.manualCheck?.status === 'Applied').length,
    };
    res.json({ companies, counts });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/companies/:id/manual-check  { status?, notes?, checked?: true }
// Setting a status or checked=true stamps "last checked" with the current time.
router.patch('/:id/manual-check', async (req, res) => {
  try {
    const { status, notes, checked } = req.body || {};
    const STATUSES = ['Not checked', 'No relevant roles', 'Found roles', 'Applied', 'Skip'];
    const set = {};
    if (status !== undefined) {
      if (!STATUSES.includes(status)) return res.status(400).json({ error: `status must be one of ${STATUSES.join(', ')}` });
      set['manualCheck.status'] = status;
      if (status !== 'Not checked') set['manualCheck.lastCheckedAt'] = new Date();
    }
    if (notes !== undefined) set['manualCheck.notes'] = String(notes).slice(0, 2000);
    if (checked === true) set['manualCheck.lastCheckedAt'] = new Date();
    if (checked === false) set['manualCheck.lastCheckedAt'] = null;
    const company = await Company.findByIdAndUpdate(req.params.id, { $set: set }, { new: true }).lean();
    if (!company) return res.status(404).json({ error: 'Company not found' });
    res.json({ company });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/companies
router.post('/', async (req, res) => {
  try {
    const body = req.body || {};
    if (!body.name || !String(body.name).trim()) {
      return res.status(400).json({ error: 'Company name is required' });
    }

    const name = String(body.name).trim();
    const detected = detectPlatformAndToken(body.careerUrl || '', name);

    const approxNum = parseFloat(body.approxCtcLPA);
    let ctcBand = body.ctcBand || 'Other';
    if ((!ctcBand || ctcBand === 'Other') && !isNaN(approxNum)) {
      if (approxNum >= 60) ctcBand = '60+ LPA';
      else if (approxNum >= 30) ctcBand = '30-60 LPA';
      else if (approxNum >= 20) ctcBand = '20-30 LPA';
    }

    const company = await Company.findOneAndUpdate(
      { name },
      {
        $set: {
          name,
          ctcBand,
          approxCtcLPA: !isNaN(approxNum) ? approxNum : body.approxCtcLPA || null,
          careerUrl: body.careerUrl || '',
          linkedinUrl: body.linkedinUrl || '',
          platform: body.platform || detected.platform,
          boardToken: body.boardToken || detected.boardToken,
          priority: body.priority || (ctcBand === '60+ LPA' ? 'High' : 'Medium'),
          locations: body.locations || 'India',
          appliedInSheet: Boolean(body.appliedInSheet),
          referralNotes: body.referralNotes || '',
          sheetStatusNotes: body.sheetStatusNotes || '',
          jobsVisible: body.jobsVisible || '',
          jobsCheckNotes: body.jobsCheckNotes || '',
        },
      },
      { upsert: true, new: true }
    );

    res.status(201).json({ company });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/companies/:id
router.put('/:id', async (req, res) => {
  try {
    const updates = { ...req.body };
    delete updates._id;

    const company = await Company.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    );

    if (!company) {
      return res.status(404).json({ error: 'Company not found' });
    }

    res.json({ company });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
