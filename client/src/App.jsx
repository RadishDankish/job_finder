import React, { useState, useEffect, useCallback } from 'react';
import {
  LayoutDashboard,
  Kanban,
  Compass,
  Send,
  Building2,
  UserCheck,
  Plus,
  Sun,
  Moon,
  Sparkles,
  GraduationCap,
  Briefcase,
  Layers,
  Menu,
  X,
  Zap,
  FileText,
  Mail,
  Library,
  Briefcase as JobsIcon,
  Radar,
  ChevronDown,
  ClipboardCheck,
} from 'lucide-react';
import api from './api';
import { normalizeApplication } from './utils/formatters';
import DashboardView from './views/DashboardView';
import TrackerView from './views/TrackerView';
import DiscoveryView from './views/DiscoveryView';
import JobsView from './views/JobsView';
import OutreachView from './views/OutreachView';
import CompaniesView from './views/CompaniesView';
import ManualCheckView from './views/ManualCheckView';
import ProfileView from './views/ProfileView';
import ResumeStudioView from './views/ResumeStudioView';
import DigestJudgeView from './views/DigestJudgeView';
import QuestionBankView from './views/QuestionBankView';
import SmartImportModal from './components/SmartImportModal';
import ApplicationDrawer from './components/ApplicationDrawer';

const PRIMARY_NAV = [
  { id: 'jobs', label: 'Jobs', icon: JobsIcon },
  { id: 'tracker', label: 'Tracker', icon: Kanban },
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'companies', label: 'Companies', icon: Building2 },
  { id: 'manual', label: 'Manual check', icon: ClipboardCheck },
];

const TOOLS_NAV = [
  { id: 'sources', label: 'Live sources', icon: Radar },
  { id: 'outreach', label: 'Outreach', icon: Send },
  { id: 'resume', label: 'Resume studio', icon: FileText },
  { id: 'digest', label: 'Digest & eval', icon: Mail },
  { id: 'questions', label: 'Question bank', icon: Library },
  { id: 'profile', label: 'Profile', icon: UserCheck },
];

const ROLE_MODES = [
  { id: 'ALL', label: 'All' },
  { id: 'INTERNSHIP', label: 'Internships' },
  { id: 'FULL_TIME', label: 'Full-time' },
];

export default function App() {
  const [activeView, setActiveView] = useState('jobs');
  const [isDark, setIsDark] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Global Role Mode Filter Pill: 'ALL' | 'INTERNSHIP' | 'FULL_TIME'
  const [roleMode, setRoleMode] = useState('ALL');

  // Global Smart Import Modal
  const [isSmartImportOpen, setIsSmartImportOpen] = useState(false);

  // Shared Applications state
  const [applications, setApplications] = useState([]);
  const [selectedApplication, setSelectedApplication] = useState(null);
  const [drawerTab, setDrawerTab] = useState('overview');

  // Cross-view filter / outreach handoff
  const [viewFilters, setViewFilters] = useState({});
  const [outreachContext, setOutreachContext] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  // companies the agent can't read; badge shows how many are due for a manual check
  const [manualCounts, setManualCounts] = useState(null);

  useEffect(() => {
    const html = document.documentElement;
    if (isDark) {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }
  }, [isDark]);

  const loadApplications = useCallback(async () => {
    try {
      const list = await api.getApplications();
      if (Array.isArray(list)) setApplications(list);
    } catch {
      // backend unreachable: keep the empty list
    }
  }, []);

  useEffect(() => {
    api.getManualCheckCompanies().then((d) => setManualCounts(d.counts)).catch(() => {});
  }, []);

  useEffect(() => {
    loadApplications();
    api
      .getProfile()
      .then((p) => {
        if (p && p.name) setUserProfile(p);
      })
      .catch(() => {});
  }, [loadApplications]);

  const handleNavigate = (viewId, filters = {}) => {
    setViewFilters(filters);
    // the old 'discovery' job feed now lives in the clean Jobs view
    setActiveView(viewId === 'discovery' ? 'jobs' : viewId);
    setMobileNavOpen(false);
  };

  const handleApplicationCreated = (newApp) => {
    const norm = normalizeApplication(newApp);
    setApplications((prev) => {
      const exists = prev.some((a) => a._id === norm._id);
      if (exists) return prev.map((a) => (a._id === norm._id ? norm : a));
      return [norm, ...prev];
    });
  };

  const handleApplicationUpdated = (updatedApp) => {
    const norm = normalizeApplication(updatedApp);
    setApplications((prev) =>
      prev.map((a) => (a._id === norm._id ? norm : a))
    );
    if (selectedApplication && selectedApplication._id === norm._id) {
      setSelectedApplication(norm);
    }
  };

  const handleApplicationDeleted = async (appId) => {
    setApplications((prev) => prev.filter((a) => a._id !== appId));
    setSelectedApplication(null);
    api.deleteApplication(appId).catch(() => {});
  };

  const handleStageChange = async (appId, nextStage) => {
    setApplications((prev) =>
      prev.map((a) => (a._id === appId ? { ...a, stage: nextStage } : a))
    );
    api.updateApplication(appId, { stage: nextStage }).catch(() => {});
  };

  const handleOpenApplicationFromAnywhere = (item, tab = 'overview') => {
    // Find existing application by id or company, or construct one
    const found =
      applications.find(
        (a) =>
          a._id === item._id ||
          a._id === item.applicationId ||
          a.company.toLowerCase() === String(item.company || '').toLowerCase()
      ) || normalizeApplication(item);

    setSelectedApplication(found);
    setDrawerTab(tab);
  };

  const handleOpenOutreachContext = (ctx) => {
    setOutreachContext(ctx);
    setActiveView('outreach');
  };

  const internCount = applications.filter((a) => a.roleType === 'Internship').length;
  const fteCount = applications.filter((a) => a.roleType === 'Full-Time').length;

  const [toolsOpen, setToolsOpen] = useState(false);
  const inTools = TOOLS_NAV.some((t) => t.id === activeView);
  const toolsExpanded = toolsOpen || inTools;

  const NavButton = ({ item, badge }) => {
    const Icon = item.icon;
    const active = activeView === item.id;
    return (
      <button
        type="button"
        onClick={() => handleNavigate(item.id)}
        className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition ${
          active
            ? 'bg-slate-900 font-medium text-white dark:bg-slate-800'
            : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-900'
        }`}
      >
        <Icon className="h-4 w-4 shrink-0" />
        <span className="flex-1">{item.label}</span>
        {badge != null && (
          <span className={`text-xs tabular-nums ${active ? 'text-slate-300' : 'text-slate-400'}`}>{badge}</span>
        )}
      </button>
    );
  };

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-4 py-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
          <Zap className="h-4 w-4" />
        </div>
        <span className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">CareerOS</span>
      </div>

      <div className="px-3">
        <button
          type="button"
          onClick={() => setIsSmartImportOpen(true)}
          className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white transition hover:bg-indigo-500"
        >
          <Plus className="h-4 w-4" /> Add job
        </button>
      </div>

      <nav className="mt-4 flex-1 space-y-0.5 overflow-y-auto px-3">
        {PRIMARY_NAV.map((item) => (
          <NavButton
            key={item.id}
            item={item}
            badge={item.id === 'tracker' ? applications.length : item.id === 'manual' ? manualCounts?.due ?? null : null}
          />
        ))}

        <button
          type="button"
          onClick={() => setToolsOpen(!toolsExpanded)}
          className="mt-4 flex w-full cursor-pointer items-center justify-between px-2.5 py-1.5 text-xs font-medium uppercase tracking-wider text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
        >
          Tools
          <ChevronDown className={`h-3.5 w-3.5 transition ${toolsExpanded ? 'rotate-180' : ''}`} />
        </button>
        {toolsExpanded && TOOLS_NAV.map((item) => <NavButton key={item.id} item={item} />)}
      </nav>

      <div className="border-t border-slate-200 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
        <div className="truncate font-medium text-slate-700 dark:text-slate-200">
          {userProfile?.name || 'Danish Nazib Ansari'}
        </div>
        <div className="mt-0.5">
          {internCount} internship · {fteCount} full-time tracked
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950 md:block">
        {sidebar}
      </aside>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMobileNavOpen(false)} />
          <div className="absolute left-0 top-0 h-full w-60 bg-white dark:bg-slate-950">{sidebar}</div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-slate-200 bg-white/80 px-4 py-2.5 backdrop-blur dark:border-slate-800 dark:bg-slate-950/80 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(!mobileNavOpen)}
              className="cursor-pointer rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-900 md:hidden"
              aria-label="Menu"
            >
              {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-900">
              {ROLE_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setRoleMode(m.id)}
                  className={`cursor-pointer rounded-md px-3 py-1 text-sm transition ${
                    roleMode === m.id
                      ? 'bg-white font-medium text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsDark(!isDark)}
            className="cursor-pointer rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 dark:hover:bg-slate-900"
            title="Toggle theme"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 lg:p-8">
          {activeView === 'jobs' && (
            <JobsView
              roleMode={roleMode}
              isDark={isDark}
              initialFilters={viewFilters}
              onJobTracked={handleApplicationCreated}
            />
          )}

          {activeView === 'sources' && (
            <DiscoveryView
              roleMode={roleMode}
              isDark={isDark}
              initialFilters={viewFilters}
              onJobTracked={handleApplicationCreated}
              onOpenOutreachForJob={handleOpenOutreachContext}
            />
          )}

          {activeView === 'dashboard' && (
            <DashboardView
              roleMode={roleMode}
              isDark={isDark}
              onNavigate={handleNavigate}
              onOpenApplication={handleOpenApplicationFromAnywhere}
              onApplicationCreated={handleApplicationCreated}
              applications={applications}
            />
          )}

          {activeView === 'tracker' && (
            <TrackerView
              applications={applications}
              roleMode={roleMode}
              isDark={isDark}
              onSelectApplication={(app, tab = 'overview') => {
                setSelectedApplication(app);
                setDrawerTab(tab);
              }}
              onStageChange={handleStageChange}
              onOpenSmartImport={() => setIsSmartImportOpen(true)}
            />
          )}

          {activeView === 'outreach' && (
            <OutreachView
              roleMode={roleMode}
              isDark={isDark}
              initialContext={outreachContext}
              userProfile={userProfile}
            />
          )}

          {activeView === 'companies' && (
            <CompaniesView
              isDark={isDark}
              initialFilters={viewFilters}
              onOpenOutreachForCompany={handleOpenOutreachContext}
              onBrowseCompanyJobs={(band) =>
                handleNavigate('discovery', { ctcBand: band })
              }
            />
          )}

          {activeView === 'manual' && (
            <ManualCheckView isDark={isDark} onCountsChange={setManualCounts} />
          )}

          {activeView === 'resume' && (
            <ResumeStudioView
              isDark={isDark}
              roleMode={roleMode}
              applications={applications}
              userProfile={userProfile}
              onApplicationCreated={handleApplicationCreated}
              onNavigate={handleNavigate}
            />
          )}

          {activeView === 'digest' && (
            <DigestJudgeView
              isDark={isDark}
              roleMode={roleMode}
              applications={applications}
              userProfile={userProfile}
              onApplicationCreated={handleApplicationCreated}
              onNavigate={handleNavigate}
            />
          )}

          {activeView === 'questions' && (
            <QuestionBankView isDark={isDark} roleMode={roleMode} />
          )}

          {activeView === 'profile' && (
            <ProfileView
              isDark={isDark}
              profileData={userProfile}
              onProfileUpdated={(updated) => setUserProfile(updated)}
            />
          )}
        </main>
      </div>

      {/* Global Smart URL & Raw JD Text Importer Modal */}
      <SmartImportModal
        isOpen={isSmartImportOpen}
        onClose={() => setIsSmartImportOpen(false)}
        onImported={(savedApp) => {
          handleApplicationCreated(savedApp);
        }}
        isDark={isDark}
        profileSkills={userProfile?.skills}
      />

      {/* Deep Application Drawer / Modal */}
      <ApplicationDrawer
        application={selectedApplication}
        isOpen={Boolean(selectedApplication)}
        onClose={() => setSelectedApplication(null)}
        onUpdate={handleApplicationUpdated}
        onDelete={handleApplicationDeleted}
        isDark={isDark}
        initialTab={drawerTab}
        userUniversity={userProfile?.university || ''}
        userProfile={userProfile}
      />
    </div>
  );
}
