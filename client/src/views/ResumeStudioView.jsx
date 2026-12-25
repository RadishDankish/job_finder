import React, { useState, useEffect, useMemo } from 'react';
import {
  FileText,
  Target,
  Wand2,
  Loader2,
  AlertTriangle,
  Check,
  Copy,
  Award,
  Search,
  ScanLine,
  ListChecks,
  Lightbulb,
  Sparkles,
  X,
} from 'lucide-react';
import api from '../api';
import { getRoleTypeStyles, getMatchBadgeStyles } from '../utils/formatters';

const SCORE_BAR_STYLES = (score) => {
  if (score >= 80) return 'bg-emerald-500';
  if (score >= 60) return 'bg-amber-500';
  return 'bg-rose-500';
};

function CopyButton({ text, label = 'Copy', copied, onCopy, isDark }) {
  const done = copied;
  return (
    <button
      type="button"
      onClick={() => onCopy(text)}
      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 border transition-all cursor-pointer ${
        done
          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
          : isDark
          ? 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-indigo-600 hover:text-white hover:border-indigo-500'
          : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-indigo-600 hover:text-white'
      }`}
    >
      {done ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
      {done ? 'Copied' : label}
    </button>
  );
}

export default function ResumeStudioView({
  isDark = true,
  roleMode = 'ALL',
  applications = [],
  userProfile = null,
  onApplicationCreated,
  onNavigate,
}) {
  const [targetMode, setTargetMode] = useState('tracked'); // 'tracked' | 'manual'
  const [selectedAppId, setSelectedAppId] = useState('');
  const [jdText, setJdText] = useState('');
  const [appSearch, setAppSearch] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [copiedKey, setCopiedKey] = useState(null);

  // Preselect the highest-match tracked application on mount
  useEffect(() => {
    if (!selectedAppId && applications.length > 0) {
      const best = [...applications].sort((a, b) => b.matchScore - a.matchScore)[0];
      setSelectedAppId(best._id);
    }
  }, [applications, selectedAppId]);

  const filteredApps = useMemo(() => {
    const modeRoleType =
      roleMode === 'INTERNSHIP' ? 'Internship' : roleMode === 'FULL_TIME' ? 'Full-Time' : null;
    const q = appSearch.trim().toLowerCase();
    return applications
      .filter((a) => (modeRoleType ? a.roleType === modeRoleType : true))
      .filter((a) => {
        if (!q) return true;
        return `${a.company} ${a.title}`.toLowerCase().includes(q);
      })
      .sort((a, b) => b.matchScore - a.matchScore);
  }, [applications, appSearch, roleMode]);

  const selectedApp = applications.find((a) => a._id === selectedAppId) || null;

  const handleCopy = async (text, key) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // clipboard API may be blocked — non-fatal
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
  };

  const handleAnalyze = async () => {
    setAnalyzing(true);
    setError(null);
    setResult(null);
    try {
      const payload =
        targetMode === 'manual' && jdText.trim()
          ? { jobDescription: jdText.trim() }
          : selectedApp
          ? { applicationId: selectedApp._id }
          : null;

      if (!payload) {
        setError(
          targetMode === 'manual'
            ? 'Paste the job description text first, or switch back to "Tracked Job" mode.'
            : 'Select a tracked job to analyze.'
        );
        setAnalyzing(false);
        return;
      }

      const data = await api.matchResumeJd(payload);
      setResult(data || null);
    } catch (err) {
      setError(
        err?.response?.data?.error ||
          err?.response?.data?.message ||
          err?.message ||
          'ATS match analysis failed. Is the backend running on port 5000?'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const bestVariantId = result?.bestVariant?.resumeVariantId || null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            Resume studio
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">Score your resume against a job description and fix keyword gaps</p>
        </div>
        <span className="px-3 py-1 rounded-full text-[10px] font-mono font-bold bg-purple-500/15 text-purple-300 border border-purple-500/30">
          {userProfile?.name || 'Danish Nazib Ansari'} • {result?.matchScores?.length ?? '—'}{' '}
          VARIANTS
        </span>
      </div>

      {/* Target Job Picker */}
      <div
        className={`p-5 rounded-xl border space-y-4 ${
          isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Target className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold">Target Job</h2>
              <p className="text-[11px] text-slate-400">
                Pick a tracked application, or paste raw JD text
              </p>
            </div>
          </div>

          {/* Mode toggle */}
          <div
            className={`inline-flex p-1 rounded-xl border ${
              isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-100 border-slate-200'
            }`}
          >
            <button
              type="button"
              onClick={() => setTargetMode('tracked')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                targetMode === 'tracked'
                  ? 'bg-indigo-600 text-white shadow'
                  : isDark
                  ? 'text-slate-400 hover:text-slate-200'
                  : 'text-slate-600'
              }`}
            >
              Tracked Job
            </button>
            <button
              type="button"
              onClick={() => setTargetMode('manual')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                targetMode === 'manual'
                  ? 'bg-indigo-600 text-white shadow'
                  : isDark
                  ? 'text-slate-400 hover:text-slate-200'
                  : 'text-slate-600'
              }`}
            >
              Paste JD Text
            </button>
          </div>
        </div>

        {targetMode === 'tracked' ? (
          <div className="space-y-3">
            {/* Searchable application select */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[240px] max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={appSearch}
                  onChange={(e) => setAppSearch(e.target.value)}
                  placeholder="Search tracked jobs..."
                  className={`w-full pl-9 pr-3 py-2 rounded-xl border text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                    isDark
                      ? 'bg-slate-950 border-slate-800 text-slate-100 placeholder-slate-500'
                      : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>
              <div
                className={`px-3 py-2 rounded-xl border text-xs font-mono flex items-center gap-2 ${
                  isDark
                    ? 'bg-slate-950 border-slate-800 text-slate-300'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <ScanLine className="w-3.5 h-3.5 text-indigo-400" />
                {filteredApps.length} match(es)
              </div>
            </div>

            {/* Target job options grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-56 overflow-y-auto pr-1">
              {filteredApps.length === 0 ? (
                <div className="col-span-full py-6 text-center text-xs text-slate-500 border border-dashed border-slate-700 rounded-xl">
                  No tracked applications match. Track one from the Discovery Hub or Tracker first.
                </div>
              ) : (
                filteredApps.map((app) => {
                  const active = app._id === selectedAppId;
                  return (
                    <button
                      key={app._id}
                      type="button"
                      onClick={() => setSelectedAppId(app._id)}
                      className={`text-left p-3 rounded-xl border transition-all cursor-pointer space-y-1.5 ${
                        active
                          ? 'bg-indigo-600/15 border-indigo-500 ring-2 ring-indigo-500/40'
                          : isDark
                          ? 'bg-slate-950/80 border-slate-800 hover:border-indigo-500/50'
                          : 'bg-slate-50 border-slate-200 hover:border-indigo-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-indigo-400 truncate">
                          {app.company}
                        </span>
                        <span
                          className={`px-1.5 py-0.2 rounded text-[9px] font-mono font-bold border shrink-0 ${getMatchBadgeStyles(
                            app.matchScore,
                            isDark
                          )}`}
                        >
                          {app.matchScore}%
                        </span>
                      </div>
                      <div className="text-xs font-bold leading-snug line-clamp-2">{app.title}</div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-1.5 py-0.2 rounded text-[9px] font-bold border ${getRoleTypeStyles(
                            app.roleType,
                            isDark
                          )}`}
                        >
                          {app.roleType}
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono truncate">
                          {app.stage}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          <textarea
            value={jdText}
            onChange={(e) => setJdText(e.target.value)}
            rows={6}
            placeholder="Paste the full job description here — responsibilities, required skills, nice-to-haves..."
            className={`w-full px-4 py-3 rounded-xl border text-xs font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
              isDark
                ? 'bg-slate-950 border-slate-800 text-slate-200 placeholder-slate-600'
                : 'bg-slate-50 border-slate-300 text-slate-800'
            }`}
          />
        )}

        {/* Analyze button */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-slate-400 font-mono">
            {targetMode === 'manual'
              ? 'Analyzing against ALL resume variants from your Master Profile'
              : selectedApp
              ? `Analyzing ALL variants against: ${selectedApp.company} — ${selectedApp.title}`
              : 'No job selected yet'}
          </p>
          <button
            type="button"
            onClick={handleAnalyze}
            disabled={analyzing || (targetMode === 'manual' && !jdText.trim())}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-2 shadow-sm shadow-indigo-600/25 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {analyzing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Wand2 className="w-4 h-4" />
            )}
            {analyzing ? 'Scoring ATS Match...' : 'Analyze Match (ATS)'}
          </button>
        </div>

        {/* Error state */}
        {error && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">Analysis failed</div>
              <div className="mt-0.5 opacity-90">{error}</div>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              className="ml-auto text-rose-300/70 hover:text-rose-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* LOADING SKELETON */}
      {analyzing && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className={`p-5 rounded-xl border  ${
                isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-100 border-slate-200'
              }`}
            >
              <div className="h-4 w-1/3 bg-slate-700/60 rounded mb-3" />
              <div className="h-10 w-1/2 bg-slate-700/60 rounded mb-3" />
              <div className="h-2 w-full bg-slate-700/60 rounded mb-2" />
              <div className="h-2 w-3/4 bg-slate-700/60 rounded" />
            </div>
          ))}
        </div>
      )}

      {/* RESULTS */}
      {result && !analyzing && (
        <div className="space-y-5">
          {/* Best Variant Callout */}
          {result.bestVariant && (
            <div className="p-5 rounded-xl border border-emerald-500/50 shadow-sm shadow-emerald-600/10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-300">
                    <Award className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-[10px] font-mono font-bold text-emerald-400 tracking-widest">
                      BEST VARIANT — SUBMIT WITH THIS ONE
                    </div>
                    <div className="text-base font-semibold text-white mt-0.5">
                      Submit with:{' '}
                      <span className="text-emerald-300">{result.bestVariant.resumeName}</span> —{' '}
                      <span className="font-mono text-emerald-300">
                        {result.bestVariant.matchScore}%
                      </span>{' '}
                      ATS match
                    </div>
                  </div>
                </div>
                <CopyButton
                  text={`Submit with ${result.bestVariant.resumeName} (${result.bestVariant.matchScore}% ATS match) for ${
                    result.jobTitle || 'this role'
                  } @ ${result.company || 'target company'}`}
                  copied={copiedKey === 'best'}
                  onCopy={(t) => handleCopy(t, 'best')}
                  isDark={isDark}
                />
              </div>
              {(result.jobTitle || result.company || result.roleType) && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                  {result.company && (
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                      {result.company}
                    </span>
                  )}
                  {result.jobTitle && (
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                      {result.jobTitle}
                    </span>
                  )}
                  {result.roleType && (
                    <span
                      className={`px-2 py-0.5 rounded border font-bold ${getRoleTypeStyles(
                        result.roleType,
                        isDark
                      )}`}
                    >
                      {result.roleType}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Per-variant score cards */}
          {Array.isArray(result.matchScores) && result.matchScores.length > 0 && (
            <div>
              <h3 className="text-sm font-bold mb-3 flex items-center gap-2">
                <ListChecks className="w-4 h-4 text-indigo-400" />
                Resume Variant Scorecard ({result.matchScores.length} variants analyzed)
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {result.matchScores.map((v) => {
                  const isBest = v.resumeVariantId === bestVariantId;
                  return (
                    <div
                      key={v.resumeVariantId}
                      className={`p-4 rounded-xl border space-y-3 ${
                        isBest
                          ? 'border-emerald-500/60 bg-emerald-500/5 shadow-sm shadow-emerald-600/10'
                          : isDark
                          ? 'bg-slate-900/90 border-slate-800'
                          : 'bg-white border-slate-200 shadow-sm'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate flex items-center gap-1.5">
                            {v.resumeName}
                            {isBest && (
                              <span className="px-1.5 py-0.2 rounded text-[9px] font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0">
                                ★ BEST
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono mt-0.5 truncate">
                            {v.resumeVariantId}
                          </div>
                        </div>
                        <div className="font-mono font-semibold text-2xl shrink-0">
                          {v.matchScore}
                          <span className="text-sm text-slate-400">%</span>
                        </div>
                      </div>

                      {/* Progress bar */}
                      <div
                        className={`h-2 rounded-full overflow-hidden ${
                          isDark ? 'bg-slate-800' : 'bg-slate-200'
                        }`}
                      >
                        <div
                          className={`h-full rounded-full ${SCORE_BAR_STYLES(v.matchScore)}`}
                          style={{ width: `${Math.max(3, Math.min(100, v.matchScore))}%` }}
                        />
                      </div>

                      {/* Matched skills */}
                      {Array.isArray(v.matchedSkills) && v.matchedSkills.length > 0 && (
                        <div>
                          <div className="text-[10px] font-mono font-bold text-emerald-400 mb-1">
                            ✓ MATCHED SKILLS ({v.matchedSkills.length})
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {v.matchedSkills.map((sk) => (
                              <span
                                key={sk}
                                className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-emerald-500/10 text-emerald-300 border border-emerald-500/20"
                              >
                                {sk}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Missing must-have */}
                      {Array.isArray(v.missingMustHave) && v.missingMustHave.length > 0 && (
                        <div>
                          <div className="text-[10px] font-mono font-bold text-rose-400 mb-1">
                            ✗ MISSING MUST-HAVE ({v.missingMustHave.length})
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {v.missingMustHave.map((sk) => (
                              <span
                                key={sk}
                                className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-rose-500/10 text-rose-300 border border-rose-500/20"
                              >
                                {sk}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Missing bonus */}
                      {Array.isArray(v.missingBonus) && v.missingBonus.length > 0 && (
                        <div>
                          <div className="text-[10px] font-mono font-bold text-amber-400 mb-1">
                            ○ MISSING BONUS ({v.missingBonus.length})
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {v.missingBonus.map((sk) => (
                              <span
                                key={sk}
                                className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-amber-500/10 text-amber-300 border border-amber-500/20"
                              >
                                {sk}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Keyword Gap Panel */}
          {result.keywordGaps && (
            <div
              className={`p-5 rounded-xl border ${
                isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
              }`}
            >
              <h3 className="text-sm font-bold mb-4 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400" />
                Keyword Gap Analysis
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-rose-500/5 border border-rose-500/25">
                  <div className="text-[10px] font-mono font-bold text-rose-400 tracking-widest mb-2">
                    MISSING MUST-HAVE KEYWORDS (FIX THESE)
                  </div>
                  {result.keywordGaps.mustHave?.length ? (
                    <div className="flex flex-wrap gap-1.5">
                      {result.keywordGaps.mustHave.map((kw) => (
                        <span
                          key={kw}
                          className="px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-rose-500/10 text-rose-300 border border-rose-500/30"
                        >
                          {kw}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">
                      No must-have gaps — every required keyword is covered.
                    </p>
                  )}
                </div>
                <div className="p-4 rounded-xl bg-amber-500/5 border border-amber-500/25">
                  <div className="text-[10px] font-mono font-bold text-amber-400 tracking-widest mb-2">
                    BONUS KEYWORDS (NICE TO WEAVE IN)
                  </div>
                  {result.keywordGaps.bonus?.length ? (
                    <div className="flex flex-wrap gap-1.5">
                      {result.keywordGaps.bonus.map((kw) => (
                        <span
                          key={kw}
                          className="px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-amber-500/10 text-amber-300 border border-amber-500/30"
                        >
                          {kw}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">No bonus keyword gaps detected.</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Tailored Bullet Suggestions */}
          {Array.isArray(result.recommendedBullets) && result.recommendedBullets.length > 0 && (
            <div
              className={`p-5 rounded-xl border ${
                isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
              }`}
            >
              <h3 className="text-sm font-bold mb-1 flex items-center gap-2">
                <Lightbulb className="w-4 h-4 text-amber-400" />
                Tailored Bullet Suggestions
              </h3>
              <p className="text-[11px] text-slate-400 mb-4">
                Drop these into the matching resume variant to close the keyword gap — each bullet
                maps a missing keyword to one of your real projects
              </p>
              <div className="space-y-3">
                {result.recommendedBullets.map((b, idx) => {
                  const key = `bullet-${idx}`;
                  return (
                    <div
                      key={key}
                      className={`p-4 rounded-xl border space-y-2 ${
                        isDark
                          ? 'bg-slate-950/80 border-slate-800'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                            {b.keyword}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            → project:{' '}
                            <span className="font-bold text-slate-300">{b.projectTitle}</span>
                          </span>
                          {b.resumeName && (
                            <span className="text-[10px] font-mono text-slate-500">
                              ({b.resumeName})
                            </span>
                          )}
                        </div>
                        <CopyButton
                          text={b.bullet}
                          copied={copiedKey === key}
                          onCopy={(t) => handleCopy(t, key)}
                          isDark={isDark}
                        />
                      </div>
                      <div
                        className={`px-3.5 py-2.5 rounded-lg border text-xs leading-relaxed font-mono ${
                          isDark
                            ? 'bg-slate-900 border-slate-800 text-slate-200'
                            : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        • {b.bullet}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Empty state */}
      {!result && !analyzing && !error && (
        <div
          className={`p-10 rounded-xl border border-dashed text-center ${
            isDark ? 'border-slate-800 bg-slate-900/40' : 'border-slate-300 bg-slate-50'
          }`}
        >
          <Wand2 className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <div className="text-sm font-bold">No analysis yet</div>
          <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
            Pick a tracked job (or paste a JD) above and hit{' '}
            <span className="font-mono text-indigo-400">Analyze Match (ATS)</span> — every resume
            variant gets scored, keyword gaps are surfaced, and tailored bullets are generated.
          </p>
        </div>
      )}
    </div>
  );
}
