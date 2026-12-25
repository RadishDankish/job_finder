import React, { useState, useEffect } from 'react';
import {
  User,
  Sparkles,
  Plus,
  X,
  Save,
  RefreshCw,
  CheckCircle2,
  GraduationCap,
  Code2,
  FileText,
  Target,
  FolderGit2,
  Loader2,
  Trash2,
} from 'lucide-react';
import api from '../api';

// Shown only until the saved profile loads.
const EMPTY_PROFILE = {
  name: '',
  university: '',
  graduationYear: '',
  cgpa: '',
  minTargetCtcLpa: 0,
  minTargetStipendINR: 0,
  targetRoles: [],
  targetLocations: [],
  skills: [],
  projects: [],
  resumeVariants: [],
  dailyGoals: {},
};

export default function ProfileView({
  isDark = true,
  profileData,
  onProfileUpdated,
}) {
  const [profile, setProfile] = useState(profileData || EMPTY_PROFILE);
  const [newSkill, setNewSkill] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [newProject, setNewProject] = useState({
    name: '',
    techStack: '',
    impact: '',
  });
  const [newResume, setNewResume] = useState({
    label: '',
    fileName: '',
    targetFor: '',
  });

  const [saving, setSaving] = useState(false);
  const [rescoring, setRescoring] = useState(false);
  const [statusBanner, setStatusBanner] = useState(null);
  const [loaded, setLoaded] = useState(Boolean(profileData));

  useEffect(() => {
    api
      .getProfile()
      .then((res) => {
        if (!res?.name) return;
        setProfile({ ...EMPTY_PROFILE, ...res });
        setLoaded(true);
        if (onProfileUpdated) onProfileUpdated(res);
      })
      .catch(() =>
        setStatusBanner({ type: 'error', text: 'Could not load your profile. Is the server running?' })
      );
  }, []);

  const handleSaveProfile = async (e) => {
    if (e) e.preventDefault();
    setSaving(true);
    setStatusBanner(null);
    try {
      const updated = await api.updateProfile(profile);
      setProfile({ ...EMPTY_PROFILE, ...updated });
      if (onProfileUpdated) onProfileUpdated(updated);
      setStatusBanner({
        type: 'success',
        text: 'Profile saved. Use "Re-Score All Jobs" to apply skill changes to the job list.',
      });
    } catch {
      setStatusBanner({ type: 'error', text: 'Not saved: the server did not accept the change. Try again.' });
    } finally {
      setSaving(false);
    }
  };

  const handleRescoreAllJobs = async () => {
    setRescoring(true);
    setStatusBanner(null);
    try {
      // Save first so the server scores with the skills on screen
      await api.updateProfile(profile);
      const res = await api.rescoreAllJobs();
      setStatusBanner({
        type: 'success',
        text: `Re-scored ${res.rescoredJobs} jobs against your ${profile.skills.length} skills: ${res.breakdown.HIGH} high, ${res.breakdown.MEDIUM} medium, ${res.breakdown.LOW} low.${
          res.removedJobs ? ` Removed ${res.removedJobs} that no longer fit your preferences.` : ''
        }`,
      });
    } catch {
      setStatusBanner({ type: 'error', text: 'Re-scoring failed. Check that the server is running and try again.' });
    } finally {
      setRescoring(false);
    }
  };

  const addSkill = () => {
    const clean = newSkill.trim();
    if (!clean) return;
    if (!profile.skills.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setProfile({ ...profile, skills: [...profile.skills, clean] });
    }
    setNewSkill('');
  };

  const removeSkill = (sk) => {
    setProfile({
      ...profile,
      skills: profile.skills.filter((s) => s !== sk),
    });
  };

  const addProject = () => {
    if (!newProject.name.trim()) return;
    setProfile({
      ...profile,
      projects: [
        ...(profile.projects || []),
        { id: `proj-${Date.now()}`, ...newProject },
      ],
    });
    setNewProject({ name: '', techStack: '', impact: '' });
  };

  const addResumeVariant = () => {
    if (!newResume.label.trim()) return;
    setProfile({
      ...profile,
      resumeVariants: [
        ...(profile.resumeVariants || []),
        { id: `res-${Date.now()}`, ...newResume },
      ],
    });
    setNewResume({ label: '', fileName: '', targetFor: '' });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            Profile
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">Your skills, projects and resume variants that drive job matching</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleRescoreAllJobs}
            disabled={rescoring || !loaded}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-2 shadow-sm shadow-indigo-600/20 disabled:opacity-50 cursor-pointer"
          >
            {rescoring ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            Re-Score All Jobs Against Profile
          </button>

          <button
            type="button"
            onClick={handleSaveProfile}
            disabled={saving || !loaded}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-2 shadow-sm shadow-emerald-600/20 disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Master Profile'}
          </button>
        </div>
      </div>

      {statusBanner && (
        <div
          role="status"
          className={`p-4 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            statusBanner.type === 'error'
              ? 'bg-rose-500/10 border-rose-500/30 text-rose-500 dark:text-rose-300'
              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-300'
          }`}
        >
          {statusBanner.type === 'error' ? (
            <X className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          {statusBanner.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Identity, Academic Info & Daily Goals (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          {/* Card 1: Candidate Identity */}
          <div
            className={`p-5 rounded-xl border space-y-4 ${
              isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            <h2 className="text-sm font-bold flex items-center gap-2">
              <User className="w-4 h-4 text-indigo-400" />
              Candidate Identity & Academic Profile
            </h2>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  value={profile.name}
                  onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                  className={`w-full px-3.5 py-2 rounded-xl border text-xs font-bold ${
                    isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  University / Institution
                </label>
                <input
                  type="text"
                  value={profile.university}
                  onChange={(e) =>
                    setProfile({ ...profile, university: e.target.value })
                  }
                  className={`w-full px-3.5 py-2 rounded-xl border text-xs ${
                    isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                  }`}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Graduation Batch
                  </label>
                  <input
                    type="text"
                    value={profile.graduationYear}
                    onChange={(e) =>
                      setProfile({ ...profile, graduationYear: e.target.value })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-xs font-mono ${
                      isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    CGPA / CPI
                  </label>
                  <input
                    type="text"
                    value={profile.cgpa || ''}
                    onChange={(e) => setProfile({ ...profile, cgpa: e.target.value })}
                    className={`w-full px-3.5 py-2 rounded-xl border text-xs font-mono ${
                      isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                    }`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Min Target Full-Time CTC (LPA)
                  </label>
                  <input
                    type="number"
                    value={profile.minTargetCtcLpa || ''}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        minTargetCtcLpa: Number(e.target.value),
                      })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-xs font-mono font-bold text-emerald-400 ${
                      isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Min Target Intern Stipend (₹/mo)
                  </label>
                  <input
                    type="number"
                    value={profile.minTargetStipendINR || ''}
                    onChange={(e) =>
                      setProfile({
                        ...profile,
                        minTargetStipendINR: Number(e.target.value),
                      })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-xs font-mono font-bold text-purple-300 ${
                      isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                    }`}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Daily Conversion Goals */}
          <div
            className={`p-5 rounded-xl border space-y-4 ${
              isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Target className="w-4 h-4 text-emerald-400" />
              Daily Get-Hired SLA Goals
            </h2>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Daily Applications
                </label>
                <input
                  type="number"
                  value={profile.dailyGoals?.dailyApplications ?? 5}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      dailyGoals: {
                        ...profile.dailyGoals,
                        dailyApplications: Number(e.target.value),
                      },
                    })
                  }
                  className={`w-full px-3 py-2 rounded-xl border text-sm font-mono font-bold text-center ${
                    isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                  }`}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Daily Referrals/Pings
                </label>
                <input
                  type="number"
                  value={profile.dailyGoals?.dailyReferralsOutreach ?? 4}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      dailyGoals: {
                        ...profile.dailyGoals,
                        dailyReferralsOutreach: Number(e.target.value),
                      },
                    })
                  }
                  className={`w-full px-3 py-2 rounded-xl border text-sm font-mono font-bold text-center ${
                    isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                  }`}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Daily OA / DSA Problems
                </label>
                <input
                  type="number"
                  value={profile.dailyGoals?.dailyDsaProblems ?? 3}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
                      dailyGoals: {
                        ...profile.dailyGoals,
                        dailyDsaProblems: Number(e.target.value),
                      },
                    })
                  }
                  className={`w-full px-3 py-2 rounded-xl border text-sm font-mono font-bold text-center ${
                    isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* Card 3: Target Roles & Target Locations */}
          <div
            className={`p-5 rounded-xl border space-y-4 ${
              isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            <h2 className="text-sm font-bold flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-purple-400" />
              Target Roles & Locations
            </h2>

            {/* Roles */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-400">
                Target Roles ({profile.targetRoles?.length || 0})
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  placeholder="Add target role (e.g. Platform Intern)..."
                  className={`flex-1 px-3 py-1.5 rounded-xl border text-xs ${
                    isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (newRole.trim()) {
                      setProfile({
                        ...profile,
                        targetRoles: [...(profile.targetRoles || []), newRole.trim()],
                      });
                      setNewRole('');
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                >
                  + Add
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(profile.targetRoles || []).map((role) => (
                  <span
                    key={role}
                    className="px-2.5 py-1 rounded-lg text-xs bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 inline-flex items-center gap-1.5"
                  >
                    {role}
                    <button
                      type="button"
                      onClick={() =>
                        setProfile({
                          ...profile,
                          targetRoles: profile.targetRoles.filter((r) => r !== role),
                        })
                      }
                      className="hover:text-rose-400"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>

            {/* Locations */}
            <div className="space-y-2 pt-2 border-t border-slate-800/60">
              <label className="block text-xs font-medium text-slate-400">
                Target Locations ({profile.targetLocations?.length || 0})
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newLocation}
                  onChange={(e) => setNewLocation(e.target.value)}
                  placeholder="Add city or Remote..."
                  className={`flex-1 px-3 py-1.5 rounded-xl border text-xs ${
                    isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (newLocation.trim()) {
                      setProfile({
                        ...profile,
                        targetLocations: [
                          ...(profile.targetLocations || []),
                          newLocation.trim(),
                        ],
                      });
                      setNewLocation('');
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                >
                  + Add
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(profile.targetLocations || []).map((loc) => (
                  <span
                    key={loc}
                    className="px-2.5 py-1 rounded-lg text-xs bg-slate-800 text-slate-300 inline-flex items-center gap-1.5"
                  >
                    {loc}
                    <button
                      type="button"
                      onClick={() =>
                        setProfile({
                          ...profile,
                          targetLocations: profile.targetLocations.filter(
                            (l) => l !== loc
                          ),
                        })
                      }
                      className="hover:text-rose-400"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Skills Bank, Projects Bank & Resume Variants (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          {/* Card 4: Master Skills Bank */}
          <div
            className={`p-5 rounded-xl border space-y-4 ${
              isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <Code2 className="w-4 h-4 text-emerald-400" />
                  Master Technical Skills Bank ({profile.skills?.length || 0} Skills)
                </h2>
                <p className="text-xs text-slate-400">
                  Read from your resume. Jobs are scored on how many of these they mention.
                </p>
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newSkill}
                onChange={(e) => setNewSkill(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addSkill();
                  }
                }}
                placeholder="Add skill (e.g., Kubernetes, Go, Kafka, PyTorch, AWS)..."
                className={`flex-1 px-3.5 py-2 rounded-xl border text-xs font-mono ${
                  isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                }`}
              />
              <button
                type="button"
                onClick={addSkill}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Skill
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {(profile.skills || []).map((sk) => (
                <span
                  key={sk}
                  className="px-3 py-1.5 rounded-xl text-xs font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-2"
                >
                  ✓ {sk}
                  <button
                    type="button"
                    onClick={() => removeSkill(sk)}
                    className="text-emerald-400/70 hover:text-rose-400"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          {/* Card 5: Projects Bank (For Referral & Cold Outreach Blurbs) */}
          <div
            className={`p-5 rounded-xl border space-y-4 ${
              isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            <div>
              <h2 className="text-sm font-bold flex items-center gap-2">
                <FolderGit2 className="w-4 h-4 text-indigo-400" />
                Key Engineering Projects Bank ({profile.projects?.length || 0})
              </h2>
              <p className="text-xs text-slate-400">
                Automatically injected into 3rd-person referral blurbs & hiring manager cold emails
              </p>
            </div>

            <div className="space-y-3">
              {(profile.projects || []).map((proj, idx) => (
                <div
                  key={proj.id || idx}
                  className={`p-4 rounded-xl border space-y-1.5 ${
                    isDark
                      ? 'bg-slate-950/80 border-slate-800'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold text-indigo-400">{proj.name}</div>
                    <button
                      type="button"
                      onClick={() =>
                        setProfile({
                          ...profile,
                          projects: profile.projects.filter((_, i) => i !== idx),
                        })
                      }
                      className="text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="text-[11px] font-mono text-emerald-400">
                    Stack: {proj.techStack}
                  </div>
                  <p className="text-xs text-slate-300">{proj.impact}</p>
                </div>
              ))}
            </div>

            {/* Add New Project */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-800/60">
              <input
                type="text"
                placeholder="Project Title"
                value={newProject.name}
                onChange={(e) =>
                  setNewProject({ ...newProject, name: e.target.value })
                }
                className={`px-3 py-2 rounded-xl border text-xs ${
                  isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                }`}
              />
              <input
                type="text"
                placeholder="Tech Stack (e.g. Go, Kafka, React)"
                value={newProject.techStack}
                onChange={(e) =>
                  setNewProject({ ...newProject, techStack: e.target.value })
                }
                className={`px-3 py-2 rounded-xl border text-xs font-mono ${
                  isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                }`}
              />
              <input
                type="text"
                placeholder="Quantified Impact (e.g. Reduced p99 latency by 45%)..."
                value={newProject.impact}
                onChange={(e) =>
                  setNewProject({ ...newProject, impact: e.target.value })
                }
                className={`sm:col-span-2 px-3 py-2 rounded-xl border text-xs ${
                  isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                }`}
              />
              <div className="sm:col-span-2 flex justify-end">
                <button
                  type="button"
                  onClick={addProject}
                  className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                >
                  + Add Project to Arsenal
                </button>
              </div>
            </div>
          </div>

          {/* Card 6: Resume Variants */}
          <div
            className={`p-5 rounded-xl border space-y-4 ${
              isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            <div>
              <h2 className="text-sm font-bold flex items-center gap-2">
                <FileText className="w-4 h-4 text-amber-400" />
                Targeted Resume Variants ({profile.resumeVariants?.length || 0})
              </h2>
              <p className="text-xs text-slate-400">
                Track which specialized resume variant converts best for Full-Stack vs Backend vs AI Intern roles
              </p>
            </div>

            <div className="space-y-2">
              {(profile.resumeVariants || []).map((rv, idx) => (
                <div
                  key={rv.id || idx}
                  className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                    isDark
                      ? 'bg-slate-950/80 border-slate-800'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold">{rv.label}</div>
                    <div className="text-[11px] font-mono text-indigo-400">
                      {rv.fileName || 'no file set'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-400">{rv.targetFor}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setProfile({
                          ...profile,
                          resumeVariants: profile.resumeVariants.filter(
                            (_, i) => i !== idx
                          ),
                        })
                      }
                      className="text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-800/60">
              <input
                type="text"
                placeholder="Variant Label (e.g. Systems v3)"
                value={newResume.label}
                onChange={(e) =>
                  setNewResume({ ...newResume, label: e.target.value })
                }
                className={`px-3 py-1.5 rounded-xl border text-xs ${
                  isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                }`}
              />
              <input
                type="text"
                placeholder="Filename (e.g. Danish_Backend.pdf)"
                value={newResume.fileName}
                onChange={(e) =>
                  setNewResume({ ...newResume, fileName: e.target.value })
                }
                className={`px-3 py-1.5 rounded-xl border text-xs font-mono ${
                  isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-300'
                }`}
              />
              <button
                type="button"
                onClick={addResumeVariant}
                className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer"
              >
                + Add Variant
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
