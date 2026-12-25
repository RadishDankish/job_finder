const express = require('express');
const router = express.Router();
const Application = require('../models/Application');

const isEmpty = (v) =>
  v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0);

const roundHasContent = (r) =>
  !isEmpty(r.questionsLogged) || !isEmpty(r.notes) || !isEmpty(r.topicsAsked);

const roundIdOf = (r, idx) => {
  if (r._id) return String(r._id);
  if (r.roundNumber !== undefined && r.roundNumber !== null) return `round-${r.roundNumber}`;
  return `round-${idx}`;
};

// GET /api/questions - Question Bank for OA & Interview Post-Mortem Hub
router.get('/', async (req, res) => {
  try {
    const { search, company, roleType, roundType, topic } = req.query;

    const apps = await Application.find({ rounds: { $exists: true, $ne: [] } }).lean();

    // Flatten all rounds that have any logged content -> bank entries
    const entries = [];
    let totalRounds = 0;
    const ratingSums = [];
    const topicCountMap = new Map();
    const companiesWithRounds = new Set();
    let totalQuestions = 0;

    for (const app of apps) {
      if (!app.rounds || app.rounds.length === 0) continue;
      companiesWithRounds.add(app.company);

      for (let i = 0; i < app.rounds.length; i++) {
        const r = app.rounds[i];
        totalRounds += 1;
        if (r.selfRating !== undefined && r.selfRating !== null && r.selfRating !== '') {
          ratingSums.push(Number(r.selfRating));
        }

        const topics = Array.isArray(r.topicsAsked)
          ? r.topicsAsked.filter((t) => t && String(t).trim() !== '')
          : [];

        if (roundHasContent(r)) {
          totalQuestions += 1;
          topics.forEach((t) => topicCountMap.set(t, (topicCountMap.get(t) || 0) + 1));

          entries.push({
            applicationId: String(app._id),
            roundId: roundIdOf(r, i),
            company: app.company,
            roleTitle: app.title,
            roleType: app.roleType,
            stage: app.stage,
            ctcBand: app.ctcBand,
            roundType: r.roundType || '',
            platform: r.platform || '',
            scheduledAt: r.scheduledAt || null,
            score: r.score || '',
            selfRating: r.selfRating,
            topicsAsked: topics,
            questionsLogged: r.questionsLogged || '',
            notes: r.notes || '',
          });
        }
      }
    }

    // topicStats across the entire bank (ignores filters)
    const topicStats = [...topicCountMap.entries()]
      .map(([t, count]) => ({ topic: t, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 15);

    // Server-side filters on the flattened entries
    let filtered = entries;

    if (company) {
      const c = String(company).toLowerCase();
      filtered = filtered.filter((e) => String(e.company).toLowerCase().includes(c));
    }
    if (roleType) {
      const rt = String(roleType).toLowerCase();
      filtered = filtered.filter((e) => String(e.roleType).toLowerCase().includes(rt));
    }
    if (roundType) {
      const rtt = String(roundType).toLowerCase();
      filtered = filtered.filter((e) => String(e.roundType).toLowerCase().includes(rtt));
    }
    if (topic) {
      const t = String(topic).toLowerCase();
      filtered = filtered.filter((e) =>
        e.topicsAsked.some((x) => String(x).toLowerCase().includes(t))
      );
    }
    if (search) {
      const s = String(search).toLowerCase();
      filtered = filtered.filter((e) => {
        const haystack = [
          e.company,
          e.roleTitle,
          e.platform,
          e.questionsLogged,
          e.notes,
          ...e.topicsAsked,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return haystack.includes(s);
      });
    }

    // Newest scheduledAt first (nulls last)
    filtered.sort((a, b) => {
      const ta = a.scheduledAt ? new Date(a.scheduledAt).getTime() : 0;
      const tb = b.scheduledAt ? new Date(b.scheduledAt).getTime() : 0;
      return tb - ta;
    });

    const avgSelfRating = ratingSums.length
      ? Math.round((ratingSums.reduce((a, b) => a + b, 0) / ratingSums.length) * 10) / 10
      : null;

    res.json({
      stats: {
        totalRounds,
        totalQuestions,
        companies: companiesWithRounds.size,
        avgSelfRating,
        topicsCovered: topicCountMap.size,
      },
      topicStats,
      questions: filtered,
    });
  } catch (err) {
    console.error('[Questions API Error]:', err);
    res.status(500).json({ error: 'Failed to load question bank' });
  }
});

module.exports = router;
