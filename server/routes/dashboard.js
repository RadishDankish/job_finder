const express = require('express');
const router = express.Router();
const Company = require('../models/Company');
const Job = require('../models/Job');
const Application = require('../models/Application');
const { getRecentScrapeRuns } = require('../services/dataSyncService');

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

const ALL_BANDS = ['60+ LPA', '30-60 LPA', '20-30 LPA', 'Other'];

router.get('/stats', async (req, res) => {
  try {
    const now = new Date();
    const fortyEightHoursAgo = new Date(now.getTime() - 48 * 3600 * 1000);
    const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 3600 * 1000);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 3600 * 1000);

    const [
      totalCompanies,
      totalJobs,
      highMatchJobs,
      mediumMatchJobs,
      lowMatchJobs,
      internshipJobs,
      fullTimeJobs,
      newJobsCount,
      trackedJobsCount,
      applications,
      companyBandsAgg,
      jobBandsAgg,
      freshHighJobs,
      skillSampleJobs,
    ] = await Promise.all([
      Company.countDocuments({ skipped: { $ne: true } }),
      Job.countDocuments({ status: { $ne: 'EXPIRED' } }),
      Job.countDocuments({ matchLevel: 'HIGH', status: { $ne: 'EXPIRED' } }),
      Job.countDocuments({ matchLevel: 'MEDIUM', status: { $ne: 'EXPIRED' } }),
      Job.countDocuments({ matchLevel: 'LOW', status: { $ne: 'EXPIRED' } }),
      Job.countDocuments({ roleType: 'Internship', status: { $ne: 'EXPIRED' } }),
      Job.countDocuments({ roleType: 'Full-Time', status: { $ne: 'EXPIRED' } }),
      Job.countDocuments({ status: 'NEW' }),
      Job.countDocuments({ isTracked: true }),
      Application.find().sort({ updatedAt: -1 }).lean(),
      Company.aggregate([{ $match: { skipped: { $ne: true } } }, { $group: { _id: '$ctcBand', count: { $sum: 1 } } }]),
      Job.aggregate([
        {
          $group: {
            _id: '$ctcBand',
            jobs: { $sum: 1 },
            highMatches: {
              $sum: { $cond: [{ $eq: ['$matchLevel', 'HIGH'] }, 1, 0] },
            },
          },
        },
      ]),
      Job.find({
        matchLevel: 'HIGH',
        isTracked: false,
        status: { $ne: 'EXPIRED' },
        postedAt: { $gte: fortyEightHoursAgo }, // when it was posted, not when it was last seen
      })
        .sort({ matchScore: -1, firstSeen: -1 })
        .limit(8)
        .lean(),
      Job.find({ matchLevel: { $in: ['HIGH', 'MEDIUM'] } })
        .select('matchedSkills missingSkills')
        .limit(600)
        .lean(),
    ]);

    // Stage funnel
    const stageCountsMap = {};
    for (const s of ALL_STAGES) stageCountsMap[s] = 0;
    const appBandMap = {};
    for (const b of ALL_BANDS) appBandMap[b] = 0;

    let internshipApps = 0;
    let fullTimeApps = 0;

    for (const app of applications) {
      const st = app.stage || 'Wishlist';
      stageCountsMap[st] = (stageCountsMap[st] || 0) + 1;
      const b = app.ctcBand || 'Other';
      appBandMap[b] = (appBandMap[b] || 0) + 1;
      if (app.roleType === 'Internship') internshipApps++;
      else fullTimeApps++;
    }

    const stageFunnel = ALL_STAGES.map((stage) => ({
      stage,
      count: stageCountsMap[stage] || 0,
    }));

    // Band breakdown
    const compBandLookup = Object.fromEntries(companyBandsAgg.map((x) => [x._id || 'Other', x.count]));
    const jobBandLookup = Object.fromEntries(
      jobBandsAgg.map((x) => [x._id || 'Other', { jobs: x.jobs, highMatches: x.highMatches }])
    );

    const bandBreakdown = ALL_BANDS.map((band) => ({
      band,
      ctcBand: band,
      companies: compBandLookup[band] || 0,
      jobs: jobBandLookup[band]?.jobs || 0,
      highMatches: jobBandLookup[band]?.highMatches || 0,
      applications: appBandMap[band] || 0,
      count: jobBandLookup[band]?.jobs || 0,
    }));

    // Build dynamic Today's Action Queue
    const actionQueue = [];

    // 1. OA rounds with upcoming deadlines (or Pending/Scheduled status)
    for (const app of applications) {
      if (Array.isArray(app.rounds)) {
        for (const r of app.rounds) {
          const isOaOrUpcoming =
            ['Pending', 'Scheduled'].includes(r.status) ||
            (r.deadlineAt && new Date(r.deadlineAt) >= now);
          if (isOaOrUpcoming) {
            const deadline = r.deadlineAt || r.scheduledAt || app.deadlineAt;
            const hoursLeft = deadline
              ? Math.max(1, Math.round((new Date(deadline) - now) / (3600 * 1000)))
              : 24;
            actionQueue.push({
              id: `oa-${app._id}-${r._id || r.roundNumber}`,
              type: 'OA_DEADLINE',
              category: 'Online Assessment',
              priority: hoursLeft <= 36 ? 'CRITICAL' : 'HIGH',
              title: `${r.roundType || 'Online Assessment'} (${r.platform || 'HackerRank'}) — ${app.company}`,
              subtitle: `${app.title} • Due in ~${hoursLeft}h • Topics: ${(r.topicsAsked || []).slice(0, 3).join(', ') || 'DSA & AI'}`,
              company: app.company,
              roleTitle: app.title,
              roleType: app.roleType,
              ctcBand: app.ctcBand,
              stage: app.stage,
              applicationId: app._id,
              dueAt: deadline || now,
              actionLabel: 'Open OA Prep & Logger',
            });
          }
        }
      }
    }

    // 2. Referral Pending > 3 days old
    for (const app of applications) {
      if (app.stage === 'Referral Pending') {
        const refDate = app.createdAt ? new Date(app.createdAt) : now;
        const isOverThreeDays = refDate <= threeDaysAgo;
        const isFollowUpDue = app.nextFollowUpAt && new Date(app.nextFollowUpAt) <= now;
        if (isOverThreeDays || isFollowUpDue) {
          const daysWaiting = Math.max(
            3,
            Math.round((now - refDate) / (24 * 3600 * 1000))
          );
          actionQueue.push({
            id: `ref-${app._id}`,
            type: 'REFERRAL_PENDING',
            category: 'Referral Follow-Up',
            priority: 'HIGH',
            title: `Follow up on pending referral at ${app.company} (${daysWaiting}d waiting)`,
            subtitle: `${app.title} (${app.ctcBand}) • Ping alumni/referrer or submit direct application before window closes`,
            company: app.company,
            roleTitle: app.title,
            roleType: app.roleType,
            ctcBand: app.ctcBand,
            stage: app.stage,
            applicationId: app._id,
            dueAt: app.nextFollowUpAt || now,
            actionLabel: 'Generate Follow-Up DM',
          });
        }
      }
    }

    // 3. Applications with nextFollowUpAt <= now or Applied > 7 days ago without update
    for (const app of applications) {
      if (['Applied', 'Interviewing'].includes(app.stage)) {
        const followUpDue = app.nextFollowUpAt && new Date(app.nextFollowUpAt) <= now;
        const appliedStale =
          app.stage === 'Applied' && app.appliedAt && new Date(app.appliedAt) <= sevenDaysAgo;

        if (followUpDue || appliedStale) {
          const daysSinceApplied = app.appliedAt
            ? Math.round((now - new Date(app.appliedAt)) / (24 * 3600 * 1000))
            : 7;
          actionQueue.push({
            id: `followup-${app._id}`,
            type: 'FOLLOW_UP_DUE',
            category: 'Recruiter Follow-Up',
            priority: app.priority === 'Dream' ? 'HIGH' : 'MEDIUM',
            title: `Follow up with ${app.company} recruiter (${app.stage} • ${daysSinceApplied}d ago)`,
            subtitle: `${app.title} • Send polite status check / cold email to Hiring Manager`,
            company: app.company,
            roleTitle: app.title,
            roleType: app.roleType,
            ctcBand: app.ctcBand,
            stage: app.stage,
            applicationId: app._id,
            dueAt: app.nextFollowUpAt || now,
            actionLabel: 'Send Follow-Up',
          });
        }
      }
    }

    // 4. Fresh (<48h) HIGH match untracked jobs (isTracked: false)
    //    topped up with the best older matches, which are labelled as such
    const freshIds = new Set(freshHighJobs.map((j) => String(j._id)));
    let freshPool = freshHighJobs;
    if (freshPool.length < 4) {
      const best = await Job.find({
        matchLevel: 'HIGH', isTracked: false, status: { $ne: 'EXPIRED' }, _id: { $nin: [...freshIds] },
      })
        .sort({ matchScore: -1, lastSeen: -1 })
        .limit(6)
        .lean();
      freshPool = [...freshPool, ...best];
    }

    for (const job of freshPool.slice(0, 6)) {
      actionQueue.push({
        id: `fresh-job-${job._id}`,
        type: 'FRESH_HIGH_MATCH',
        category: freshIds.has(String(job._id)) ? 'Fresh High Match (<48h)' : 'Top match',
        priority: job.ctcBand === '60+ LPA' ? 'HIGH' : 'MEDIUM',
        title: `${freshIds.has(String(job._id)) ? 'New ' : ''}${job.matchScore}% Match: ${job.title} @ ${job.company}`,
        subtitle: `${job.roleType} • ${job.ctcBand} • ${job.location || 'India'} • Matched: ${(job.matchedSkills || []).slice(0, 4).join(', ')}`,
        company: job.company,
        roleTitle: job.title,
        roleType: job.roleType,
        ctcBand: job.ctcBand,
        matchScore: job.matchScore,
        jobId: job._id,
        url: job.url,
        dueAt: job.firstSeen || now,
        actionLabel: 'Track & Apply',
      });
    }

    // Aggregate topMatchedSkills & topMissingSkills
    const matchedFreq = new Map();
    const missingFreq = new Map();

    for (const j of skillSampleJobs) {
      for (const s of j.matchedSkills || []) {
        if (!s || s.toLowerCase() === 'c') continue;
        matchedFreq.set(s, (matchedFreq.get(s) || 0) + 1);
      }
      for (const s of j.missingSkills || []) {
        if (!s || s.toLowerCase() === 'c') continue;
        missingFreq.set(s, (missingFreq.get(s) || 0) + 1);
      }
    }

    const topMatchedSkills = Array.from(matchedFreq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([skill, count]) => ({ skill, name: skill, count }));

    const topMissingSkills = Array.from(missingFreq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([skill, count]) => ({ skill, name: skill, count }));

    const recentScrapeRuns = getRecentScrapeRuns(10);

    const counts = {
      totalCompanies,
      totalJobs,
      highMatchJobs,
      mediumMatchJobs,
      lowMatchJobs,
      internships: internshipJobs,
      fullTimeJobs,
      newJobs: newJobsCount,
      trackedJobs: trackedJobsCount,
      totalApplications: applications.length,
      internshipApplications: internshipApps,
      fullTimeApplications: fullTimeApps,
      activeApplications: applications.filter(
        (a) => !['Rejected', 'Ghosted'].includes(a.stage)
      ).length,
      wishlistCount: stageCountsMap['Wishlist'] || 0,
      referralsPending: stageCountsMap['Referral Pending'] || 0,
      appliedCount: stageCountsMap['Applied'] || 0,
      oaPending: stageCountsMap['Online Assessment'] || 0,
      interviews: stageCountsMap['Interviewing'] || 0,
      offers: stageCountsMap['Offer'] || 0,
      actionItemsCount: actionQueue.length,
    };

    res.json({
      counts,
      bandBreakdown,
      stageFunnel,
      actionQueue,
      topMissingSkills,
      topMatchedSkills,
      recentScrapeRuns,
    });
  } catch (err) {
    console.error('[Dashboard Stats Error]:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
