// Formatters, Normalizers & Compensation Calculators for CareerOS

export const STAGES = [
  'Wishlist',
  'Referral Pending',
  'Applied',
  'Online Assessment',
  'Interviewing',
  'Offer',
  'Rejected',
  'Ghosted',
];

export const ACTIVE_FUNNEL_STAGES = [
  'Wishlist',
  'Referral Pending',
  'Applied',
  'Online Assessment',
  'Interviewing',
  'Offer',
];

export const CTC_BANDS = ['60+ LPA', '30-60 LPA', '20-30 LPA'];

export const ROUND_TYPES = [
  'OA',
  'Recruiter Screen',
  'Technical / DSA',
  'Machine Coding',
  'System Design',
  'Hiring Manager',
  'HR',
];

export const PLATFORMS = [
  'HackerRank',
  'CodeSignal',
  'LeetCode',
  'Mettl',
  'Codility',
  'Zoom',
  'Google Meet',
  'MS Teams',
  'Onsite',
];

export function normalizeRoleType(raw, title = '') {
  const str = String(raw || '').toLowerCase();
  const titleStr = String(title || '').toLowerCase();
  if (
    str.includes('intern') ||
    titleStr.includes('intern') ||
    titleStr.includes('trainee') ||
    titleStr.includes('apprentice')
  ) {
    return 'Internship';
  }
  return 'Full-Time';
}

export function normalizeCtcBand(raw) {
  const s = String(raw || '').trim();
  // the lower bound decides: "30-60 LPA" contains "60" but is not the 60+ band
  const low = Number((s.match(/\d+/) || [])[0]);
  if (low >= 60) return '60+ LPA';
  if (low >= 30) return '30-60 LPA';
  if (low >= 20) return '20-30 LPA';
  return 'Other';
}

export function normalizeStage(raw) {
  if (!raw) return 'Wishlist';
  const s = String(raw).trim().toLowerCase();
  if (s === 'wishlist' || s === 'saved' || s === 'bookmarked') return 'Wishlist';
  if (s.includes('referral')) return 'Referral Pending';
  if (s === 'applied' || s === 'submitted') return 'Applied';
  if (s === 'oa' || s.includes('assessment') || s.includes('test')) return 'Online Assessment';
  if (s.includes('interview') || s.includes('technical') || s.includes('hm')) return 'Interviewing';
  if (s.includes('offer') || s.includes('selected')) return 'Offer';
  if (s.includes('reject')) return 'Rejected';
  if (s.includes('ghost')) return 'Ghosted';
  const match = STAGES.find((st) => st.toLowerCase() === s);
  return match || 'Wishlist';
}

export function getMatchLevel(score, rawLevel) {
  if (rawLevel) {
    const u = String(rawLevel).toUpperCase();
    if (['HIGH', 'MEDIUM', 'LOW'].includes(u)) return u;
  }
  const num = Number(score) || 0;
  if (num >= 70) return 'HIGH';
  if (num >= 40) return 'MEDIUM';
  return 'LOW';
}

/**
 * Calculates Year-1 Real In-Hand vs Headline Inflated CTC (for Full-Time India tech offers)
 */
export function calculateRealCompensation(comp = {}) {
  const baseLpa = Number(comp.baseSalaryLpa ?? comp.baseLpa ?? comp.base ?? 0) || 0;
  const totalCtcLpa = Number(comp.totalCtcLpa ?? comp.totalCtc ?? comp.ctcLpa ?? 0) || baseLpa;
  const joiningBonusLpa = Number(comp.joiningBonusLpa ?? comp.bonusLpa ?? comp.joiningBonus ?? 0) || 0;
  const esopsLpa = Number(comp.esopsLpa ?? comp.equityLpa ?? comp.esops ?? 0) || 0;
  const vestingYears = Number(comp.vestingYears || 4);

  const year1EsopValue = esopsLpa > 0 ? +(esopsLpa / vestingYears).toFixed(2) : 0;
  const year1GrossTotal = +(baseLpa + joiningBonusLpa + year1EsopValue).toFixed(2);
  const year1GuaranteedCash = +(baseLpa + joiningBonusLpa).toFixed(2);

  // Estimate monthly in-hand after PF (~12% of basic) and New Tax Regime effective rate
  let effectiveTaxRate = 0.12;
  if (baseLpa > 30) effectiveTaxRate = 0.24;
  else if (baseLpa > 20) effectiveTaxRate = 0.20;
  else if (baseLpa > 15) effectiveTaxRate = 0.16;
  else if (baseLpa <= 12) effectiveTaxRate = 0.05;

  const annualNetBaseLakhs = baseLpa * (1 - effectiveTaxRate);
  const monthlyInHandINR = Math.round((annualNetBaseLakhs * 100000) / 12);

  const inflationGapLpa = Math.max(0, +(totalCtcLpa - year1GuaranteedCash).toFixed(2));
  const inflationPct =
    totalCtcLpa > 0 ? Math.round(((totalCtcLpa - year1GuaranteedCash) / totalCtcLpa) * 100) : 0;

  return {
    baseLpa,
    totalCtcLpa,
    joiningBonusLpa,
    esopsLpa,
    year1EsopValue,
    year1GrossTotal,
    year1GuaranteedCash,
    monthlyInHandINR,
    inflationGapLpa,
    inflationPct: Math.max(0, inflationPct),
  };
}

export function formatCurrencyINR(amount) {
  const num = Number(amount) || 0;
  if (!num) return '₹0';
  return '₹' + num.toLocaleString('en-IN');
}

export function formatCompBadge(item) {
  const roleType = normalizeRoleType(item?.roleType, item?.title || item?.roleTitle);
  if (roleType === 'Internship') {
    const stipend =
      item?.internshipDetails?.monthlyStipend ||
      item?.internship?.monthlyStipend ||
      item?.monthlyStipend ||
      item?.stipend;
    if (stipend) {
      const num = Number(String(stipend).replace(/[^0-9.]/g, ''));
      if (num > 0) return `₹${num.toLocaleString('en-IN')}/mo`;
      return String(stipend);
    }
    return item?.ctcBand || '₹60k–1.2L/mo';
  }
  const ctc =
    item?.fullTimeDetails?.totalCtcLpa ||
    item?.fullTime?.totalCtcLpa ||
    item?.totalCtcLpa ||
    item?.ctcLpa;
  if (ctc && Number(ctc) > 0) {
    return `${ctc} LPA`;
  }
  return normalizeCtcBand(item?.ctcBand);
}

export function getCtcBandStyles(band, isDark = true) {
  const normalized = normalizeCtcBand(band);
  if (normalized === '60+ LPA') {
    return isDark
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
      : 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
  if (normalized === '30-60 LPA') {
    return isDark
      ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
      : 'bg-indigo-50 text-indigo-700 border-indigo-200';
  }
  return isDark
    ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
    : 'bg-amber-50 text-amber-700 border-amber-200';
}

export function getRoleTypeStyles(roleType, isDark = true) {
  const norm = normalizeRoleType(roleType);
  if (norm === 'Internship') {
    return isDark
      ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
      : 'bg-purple-50 text-purple-700 border-purple-200';
  }
  return isDark
    ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
    : 'bg-sky-50 text-sky-700 border-sky-200';
}

export function getMatchBadgeStyles(score, isDark = true) {
  const num = Number(score) || 0;
  if (num >= 75) {
    return isDark
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
      : 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
  if (num >= 50) {
    return isDark
      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
      : 'bg-amber-50 text-amber-700 border-amber-200';
  }
  return isDark
    ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
    : 'bg-rose-50 text-rose-700 border-rose-200';
}

export function normalizeApplication(app = {}) {
  const id = app._id || app.id || `app-${Math.random().toString(36).slice(2, 9)}`;
  const title = app.title || app.roleTitle || app.jobTitle || 'Software Engineer';
  const company = app.company || app.companyName || 'Target Tech';
  const roleType = normalizeRoleType(app.roleType, title);
  const ctcBand = normalizeCtcBand(app.ctcBand || app.ctc_band);
  const stage = normalizeStage(app.stage || app.status);
  const matchScore = Number(app.matchScore ?? app.match_score ?? 0);
  const priority = app.priority || 'High';

  const internshipDetails = {
    season: app.internshipDetails?.season || app.internship?.season || app.season || '',
    durationWeeks: Number(
      app.internshipDetails?.durationWeeks ?? app.internship?.durationWeeks ?? app.durationWeeks ?? 10
    ),
    monthlyStipend: Number(
      app.internshipDetails?.monthlyStipend ??
        app.internship?.monthlyStipend ??
        app.monthlyStipend ??
        0
    ),
    ppoPotential:
      app.internshipDetails?.ppoPotential ||
      app.internship?.ppoPotential ||
      app.ppoPotential ||
      'High',
    targetGradBatch:
      app.internshipDetails?.targetGradBatch ||
      app.internship?.targetGradBatch ||
      app.targetGradBatch ||
      '2027',
    perks:
      app.internshipDetails?.perks ||
      app.internship?.perks ||
      app.perks ||
      '',
  };

  const fullTimeDetails = {
    baseSalaryLpa: Number(
      app.fullTimeDetails?.baseSalaryLpa ?? app.fullTime?.baseSalaryLpa ?? app.baseSalaryLpa ?? 0
    ),
    totalCtcLpa: Number(
      app.fullTimeDetails?.totalCtcLpa ?? app.fullTime?.totalCtcLpa ?? app.totalCtcLpa ?? 0
    ),
    joiningBonusLpa: Number(
      app.fullTimeDetails?.joiningBonusLpa ??
        app.fullTime?.joiningBonusLpa ??
        app.joiningBonusLpa ??
        0
    ),
    esopsLpa: Number(
      app.fullTimeDetails?.esopsLpa ?? app.fullTime?.esopsLpa ?? app.esopsLpa ?? 0
    ),
    bondWarning:
      app.fullTimeDetails?.bondWarning ||
      app.fullTime?.bondWarning ||
      app.bondWarning ||
      '',
    noticePeriod:
      app.fullTimeDetails?.noticePeriod ||
      app.fullTime?.noticePeriod ||
      app.noticePeriod ||
      'Immediate / Graduating Batch',
  };

  return {
    ...app,
    _id: id,
    id,
    title,
    roleTitle: title,
    company,
    roleType,
    ctcBand,
    stage,
    priority,
    matchScore,
    location: app.location || 'Bengaluru / Hybrid',
    workMode: app.workMode || 'Hybrid',
    jobUrl: app.jobUrl || app.url || '',
    notes: app.notes || '',
    resumeVariant: app.resumeVariant || '',
    matchedSkills: Array.isArray(app.matchedSkills)
      ? app.matchedSkills
      : Array.isArray(app.matched_skills)
      ? app.matched_skills
      : ['JavaScript', 'React', 'Node.js', 'Python', 'SQL'],
    missingSkills: Array.isArray(app.missingSkills)
      ? app.missingSkills
      : Array.isArray(app.missing_skills)
      ? app.missing_skills
      : ['Kubernetes'],
    internshipDetails,
    fullTimeDetails,
    rounds: Array.isArray(app.rounds) ? app.rounds : [],
    contacts: Array.isArray(app.contacts) ? app.contacts : [],
    oaDeadline: app.oaDeadline || app.nextActionDate || null,
    nextFollowUpDate: app.nextFollowUpDate || app.followUpDate || null,
    appliedDate: app.appliedDate || app.createdAt || new Date().toISOString(),
    updatedAt: app.updatedAt || new Date().toISOString(),
  };
}

export function normalizeJob(job = {}) {
  const id = job._id || job.id || `job-${Math.random().toString(36).slice(2, 9)}`;
  const title = job.title || job.roleTitle || 'Software Engineer';
  const company = job.company || job.companyName || 'Tech Company';
  const roleType = normalizeRoleType(job.roleType, title);
  const matchScore = Number(job.matchScore ?? job.match_score ?? 75);
  const matchLevel = getMatchLevel(matchScore, job.matchLevel || job.match_level);
  const ctcBand = normalizeCtcBand(job.ctcBand || job.ctc_band);

  const parseSkillField = (val) => {
    if (Array.isArray(val)) return val.filter(Boolean);
    if (typeof val === 'string' && val.trim()) {
      try {
        const parsed = JSON.parse(val);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        return val
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }
    }
    return [];
  };

  return {
    ...job,
    _id: id,
    id,
    title,
    company,
    roleType,
    matchScore,
    matchLevel,
    ctcBand,
    location: job.location || 'India / Remote',
    workMode: job.workMode || (String(job.location || '').toLowerCase().includes('remote') ? 'Remote' : 'Hybrid'),
    platform: job.platform || job.atsPlatform || job.source || 'greenhouse',
    url: job.url || job.jobUrl || job.applyUrl || '#',
    matchedSkills: parseSkillField(job.matchedSkills || job.matched_skills),
    missingSkills: parseSkillField(job.missingSkills || job.missing_skills),
    postedAt: job.postedAt || job.discoveredAt || job.first_seen || job.createdAt || null,
    stipendOrCtc: job.stipend || job.compensation || job.ctc || null,
    isTracked: Boolean(job.isTracked || job.tracked),
  };
}
