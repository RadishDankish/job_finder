const express = require('express');
const router = express.Router();
const Application = require('../models/Application');
const Job = require('../models/Job');
const Company = require('../models/Company');
const Profile = require('../models/Profile');
const {
  classifyRoleType,
  classifyWorkMode,
  scoreJobAgainstProfile,
  extractCompensationAndMeta,
} = require('../services/skillDictionary');

// GET /api/applications
router.get('/', async (req, res) => {
  try {
    const { stage, roleType, ctcBand, priority, workMode, search } = req.query;
    const filter = {};

    if (stage && stage !== 'All' && stage !== 'all') filter.stage = stage;
    if (roleType && roleType !== 'All' && roleType !== 'all') filter.roleType = roleType;
    if (ctcBand && ctcBand !== 'All' && ctcBand !== 'all') filter.ctcBand = ctcBand;
    if (priority && priority !== 'All' && priority !== 'all') filter.priority = priority;
    if (workMode && workMode !== 'All' && workMode !== 'all') filter.workMode = workMode;

    if (search && String(search).trim()) {
      const q = String(search).trim();
      filter.$or = [
        { company: { $regex: q, $options: 'i' } },
        { title: { $regex: q, $options: 'i' } },
        { location: { $regex: q, $options: 'i' } },
        { notes: { $regex: q, $options: 'i' } },
      ];
    }

    const applications = await Application.find(filter)
      .sort({ updatedAt: -1 })
      .lean();

    res.json({
      applications,
      total: applications.length,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/applications/:id
router.get('/:id', async (req, res) => {
  try {
    const application = await Application.findById(req.params.id).lean();
    if (!application) {
      return res.status(404).json({ error: 'Application not found' });
    }
    res.json({ application });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/applications
router.post('/', async (req, res) => {
  try {
    const body = req.body || {};
    const companyName = String(body.company || 'Tech Company').trim();
    const title = String(body.title || 'Software Engineer').trim();

    const companyDoc = await Company.findOne({
      name: { $regex: `^${companyName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
    }).lean();

    const roleType =
      body.roleType || classifyRoleType(title, '', body.description || '');
    const workMode =
      body.workMode || classifyWorkMode(body.location || '', title, body.description || '');

    let matchScore = body.matchScore;
    let matchedSkills = body.matchedSkills;
    let missingSkills = body.missingSkills;

    if (typeof matchScore !== 'number' || !Array.isArray(matchedSkills)) {
      const profile = (await Profile.findOne().lean()) || {};
      const scored = scoreJobAgainstProfile(
        {
          title,
          description: body.description || '',
          location: body.location || '',
        },
        profile
      );
      matchScore = scored.matchScore;
      matchedSkills = scored.matchedSkills;
      missingSkills = scored.missingSkills;
    }

    const compMeta = extractCompensationAndMeta(
      `${title} ${body.description || ''}`,
      roleType,
      companyDoc
    );

    const appData = {
      ...body,
      company: companyDoc ? companyDoc.name : companyName,
      title,
      roleType,
      workMode,
      ctcBand: body.ctcBand || companyDoc?.ctcBand || compMeta.ctcBand || 'Other',
      matchScore,
      matchedSkills,
      missingSkills,
      internshipMeta: {
        ...compMeta.internshipMeta,
        ...(body.internshipMeta || {}),
      },
      fullTimeMeta: {
        ...compMeta.fullTimeMeta,
        ...(body.fullTimeMeta || {}),
      },
    };

    if (appData.stage === 'Applied' && !appData.appliedAt) {
      appData.appliedAt = new Date();
    }

    const application = await Application.create(appData);

    if (body.jobId) {
      await Job.updateOne(
        { _id: body.jobId },
        { $set: { isTracked: true, applicationId: application._id } }
      );
    }

    res.status(201).json({ application });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/applications/:id
router.put('/:id', async (req, res) => {
  try {
    const updates = { ...req.body };
    delete updates._id;

    if (updates.stage === 'Applied' && !updates.appliedAt) {
      const existing = await Application.findById(req.params.id).lean();
      if (existing && !existing.appliedAt) {
        updates.appliedAt = new Date();
      }
    }

    const application = await Application.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    );

    if (!application) {
      return res.status(404).json({ error: 'Application not found' });
    }

    res.json({ application });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/applications/:id
router.delete('/:id', async (req, res) => {
  try {
    const application = await Application.findByIdAndDelete(req.params.id);
    if (!application) {
      return res.status(404).json({ error: 'Application not found' });
    }

    if (application.jobId) {
      await Job.updateOne(
        { _id: application.jobId },
        { $set: { isTracked: false, applicationId: null } }
      );
    }

    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---- Sub-routes: OA & Interview Rounds ----

// POST /api/applications/:id/rounds
router.post('/:id/rounds', async (req, res) => {
  try {
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ error: 'Application not found' });
    }

    const nextNum = (application.rounds?.length || 0) + 1;
    const roundPayload = {
      roundNumber: req.body.roundNumber || nextNum,
      roundType: req.body.roundType || 'Online Assessment',
      platform: req.body.platform || 'HackerRank',
      scheduledAt: req.body.scheduledAt || null,
      deadlineAt: req.body.deadlineAt || null,
      status: req.body.status || 'Scheduled',
      score: req.body.score || '',
      topicsAsked: Array.isArray(req.body.topicsAsked)
        ? req.body.topicsAsked
        : String(req.body.topicsAsked || '')
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
      questionsLogged: req.body.questionsLogged || '',
      selfRating: Number(req.body.selfRating) || 3,
      notes: req.body.notes || '',
    };

    application.rounds.push(roundPayload);

    // Auto-advance stage if currently in Wishlist/Applied
    if (['Wishlist', 'Referral Pending', 'Applied'].includes(application.stage)) {
      application.stage =
        roundPayload.roundType.toLowerCase().includes('assessment') ||
        roundPayload.roundType.toLowerCase().includes('oa')
          ? 'Online Assessment'
          : 'Interviewing';
    }

    await application.save();
    res.status(201).json({
      application,
      round: application.rounds[application.rounds.length - 1],
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/applications/:id/rounds/:roundId
router.put('/:id/rounds/:roundId', async (req, res) => {
  try {
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ error: 'Application not found' });
    }

    const round = application.rounds.id(req.params.roundId);
    if (!round) {
      return res.status(404).json({ error: 'Round not found' });
    }

    const fields = [
      'roundNumber',
      'roundType',
      'platform',
      'scheduledAt',
      'deadlineAt',
      'status',
      'score',
      'questionsLogged',
      'selfRating',
      'notes',
    ];
    for (const f of fields) {
      if (req.body[f] !== undefined) {
        round[f] = req.body[f];
      }
    }
    if (req.body.topicsAsked !== undefined) {
      round.topicsAsked = Array.isArray(req.body.topicsAsked)
        ? req.body.topicsAsked
        : String(req.body.topicsAsked || '')
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean);
    }

    await application.save();
    res.json({ application, round });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/applications/:id/rounds/:roundId
router.delete('/:id/rounds/:roundId', async (req, res) => {
  try {
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ error: 'Application not found' });
    }

    application.rounds.pull({ _id: req.params.roundId });
    await application.save();
    res.json({ application });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---- Sub-routes: Referral & Recruiter Contacts ----

// POST /api/applications/:id/contacts
router.post('/:id/contacts', async (req, res) => {
  try {
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ error: 'Application not found' });
    }

    const contactPayload = {
      name: req.body.name || 'Contact',
      role: req.body.role || 'Software Engineer',
      category: req.body.category || 'College Alumni',
      linkedinUrl: req.body.linkedinUrl || '',
      email: req.body.email || '',
      status: req.body.status || 'Messaged',
      lastContactedAt: req.body.lastContactedAt || new Date(),
      notes: req.body.notes || '',
    };

    application.contacts.push(contactPayload);
    await application.save();

    res.status(201).json({
      application,
      contact: application.contacts[application.contacts.length - 1],
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/applications/:id/contacts/:contactId
router.put('/:id/contacts/:contactId', async (req, res) => {
  try {
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ error: 'Application not found' });
    }

    const contact = application.contacts.id(req.params.contactId);
    if (!contact) {
      return res.status(404).json({ error: 'Contact not found' });
    }

    const fields = ['name', 'role', 'category', 'linkedinUrl', 'email', 'status', 'lastContactedAt', 'notes'];
    for (const f of fields) {
      if (req.body[f] !== undefined) {
        contact[f] = req.body[f];
      }
    }

    await application.save();
    res.json({ application, contact });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/applications/:id/contacts/:contactId
router.delete('/:id/contacts/:contactId', async (req, res) => {
  try {
    const application = await Application.findById(req.params.id);
    if (!application) {
      return res.status(404).json({ error: 'Application not found' });
    }

    application.contacts.pull({ _id: req.params.contactId });
    await application.save();
    res.json({ application });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
