const express = require('express');
const router = express.Router();
const XLSX = require('xlsx');
const Application = require('../models/Application');

const COLUMNS = [
  'Company',
  'Title',
  'Role Type',
  'Stage',
  'Priority',
  'CTC Band',
  'Location',
  'Work Mode',
  'Compensation (Stipend/CTC)',
  'Match %',
  'Applied At',
  'Next Follow-Up',
  'Deadline',
  'Job URL',
  'Contacts (name:status)',
  'Rounds Logged (type:platform:score)',
  'Notes',
];

function dateOnly(value) {
  if (!value) return '';
  const dt = new Date(value);
  if (isNaN(dt.getTime())) return '';
  return dt.toISOString().slice(0, 10);
}

function buildCompensation(app) {
  if (app.roleType === 'Internship') {
    const im = app.internshipMeta || {};
    const parts = [];
    if (im.monthlyStipend) {
      parts.push(`${im.currency || 'INR'} ${Number(im.monthlyStipend).toLocaleString('en-IN')}/mo`);
    }
    if (im.season) parts.push(im.season);
    return parts.join(' • ') || 'Not specified';
  }

  const ft = app.fullTimeMeta || {};
  const total = Number(ft.totalCtcLPA) || 0;
  const base = Number(ft.baseSalaryLPA) || 0;
  if (total > 0) return `${total} LPA (Base ${base || '—'})`;
  if (base > 0) return `Base ${base} LPA`;
  return 'Not specified';
}

function buildRow(app) {
  const contacts = (app.contacts || [])
    .map((c) => `${c.name || 'Contact'}:${c.status || 'Not Contacted'}`)
    .join('; ');
  const rounds = (app.rounds || [])
    .map((r) => `${r.roundType || 'Round'}:${r.platform || ''}:${r.score ?? ''}`)
    .join('; ');

  return [
    app.company || '',
    app.title || '',
    app.roleType || '',
    app.stage || '',
    app.priority || '',
    app.ctcBand || '',
    app.location || '',
    app.workMode || '',
    buildCompensation(app),
    typeof app.matchScore === 'number' ? `${app.matchScore}%` : '',
    dateOnly(app.appliedAt),
    dateOnly(app.nextFollowUpAt),
    dateOnly(app.deadlineAt),
    app.url || '',
    contacts,
    rounds,
    app.notes || '',
  ];
}

function toCsv(rows) {
  const escapeCell = (val) => {
    const s = val === null || val === undefined ? '' : String(val);
    if (/[",\n\r]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  return rows.map((row) => row.map(escapeCell).join(',')).join('\r\n');
}

// GET /api/export/pipeline?format=csv|excel&roleType=&stage=&ctcBand=&priority=&search=
router.get('/pipeline', async (req, res) => {
  try {
    const { format = 'csv', roleType, stage, ctcBand, priority, search } = req.query;
    const filter = {};

    if (stage && stage !== 'All' && stage !== 'all') filter.stage = stage;
    if (roleType && roleType !== 'All' && roleType !== 'all') filter.roleType = roleType;
    if (ctcBand && ctcBand && ctcBand !== 'All' && ctcBand !== 'all') filter.ctcBand = ctcBand;
    if (priority && priority !== 'All' && priority !== 'all') filter.priority = priority;

    if (search && String(search).trim()) {
      const q = String(search).trim();
      filter.$or = [
        { company: { $regex: q, $options: 'i' } },
        { title: { $regex: q, $options: 'i' } },
        { location: { $regex: q, $options: 'i' } },
        { notes: { $regex: q, $options: 'i' } },
      ];
    }

    const applications = await Application.find(filter)
      .sort({ updatedAt: -1 })
      .lean();

    const rows = [COLUMNS, ...applications.map(buildRow)];
    const stamp = new Date().toISOString().slice(0, 10);

    if (format === 'excel' || format === 'xlsx') {
      const ws = XLSX.utils.aoa_to_sheet(rows);
      ws['!cols'] = COLUMNS.map((c) => ({ wch: Math.max(12, c.length + 4) }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Pipeline');
      const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="CareerOS-Pipeline-${stamp}.xlsx"`
      );
      return res.end(buf);
    }

    const csv = toCsv(rows);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="CareerOS-Pipeline-${stamp}.csv"`
    );
    return res.send(`\uFEFF${csv}`);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
