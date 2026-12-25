import React, { useState, useEffect, useRef } from 'react';
import { Scissors, Copy, Check, Loader2, AlertTriangle, MousePointer2 } from 'lucide-react';
import api from '../api';

const INSTRUCTIONS = [
  'Drag the "＋ Clip to CareerOS" button below onto your bookmarks bar (Chrome / Edge: press Ctrl+Shift+B to show it).',
  'Open any job posting — LinkedIn, Greenhouse, Lever, Workday, or a campus / company portal.',
  'Select the JD text with your mouse, then click "Clip to CareerOS" in your bookmarks bar — it lands in your CareerOS tracker instantly.',
];

export default function BookmarkletCard({ isDark = true, onApplicationCreated }) {
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const clipAnchorRef = useRef(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getBookmarklet();
      setCode(data?.code || '');
    } catch (err) {
      setError(
        err?.response?.data?.error ||
          err?.message ||
          'Could not load the bookmarklet script. Is the backend running on port 5000?'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (expanded && !code && !error) load();
  }, [expanded]); // eslint-disable-line react-hooks/exhaustive-deps

  // React blocks javascript: URLs supplied via JSX href, so bind the real
  // bookmarklet href imperatively on the DOM node once the code is loaded.
  useEffect(() => {
    if (clipAnchorRef.current && code) {
      clipAnchorRef.current.setAttribute('href', code);
    }
  }, [code]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard may be blocked — the draggable anchor is the primary flow
    }
  };

  return (
    <div
      className={`p-5 rounded-xl border space-y-4 ${
 isDark
 ? ' border-purple-500/30'
 : 'bg-purple-50/40 border-purple-200 shadow-sm'
 }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-500/20 border border-purple-500/40 flex items-center justify-center text-purple-300">
            <Scissors className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold">Instant Clipper Bookmarklet</h2>
            <p className="text-[11px] text-slate-400">
              One-click clip any job posting from any website straight into your CareerOS tracker
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
            isDark
              ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
              : 'bg-white border-slate-300 text-slate-700'
          }`}
        >
          {expanded ? 'Collapse' : 'Expand'}
        </button>
      </div>

      {expanded && (
        <div className="space-y-4">
          {loading ? (
            <div className="flex items-center gap-2 text-xs text-slate-400 py-3">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading bookmarklet script...
            </div>
          ) : error ? (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          ) : (
            <>
              {/* Draggable bookmarklet anchor + copy fallback */}
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2">
                  <MousePointer2 className="w-4 h-4 text-purple-400" />
                  <span className="text-[11px] font-bold text-slate-300">
                    Drag me → bookmarks bar:
                  </span>
                </div>
                <a
                  ref={clipAnchorRef}
                  href="#"
                  onClick={(e) => e.preventDefault()}
                  draggable
                  className="bg-indigo-600 hover:bg-indigo-500 cursor-grab active:cursor-grabbing select-none px-5 py-2.5 rounded-xl text-white text-sm font-semibold shadow-sm shadow-purple-600/25 inline-flex items-center gap-2 ring-2 ring-purple-500/30"
                  title="Drag this button to your browser bookmarks bar"
                >
                  ＋ Clip to CareerOS
                </a>
                <button
                  type="button"
                  onClick={handleCopy}
                  className={`px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                    copied
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : isDark
                      ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                      : 'bg-white border-slate-300 text-slate-700'
                  }`}
                  title="Copy the raw bookmarklet code (paste it as a bookmark URL as a fallback)"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy Bookmarklet Code'}
                </button>
              </div>

              {/* Numbered instructions */}
              <ol className="space-y-2">
                {INSTRUCTIONS.map((step, idx) => (
                  <li
                    key={idx}
                    className={`flex items-start gap-2.5 p-3 rounded-xl border text-xs ${
                      isDark
                        ? 'bg-slate-950/70 border-slate-800 text-slate-300'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    <span className="shrink-0 w-5 h-5 rounded-full bg-purple-600 text-white text-[10px] font-bold flex items-center justify-center">
                      {idx + 1}
                    </span>
                    <span className="leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>

              <p className="text-[11px] font-mono text-amber-300/80 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Note: the clipped job is saved via the CareerOS API — make sure the Express server is
                running at <span className="font-bold">localhost:5000</span>.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
