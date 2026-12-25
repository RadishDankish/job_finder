import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Library,
  Search,
  Loader2,
  Copy,
  Check,
  Star,
  Database,
  Building2,
  Layers,
  Gauge,
  Tag,
  MessageSquareText,
  Inbox,
  SlidersHorizontal,
} from 'lucide-react';
import api from '../api';
import { getRoleTypeStyles, getCtcBandStyles } from '../utils/formatters';

const ROUND_TYPE_OPTIONS = [
  'All',
  'OA',
  'Recruiter Screen',
  'Technical / DSA',
  'Machine Coding',
  'System Design',
  'Hiring Manager',
  'HR',
];

// rose for OA, sky for Technical / DSA, amber for everything else
const getRoundTypeStyles = (roundType) => {
  const s = String(roundType || '');
  if (s === 'OA')
    return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
  if (s === 'Technical / DSA')
    return 'bg-sky-500/15 text-sky-300 border-sky-500/30';
  return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
};

const formatDate = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const EMPTY_DATA = { stats: null, topicStats: [], questions: [] };

export default function QuestionBankView({ isDark = true, roleMode = 'ALL' }) {
  const [data, setData] = useState(EMPTY_DATA);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  // Filters — roleType defaults from the global roleMode pill
  const defaultRoleType =
    roleMode === 'INTERNSHIP' ? 'Internship' : roleMode === 'FULL_TIME' ? 'Full-Time' : 'All';
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [roleType, setRoleType] = useState(defaultRoleType);
  const [roundType, setRoundType] = useState('All');
  const [activeTopic, setActiveTopic] = useState(null);

  // Per-entry copy feedback
  const [copiedKey, setCopiedKey] = useState(null);
  const copyTimerRef = useRef(null);

  // Sync roleType default when the global roleMode pill changes
  useEffect(() => {
    setRoleType(defaultRoleType);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roleMode]);

  // Debounce search ~300ms
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadQuestionBank = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const params = {};
      if (debouncedSearch) params.search = debouncedSearch;
      if (roleType && roleType !== 'All') params.roleType = roleType;
      if (roundType && roundType !== 'All') params.roundType = roundType;
      if (activeTopic) params.topic = activeTopic;
      const result = await api.getQuestionBank(params);
      setData({
        stats: result?.stats || null,
        topicStats: Array.isArray(result?.topicStats) ? result.topicStats : [],
        questions: Array.isArray(result?.questions) ? result.questions : [],
      });
    } catch (err) {
      // api.getQuestionBank never throws, but guard anyway so the view
      // degrades to the empty state instead of crashing.
      setData(EMPTY_DATA);
      setLoadError(
        err?.response?.data?.error ||
          err?.message ||
          'Could not reach the question bank endpoint.'
      );
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, roleType, roundType, activeTopic]);

  useEffect(() => {
    loadQuestionBank();
  }, [loadQuestionBank]);

  const stats = data.stats || {};
  const topicStats = data.topicStats || [];
  const questions = data.questions || [];

  const maxTopicCount = useMemo(
    () => topicStats.reduce((max, t) => Math.max(max, Number(t.count) || 0), 1),
    [topicStats]
  );

  const toggleTopic = (topic) => {
    setActiveTopic((prev) => (prev === topic ? null : topic));
  };

  const handleCopyEntry = async (entry, key) => {
    const text = `${entry.company || 'Company'} — ${
      entry.roleType || 'Full-Time'
    } — ${entry.roundType || 'Round'}:\n${entry.questionsLogged || ''}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard unavailable — silently ignore
    }
  };

  const cardCls = isDark
    ? 'bg-slate-900 border-slate-800'
    : 'bg-white border-slate-200';
  const chipBase = isDark
    ? 'bg-slate-800/70 text-slate-300 border-slate-700'
    : 'bg-slate-100 text-slate-600 border-slate-200';
  const selectCls = `rounded-xl border px-3 py-2 text-xs font-semibold outline-none focus:ring-2 focus:ring-indigo-500/40 ${
    isDark
      ? 'bg-slate-900 border-slate-800 text-slate-200'
      : 'bg-white border-slate-200 text-slate-700'
  }`;

  const kpis = [
    {
      icon: Database,
      label: 'Logged Entries',
      value: stats.totalQuestions ?? questions.length,
      accent: 'text-indigo-400',
    },
    {
      icon: Layers,
      label: 'Rounds Tracked',
      value: stats.totalRounds ?? 0,
      accent: 'text-sky-400',
    },
    {
      icon: Building2,
      label: 'Companies',
      value: stats.companies ?? 0,
      accent: 'text-emerald-400',
    },
    {
      icon: Gauge,
      label: 'Avg Self-Rating',
      value:
        stats.avgSelfRating !== null && stats.avgSelfRating !== undefined
          ? `${Number(stats.avgSelfRating).toFixed(1)}★`
          : '—★',
      accent: 'text-amber-400',
    },
    {
      icon: Tag,
      label: 'Topics Covered',
      value: stats.topicsCovered ?? topicStats.length,
      accent: 'text-purple-400',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            Question bank
          </h1>
          <p className={`mt-1 text-sm ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Interview and assessment questions you have logged</p>
        </div>
        <span
          className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold border ${
            isDark
              ? 'bg-indigo-500/10 text-indigo-300 border-indigo-500/30'
              : 'bg-indigo-50 text-indigo-700 border-indigo-200'
          }`}
        >
          PREP MEMORY · v2.6
        </span>
      </div>

      {/* KPI chip strip (font-mono) */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className={`rounded-xl border p-3.5 flex items-center gap-3 ${cardCls}`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  isDark ? 'bg-slate-800/70' : 'bg-slate-100'
                }`}
              >
                <Icon className={`w-4 h-4 ${kpi.accent}`} />
              </div>
              <div className="min-w-0">
                <div className="font-mono text-lg font-semibold leading-tight truncate">
                  {kpi.value}
                </div>
                <div
                  className={`text-[10px] font-mono uppercase tracking-wide ${
                    isDark ? 'text-slate-500' : 'text-slate-400'
                  }`}
                >
                  {kpi.label}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Filter bar */}
      <div className={`rounded-xl border p-4 space-y-3 ${cardCls}`}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search
              className={`absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 ${
                isDark ? 'text-slate-500' : 'text-slate-400'
              }`}
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search company, role, questions, notes…"
              className={`w-full pl-9 pr-3 py-2 rounded-xl border text-xs outline-none focus:ring-2 focus:ring-indigo-500/40 ${
                isDark
                  ? 'bg-slate-950 border-slate-800 text-slate-200 placeholder-slate-500'
                  : 'bg-white border-slate-200 text-slate-700 placeholder-slate-400'
              }`}
            />
          </div>

          <select
            value={roleType}
            onChange={(e) => setRoleType(e.target.value)}
            className={selectCls}
            title="Filter by role type"
          >
            <option value="All">All Roles</option>
            <option value="Internship">Internship</option>
            <option value="Full-Time">Full-Time</option>
          </select>

          <select
            value={roundType}
            onChange={(e) => setRoundType(e.target.value)}
            className={selectCls}
            title="Filter by round type"
          >
            {ROUND_TYPE_OPTIONS.map((rt) => (
              <option key={rt} value={rt}>
                {rt === 'All' ? 'All Rounds' : rt}
              </option>
            ))}
          </select>

          <div
            className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-[10px] font-mono ${
              isDark ? 'text-slate-500' : 'text-slate-400'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {loading ? 'SYNCING…' : `${questions.length} ENTRIES`}
          </div>
        </div>

        {/* Active-topic chip toggle row */}
        {topicStats.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {topicStats.slice(0, 14).map((t) => {
              const active = activeTopic === t.topic;
              return (
                <button
                  key={t.topic}
                  type="button"
                  onClick={() => toggleTopic(t.topic)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border transition-all cursor-pointer ${
                    active
                      ? 'bg-indigo-600 text-white border-indigo-400 shadow-sm shadow-indigo-600/30'
                      : isDark
                      ? 'bg-slate-800/60 text-slate-400 border-slate-700 hover:text-slate-200 hover:border-slate-600'
                      : 'bg-slate-100 text-slate-500 border-slate-200 hover:text-slate-700'
                  }`}
                >
                  {t.topic}
                  <span className={active ? 'text-indigo-200' : 'text-slate-500'}>
                    {' '}
                    · {t.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Topic radar — horizontal bar list */}
      {topicStats.length > 0 && (
        <div className={`rounded-xl border p-4 ${cardCls}`}>
          <div className="flex items-center gap-2 mb-3">
            <Tag className="w-4 h-4 text-purple-400" />
            <h2 className="text-xs font-bold uppercase tracking-wide">
              Topic Radar
            </h2>
            <span
              className={`text-[10px] font-mono ${
                isDark ? 'text-slate-500' : 'text-slate-400'
              }`}
            >
              · click a bar to filter
            </span>
          </div>
          <div className="space-y-2">
            {topicStats.slice(0, 8).map((t) => {
              const count = Number(t.count) || 0;
              const pct = Math.round((count / maxTopicCount) * 100);
              const active = activeTopic === t.topic;
              return (
                <button
                  key={t.topic}
                  type="button"
                  onClick={() => toggleTopic(t.topic)}
                  className={`w-full flex items-center gap-3 group cursor-pointer rounded-lg px-1 py-0.5 text-left ${
                    active ? 'ring-1 ring-indigo-500/50 rounded-lg' : ''
                  }`}
                >
                  <span
                    className={`w-40 shrink-0 truncate text-[11px] font-semibold ${
                      active
                        ? 'text-indigo-300'
                        : isDark
                        ? 'text-slate-300'
                        : 'text-slate-600'
                    }`}
                  >
                    {t.topic}
                  </span>
                  <div
                    className={`flex-1 h-4 rounded-md overflow-hidden ${
                      isDark ? 'bg-slate-800' : 'bg-slate-100'
                    }`}
                  >
                    <div
                      className="h-full rounded-md transition-all group- group-"
                      style={{ width: `${Math.max(pct, 4)}%` }}
                    />
                  </div>
                  <span className="w-8 text-right font-mono text-[11px] text-purple-300 font-bold">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-400" />
        </div>
      )}

      {/* Error banner (handled internally — never crashes) */}
      {!loading && loadError && (
        <div
          className={`rounded-xl border p-4 flex items-center gap-2 text-xs ${
            isDark
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
              : 'bg-amber-50 border-amber-200 text-amber-700'
          }`}
        >
          <Inbox className="w-4 h-4 shrink-0" />
          Question bank endpoint unreachable — showing empty state. (Backend may
          still be landing.)
        </div>
      )}

      {/* Empty state */}
      {!loading && !loadError && questions.length === 0 && (
        <div
          className={`rounded-xl border-2 border-dashed p-10 text-center ${
            isDark ? 'border-slate-800 bg-slate-900/40' : 'border-slate-300 bg-slate-50'
          }`}
        >
          <Library
            className={`w-10 h-10 mx-auto mb-3 ${
              isDark ? 'text-slate-600' : 'text-slate-400'
            }`}
          />
          <p className={`text-sm font-bold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
            No logged questions yet
          </p>
          <p className={`mt-1 text-xs max-w-md mx-auto ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
            Add questions &amp; post-mortems from any application's OA &amp;
            Interview Rounds tab in the Pipeline Tracker — they'll show up here
            instantly.
          </p>
        </div>
      )}

      {/* Entry cards */}
      {!loading && questions.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
          {questions.map((entry, idx) => {
            const key = `${entry.applicationId || 'app'}-${entry.roundId || 'rnd'}-${idx}`;
            const copied = copiedKey === key;
            const topics = Array.isArray(entry.topicsAsked) ? entry.topicsAsked : [];
            const selfRating = Number(entry.selfRating) || 0;
            return (
              <div
                key={key}
                className={`rounded-xl border p-4 flex flex-col gap-3 ${cardCls}`}
              >
                {/* Company + role + roleType + copy */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold tracking-tight truncate">
                        {entry.company || 'Company'}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${getRoleTypeStyles(
                          entry.roleType,
                          isDark
                        )}`}
                      >
                        {entry.roleType || 'Full-Time'}
                      </span>
                    </div>
                    <p
                      className={`text-[11px] truncate ${
                        isDark ? 'text-slate-400' : 'text-slate-500'
                      }`}
                    >
                      {entry.roleTitle || 'Software Engineer'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyEntry(entry, key)}
                    title="Copy questions"
                    className={`shrink-0 p-2 rounded-xl border transition-all cursor-pointer ${
                      copied
                        ? 'bg-emerald-600 border-emerald-500 text-white shadow-sm shadow-emerald-600/25'
                        : isDark
                        ? 'bg-slate-800/70 border-slate-700 text-slate-400 hover:text-slate-200 hover:border-slate-600'
                        : 'bg-slate-100 border-slate-200 text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {/* Stage + CTC band + roundType + platform + date */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${chipBase}`}>
                    {entry.stage || '—'}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${getCtcBandStyles(
                      entry.ctcBand,
                      isDark
                    )}`}
                  >
                    {entry.ctcBand || '30-60 LPA'}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${getRoundTypeStyles(
                      entry.roundType
                    )}`}
                  >
                    {entry.roundType || 'Round'}
                  </span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-mono border ${chipBase}`}>
                    {entry.platform || '—'}
                  </span>
                </div>

                {/* Score + self-rating + date */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`font-mono text-[11px] ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                      Score:
                    </span>
                    <span className="font-mono text-[11px] font-bold text-emerald-400">
                      {entry.score || '—'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star
                        key={n}
                        className={`w-3.5 h-3.5 ${
                          n <= selfRating
                            ? 'text-amber-400 fill-amber-400'
                            : isDark
                            ? 'text-slate-700'
                            : 'text-slate-300'
                        }`}
                      />
                    ))}
                  </div>
                  <span className={`font-mono text-[10px] ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                    {formatDate(entry.scheduledAt)}
                  </span>
                </div>

                {/* Topics asked pills */}
                {topics.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {topics.map((topic, ti) => (
                      <button
                        key={`${key}-topic-${ti}`}
                        type="button"
                        onClick={() => toggleTopic(topic)}
                        title={`Filter by ${topic}`}
                        className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-purple-500/10 text-purple-300 border border-purple-500/25 hover:bg-purple-500/20 cursor-pointer"
                      >
                        {topic}
                      </button>
                    ))}
                  </div>
                )}

                {/* Questions + post-mortem notes */}
                {(entry.questionsLogged || entry.notes) && (
                  <div
                    className={`rounded-xl p-3 text-[11px] leading-relaxed ${
                      isDark ? 'bg-slate-950/70 border border-slate-800/80' : 'bg-slate-50 border border-slate-100'
                    }`}
                  >
                    {entry.questionsLogged && (
                      <div className="flex gap-2">
                        <MessageSquareText className="w-3.5 h-3.5 shrink-0 text-indigo-400 mt-0.5" />
                        <p className="whitespace-pre-wrap text-slate-300">
                          {entry.questionsLogged}
                        </p>
                      </div>
                    )}
                    {entry.notes && (
                      <p
                        className={`italic mt-2 ${isDark ? 'text-slate-400' : 'text-slate-500'} ${
                          entry.questionsLogged ? 'pt-2 border-t border-slate-800/60' : ''
                        }`}
                      >
                        Post-mortem: {entry.notes}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
