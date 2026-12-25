// Run: node --test server/tests   (from the project root)  or  npm test  (inside server/)
// Uses the SAME fixtures as the Python agent so both sides make identical decisions.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');

const {
  evaluateLocation,
  classifyTitle,
  extractMinExperience,
  scoreJob,
  resolve,
  batchVerdict,
  needsAdvancedDegree,
  skipReason,
  wantsExperienced,
} = require('../services/jobFilter');
const { applyResume } = require('../services/resumeProfile');

const FIX_DIR = path.resolve(__dirname, '../../job-agent/tests/fixtures');
const loc = JSON.parse(fs.readFileSync(path.join(FIX_DIR, 'location_cases.json'), 'utf8'));
const roles = JSON.parse(fs.readFileSync(path.join(FIX_DIR, 'role_cases.json'), 'utf8'));

test('location fixture matches Python decisions', () => {
  const failures = [];
  for (const c of loc.cases) {
    const r = evaluateLocation(c.loc, loc.prefs[c.prefs], { title: c.title || null });
    if (r.status !== c.expected) failures.push(`${JSON.stringify(c.loc || c.title)} -> ${r.status} (${r.reason}), expected ${c.expected}`);
  }
  assert.deepStrictEqual(failures, []);
});

test('role fixture matches Python decisions', () => {
  const failures = [];
  for (const c of roles.cases) {
    const r = classifyTitle(c.title);
    if (r.tier !== c.tier) failures.push(`${c.title} -> ${r.tier} (${r.reason}), expected ${c.tier}`);
  }
  assert.deepStrictEqual(failures, []);
});

test('codes and cities resolve to countries', () => {
  assert.deepStrictEqual([...resolve('Shenzhen, cn').countries], ['CN']);
  assert.deepStrictEqual([...resolve('Austin, TX').countries], ['US']);
  assert.ok(resolve('Bengaluru, KA, IN').countries.has('IN'));
});

test('experience extraction', () => {
  assert.strictEqual(extractMinExperience('3+ years of experience in Python; 5+ years preferred'), 3);
  assert.strictEqual(extractMinExperience('Open to 2027 graduates and freshers'), 0);
  assert.strictEqual(extractMinExperience('We have 20 offices'), null);
});

test('scoring: India entry-level core role is HIGH, China job is dropped', () => {
  const prefs = {
    locations: loc.prefs.user,
    home_country: 'India',
    experience: { max_years: 0, strict: true },
    filtering: { keep_ambiguous_locations: true },
  };
  const skills = ['Python', 'PyTorch', 'React', 'SQL'];
  const good = scoreJob({ title: 'Software Engineer Intern', location: 'Bengaluru, India', description: 'Python, React, SQL' }, { skills, prefs });
  assert.strictEqual(good.keep, true);
  assert.strictEqual(good.matchLevel, 'HIGH');
  const china = scoreJob({ title: 'Software Engineer Intern', location: 'Beijing, cn', description: 'Python' }, { skills, prefs });
  assert.strictEqual(china.keep, false);
  const senior = scoreJob({ title: 'Software Engineer', location: 'Bengaluru', description: 'Requires 5+ years of experience' }, { skills, prefs });
  assert.strictEqual(senior.matchLevel, 'LOW');
  const usNoVisa = scoreJob({ title: 'Software Engineer Intern', location: 'Austin, TX', description: 'Python. Must be authorized to work in the United States without sponsorship.' }, { skills, prefs });
  assert.ok(usNoVisa.matchScore < good.matchScore - 15);
});

test('experience fixture matches Python decisions', () => {
  const { cases } = JSON.parse(fs.readFileSync(path.join(FIX_DIR, 'experience_cases.json'), 'utf8'));
  for (const c of cases) assert.strictEqual(extractMinExperience(c.text), c.expected, c.text);
});

test('no description caps a non-entry title at MEDIUM', () => {
  const prefs = {
    locations: ['India', 'Remote'],
    home_country: 'India',
    experience: { max_years: 0, strict: true },
    filtering: { keep_ambiguous_locations: true },
  };
  const skills = ['Python', 'SQL', 'React', 'Git', 'C++', 'Pandas', 'Numpy', 'Express'];
  const description = skills.join(' ');
  const base = { location: 'Pune, India', description };
  assert.strictEqual(scoreJob({ ...base, title: 'Software Engineer' }, { skills, prefs }).matchLevel, 'MEDIUM');
  assert.strictEqual(scoreJob({ ...base, title: 'Software Engineer Intern' }, { skills, prefs }).matchLevel, 'HIGH');
});

test('eligibility fixture matches Python decisions', () => {
  const fix = JSON.parse(fs.readFileSync(path.join(FIX_DIR, 'eligibility_cases.json'), 'utf8'));
  for (const c of fix.batch) assert.strictEqual(batchVerdict(c.title, c.text, fix.graduation_year), c.expected, `${c.title} | ${c.text}`);
  for (const c of fix.degree) assert.strictEqual(needsAdvancedDegree(c.text), c.expected, c.text);
  for (const c of fix.experienced) assert.strictEqual(wantsExperienced(c.text), c.expected, c.text);
  for (const c of fix.skip) assert.strictEqual(Boolean(skipReason(c.company, c.title, fix.prefs)), c.expected, `${c.company} - ${c.title}`);
});

test('a skipped company is dropped even when the job itself fits', () => {
  const prefs = { locations: ['India'], home_country: 'India', experience: { max_years: 0 }, filtering: {}, skip: { companies: ['Jane Street'] } };
  const job = { title: 'Software Engineer Intern', location: 'Pune, India', description: 'Python' };
  assert.strictEqual(scoreJob({ ...job, company: 'Acme' }, { skills: ['Python'], prefs }).keep, true);
  assert.strictEqual(scoreJob({ ...job, company: 'Jane Street' }, { skills: ['Python'], prefs }).keep, false);
});

test('resume import keeps your edits and drops skills from an old resume', () => {
  const facts = { university: 'U', graduationYear: 2027, cgpa: '8', projects: [{ title: 'New' }], resumeVariants: [{ name: 'All' }] };
  const t = '2026-01-01T00:00:00Z';
  // never edited: the built-in defaults are replaced
  const first = applyResume({ createdAt: t, updatedAt: t, skills: ['Docker'], projects: [{ title: 'Old' }] }, ['Python', 'SQL'], facts);
  assert.deepStrictEqual(first.skills, ['Python', 'SQL']);
  assert.deepStrictEqual(first.projects.map((p) => p.title), ['New']);
  // you removed SQL and added Rust; the next resume drops Python and adds Go
  const second = applyResume({ ...first, skills: ['Python', 'Rust'] }, ['SQL', 'Go'], facts);
  assert.deepStrictEqual(second.skills.sort(), ['Go', 'Rust']);
  // an unreadable resume changes nothing
  assert.deepStrictEqual(applyResume({ ...first, skills: ['Python'] }, [], facts).skills, ['Python']);
  // edited by hand before the first import: nothing is lost
  const edited = applyResume({ createdAt: t, updatedAt: '2026-02-01T00:00:00Z', skills: ['Docker'], projects: [] }, ['Python'], facts);
  assert.deepStrictEqual(edited.skills.sort(), ['Docker', 'Python']);
});

test('escaped Greenhouse HTML becomes plain text', () => {
  const { stripHtml } = require('../services/atsPollerService');
  assert.strictEqual(stripHtml('&lt;ul&gt;&lt;li&gt;&lt;strong&gt;15&lt;/strong&gt;+ Years of experience&lt;/li&gt;&lt;/ul&gt;'), '15+ Years of experience');
});

test('website shows each pay band as the band it is ("30-60" contains "60")', async () => {
  const { normalizeCtcBand } = await import('../../client/src/utils/formatters.js');
  for (const b of ['60+ LPA', '30-60 LPA', '20-30 LPA', 'Other']) assert.equal(normalizeCtcBand(b), b);
  assert.equal(normalizeCtcBand(''), 'Other');
});
