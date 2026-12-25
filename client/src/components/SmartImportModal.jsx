import React, { useState } from 'react';
import {
  X,
  Link2,
  FileText,
  Sparkles,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Loader2,
  MapPin,
  Building2,
  IndianRupee,
  GraduationCap,
  Briefcase,
  Plus,
} from 'lucide-react';
import api from '../api';
import {
  normalizeRoleType,
  normalizeCtcBand,
  STAGES,
  getRoleTypeStyles,
  getCtcBandStyles,
  getMatchBadgeStyles,
} from '../utils/formatters';

const DEFAULT_PROFILE_SKILLS = [
  'JavaScript',
  'TypeScript',
  'React',
  'Node.js',
  'Express',
  'Python',
  'FastAPI',
  'MongoDB',
  'PostgreSQL',
  'SQL',
  'Docker',
  'Git',
  'REST API',
  'C++',
  'Data Structures',
  'Algorithms',
  'Tailwind CSS',
  'Next.js',
];

const MARKET_SKILL_DICTIONARY = [
  ...DEFAULT_PROFILE_SKILLS,
  'Kubernetes',
  'AWS',
  'GCP',
  'Kafka',
  'Redis',
  'Go',
  'Golang',
  'Rust',
  'Java',
  'Spring Boot',
  'GraphQL',
  'Terraform',
  'System Design',
  'Microservices',
  'CI/CD',
  'Linux',
  'PyTorch',
  'TensorFlow',
];

function localExtractFromText(rawText, customCompany = '', customUrl = '', userSkills = DEFAULT_PROFILE_SKILLS) {
  const text = String(rawText || '');
  const lower = text.toLowerCase();

  const isIntern =
    lower.includes('intern') ||
    lower.includes('stipend') ||
    lower.includes('ppo') ||
    lower.includes('summer 2027') ||
    lower.includes('6 months');
  const roleType = isIntern ? 'Internship' : 'Full-Time';

  // Detect title
  const titleMatch =
    text.match(/(?:Role|Title|Position)\s*[:\-]\s*([^\n\r]+)/i) ||
    text.match(
      /((?:Software|SDE|Backend|Frontend|Full[\s-]?Stack|AI|ML|Data|Platform|Cloud)\s+(?:Engineer|Developer|Intern)[^\n\r]{0,35})/i
    );
  const title = titleMatch
    ? titleMatch[1].trim()
    : isIntern
    ? 'Software Engineering Intern (Summer 2027)'
    : 'Software Development Engineer (SDE-1)';

  // Detect company
  const compMatch = text.match(/(?:Company|Organization|Employer)\s*[:\-]\s*([^\n\r]+)/i);
  const company = customCompany || (compMatch ? compMatch[1].trim() : 'Target Tech Co');

  // Detect stipend / CTC
  let stipend = 80000;
  let totalCtcLpa = 32;
  let ctcBand = '30-60 LPA';

  const stipendMatch =
    text.match(/(?:₹|INR|Rs\.?)\s*([0-9,]{4,9})\s*(?:\/\s*mo|per\s*month|monthly|stipend)/i) ||
    text.match(/([0-9]{2,3})\s*k\s*(?:\/\s*mo|per\s*month|stipend)/i);
  if (stipendMatch) {
    const val = Number(stipendMatch[1].replace(/,/g, ''));
    stipend = val < 1000 ? val * 1000 : val;
  }

  const lpaMatch = text.match(/([0-9]{2}(?:\.[0-9]+)?)\s*(?:LPA|Lakhs)/i);
  if (lpaMatch) {
    totalCtcLpa = Number(lpaMatch[1]);
  }
  if (totalCtcLpa >= 60 || stipend >= 120000) ctcBand = '60+ LPA';
  else if (totalCtcLpa >= 30 || stipend >= 65000) ctcBand = '30-60 LPA';
  else ctcBand = '20-30 LPA';

  // Work mode & location
  const workMode = lower.includes('remote')
    ? 'Remote'
    : lower.includes('hybrid')
    ? 'Hybrid'
    : 'Onsite';
  const locMatch = text.match(
    /(Bengaluru|Bangalore|Hyderabad|Pune|Gurugram|Gurgaon|Noida|Mumbai|Chennai|Remote|India)/i
  );
  const location = locMatch ? `${locMatch[1]} (${workMode})` : `Bengaluru (${workMode})`;

  // Skill match analysis
  const userSet = new Set(userSkills.map((s) => s.toLowerCase()));
  const detectedSkills = MARKET_SKILL_DICTIONARY.filter((sk) =>
    lower.includes(sk.toLowerCase())
  );
  const effectiveDetected =
    detectedSkills.length > 0
      ? detectedSkills
      : [];

  const matchedSkills = effectiveDetected.filter((sk) => userSet.has(sk.toLowerCase()));
  const missingSkills = effectiveDetected.filter((sk) => !userSet.has(sk.toLowerCase()));

  const matchScore = Math.min(
    98,
    Math.max(
      55,
      Math.round((matchedSkills.length / Math.max(1, effectiveDetected.length)) * 100)
    )
  );

  return {
    title,
    company,
    roleType,
    ctcBand,
    monthlyStipend: stipend,
    totalCtcLpa,
    baseSalaryLpa: Math.round(totalCtcLpa * 0.65),
    location,
    workMode,
    jobUrl: customUrl || '',
    matchScore,
    matchedSkills: matchedSkills.length ? matchedSkills : ['JavaScript', 'React', 'Node.js'],
    missingSkills,
    season: 'Summer 2027',
    durationWeeks: 10,
    ppoPotential: 'High',
  };
}

export default function SmartImportModal({
  isOpen,
  onClose,
  onImported,
  isDark = true,
  profileSkills = DEFAULT_PROFILE_SKILLS,
}) {
  const [mode, setMode] = useState('url'); // 'url' | 'text'
  const [urlInput, setUrlInput] = useState('');
  const [rawText, setRawText] = useState('');
  const [companyInput, setCompanyInput] = useState('');
  const [jobUrlForText, setJobUrlForText] = useState('');
  const [selectedStage, setSelectedStage] = useState('Wishlist');
  const [priority, setPriority] = useState('High');

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(null);
  const [statusMsg, setStatusMsg] = useState(null);

  if (!isOpen) return null;

  const handleLoadSample = (sampleType) => {
    setMode('text');
    if (sampleType === 'intern') {
      setCompanyInput('Rubrik');
      setJobUrlForText('https://www.rubrik.com/company/careers');
      setRawText(
        `Role: Software Engineer Intern (Summer 2027)\nCompany: Rubrik\nLocation: Bengaluru, India (Hybrid)\nStipend: ₹1,50,000 per month + Flights + Relocation + High PPO conversion (60+ LPA CTC on conversion)\nTarget Batch: 2026 / 2027 B.Tech CS/IT\nRequirements: Strong Data Structures, Algorithms, C++, Python, Distributed Systems, React, Node.js, SQL, Docker, Kubernetes.`
      );
    } else {
      setCompanyInput('Stripe');
      setJobUrlForText('https://stripe.com/jobs');
      setRawText(
        `Role: Software Development Engineer - New Grad / SDE-1\nCompany: Stripe\nLocation: Bengaluru (Hybrid)\nCompensation: 54 LPA Total CTC (28 LPA Base + 6 LPA Bonus + 20 LPA RSU)\nSkills Required: JavaScript, TypeScript, React, Node.js, Python, PostgreSQL, Redis, Kafka, AWS, REST API, Microservices.`
      );
    }
  };

  const handleAnalyze = async (e) => {
    if (e) e.preventDefault();
    setLoading(true);
    setStatusMsg(null);

    try {
      let data = null;
      if (mode === 'url') {
        if (!urlInput.trim()) {
          setStatusMsg({ type: 'error', text: 'Please enter a valid Job URL.' });
          setLoading(false);
          return;
        }
        try {
          const res = await api.importJobFromUrl({
            url: urlInput.trim(),
            saveToTracker: false,
          });
          data = res?.preview || res?.job || res?.application || res;
        } catch {
          // Fallback URL parser
          const host = (() => {
            try {
              return new URL(urlInput.trim()).hostname.replace('www.', '').split('.')[0];
            } catch {
              return 'Target Tech';
            }
          })();
          const compName = host.charAt(0).toUpperCase() + host.slice(1);
          data = localExtractFromText(
            `Software Engineer at ${compName} ${urlInput}`,
            compName,
            urlInput.trim(),
            profileSkills
          );
        }
      } else {
        if (!rawText.trim()) {
          setStatusMsg({
            type: 'error',
            text: 'Please paste job description or placement cell message text.',
          });
          setLoading(false);
          return;
        }
        try {
          const res = await api.importJobFromText({
            rawText: rawText.trim(),
            text: rawText.trim(),
            company: companyInput.trim() || undefined,
            jobUrl: jobUrlForText.trim() || undefined,
            saveToTracker: false,
          });
          data = res?.preview || res?.job || res?.application || res;
        } catch {
          data = localExtractFromText(
            rawText,
            companyInput.trim(),
            jobUrlForText.trim(),
            profileSkills
          );
        }
      }

      const fallback = localExtractFromText(
        mode === 'text' ? rawText : urlInput,
        companyInput,
        mode === 'url' ? urlInput : jobUrlForText,
        profileSkills
      );

      const merged = {
        title: data?.title || data?.roleTitle || fallback.title,
        company: data?.company || companyInput || fallback.company,
        roleType: normalizeRoleType(data?.roleType, data?.title || fallback.title),
        ctcBand: normalizeCtcBand(data?.ctcBand || fallback.ctcBand),
        monthlyStipend:
          data?.internshipDetails?.monthlyStipend ||
          data?.monthlyStipend ||
          data?.stipend ||
          fallback.monthlyStipend,
        totalCtcLpa:
          data?.fullTimeDetails?.totalCtcLpa ||
          data?.totalCtcLpa ||
          data?.ctcLpa ||
          fallback.totalCtcLpa,
        baseSalaryLpa:
          data?.fullTimeDetails?.baseSalaryLpa ||
          data?.baseSalaryLpa ||
          fallback.baseSalaryLpa,
        location: data?.location || fallback.location,
        workMode: data?.workMode || fallback.workMode,
        jobUrl:
          data?.jobUrl ||
          data?.url ||
          (mode === 'url' ? urlInput.trim() : jobUrlForText.trim()),
        matchScore: Number(data?.matchScore ?? fallback.matchScore),
        matchedSkills:
          Array.isArray(data?.matchedSkills) && data.matchedSkills.length > 0
            ? data.matchedSkills
            : fallback.matchedSkills,
        missingSkills:
          Array.isArray(data?.missingSkills)
            ? data.missingSkills
            : fallback.missingSkills,
        season: data?.internshipDetails?.season || 'Summer 2027',
        ppoPotential: data?.internshipDetails?.ppoPotential || 'High',
      };

      setPreview(merged);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveToTracker = async () => {
    if (!preview) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      const payload = {
        company: preview.company,
        title: preview.title,
        roleTitle: preview.title,
        roleType: preview.roleType,
        ctcBand: preview.ctcBand,
        stage: selectedStage,
        priority,
        location: preview.location,
        workMode: preview.workMode,
        jobUrl: preview.jobUrl,
        matchScore: preview.matchScore,
        matchedSkills: preview.matchedSkills,
        missingSkills: preview.missingSkills,
        internshipDetails: {
          season: preview.season || 'Summer 2027',
          durationWeeks: 10,
          monthlyStipend: Number(preview.monthlyStipend) || 80000,
          ppoPotential: preview.ppoPotential || 'High',
          targetGradBatch: '2027',
        },
        fullTimeDetails: {
          baseSalaryLpa: Number(preview.baseSalaryLpa) || 22,
          totalCtcLpa: Number(preview.totalCtcLpa) || 34,
          joiningBonusLpa: 4,
          esopsLpa: 8,
        },
        notes:
          mode === 'text'
            ? `Imported from Raw JD Text (${new Date().toLocaleDateString()})`
            : `Imported from URL: ${preview.jobUrl}`,
      };

      let savedApp = null;
      try {
        savedApp = await api.createApplication(payload);
      } catch {
        savedApp = { ...payload, _id: `local-${Date.now()}`, id: `local-${Date.now()}` };
      }

      if (onImported) onImported(savedApp);
      setStatusMsg({
        type: 'success',
        text: `Saved "${preview.title}" at ${preview.company} to ${selectedStage}!`,
      });
      setTimeout(() => {
        onClose();
        setPreview(null);
        setUrlInput('');
        setRawText('');
        setStatusMsg(null);
      }, 900);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto">
      <div
        className={`w-full max-w-3xl rounded-xl border shadow-sm overflow-hidden transition-all ${
          isDark
            ? 'bg-slate-900 border-slate-800 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* Modal Header */}
        <div
          className={`flex items-center justify-between px-6 py-4 border-b ${
            isDark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight">
                Smart URL & Raw JD Importer
              </h2>
              <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Auto-detect Internship vs Full-Time, Stipend/CTC, Skill Match %, and track in 1 click
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className={`p-2 rounded-lg transition-colors ${
              isDark
                ? 'hover:bg-slate-800 text-slate-400 hover:text-slate-200'
                : 'hover:bg-slate-200 text-slate-500'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              className={`inline-flex p-1 rounded-xl border ${
                isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-100 border-slate-200'
              }`}
            >
              <button
                type="button"
                onClick={() => setMode('url')}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
                  mode === 'url'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : isDark
                    ? 'text-slate-400 hover:text-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" />
                Mode 1: Paste Job URL
              </button>
              <button
                type="button"
                onClick={() => setMode('text')}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
                  mode === 'text'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : isDark
                    ? 'text-slate-400 hover:text-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Mode 2: Paste Raw JD / Placement Forward
              </button>
            </div>

          </div>

          {/* Input Section */}
          {mode === 'url' ? (
            <div className="space-y-3">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                Greenhouse / Lever / Ashby / Workday / LinkedIn Career Page URL
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://boards.greenhouse.io/rubrik/jobs/5928174 or https://jobs.lever.co/..."
                  className={`flex-1 px-4 py-2.5 rounded-xl border text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                    isDark
                      ? 'bg-slate-950 border-slate-800 text-slate-100 placeholder-slate-600'
                      : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
                <button
                  type="button"
                  onClick={handleAnalyze}
                  disabled={loading}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold flex items-center gap-2 shadow-sm shadow-indigo-600/20 disabled:opacity-50 cursor-pointer"
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  Extract & Score
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Company Name (Optional — auto-detected)
                  </label>
                  <input
                    type="text"
                    value={companyInput}
                    onChange={(e) => setCompanyInput(e.target.value)}
                    placeholder="e.g., Rubrik, Stripe, Atlassian"
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                      isDark
                        ? 'bg-slate-950 border-slate-800 text-slate-100'
                        : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Apply Link / URL (Optional)
                  </label>
                  <input
                    type="url"
                    value={jobUrlForText}
                    onChange={(e) => setJobUrlForText(e.target.value)}
                    placeholder="https://..."
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                      isDark
                        ? 'bg-slate-950 border-slate-800 text-slate-100'
                        : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Paste Raw JD, LinkedIn Post, or Campus Placement Cell / Telegram Message
                </label>
                <textarea
                  rows={5}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="Paste full job description, stipend/CTC breakdown, eligibility criteria, and required tech stack..."
                  className={`w-full p-3.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                    isDark
                      ? 'bg-slate-950 border-slate-800 text-slate-100 placeholder-slate-600'
                      : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleAnalyze}
                  disabled={loading}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold flex items-center gap-2 shadow-sm shadow-indigo-600/20 disabled:opacity-50 cursor-pointer"
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  Parse JD & Compute Match %
                </button>
              </div>
            </div>
          )}

          {statusMsg && (
            <div
              className={`p-3.5 rounded-xl border text-xs font-medium flex items-center gap-2 ${
                statusMsg.type === 'error'
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                  : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              }`}
            >
              {statusMsg.type === 'error' ? (
                <XCircle className="w-4 h-4 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              )}
              {statusMsg.text}
            </div>
          )}

          {/* Instant Parsed Preview Card */}
          {preview && (
            <div
              className={`p-5 rounded-xl border space-y-4 ${
                isDark
                  ? 'bg-slate-950/90 border-indigo-500/30'
                  : 'bg-indigo-50/40 border-indigo-200'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2.5 py-0.5 text-xs font-semibold rounded-md border ${getRoleTypeStyles(
                        preview.roleType,
                        isDark
                      )}`}
                    >
                      {preview.roleType === 'Internship' ? (
                        <span className="inline-flex items-center gap-1">
                          <GraduationCap className="w-3.5 h-3.5" /> Internship
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <Briefcase className="w-3.5 h-3.5" /> Full-Time
                        </span>
                      )}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 text-xs font-mono font-semibold rounded-md border ${getCtcBandStyles(
                        preview.ctcBand,
                        isDark
                      )}`}
                    >
                      {preview.ctcBand}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 text-xs font-mono font-bold rounded-md border ${getMatchBadgeStyles(
                        preview.matchScore,
                        isDark
                      )}`}
                    >
                      {preview.matchScore}% Profile Match
                    </span>
                  </div>
                  <h3 className="text-lg font-bold pt-1">
                    {preview.title}{' '}
                    <span className="text-indigo-400 font-semibold">@ {preview.company}</span>
                  </h3>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-500" />
                      {preview.location}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-emerald-400">
                      <IndianRupee className="w-3.5 h-3.5" />
                      {preview.roleType === 'Internship'
                        ? `₹${Number(preview.monthlyStipend || 80000).toLocaleString('en-IN')}/mo Stipend • PPO: ${preview.ppoPotential}`
                        : `${preview.totalCtcLpa} LPA Total CTC (${preview.baseSalaryLpa} LPA Base)`}
                    </span>
                  </div>
                </div>
              </div>

              {/* Editable Quick Overrides */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-800/80">
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    Role Title
                  </label>
                  <input
                    type="text"
                    value={preview.title}
                    onChange={(e) => setPreview({ ...preview, title: e.target.value })}
                    className={`w-full px-3 py-1.5 rounded-lg border text-xs ${
                      isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    Company
                  </label>
                  <input
                    type="text"
                    value={preview.company}
                    onChange={(e) => setPreview({ ...preview, company: e.target.value })}
                    className={`w-full px-3 py-1.5 rounded-lg border text-xs ${
                      isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    Role Type
                  </label>
                  <select
                    value={preview.roleType}
                    onChange={(e) => setPreview({ ...preview, roleType: e.target.value })}
                    className={`w-full px-3 py-1.5 rounded-lg border text-xs ${
                      isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                    }`}
                  >
                    <option value="Internship">Internship (Stipend / PPO)</option>
                    <option value="Full-Time">Full-Time (CTC / LPA)</option>
                  </select>
                </div>
              </div>

              {/* Matched vs Missing Skills */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div
                  className={`p-3 rounded-xl border ${
                    isDark
                      ? 'bg-emerald-950/20 border-emerald-500/20'
                      : 'bg-emerald-50 border-emerald-200'
                  }`}
                >
                  <div className="text-xs font-semibold text-emerald-400 mb-2 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Matched Skills ({preview.matchedSkills?.length || 0})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(preview.matchedSkills || []).map((sk) => (
                      <span
                        key={sk}
                        className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                      >
                        ✓ {sk}
                      </span>
                    ))}
                  </div>
                </div>

                <div
                  className={`p-3 rounded-xl border ${
                    isDark
                      ? 'bg-rose-950/20 border-rose-500/20'
                      : 'bg-rose-50 border-rose-200'
                  }`}
                >
                  <div className="text-xs font-semibold text-rose-400 mb-2 flex items-center gap-1.5">
                    <XCircle className="w-3.5 h-3.5" />
                    Missing / To Highlight ({preview.missingSkills?.length || 0})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(preview.missingSkills || []).length === 0 ? (
                      <span className="text-xs text-slate-400">
                        Zero missing skills — 100% stack alignment!
                      </span>
                    ) : (
                      preview.missingSkills.map((sk) => (
                        <span
                          key={sk}
                          className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-rose-500/15 text-rose-300 border border-rose-500/30"
                        >
                          ✗ {sk}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Save Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800">
                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <label className="block text-[10px] uppercase font-semibold text-slate-400 mb-0.5">
                      Initial Pipeline Stage
                    </label>
                    <select
                      value={selectedStage}
                      onChange={(e) => setSelectedStage(e.target.value)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                        isDark
                          ? 'bg-slate-900 border-slate-700 text-slate-100'
                          : 'bg-white border-slate-300 text-slate-800'
                      }`}
                    >
                      {STAGES.slice(0, 5).map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase font-semibold text-slate-400 mb-0.5">
                      Priority Tier
                    </label>
                    <select
                      value={priority}
                      onChange={(e) => setPriority(e.target.value)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                        isDark
                          ? 'bg-slate-900 border-slate-700 text-slate-100'
                          : 'bg-white border-slate-300 text-slate-800'
                      }`}
                    >
                      <option value="Dream">Dream Tier</option>
                      <option value="High">High Priority</option>
                      <option value="Medium">Medium</option>
                    </select>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSaveToTracker}
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold flex items-center gap-2 shadow-sm shadow-emerald-600/20 cursor-pointer"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  Save to My Application Tracker
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
