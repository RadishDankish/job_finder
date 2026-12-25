require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');

const { runFullSync, cleanupJobs, sqliteChangedSinceSync } = require('./services/dataSyncService');

const dashboardRoutes = require('./routes/dashboard');
const applicationsRoutes = require('./routes/applications');
const jobsRoutes = require('./routes/jobs');
const importRoutes = require('./routes/import');
const discoveryRoutes = require('./routes/discovery');
const companiesRoutes = require('./routes/companies');
const outreachRoutes = require('./routes/outreach');
const profileRoutes = require('./routes/profile');
const bridgeRoutes = require('./routes/bridge');
const exportRoutes = require('./routes/export');
const bookmarkletRoutes = require('./routes/bookmarklet');
const matchRoutes = require('./routes/match');
const digestRoutes = require('./routes/digest');
const judgeRoutes = require('./routes/judge');
const questionsRoutes = require('./routes/questions');

const app = express();
const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/job_finder_os';

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// API Routes
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/applications', applicationsRoutes);
app.use('/api/jobs', jobsRoutes);
app.use('/api/import', importRoutes);
app.use('/api/discovery', discoveryRoutes);
app.use('/api/companies', companiesRoutes);
app.use('/api/outreach', outreachRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/bridge', bridgeRoutes);
app.use('/api/export', exportRoutes);
app.use('/api/bookmarklet', bookmarkletRoutes);
app.use('/api/match', matchRoutes);
app.use('/api/digest', digestRoutes);
app.use('/api/judge', judgeRoutes);
app.use('/api/questions', questionsRoutes);

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    uptimeSec: Math.floor(process.uptime()),
    version: '2.6',
  });
});

// 404 JSON for unmatched /api routes (kept before SPA fallback)
app.use('/api', (req, res) => {
  res.status(404).json({ error: `API route not found: /api${req.url}` });
});

// Production single-service mode: serve the built React app if it exists
const distDir = path.join(__dirname, '..', 'client', 'dist');
if (require('fs').existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
  console.log(
    `[Static] Serving client production build from ../client/dist — open http://localhost:${PORT}`
  );
}

async function startServer() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log(`[MongoDB] Connected to ${MONGO_URI}`);

    // First start, or the Python agent ran since the last sync: bring its jobs in.
    // A failed sync must not stop the website; it then shows the jobs it already has.
    try {
      await runFullSync({ force: sqliteChangedSinceSync() });
    } catch (e) {
      console.error('[DataSync] skipped:', e.message);
    }
    // Drop any stored job that fails the current location / role rules (e.g. after
    // preferences.yaml changed, or data saved by an older version).
    try {
      const c = await cleanupJobs();
      if (c.removed) console.log(`[Cleanup] Removed ${c.removed} jobs outside your preferences`, c.reasons);
    } catch (e) {
      console.error('[Cleanup] skipped:', e.message);
    }

    app.listen(PORT, () => {
      console.log(`[Server] Job Finder OS API running on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('[Server Startup Error]:', err);
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = { app, startServer };
