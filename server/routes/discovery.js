const express = require('express');
const router = express.Router();
const { pollAtsBoards } = require('../services/atsPollerService');
const { pollExternalFeeds } = require('../services/externalPollerService');
const { generateDorks } = require('../services/dorkGeneratorService');

// POST /api/discovery/poll-ats
router.post('/poll-ats', async (req, res) => {
  try {
    const { companyIds, companies, companyNames, limitPerCompany } = req.body || {};
    const result = await pollAtsBoards({
      companyIds: companyIds || [],
      companyNames: companyNames || companies || [],
      limitPerCompany: Number(limitPerCompany) || 35,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/discovery/poll-external
router.post('/poll-external', async (req, res) => {
  try {
    const result = await pollExternalFeeds();
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/discovery/dorks
router.get('/dorks', (req, res) => {
  try {
    const { roleType, skills, location, recency } = req.query;
    const result = generateDorks({
      roleType: roleType || 'Internship',
      skills: skills || 'Python, PyTorch, React',
      location: location || 'India',
      recency: recency || 'w',
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
