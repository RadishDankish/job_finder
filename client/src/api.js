import axios from 'axios';
import {
  normalizeApplication,
  normalizeJob,
  normalizeCtcBand,
  normalizeRoleType,
} from './utils/formatters';

const client = axios.create({
  baseURL: '/api',
  timeout: 25000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Empty (never fabricated) stats used only when the server is unreachable.
const FALLBACK_STATS = {
  kpis: {
    totalCompanies: 0,
    companiesByBand: { '60+ LPA': 0, '30-60 LPA': 0, '20-30 LPA': 0 },
    totalDiscoveredJobs: 0,
    highMatchJobs: 0,
    internshipJobsCount: 0,
    fullTimeJobsCount: 0,
    activeApplications: 0,
    pendingOAsAndInterviews: 0,
    offerCallbackRate: 0,
  },
  actionQueue: [],
  ctcBandMatrix: [],
  funnel: [],
  skillGapRadar: { topMatchedSkills: [], topMissingSkills: [] },
};

// The database and the Profile page name a few fields differently.
function profileFromServer(p) {
  if (!p) return p;
  return {
    ...p,
    projects: (p.projects || []).map((x) => ({
      id: x._id,
      _id: x._id,
      name: x.title,
      techStack: (x.techStack || []).join(', '),
      impact: x.description,
    })),
    resumeVariants: (p.resumeVariants || []).map((v) => ({
      ...v,
      id: v._id,
      label: v.name,
      fileName: v.fileName || '',
      targetFor: v.targetRole,
    })),
    dailyGoals: {
      dailyApplications: p.dailyAppGoal,
      dailyReferralsOutreach: p.dailyOutreachGoal,
      dailyDsaProblems: p.dailyDsaGoal,
    },
  };
}

function profileToServer({ dailyGoals = {}, ...p }) {
  return {
    ...p,
    projects: (p.projects || []).map((x) => ({
      ...(x._id && { _id: x._id }),
      title: x.name,
      techStack: String(x.techStack || '').split(',').map((s) => s.trim()).filter(Boolean),
      description: x.impact || '',
    })),
    resumeVariants: (p.resumeVariants || []).map((v) => ({
      ...(v._id && { _id: v._id }),
      name: v.label,
      fileName: v.fileName || '',
      targetRole: v.targetFor || '',
      skills: v.skills || [],
      isDefault: Boolean(v.isDefault),
    })),
    dailyAppGoal: dailyGoals.dailyApplications,
    dailyOutreachGoal: dailyGoals.dailyReferralsOutreach,
    dailyDsaGoal: dailyGoals.dailyDsaProblems,
  };
}

export const api = {
  // 1. Dashboard Stats
  async getDashboardStats(roleMode = 'ALL') {
    try {
      const res = await client.get('/dashboard/stats', { params: { roleMode } });
      const raw = res.data?.data || res.data || {};
      const counts = raw.counts || raw.kpis || raw;
      const rawBands = Array.isArray(raw.bandBreakdown)
        ? raw.bandBreakdown.filter((b) => b.band !== 'Other')
        : Array.isArray(raw.ctcBandMatrix)
        ? raw.ctcBandMatrix
        : null;

      const companiesByBand = {};
      if (rawBands) {
        rawBands.forEach((b) => {
          companiesByBand[b.band] = b.companies ?? b.companiesCount ?? 0;
        });
      }

      return {
        kpis: {
          ...FALLBACK_STATS.kpis,
          ...(raw.kpis || {}),
          ...(raw.counts || {}),
          companiesByBand:
            Object.keys(companiesByBand).length > 0
              ? companiesByBand
              : FALLBACK_STATS.kpis.companiesByBand,
          totalCompanies:
            counts.totalCompanies ?? FALLBACK_STATS.kpis.totalCompanies,
          totalDiscoveredJobs:
            counts.totalDiscoveredJobs ??
            counts.totalJobs ??
            counts.discoveredJobs ??
            FALLBACK_STATS.kpis.totalDiscoveredJobs,
          highMatchJobs:
            counts.highMatchJobs ?? FALLBACK_STATS.kpis.highMatchJobs,
          internshipJobsCount:
            counts.internshipJobsCount ??
            counts.internships ??
            FALLBACK_STATS.kpis.internshipJobsCount,
          fullTimeJobsCount:
            counts.fullTimeJobsCount ??
            counts.fullTimeJobs ??
            FALLBACK_STATS.kpis.fullTimeJobsCount,
          activeApplications:
            counts.activeApplications ??
            counts.totalApplications ??
            FALLBACK_STATS.kpis.activeApplications,
          pendingOAsAndInterviews:
            counts.pendingOAsAndInterviews ??
            ((counts.oaPending ?? 0) + (counts.interviews ?? 0) ||
              FALLBACK_STATS.kpis.pendingOAsAndInterviews),
          offerCallbackRate:
            counts.offerCallbackRate ??
            counts.callbackRate ??
            FALLBACK_STATS.kpis.offerCallbackRate,
        },
        actionQueue:
          Array.isArray(raw.actionQueue) && raw.actionQueue.length > 0
            ? raw.actionQueue.map((item) => ({
                ...item,
                badge: item.badge || item.category,
                description: item.description || item.subtitle,
              }))
            : FALLBACK_STATS.actionQueue,
        ctcBandMatrix:
          rawBands && rawBands.length > 0
            ? rawBands.map((b, idx) => ({
                ...(FALLBACK_STATS.ctcBandMatrix[idx] || {}),
                ...b,
                companiesCount: b.companiesCount ?? b.companies ?? 0,
                discoveredJobs: b.discoveredJobs ?? b.jobs ?? 0,
                highMatches: b.highMatches ?? 0,
                activeApplications: b.activeApplications ?? b.applications ?? 0,
              }))
            : FALLBACK_STATS.ctcBandMatrix,
        funnel:
          Array.isArray(raw.stageFunnel) && raw.stageFunnel.length > 0
            ? raw.stageFunnel
            : Array.isArray(raw.funnel) && raw.funnel.length > 0
            ? raw.funnel
            : FALLBACK_STATS.funnel,
        skillGapRadar: {
          topMatchedSkills:
            raw.skillGapRadar?.topMatchedSkills ||
            raw.topMatchedSkills ||
            FALLBACK_STATS.skillGapRadar.topMatchedSkills,
          topMissingSkills:
            raw.skillGapRadar?.topMissingSkills ||
            raw.topMissingSkills ||
            FALLBACK_STATS.skillGapRadar.topMissingSkills,
        },
      };
    } catch {
      return FALLBACK_STATS;
    }
  },

  // 2. Applications / Tracker
  async getApplications(params = {}) {
    try {
      const res = await client.get('/applications', { params });
      const list =
        res.data?.applications ||
        res.data?.data ||
        (Array.isArray(res.data) ? res.data : []);
      return list.map(normalizeApplication);
    } catch {
      return [];
    }
  },

  async createApplication(payload) {
    const res = await client.post('/applications', payload);
    const app = res.data?.application || res.data?.data || res.data;
    return normalizeApplication(app);
  },

  async updateApplication(id, payload) {
    const res = await client.put(`/applications/${id}`, payload);
    const app = res.data?.application || res.data?.data || res.data;
    return normalizeApplication(app);
  },

  async deleteApplication(id) {
    const res = await client.delete(`/applications/${id}`);
    return res.data;
  },

  async addApplicationRound(id, roundPayload) {
    const res = await client.post(`/applications/${id}/rounds`, roundPayload);
    const app = res.data?.application || res.data?.data || res.data;
    return normalizeApplication(app);
  },

  async addApplicationContact(id, contactPayload) {
    try {
      const res = await client.post(`/applications/${id}/contacts`, contactPayload);
      const app = res.data?.application || res.data?.data || res.data;
      return normalizeApplication(app);
    } catch {
      // Fallback via PUT /applications/:id if sub-route not distinct
      const res = await client.put(`/applications/${id}`, contactPayload);
      const app = res.data?.application || res.data?.data || res.data;
      return normalizeApplication(app);
    }
  },

  // 3. Jobs & Discovery Hub
  async getJobs(params = {}) {
    const res = await client.get('/jobs', { params });
    const raw = res.data?.data || res.data || {};
    const list =
      raw.jobs ||
      res.data?.jobs ||
      (Array.isArray(raw) ? raw : Array.isArray(res.data) ? res.data : []);
    return {
      jobs: list.map(normalizeJob),
      total: raw.total ?? res.data?.total ?? res.data?.pagination?.total ?? list.length,
      page: raw.page ?? res.data?.page ?? params.page ?? 1,
      pages: raw.pages ?? res.data?.pages ?? res.data?.pagination?.pages ?? 1,
    };
  },

  async deleteExpiredJobs() {
    const res = await client.delete('/jobs/expired');
    return res.data;
  },

  async trackJobInPipeline(jobId, payload = {}) {
    const res = await client.post(`/jobs/${jobId}/track`, payload);
    const app = res.data?.application || res.data?.data || res.data;
    return normalizeApplication(app);
  },

  async pollAtsFeeds(payload = {}) {
    const res = await client.post('/discovery/poll-ats', payload, { timeout: 180000 });
    return res.data?.data || res.data;
  },

  async pollExternalFeeds(payload = {}) {
    const res = await client.post('/discovery/poll-external', payload, { timeout: 180000 });
    return res.data?.data || res.data;
  },

  async getDiscoveryDorks(params = {}) {
    const res = await client.get('/discovery/dorks', { params });
    return res.data?.dorks || res.data?.data || res.data;
  },

  // 4. Outreach Studio & LinkedIn X-Ray
  async getOutreachXray(params = {}) {
    const res = await client.get('/outreach/xray', { params });
    return res.data?.data || res.data;
  },

  async generateOutreachMessages(payload = {}) {
    const res = await client.post('/outreach/generate', payload);
    const d = res.data?.data || res.data || {};
    const email = d.hiringManagerColdEmail;
    return {
      ...d,
      connectionNote: d.linkedinConnectNote,
      referralRequest: d.referralRequestMessage,
      recruiterPing: d.recruiterColdDm,
      hmColdEmail: email?.body ? `Subject: ${email.subject}\n\n${email.body}` : undefined,
      sevenDayFollowUp: d.followUpMessage,
    };
  },

  // 5. Companies Watchlist & SQLite Bridge
  async getCompanies(params = {}) {
    const res = await client.get('/companies', { params });
    const raw = res.data?.data || res.data || {};
    const list =
      raw.companies ||
      res.data?.companies ||
      (Array.isArray(raw) ? raw : Array.isArray(res.data) ? res.data : []);
    return {
      companies: list.map((c) => ({
        ...c,
        _id: c._id || c.id || c.company_name || c.name,
        id: c._id || c.id || c.company_name || c.name,
        name: c.name || c.company_name || 'Company',
        ctcBand: normalizeCtcBand(c.ctcBand || c.ctc_band),
        careerUrl: c.careerUrl || c.career_url || '',
        linkedinUrl: c.linkedinUrl || c.linkedin_url || '',
        platform: (c.platform || c.ats_platform || c.atsPlatform || 'generic').toLowerCase(),
        jobsVisible: Number(c.jobCount) || 0,
        status: c.status || c.http_status || 'Active',
      })),
      total: raw.total ?? res.data?.total ?? list.length,
    };
  },

  async createCompany(payload) {
    const res = await client.post('/companies', payload);
    return res.data?.company || res.data?.data || res.data;
  },

  async updateCompany(id, payload) {
    const res = await client.put(`/companies/${id}`, payload);
    return res.data?.company || res.data?.data || res.data;
  },

  // Companies the job agent cannot read (sheet 'Not Auto-Tracked') — checked by hand
  async getManualCheckCompanies() {
    const res = await client.get('/companies/manual-check');
    return { companies: res.data?.companies || [], counts: res.data?.counts || {} };
  },

  async updateManualCheck(id, payload) {
    const res = await client.patch(`/companies/${id}/manual-check`, payload);
    return res.data?.company;
  },

  async getBridgeStatus() {
    const res = await client.get('/bridge/status');
    return res.data?.data || res.data;
  },

  async syncSqliteBridge(payload = {}) {
    const res = await client.post('/bridge/sync-sqlite', payload);
    return res.data?.data || res.data;
  },

  async runPythonScraper(payload = {}) {
    const res = await client.post('/bridge/run-python', payload);
    return res.data?.data || res.data;
  },

  // 6. Smart Importer (URL & Raw Text)
  async importJobFromUrl(payload) {
    const res = await client.post('/import/url', payload);
    return res.data?.data || res.data;
  },

  async importJobFromText(payload) {
    const res = await client.post('/import/text', payload);
    return res.data?.data || res.data;
  },

  // 7. Master Profile & Rescoring
  async getProfile() {
    const res = await client.get('/profile');
    return profileFromServer(res.data?.profile || res.data?.data || res.data);
  },

  async updateProfile(payload) {
    const res = await client.put('/profile', profileToServer(payload));
    return profileFromServer(res.data?.profile || res.data?.data || res.data);
  },

  async rescoreAllJobs() {
    const res = await client.post('/profile/rescore', null, { timeout: 180000 });
    return res.data?.data || res.data;
  },

  // 8. Pipeline Export (Excel / CSV) — downloads happen via window.open so the
  // browser handles the blob natively; this helper builds the query-string URL.
  buildExportUrl(params = {}) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '' && value !== 'All') {
        qs.append(key, value);
      }
    });
    const query = qs.toString();
    return `/api/export/pipeline${query ? `?${query}` : ''}`;
  },

  // 9. Instant Clipper Bookmarklet
  async getBookmarklet() {
    const res = await client.get('/bookmarklet/script');
    return res.data?.data || res.data;
  },

  async importBookmarklet(payload) {
    const res = await client.post('/import/bookmarklet', payload);
    return res.data?.data || res.data;
  },

  // 10. Resume Studio — ATS Resume ↔ JD Matcher & Bullet Tailor
  async matchResumeJd(payload = {}) {
    const res = await client.post('/match/resume-jd', payload);
    return res.data?.data || res.data;
  },

  // 11. Daily Email Digest
  async getDigestPreview() {
    const res = await client.get('/digest/preview');
    return res.data?.data || res.data;
  },

  async generateDigest() {
    const res = await client.post('/digest/generate');
    return res.data?.data || res.data;
  },

  async sendDigest() {
    const res = await client.post('/digest/send');
    return res.data?.data || res.data;
  },

  // 12. Judge Evaluation Suite
  async getJudgeMetrics() {
    const res = await client.get('/judge/metrics');
    return res.data?.data || res.data;
  },

  // 13. Question Bank & Post-Mortem Hub
  // GET /api/questions with { search, company, roleType, roundType, topic } →
  // { stats, topicStats, questions } — never throws; returns an empty shape on
  // failure so the view can render its graceful empty state while the backend
  // endpoint is still landing.
  async getQuestionBank(params = {}) {
    try {
      const res = await client.get('/questions', { params });
      const raw = res.data?.data || res.data || {};
      return {
        stats: raw.stats || null,
        topicStats: Array.isArray(raw.topicStats) ? raw.topicStats : [],
        questions: Array.isArray(raw.questions) ? raw.questions : [],
      };
    } catch {
      return { stats: null, topicStats: [], questions: [] };
    }
  },
};

export default api;
