const express = require('express');
const router = express.Router();
const Profile = require('../models/Profile');
const {
  generateXrayLinks,
  generateOutreachTemplates,
} = require('../services/outreachService');

// GET /api/outreach/xray
router.get('/xray', async (req, res) => {
  try {
    const { company, university, location, role } = req.query;
    const profile = (await Profile.findOne().lean()) || {};
    const result = generateXrayLinks({
      company: company || 'Databricks',
      university: university || profile.university || 'IIIT Delhi',
      location: location || 'India',
      role: role || 'Software Engineer',
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/outreach/xray (supported as convenience alias)
router.post('/xray', async (req, res) => {
  try {
    const { company, university, location, role } = req.body || {};
    const profile = (await Profile.findOne().lean()) || {};
    const result = generateXrayLinks({
      company: company || 'Databricks',
      university: university || profile.university || 'IIIT Delhi',
      location: location || 'India',
      role: role || 'Software Engineer',
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/outreach/generate
router.post('/generate', async (req, res) => {
  try {
    const profile = (await Profile.findOne().lean()) || {};
    const result = generateOutreachTemplates({
      ...(req.body || {}),
      profile,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
