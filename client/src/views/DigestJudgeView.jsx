import React, { useState, useEffect, useCallback } from 'react';
import {
  Mail,
  MailCheck,
  RefreshCw,
  Send,
  Maximize2,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Gauge,
  Inbox,
  ExternalLink,
} from 'lucide-react';
import api from '../api';

const metricColor = (value) => {
  const num = Number(value);
  if (num >= 0.8) return 'text-emerald-400';
  if (num >= 0.6) return 'text-amber-400';
  return 'text-rose-400';
};

const metricChip = (value) => {
  const num = Number(value);
  if (num >= 0.8)
    return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
  if (num >= 0.6) return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
  return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
};

const MATRIX_CHIPS = [
  { key: 'tp', label: 'TP', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  { key: 'fp', label: 'FP', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
  { key: 'tn', label: 'TN', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  { key: 'fn', label: 'FN', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
];

export default function DigestJudgeView({
  isDark = true,
  roleMode = 'ALL',
  applications = [],
  userProfile = null,
  onApplicationCreated,
  onNavigate,
}) {
  // Section A — Digest
  const [digest, setDigest] = useState(null);
  const [digestLoading, setDigestLoading] = useState(true);
  const [digestError, setDigestError] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendToast, setSendToast] = useState(null);

  // Section B — Judge
  const [judgeData, setJudgeData] = useState(null);
  const [judgeLoading, setJudgeLoading] = useState(true);
  const [judgeError, setJudgeError] = useState(null);

  const loadDigest = useCallback(async () => {
    setDigestLoading(true);
    setDigestError(null);
    try {
      const data = await api.getDigestPreview();
      setDigest(data || null);
    } catch (err) {
      setDigestError(
        err?.response?.data?.error ||
          err?.response?.data?.message ||
          err?.message ||
          'Could not load digest preview. Is the backend running on port 5000?'
      );
    } finally {
      setDigestLoading(false);
    }
  }, []);

  const loadJudge = useCallback(async () => {
    setJudgeLoading(true);
    setJudgeError(null);
    try {
      const data = await api.getJudgeMetrics();
      if (data?.error && !data.metrics) {
        setJudgeError(data.error);
      } else {
        setJudgeData(data || null);
      }
    } catch (err) {
      setJudgeError(
        err?.response?.data?.error ||
          err?.response?.data?.message ||
          err?.message ||
          'Could not load judge metrics. Is the backend running on port 5000?'
      );
    } finally {
      setJudgeLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDigest();
    loadJudge();
  }, [loadDigest, loadJudge]);

  const handleGenerate = async () => {
    setGenerating(true);
    setSendToast(null);
    try {
      const data = await api.generateDigest();
      if (data) setDigest(data);
    } catch (err) {
      setSendToast({
        type: 'error',
        message:
          err?.response?.data?.error ||
          err?.message ||
          'Digest generation failed. Is the backend running on port 5000?',
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleSend = async () => {
    setSending(true);
    setSendToast(null);
    try {
      const data = await api.sendDigest();
      setSendToast({
        type: 'success',
        message: data?.message || 'Email digest dispatched successfully.',
      });
    } catch (err) {
      setSendToast({
        type: 'error',
        message:
          err?.response?.data?.error ||
          err?.message ||
          'Digest send failed. Is the backend running on port 5000?',
      });
    } finally {
      setSending(false);
    }
  };

  const handleOpenFullscreen = () => {
    if (!digest?.html) return;
    const blob = new Blob([digest.html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const metrics = judgeData?.metrics || null;
  const cases = Array.isArray(judgeData?.cases) ? judgeData.cases : [];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
          Digest & evaluation
        </h1>
        <p className="text-xs text-slate-400 mt-0.5">Preview your daily email and check how well matching performs</p>
      </div>

      {/* ============ SECTION A — DAILY EMAIL DIGEST PREVIEW ============ */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold flex items-center gap-2">
            <MailCheck className="w-5 h-5 text-emerald-400" />
            Daily Email Digest Preview
          </h2>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-indigo-600/20 disabled:opacity-50 cursor-pointer"
            >
              {generating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              Regenerate Fresh Digest
            </button>
            <button
              type="button"
              onClick={handleSend}
              disabled={sending || !digest?.exists}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-emerald-600/20 disabled:opacity-50 cursor-pointer"
            >
              {sending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              Send Email Digest
            </button>
            <button
              type="button"
              onClick={handleOpenFullscreen}
              disabled={!digest?.exists}
              className={`px-4 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer ${
                isDark
                  ? 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Maximize2 className="w-3.5 h-3.5" />
              Open Fullscreen
            </button>
          </div>
        </div>

        {/* Send toast */}
        {sendToast && (
          <div
            className={`flex items-start gap-2.5 p-3.5 rounded-xl border text-xs ${
              sendToast.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            {sendToast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{sendToast.message}</span>
            <button
              type="button"
              onClick={() => setSendToast(null)}
              className="ml-auto opacity-60 hover:opacity-100 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Digest card */}
        {digestLoading ? (
          <div
            className={`p-5 rounded-xl border  ${
              isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-100 border-slate-200'
            }`}
          >
            <div className="h-4 w-1/3 bg-slate-700/60 rounded mb-3" />
            <div className="h-[560px] rounded-xl bg-slate-800/40" />
          </div>
        ) : digestError ? (
          <div className="p-5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 space-y-1.5">
            <div className="font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" /> Digest preview unavailable
            </div>
            <div className="opacity-90">{digestError}</div>
          </div>
        ) : digest?.exists && digest?.html ? (
          <div
            className={`p-5 rounded-xl border space-y-4 ${
              isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            {/* Card header: source badge + generated date + stats chips */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className={`px-3 py-1 rounded-full text-[10px] font-mono font-bold border ${
                    digest.source === 'python'
                      ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                      : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  }`}
                >
                  {digest.source === 'python' ? 'PYTHON PIPELINE DIGEST' : 'LIVE MONGODB DIGEST'}
                </span>
                {digest.generatedAt && (
                  <span className="text-[11px] font-mono text-slate-400">
                    Generated: {new Date(digest.generatedAt).toLocaleString()}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {digest.stats?.jobsInDigest !== undefined && (
                  <span className="px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold bg-slate-800 text-slate-300 border border-slate-700">
                    {digest.stats.jobsInDigest} Jobs
                  </span>
                )}
                {digest.stats?.highMatches !== undefined && (
                  <span className="px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    {digest.stats.highMatches} High-Match
                  </span>
                )}
                {digest.stats?.internships !== undefined && (
                  <span className="px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold bg-purple-500/15 text-purple-300 border border-purple-500/30">
                    {digest.stats.internships} Internships
                  </span>
                )}
                {digest.stats?.fullTime !== undefined && (
                  <span className="px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold bg-sky-500/15 text-sky-300 border border-sky-500/30">
                    {digest.stats.fullTime} Full-Time
                  </span>
                )}
              </div>
            </div>

            {/* Sandboxed iframe render of the digest HTML */}
            <iframe
              title="digest"
              sandbox=""
              srcDoc={digest.html}
              className={`w-full h-[560px] rounded-xl border ${
                isDark ? 'border-slate-800 bg-white' : 'border-slate-200 bg-white'
              }`}
            />
          </div>
        ) : (
          /* No digest yet — empty state */
          <div
            className={`p-10 rounded-xl border border-dashed text-center ${
              isDark ? 'border-slate-800 bg-slate-900/40' : 'border-slate-300 bg-slate-50'
            }`}
          >
            <Inbox className="w-10 h-10 text-slate-600 mx-auto mb-3" />
            <div className="text-sm font-bold">No digest generated yet</div>
            <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
              Hit <span className="font-mono text-indigo-400">Regenerate Fresh Digest</span> to build
              today's high-match job email from your discovery pipeline, then send it to your inbox.
            </p>
          </div>
        )}
      </section>

      {/* ============ SECTION B — JUDGE EVALUATION SUITE ============ */}
      <section className="space-y-4">
        <h2 className="text-base font-bold flex items-center gap-2">
          <Gauge className="w-5 h-5 text-purple-400" />
          Judge Evaluation Suite — Relevance Classification Metrics
        </h2>

        {judgeLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className={`p-5 rounded-xl border  ${
                  isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-100 border-slate-200'
                }`}
              >
                <div className="h-3 w-1/3 bg-slate-700/60 rounded mb-3" />
                <div className="h-8 w-1/2 bg-slate-700/60 rounded" />
              </div>
            ))}
          </div>
        ) : judgeError ? (
          <div className="p-5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 space-y-1.5">
            <div className="font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" /> Judge metrics unavailable
            </div>
            <div className="opacity-90">{judgeError}</div>
          </div>
        ) : !metrics ? (
          <div
            className={`p-10 rounded-xl border border-dashed text-center ${
              isDark ? 'border-slate-800 bg-slate-900/40' : 'border-slate-300 bg-slate-50'
            }`}
          >
            <Gauge className="w-10 h-10 text-slate-600 mx-auto mb-3" />
            <div className="text-sm font-bold">No judge evaluation available yet</div>
            <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
              {judgeError ||
                'Run the judge eval suite on labeled cases to produce precision / recall / F1 metrics.'}
            </p>
          </div>
        ) : (
          <>
            {/* Metric cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { key: 'precision', label: 'Precision' },
                { key: 'recall', label: 'Recall' },
                { key: 'f1', label: 'F1 Score' },
                { key: 'accuracy', label: 'Accuracy' },
              ].map(({ key, label }) => (
                <div
                  key={key}
                  className={`p-5 rounded-xl border space-y-2 ${
                    isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
                  }`}
                >
                  <div className="text-[10px] font-mono font-bold text-slate-400 tracking-widest">
                    {label.toUpperCase()}
                  </div>
                  <div className={`font-mono font-semibold text-3xl ${metricColor(metrics[key])}`}>
                    {metrics[key] !== undefined && metrics[key] !== null
                      ? metrics[key].toFixed(2)
                      : '—'}
                  </div>
                  <span
                    className={`inline-block px-2 py-0.5 rounded text-[9px] font-mono font-bold border ${metricChip(
                      metrics[key]
                    )}`}
                  >
                    {metrics[key] >= 0.8 ? 'STRONG' : metrics[key] >= 0.6 ? 'MODERATE' : 'WEAK'}
                  </span>
                </div>
              ))}
            </div>

            {/* Confusion matrix chips */}
            <div
              className={`p-4 rounded-xl border flex flex-wrap items-center gap-3 ${
                isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
              }`}
            >
              <span className="text-[10px] font-mono font-bold text-slate-400 tracking-widest">
                CONFUSION MATRIX
              </span>
              {MATRIX_CHIPS.map(({ key, label, cls }) => (
                <span
                  key={key}
                  className={`px-3 py-1 rounded-lg text-[11px] font-mono font-bold border ${cls}`}
                >
                  {label}: {metrics[key] ?? 0}
                </span>
              ))}
              <span className="px-3 py-1 rounded-lg text-[11px] font-mono font-bold bg-slate-800 text-slate-300 border border-slate-700">
                Total Cases: {metrics.totalCases ?? cases.length}
              </span>
            </div>

            {/* Per-case table */}
            {cases.length > 0 && (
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
                        <th className="py-3 px-4">Company</th>
                        <th className="py-3 px-3">Title</th>
                        <th className="py-3 px-3">Actual</th>
                        <th className="py-3 px-3">Predicted</th>
                        <th className="py-3 px-3">Correct</th>
                        <th className="py-3 px-4">Explanation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 text-xs">
                      {cases.map((c, idx) => {
                        const actualCls =
                          String(c.actual).toUpperCase() === 'RELEVANT'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-slate-800 text-slate-300 border-slate-700';
                        const predictedCls =
                          String(c.predicted).toUpperCase() === 'RELEVANT'
                            ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                            : 'bg-slate-800 text-slate-300 border-slate-700';
                        return (
                          <tr
                            key={idx}
                            className={`transition-colors ${
                              isDark ? 'hover:bg-slate-800/50' : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="py-3 px-4 font-bold text-indigo-400">{c.company}</td>
                            <td className="py-3 px-3">{c.title}</td>
                            <td className="py-3 px-3">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${actualCls}`}
                              >
                                {c.actual}
                              </span>
                            </td>
                            <td className="py-3 px-3">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${predictedCls}`}
                              >
                                {c.predicted}
                              </span>
                            </td>
                            <td className="py-3 px-3">
                              {c.correct ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                              ) : (
                                <XCircle className="w-4 h-4 text-rose-400" />
                              )}
                            </td>
                            <td className="py-3 px-4 text-[11px] text-slate-400 max-w-md">
                              {c.explanation}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
