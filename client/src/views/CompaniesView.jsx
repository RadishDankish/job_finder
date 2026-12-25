import React, { useState, useEffect, useCallback } from 'react';
import {
  AlertCircle,
  Building2,
  Search,
  Database,
  RefreshCw,
  Terminal,
  Plus,
  Edit3,
  Check,
  X,
  ExternalLink,
  CheckCircle2,
  Loader2,
  Sparkles,
  Users,
  Briefcase,
} from 'lucide-react';
import api from '../api';
import { CTC_BANDS, getCtcBandStyles } from '../utils/formatters';
import BookmarkletCard from '../components/BookmarkletCard';

const FALLBACK_COMPANIES = [];

const ATS_PLATFORMS = [
  'All',
  'greenhouse',
  'lever',
  'ashby',
  'workday',
  'smartrecruiters',
  'generic',
];

export default function CompaniesView({
  isDark = true,
  initialFilters = {},
  onOpenOutreachForCompany,
  onBrowseCompanyJobs,
}) {
  const [companies, setCompanies] = useState([]);
  const [totalCompanies, setTotalCompanies] = useState(0);
  const [loading, setLoading] = useState(false);

  // Filters
  const [ctcBandFilter, setCtcBandFilter] = useState(initialFilters?.ctcBand || 'All');
  const [platformFilter, setPlatformFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyJobsVisible, setOnlyJobsVisible] = useState(false);

  // Selected companies for Python scraper
  const [selectedNames, setSelectedNames] = useState([]);

  // Add / Edit Company Modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingCompany, setEditingCompany] = useState(null);
  const [companyForm, setCompanyForm] = useState({
    name: '',
    ctcBand: '60+ LPA',
    platform: 'greenhouse',
    careerUrl: '',
    linkedinUrl: '',
  });
  const [savingCompany, setSavingCompany] = useState(false);

  // Python job-agent & SQLite Bridge state
  const [bridgeStatus, setBridgeStatus] = useState({
    sqlitePath: 'job-agent/data/jobs.db',
    excelPath: 'companies.xlsx',
    sqliteCompaniesCount: 0,
    sqliteJobsCount: 0,
    mongoCompaniesCount: 0,
    mongoJobsCount: 0,
    lastSyncAt: new Date().toISOString(),
    pythonAvailable: true,
  });
  const [syncingSqlite, setSyncingSqlite] = useState(false);
  const [runningPython, setRunningPython] = useState(false);
  const [bridgeMessage, setBridgeMessage] = useState(null);

  useEffect(() => {
    if (initialFilters?.ctcBand) {
      setCtcBandFilter(initialFilters.ctcBand);
    }
  }, [initialFilters]);

  const fetchCompanies = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (ctcBandFilter !== 'All') params.ctcBand = ctcBandFilter;
      if (platformFilter !== 'All') params.platform = platformFilter;
      if (searchQuery.trim()) params.search = searchQuery.trim();
      if (onlyJobsVisible) params.hasJobs = true;

      const res = await api.getCompanies(params);
      if (Array.isArray(res.companies) && res.companies.length > 0) {
        const list = onlyJobsVisible
          ? res.companies.filter((c) => (c.jobsVisible || 0) > 0)
          : res.companies;
        setCompanies(list);
        setTotalCompanies(res.total || list.length);
      } else {
        const filtered = FALLBACK_COMPANIES.filter((c) => {
          if (ctcBandFilter !== 'All' && c.ctcBand !== ctcBandFilter) return false;
          if (platformFilter !== 'All' && c.platform !== platformFilter) return false;
          if (onlyJobsVisible && (!c.jobsVisible || c.jobsVisible <= 0)) return false;
          if (searchQuery.trim()) {
            return c.name.toLowerCase().includes(searchQuery.toLowerCase());
          }
          return true;
        });
        setCompanies(filtered);
        setTotalCompanies(filtered.length);
      }
    } catch {
      setCompanies(FALLBACK_COMPANIES);
      setTotalCompanies(0);
    } finally {
      setLoading(false);
    }
  }, [ctcBandFilter, platformFilter, searchQuery, onlyJobsVisible]);

  const fetchBridgeStatus = useCallback(async () => {
    try {
      const res = await api.getBridgeStatus();
      if (res) {
        setBridgeStatus((prev) => ({
          ...prev,
          ...res,
          sqliteCompaniesCount:
            res.sqliteCompaniesCount ?? res.sqliteCompanies ?? prev.sqliteCompaniesCount,
          sqliteJobsCount: res.sqliteJobsCount ?? res.sqliteJobs ?? prev.sqliteJobsCount,
          mongoCompaniesCount:
            res.mongoCompaniesCount ?? res.mongoCompanies ?? prev.mongoCompaniesCount,
          mongoJobsCount: res.mongoJobsCount ?? res.mongoJobs ?? prev.mongoJobsCount,
        }));
      }
    } catch {
      // keep default bridge status
    }
  }, []);

  useEffect(() => {
    fetchCompanies();
    fetchBridgeStatus();
  }, [fetchCompanies, fetchBridgeStatus]);

  const handleSyncSqlite = async () => {
    setSyncingSqlite(true);
    setBridgeMessage(null);
    try {
      const res = await api.syncSqliteBridge();
      setBridgeMessage({
        type: 'success',
        text: `Synced ${res?.companiesSynced ?? 0} companies and ${res?.jobsSynced ?? 0} jobs into the app.`,
      });
      fetchCompanies();
      fetchBridgeStatus();
    } catch (err) {
      setBridgeMessage({ type: 'error', text: `Sync failed: ${err?.response?.data?.error || err.message}` });
    } finally {
      setSyncingSqlite(false);
    }
  };

  const runner = bridgeStatus.runner || {};
  const progress = runner.progress || { done: 0, total: 0 };
  const scraping = Boolean(runner.isRunning) || runningPython;

  // poll while a scrape is running; announce the real outcome when it ends
  useEffect(() => {
    if (!runner.isRunning) return undefined;
    const id = setInterval(fetchBridgeStatus, 3000);
    return () => clearInterval(id);
  }, [runner.isRunning, fetchBridgeStatus]);

  const wasRunning = React.useRef(false);
  useEffect(() => {
    if (wasRunning.current && !runner.isRunning) {
      const ok = runner.lastRunStatus === 'completed';
      setBridgeMessage({
        type: ok ? 'success' : 'error',
        text: ok
          ? `Scrape finished (${progress.done} companies). ${
              runner.lastSyncSummary ? `${runner.lastSyncSummary.jobsSynced} jobs are now in the app.` : ''
            }`
          : 'The scrape failed. See the log below.',
      });
      fetchCompanies();
    }
    wasRunning.current = Boolean(runner.isRunning);
  }, [runner.isRunning]); // eslint-disable-line react-hooks/exhaustive-deps

  const startScrape = async ({ all }) => {
    const count = all ? totalCompanies : selectedNames.length;
    if (all && !window.confirm(`Scrape all ${count} companies? This can take 45-90 minutes. Email stays off.`)) return;
    setRunningPython(true);
    setBridgeMessage(null);
    try {
      const res = await api.runPythonScraper({
        companies: all ? [] : selectedNames,
        ctcBand: all && ctcBandFilter !== 'All' ? ctcBandFilter : undefined,
      });
      if (res?.started === false) {
        setBridgeMessage({ type: 'error', text: res.message || 'Could not start the scraper.' });
      } else {
        setBridgeMessage({ type: 'success', text: `Scrape started for ${all ? 'all' : count} companies.` });
      }
    } catch (err) {
      setBridgeMessage({ type: 'error', text: `Could not start the scraper: ${err?.response?.data?.error || err.message}` });
    } finally {
      setRunningPython(false);
      fetchBridgeStatus();
    }
  };

  const handleOpenEdit = (comp) => {
    setEditingCompany(comp);
    setCompanyForm({
      name: comp.name || '',
      ctcBand: comp.ctcBand || '30-60 LPA',
      platform: comp.platform || 'greenhouse',
      careerUrl: comp.careerUrl || '',
      linkedinUrl: comp.linkedinUrl || '',
    });
    setShowAddModal(true);
  };

  const handleOpenAdd = () => {
    setEditingCompany(null);
    setCompanyForm({
      name: '',
      ctcBand: '60+ LPA',
      platform: 'greenhouse',
      careerUrl: '',
      linkedinUrl: '',
    });
    setShowAddModal(true);
  };

  const handleSaveCompany = async (e) => {
    e.preventDefault();
    if (!companyForm.name.trim()) return;
    setSavingCompany(true);
    try {
      if (editingCompany) {
        try {
          const updated = await api.updateCompany(editingCompany._id, companyForm);
          setCompanies((prev) =>
            prev.map((c) =>
              c._id === editingCompany._id ? { ...c, ...companyForm, ...updated } : c
            )
          );
        } catch {
          setCompanies((prev) =>
            prev.map((c) =>
              c._id === editingCompany._id ? { ...c, ...companyForm } : c
            )
          );
        }
      } else {
        try {
          const created = await api.createCompany(companyForm);
          setCompanies((prev) => [
            {
              _id: created?._id || `comp-${Date.now()}`,
              jobsVisible: 0,
              ...companyForm,
              ...created,
            },
            ...prev,
          ]);
        } catch {
          setCompanies((prev) => [
            {
              _id: `comp-${Date.now()}`,
              jobsVisible: 0,
              ...companyForm,
            },
            ...prev,
          ]);
        }
      }
      setShowAddModal(false);
    } finally {
      setSavingCompany(false);
    }
  };

  const toggleSelectCompany = (name) => {
    setSelectedNames((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Companies</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            {totalCompanies} companies you are watching
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSyncSqlite}
            disabled={syncingSqlite}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800"
            title="Reload scraped jobs and the Excel sheet into the app"
          >
            {syncingSqlite ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Sync data
          </button>
          <button
            type="button"
            onClick={() => startScrape({ all: false })}
            disabled={scraping || selectedNames.length === 0}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800"
            title="Scrape only the companies you ticked"
          >
            <Terminal className="h-3.5 w-3.5" />
            Scrape selected ({selectedNames.length})
          </button>
          <button
            type="button"
            onClick={() => startScrape({ all: true })}
            disabled={scraping}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800"
            title={ctcBandFilter !== 'All' ? `Scrape every company in ${ctcBandFilter}` : 'Scrape every company'}
          >
            {scraping ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            {scraping ? 'Scraping…' : ctcBandFilter !== 'All' ? `Scrape ${ctcBandFilter}` : 'Scrape all'}
          </button>
          <button
            type="button"
            onClick={handleOpenAdd}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" /> Add company
          </button>
        </div>
      </div>

      {bridgeMessage && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
            bridgeMessage.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300'
          }`}
        >
          {bridgeMessage.type === 'error' ? <AlertCircle className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0" />}
          {bridgeMessage.text}
        </div>
      )}

      {(runner.isRunning || runner.externalPid) && (
        <div className="rounded-lg border border-slate-200 bg-white p-3 text-sm dark:border-slate-800 dark:bg-slate-900/40">
          <div className="flex items-center justify-between">
            <span className="font-medium text-slate-800 dark:text-slate-100">
              {runner.externalPid && !runner.isRunning
                ? 'A scrape started outside the website is running'
                : progress.total
                ? `Scraping ${progress.done} of ${progress.total} companies`
                : 'Starting scraper…'}
            </span>
            {progress.total > 0 && (
              <span className="tabular-nums text-slate-500">{Math.round((progress.done / progress.total) * 100)}%</span>
            )}
          </div>
          {progress.total > 0 && (
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
            </div>
          )}
          {(runner.lastRunLogs || []).length > 0 && (
            <details className="mt-2 text-xs text-slate-500">
              <summary className="cursor-pointer">Log</summary>
              <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap">{(runner.lastRunLogs || []).slice(-15).join('\n')}</pre>
            </details>
          )}
        </div>
      )}

      {/* Filters Bar */}
      <div
        className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
          isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
        }`}
      >
        <div className="flex flex-wrap items-center gap-3 flex-1">
          {/* Search */}
          <div className="relative min-w-[220px] flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search companies"
              className={`w-full pl-9 pr-3 py-1.5 rounded-xl border text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                isDark
                  ? 'bg-slate-950 border-slate-800 text-slate-100'
                  : 'bg-slate-50 border-slate-300 text-slate-900'
              }`}
            />
          </div>

          {/* CTC Band Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-400">CTC Tier:</span>
            {['All', ...CTC_BANDS].map((band) => (
              <button
                key={band}
                type="button"
                onClick={() => setCtcBandFilter(band)}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold border transition-all cursor-pointer ${
                  ctcBandFilter === band
                    ? 'bg-indigo-600 text-white border-indigo-500'
                    : isDark
                    ? 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                    : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}
              >
                {band}
              </button>
            ))}
          </div>

          {/* ATS Platform Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-400">ATS:</span>
            <select
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value)}
              className={`px-2.5 py-1 rounded-lg border text-xs font-mono ${
                isDark
                  ? 'bg-slate-950 border-slate-800 text-slate-200'
                  : 'bg-slate-50 border-slate-300 text-slate-800'
              }`}
            >
              {ATS_PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p === 'All' ? 'All Platforms' : p}
                </option>
              ))}
            </select>
          </div>

          {/* Jobs Visible Toggle */}
          <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={onlyJobsVisible}
              onChange={(e) => setOnlyJobsVisible(e.target.checked)}
              className="rounded border-slate-700 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Active Open Jobs Only</span>
          </label>
        </div>

        <div className="text-xs font-mono text-slate-400">
          Showing <span className="font-bold text-indigo-400">{companies.length}</span> companies
        </div>
      </div>

      {/* Companies Table */}
      <div
        className={`rounded-xl border overflow-hidden ${
          isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
        }`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr
                className={`border-b text-[11px] font-mono uppercase text-slate-400 ${
                  isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <th className="py-3.5 px-4 w-10"> Scrape</th>
                <th className="py-3.5 px-4">Company Name</th>
                <th className="py-3.5 px-3">CTC Band</th>
                <th className="py-3.5 px-3">ATS Platform</th>
                <th className="py-3.5 px-3">Jobs Visible</th>
                <th className="py-3.5 px-3">Career & LinkedIn Portals</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Loading curated company watchlist...
                  </td>
                </tr>
              ) : (
                companies.map((comp) => {
                  const isSelected = selectedNames.includes(comp.name);
                  return (
                    <tr
                      key={comp._id || comp.name}
                      className={`transition-colors ${
                        isDark ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectCompany(comp.name)}
                          className="rounded border-slate-700 text-indigo-600"
                        />
                      </td>
                      <td className="py-3 px-4 font-bold text-sm">
                        <div className="flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-indigo-400 shrink-0" />
                          <span>{comp.name}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2.5 py-0.5 rounded-md text-[11px] font-mono font-bold border ${getCtcBandStyles(
                            comp.ctcBand,
                            isDark
                          )}`}
                        >
                          {comp.ctcBand}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span className="px-2.5 py-0.5 rounded-md text-[11px] font-mono uppercase bg-slate-800 text-slate-300">
                          {comp.platform || 'generic'}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono font-bold">
                        <span
                          className={
                            comp.jobsVisible > 0 ? 'text-emerald-400' : 'text-slate-500'
                          }
                        >
                          {comp.jobsVisible || 0} roles
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2">
                          {comp.careerUrl && (
                            <a
                              href={comp.careerUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="px-2 py-1 rounded-lg bg-indigo-500/10 text-indigo-300 hover:bg-indigo-500/20 text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              Careers <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          {comp.linkedinUrl && (
                            <a
                              href={comp.linkedinUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="px-2 py-1 rounded-lg bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              LinkedIn <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenOutreachForCompany &&
                              onOpenOutreachForCompany({ company: comp.name })
                            }
                            className="px-2.5 py-1 rounded-lg bg-purple-500/15 text-purple-300 hover:bg-purple-500/25 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Users className="w-3 h-3" /> X-Ray
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(comp)}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                            title="Edit Company"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* INSTANT CLIPPER BOOKMARKLET */}
      <BookmarkletCard isDark={isDark} />

      {/* Add / Edit Company Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <form
            onSubmit={handleSaveCompany}
            className={`w-full max-w-md rounded-xl border p-6 space-y-4 shadow-sm ${
              isDark
                ? 'bg-slate-900 border-slate-800 text-slate-100'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {editingCompany
                  ? `Edit ${editingCompany.name}`
                  : 'Add Target Company to Watchlist'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Company Name
                </label>
                <input
                  type="text"
                  required
                  value={companyForm.name}
                  onChange={(e) =>
                    setCompanyForm({ ...companyForm, name: e.target.value })
                  }
                  placeholder="e.g., Anthropic, Cohesity, Rubrik"
                  className={`w-full px-3.5 py-2 rounded-xl border text-xs ${
                    isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                  }`}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    CTC Band
                  </label>
                  <select
                    value={companyForm.ctcBand}
                    onChange={(e) =>
                      setCompanyForm({ ...companyForm, ctcBand: e.target.value })
                    }
                    className={`w-full px-3 py-2 rounded-xl border text-xs font-mono font-bold ${
                      isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                    }`}
                  >
                    {CTC_BANDS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    ATS Platform
                  </label>
                  <select
                    value={companyForm.platform}
                    onChange={(e) =>
                      setCompanyForm({ ...companyForm, platform: e.target.value })
                    }
                    className={`w-full px-3 py-2 rounded-xl border text-xs font-mono ${
                      isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                    }`}
                  >
                    {ATS_PLATFORMS.filter((x) => x !== 'All').map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Career Page / ATS Board URL
                </label>
                <input
                  type="url"
                  value={companyForm.careerUrl}
                  onChange={(e) =>
                    setCompanyForm({ ...companyForm, careerUrl: e.target.value })
                  }
                  placeholder="https://boards.greenhouse.io/..."
                  className={`w-full px-3.5 py-2 rounded-xl border text-xs font-mono ${
                    isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  LinkedIn Company URL
                </label>
                <input
                  type="url"
                  value={companyForm.linkedinUrl}
                  onChange={(e) =>
                    setCompanyForm({ ...companyForm, linkedinUrl: e.target.value })
                  }
                  placeholder="https://www.linkedin.com/company/..."
                  className={`w-full px-3.5 py-2 rounded-xl border text-xs font-mono ${
                    isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                  }`}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-700 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCompany}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
              >
                {savingCompany ? 'Saving...' : 'Save Company'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
