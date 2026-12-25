import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, ExternalLink, Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, MapPin, Loader2 } from 'lucide-react';
import api from '../api';

const PAGE_SIZE = 25;

const MATCH_STYLES = {
  HIGH: 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20',
  MEDIUM: 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/20',
  LOW: 'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-500/10 dark:text-slate-400 dark:ring-slate-500/20',
};

function timeAgo(value) {
  if (!value) return '';
  const diff = Date.now() - new Date(value).getTime();
  if (Number.isNaN(diff)) return '';
  const h = Math.floor(diff / 3600000);
  if (h < 1) return 'posted just now';
  if (h < 24) return `posted ${h}h ago`;
  const d = Math.floor(h / 24);
  return d < 30 ? `posted ${d}d ago` : `posted ${Math.floor(d / 30)}mo ago`;
}

function Select({ value, onChange, options, label }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:focus:ring-indigo-500/20"
    >
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}

export default function JobsView({ roleMode = 'ALL', initialFilters = {}, onJobTracked }) {
  const [search, setSearch] = useState(initialFilters.search || '');
  const [query, setQuery] = useState(initialFilters.search || '');
  const [matchLevel, setMatchLevel] = useState(initialFilters.matchLevel || 'all');
  const [ctcBand, setCtcBand] = useState(initialFilters.ctcBand || 'all');
  const [sortBy, setSortBy] = useState('matchScore');
  // setting: hide jobs the scraper marked EXPIRED (remembered between visits)
  const [hideExpired, setHideExpired] = useState(() => localStorage.getItem('hideExpired') !== 'false');
  useEffect(() => localStorage.setItem('hideExpired', String(hideExpired)), [hideExpired]);
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ jobs: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [purging, setPurging] = useState(false);
  const [notice, setNotice] = useState('');

  // debounce search box
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => setPage(1), [matchLevel, ctcBand, sortBy, roleMode, hideExpired]);

  const params = useMemo(() => {
    const p = { page, limit: PAGE_SIZE, sortBy };
    if (query) p.search = query;
    if (matchLevel !== 'all') p.matchLevel = matchLevel;
    if (ctcBand !== 'all') p.ctcBand = ctcBand;
    if (!hideExpired) p.includeExpired = 'true';
    if (roleMode === 'INTERNSHIP') p.roleType = 'Internship';
    if (roleMode === 'FULL_TIME') p.roleType = 'Full-Time';
    return p;
  }, [page, sortBy, query, matchLevel, ctcBand, roleMode, hideExpired]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api
      .getJobs(params)
      .then((res) => !cancelled && setData(res))
      .catch(() => !cancelled && setError('Could not load jobs. Is the server running?'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [params]);

  const totalPages = Math.max(1, Math.ceil((data.total || 0) / PAGE_SIZE));

  const deleteExpired = async () => {
    let n = 0;
    try {
      n = (await api.getJobs({ status: 'EXPIRED', limit: 1 })).total;
    } catch { /* fall through */ }
    if (!n) {
      setNotice('There are no expired jobs to delete.');
      return;
    }
    if (!window.confirm(`Permanently delete ${n} expired jobs shown here, plus all older expired jobs stored by the scraper? This cannot be undone. Jobs you are tracking are kept.`)) return;
    setPurging(true);
    setError('');
    try {
      const res = await api.deleteExpiredJobs();
      setNotice(`Deleted ${res.deleted} expired jobs.`);
      setPage(1);
      setData((d) => ({ ...d, jobs: d.jobs.filter((j) => j.status !== 'EXPIRED') }));
      api.getJobs(params).then(setData).catch(() => {});
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not delete expired jobs.');
    } finally {
      setPurging(false);
    }
  };

  const track = useCallback(
    async (job) => {
      setBusyId(job._id);
      try {
        const app = await api.trackJobInPipeline(job._id);
        setData((d) => ({ ...d, jobs: d.jobs.map((j) => (j._id === job._id ? { ...j, isTracked: true } : j)) }));
        onJobTracked?.(app);
      } catch {
        setError('Could not add that job to your tracker.');
      } finally {
        setBusyId(null);
      }
    },
    [onJobTracked]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Jobs</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {loading ? 'Loading…' : `${data.total.toLocaleString()} matching roles, best matches first`}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title, company, skill or location"
            className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:focus:ring-indigo-500/20"
          />
        </div>
        <Select
          label="Match level"
          value={matchLevel}
          onChange={setMatchLevel}
          options={[
            ['all', 'Any match'],
            ['HIGH', 'High match'],
            ['MEDIUM', 'Medium match'],
          ]}
        />
        <Select
          label="Pay band"
          value={ctcBand}
          onChange={setCtcBand}
          options={[
            ['all', 'Any pay band'],
            ['60+ LPA', '60+ LPA'],
            ['30-60 LPA', '30–60 LPA'],
            ['20-30 LPA', '20–30 LPA'],
          ]}
        />
        <Select
          label="Sort"
          value={sortBy}
          onChange={setSortBy}
          options={[
            ['matchScore', 'Best match'],
            ['recent', 'Newest'],
            ['ctc', 'Highest pay'],
            ['company', 'Company A–Z'],
          ]}
        />
        <label className="inline-flex h-9 cursor-pointer select-none items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
          <input type="checkbox" checked={hideExpired} onChange={(e) => setHideExpired(e.target.checked)} className="h-3.5 w-3.5 accent-indigo-600" />
          Hide expired
        </label>
        <button
          type="button"
          onClick={deleteExpired}
          disabled={purging}
          className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-red-200 px-3 text-sm text-red-700 transition hover:bg-red-50 disabled:opacity-50 dark:border-red-500/30 dark:text-red-300 dark:hover:bg-red-500/10"
        >
          {purging ? 'Deleting…' : 'Delete expired…'}
        </button>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800/80 dark:border-slate-800 dark:bg-slate-900/40">
        {loading && data.jobs.length === 0 && (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading jobs
          </div>
        )}
        {!loading && data.jobs.length === 0 && !error && (
          <div className="py-16 text-center text-sm text-slate-500">No jobs match these filters.</div>
        )}
        {data.jobs.map((job) => {
          const level = String(job.matchLevel || 'LOW').toUpperCase();
          const hasLink = job.url && job.url !== '#';
          return (
            <div
              key={job._id}
              className="group flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 transition hover:bg-slate-50 dark:hover:bg-slate-800/40"
            >
              <div className="min-w-0 flex-1 basis-72">
                <div className="flex items-center gap-2">
                  <h3 className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{job.title}</h3>
                  {job.status === 'EXPIRED' && (
                    <span className="shrink-0 rounded-md bg-red-50 px-1.5 py-0.5 text-[11px] font-medium text-red-700 dark:bg-red-500/10 dark:text-red-300">
                      Expired
                    </span>
                  )}
                  {job.roleType === 'Internship' && (
                    <span className="shrink-0 rounded-md bg-violet-50 px-1.5 py-0.5 text-[11px] font-medium text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">
                      Internship
                    </span>
                  )}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{job.company}</span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3 w-3" />
                    {job.location}
                  </span>
                  {job.ctcBand && job.ctcBand !== 'Other' && <span>{job.ctcBand}</span>}
                  {timeAgo(job.postedAt) && <span>{timeAgo(job.postedAt)}</span>}
                </div>
              </div>

              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${MATCH_STYLES[level] || MATCH_STYLES.LOW}`}
                title={`Match score ${job.matchScore}`}
              >
                {level === 'HIGH' ? 'High' : level === 'MEDIUM' ? 'Medium' : 'Low'} · {Math.round(job.matchScore)}%
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={job.isTracked || busyId === job._id}
                  onClick={() => track(job)}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-default disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {job.isTracked ? <BookmarkCheck className="h-3.5 w-3.5 text-emerald-500" /> : <Bookmark className="h-3.5 w-3.5" />}
                  {job.isTracked ? 'Tracked' : busyId === job._id ? 'Adding…' : 'Track'}
                </button>
                {hasLink ? (
                  <a
                    href={job.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white transition hover:bg-indigo-500"
                  >
                    Apply <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <span className="inline-flex h-8 items-center rounded-lg px-3 text-xs text-slate-400">No link</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-slate-500 dark:text-slate-400">
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 px-2.5 transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-800 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-4 w-4" /> Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 px-2.5 transition hover:bg-slate-100 disabled:opacity-40 dark:border-slate-800 dark:hover:bg-slate-800"
            >
              Next <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
