const fs = require('fs');
const path = require('path');
const Job = require('../models/Job');
const Application = require('../models/Application');

const JOB_AGENT_DIR = path.resolve(__dirname, '..', '..', 'job-agent');
const DIGEST_PATH = path.join(JOB_AGENT_DIR, 'output', 'last_digest.html');

const ALL_STAGES = [
  'Wishlist',
  'Referral Pending',
  'Applied',
  'Online Assessment',
  'Interviewing',
  'Offer',
  'Rejected',
  'Ghosted',
];

function escapeHtml(s = '') {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ---------- Python digest parsing ----------

function parsePythonDigest(html = '') {
  const jobsInDigest = (html.match(/<li>/gi) || []).length;
  const highMatches = (html.match(/\[HIGH\]/gi) || []).length;
  const titles = [...html.matchAll(/<b>([^<]{1,180})<\/b>/g)].map((m) => m[1]);
  const internships = titles.filter((t) =>
    /\b(intern|internship|co-?op|trainee|apprentice|summer|winter)\b/i.test(t)
  ).length;
  const fullTime = Math.max(0, jobsInDigest - internships);
  const pMatch = html.match(/<p>([^<]*)<\/p>/i);
  const runSummary = pMatch ? pMatch[1].replace(/\s+/g, ' ').trim() : '';

  return {
    jobsInDigest,
    highMatches,
    internships,
    fullTime,
    runSummary: runSummary || 'Python daily pipeline digest',
  };
}

// ---------- Node digest builder ----------

function section(title, innerHtml) {
  return `
  <div style="margin:0 0 24px 0;">
    <h2 style="margin:0 0 12px 0;font-size:16px;letter-spacing:1px;text-transform:uppercase;color:#22d3ee;border-bottom:1px solid #334155;padding-bottom:8px;">${escapeHtml(title)}</h2>
    ${innerHtml}
  </div>`;
}

function jobItem(job) {
  const badgeColor = job.matchLevel === 'HIGH' ? '#4ade80' : job.matchLevel === 'MEDIUM' ? '#facc15' : '#94a3b8';
  return `
    <div style="background:#0f172a;border:1px solid #334155;border-radius:10px;padding:12px 16px;margin:0 0 10px 0;">
      <div style="font-size:15px;font-weight:600;color:#f1f5f9;">${escapeHtml(job.title)}</div>
      <div style="font-size:13px;color:#94a3b8;margin-top:3px;">
        ${escapeHtml(job.company)} • ${escapeHtml(job.roleType)} • ${escapeHtml(job.ctcBand || 'Other')} • ${escapeHtml(job.location || 'India')}
        <span style="color:${badgeColor};font-weight:700;"> ${job.matchScore}% match</span>
      </div>
      <div style="margin-top:8px;"><a href="${escapeHtml(job.url)}" style="color:#22d3ee;font-size:13px;text-decoration:none;">Apply →</a></div>
    </div>`;
}

function actionItem(a) {
  const color = a.priority === 'CRITICAL' ? '#f87171' : a.priority === 'HIGH' ? '#facc15' : '#94a3b8';
  return `
    <div style="border-left:3px solid ${color};background:#0f172a;border-radius:0 10px 10px 0;padding:10px 16px;margin:0 0 8px 0;">
      <div style="font-size:14px;font-weight:600;color:#f1f5f9;"><span style="color:${color};font-size:12px;">[${escapeHtml(a.priority)}]</span> ${escapeHtml(a.title)}</div>
      <div style="font-size:12px;color:#94a3b8;margin-top:2px;">${escapeHtml(a.subtitle)}</div>
    </div>`;
}

async function buildNodeDigest() {
  const now = new Date();
  const cutoff = new Date(now.getTime() - 48 * 3600 * 1000);
  const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 3600 * 1000);
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 3600 * 1000);

  // Fresh High-Match Drops (<48h)
  let freshJobs = await Job.find({
    matchLevel: 'HIGH',
    isTracked: false,
    postedAt: { $gte: cutoff }, // when it was posted, not when it was last seen
  })
    .sort({ matchScore: -1, firstSeen: -1 })
    .limit(10)
    .lean();
  const isFresh = freshJobs.length > 0;
  if (!freshJobs.length) {
    freshJobs = await Job.find({ matchLevel: 'HIGH', isTracked: false })
      .sort({ matchScore: -1, lastSeen: -1 })
      .limit(10)
      .lean();
  }
  if (!freshJobs.length) {
    freshJobs = await Job.find({ isTracked: false })
      .sort({ matchScore: -1, lastSeen: -1 })
      .limit(10)
      .lean();
  }

  // Action queue: OA deadlines + follow-ups
  const applications = await Application.find().sort({ updatedAt: -1 }).lean();
  const actions = [];
  for (const app of applications) {
    for (const r of app.rounds || []) {
      const isPending = ['Pending', 'Scheduled'].includes(r.status);
      const futureDeadline = r.deadlineAt && new Date(r.deadlineAt) >= now;
      if (isPending || futureDeadline) {
        const deadline = r.deadlineAt || r.scheduledAt || app.deadlineAt;
        const hoursLeft = deadline
          ? Math.max(1, Math.round((new Date(deadline) - now) / 3600000))
          : 24;
        actions.push({
          priority: hoursLeft <= 36 ? 'CRITICAL' : 'HIGH',
          title: `${r.roundType || 'Online Assessment'} (${r.platform || 'HackerRank'}) — ${app.company}`,
          subtitle: `${app.title} • Due in ~${hoursLeft}h`,
        });
      }
    }
    if (app.stage === 'Referral Pending') {
      const waiting = Math.max(0, Math.round((now - new Date(app.createdAt || now)) / 86400000));
      if (waiting >= 3 || (app.nextFollowUpAt && new Date(app.nextFollowUpAt) <= now)) {
        actions.push({
          priority: 'HIGH',
          title: `Follow up on pending referral at ${app.company} (${waiting}d waiting)`,
          subtitle: `${app.title} • Ping alumni/referrer or apply directly`,
        });
      }
    }
    if (['Applied', 'Interviewing'].includes(app.stage)) {
      const followUpDue = app.nextFollowUpAt && new Date(app.nextFollowUpAt) <= now;
      const stale = app.stage === 'Applied' && app.appliedAt && new Date(app.appliedAt) <= sevenDaysAgo;
      if (followUpDue || stale) {
        actions.push({
          priority: app.priority === 'Dream' ? 'HIGH' : 'MEDIUM',
          title: `Follow up with ${app.company} recruiter (${app.stage})`,
          subtitle: `${app.title} • Send a polite status check / cold email to the Hiring Manager`,
        });
      }
    }
  }
  const prioOrder = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 };
  actions.sort((a, b) => (prioOrder[a.priority] ?? 3) - (prioOrder[b.priority] ?? 3));
  const topActions = actions.slice(0, 10);

  // Pipeline snapshot
  const stageCounts = {};
  for (const s of ALL_STAGES) stageCounts[s] = 0;
  for (const app of applications) {
    const st = app.stage || 'Wishlist';
    if (stageCounts[st] === undefined) stageCounts[st] = 0;
    stageCounts[st] += 1;
  }
  const pipelineHtml = ALL_STAGES.filter((s) => stageCounts[s] > 0)
    .map(
      (s) =>
        `<span style="display:inline-block;background:#0f172a;border:1px solid #334155;border-radius:999px;padding:6px 14px;margin:0 8px 8px 0;font-size:13px;color:#e2e8f0;"><b style="color:#22d3ee;">${stageCounts[s]}</b> ${escapeHtml(s)}</span>`
    )
    .join('') || '<div style="color:#94a3b8;font-size:13px;">No tracked applications yet.</div>';

  // Skill Gap Radar (top 5 missing market skills)
  const skillJobs = await Job.find({ matchLevel: { $in: ['HIGH', 'MEDIUM'] } })
    .select('missingSkills')
    .limit(600)
    .lean();
  const missingFreq = new Map();
  for (const j of skillJobs) {
    for (const s of j.missingSkills || []) {
      if (!s || s.toLowerCase() === 'c') continue;
      missingFreq.set(s, (missingFreq.get(s) || 0) + 1);
    }
  }
  const topMissing = [...missingFreq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const maxMissing = topMissing.length ? topMissing[0][1] : 1;
  const radarHtml = topMissing
    .map(
      ([skill, count]) => `
    <div style="margin:0 0 10px 0;">
      <div style="display:flex;justify-content:space-between;font-size:13px;color:#e2e8f0;margin-bottom:4px;">
        <span>${escapeHtml(skill)}</span><span style="color:#94a3b8;">${count} roles</span>
      </div>
      <div style="background:#0f172a;border-radius:999px;height:8px;">
        <div style="width:${Math.round((count / maxMissing) * 100)}%;background:linear-gradient(90deg,#22d3ee,#6366f1);border-radius:999px;height:8px;"></div>
      </div>
    </div>`
    )
    .join('') || '<div style="color:#94a3b8;font-size:13px;">No skill gaps detected.</div>';

  const today = now.toISOString().slice(0, 10);
  const totalJobs = await Job.countDocuments();

  const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CareerOS Daily Digest</title></head>
<body style="margin:0;padding:24px 12px;background:#0b1120;font-family:'Segoe UI',system-ui,-apple-system,sans-serif;">
  <div style="max-width:640px;margin:0 auto;background:#1e293b;border:1px solid #334155;border-radius:16px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,#0e7490,#4f46e5);padding:28px 32px;">
      <div style="font-size:24px;font-weight:800;color:#ffffff;letter-spacing:.5px;">CareerOS Daily Digest</div>
      <div style="color:#dbeafe;font-size:13px;margin-top:6px;">${escapeHtml(today)} • ${freshJobs.length} ${isFresh ? 'fresh drops' : 'top matches'} • ${topActions.length} actions waiting</div>
    </div>
    <div style="padding:28px 32px;">
      ${section(isFresh ? 'Fresh High-Match Drops (<48h)' : 'Top matches', freshJobs.map(jobItem).join('') || '<div style="color:#94a3b8;font-size:13px;">No fresh untracked high-match jobs right now — run the discovery scraper.</div>')}
      ${section('Your Action Queue', topActions.map(actionItem).join('') || '<div style="color:#94a3b8;font-size:13px;">Nothing urgent — you are all caught up.</div>')}
      ${section('Pipeline Snapshot', pipelineHtml)}
      ${section('Skill Gap Radar', radarHtml)}
    </div>
    <div style="padding:16px 32px;border-top:1px solid #334155;color:#64748b;font-size:12px;text-align:center;">
      Sent by CareerOS • Job &amp; Internship Discovery + Conversion OS
    </div>
  </div>
</body></html>`;

  const stats = {
    jobsInDigest: freshJobs.length,
    highMatches: freshJobs.filter((j) => j.matchLevel === 'HIGH').length,
    internships: freshJobs.filter((j) => j.roleType === 'Internship').length,
    fullTime: freshJobs.filter((j) => j.roleType !== 'Internship').length,
    runSummary: `${applications.length} tracked applications • ${totalJobs} jobs in DB • ${actions.length} action items • ${stageCounts['Applied'] || 0} applied`,
  };

  return { html, stats };
}

module.exports = {
  JOB_AGENT_DIR,
  DIGEST_PATH,
  parsePythonDigest,
  buildNodeDigest,
};
