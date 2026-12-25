/**
 * Keeps the website's Profile in step with the resume.
 *
 * Skills come from data/resume.pdf (the Python agent parses it into SQLite); projects, CGPA
 * and resume versions come from job-agent/config/resume_profile.json. `profile.imported`
 * remembers what the last import added, so later imports never undo your own edits.
 */
const fs = require('fs');
const path = require('path');

const FACTS_PATH = path.resolve(__dirname, '../../job-agent/config/resume_profile.json');

function resumeFacts() {
  return JSON.parse(fs.readFileSync(FACTS_PATH, 'utf8'));
}

const keyOf = (s) => String(s || '').trim().toLowerCase();

/**
 * fresh = what the resume says now, current = what is stored, previous = keys the last import added.
 * Keeps items you added or edited, does not bring back items you deleted, and drops items that
 * came from an older resume.
 */
function mergeImported(fresh, current, previous, key = (x) => x) {
  const prev = new Set(previous.map(keyOf));
  const have = new Map(current.map((x) => [keyOf(key(x)), x]));
  const freshKeys = new Set(fresh.map((x) => keyOf(key(x))));
  const kept = fresh.filter((x) => have.has(keyOf(key(x))) || !prev.has(keyOf(key(x))))
    .map((x) => have.get(keyOf(key(x))) || x);
  const own = current.filter((x) => !prev.has(keyOf(key(x))) && !freshKeys.has(keyOf(key(x))));
  return [...kept, ...own];
}

/** Apply the resume to a stored profile (plain object). Returns only the fields to save. */
function applyResume(profile, resumeSkills, facts) {
  const freshSkills = [...new Set([...resumeSkills, ...(facts.extraSkills || [])])];
  const imported = {
    skills: freshSkills,
    projects: facts.projects.map((p) => p.title),
    resumeVariants: facts.resumeVariants.map((v) => v.name),
  };
  const before = profile.imported;
  if (!before || !(before.projects || []).length) {
    // First import: the stored lists are the old built-in defaults unless the profile was edited.
    const edited = profile.createdAt && profile.updatedAt &&
      Math.abs(new Date(profile.updatedAt) - new Date(profile.createdAt)) > 5000;
    const old = (list) => (edited ? list || [] : []);
    return {
      university: facts.university,
      graduationYear: facts.graduationYear,
      cgpa: facts.cgpa,
      skills: mergeImported(freshSkills, old(profile.skills), []),
      projects: mergeImported(facts.projects, old(profile.projects), [], (p) => p.title),
      resumeVariants: mergeImported(facts.resumeVariants, old(profile.resumeVariants), [], (v) => v.name),
      imported,
    };
  }
  return {
    // an unreadable resume (no skills found) must not wipe the list
    skills: resumeSkills.length ? mergeImported(freshSkills, profile.skills || [], before.skills || []) : profile.skills,
    projects: mergeImported(facts.projects, profile.projects || [], before.projects, (p) => p.title),
    resumeVariants: mergeImported(facts.resumeVariants, profile.resumeVariants || [], before.resumeVariants || [], (v) => v.name),
    imported: resumeSkills.length ? imported : { ...imported, skills: before.skills || [] },
  };
}

module.exports = { resumeFacts, applyResume, mergeImported };
