const fs = require('fs');
const { spawn } = require('child_process');
const { DatabaseSync } = require('node:sqlite');
const {
  runFullSync,
  getRecentScrapeRuns,
  EXCEL_PATH,
  SQLITE_PATH,
  JOB_AGENT_DIR,
} = require('./dataSyncService');

const bridgeState = {
  isRunning: false,
  pid: null,
  lastRunStartedAt: null,
  lastRunCompletedAt: null,
  lastRunStatus: 'idle', // 'idle' | 'running' | 'completed' | 'failed'
  lastRunArgs: [],
  lastRunLogs: [],
  lastSyncSummary: null,
};

function getSqliteCounts() {
  if (!fs.existsSync(SQLITE_PATH)) {
    return { exists: false, companies: 0, jobs: 0, jobMatches: 0, scrapeRuns: 0 };
  }
  try {
    const db = new DatabaseSync(SQLITE_PATH, { open: true });
    const companies = db.prepare('SELECT COUNT(*) as c FROM companies').get()?.c || 0;
    const jobs = db.prepare('SELECT COUNT(*) as c FROM jobs').get()?.c || 0;
    const jobMatches = db.prepare('SELECT COUNT(*) as c FROM job_matches').get()?.c || 0;
    const scrapeRuns = db.prepare('SELECT COUNT(*) as c FROM scrape_runs').get()?.c || 0;
    db.close();
    const stat = fs.statSync(SQLITE_PATH);
    return {
      exists: true,
      path: SQLITE_PATH,
      sizeMB: Math.round((stat.size / (1024 * 1024)) * 100) / 100,
      lastModified: stat.mtime,
      companies,
      jobs,
      jobMatches,
      scrapeRuns,
    };
  } catch (err) {
    return { exists: true, error: err.message, companies: 0, jobs: 0, jobMatches: 0, scrapeRuns: 0 };
  }
}

function getBridgeStatus() {
  const sqliteInfo = getSqliteCounts();
  const excelExists = fs.existsSync(EXCEL_PATH);
  const excelStat = excelExists ? fs.statSync(EXCEL_PATH) : null;
  const recentScrapeRuns = getRecentScrapeRuns(12);

  return {
    pythonAgentDir: JOB_AGENT_DIR,
    sqlite: sqliteInfo,
    excel: {
      exists: excelExists,
      path: EXCEL_PATH,
      lastModified: excelStat ? excelStat.mtime : null,
    },
    runner: {
      isRunning: bridgeState.isRunning,
      pid: bridgeState.pid,
      lastRunStartedAt: bridgeState.lastRunStartedAt,
      lastRunCompletedAt: bridgeState.lastRunCompletedAt,
      lastRunStatus: bridgeState.lastRunStatus,
      lastRunArgs: bridgeState.lastRunArgs,
      lastRunLogs: bridgeState.lastRunLogs.slice(-40),
      progress: progressFromLogs(),
      externalPid: externalRunPid(),
      lastSyncSummary: bridgeState.lastSyncSummary,
    },
    recentScrapeRuns,
  };
}

const LOCK_PATH = require('path').join(JOB_AGENT_DIR, 'data', '.agent.lock');

// A scrape started outside the website (terminal / Task Scheduler) writes a pid lock file.
function externalRunPid() {
  try {
    const pid = parseInt(fs.readFileSync(LOCK_PATH, 'utf8'), 10);
    if (!pid || pid === bridgeState.pid) return null;
    process.kill(pid, 0); // throws if the process is gone (stale lock)
    return pid;
  } catch (_) {
    return null;
  }
}

function progressFromLogs() {
  let total = 0;
  let done = 0;
  for (const line of bridgeState.lastRunLogs) {
    const t = line.match(/Companies to check: (\d+)/);
    if (t) total = parseInt(t[1], 10);
    const d = line.match(/^\[(\d+)\] .+: (?:done|skipped)/);
    if (d) done = Math.max(done, parseInt(d[1], 10));
  }
  return { done, total };
}

function triggerPythonAgent({ companies = [], maxCompanies = null, sheet = 'Companies to Apply', test = false, sendEmail = false } = {}) {
  const external = externalRunPid();
  if (external) {
    return {
      started: false,
      message: `A scrape is already running outside the website (process ${external}). Wait for it to finish.`,
      runner: { isRunning: true, pid: external },
    };
  }
  if (bridgeState.isRunning) {
    return {
      started: false,
      message: 'Python job-agent is already running.',
      runner: bridgeState,
    };
  }

  const args = ['-m', 'src.main'];
  if (Array.isArray(companies) && companies.length > 0) {
    args.push('--companies', ...companies.map((c) => String(c).trim()).filter(Boolean));
  }
  // no implicit cap: only limit when the caller asked for a limit
  if (maxCompanies) {
    args.push('--max-companies', String(Number(maxCompanies)));
  }
  if (sheet) {
    args.push('--sheet', String(sheet));
  }
  if (test && (!companies || companies.length === 0)) {
    args.push('--test');
  }

  bridgeState.isRunning = true;
  bridgeState.lastRunStartedAt = new Date();
  bridgeState.lastRunCompletedAt = null;
  bridgeState.lastRunStatus = 'running';
  bridgeState.lastRunArgs = args;
  bridgeState.lastRunLogs = [`[${new Date().toISOString()}] Spawning: python ${args.join(' ')}`];

  const child = spawn('python', args, {
    cwd: JOB_AGENT_DIR,
    // email stays off unless explicitly requested (a full run would otherwise mail a huge digest)
    env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1', ...(sendEmail ? {} : { EMAIL_ENABLED: 'false' }) },
    windowsHide: true,
  });

  bridgeState.pid = child.pid;

  child.stdout.on('data', (chunk) => {
    const lines = chunk.toString().split(/\r?\n/).filter(Boolean);
    bridgeState.lastRunLogs.push(...lines);
    if (bridgeState.lastRunLogs.length > 100) {
      bridgeState.lastRunLogs = bridgeState.lastRunLogs.slice(-100);
    }
  });

  child.stderr.on('data', (chunk) => {
    const lines = chunk.toString().split(/\r?\n/).filter(Boolean);
    bridgeState.lastRunLogs.push(...lines.map((l) => `[stderr] ${l}`));
  });

  child.on('error', (err) => {
    bridgeState.isRunning = false;
    bridgeState.pid = null;
    bridgeState.lastRunCompletedAt = new Date();
    bridgeState.lastRunStatus = 'failed';
    bridgeState.lastRunLogs.push(`[error] ${err.message}`);
  });

  child.on('close', async (code) => {
    bridgeState.isRunning = false;
    bridgeState.pid = null;
    bridgeState.lastRunCompletedAt = new Date();
    bridgeState.lastRunStatus = code === 0 ? 'completed' : 'failed';
    bridgeState.lastRunLogs.push(`[exit] Python agent exited with code ${code}. Auto-syncing SQLite -> MongoDB...`);

    try {
      const syncResult = await runFullSync({ force: true });
      bridgeState.lastSyncSummary = syncResult;
      bridgeState.lastRunLogs.push(
        `[sync] Synced ${syncResult.companiesSynced} companies and ${syncResult.jobsSynced} jobs.`
      );
    } catch (syncErr) {
      bridgeState.lastRunLogs.push(`[sync-error] ${syncErr.message}`);
    }
  });

  return {
    started: true,
    pid: child.pid,
    command: `python ${args.join(' ')}`,
    runner: {
      isRunning: bridgeState.isRunning,
      pid: bridgeState.pid,
      lastRunStartedAt: bridgeState.lastRunStartedAt,
      lastRunStatus: bridgeState.lastRunStatus,
      lastRunArgs: bridgeState.lastRunArgs,
    },
  };
}

function isScrapeRunning() {
  return Boolean(bridgeState.isRunning || externalRunPid());
}

module.exports = {
  isScrapeRunning,
  getBridgeStatus,
  triggerPythonAgent,
  bridgeState,
};
