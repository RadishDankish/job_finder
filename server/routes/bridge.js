const express = require('express');
const router = express.Router();
const { runFullSync } = require('../services/dataSyncService');
const { getBridgeStatus, triggerPythonAgent } = require('../services/pythonBridgeService');

// GET /api/bridge/status
router.get('/status', (req, res) => {
  try {
    const status = getBridgeStatus();
    res.json(status);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/bridge/sync-sqlite
router.post('/sync-sqlite', async (req, res) => {
  try {
    const force = req.body?.force !== false;
    const summary = await runFullSync({ force });
    res.json({
      success: true,
      ...summary,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/bridge/run-python
router.post('/run-python', (req, res) => {
  try {
    const { companies, maxCompanies, sheet, test, ctcBand, sendEmail } = req.body || {};
    const BANDS = ['60+ LPA', '30-60 LPA', '20-30 LPA'];
    const companyList = Array.isArray(companies)
      ? companies
      : typeof companies === 'string' && companies.trim()
      ? companies.split(',').map((c) => c.trim()).filter(Boolean)
      : [];

    const result = triggerPythonAgent({
      companies: companyList,
      maxCompanies: maxCompanies || null,
      sheet: sheet || (BANDS.includes(ctcBand) ? ctcBand : 'Companies to Apply'),
      test: Boolean(test),
      sendEmail: sendEmail === true,
    });

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
