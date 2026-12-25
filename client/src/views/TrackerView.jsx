import React, { useState, useEffect } from 'react';
import {
  LayoutGrid,
  Table as TableIcon,
  Search,
  Filter,
  Plus,
  Clock,
  Users,
  Code2,
  ExternalLink,
  ChevronRight,
  GraduationCap,
  Briefcase,
  Sparkles,
  IndianRupee,
  ArrowUpRight,
  FileSpreadsheet,
  FileText,
} from 'lucide-react';
import {
  STAGES,
  CTC_BANDS,
  formatCompBadge,
  getRoleTypeStyles,
  getCtcBandStyles,
  getMatchBadgeStyles,
} from '../utils/formatters';
import api from '../api';

export default function TrackerView({
  applications = [],
  roleMode = 'ALL',
  isDark = true,
  onSelectApplication,
  onStageChange,
  onOpenSmartImport,
}) {
  const [viewMode, setViewMode] = useState('kanban'); // 'kanban' | 'table'
  const [roleFilter, setRoleFilter] = useState('All');
  const [ctcFilter, setCtcFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Sync local role filter when global roleMode pill changes
  useEffect(() => {
    if (roleMode === 'INTERNSHIP') setRoleFilter('Internship');
    else if (roleMode === 'FULL_TIME') setRoleFilter('Full-Time');
    else setRoleFilter('All');
  }, [roleMode]);

  const filteredApps = applications.filter((app) => {
    if (roleFilter !== 'All' && app.roleType !== roleFilter) return false;
    if (ctcFilter !== 'All' && app.ctcBand !== ctcFilter) return false;
    if (priorityFilter !== 'All' && app.priority !== priorityFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const hay = `${app.company} ${app.title} ${(app.matchedSkills || []).join(' ')} ${app.location}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const stageColorMap = {
    Wishlist: 'border-t-slate-500',
    'Referral Pending': 'border-t-purple-500',
    Applied: 'border-t-indigo-500',
    'Online Assessment': 'border-t-amber-500',
    Interviewing: 'border-t-sky-500',
    Offer: 'border-t-emerald-500',
    Rejected: 'border-t-rose-500',
    Ghosted: 'border-t-slate-700',
  };

  return (
    <div className="space-y-5">
      {/* Header & View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            Tracker
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Click a card to see details, log rounds and plan outreach
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Kanban vs Table Switcher */}
          <div
            className={`inline-flex p-1 rounded-xl border ${
              isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-100 border-slate-200'
            }`}
          >
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                viewMode === 'kanban'
                  ? 'bg-indigo-600 text-white shadow'
                  : isDark
                  ? 'text-slate-400 hover:text-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Kanban Board
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-indigo-600 text-white shadow'
                  : isDark
                  ? 'text-slate-400 hover:text-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" />
              High-Density Table
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenSmartImport}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-indigo-600/20 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            + Track New Application
          </button>

          {/* Pipeline Export buttons — honor the CURRENT active filters */}
          <button
            type="button"
            onClick={() =>
              window.open(
                api.buildExportUrl({
                  format: 'excel',
                  roleType: roleFilter,
                  stage: 'All',
                  ctcBand: ctcFilter,
                  priority: priorityFilter,
                  search: searchQuery,
                }),
                '_blank'
              )
            }
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-emerald-600/20 transition-all cursor-pointer"
            title="Export the filtered pipeline to Excel (.xlsx)"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() =>
              window.open(
                api.buildExportUrl({
                  format: 'csv',
                  roleType: roleFilter,
                  stage: 'All',
                  ctcBand: ctcFilter,
                  priority: priorityFilter,
                  search: searchQuery,
                }),
                '_blank'
              )
            }
            className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              isDark
                ? 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800 hover:border-slate-600'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
            title="Export the filtered pipeline to CSV"
          >
            <FileText className="w-4 h-4" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div
        className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
          isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
        }`}
      >
        <div className="flex flex-wrap items-center gap-3 flex-1">
          {/* Search Input */}
          <div className="relative min-w-[220px] flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search company, role, skill..."
              className={`w-full pl-9 pr-3 py-1.5 rounded-xl border text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                isDark
                  ? 'bg-slate-950 border-slate-800 text-slate-100 placeholder-slate-500'
                  : 'bg-slate-50 border-slate-300 text-slate-900'
              }`}
            />
          </div>

          {/* Role Type Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-400">Role:</span>
            {['All', 'Internship', 'Full-Time'].map((rt) => (
              <button
                key={rt}
                type="button"
                onClick={() => setRoleFilter(rt)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                  roleFilter === rt
                    ? 'bg-indigo-600 text-white border-indigo-500'
                    : isDark
                    ? 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                    : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}
              >
                {rt}
              </button>
            ))}
          </div>

          {/* CTC Band Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-400">CTC Band:</span>
            {['All', ...CTC_BANDS].map((band) => (
              <button
                key={band}
                type="button"
                onClick={() => setCtcFilter(band)}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono font-semibold border transition-all cursor-pointer ${
                  ctcFilter === band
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

          {/* Priority Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-400">Priority:</span>
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className={`px-2.5 py-1 rounded-lg border text-xs font-semibold ${
                isDark
                  ? 'bg-slate-950 border-slate-800 text-slate-200'
                  : 'bg-slate-50 border-slate-300 text-slate-800'
              }`}
            >
              <option value="All">All Priorities</option>
              <option value="Dream">Dream Tier</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
            </select>
          </div>
        </div>

        <div className="text-xs font-mono text-slate-400">
          Showing <span className="font-bold text-indigo-400">{filteredApps.length}</span> of{' '}
          {applications.length} tracked roles
        </div>
      </div>

      {/* KANBAN BOARD VIEW */}
      {viewMode === 'kanban' ? (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {STAGES.map((stage) => {
            const stageApps = filteredApps.filter((a) => a.stage === stage);
            return (
              <div
                key={stage}
                className={`w-80 shrink-0 rounded-xl border border-t-4 flex flex-col max-h-[75vh] ${
                  stageColorMap[stage] || 'border-t-indigo-500'
                } ${
                  isDark
                    ? 'bg-slate-900/75 border-slate-800'
                    : 'bg-slate-100/80 border-slate-200'
                }`}
              >
                {/* Column Header */}
                <div className="px-4 py-3 border-b border-slate-800/60 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold tracking-tight">{stage}</span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-mono font-bold ${
                      isDark ? 'bg-slate-800 text-slate-300' : 'bg-white text-slate-700'
                    }`}
                  >
                    {stageApps.length}
                  </span>
                </div>

                {/* Cards Stack */}
                <div className="p-3 space-y-3 overflow-y-auto flex-1">
                  {stageApps.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-800/60 rounded-xl">
                      No roles in {stage}
                    </div>
                  ) : (
                    stageApps.map((app) => {
                      const compLabel = formatCompBadge(app);
                      const hasOA =
                        app.stage === 'Online Assessment' ||
                        Boolean(app.oaDeadline) ||
                        (app.rounds || []).length > 0;
                      const refContact = (app.contacts || [])[0];

                      return (
                        <div
                          key={app._id}
                          onClick={() => onSelectApplication && onSelectApplication(app, 'overview')}
                          className={`p-3.5 rounded-xl border cursor-pointer transition-all  space-y-2.5 ${
                            isDark
                              ? 'bg-slate-950/90 border-slate-800 hover:border-indigo-500/50 shadow-md'
                              : 'bg-white border-slate-200 hover:border-indigo-400 shadow-sm'
                          }`}
                        >
                          {/* Top Badges Row */}
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold border ${getRoleTypeStyles(
                                  app.roleType,
                                  isDark
                                )}`}
                              >
                                {app.roleType}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${getCtcBandStyles(
                                  app.ctcBand,
                                  isDark
                                )}`}
                              >
                                {compLabel}
                              </span>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${getMatchBadgeStyles(
                                app.matchScore,
                                isDark
                              )}`}
                            >
                              {app.matchScore}% Match
                            </span>
                          </div>

                          {/* Company & Role Title */}
                          <div>
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-indigo-400">
                                {app.company}
                              </span>
                              {app.priority === 'Dream' && (
                                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                  ★ Dream
                                </span>
                              )}
                            </div>
                            <h4 className="text-sm font-bold leading-snug mt-0.5">
                              {app.title}
                            </h4>
                            <p className="text-[11px] text-slate-400 mt-0.5">{app.location}</p>
                          </div>

                          {/* Matched Skills Pills */}
                          {Array.isArray(app.matchedSkills) && app.matchedSkills.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {app.matchedSkills.slice(0, 3).map((sk) => (
                                <span
                                  key={sk}
                                  className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-emerald-500/10 text-emerald-300 border border-emerald-500/20"
                                >
                                  ✓ {sk}
                                </span>
                              ))}
                              {app.matchedSkills.length > 3 && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono text-slate-400">
                                  +{app.matchedSkills.length - 3}
                                </span>
                              )}
                            </div>
                          )}

                          {/* OA / Follow-up / Referral Badges */}
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            {hasOA && (
                              <span
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectApplication && onSelectApplication(app, 'rounds');
                                }}
                                className="px-2 py-0.5 rounded text-[10px] font-mono bg-rose-500/15 text-rose-300 border border-rose-500/30 flex items-center gap-1 hover:bg-rose-500/25"
                              >
                                <Code2 className="w-3 h-3" />
                                {app.rounds?.length
                                  ? `${app.rounds.length} Round(s)`
                                  : 'OA Pending'}
                              </span>
                            )}
                            {refContact ? (
                              <span
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectApplication && onSelectApplication(app, 'outreach');
                                }}
                                className="px-2 py-0.5 rounded text-[10px] font-mono bg-purple-500/15 text-purple-300 border border-purple-500/30 flex items-center gap-1 hover:bg-purple-500/25"
                              >
                                <Users className="w-3 h-3" />
                                {refContact.name.split(' ')[0]} ({refContact.status})
                              </span>
                            ) : (
                              <span
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectApplication && onSelectApplication(app, 'outreach');
                                }}
                                className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-800 text-slate-300 hover:text-indigo-300 flex items-center gap-1"
                              >
                                <Users className="w-3 h-3" /> Find Referral
                              </span>
                            )}
                          </div>

                          {/* Quick Stage Move Dropdown */}
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="pt-2 border-t border-slate-800/60 flex items-center justify-between gap-2"
                          >
                            <span className="text-[10px] text-slate-500 font-mono">Move Stage:</span>
                            <select
                              value={app.stage}
                              onChange={(e) =>
                                onStageChange && onStageChange(app._id, e.target.value)
                              }
                              className={`px-2 py-1 rounded-lg border text-[11px] font-semibold ${
                                isDark
                                  ? 'bg-slate-900 border-slate-800 text-slate-200'
                                  : 'bg-slate-50 border-slate-300 text-slate-800'
                              }`}
                            >
                              {STAGES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* HIGH-DENSITY TABLE VIEW */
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
                  <th className="py-3.5 px-4">Company & Role</th>
                  <th className="py-3.5 px-3">Role Mode</th>
                  <th className="py-3.5 px-3">Stipend / CTC</th>
                  <th className="py-3.5 px-3">Match %</th>
                  <th className="py-3.5 px-3">Pipeline Stage</th>
                  <th className="py-3.5 px-3">Rounds / OA</th>
                  <th className="py-3.5 px-3">Referrals</th>
                  <th className="py-3.5 px-4 text-right">Deep Drawer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs">
                {filteredApps.map((app) => (
                  <tr
                    key={app._id}
                    onClick={() => onSelectApplication && onSelectApplication(app, 'overview')}
                    className={`cursor-pointer transition-colors ${
                      isDark ? 'hover:bg-slate-800/50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-sm">
                        {app.company}{' '}
                        {app.priority === 'Dream' && (
                          <span className="text-[10px] font-mono text-amber-400">★ Dream</span>
                        )}
                      </div>
                      <div className="text-slate-400">{app.title}</div>
                    </td>
                    <td className="py-3.5 px-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-[11px] font-semibold border ${getRoleTypeStyles(
                          app.roleType,
                          isDark
                        )}`}
                      >
                        {app.roleType}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 font-mono font-bold">
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-[11px] border ${getCtcBandStyles(
                          app.ctcBand,
                          isDark
                        )}`}
                      >
                        {formatCompBadge(app)}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 font-mono font-bold">
                      <span
                        className={`px-2 py-0.5 rounded-md border ${getMatchBadgeStyles(
                          app.matchScore,
                          isDark
                        )}`}
                      >
                        {app.matchScore}%
                      </span>
                    </td>
                    <td
                      className="py-3.5 px-3"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <select
                        value={app.stage}
                        onChange={(e) =>
                          onStageChange && onStageChange(app._id, e.target.value)
                        }
                        className={`px-2.5 py-1 rounded-lg border text-xs font-bold ${
                          isDark
                            ? 'bg-slate-950 border-slate-800 text-indigo-300'
                            : 'bg-white border-slate-300 text-indigo-700'
                        }`}
                      >
                        {STAGES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3.5 px-3 font-mono">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectApplication && onSelectApplication(app, 'rounds');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-indigo-500/10 text-indigo-300 hover:bg-indigo-500/20 text-xs font-semibold cursor-pointer"
                      >
                        {app.rounds?.length || 0} Logged
                      </button>
                    </td>
                    <td className="py-3.5 px-3">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectApplication && onSelectApplication(app, 'outreach');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-purple-500/10 text-purple-300 hover:bg-purple-500/20 text-xs font-semibold cursor-pointer"
                      >
                        {app.contacts?.length
                          ? `${app.contacts.length} Contact(s)`
                          : '+ X-Ray & Refer'}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          onSelectApplication && onSelectApplication(app, 'overview')
                        }
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        Open <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
