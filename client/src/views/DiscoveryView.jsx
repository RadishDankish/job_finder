import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  Sparkles,
  ExternalLink,
  Plus,
  Check,
  Users,
  Radio,
  Globe,
  RefreshCw,
  Copy,
  CheckCircle2,
  XCircle,
  MapPin,
  Calendar,
  Building2,
  Loader2,
  Zap,
  Compass,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Briefcase,
} from 'lucide-react';
import api from '../api';
import {
  CTC_BANDS,
  normalizeJob,
  getRoleTypeStyles,
  getCtcBandStyles,
  getMatchBadgeStyles,
} from '../utils/formatters';

const FALLBACK_JOBS = [];

function buildDorkCategories({ roleType, recency, skills, location }) {
  const isIntern = roleType === 'Internship';
  const roleClause = isIntern
    ? '("Software Engineer Intern" OR "SDE Intern" OR "SWE Intern" OR "Summer 2027 Intern" OR "Winter Intern" OR "Backend Intern")'
    : '("Software Engineer" OR "SDE-1" OR "SDE I" OR "New Grad" OR "Full Stack Engineer" OR "Backend Engineer" OR "Member of Technical Staff")';

  const skillList = String(skills || 'React, Node.js, Python')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const skillClause =
    skillList.length > 0
      ? `(${skillList.map((s) => `"${s}"`).join(' OR ')})`
      : '("React" OR "Node.js" OR "Python")';

  const locClause = location ? `"${location}"` : '("India" OR "Bengaluru" OR "Bangalore" OR "Remote" OR "Hyderabad")';

  const tbsMap = {
    hour: 'qdr:h',
    day: 'qdr:d',
    week: 'qdr:w',
  };
  const tbs = tbsMap[recency] || 'qdr:d';
  const ddgDf = recency === 'hour' ? 'd' : recency === 'week' ? 'w' : 'd';

  const categories = [
    {
      id: 'ats-direct',
      category: 'Greenhouse / Lever / Ashby Direct',
      badge: 'Tier-1 Product ATS',
      description: 'Direct ATS job boards before aggregators index them',
      query: `(site:boards.greenhouse.io OR site:jobs.lever.co OR site:jobs.ashbyhq.com) ${roleClause} ${skillClause} ${locClause}`,
    },
    {
      id: 'enterprise-ats',
      category: 'Workday / SmartRecruiters / Workable',
      badge: 'Enterprise & Unicorns',
      description: 'MNC & high-CTC enterprise career portals',
      query: `(site:myworkdayjobs.com OR site:jobs.smartrecruiters.com OR site:apply.workable.com) ${roleClause} ${skillClause} ${locClause}`,
    },
    {
      id: 'linkedin-hiring',
      category: 'LinkedIn Hiring Manager Posts (#hiring)',
      badge: 'Direct DM / Fast-Track',
      description: 'Engineering Managers & founders posting direct email/DM hiring calls',
      query: `site:linkedin.com/posts ("hiring" OR "looking for" OR "send your resume" OR "DM me") ${roleClause} ${skillClause} ${locClause}`,
    },
    {
      id: 'yc-wellfound',
      category: 'YC & Wellfound Startups',
      badge: 'High Equity & Stipend',
      description: 'Y Combinator Work at a Startup & Wellfound high-growth engineering roles',
      query: `(site:workatastartup.com OR site:wellfound.com/jobs OR site:ycombinator.com/companies) ${roleClause} ${skillClause} ${locClause}`,
    },
    {
      id: 'india-product-boards',
      category: 'India Product & Internship Boards',
      badge: isIntern ? 'PPO & Stipend Drops' : 'India Tier-1 Product',
      description: 'Instahyre, Rippling, Dover & Pinpoint product engineering boards',
      query: `(site:instahyre.com OR site:ats.rippling.com OR site:app.dover.com) ${roleClause} ${skillClause} ${locClause}`,
    },
  ];

  return categories.map((cat) => {
    const enc = encodeURIComponent(cat.query);
    return {
      ...cat,
      googleUrl: `https://www.google.com/search?q=${enc}&tbs=${tbs}`,
      duckDuckGoUrl: `https://duckduckgo.com/?q=${enc}&df=${ddgDf}`,
      braveUrl: `https://search.brave.com/search?q=${enc}&tf=${recency === 'week' ? 'pw' : 'pd'}`,
      linkedinUrl: `https://www.linkedin.com/search/results/content/?keywords=${encodeURIComponent(
        `${isIntern ? 'SDE Intern hiring' : 'SDE hiring'} ${skillList.slice(0, 2).join(' ')} ${location || 'India'}`
      )}&sortBy=%22date_posted%22`,
    };
  });
}

export default function DiscoveryView({
  roleMode = 'ALL',
  isDark = true,
  initialFilters = {},
  onJobTracked,
  onOpenOutreachForJob,
}) {
  const [subTab, setSubTab] = useState('feed'); // 'feed' | 'poller' | 'dorks'

  // Sub-Tab 1: Matched Jobs Feed state
  const [jobs, setJobs] = useState([]);
  const [totalJobs, setTotalJobs] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [trackedIds, setTrackedIds] = useState({});

  const [roleFilter, setRoleFilter] = useState('All');
  const [matchLevel, setMatchLevel] = useState('ALL');
  const [ctcBand, setCtcBand] = useState(initialFilters?.ctcBand || 'All');
  const [workMode, setWorkMode] = useState('All');
  const [platform, setPlatform] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Sub-Tab 2: Live Poller state
  const [pollingAts, setPollingAts] = useState(false);
  const [atsResult, setAtsResult] = useState(null);
  const [selectedAtsPlatforms, setSelectedAtsPlatforms] = useState([
    'greenhouse',
    'lever',
    'ashby',
    'smartrecruiters',
  ]);
  const [pollingExternal, setPollingExternal] = useState(false);
  const [externalResult, setExternalResult] = useState(null);

  // Sub-Tab 3: Fresh Drops Dork Radar state
  const [dorkRoleType, setDorkRoleType] = useState('Internship');
  const [dorkRecency, setDorkRecency] = useState('day'); // 'hour' | 'day' | 'week'
  const [dorkSkills, setDorkSkills] = useState('React, Node.js, Python, C++');
  const [dorkLocation, setDorkLocation] = useState('Bengaluru');
  const [dorkCards, setDorkCards] = useState([]);
  const [copiedDorkId, setCopiedDorkId] = useState(null);

  // Sync role filter with global roleMode pill
  useEffect(() => {
    if (roleMode === 'INTERNSHIP') {
      setRoleFilter('Internship');
      setDorkRoleType('Internship');
    } else if (roleMode === 'FULL_TIME') {
      setRoleFilter('Full-Time');
      setDorkRoleType('Full-Time');
    } else {
      setRoleFilter('All');
    }
  }, [roleMode]);

  useEffect(() => {
    if (initialFilters?.ctcBand) {
      setCtcBand(initialFilters.ctcBand);
    }
  }, [initialFilters]);

  const fetchJobs = useCallback(async () => {
    setLoadingJobs(true);
    try {
      const params = {
        page,
        limit: 24,
      };
      if (roleFilter !== 'All') params.roleType = roleFilter;
      if (matchLevel !== 'ALL') params.matchLevel = matchLevel;
      if (ctcBand !== 'All') params.ctcBand = ctcBand;
      if (workMode !== 'All') params.workMode = workMode;
      if (platform !== 'All') params.platform = platform.toLowerCase();
      if (searchQuery.trim()) params.search = searchQuery.trim();

      const res = await api.getJobs(params);
      if (Array.isArray(res.jobs) && res.jobs.length > 0) {
        setJobs(res.jobs);
        setTotalJobs(res.total || res.jobs.length);
        setTotalPages(res.pages || Math.ceil((res.total || res.jobs.length) / 24) || 1);
      } else {
        // Filter fallback jobs locally
        const local = FALLBACK_JOBS.map(normalizeJob).filter((j) => {
          if (roleFilter !== 'All' && j.roleType !== roleFilter) return false;
          if (matchLevel !== 'ALL' && j.matchLevel !== matchLevel) return false;
          if (ctcBand !== 'All' && j.ctcBand !== ctcBand) return false;
          if (workMode !== 'All' && j.workMode.toLowerCase() !== workMode.toLowerCase())
            return false;
          if (
            platform !== 'All' &&
            !String(j.platform).toLowerCase().includes(platform.toLowerCase())
          )
            return false;
          if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase();
            if (
              !`${j.title} ${j.company} ${(j.matchedSkills || []).join(' ')}`
                .toLowerCase()
                .includes(q)
            )
              return false;
          }
          return true;
        });
        setJobs(local);
        setTotalJobs(local.length);
        setTotalPages(1);
      }
    } catch {
      setJobs(FALLBACK_JOBS.map(normalizeJob));
      setTotalJobs(FALLBACK_JOBS.length);
      setTotalPages(1);
    } finally {
      setLoadingJobs(false);
    }
  }, [page, roleFilter, matchLevel, ctcBand, workMode, platform, searchQuery]);

  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  // Build Dorks whenever controls change
  useEffect(() => {
    const localCards = buildDorkCategories({
      roleType: dorkRoleType,
      recency: dorkRecency,
      skills: dorkSkills,
      location: dorkLocation,
    });
    setDorkCards(localCards);

    api
      .getDiscoveryDorks({
        roleType: dorkRoleType,
        recency: dorkRecency,
        skills: dorkSkills,
        location: dorkLocation,
      })
      .then((res) => {
        if (Array.isArray(res) && res.length > 0) {
          // Merge or enrich with local search URLs if server returns raw dorks
          setDorkCards(
            res.map((d, i) => ({
              ...localCards[i % localCards.length],
              ...d,
              googleUrl: d.googleUrl || d.google || localCards[i % localCards.length].googleUrl,
              duckDuckGoUrl:
                d.duckDuckGoUrl || d.ddg || localCards[i % localCards.length].duckDuckGoUrl,
              braveUrl: d.braveUrl || d.brave || localCards[i % localCards.length].braveUrl,
              linkedinUrl:
                d.linkedinUrl || d.linkedin || localCards[i % localCards.length].linkedinUrl,
            }))
          );
        }
      })
      .catch(() => {});
  }, [dorkRoleType, dorkRecency, dorkSkills, dorkLocation]);

  const handleTrackJob = async (job) => {
    setTrackedIds((prev) => ({ ...prev, [job._id]: 'loading' }));
    try {
      let app = null;
      try {
        app = await api.trackJobInPipeline(job._id, { stage: 'Wishlist' });
      } catch {
        app = await api
          .createApplication({
            company: job.company,
            title: job.title,
            roleType: job.roleType,
            ctcBand: job.ctcBand,
            stage: 'Wishlist',
            priority: job.matchScore >= 85 ? 'Dream' : 'High',
            location: job.location,
            workMode: job.workMode,
            jobUrl: job.url,
            matchScore: job.matchScore,
            matchedSkills: job.matchedSkills,
            missingSkills: job.missingSkills,
          })
          .catch(() => ({
            ...job,
            _id: `tracked-${job._id}`,
            stage: 'Wishlist',
          }));
      }
      setTrackedIds((prev) => ({ ...prev, [job._id]: 'tracked' }));
      if (onJobTracked && app) onJobTracked(app);
    } catch {
      setTrackedIds((prev) => ({ ...prev, [job._id]: 'tracked' }));
    }
  };

  const handlePollAts = async () => {
    setPollingAts(true);
    setAtsResult(null);
    try {
      const res = await api.pollAtsFeeds({
        platforms: selectedAtsPlatforms,
        limit: 25,
      });
      const polled = res.polledCompanies || [];
      setAtsResult({
        companiesPolled: polled.length,
        companiesFailed: polled.filter((x) => x.status === 'error').length,
        jobsFetched: polled.reduce((n, x) => n + (x.jobsFetched || 0), 0),
        newJobsInserted: res.newJobsFound || 0,
        highMatchesFound: (res.jobs || []).filter((j) => j.matchLevel === 'HIGH').length,
      });
      fetchJobs();
    } catch (err) {
      setAtsResult({ error: err.response?.data?.error || err.message });
    } finally {
      setPollingAts(false);
    }
  };

  const handlePollExternal = async () => {
    setPollingExternal(true);
    setExternalResult(null);
    try {
      const res = await api.pollExternalFeeds({
        sources: ['simplify-internships', 'simplify-newgrad', 'remotive', 'themuse', 'arbeitnow'],
      });
      setExternalResult({
        totalFetched: res.totalFetched || 0,
        filteredOut: res.filteredOut || 0,
        savedCount: res.savedCount || 0,
        sources: res.sourcesPolled || [],
      });
      fetchJobs();
    } catch (err) {
      setExternalResult({ error: err.response?.data?.error || err.message });
    } finally {
      setPollingExternal(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Sub-Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            Live sources
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">Poll company job boards and external feeds for fresh postings</p>
        </div>

        {/* 3 Sub-Tabs */}
        <div
          className={`inline-flex p-1 rounded-xl border ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-100 border-slate-200'
          }`}
        >
          <button
            type="button"
            onClick={() => setSubTab('feed')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              subTab === 'feed'
                ? 'bg-indigo-600 text-white shadow'
                : isDark
                ? 'text-slate-400 hover:text-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            1. Matched Jobs Feed ({totalJobs.toLocaleString()})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('poller')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              subTab === 'poller'
                ? 'bg-indigo-600 text-white shadow'
                : isDark
                ? 'text-slate-400 hover:text-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            2. Live ATS & Internship Feed Poller
          </button>
          <button
            type="button"
            onClick={() => setSubTab('dorks')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              subTab === 'dorks'
                ? 'bg-indigo-600 text-white shadow'
                : isDark
                ? 'text-slate-400 hover:text-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            3. Fresh Drops (&lt;24h) Dork Radar
          </button>
        </div>
      </div>

      {/* SUB-TAB 1: MATCHED JOBS FEED */}
      {subTab === 'feed' && (
        <div className="space-y-4">
          {/* Multi-Dimensional Filter Bar */}
          <div
            className={`p-4 rounded-xl border space-y-3 ${
              isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            <div className="flex flex-wrap items-center gap-3">
              {/* Keyword search */}
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search jobs by title, company, skill (e.g. React, Intern, Rubrik, Backend)..."
                  className={`w-full pl-9 pr-4 py-2 rounded-xl border text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                    isDark
                      ? 'bg-slate-950 border-slate-800 text-slate-100 placeholder-slate-500'
                      : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              {/* Role Type */}
              <select
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value);
                  setPage(1);
                }}
                className={`px-3 py-2 rounded-xl border text-xs font-bold ${
                  isDark
                    ? 'bg-slate-950 border-slate-800 text-slate-200'
                    : 'bg-slate-50 border-slate-300 text-slate-800'
                }`}
              >
                <option value="All">Role Type: All Roles</option>
                <option value="Internship">Internships (Stipend / PPO)</option>
                <option value="Full-Time">Full-Time (CTC / LPA)</option>
              </select>

              {/* Match Level */}
              <select
                value={matchLevel}
                onChange={(e) => {
                  setMatchLevel(e.target.value);
                  setPage(1);
                }}
                className={`px-3 py-2 rounded-xl border text-xs font-bold ${
                  isDark
                    ? 'bg-slate-950 border-slate-800 text-emerald-300'
                    : 'bg-slate-50 border-slate-300 text-emerald-700'
                }`}
              >
                <option value="ALL">Match Level: All</option>
                <option value="HIGH">★ HIGH Match (70%+)</option>
                <option value="MEDIUM">MEDIUM Match (40-69%)</option>
                <option value="LOW">LOW Match (&lt;40%)</option>
              </select>

              {/* CTC Band */}
              <select
                value={ctcBand}
                onChange={(e) => {
                  setCtcBand(e.target.value);
                  setPage(1);
                }}
                className={`px-3 py-2 rounded-xl border text-xs font-mono font-bold ${
                  isDark
                    ? 'bg-slate-950 border-slate-800 text-indigo-300'
                    : 'bg-slate-50 border-slate-300 text-indigo-700'
                }`}
              >
                <option value="All">CTC Band: All Tiers</option>
                {CTC_BANDS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>

              {/* Work Mode */}
              <select
                value={workMode}
                onChange={(e) => {
                  setWorkMode(e.target.value);
                  setPage(1);
                }}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold ${
                  isDark
                    ? 'bg-slate-950 border-slate-800 text-slate-200'
                    : 'bg-slate-50 border-slate-300 text-slate-800'
                }`}
              >
                <option value="All">Work Mode: All</option>
                <option value="Remote">Remote</option>
                <option value="Hybrid">Hybrid</option>
                <option value="Onsite">Onsite</option>
              </select>

              {/* ATS Platform */}
              <select
                value={platform}
                onChange={(e) => {
                  setPlatform(e.target.value);
                  setPage(1);
                }}
                className={`px-3 py-2 rounded-xl border text-xs font-mono ${
                  isDark
                    ? 'bg-slate-950 border-slate-800 text-slate-200'
                    : 'bg-slate-50 border-slate-300 text-slate-800'
                }`}
              >
                <option value="All">Platform: All ATS</option>
                <option value="Greenhouse">Greenhouse</option>
                <option value="Lever">Lever</option>
                <option value="Ashby">Ashby</option>
                <option value="Workday">Workday</option>
                <option value="SmartRecruiters">SmartRecruiters</option>
              </select>
            </div>
          </div>

          {/* Jobs Cards Grid */}
          {loadingJobs ? (
            <div className="p-12 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
              Loading matched jobs feed...
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {jobs.map((job) => {
                const isTracked =
                  job.isTracked ||
                  trackedIds[job._id] === 'tracked';
                const isTracking = trackedIds[job._id] === 'loading';

                return (
                  <div
                    key={job._id}
                    className={`p-5 rounded-xl border flex flex-col justify-between gap-4 transition-all  ${
                      isDark
                        ? 'bg-slate-900/90 border-slate-800 hover:border-indigo-500/40'
                        : 'bg-white border-slate-200 shadow-sm hover:border-indigo-300'
                    }`}
                  >
                    <div className="space-y-3">
                      {/* Badges Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${getRoleTypeStyles(
                              job.roleType,
                              isDark
                            )}`}
                          >
                            {job.roleType}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-md text-[11px] font-mono font-bold border ${getCtcBandStyles(
                              job.ctcBand,
                              isDark
                            )}`}
                          >
                            {job.stipendOrCtc || job.ctcBand}
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono uppercase bg-slate-800 text-slate-300">
                            {job.platform}
                          </span>
                        </div>

                        <span
                          className={`px-2.5 py-0.5 rounded-md text-xs font-mono font-semibold border ${getMatchBadgeStyles(
                            job.matchScore,
                            isDark
                          )}`}
                        >
                          {job.matchScore}% Match
                        </span>
                      </div>

                      {/* Title & Company */}
                      <div>
                        <div className="text-xs font-semibold text-indigo-400 flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5" />
                          {job.company}
                        </div>
                        <h3 className="text-base font-bold leading-snug mt-0.5">
                          {job.title}
                        </h3>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 mt-1.5">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-slate-500" />
                            {job.location}
                          </span>
                          {job.postedAt && (
                            <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                              <Calendar className="w-3 h-3 text-slate-500" />
                              {new Date(job.postedAt).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Matched Skills (Green Pills) & Missing Skills (Red Pills) */}
                      <div className="space-y-1.5">
                        {job.matchedSkills?.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {job.matchedSkills.slice(0, 6).map((sk) => (
                              <span
                                key={sk}
                                className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                              >
                                ✓ {sk}
                              </span>
                            ))}
                          </div>
                        )}
                        {job.missingSkills?.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {job.missingSkills.slice(0, 4).map((sk) => (
                              <span
                                key={sk}
                                className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-rose-500/15 text-rose-300 border border-rose-500/30"
                              >
                                ✗ {sk}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Card Footer Actions */}
                    <div className="pt-3 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleTrackJob(job)}
                          disabled={isTracked || isTracking}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                            isTracked
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm'
                          }`}
                        >
                          {isTracked ? (
                            <>
                              <Check className="w-3.5 h-3.5" /> Tracked
                            </>
                          ) : isTracking ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving...
                            </>
                          ) : (
                            <>
                              <Plus className="w-3.5 h-3.5" /> + Track in Pipeline
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onOpenOutreachForJob &&
                            onOpenOutreachForJob({
                              company: job.company,
                              roleTitle: job.title,
                              roleType: job.roleType,
                              jobUrl: job.url,
                              matchedSkills: job.matchedSkills,
                            })
                          }
                          className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                            isDark
                              ? 'border-slate-700 hover:bg-slate-800 text-purple-300'
                              : 'border-slate-300 hover:bg-slate-100 text-purple-700'
                          }`}
                        >
                          <Users className="w-3.5 h-3.5" />
                          Find Referral
                        </button>
                      </div>

                      {job.url && job.url !== '#' && (
                        <a
                          href={job.url}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-400"
                          title="Direct Apply Link"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-4">
              <div className="text-xs font-mono text-slate-400">
                Page {page} of {totalPages} ({totalJobs.toLocaleString()} total matches)
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-xl border border-slate-800 text-xs font-bold disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" /> Prev
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-xl border border-slate-800 text-xs font-bold disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                >
                  Next <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: LIVE ATS & INTERNSHIP FEED POLLER */}
      {subTab === 'poller' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Card 1: Live Node.js ATS Polling */}
          <div
            className={`p-6 rounded-xl border space-y-5 ${
              isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400">
                  <Radio className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold">
                    Live Node.js Direct ATS Poller
                  </h2>
                  <p className="text-xs text-slate-400">
                    Polls public JSON endpoints for Greenhouse, Lever, Ashby & SmartRecruiters companies
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                ZERO-AUTH JSON APIs
              </span>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-400">
                Target ATS Connectors Enabled:
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { id: 'greenhouse', label: 'Greenhouse Boards API', desc: 'boards-api.greenhouse.io' },
                  { id: 'lever', label: 'Lever Postings API', desc: 'api.lever.co/v0/postings' },
                  { id: 'ashby', label: 'AshbyHQ Job Board API', desc: 'api.ashbyhq.com/posting-api' },
                  { id: 'smartrecruiters', label: 'SmartRecruiters API', desc: 'api.smartrecruiters.com' },
                ].map((p) => {
                  const checked = selectedAtsPlatforms.includes(p.id);
                  return (
                    <div
                      key={p.id}
                      onClick={() =>
                        setSelectedAtsPlatforms((prev) =>
                          checked ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                        )
                      }
                      className={`p-3 rounded-xl border cursor-pointer transition-all ${
                        checked
                          ? isDark
                            ? 'bg-indigo-950/30 border-indigo-500/50 text-indigo-200'
                            : 'bg-indigo-50 border-indigo-300 text-indigo-900'
                          : isDark
                          ? 'bg-slate-950 border-slate-800 text-slate-400'
                          : 'bg-slate-50 border-slate-200 text-slate-500'
                      }`}
                    >
                      <div className="text-xs font-bold flex items-center justify-between">
                        {p.label}
                        {checked && <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400" />}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                        {p.desc}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={handlePollAts}
              disabled={pollingAts}
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm shadow-indigo-600/20 disabled:opacity-50 cursor-pointer"
            >
              {pollingAts ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Polling Greenhouse, Lever, Ashby & SmartRecruiters...
                </>
              ) : (
                <>
                  <Zap className="w-4 h-4" />
                  Trigger Live Node.js ATS Poll Now
                </>
              )}
            </button>

            {atsResult?.error && (
              <p role="alert" className="text-xs font-semibold text-rose-500">
                Polling failed: {atsResult.error}
              </p>
            )}
            {atsResult && !atsResult.error && (
              <div
                className={`p-4 rounded-xl border space-y-3 ${
                  isDark
                    ? 'bg-slate-950/90 border-emerald-500/30'
                    : 'bg-emerald-50/60 border-emerald-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    Boards polled{atsResult.companiesFailed ? ` (${atsResult.companiesFailed} failed)` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSubTab('feed')}
                    className="text-xs font-bold text-indigo-400 hover:text-indigo-300 cursor-pointer"
                  >
                    View in Feed →
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                    <div className="text-base font-mono font-bold text-white">
                      {atsResult.companiesPolled}
                    </div>
                    <div className="text-[10px] text-slate-400">Companies</div>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                    <div className="text-base font-mono font-bold text-indigo-400">
                      {atsResult.jobsFetched}
                    </div>
                    <div className="text-[10px] text-slate-400">Fetched</div>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                    <div className="text-base font-mono font-bold text-emerald-400">
                      +{atsResult.newJobsInserted}
                    </div>
                    <div className="text-[10px] text-slate-400">New Roles</div>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                    <div className="text-base font-mono font-bold text-amber-400">
                      ★ {atsResult.highMatchesFound}
                    </div>
                    <div className="text-[10px] text-slate-400">HIGH Match</div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Card 2: Live External Internship & New-Grad Feeds */}
          <div
            className={`p-6 rounded-xl border space-y-5 ${
              isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-purple-500/20 border border-purple-500/40 flex items-center justify-center text-purple-400">
                  <Globe className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold">
                    Live External Internship & New-Grad Feeds
                  </h2>
                  <p className="text-xs text-slate-400">
                    Syncs SimplifyJobs Internships, Simplify New-Grad, Remotive, The Muse & Arbeitnow
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-purple-500/15 text-purple-300 border border-purple-500/30">
                INTERN + NEW GRAD
              </span>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-400">
                Configured External Discovery Feeds:
              </div>
              <div className="space-y-2">
                {[
                  {
                    name: 'SimplifyJobs Internships (GitHub JSON)',
                    badge: 'Internships',
                  },
                  {
                    name: 'SimplifyJobs New-Grad Positions (GitHub JSON)',
                    badge: 'New Grad FTE',
                  },
                  {
                    name: 'Remotive Remote Software Engineering Feed',
                    badge: 'Remote Global',
                  },
                  {
                    name: 'The Muse & Arbeitnow Engineering Feeds',
                    badge: 'Intern + Entry',
                  },
                ].map((feed) => (
                  <div
                    key={feed.name}
                    className={`px-3.5 py-2.5 rounded-xl border flex items-center justify-between text-xs ${
                      isDark
                        ? 'bg-slate-950 border-slate-800 text-slate-200'
                        : 'bg-slate-50 border-slate-200 text-slate-800'
                    }`}
                  >
                    <span className="font-medium">{feed.name}</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-purple-500/15 text-purple-300">
                      {feed.badge}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handlePollExternal}
              disabled={pollingExternal}
              className="w-full py-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm shadow-purple-600/20 disabled:opacity-50 cursor-pointer"
            >
              {pollingExternal ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Syncing SimplifyJobs, Remotive & The Muse...
                </>
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" />
                  Poll External Internship & New-Grad Feeds
                </>
              )}
            </button>

            {externalResult?.error && (
              <p role="alert" className="text-xs font-semibold text-rose-500">
                Sync failed: {externalResult.error}
              </p>
            )}
            {externalResult && !externalResult.error && (
              <div
                className={`p-4 rounded-xl border space-y-3 ${
                  isDark
                    ? 'bg-slate-950/90 border-purple-500/30'
                    : 'bg-purple-50/60 border-purple-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-purple-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    {externalResult.savedCount} saved of {externalResult.totalFetched} fetched (
                    {externalResult.filteredOut} did not fit your preferences)
                  </span>
                  <button
                    type="button"
                    onClick={() => setSubTab('feed')}
                    className="text-xs font-bold text-indigo-400 hover:text-indigo-300 cursor-pointer"
                  >
                    Browse Roles →
                  </button>
                </div>
                <div className="space-y-1.5">
                  {(externalResult.sources || []).map((src) => (
                    <div
                      key={src.source}
                      className="flex items-center justify-between text-xs font-mono text-slate-300"
                    >
                      <span>{src.source}</span>
                      <span className="text-emerald-400">
                        {src.status === 'error' ? `failed: ${src.error}` : `${src.count} roles`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: FRESH DROPS (<24H) DORK & SEARCH RADAR */}
      {subTab === 'dorks' && (
        <div className="space-y-5">
          {/* Interactive Controls Bar */}
          <div
            className={`p-5 rounded-xl border space-y-4 ${
              isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Control 1: Role Mode */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  1. Target Role Mode
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {['Internship', 'Full-Time'].map((rt) => (
                    <button
                      key={rt}
                      type="button"
                      onClick={() => setDorkRoleType(rt)}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer ${
                        dorkRoleType === rt
                          ? rt === 'Internship'
                            ? 'bg-purple-600 text-white border-purple-500'
                            : 'bg-sky-600 text-white border-sky-500'
                          : isDark
                          ? 'bg-slate-950 border-slate-800 text-slate-400'
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      {rt === 'Internship' ? (
                        <GraduationCap className="w-3.5 h-3.5" />
                      ) : (
                        <Briefcase className="w-3.5 h-3.5" />
                      )}
                      {rt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Control 2: Recency */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  2. Drop Recency Window
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'hour', label: 'Past Hour' },
                    { id: 'day', label: 'Past 24h' },
                    { id: 'week', label: 'Past 7d' },
                  ].map((rec) => (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => setDorkRecency(rec.id)}
                      className={`py-2 px-2 rounded-xl text-xs font-mono font-bold border cursor-pointer ${
                        dorkRecency === rec.id
                          ? 'bg-emerald-600 text-white border-emerald-500'
                          : isDark
                          ? 'bg-slate-950 border-slate-800 text-slate-400'
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      {rec.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Control 3: Custom Skills */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  3. Custom Tech Skills
                </label>
                <input
                  type="text"
                  value={dorkSkills}
                  onChange={(e) => setDorkSkills(e.target.value)}
                  placeholder="React, Node.js, Python, Go..."
                  className={`w-full px-3.5 py-2 rounded-xl border text-xs font-mono ${
                    isDark
                      ? 'bg-slate-950 border-slate-800 text-slate-100'
                      : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              {/* Control 4: Location */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  4. Target Location
                </label>
                <input
                  type="text"
                  value={dorkLocation}
                  onChange={(e) => setDorkLocation(e.target.value)}
                  placeholder="Bengaluru, Remote, India..."
                  className={`w-full px-3.5 py-2 rounded-xl border text-xs ${
                    isDark
                      ? 'bg-slate-950 border-slate-800 text-slate-100'
                      : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* Categorized Boolean Search Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {dorkCards.map((card, idx) => {
              const cid = card.id || card.category || idx;
              return (
                <div
                  key={cid}
                  className={`p-5 rounded-xl border flex flex-col justify-between gap-4 ${
                    isDark
                      ? 'bg-slate-900/90 border-slate-800'
                      : 'bg-white border-slate-200 shadow-sm'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-indigo-400">
                        {card.category || card.title}
                      </h3>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                        {card.badge || dorkRoleType}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">{card.description}</p>

                    {/* Copyable Boolean Query Box */}
                    <div
                      className={`p-3 rounded-xl border font-mono text-[11px] break-words relative ${
                        isDark
                          ? 'bg-slate-950 border-slate-800 text-emerald-300'
                          : 'bg-slate-50 border-slate-200 text-slate-800'
                      }`}
                    >
                      {card.query}
                    </div>
                  </div>

                  {/* 1-Click Search Engine Launchers */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/60">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <a
                        href={card.googleUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center gap-1"
                      >
                        Google <ExternalLink className="w-3 h-3" />
                      </a>
                      <a
                        href={card.duckDuckGoUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 border border-amber-500/30 text-xs font-bold inline-flex items-center gap-1"
                      >
                        DuckDuckGo <ExternalLink className="w-3 h-3" />
                      </a>
                      <a
                        href={card.braveUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-orange-600/20 hover:bg-orange-600/30 text-orange-300 border border-orange-500/30 text-xs font-bold inline-flex items-center gap-1"
                      >
                        Brave <ExternalLink className="w-3 h-3" />
                      </a>
                      <a
                        href={card.linkedinUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 text-sky-300 border border-sky-500/30 text-xs font-bold inline-flex items-center gap-1"
                      >
                        LinkedIn <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(card.query);
                        setCopiedDorkId(cid);
                        setTimeout(() => setCopiedDorkId(null), 1800);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                        isDark
                          ? 'border-slate-700 hover:bg-slate-800 text-slate-300'
                          : 'border-slate-300 hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      {copiedDorkId === cid ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" /> Copy Dork
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
