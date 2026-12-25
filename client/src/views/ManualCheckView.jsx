import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, Search, Check, Loader2, RefreshCw, ClipboardCheck } from 'lucide-react';
import api from '../api';
import { getCtcBandStyles } from '../utils/formatters';

// Companies whose careers sites the job agent cannot read (workbook sheet 'Not Auto-Tracked').
// The scraper skips them; this page is the checklist for visiting them by hand.

const STATUSES = ['Not checked', 'No relevant roles', 'Found roles', 'Applied', 'Skip'];
const STATUS_STYLE = {
  'Not checked': 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  'No relevant roles': 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  'Found roles': 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  Applied: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300',
  Skip: 'bg-slate-50 text-slate-400 dark:bg-slate-900 dark:text-slate-500',
};

// same rule as the server: due unless Applied/Skip or checked within the last 7 days
function isDue(c) {
  const s = c.manualCheck?.status || 'Not checked';
  if (s === 'Skip' || s === 'Applied') return false;
  const t = c.manualCheck?.lastCheckedAt ? new Date(c.manualCheck.lastCheckedAt).getTime() : 0;
  return t < Date.now() - 7 * 86400000;
}

function ago(date) {
  if (!date) return 'Never';
  const days = Math.floor((Date.now() - new Date(date).getTime()) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 30) return `${days} days ago`;
  return new Date(date).toLocaleDateString();
}

const inputCls =
  'h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:focus:ring-indigo-500/20';

export default function ManualCheckView({ isDark = false, onCountsChange }) {
  const [companies, setCompanies] = useState([]);
  const [counts, setCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [band, setBand] = useState('all');
  const [show, setShow] = useState('due');
  const [savingId, setSavingId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getManualCheckCompanies();
      setCompanies(data.companies);
      setCounts(data.counts);
      onCountsChange?.(data.counts);
    } catch (e) {
      setError('Could not load the list. Is the server running?');
    } finally {
      setLoading(false);
    }
  }, [onCountsChange]);

  useEffect(() => {
    load();
  }, [load]);

  const update = async (company, payload) => {
    setSavingId(company._id);
    try {
      const updated = await api.updateManualCheck(company._id, payload);
      if (updated) {
        const next = companies.map((c) => (c._id === updated._id ? { ...c, ...updated, due: isDue(updated) } : c));
        const nextCounts = {
          ...counts,
          due: next.filter((c) => c.due).length,
          neverChecked: next.filter((c) => !c.manualCheck?.lastCheckedAt).length,
          foundRoles: next.filter((c) => c.manualCheck?.status === 'Found roles').length,
          applied: next.filter((c) => c.manualCheck?.status === 'Applied').length,
        };
        setCompanies(next);
        setCounts(nextCounts);
        onCountsChange?.(nextCounts);
      }
    } catch {
      setError('Saving failed — try again.');
    } finally {
      setSavingId(null);
    }
  };

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return companies.filter((c) => {
      if (band !== 'all' && c.ctcBand !== band) return false;
      const st = c.manualCheck?.status || 'Not checked';
      if (show === 'due' && !c.due) return false;
      if (show !== 'due' && show !== 'all' && st !== show) return false;
      if (q && !`${c.name} ${c.notTrackedReason} ${c.manualCheck?.notes || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [companies, search, band, show]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            <ClipboardCheck className="h-5 w-5 text-indigo-600" /> Manual check
          </h1>
          <p className="max-w-2xl text-sm text-slate-500 dark:text-slate-400">
            The job agent can’t read these companies’ careers sites, so it skips them. Visit each one, then
            record what you found. Anything not checked in 7 days comes back as due.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 transition hover:bg-slate-100 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-900"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          ['Companies', counts.total],
          ['Due now', counts.due],
          ['Never checked', counts.neverChecked],
          ['Found roles', counts.foundRoles],
          ['Applied', counts.applied],
        ].map(([label, n]) => (
          <div key={label} className="rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
            <div className="mt-0.5 text-xl font-semibold tabular-nums text-slate-900 dark:text-white">{n ?? '–'}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search company or notes"
            className={`${inputCls} w-full pl-9`}
          />
        </div>
        <select value={show} onChange={(e) => setShow(e.target.value)} className={inputCls} aria-label="Show">
          <option value="due">Due to check</option>
          <option value="all">All companies</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select value={band} onChange={(e) => setBand(e.target.value)} className={inputCls} aria-label="Pay band">
          <option value="all">Any pay band</option>
          <option value="60+ LPA">60+ LPA</option>
          <option value="30-60 LPA">30–60 LPA</option>
          <option value="20-30 LPA">20–30 LPA</option>
        </select>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">{error}</div>}

      {loading && companies.length === 0 ? (
        <div className="flex items-center gap-2 py-10 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
      ) : visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500 dark:border-slate-700">
          {show === 'due' ? 'Nothing due — every company was checked in the last 7 days.' : 'No companies match these filters.'}
        </div>
      ) : (
        <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {visible.map((c) => {
            const st = c.manualCheck?.status || 'Not checked';
            return (
              <div key={c._id} className="grid gap-3 px-4 py-3 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.4fr)_auto]">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-slate-900 dark:text-white">{c.name}</span>
                    <span className={`rounded-md border px-1.5 py-0.5 text-xs ${getCtcBandStyles(c.ctcBand, isDark)}`}>{c.ctcBand}</span>
                    {c.approxCtcLPA ? <span className="text-xs text-slate-500">~{c.approxCtcLPA} LPA</span> : null}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{c.notTrackedReason}</div>
                  <div className="mt-1.5 flex flex-wrap gap-3 text-sm">
                    {c.careerUrl && !/google\.com\/search|indeed\.com/.test(c.careerUrl) ? (
                      <a href={c.careerUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-indigo-600 hover:underline dark:text-indigo-400">
                        Careers page <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    ) : (
                      <a href={`https://www.google.com/search?q=${encodeURIComponent(`${c.name} careers`)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-indigo-600 hover:underline dark:text-indigo-400">
                        Find careers page <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                    {c.linkedinUrl && (
                      <a href={`${c.linkedinUrl.replace(/\/$/, '')}/jobs/`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-slate-600 hover:underline dark:text-slate-300">
                        LinkedIn jobs <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                <textarea
                  defaultValue={c.manualCheck?.notes || ''}
                  onBlur={(e) => {
                    if (e.target.value !== (c.manualCheck?.notes || '')) update(c, { notes: e.target.value });
                  }}
                  placeholder="Notes: roles you saw, deadlines, referral contact…"
                  rows={2}
                  className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-indigo-400 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                />

                <div className="flex flex-col items-start gap-1.5 md:items-end">
                  <select
                    value={st}
                    onChange={(e) => update(c, { status: e.target.value })}
                    className={`h-8 cursor-pointer rounded-lg border-0 px-2 text-sm font-medium ${STATUS_STYLE[st]}`}
                    aria-label={`Status for ${c.name}`}
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={savingId === c._id}
                    onClick={() => update(c, { checked: true })}
                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-xs font-medium text-white transition hover:bg-slate-700 disabled:opacity-50 dark:bg-slate-700 dark:hover:bg-slate-600"
                  >
                    {savingId === c._id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                    Checked today
                  </button>
                  <span className={`text-xs ${c.due ? 'font-medium text-amber-600 dark:text-amber-400' : 'text-slate-400'}`}>
                    Last checked: {ago(c.manualCheck?.lastCheckedAt)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
