import React, { useState, useEffect, useCallback } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import api from '../api';
import { normalizeRoleType, ACTIVE_FUNNEL_STAGES } from '../utils/formatters';

const card = 'rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/40';

function Stat({ label, value, hint, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${card} cursor-pointer p-4 text-left transition hover:border-slate-300 dark:hover:border-slate-700`}
    >
      <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">{value}</div>
      {hint && <div className="mt-1 text-xs text-slate-400">{hint}</div>}
    </button>
  );
}

export default function DashboardView({
  roleMode = 'ALL',
  onNavigate,
  onOpenApplication,
  applications = [],
}) {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadStats = useCallback(async () => {
    setLoading(true);
    try {
      setStats(await api.getDashboardStats(roleMode));
    } finally {
      setLoading(false);
    }
  }, [roleMode]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  if (!stats) {
    return <div className="py-16 text-center text-sm text-slate-500">Loading overview…</div>;
  }

  const k = stats.kpis || {};
  const apps = applications.filter((a) =>
    roleMode === 'INTERNSHIP' ? a.roleType === 'Internship' : roleMode === 'FULL_TIME' ? a.roleType === 'Full-Time' : true
  );
  const funnel = ACTIVE_FUNNEL_STAGES.map((stage) => ({ stage, count: apps.filter((a) => a.stage === stage).length }));
  const maxCount = Math.max(1, ...funnel.map((f) => f.count));

  const queue = (stats.actionQueue || [])
    .filter((item) => {
      const t = normalizeRoleType(item.roleType, item.roleTitle || item.title);
      return roleMode === 'INTERNSHIP' ? t === 'Internship' : roleMode === 'FULL_TIME' ? t === 'Full-Time' : true;
    })
    .slice(0, 6);

  const matched = (stats.skillGapRadar?.topMatchedSkills || []).slice(0, 8);
  const missing = (stats.skillGapRadar?.topMissingSkills || []).slice(0, 8);

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Overview</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">Where your search stands today</p>
        </div>
        <button
          type="button"
          onClick={loadStats}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 transition hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Matching jobs" value={(k.totalDiscoveredJobs ?? 0).toLocaleString()} hint={`${k.highMatchJobs ?? 0} high match`} onClick={() => onNavigate?.('jobs')} />
        <Stat label="Companies watched" value={k.totalCompanies ?? 0} onClick={() => onNavigate?.('companies')} />
        <Stat label="Applications" value={apps.length} hint="in your tracker" onClick={() => onNavigate?.('tracker')} />
        <Stat label="Interviews & OAs" value={k.pendingOAsAndInterviews ?? 0} hint="pending" onClick={() => onNavigate?.('tracker')} />
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <section className={`${card} p-5 lg:col-span-3`}>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Needs attention</h2>
          {queue.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">Nothing urgent. You are all caught up.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {queue.map((item, i) => (
                <li key={item.id || item._id || i} className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.roleTitle || item.title}
                    </div>
                    <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {item.company}
                      {item.badge ? ` · ${item.badge}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenApplication?.(item)}
                    className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
                  >
                    Open <ArrowRight className="h-3 w-3" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={`${card} p-5 lg:col-span-2`}>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Pipeline</h2>
          <div className="mt-4 space-y-3">
            {funnel.map((f) => (
              <div key={f.stage}>
                <div className="mb-1 flex justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>{f.stage}</span>
                  <span className="tabular-nums">{f.count}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div className="h-full rounded-full bg-indigo-500" style={{ width: `${(f.count / maxCount) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {(matched.length > 0 || missing.length > 0) && (
        <section className={`${card} p-5`}>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Skills</h2>
          <div className="mt-3 grid gap-5 sm:grid-cols-2">
            <div>
              <div className="mb-2 text-xs text-slate-500">You have</div>
              <div className="flex flex-wrap gap-1.5">
                {matched.map((s) => (
                  <span key={s.skill} className="rounded-md bg-emerald-50 px-2 py-1 text-xs text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                    {s.skill}
                  </span>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-2 text-xs text-slate-500">Worth learning</div>
              <div className="flex flex-wrap gap-1.5">
                {missing.map((s) => (
                  <span key={s.skill} className="rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                    {s.skill}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
