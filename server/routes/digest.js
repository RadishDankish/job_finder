const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const {
  JOB_AGENT_DIR,
  DIGEST_PATH,
  parsePythonDigest,
  buildNodeDigest,
} = require('../services/digestBuilderService');

// GET /api/digest/preview
router.get('/preview', async (req, res) => {
  try {
    let pythonFileExists = false;
    let generatedAt = new Date();
    let html = '';
    let stats = null;
    let source = 'node';

    try {
      pythonFileExists = fs.existsSync(DIGEST_PATH);
    } catch (_) {
      pythonFileExists = false;
    }

    if (pythonFileExists) {
      source = 'python';
      const htmlContent = fs.readFileSync(DIGEST_PATH, 'utf8');
      html = htmlContent;
      generatedAt = fs.statSync(DIGEST_PATH).mtime;
      stats = parsePythonDigest(htmlContent);
    } else {
      const built = await buildNodeDigest();
      html = built.html;
      stats = built.stats;
    }

    res.json({
      exists: pythonFileExists,
      source,
      generatedAt,
      html,
      stats,
    });
  } catch (err) {
    console.error('[Digest Preview Error]:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/digest/generate — fresh Node-built digest (does NOT touch the python file)
router.post('/generate', async (req, res) => {
  try {
    const { html, stats } = await buildNodeDigest();
    let pythonFileExists = false;
    try {
      pythonFileExists = fs.existsSync(DIGEST_PATH);
    } catch (_) {}

    res.json({
      exists: pythonFileExists,
      source: 'node',
      generatedAt: new Date(),
      html,
      stats,
    });
  } catch (err) {
    console.error('[Digest Generate Error]:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/digest/send — safe: only emails via the python pipeline when it has an email-only CLI path
router.post('/send', async (req, res) => {
  try {
    const envPath = path.join(JOB_AGENT_DIR, '.env');
    let envRaw = '';
    try {
      envRaw = fs.readFileSync(envPath, 'utf8');
    } catch (_) {
      envRaw = '';
    }

    const readEnv = (key) => {
      const m = envRaw.match(new RegExp(`^\\s*${key}=(.*)$`, 'm'));
      return m ? m[1].trim() : '';
    };

    const smtpConfigured = Boolean(readEnv('SMTP_HOST') && readEnv('SMTP_USER') && readEnv('SMTP_PASSWORD'));
    const emailEnabled = (readEnv('EMAIL_ENABLED') || 'true').toLowerCase() !== 'false';
    const configured = smtpConfigured && emailEnabled;

    if (!configured) {
      return res.json({
        configured: false,
        message: 'SMTP not configured in job-agent/.env',
      });
    }

    // Inspect the python CLI for a lightweight email-only flag before spawning anything.
    const mainPyPath = path.join(JOB_AGENT_DIR, 'src', 'main.py');
    let emailOnlyFlag = null;
    try {
      if (fs.existsSync(mainPyPath)) {
        const mainPy = fs.readFileSync(mainPyPath, 'utf8');
        const declaredArgs = [...mainPy.matchAll(/add_argument\(\s*['"](--[\w-]+)['"]/g)].map(
          (m) => m[1]
        );
        emailOnlyFlag =
          declaredArgs.find((a) => /e-?mail/i.test(a) && !/enabled/i.test(a)) || null;
      }
    } catch (_) {
      emailOnlyFlag = null;
    }

    if (emailOnlyFlag) {
      try {
        const child = spawn('python', ['src/main.py', emailOnlyFlag], {
          cwd: JOB_AGENT_DIR,
          detached: true,
          stdio: 'ignore',
        });
        child.unref();
        return res.json({
          configured: true,
          sent: true,
          message: `Dispatched the python email step (${emailOnlyFlag}) in the background.`,
        });
      } catch (spawnErr) {
        return res.json({
          configured: true,
          sent: false,
          message: `SMTP configured, but the email step could not be spawned: ${spawnErr.message}`,
        });
      }
    }

    return res.json({
      configured: true,
      sent: false,
      message:
        'SMTP configured — full digest email is dispatched by the python pipeline during its daily run. Use Run Python Discovery Scraper in Company Watchlist to trigger a full cycle.',
    });
  } catch (err) {
    console.error('[Digest Send Error]:', err);
    res.json({
      configured: false,
      sent: false,
      message: `Digest send skipped safely: ${err.message}`,
    });
  }
});

module.exports = router;
