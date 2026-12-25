import React, { useState, useEffect } from 'react';
import {
  Search,
  Users,
  Sparkles,
  Copy,
  Check,
  ExternalLink,
  Building2,
  GraduationCap,
  Briefcase,
  Send,
  UserCheck,
  Mail,
  MessageSquare,
  Clock,
} from 'lucide-react';
import api from '../api';
import { buildOutreachMessages } from '../utils/outreach';

const QUICK_COMPANIES = [
  'Rubrik',
  'Stripe',
  'Atlassian',
  'Rippling',
  'Uber',
  'Razorpay',
  'Postman',
  'Databricks',
  'Cred',
  'Swiggy',
  'Meesho',
  'Zerodha',
  'Groww',
];

function buildXrayCards(company, university, roleTitle) {
  const c = encodeURIComponent(`"${company || 'company'}"`);
  const u = encodeURIComponent(`"${university || 'IIT'}"`);
  return [
    {
      id: 'tech-recruiters',
      title: 'Technical Recruiters & Sourcers',
      badge: 'Fastest OA Link',
      desc: `Find tech recruiters hiring for engineering roles at ${company}`,
      query: `site:linkedin.com/in ${company} ("technical recruiter" OR "talent acquisition" OR "tech sourcer") India`,
      googleUrl: `https://www.google.com/search?q=site:linkedin.com/in+${c}+("technical+recruiter"+OR+"talent+acquisition"+OR+"tech+recruiter")+India`,
      linkedinUrl: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${company} technical recruiter India`)}`,
    },
    {
      id: 'campus-recruiters',
      title: 'University / Campus Recruiters',
      badge: 'Intern & New-Grad',
      desc: `Early careers & campus hiring leads at ${company}`,
      query: `site:linkedin.com/in ${company} ("university recruiter" OR "campus recruiter" OR "early careers" OR "university relations")`,
      googleUrl: `https://www.google.com/search?q=site:linkedin.com/in+${c}+("university+recruiter"+OR+"campus+recruiter"+OR+"early+careers"+OR+"campus+hiring")`,
      linkedinUrl: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${company} university campus recruiter`)}`,
    },
    {
      id: 'hiring-managers',
      title: 'Engineering Managers & Hiring Leads',
      badge: 'Direct Team Bypass',
      desc: `EMs, Directors of Engineering & Staff Engineers at ${company}`,
      query: `site:linkedin.com/in ${company} ("engineering manager" OR "hiring manager" OR "director of engineering" OR "staff software engineer") India`,
      googleUrl: `https://www.google.com/search?q=site:linkedin.com/in+${c}+("engineering+manager"+OR+"director+of+engineering"+OR+"staff+engineer")+India`,
      linkedinUrl: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${company} engineering manager India`)}`,
    },
    {
      id: 'college-alumni',
      title: `College Alumni at ${company}`,
      badge: '3.4x Referral Reply Rate',
      desc: `SDEs & Engineers from ${university || 'your university'} working at ${company}`,
      query: `site:linkedin.com/in ${company} ("software engineer" OR "SDE" OR "member of technical staff") ${university}`,
      googleUrl: `https://www.google.com/search?q=site:linkedin.com/in+${c}+("software+engineer"+OR+"SDE"+OR+"developer")+${u}`,
      linkedinUrl: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${company} software engineer ${university}`)}`,
    },
  ];
}

export default function OutreachView({
  roleMode = 'ALL',
  isDark = true,
  initialContext = null,
  userProfile = null,
}) {
  const [company, setCompany] = useState(initialContext?.company || '');
  const [roleTitle, setRoleTitle] = useState(
    initialContext?.roleTitle || ''
  );
  const [roleType, setRoleType] = useState(
    initialContext?.roleType || (roleMode === 'FULL_TIME' ? 'Full-Time' : 'Internship')
  );
  const [contactName, setContactName] = useState('');
  const [contactPersona, setContactPersona] = useState('Alumni');
  const [university, setUniversity] = useState(
    userProfile?.university || ''
  );
  const [matchedSkills, setMatchedSkills] = useState(
    Array.isArray(initialContext?.matchedSkills) && initialContext.matchedSkills.length > 0
      ? initialContext.matchedSkills.join(', ')
      : (userProfile?.skills || []).slice(0, 8).join(', ')
  );
  const [jobUrl, setJobUrl] = useState(initialContext?.jobUrl || '');

  const [templates, setTemplates] = useState(() =>
    buildOutreachMessages({
      profile: userProfile,
      company: 'the company',
      roleTitle: 'the role',
      roleType: 'Internship',
      contactName: 'there',
      contactPersona: 'Alumni',
      jobUrl: '',
    })
  );
  const [xrayCards, setXrayCards] = useState(() =>
    buildXrayCards('', '', '')
  );
  const [copiedKey, setCopiedKey] = useState(null);
  const [generating, setGenerating] = useState(false);

  // the profile can arrive after this page has opened
  useEffect(() => {
    if (!userProfile) return;
    setUniversity((u) => u || userProfile.university || '');
    setMatchedSkills((m) => m || (userProfile.skills || []).slice(0, 8).join(', '));
  }, [userProfile]);

  useEffect(() => {
    if (initialContext) {
      if (initialContext.company) setCompany(initialContext.company);
      if (initialContext.roleTitle) setRoleTitle(initialContext.roleTitle);
      if (initialContext.roleType) setRoleType(initialContext.roleType);
      if (initialContext.jobUrl) setJobUrl(initialContext.jobUrl);
      if (Array.isArray(initialContext.matchedSkills) && initialContext.matchedSkills.length) {
        setMatchedSkills(initialContext.matchedSkills.join(', '));
      }
    }
  }, [initialContext]);

  useEffect(() => {
    if (roleMode === 'INTERNSHIP') {
      setRoleType('Internship');
      if (!roleTitle.toLowerCase().includes('intern')) {
        setRoleTitle('Software Engineer Intern');
      }
    } else if (roleMode === 'FULL_TIME') {
      setRoleType('Full-Time');
      if (roleTitle.toLowerCase().includes('intern')) {
        setRoleTitle('Software Development Engineer (SDE-1)');
      }
    }
  }, [roleMode]);

  // Auto-update local templates & X-Ray links whenever inputs change
  useEffect(() => {
    const localTpl = buildOutreachMessages({
      profile: userProfile,
      company,
      roleTitle,
      roleType,
      contactName,
      contactPersona,
      university,
      matchedSkills,
      jobUrl,
    });
    setTemplates(localTpl);
    setXrayCards(buildXrayCards(company, university, roleTitle));
  }, [
    company,
    roleTitle,
    roleType,
    contactName,
    contactPersona,
    university,
    matchedSkills,
    jobUrl,
    userProfile,
  ]);

  const handleServerGenerate = async () => {
    setGenerating(true);
    try {
      const localTpl = buildOutreachMessages({
      profile: userProfile,
        company,
        roleTitle,
        roleType,
        contactName,
        contactPersona,
        university,
        matchedSkills,
        jobUrl,
      });
      const res = await api.generateOutreachMessages({
        company,
        roleTitle,
        roleType,
        contactName,
        contactRole: contactPersona,
        university,
        matchedSkills: matchedSkills.split(',').map((s) => s.trim()),
        jobUrl,
      });
      setTemplates({
        connectionNote: res?.connectionNote || res?.linkedinNote || localTpl.connectionNote,
        alumniReferral:
          res?.referralRequest || res?.alumniReferral || localTpl.alumniReferral,
        hmColdEmail: res?.hmColdEmail || res?.coldEmail || localTpl.hmColdEmail,
        recruiterPing: res?.recruiterPing || localTpl.recruiterPing,
        sevenDayFollowUp:
          res?.sevenDayFollowUp || res?.followUp || localTpl.sevenDayFollowUp,
      });
    } catch {
      // Already updated locally
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = (key, text) => {
    navigator.clipboard.writeText(text || '');
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const noteLen = templates.connectionNote?.length || 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            Outreach
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">Find recruiters and alumni, and draft referral requests</p>
        </div>
      </div>

      {/* Quick Company Pills + Configuration Panel */}
      <div
        className={`p-5 rounded-xl border space-y-4 ${
          isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold text-slate-400 mr-1">Quick Target:</span>
          {QUICK_COMPANIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCompany(c)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                company.toLowerCase() === c.toLowerCase()
                  ? 'bg-indigo-600 text-white border-indigo-500'
                  : isDark
                  ? 'bg-slate-950 border-slate-800 text-slate-300 hover:border-indigo-500/40'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 pt-2 border-t border-slate-800/60">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">
              Target Company
            </label>
            <input
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="e.g., Rubrik, Stripe, Atlassian"
              className={`w-full px-3.5 py-2 rounded-xl border text-xs font-bold ${
                isDark
                  ? 'bg-slate-950 border-slate-800 text-slate-100'
                  : 'bg-slate-50 border-slate-300 text-slate-900'
              }`}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">
              Target Role Title
            </label>
            <input
              type="text"
              value={roleTitle}
              onChange={(e) => setRoleTitle(e.target.value)}
              className={`w-full px-3.5 py-2 rounded-xl border text-xs font-semibold ${
                isDark
                  ? 'bg-slate-950 border-slate-800 text-slate-100'
                  : 'bg-slate-50 border-slate-300 text-slate-900'
              }`}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">
              Recipient Name & Persona
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="First Name"
                className={`w-1/2 px-3 py-2 rounded-xl border text-xs ${
                  isDark
                    ? 'bg-slate-950 border-slate-800 text-slate-100'
                    : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
              />
              <select
                value={contactPersona}
                onChange={(e) => setContactPersona(e.target.value)}
                className={`w-1/2 px-2.5 py-2 rounded-xl border text-xs font-semibold ${
                  isDark
                    ? 'bg-slate-950 border-slate-800 text-slate-100'
                    : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
              >
                <option value="Alumni">Alumni</option>
                <option value="Recruiter">Recruiter</option>
                <option value="Hiring Manager">Hiring Mgr</option>
                <option value="SDE">Engineer</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">
              Your University / Alma Mater (for Alumni X-Ray)
            </label>
            <input
              type="text"
              value={university}
              onChange={(e) => setUniversity(e.target.value)}
              placeholder="e.g. IIIT-Delhi"
              className={`w-full px-3.5 py-2 rounded-xl border text-xs ${
                isDark
                  ? 'bg-slate-950 border-slate-800 text-slate-100'
                  : 'bg-slate-50 border-slate-300 text-slate-900'
              }`}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-400 mb-1">
              Matched Skills to Highlight in Pitch
            </label>
            <input
              type="text"
              value={matchedSkills}
              onChange={(e) => setMatchedSkills(e.target.value)}
              className={`w-full px-3.5 py-2 rounded-xl border text-xs font-mono ${
                isDark
                  ? 'bg-slate-950 border-slate-800 text-emerald-300'
                  : 'bg-slate-50 border-slate-300 text-emerald-700'
              }`}
            />
          </div>
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Job Req URL (Optional)
              </label>
              <input
                type="url"
                value={jobUrl}
                onChange={(e) => setJobUrl(e.target.value)}
                placeholder="https://..."
                className={`w-full px-3 py-2 rounded-xl border text-xs font-mono ${
                  isDark
                    ? 'bg-slate-950 border-slate-800 text-slate-100'
                    : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
              />
            </div>
            <button
              type="button"
              onClick={handleServerGenerate}
              disabled={generating}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {generating ? 'Syncing...' : 'Sync Pitch'}
            </button>
          </div>
        </div>
      </div>

      {/* SECTION 1: 1-Click LinkedIn X-Ray People Finders */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <Search className="w-4 h-4 text-indigo-400" />
              1-Click LinkedIn X-Ray People Finders for {company}
            </h2>
            <p className="text-xs text-slate-400">
              Uncover Technical Recruiters, University Recruiters, Engineering Managers, and College Alumni without LinkedIn Premium limits
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {xrayCards.map((card) => (
            <div
              key={card.id}
              className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${
                isDark
                  ? 'bg-slate-900/90 border-slate-800 hover:border-indigo-500/40'
                  : 'bg-white border-slate-200 shadow-sm'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-1">
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                    {card.badge}
                  </span>
                </div>
                <h3 className="text-sm font-bold">{card.title}</h3>
                <p className="text-xs text-slate-400">{card.desc}</p>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-800/60">
                <a
                  href={card.googleUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  Google X-Ray <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href={card.linkedinUrl}
                  target="_blank"
                  rel="noreferrer"
                  className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 ${
                    isDark
                      ? 'border-slate-700 hover:bg-slate-800 text-sky-300'
                      : 'border-slate-300 hover:bg-slate-100 text-sky-700'
                  }`}
                >
                  IN <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* SECTION 2: 5 Tailored Outreach Templates */}
      <div className="space-y-4">
        <h2 className="text-base font-bold flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-emerald-400" />
          Tailored Copy-Ready Outreach Templates for {company}
        </h2>

        {/* Template 1: <300-Char LinkedIn Connection Note */}
        <div
          className={`p-5 rounded-xl border space-y-3 ${
            isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <MessageSquare className="w-4 h-4 text-indigo-400" />
              <span className="text-sm font-bold">
                1. LinkedIn Connection Note (Strict &lt;300-Char Free Tier Limit)
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-mono font-bold border ${
                  noteLen <= 300
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                }`}
              >
                {noteLen} / 300 chars {noteLen <= 300 ? '✓ Valid' : '⚠️ Over Limit'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => handleCopy('conn', templates.connectionNote)}
              className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {copiedKey === 'conn' ? (
                <>
                  <Check className="w-3.5 h-3.5" /> Copied Note!
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> Copy Connection Note
                </>
              )}
            </button>
          </div>

          <textarea
            rows={2}
            value={templates.connectionNote}
            onChange={(e) =>
              setTemplates({ ...templates, connectionNote: e.target.value })
            }
            className={`w-full p-3.5 rounded-xl border text-xs font-mono ${
              isDark
                ? 'bg-slate-950 border-slate-800 text-slate-200'
                : 'bg-slate-50 border-slate-200 text-slate-800'
            }`}
          />
        </div>

        {/* Grid of Templates 2, 3, 4, 5 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Template 2: Alumni Referral Request */}
          <div
            className={`p-5 rounded-xl border space-y-3 ${
              isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-purple-400 flex items-center gap-2">
                <UserCheck className="w-4 h-4" />
                2. Alumni Referral Request (+ 3rd-Person Blurb)
              </span>
              <button
                type="button"
                onClick={() => handleCopy('ref', templates.alumniReferral)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {copiedKey === 'ref' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Copy Template
                  </>
                )}
              </button>
            </div>
            <textarea
              rows={9}
              value={templates.alumniReferral}
              onChange={(e) =>
                setTemplates({ ...templates, alumniReferral: e.target.value })
              }
              className={`w-full p-3.5 rounded-xl border text-xs font-mono ${
                isDark
                  ? 'bg-slate-950 border-slate-800 text-slate-300'
                  : 'bg-slate-50 border-slate-200 text-slate-800'
              }`}
            />
          </div>

          {/* Template 3: Hiring Manager Cold Email */}
          <div
            className={`p-5 rounded-xl border space-y-3 ${
              isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-amber-400 flex items-center gap-2">
                <Mail className="w-4 h-4" />
                3. Hiring Manager Cold Email
              </span>
              <button
                type="button"
                onClick={() => handleCopy('hm', templates.hmColdEmail)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {copiedKey === 'hm' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Copy Email
                  </>
                )}
              </button>
            </div>
            <textarea
              rows={9}
              value={templates.hmColdEmail}
              onChange={(e) =>
                setTemplates({ ...templates, hmColdEmail: e.target.value })
              }
              className={`w-full p-3.5 rounded-xl border text-xs font-mono ${
                isDark
                  ? 'bg-slate-950 border-slate-800 text-slate-300'
                  : 'bg-slate-50 border-slate-200 text-slate-800'
              }`}
            />
          </div>

          {/* Template 4: Recruiter Post-Apply Ping */}
          <div
            className={`p-5 rounded-xl border space-y-3 ${
              isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-emerald-400 flex items-center gap-2">
                <Send className="w-4 h-4" />
                4. Recruiter Post-Apply OA Ping
              </span>
              <button
                type="button"
                onClick={() => handleCopy('rec', templates.recruiterPing)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {copiedKey === 'rec' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Copy Ping
                  </>
                )}
              </button>
            </div>
            <textarea
              rows={8}
              value={templates.recruiterPing}
              onChange={(e) =>
                setTemplates({ ...templates, recruiterPing: e.target.value })
              }
              className={`w-full p-3.5 rounded-xl border text-xs font-mono ${
                isDark
                  ? 'bg-slate-950 border-slate-800 text-slate-300'
                  : 'bg-slate-50 border-slate-200 text-slate-800'
              }`}
            />
          </div>

          {/* Template 5: 7-Day Follow-Up */}
          <div
            className={`p-5 rounded-xl border space-y-3 ${
              isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-sky-400 flex items-center gap-2">
                <Clock className="w-4 h-4" />
                5. 7-Day Post-Application / Referral Follow-Up
              </span>
              <button
                type="button"
                onClick={() => handleCopy('fup', templates.sevenDayFollowUp)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {copiedKey === 'fup' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Copy Follow-Up
                  </>
                )}
              </button>
            </div>
            <textarea
              rows={8}
              value={templates.sevenDayFollowUp}
              onChange={(e) =>
                setTemplates({ ...templates, sevenDayFollowUp: e.target.value })
              }
              className={`w-full p-3.5 rounded-xl border text-xs font-mono ${
                isDark
                  ? 'bg-slate-950 border-slate-800 text-slate-300'
                  : 'bg-slate-50 border-slate-200 text-slate-800'
              }`}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
