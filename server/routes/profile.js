const express = require('express');
const router = express.Router();
const Profile = require('../models/Profile');
const Job = require('../models/Job');
const Application = require('../models/Application');
const { scoreJobAgainstProfile } = require('../services/skillDictionary');
const { getPreferences, writePreferenceList } = require('../services/jobFilter');
const { cleanupJobs } = require('../services/dataSyncService');
const { resumeFacts, applyResume } = require('../services/resumeProfile');

// preferences.yaml is the single source of truth for locations / roles: the profile
// shows its values and edits are written back, so the Python agent and the website
// always filter with the same preferences.
function withPrefs(profile) {
  try {
    const prefs = getPreferences();
    return {
      ...profile,
      targetLocations: prefs.locations || profile.targetLocations || [],
      targetRoles: prefs.roles || profile.targetRoles || [],
      maxExperienceYears: typeof prefs.experience?.max_years === 'number' ? prefs.experience.max_years : profile.maxExperienceYears,
    };
  } catch (_) {
    return profile;
  }
}

// GET /api/profile
router.get('/', async (req, res) => {
  try {
    let profile = await Profile.findOne().lean();
    if (!profile) {
      const facts = resumeFacts();
      profile = await Profile.create({ name: facts.name, ...applyResume({}, [], facts) });
    }
    res.json({ profile: withPrefs(profile.toObject ? profile.toObject() : profile) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/profile
router.put('/', async (req, res) => {
  try {
    const updates = { ...req.body };
    for (const k of ['_id', 'imported', 'createdAt', 'updatedAt', '__v']) delete updates[k];

    let profile = await Profile.findOne();
    if (!profile) {
      profile = await Profile.create(updates);
    } else {
      Object.assign(profile, updates);
      await profile.save();
    }

    let prefsChanged = false;
    if (Array.isArray(updates.targetLocations)) prefsChanged = writePreferenceList('locations', updates.targetLocations) || prefsChanged;
    if (Array.isArray(updates.targetRoles)) prefsChanged = writePreferenceList('roles', updates.targetRoles) || prefsChanged;
    let cleanup = null;
    if (prefsChanged) cleanup = await cleanupJobs();

    res.json({ profile: withPrefs(profile.toObject()), preferencesUpdated: prefsChanged, cleanup });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/profile/rescore
router.post('/rescore', async (req, res) => {
  try {
    const profile = await Profile.findOne().lean();
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found' });
    }

    // first drop untracked jobs that no longer fit the location / role rules
    const cleanup = await cleanupJobs();
    const jobs = await Job.find().lean();
    const bulkOps = [];
    let highCount = 0;
    let mediumCount = 0;
    let lowCount = 0;

    for (const j of jobs) {
      const scored = scoreJobAgainstProfile(
        {
          title: j.title,
          company: j.company,
          postedAt: j.postedAt,
          description: j.description,
          location: j.location,
          eligibility: j.eligibility,
        },
        profile
      );

      if (scored.matchLevel === 'HIGH') highCount++;
      else if (scored.matchLevel === 'MEDIUM') mediumCount++;
      else lowCount++;

      bulkOps.push({
        updateOne: {
          filter: { _id: j._id },
          update: {
            $set: {
              matchScore: scored.matchScore,
              matchLevel: scored.matchLevel,
              matchedSkills: scored.matchedSkills,
              missingSkills: scored.missingSkills,
              matchExplanation: scored.matchExplanation,
              roleTier: scored.roleTier,
              locationStatus: scored.locationStatus,
              locationReason: scored.locationReason,
            },
          },
        },
      });
    }

    const BATCH = 500;
    for (let i = 0; i < bulkOps.length; i += BATCH) {
      await Job.bulkWrite(bulkOps.slice(i, i + BATCH), { ordered: false });
    }

    // Also update Applications
    const apps = await Application.find().lean();
    const appOps = [];
    for (const a of apps) {
      const scored = scoreJobAgainstProfile(
        {
          title: a.title,
          description: a.description,
          location: a.location,
        },
        profile
      );
      appOps.push({
        updateOne: {
          filter: { _id: a._id },
          update: {
            $set: {
              matchScore: scored.matchScore,
              matchedSkills: scored.matchedSkills,
              missingSkills: scored.missingSkills,
            },
          },
        },
      });
    }
    if (appOps.length > 0) {
      await Application.bulkWrite(appOps, { ordered: false });
    }

    res.json({
      rescoredJobs: jobs.length,
      removedJobs: cleanup.removed,
      rescoredApplications: apps.length,
      breakdown: {
        HIGH: highCount,
        MEDIUM: mediumCount,
        LOW: lowCount,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
