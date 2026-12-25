import React, { useState, useEffect } from 'react';
import {
  X,
  ExternalLink,
  CheckCircle2,
  XCircle,
  IndianRupee,
  GraduationCap,
  Briefcase,
  Code2,
  Users,
  Sparkles,
  Copy,
  Check,
  Plus,
  Star,
  Calendar,
  AlertTriangle,
  Search,
  Send,
  Trash2,
  Save,
  ShieldAlert,
} from 'lucide-react';
import api from '../api';
import { buildOutreachMessages } from '../utils/outreach';
import {
  STAGES,
  CTC_BANDS,
  ROUND_TYPES,
  PLATFORMS,
  calculateRealCompensation,
  formatCurrencyINR,
  getRoleTypeStyles,
  getCtcBandStyles,
  getMatchBadgeStyles,
} from '../utils/formatters';

function buildXrayUrls(company, university = 'IIT OR NIT OR IIIT OR BITS') {
  const cleanComp = encodeURIComponent(`"${company}"`);
  return [
    {
      id: 'tech_recruiter',
      label: 'Find Technical Recruiters',
      desc: 'Talent Acquisition & Tech Sourcers',
      url: `https://www.google.com/search?q=site:linkedin.com/in+${cleanComp}+("technical+recruiter"+OR+"talent+acquisition"+OR+"tech+recruiter")+India`,
    },
    {
      id: 'campus_recruiter',
      label: 'Find Campus / University Recruiters',
      desc: 'Early Careers, Intern & New Grad Hiring',
      url: `https://www.google.com/search?q=site:linkedin.com/in+${cleanComp}+("university+recruiter"+OR+"campus+recruiter"+OR+"early+careers"+OR+"university+relations")`,
    },
    {
      id: 'hiring_manager',
      label: 'Find Hiring Managers & EMs',
      desc: 'Engineering Managers & Tech Leads',
      url: `https://www.google.com/search?q=site:linkedin.com/in+${cleanComp}+("engineering+manager"+OR+"hiring"+OR+"staff+engineer"+OR+"director+of+engineering")+India`,
    },
    {
      id: 'college_alumni',
      label: 'Find College Alumni & SDEs',
      desc: 'Highest Referral Conversion Rate',
      url: `https://www.google.com/search?q=site:linkedin.com/in+${cleanComp}+("software+engineer"+OR+"SDE"+OR+"member+of+technical+staff")+${encodeURIComponent(university)}`,
    },
  ];
}

export default function ApplicationDrawer({
  application,
  isOpen,
  onClose,
  onUpdate,
  onDelete,
  isDark = true,
  initialTab = 'overview',
  userUniversity = '',
  userProfile,
}) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [copiedKey, setCopiedKey] = useState(null);

  // Round Form state
  const [showAddRound, setShowAddRound] = useState(false);
  const [newRound, setNewRound] = useState({
    roundType: 'OA',
    platform: 'HackerRank',
    scheduledDate: new Date().toISOString().slice(0, 10),
    score: '15/15 test cases',
    topicsAsked: 'DP, Graphs, Sliding Window',
    selfRating: 4,
    status: 'Completed',
    questionsAsked: '',
  });

  // Contact Form state
  const [showAddContact, setShowAddContact] = useState(false);
  const [newContact, setNewContact] = useState({
    name: '',
    role: 'Alumni',
    linkedinUrl: '',
    status: 'Identified',
  });

  // Outreach Generator state
  const [selectedContactName, setSelectedContactName] = useState('');
  const [selectedContactRole, setSelectedContactRole] = useState('Software Engineer');
  const [templates, setTemplates] = useState(null);
  const [xrayLinks, setXrayLinks] = useState([]);
  const [generatingMsg, setGeneratingMsg] = useState(false);

  useEffect(() => {
    if (application) {
      setForm(JSON.parse(JSON.stringify(application)));
      setActiveTab(initialTab || 'overview');
      const localTpl = buildOutreachMessages({
        profile: userProfile,
        company: application.company,
        roleTitle: application.title,
        roleType: application.roleType,
        contactName: application.contacts?.[0]?.name || 'there',
        contactRole: application.contacts?.[0]?.role || 'Software Engineer',
        university: userUniversity,
        matchedSkills: application.matchedSkills || [],
        jobUrl: application.jobUrl,
      });
      setTemplates(localTpl);
      setXrayLinks(buildXrayUrls(application.company, userUniversity));

      // Also fetch server X-Ray links if available
      api
        .getOutreachXray({
          company: application.company,
          university: userUniversity,
        })
        .then((res) => {
          if (Array.isArray(res?.links) && res.links.length > 0) {
            setXrayLinks(res.links);
          }
        })
        .catch(() => {});
    }
  }, [application, initialTab, userUniversity]);

  if (!isOpen || !form) return null;

  const handleSaveOverview = async () => {
    setSaving(true);
    try {
      let updated = form;
      try {
        updated = await api.updateApplication(form._id, form);
      } catch {
        // Keep local update if server offline
      }
      if (onUpdate) onUpdate(updated);
    } finally {
      setSaving(false);
    }
  };

  const handleAddRound = async (e) => {
    e.preventDefault();
    const roundEntry = {
      id: `rnd-${Date.now()}`,
      ...newRound,
      topicsAsked:
        typeof newRound.topicsAsked === 'string'
          ? newRound.topicsAsked
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean)
          : newRound.topicsAsked,
    };

    const nextRounds = [...(form.rounds || []), roundEntry];
    const nextForm = { ...form, rounds: nextRounds };
    setForm(nextForm);
    setShowAddRound(false);

    try {
      const saved = await api.addApplicationRound(form._id, roundEntry);
      if (onUpdate) onUpdate(saved);
    } catch {
      if (onUpdate) onUpdate(nextForm);
    }
  };

  const handleDeleteRound = async (roundId) => {
    const nextRounds = (form.rounds || []).filter((r) => (r._id || r.id) !== roundId);
    const nextForm = { ...form, rounds: nextRounds };
    setForm(nextForm);
    try {
      const saved = await api.updateApplication(form._id, { rounds: nextRounds });
      if (onUpdate) onUpdate(saved);
    } catch {
      if (onUpdate) onUpdate(nextForm);
    }
  };

  const handleAddContact = async (e) => {
    e.preventDefault();
    if (!newContact.name.trim()) return;
    const contactEntry = {
      id: `cnt-${Date.now()}`,
      ...newContact,
      lastContactedAt: new Date().toISOString(),
    };
    const nextContacts = [...(form.contacts || []), contactEntry];
    const nextForm = { ...form, contacts: nextContacts };
    setForm(nextForm);
    setSelectedContactName(newContact.name);
    setSelectedContactRole(newContact.role);
    setNewContact({ name: '', role: 'Alumni', linkedinUrl: '', status: 'Identified' });
    setShowAddContact(false);

    try {
      const saved = await api.updateApplication(form._id, { contacts: nextContacts });
      if (onUpdate) onUpdate(saved);
    } catch {
      if (onUpdate) onUpdate(nextForm);
    }
  };

  const handleContactStatusChange = async (idx, nextStatus) => {
    const nextContacts = [...(form.contacts || [])];
    nextContacts[idx] = { ...nextContacts[idx], status: nextStatus };
    const nextForm = { ...form, contacts: nextContacts };
    setForm(nextForm);
    try {
      const saved = await api.updateApplication(form._id, { contacts: nextContacts });
      if (onUpdate) onUpdate(saved);
    } catch {
      if (onUpdate) onUpdate(nextForm);
    }
  };

  const handleRegenerateTemplates = async () => {
    setGeneratingMsg(true);
    try {
      const localTpl = buildOutreachMessages({
        profile: userProfile,
        company: form.company,
        roleTitle: form.title,
        roleType: form.roleType,
        contactName: selectedContactName,
        contactRole: selectedContactRole,
        university: userUniversity,
        matchedSkills: form.matchedSkills || [],
        jobUrl: form.jobUrl,
      });
      try {
        const res = await api.generateOutreachMessages({
          company: form.company,
          roleTitle: form.title,
          roleType: form.roleType,
          contactName: selectedContactName,
          contactRole: selectedContactRole,
          university: userUniversity,
          matchedSkills: form.matchedSkills,
          jobUrl: form.jobUrl,
        });
        setTemplates({
          connectionNote:
            res?.connectionNote || res?.linkedinNote || localTpl.connectionNote,
          referralRequest:
            res?.referralRequest || res?.alumniReferral || localTpl.referralRequest,
          recruiterPing: res?.recruiterPing || localTpl.recruiterPing,
          hmColdEmail: res?.hmColdEmail || res?.coldEmail || localTpl.hmColdEmail,
        });
      } catch {
        setTemplates(localTpl);
      }
    } finally {
      setGeneratingMsg(false);
    }
  };

  const copyText = (key, text) => {
    navigator.clipboard.writeText(text || '');
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const realComp = calculateRealCompensation(form.fullTimeDetails || {});

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
      <div
        className={`w-full max-w-4xl h-full flex flex-col border-l shadow-sm overflow-hidden ${
          isDark
            ? 'bg-slate-900 border-slate-800 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* Top Header */}
        <div
          className={`px-6 py-4 border-b flex flex-wrap items-start justify-between gap-4 ${
            isDark ? 'bg-slate-950/80 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2.5 py-0.5 text-xs font-semibold rounded-md border ${getRoleTypeStyles(
                  form.roleType,
                  isDark
                )}`}
              >
                {form.roleType}
              </span>
              <span
                className={`px-2.5 py-0.5 text-xs font-mono font-semibold rounded-md border ${getCtcBandStyles(
                  form.ctcBand,
                  isDark
                )}`}
              >
                {form.ctcBand}
              </span>
              <span
                className={`px-2.5 py-0.5 text-xs font-mono font-bold rounded-md border ${getMatchBadgeStyles(
                  form.matchScore,
                  isDark
                )}`}
              >
                {form.matchScore}% Match
              </span>
              {form.jobUrl && (
                <a
                  href={form.jobUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-indigo-400 hover:text-indigo-300 font-medium"
                >
                  Job Posting <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
            <h2 className="text-xl font-bold tracking-tight">
              {form.title}{' '}
              <span className="text-indigo-400 font-semibold">@ {form.company}</span>
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={form.stage}
              onChange={(e) => {
                const updated = { ...form, stage: e.target.value };
                setForm(updated);
                if (onUpdate) onUpdate(updated);
                api.updateApplication(form._id, { stage: e.target.value }).catch(() => {});
              }}
              className={`px-3 py-1.5 rounded-xl border text-xs font-bold ${
                isDark
                  ? 'bg-slate-900 border-indigo-500/40 text-indigo-300'
                  : 'bg-indigo-50 border-indigo-200 text-indigo-700'
              }`}
            >
              {STAGES.map((st) => (
                <option key={st} value={st}>
                  Stage: {st}
                </option>
              ))}
            </select>

            <button
              onClick={handleSaveOverview}
              disabled={saving}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Changes'}
            </button>

            <button
              onClick={onClose}
              className={`p-2 rounded-xl border ${
                isDark
                  ? 'border-slate-800 hover:bg-slate-800 text-slate-400'
                  : 'border-slate-200 hover:bg-slate-100 text-slate-600'
              }`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div
          className={`px-6 border-b flex items-center gap-2 overflow-x-auto ${
            isDark ? 'bg-slate-950/40 border-slate-800' : 'bg-slate-100/70 border-slate-200'
          }`}
        >
          <button
            onClick={() => setActiveTab('overview')}
            className={`py-3 px-4 text-xs font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'overview'
                ? 'border-indigo-500 text-indigo-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <IndianRupee className="w-4 h-4" />
            1. Overview & Compensation ({form.roleType})
          </button>
          <button
            onClick={() => setActiveTab('rounds')}
            className={`py-3 px-4 text-xs font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'rounds'
                ? 'border-indigo-500 text-indigo-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Code2 className="w-4 h-4" />
            2. OA & Interview Rounds Log
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-indigo-500/20 text-indigo-300">
              {form.rounds?.length || 0}
            </span>
          </button>
          <button
            onClick={() => setActiveTab('outreach')}
            className={`py-3 px-4 text-xs font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'outreach'
                ? 'border-indigo-500 text-indigo-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users className="w-4 h-4" />
            3. Referrals, Contacts & Cold Outreach
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-emerald-500/20 text-emerald-300">
              {form.contacts?.length || 0}
            </span>
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* TAB 1: OVERVIEW & COMPENSATION */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Role Mode Switcher Pill inside Drawer */}
              <div
                className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-4 ${
                  isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Compensation & Role Mode
                  </div>
                  <p className="text-xs text-slate-500">
                    Switch between Internship (Stipend / PPO) and Full-Time (CTC / Year-1 Real In-Hand)
                  </p>
                </div>
                <div className="inline-flex p-1 rounded-xl bg-slate-900 border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, roleType: 'Internship' })}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                      form.roleType === 'Internship'
                        ? 'bg-purple-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <GraduationCap className="w-3.5 h-3.5" />
                    Internship Mode
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, roleType: 'Full-Time' })}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                      form.roleType === 'Full-Time'
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Briefcase className="w-3.5 h-3.5" />
                    Full-Time (LPA) Mode
                  </button>
                </div>
              </div>

              {/* Conditional Compensation Matrix */}
              {form.roleType === 'Internship' ? (
                <div
                  className={`p-5 rounded-xl border space-y-4 ${
                    isDark
                      ? 'bg-purple-950/15 border-purple-500/30'
                      : 'bg-purple-50/50 border-purple-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-purple-300 flex items-center gap-2">
                      <GraduationCap className="w-4 h-4" />
                      Internship Stipend, Season & PPO Conversion Tracker
                    </h3>
                    <span className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                      Total Term Payout:{' '}
                      {formatCurrencyINR(
                        Math.round(
                          ((form.internshipDetails?.monthlyStipend || 80000) *
                            (form.internshipDetails?.durationWeeks || 10)) /
                            4.33
                        )
                      )}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        Season
                      </label>
                      <input
                        type="text"
                        value={form.internshipDetails?.season || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            internshipDetails: {
                              ...form.internshipDetails,
                              season: e.target.value,
                            },
                          })
                        }
                        placeholder="Summer 2027 / Winter 2027"
                        className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold ${
                          isDark
                            ? 'bg-slate-900 border-slate-800 text-slate-100'
                            : 'bg-white border-slate-300'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        Duration (Weeks)
                      </label>
                      <input
                        type="number"
                        value={form.internshipDetails?.durationWeeks || 10}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            internshipDetails: {
                              ...form.internshipDetails,
                              durationWeeks: Number(e.target.value),
                            },
                          })
                        }
                        className={`w-full px-3 py-2 rounded-xl border text-xs font-mono font-semibold ${
                          isDark
                            ? 'bg-slate-900 border-slate-800 text-slate-100'
                            : 'bg-white border-slate-300'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        Monthly Stipend (₹ / month)
                      </label>
                      <input
                        type="number"
                        value={form.internshipDetails?.monthlyStipend || 80000}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            internshipDetails: {
                              ...form.internshipDetails,
                              monthlyStipend: Number(e.target.value),
                            },
                          })
                        }
                        className={`w-full px-3 py-2 rounded-xl border text-xs font-mono font-bold text-emerald-400 ${
                          isDark
                            ? 'bg-slate-900 border-slate-800'
                            : 'bg-white border-slate-300'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        PPO / Return Offer Potential
                      </label>
                      <select
                        value={form.internshipDetails?.ppoPotential || 'High'}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            internshipDetails: {
                              ...form.internshipDetails,
                              ppoPotential: e.target.value,
                            },
                          })
                        }
                        className={`w-full px-3 py-2 rounded-xl border text-xs font-bold ${
                          isDark
                            ? 'bg-slate-900 border-slate-800 text-slate-100'
                            : 'bg-white border-slate-300'
                        }`}
                      >
                        <option value="High">High (Day-0 PPO Track)</option>
                        <option value="Medium">Medium (Headcount Dependent)</option>
                        <option value="Low">Low (Intern-Only)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        Target Grad Batch
                      </label>
                      <input
                        type="text"
                        value={form.internshipDetails?.targetGradBatch || '2027'}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            internshipDetails: {
                              ...form.internshipDetails,
                              targetGradBatch: e.target.value,
                            },
                          })
                        }
                        className={`w-full px-3 py-2 rounded-xl border text-xs font-mono ${
                          isDark
                            ? 'bg-slate-900 border-slate-800 text-slate-100'
                            : 'bg-white border-slate-300'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        PPO Equivalent CTC Tier
                      </label>
                      <select
                        value={form.ctcBand}
                        onChange={(e) => setForm({ ...form, ctcBand: e.target.value })}
                        className={`w-full px-3 py-2 rounded-xl border text-xs font-mono font-bold ${
                          isDark
                            ? 'bg-slate-900 border-slate-800 text-slate-100'
                            : 'bg-white border-slate-300'
                        }`}
                      >
                        {CTC_BANDS.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">
                      Perks & Relocation Package
                    </label>
                    <input
                      type="text"
                      value={form.internshipDetails?.perks || ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          internshipDetails: {
                            ...form.internshipDetails,
                            perks: e.target.value,
                          },
                        })
                      }
                      placeholder="Flights + 15 Days Hotel + Free Meals + MacBook Pro"
                      className={`w-full px-3 py-2 rounded-xl border text-xs ${
                        isDark
                          ? 'bg-slate-900 border-slate-800 text-slate-100'
                          : 'bg-white border-slate-300'
                      }`}
                    />
                  </div>
                </div>
              ) : (
                <div
                  className={`p-5 rounded-xl border space-y-4 ${
                    isDark
                      ? 'bg-sky-950/15 border-sky-500/30'
                      : 'bg-sky-50/50 border-sky-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-sky-300 flex items-center gap-2">
                      <Briefcase className="w-4 h-4" />
                      Full-Time CTC Breakdown & Year-1 Real In-Hand Calculator
                    </h3>
                    <span
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold border ${
                        realComp.inflationPct > 35
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                          : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      }`}
                    >
                      {realComp.inflationPct > 35
                        ? `⚠️ ${realComp.inflationPct}% Multi-Yr ESOP Inflation`
                        : `✓ ${100 - realComp.inflationPct}% Guaranteed Cash Ratio`}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        Base Salary (LPA)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        value={form.fullTimeDetails?.baseSalaryLpa || 0}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            fullTimeDetails: {
                              ...form.fullTimeDetails,
                              baseSalaryLpa: Number(e.target.value),
                            },
                          })
                        }
                        className={`w-full px-3 py-2 rounded-xl border text-xs font-mono font-bold text-emerald-400 ${
                          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        Total Headline CTC (LPA)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        value={form.fullTimeDetails?.totalCtcLpa || 0}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            fullTimeDetails: {
                              ...form.fullTimeDetails,
                              totalCtcLpa: Number(e.target.value),
                            },
                          })
                        }
                        className={`w-full px-3 py-2 rounded-xl border text-xs font-mono font-bold ${
                          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        Joining/Perf Bonus (LPA)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        value={form.fullTimeDetails?.joiningBonusLpa || 0}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            fullTimeDetails: {
                              ...form.fullTimeDetails,
                              joiningBonusLpa: Number(e.target.value),
                            },
                          })
                        }
                        className={`w-full px-3 py-2 rounded-xl border text-xs font-mono ${
                          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        4-Yr ESOPs / Equity (LPA)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        value={form.fullTimeDetails?.esopsLpa || 0}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            fullTimeDetails: {
                              ...form.fullTimeDetails,
                              esopsLpa: Number(e.target.value),
                            },
                          })
                        }
                        className={`w-full px-3 py-2 rounded-xl border text-xs font-mono ${
                          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                        }`}
                      />
                    </div>
                  </div>

                  {/* Auto-calculated Real In-Hand vs Inflated CTC Strip */}
                  <div
                    className={`p-4 rounded-xl border grid grid-cols-1 sm:grid-cols-3 gap-4 ${
                      isDark ? 'bg-slate-950/90 border-slate-800' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div>
                      <div className="text-[11px] text-slate-400">
                        Est. Monthly Take-Home (Post-Tax/PF)
                      </div>
                      <div className="text-lg font-mono font-semibold text-emerald-400">
                        {formatCurrencyINR(realComp.monthlyInHandINR)}/mo
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">
                        Year-1 Guaranteed Cash (Base + Bonus)
                      </div>
                      <div className="text-lg font-mono font-bold text-indigo-400">
                        {realComp.year1GuaranteedCash} LPA{' '}
                        <span className="text-xs text-slate-500">
                          (+{realComp.year1EsopValue}L Yr-1 RSU)
                        </span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">
                        Headline CTC vs Real Year-1 Cash
                      </div>
                      <div className="text-lg font-mono font-bold text-amber-400">
                        {realComp.totalCtcLpa}L vs {realComp.year1GuaranteedCash}L
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1 flex items-center gap-1">
                        <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                        Bond / Clawback / Lock-in Warning
                      </label>
                      <input
                        type="text"
                        value={form.fullTimeDetails?.bondWarning || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            fullTimeDetails: {
                              ...form.fullTimeDetails,
                              bondWarning: e.target.value,
                            },
                          })
                        }
                        className={`w-full px-3 py-2 rounded-xl border text-xs ${
                          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        Notice Period / Joining Timeline
                      </label>
                      <input
                        type="text"
                        value={form.fullTimeDetails?.noticePeriod || ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            fullTimeDetails: {
                              ...form.fullTimeDetails,
                              noticePeriod: e.target.value,
                            },
                          })
                        }
                        className={`w-full px-3 py-2 rounded-xl border text-xs ${
                          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                        }`}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Matched vs Missing Skills */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div
                  className={`p-4 rounded-xl border ${
                    isDark
                      ? 'bg-emerald-950/15 border-emerald-500/25'
                      : 'bg-emerald-50/70 border-emerald-200'
                  }`}
                >
                  <div className="text-xs font-bold text-emerald-400 mb-2.5 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    Matched Profile Skills ({form.matchedSkills?.length || 0})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(form.matchedSkills || []).map((sk) => (
                      <span
                        key={sk}
                        className="px-2.5 py-1 rounded-lg text-xs font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                      >
                        ✓ {sk}
                      </span>
                    ))}
                  </div>
                </div>

                <div
                  className={`p-4 rounded-xl border ${
                    isDark
                      ? 'bg-rose-950/15 border-rose-500/25'
                      : 'bg-rose-50/70 border-rose-200'
                  }`}
                >
                  <div className="text-xs font-bold text-rose-400 mb-2.5 flex items-center gap-1.5">
                    <XCircle className="w-4 h-4" />
                    Missing / Prep Gap Skills ({form.missingSkills?.length || 0})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(form.missingSkills || []).length === 0 ? (
                      <span className="text-xs text-slate-400">
                        All required skills matched!
                      </span>
                    ) : (
                      form.missingSkills.map((sk) => (
                        <span
                          key={sk}
                          className="px-2.5 py-1 rounded-lg text-xs font-mono bg-rose-500/15 text-rose-300 border border-rose-500/30"
                        >
                          ✗ {sk}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Application Dates, URL & Notes */}
              <div
                className={`p-4 rounded-xl border space-y-4 ${
                  isDark ? 'bg-slate-950/50 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">
                      Job Posting / Application URL
                    </label>
                    <input
                      type="url"
                      value={form.jobUrl || ''}
                      onChange={(e) => setForm({ ...form, jobUrl: e.target.value })}
                      className={`w-full px-3 py-2 rounded-xl border text-xs font-mono ${
                        isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">
                      OA / Next Round Deadline
                    </label>
                    <input
                      type="date"
                      value={
                        form.oaDeadline
                          ? new Date(form.oaDeadline).toISOString().slice(0, 10)
                          : ''
                      }
                      onChange={(e) => setForm({ ...form, oaDeadline: e.target.value })}
                      className={`w-full px-3 py-2 rounded-xl border text-xs font-mono ${
                        isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">
                      Next Follow-Up SLA Date
                    </label>
                    <input
                      type="date"
                      value={
                        form.nextFollowUpDate
                          ? new Date(form.nextFollowUpDate).toISOString().slice(0, 10)
                          : ''
                      }
                      onChange={(e) =>
                        setForm({ ...form, nextFollowUpDate: e.target.value })
                      }
                      className={`w-full px-3 py-2 rounded-xl border text-xs font-mono ${
                        isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                      }`}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Application Notes & Strategy
                  </label>
                  <textarea
                    rows={3}
                    value={form.notes || ''}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder="Track referral code, OA test links, recruiter phone screen notes..."
                    className={`w-full p-3 rounded-xl border text-xs ${
                      isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                    }`}
                  />
                </div>
              </div>

              {onDelete && (
                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={() => onDelete(form._id)}
                    className="px-3 py-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Application
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: OA & INTERVIEW ROUNDS LOG */}
          {activeTab === 'rounds' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold">
                    OA & Technical Interview Post-Mortem Log
                  </h3>
                  <p className="text-xs text-slate-400">
                    Log HackerRank/CodeSignal OAs, DSA rounds, System Design questions & test-case scores
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddRound(!showAddRound)}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Log OA / Interview Round
                </button>
              </div>

              {showAddRound && (
                <form
                  onSubmit={handleAddRound}
                  className={`p-5 rounded-xl border space-y-4 ${
                    isDark
                      ? 'bg-slate-950/80 border-indigo-500/40'
                      : 'bg-indigo-50/40 border-indigo-200'
                  }`}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        Round Type
                      </label>
                      <select
                        value={newRound.roundType}
                        onChange={(e) =>
                          setNewRound({ ...newRound, roundType: e.target.value })
                        }
                        className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold ${
                          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                        }`}
                      >
                        {ROUND_TYPES.map((rt) => (
                          <option key={rt} value={rt}>
                            {rt}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        Platform
                      </label>
                      <select
                        value={newRound.platform}
                        onChange={(e) =>
                          setNewRound({ ...newRound, platform: e.target.value })
                        }
                        className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold ${
                          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                        }`}
                      >
                        {PLATFORMS.map((pl) => (
                          <option key={pl} value={pl}>
                            {pl}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        Date / Deadline
                      </label>
                      <input
                        type="date"
                        value={newRound.scheduledDate}
                        onChange={(e) =>
                          setNewRound({ ...newRound, scheduledDate: e.target.value })
                        }
                        className={`w-full px-3 py-2 rounded-xl border text-xs font-mono ${
                          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        Score / Test Cases Passed
                      </label>
                      <input
                        type="text"
                        value={newRound.score}
                        onChange={(e) => setNewRound({ ...newRound, score: e.target.value })}
                        placeholder="e.g., 14/15 test cases or 600/600"
                        className={`w-full px-3 py-2 rounded-xl border text-xs font-mono ${
                          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        Topics Asked (comma-separated)
                      </label>
                      <input
                        type="text"
                        value={newRound.topicsAsked}
                        onChange={(e) =>
                          setNewRound({ ...newRound, topicsAsked: e.target.value })
                        }
                        placeholder="DP, Graphs, React, System Design"
                        className={`w-full px-3 py-2 rounded-xl border text-xs ${
                          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1">
                        Self-Rating (1 to 5 Stars)
                      </label>
                      <select
                        value={newRound.selfRating}
                        onChange={(e) =>
                          setNewRound({ ...newRound, selfRating: Number(e.target.value) })
                        }
                        className={`w-full px-3 py-2 rounded-xl border text-xs font-bold ${
                          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                        }`}
                      >
                        {[5, 4, 3, 2, 1].map((n) => (
                          <option key={n} value={n}>
                            {'★'.repeat(n)} ({n}/5)
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">
                      Exact Questions Asked & Post-Mortem Notes
                    </label>
                    <textarea
                      rows={3}
                      value={newRound.questionsAsked}
                      onChange={(e) =>
                        setNewRound({ ...newRound, questionsAsked: e.target.value })
                      }
                      placeholder="Q1: Shortest Path with K Stops variant (Dijkstra). Q2: Rate Limiter LLD..."
                      className={`w-full p-3 rounded-xl border text-xs ${
                        isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                      }`}
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddRound(false)}
                      className="px-3.5 py-1.5 rounded-xl border border-slate-700 text-xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                    >
                      Save Round Entry
                    </button>
                  </div>
                </form>
              )}

              {(form.rounds || []).length === 0 ? (
                <div
                  className={`p-8 rounded-xl border text-center space-y-2 ${
                    isDark ? 'bg-slate-950/40 border-slate-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <Code2 className="w-8 h-8 text-indigo-400 mx-auto" />
                  <div className="text-sm font-bold">No OA or Interview Rounds Logged Yet</div>
                  <p className="text-xs text-slate-400 max-w-md mx-auto">
                    Click &ldquo;Log OA / Interview Round&rdquo; above to track HackerRank/CodeSignal test scores, DSA topics asked, and post-mortem notes.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {form.rounds.map((rnd, idx) => {
                    const topics = Array.isArray(rnd.topicsAsked)
                      ? rnd.topicsAsked
                      : String(rnd.topicsAsked || '')
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean);
                    return (
                      <div
                        key={rnd._id || rnd.id || idx}
                        className={`p-4 rounded-xl border space-y-3 ${
                          isDark
                            ? 'bg-slate-950/70 border-slate-800'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                              Round {idx + 1}: {rnd.roundType || rnd.type || 'OA'}
                            </span>
                            <span className="px-2.5 py-1 rounded-lg text-xs font-mono bg-slate-800 text-slate-300">
                              {rnd.platform || 'HackerRank'}
                            </span>
                            {rnd.score && (
                              <span className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                Score: {rnd.score}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-amber-400 text-xs font-mono">
                              {'★'.repeat(Number(rnd.selfRating) || 4)}
                              {'☆'.repeat(5 - (Number(rnd.selfRating) || 4))}
                            </span>
                            {rnd.scheduledDate && (
                              <span className="text-xs font-mono text-slate-400 flex items-center gap-1">
                                <Calendar className="w-3.5 h-3.5" />
                                {new Date(rnd.scheduledDate).toLocaleDateString()}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteRound(rnd._id || rnd.id)}
                              className="text-slate-500 hover:text-rose-400"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {topics.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {topics.map((tp) => (
                              <span
                                key={tp}
                                className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-indigo-500/10 text-indigo-300 border border-indigo-500/20"
                              >
                                #{tp}
                              </span>
                            ))}
                          </div>
                        )}

                        {(rnd.questionsAsked || rnd.notes) && (
                          <div
                            className={`p-3 rounded-xl text-xs font-mono whitespace-pre-wrap ${
                              isDark ? 'bg-slate-900 text-slate-300' : 'bg-white text-slate-700'
                            }`}
                          >
                            {rnd.questionsAsked || rnd.notes}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: REFERRALS, CONTACTS & COLD OUTREACH */}
          {activeTab === 'outreach' && (
            <div className="space-y-6">
              {/* 1-Click LinkedIn X-Ray People Finder */}
              <div
                className={`p-5 rounded-xl border space-y-3 ${
                  isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold flex items-center gap-2">
                      <Search className="w-4 h-4 text-indigo-400" />
                      1-Click LinkedIn X-Ray People Finder for {form.company}
                    </h3>
                    <p className="text-xs text-slate-400">
                      Bypass LinkedIn search limits to uncover decision-makers and alumni at {form.company}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {xrayLinks.map((item) => (
                    <a
                      key={item.id || item.label}
                      href={item.url || item.googleUrl}
                      target="_blank"
                      rel="noreferrer"
                      className={`p-3 rounded-xl border flex items-center justify-between transition-all ${
                        isDark
                          ? 'bg-slate-900/90 border-slate-800 hover:border-indigo-500/50 hover:bg-slate-900'
                          : 'bg-white border-slate-200 hover:border-indigo-400'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-bold text-indigo-400">
                          {item.label || item.title}
                        </div>
                        <div className="text-[11px] text-slate-400">{item.desc || 'Google X-Ray Search'}</div>
                      </div>
                      <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
                    </a>
                  ))}
                </div>
              </div>

              {/* Contacts Pipeline Manager */}
              <div
                className={`p-5 rounded-xl border space-y-4 ${
                  isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold">
                      Tracked Referrers & Recruiter Contacts ({form.contacts?.length || 0})
                    </h3>
                    <p className="text-xs text-slate-400">
                      Track progression: Identified → Contacted → Replied → Referred
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAddContact(!showAddContact)}
                    className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Contact
                  </button>
                </div>

                {showAddContact && (
                  <form
                    onSubmit={handleAddContact}
                    className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-2"
                  >
                    <input
                      type="text"
                      placeholder="Full Name (e.g. Rohan Verma)"
                      value={newContact.name}
                      onChange={(e) =>
                        setNewContact({ ...newContact, name: e.target.value })
                      }
                      className={`px-3 py-2 rounded-xl border text-xs ${
                        isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                      }`}
                    />
                    <select
                      value={newContact.role}
                      onChange={(e) =>
                        setNewContact({ ...newContact, role: e.target.value })
                      }
                      className={`px-3 py-2 rounded-xl border text-xs ${
                        isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                      }`}
                    >
                      <option value="Alumni">College Alumni</option>
                      <option value="Recruiter">Technical / Campus Recruiter</option>
                      <option value="Hiring Manager">Hiring Manager / EM</option>
                      <option value="Engineer">SDE / Senior Engineer</option>
                    </select>
                    <select
                      value={newContact.status}
                      onChange={(e) =>
                        setNewContact({ ...newContact, status: e.target.value })
                      }
                      className={`px-3 py-2 rounded-xl border text-xs ${
                        isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                      }`}
                    >
                      <option value="Identified">Identified</option>
                      <option value="Contacted">Contacted</option>
                      <option value="Replied">Replied</option>
                      <option value="Referred">Referred ✓</option>
                    </select>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                    >
                      Save Contact
                    </button>
                  </form>
                )}

                {(form.contacts || []).length === 0 ? (
                  <div className="text-xs text-slate-400 py-2">
                    No contacts added yet. Find an alumni or recruiter above and add them here.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {form.contacts.map((cnt, idx) => (
                      <div
                        key={cnt.id || idx}
                        className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                          isDark
                            ? 'bg-slate-900 border-slate-800'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-indigo-500/20 text-indigo-300 flex items-center justify-center font-bold text-xs">
                            {(cnt.name || 'C')[0]}
                          </div>
                          <div>
                            <div className="text-xs font-bold">{cnt.name}</div>
                            <div className="text-[11px] text-slate-400">{cnt.role}</div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedContactName(cnt.name);
                              setSelectedContactRole(cnt.role);
                              handleRegenerateTemplates();
                            }}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25 cursor-pointer"
                          >
                            Personalize Templates
                          </button>
                          <select
                            value={cnt.status || 'Identified'}
                            onChange={(e) =>
                              handleContactStatusChange(idx, e.target.value)
                            }
                            className={`px-2.5 py-1 rounded-lg border text-xs font-bold ${
                              cnt.status === 'Referred'
                                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                                : cnt.status === 'Contacted'
                                ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                                : 'bg-slate-800 border-slate-700 text-slate-300'
                            }`}
                          >
                            <option value="Identified">Identified</option>
                            <option value="Contacted">Contacted</option>
                            <option value="Replied">Replied</option>
                            <option value="Referred">Referred ✓</option>
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Embedded 1-Click Message Generator */}
              <div
                className={`p-5 rounded-xl border space-y-4 ${
                  isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-emerald-400" />
                      1-Click Tailored Outreach Generator
                    </h3>
                    <p className="text-xs text-slate-400">
                      Injects your matched skills ({form.matchedSkills?.slice(0, 3).join(', ')}) & role context
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={selectedContactName}
                      onChange={(e) => setSelectedContactName(e.target.value)}
                      placeholder="Recipient Name"
                      className={`px-3 py-1.5 rounded-lg border text-xs w-36 ${
                        isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-300'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={handleRegenerateTemplates}
                      disabled={generatingMsg}
                      className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                    >
                      {generatingMsg ? 'Generating...' : 'Refresh Templates'}
                    </button>
                  </div>
                </div>

                {templates && (
                  <div className="grid grid-cols-1 gap-4">
                    {/* Template 1: <300 char LinkedIn Note */}
                    <div
                      className={`p-4 rounded-xl border space-y-2 ${
                        isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-indigo-400">
                            1. LinkedIn Connection Note (&lt;300 chars)
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold ${
                              (templates.connectionNote?.length || 0) <= 300
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-rose-500/15 text-rose-300'
                            }`}
                          >
                            {templates.connectionNote?.length || 0} / 300 chars
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText('conn', templates.connectionNote)}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          {copiedKey === 'conn' ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" /> Copy
                            </>
                          )}
                        </button>
                      </div>
                      <p className="text-xs font-mono text-slate-300 whitespace-pre-wrap">
                        {templates.connectionNote}
                      </p>
                    </div>

                    {/* Template 2: Referral Request with 3rd-Person Blurb */}
                    <div
                      className={`p-4 rounded-xl border space-y-2 ${
                        isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-purple-400">
                          2. Referral Request with Ready-to-Paste 3rd-Person Blurb
                        </span>
                        <button
                          type="button"
                          onClick={() => copyText('ref', templates.referralRequest)}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          {copiedKey === 'ref' ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" /> Copy
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="text-xs font-mono text-slate-300 whitespace-pre-wrap overflow-x-auto">
                        {templates.referralRequest}
                      </pre>
                    </div>

                    {/* Template 3 & 4: Recruiter Ping & Hiring Manager Cold Email */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div
                        className={`p-4 rounded-xl border space-y-2 ${
                          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-emerald-400">
                            3. Recruiter Post-Apply Ping
                          </span>
                          <button
                            type="button"
                            onClick={() => copyText('rec', templates.recruiterPing)}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            {copiedKey === 'rec' ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" /> Copy
                              </>
                            )}
                          </button>
                        </div>
                        <pre className="text-xs font-mono text-slate-300 whitespace-pre-wrap">
                          {templates.recruiterPing}
                        </pre>
                      </div>

                      <div
                        className={`p-4 rounded-xl border space-y-2 ${
                          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-amber-400">
                            4. Hiring Manager Cold Email
                          </span>
                          <button
                            type="button"
                            onClick={() => copyText('hm', templates.hmColdEmail)}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            {copiedKey === 'hm' ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" /> Copy
                              </>
                            )}
                          </button>
                        </div>
                        <pre className="text-xs font-mono text-slate-300 whitespace-pre-wrap">
                          {templates.hmColdEmail}
                        </pre>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
