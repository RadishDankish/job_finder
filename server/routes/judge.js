const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');
const Profile = require('../models/Profile');
const { scoreJobAgainstProfile } = require('../services/skillDictionary');

const JOB_AGENT_DIR = path.resolve(__dirname, '..', '..', 'job-agent');
const DATASET_PATH = path.join(JOB_AGENT_DIR, 'data', 'evaluation_dataset.csv');

const { classifyTitle, evaluateLocation, getPreferences } = require('../services/jobFilter');

// Same decision path as the live pipeline: shared location rules -> shared role rules -> skills.
function predictCase(row = {}, profile = {}) {
  const title = String(row.title || '').trim();
  const location = String(row.location || '').trim();
  const description = String(row.description || '');
  const prefs = getPreferences();

  const loc = evaluateLocation(location, prefs.locations, { title });
  if (loc.status === 'reject') {
    return { predicted: 'NOT_RELEVANT', explanation: `Location "${location}" — ${loc.reason}.` };
  }
  const role = classifyTitle(title);
  if (role.tier === 'reject') {
    return { predicted: 'NOT_RELEVANT', explanation: `Role "${title}" — ${role.reason}.` };
  }
  const scored = scoreJobAgainstProfile({ title, description, location }, profile);
  if (!scored.keep) return { predicted: 'NOT_RELEVANT', explanation: `${role.reason}; not kept by the matching rules.` };
  return {
    predicted: 'RELEVANT',
    explanation: `${role.reason}; ${loc.reason}; fit ${scored.matchScore}/100 (${scored.matchLevel})${
      scored.matchedSkills.length ? `, skills: ${scored.matchedSkills.slice(0, 4).join(', ')}` : ''}.`,
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

// GET /api/judge/metrics
router.get('/metrics', async (req, res) => {
  try {
    let csvRaw;
    try {
      csvRaw = fs.readFileSync(DATASET_PATH, 'utf8');
    } catch (_) {
      return res.status(200).json({
        metrics: null,
        cases: [],
        error: 'evaluation_dataset.csv not found',
      });
    }

    const wb = XLSX.read(csvRaw, { type: 'string' });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
    if (!rows.length) {
      return res.status(200).json({
        metrics: null,
        cases: [],
        error: 'evaluation_dataset.csv not found',
      });
    }

    const profile = (await Profile.findOne().lean()) || {};

    const cases = [];
    let tp = 0;
    let fp = 0;
    let tn = 0;
    let fn = 0;

    for (const row of rows) {
      const actual = String(row.expected || '').trim().toLowerCase() === 'relevant'
        ? 'RELEVANT'
        : 'NOT_RELEVANT';
      const { predicted, explanation } = predictCase(row, profile);
      const correct = predicted === actual;

      if (predicted === 'RELEVANT' && actual === 'RELEVANT') tp++;
      else if (predicted === 'RELEVANT' && actual === 'NOT_RELEVANT') fp++;
      else if (predicted === 'NOT_RELEVANT' && actual === 'NOT_RELEVANT') tn++;
      else fn++;

      cases.push({
        company: String(row.company || '').trim(),
        title: String(row.title || '').trim(),
        actual,
        predicted,
        correct,
        explanation,
      });
    }

    const precision = tp + fp > 0 ? round2(tp / (tp + fp)) : 0;
    const recall = tp + fn > 0 ? round2(tp / (tp + fn)) : 0;
    const f1 = precision + recall > 0 ? round2((2 * precision * recall) / (precision + recall)) : 0;
    const accuracy = cases.length > 0 ? round2((tp + tn) / cases.length) : 0;

    res.json({
      metrics: {
        precision,
        recall,
        f1,
        accuracy,
        tp,
        fp,
        tn,
        fn,
        totalCases: cases.length,
      },
      cases,
    });
  } catch (err) {
    console.error('[Judge Metrics Error]:', err);
    res.status(200).json({
      metrics: null,
      cases: [],
      error: `Judge evaluation failed: ${err.message}`,
    });
  }
});

module.exports = router;
