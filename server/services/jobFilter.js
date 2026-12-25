/**
 * Shared job filter + fit scoring for the Node server.
 *
 * Mirrors the Python agent exactly by loading the SAME rule files:
 *   job-agent/config/geo.json         (countries, cities, regions, ISO codes)
 *   job-agent/config/role_rules.json  (core / adjacent / deny / senior title rules)
 *   job-agent/config/eligibility_rules.json (graduating batch, degree requirements)
 *   job-agent/config/skills.json      (skill names and their other spellings)
 *   job-agent/config/preferences.yaml (locations, roles, experience, home_country, skip list)
 * and is tested against the same fixtures (job-agent/tests/fixtures/*_cases.json).
 *
 * Python counterparts: src/matching/geo.py, roles.py, eligibility.py, scoring.py
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const JOB_AGENT_DIR = path.resolve(__dirname, '../../job-agent');
const GEO_PATH = path.join(JOB_AGENT_DIR, 'config', 'geo.json');
const RULES_PATH = path.join(JOB_AGENT_DIR, 'config', 'role_rules.json');
const ELIGIBILITY_PATH = path.join(JOB_AGENT_DIR, 'config', 'eligibility_rules.json');
const SKILLS_PATH = path.join(JOB_AGENT_DIR, 'config', 'skills.json');
const PREFS_PATH = path.join(JOB_AGENT_DIR, 'config', 'preferences.yaml');
const SQLITE_PATH = path.join(JOB_AGENT_DIR, 'data', 'jobs.db');

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------------------------------------------------------------------------
// Geography
// ---------------------------------------------------------------------------
let GEO = null;
function gazetteer() {
  if (GEO) return GEO;
  const data = JSON.parse(fs.readFileSync(GEO_PATH, 'utf8'));
  const phrases = [];
  const cityCountry = {};
  const iso2 = new Set();
  const iso3 = {};
  let usStates = new Set();
  const names = {};
  for (const [code, c] of Object.entries(data.countries)) {
    names[code] = c.name;
    iso2.add(code.toLowerCase());
    for (const a of c.aliases || []) phrases.push([a, 'country', code]);
    phrases.push([c.name.toLowerCase(), 'country', code]);
    for (const r of c.regions || []) phrases.push([r, 'region', code]);
    for (const city of c.cities || []) {
      phrases.push([city, 'city', code]);
      cityCountry[city] = code;
    }
    for (const i3 of c.iso3 || []) iso3[i3] = code;
    if (code === 'US') usStates = new Set(c.state_codes || []);
  }
  for (const [name, members] of Object.entries(data.macro_regions)) phrases.push([name, 'macro', members.join(',')]);
  for (const t of data.global_tokens) phrases.push([t, 'global', '']);
  for (const t of data.remote_tokens) phrases.push([t, 'remote', '']);
  for (const t of data.ambiguous_tokens) phrases.push([t, 'ambiguous', '']);
  phrases.sort((a, b) => b[0].length - a[0].length);
  const compiled = phrases.map(([p, kind, val]) => ({
    rx: new RegExp(`(?<![a-z0-9])${escapeRe(p)}(?![a-z0-9])`, 'g'),
    kind,
    val,
    phrase: p,
  }));
  GEO = { compiled, cityCountry, iso2, iso3, usStates, names };
  return GEO;
}

const ENTRY_SPLIT = /\s*(?:;|\||\n|•|·|\/(?!\s*ml)|\bor\b|\band\b|&)\s*/i;
const CODE_TOKEN = /(?<![A-Za-z])([A-Za-z]{2,3})(?![A-Za-z])/g;

function codesIn(entry, g) {
  const found = new Set();
  const trimmedLow = entry.trim().toLowerCase();
  for (const m of entry.matchAll(CODE_TOKEN)) {
    const tok = m[1];
    const low = tok.toLowerCase();
    const upper = tok === tok.toUpperCase();
    if (tok.length === 3) {
      if (upper && g.iso3[low]) found.add(g.iso3[low]);
      continue;
    }
    if (low === 'in' && upper) found.add('IN');
    else if (low === 'us' && (upper || trimmedLow === 'us')) found.add('US');
    else if (low === 'uk' && upper) found.add('GB');
    else if (upper && g.usStates.has(low)) found.add('US');
    else if (g.iso2.has(low) && (upper || trimmedLow.endsWith(low))) found.add(low.toUpperCase());
  }
  return found;
}

const resolveCache = new Map(); // boards repeat the same few location strings
function resolve(text, { titleMode = false } = {}) {
  const key = `${titleMode}|${text || ''}`;
  if (!resolveCache.has(key)) {
    if (resolveCache.size > 20000) resolveCache.clear();
    resolveCache.set(key, resolveUncached(text, { titleMode }));
  }
  const r = resolveCache.get(key);
  return { ...r, countries: new Set(r.countries), cities: new Set(r.cities), macro: new Set(r.macro) };
}

function resolveUncached(text, { titleMode }) {
  const g = gazetteer();
  const res = { countries: new Set(), cities: new Set(), macro: new Set(), remote: false, global: false, ambiguous: false };
  if (!text || !String(text).trim()) return res;
  const entries = String(text).split(ENTRY_SPLIT).filter((e) => e && e.trim());
  for (const entry of entries) {
    const low = entry.toLowerCase();
    const consumed = new Array(low.length).fill(false);
    let named = false;
    for (const { rx, kind, val, phrase } of g.compiled) {
      if (titleMode && kind !== 'city' && kind !== 'country') continue;
      if (titleMode && kind === 'country' && phrase.length <= 3) continue;
      rx.lastIndex = 0;
      for (const m of low.matchAll(rx)) {
        const s = m.index;
        const e = s + m[0].length;
        let taken = false;
        for (let i = s; i < e; i++) if (consumed[i]) { taken = true; break; }
        if (taken) continue;
        for (let i = s; i < e; i++) consumed[i] = true;
        if (kind === 'city') { res.cities.add(phrase); res.countries.add(val); named = true; }
        else if (kind === 'country' || kind === 'region') { res.countries.add(val); named = true; }
        else if (kind === 'macro') { val.split(',').forEach((c) => res.macro.add(c)); named = true; }
        else if (kind === 'global') res.global = true;
        else if (kind === 'remote') res.remote = true;
        else if (kind === 'ambiguous') res.ambiguous = true;
      }
    }
    if (!named && !titleMode) {
      const leftover = Array.from(entry).map((ch, i) => (consumed[i] ? ' ' : ch)).join('');
      for (const c of codesIn(leftover, g)) res.countries.add(c);
    }
  }
  return res;
}

const hasPlace = (r) => r.countries.size > 0 || r.macro.size > 0 || r.global;
const inter = (a, b) => new Set([...a].filter((x) => b.has(x)));
const union = (...sets) => new Set(sets.flatMap((s) => [...s]));

function countryNames(codes) {
  const { names } = gazetteer();
  return [...codes].map((c) => names[c] || c).sort().join(', ');
}

function parsePrefs(preferred) {
  const g = gazetteer();
  const raw = (preferred || []).filter((p) => p !== null && p !== undefined && String(p).trim()).map((p) => String(p).trim());
  const countries = new Set();
  const cities = new Set();
  const cityCountries = new Set();
  let remote = false;
  for (const p of raw) {
    const low = p.toLowerCase();
    if (['remote', 'remote - anywhere', 'anywhere', 'work from home', 'wfh'].includes(low)) { remote = true; continue; }
    if (low.includes('remote')) remote = true;
    const r = resolve(p);
    if (r.cities.size) {
      r.cities.forEach((c) => { cities.add(c); cityCountries.add(g.cityCountry[c]); });
    } else if (r.countries.size) r.countries.forEach((c) => countries.add(c));
    else if (r.macro.size) r.macro.forEach((c) => countries.add(c));
  }
  return { countries, cities, cityCountries, remote, raw };
}

/** -> { status: 'match' | 'ambiguous' | 'reject', reason } */
function evaluateLocation(location, preferred, { title = null, keepAmbiguous = true } = {}) {
  const prefs = parsePrefs(preferred);
  if (!prefs.raw.length || !(prefs.countries.size || prefs.cities.size || prefs.remote)) {
    return { status: 'match', reason: 'no location preferences configured' };
  }
  const res = resolve(location);
  if (!hasPlace(res) && title) {
    const t = resolve(title, { titleMode: true });
    t.countries.forEach((c) => res.countries.add(c));
    t.cities.forEach((c) => res.cities.add(c));
  }
  const amb = (reason) => (keepAmbiguous ? { status: 'ambiguous', reason } : { status: 'reject', reason });

  const hitCities = inter(res.cities, prefs.cities);
  if (hitCities.size) return { status: 'match', reason: `preferred city (${[...hitCities].sort().join(', ')})` };
  const hitC = inter(res.countries, prefs.countries);
  if (hitC.size) return { status: 'match', reason: `preferred country (${countryNames(hitC)})` };

  if (res.remote && prefs.remote) {
    if (!res.countries.size && !res.macro.size) return { status: 'match', reason: 'remote (no country restriction)' };
    if (res.global) return { status: 'match', reason: 'remote (worldwide)' };
    const eligible = union(prefs.countries, prefs.cityCountries);
    const scope = union(res.countries, res.macro);
    if (!eligible.size) return { status: 'match', reason: 'remote (no country preferences set)' };
    const ok = inter(scope, eligible);
    if (ok.size) return { status: 'match', reason: `remote within ${countryNames(ok)}` };
    return { status: 'reject', reason: `remote but restricted to ${countryNames(res.countries.size ? res.countries : res.macro)}` };
  }
  if (res.macro.size && !res.countries.size) {
    const ok = inter(res.macro, union(prefs.countries, prefs.cityCountries));
    if (ok.size) return { status: 'ambiguous', reason: `region includes ${countryNames(ok)}` };
    return { status: 'reject', reason: 'region outside preferences' };
  }
  if (res.global && !res.countries.size) {
    return { status: prefs.remote ? 'match' : 'ambiguous', reason: 'global / worldwide' };
  }
  if (res.countries.size) {
    const cc = inter(res.countries, prefs.cityCountries);
    if (cc.size && !res.cities.size) return amb(`country of a preferred city (${countryNames(cc)})`);
    return { status: 'reject', reason: `outside preferences (${countryNames(res.countries)})` };
  }
  const what = String(location || '').trim() || 'empty';
  return amb(`unrecognised location (${what.slice(0, 60)}) kept for review`);
}

// ---------------------------------------------------------------------------
// Role rules
// ---------------------------------------------------------------------------
let RULES = null;
function rules() {
  if (RULES) return RULES;
  const d = JSON.parse(fs.readFileSync(RULES_PATH, 'utf8'));
  const c = (p) => new RegExp(p, 'i');
  RULES = {
    hardDeny: d.hard_deny.map(c),
    senior: c(d.senior),
    entry: c(d.entry),
    entryStrong: c(d.entry_strong),
    degreeOnly: c(d.degree_only),
    undergrad: c(d.undergrad),
    core: d.core.map(c),
    deny: d.deny.map(c),
    adjacent: d.adjacent.map(c),
    listing: /\b\d+\s+(?:open\s+)?(?:\S+\s+){0,4}(?:jobs|positions|roles|openings)\b/i,
  };
  return RULES;
}

function isSeniorTitle(title) {
  const t = String(title || '').trim();
  const R = rules();
  if (!t || R.entryStrong.test(t)) return false;
  return R.senior.test(t);
}

function isEntryTitle(title) {
  return rules().entry.test(String(title || ''));
}

/** -> { tier: 'core' | 'adjacent' | 'unknown' | 'reject', reason } */
function classifyTitle(title, department = '') {
  const t = String(title || '').replace(/_/g, ' ').trim();
  const R = rules();
  if (t.length < 4 || R.listing.test(t)) return { tier: 'reject', reason: 'non-job/listing title' };
  for (const rx of R.hardDeny) {
    const m = t.match(rx);
    if (m) return { tier: 'reject', reason: `non-target (${m[0].trim().slice(0, 30)})` };
  }
  if (isSeniorTitle(t)) return { tier: 'reject', reason: 'senior-level title' };
  const deg = t.match(R.degreeOnly);
  if (deg && !R.undergrad.test(t)) return { tier: 'reject', reason: `${deg[0]}-only posting` };
  for (const rx of R.core) {
    const m = t.match(rx);
    if (m) return { tier: 'core', reason: `core role (${m[0].trim()})` };
  }
  for (const rx of R.deny) {
    const m = t.match(rx);
    if (m) return { tier: 'reject', reason: `non-target function (${m[0].trim()})` };
  }
  for (const rx of R.adjacent) {
    const m = t.match(rx);
    if (m) return { tier: 'adjacent', reason: `related role (${m[0].trim().slice(0, 40)})` };
  }
  const dept = String(department || '').trim();
  if (dept && R.core.some((rx) => rx.test(dept))) return { tier: 'adjacent', reason: `department (${dept.slice(0, 40)})` };
  return { tier: 'unknown', reason: 'no title rule matched' };
}

// ---------------------------------------------------------------------------
// Eligibility: skip list, graduating batch, degree (same as src/matching/eligibility.py)
// ---------------------------------------------------------------------------
let ELIG = null;
function eligibilityRules() {
  if (ELIG) return ELIG;
  const d = JSON.parse(fs.readFileSync(ELIGIBILITY_PATH, 'utf8'));
  const c = (p) => new RegExp(p, 'i');
  ELIG = {
    batch: d.batch.map((p) => new RegExp(p.replace('{Y}', d.years), 'gid')),
    later: c(d.batch_or_later),
    earlier: c(d.batch_or_earlier),
    optionalSection: c(d.optional_section),
    optionalLine: c(d.optional_line),
    advanced: c(d.advanced_degree),
    advancedMust: c(d.advanced_must),
    mbaOnly: c(d.mba_students_only),
    undergradOk: c(d.undergrad_ok),
    statedMinimum: c(d.stated_minimum),
    bachelorYears: new RegExp(d.bachelor_years, 'gi'),
    higherYears: c(d.higher_degree_years),
    experienced: c(d.experienced_wording),
    research: c(d.research_track),
  };
  return ELIG;
}

const nameKey = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function isSkippedCompany(company, prefs) {
  const k = nameKey(company);
  return ((prefs.skip || {}).companies || []).some((name) => {
    const s = nameKey(name);
    return Boolean(s && k) && (k === s || (s.length >= 6 && k.startsWith(s)));
  });
}

/** Why preferences.skip rules this job out, or null. */
function skipReason(company, title, prefs) {
  if (isSkippedCompany(company, prefs)) return `company on your skip list (${company})`;
  const t = String(title || '').toLowerCase();
  for (const w of (prefs.skip || {}).title_words || []) {
    const word = String(w).trim().toLowerCase();
    if (word && new RegExp(`(?<![a-z0-9])${escapeRe(word)}(?![a-z0-9])`).test(t)) return `role on your skip list (${w})`;
  }
  return null;
}

function batchYears(text) {
  const R = eligibilityRules();
  const s = String(text || '');
  const out = new Set();
  for (const rx of R.batch) {
    for (const m of s.matchAll(rx)) {
      const ys = (m[1].match(/20\d\d|(?<!\d)2\d(?!\d)/g) || []).map((y) => (y.length === 4 ? Number(y) : 2000 + Number(y)));
      let lo = Math.min(...ys);
      let hi = Math.max(...ys);
      const end = m.indices[1][1];
      const tail = s.slice(end, end + 25);
      if (R.later.test(tail)) hi = 2030;
      else if (R.earlier.test(tail)) lo = 2024;
      for (let y = lo; y <= hi; y++) out.add(y);
    }
  }
  return out;
}

/** 'match' | 'miss' | null (posting names no batch). A batch in the title wins. */
function batchVerdict(title, description, graduationYear) {
  if (!graduationYear) return null;
  let years = batchYears(String(title || '').replace(/_/g, ' '));
  if (!years.size) years = batchYears(description);
  if (!years.size) return null;
  return years.has(Number(graduationYear)) ? 'match' : 'miss';
}

const acceptsUndergrad = (text) => eligibilityRules().undergradOk.test(String(text || ''));

function needsAdvancedDegree(description) {
  const R = eligibilityRules();
  const text = String(description || '');
  // "Must have ... a Master's degree" counts wherever it stands, even under "Preferred"
  if (text.split(/[\n;•]|\.\s/).some((x) => R.advancedMust.test(x) && !R.undergradOk.test(x))) return true;
  const m = R.optionalSection.exec(text);
  const lines = (m ? text.slice(0, m.index) : text).split(/[\n;•]|\.\s/).filter((x) => !R.optionalLine.test(x));
  if (lines.some((x) => R.mbaOnly.test(x) && !R.undergradOk.test(x)) && !/final[\s-]year/i.test(text)) return true;
  return !acceptsUndergrad(text) && lines.some((x) => R.advanced.test(x));
}

let SKILL_ALIASES = null;
const skillPatterns = new Map();
function skillAliases() {
  if (!SKILL_ALIASES) {
    SKILL_ALIASES = {};
    for (const [name, alts] of Object.entries(JSON.parse(fs.readFileSync(SKILLS_PATH, 'utf8')).skills)) {
      const all = [name.toLowerCase(), ...alts];
      for (const a of all) SKILL_ALIASES[a] = SKILL_ALIASES[a] || all;
      SKILL_ALIASES[name.toLowerCase()] = all;
    }
  }
  return SKILL_ALIASES;
}

/** One key for every spelling of a skill ("LLM" and "LLMs"). */
const skillKey = (s) => (skillAliases()[String(s).toLowerCase().trim()] || [String(s).toLowerCase().trim()])[0];

/** Whole-word matcher for a skill and its other spellings (config/skills.json). */
function skillPattern(skill) {
  const k = String(skill).toLowerCase().trim();
  if (!skillPatterns.has(k)) {
    const alts = [...(skillAliases()[k] || [k])].sort((a, b) => b.length - a.length).map(escapeRe).join('|');
    skillPatterns.set(k, new RegExp(`(?<![a-z0-9+#.])(?:${alts})(?![a-z0-9+#])`));
  }
  return skillPatterns.get(k);
}

// ---------------------------------------------------------------------------
// Preferences (preferences.yaml is the single source of truth)
// ---------------------------------------------------------------------------
const DEFAULT_PREFS = {
  locations: ['India', 'Remote'],
  roles: ['Software Engineer', 'Machine Learning Engineer'],
  employment_types: ['Internship', 'Full Time'],
  experience: { max_years: 0, strict: true, tolerance_years: 0 },
  filtering: { keep_ambiguous_locations: true },
};
let prefsCache = { mtimeMs: -1, prefs: null };

function readPrefsFromSqlite() {
  try {
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(SQLITE_PATH, { open: true });
    const row = db.prepare('SELECT * FROM user_preferences LIMIT 1').get();
    db.close();
    if (!row) return null;
    return {
      locations: JSON.parse(row.locations || '[]'),
      roles: JSON.parse(row.roles || '[]'),
      employment_types: JSON.parse(row.employment_types || '[]'),
      experience: { max_years: typeof row.max_experience === 'number' ? row.max_experience : 0, strict: true },
    };
  } catch (_) {
    return null;
  }
}

function getPreferences({ fresh = false } = {}) {
  let mtimeMs = 0;
  try { mtimeMs = fs.statSync(PREFS_PATH).mtimeMs; } catch (_) { /* missing file */ }
  if (!fresh && prefsCache.prefs && prefsCache.mtimeMs === mtimeMs) return prefsCache.prefs;
  let prefs = null;
  if (mtimeMs) {
    const py = spawnSync(
      'python',
      ['-c', 'import json,sys,yaml;print(json.dumps(yaml.safe_load(open(sys.argv[1],encoding="utf-8")) or {}))', PREFS_PATH],
      { encoding: 'utf8', timeout: 15000, windowsHide: true }
    );
    if (py.status === 0 && py.stdout) {
      try { prefs = JSON.parse(py.stdout); } catch (_) { prefs = null; }
    }
  }
  if (!prefs) prefs = readPrefsFromSqlite();
  prefs = { ...DEFAULT_PREFS, ...(prefs || {}) };
  prefs.experience = { ...DEFAULT_PREFS.experience, ...(prefs.experience || {}) };
  prefs.filtering = { ...DEFAULT_PREFS.filtering, ...(prefs.filtering || {}) };
  prefsCache = { mtimeMs, prefs };
  return prefs;
}

/** Replace a top-level YAML list block (e.g. `locations:`) in preferences.yaml, keeping comments. */
function writePreferenceList(key, values) {
  if (!Array.isArray(values)) return false;
  let text;
  try { text = fs.readFileSync(PREFS_PATH, 'utf8'); } catch (_) { return false; }
  const clean = values.map((v) => String(v || '').trim()).filter(Boolean);
  const block = `${key}:\n${clean.map((v) => `  - ${v.includes(':') || v.includes('#') ? JSON.stringify(v) : v}`).join('\n')}\n`;
  const rx = new RegExp(`^${key}:[^\\n]*\\n(?:[ \\t]+-[^\\n]*\\n|[ \\t]*#[^\\n]*\\n)*`, 'm');
  if (!rx.test(text)) return false;
  fs.writeFileSync(PREFS_PATH, text.replace(rx, block), 'utf8');
  prefsCache = { mtimeMs: -1, prefs: null };
  return true;
}

function homeCountry(prefs) {
  if (prefs.home_country) {
    const r = resolve(String(prefs.home_country));
    if (r.countries.size) return [...r.countries].sort()[0];
  }
  for (const loc of prefs.locations || []) {
    if (loc && String(loc).trim().toLowerCase() !== 'remote') {
      const r = resolve(String(loc));
      if (r.countries.size) return [...r.countries].sort()[0];
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Fit scoring (same formula as src/matching/scoring.py)
// ---------------------------------------------------------------------------
const ROLE_POINTS = { core: 40, adjacent: 22, unknown: 15 };
const LOCATION_POINTS = { home: 10, match: 6, ambiguous: 3 };
const BATCH_BONUS = 8;
const STALE = [[90, 8], [45, 4]]; // posted more than N days ago -> minus points
const ENTRY_STALE_DAYS = 150;
const HIGH_AT = 72;
const MEDIUM_AT = 50;

const EXP_RE = /(?:minimum\s+(?:of\s+)?|at\s+least\s+|min\.?\s+)?(\d{1,2})\s*(?:\+|plus)?\s*(?:(?:-|–|to)\s*\d{1,2}\s*)?\+?\s*(?:years?|yrs?)\b(?:'s)?(?:\s+(?:of\s+)?(?:[a-z/&+-]+\s+){0,4}?(?:experience|exp\b|industry|professional|work))/gi;
const EXP_LEAD_RE = /(?:minimum\s+(?:of\s+)?|at\s+least\s+)(\d{1,2})\s*\+?\s*(?:years?|yrs?)\b/gi;
// Fallback when nothing above matches ("3+ years of building ML models"); see scoring.py
const EXP_LOOSE_RE = /(?<![\d.,$])(?<!over )(?<!than )(?<!past )(?<!last )(?<!nearly )(?<!almost )(?<!for )(?<!every )(?<!next )(\d{1,2})(?:\s*(?:-|–|—|to)\s*\d{1,2}\s*\+?\s*(?:years?|yrs?)\b|\s*(?:\+|plus\b)\s*(?:years?|yrs?)\b|\s*(?:years?|yrs?)\b['’]?\s+(?:of|in|as|with|working|building|developing|designing)\b)(?!['’]?\s+(?:ago|old|in\s+business|(?:of\s+)?(?:history|innovation|growth|heritage|excellence|success|(?:(?:a|an|your|their)\s+)?(?:college|university|study|education|coursework|undergraduate|bachelor|degree)|vesting|service\s+award)))/gi;
const LOOSE_MAX_YEARS = 15;
const MIN_DESCRIPTION_CHARS = 200;
const ZERO_TO_TWO_RE = /0\s*(?:-|–|to)\s*[12]\s*(?:years?|yrs?)/gi;
const ENTRY_TEXT_RE = /\b(?:fresher|freshers|entry[\s-]?level|new\s+grad(?:uate)?s?|recent\s+grad(?:uate)?s?|no\s+(?:prior\s+)?experience\s+(?:is\s+)?required|0\s*(?:-|–|to)\s*[12]\s*(?:years?|yrs?)|(?:20(?:26|27))\s+(?:grad|graduates|graduating|batch|pass[\s-]?outs?)|graduating\s+in\s+20(?:26|27)|class\s+of\s+20(?:26|27)|currently\s+(?:enrolled|pursuing)\s+(?:in\s+)?(?:a\s+)?(?:bachelor|b\.?tech|undergraduate|degree))\b/i;
const PHD_ONLY_RE = /\b(?:currently\s+)?(?:pursuing|enrolled\s+in|candidate\s+for)\s+(?:a\s+)?ph\.?\s?d\b/i;
const UNDERGRAD_OK_RE = /\b(?:bachelor|b\.?\s?tech|undergraduate|bs\/ms|bs,\s*ms|b\.?s\.?\s*(?:or|\/)|all\s+degree)/i;
const WORK_AUTH_RE = /(?:(?:must|need\s+to|required\s+to)\s+(?:be|have)\s+(?:legally\s+)?(?:authori[sz]ed|eligible)\s+to\s+work|work\s+authori[sz]ation\s+(?:in|for)\s+the|(?:will\s+not|won't|unable\s+to|cannot|can't|do(?:es)?\s+not)\s+(?:provide\s+|offer\s+)?(?:visa\s+)?sponsor|\bno\s+(?:visa\s+)?sponsorship|sponsorship\s+(?:is\s+)?not\s+(?:available|provided|offered)|without\s+(?:the\s+need\s+for\s+)?(?:visa\s+)?sponsorship|\b(?:u\.?s\.?|us|uk|british)\s+citizen(?:s|ship)?\b|security\s+clearance|green\s+card|currently\s+enrolled\s+(?:in|at)\s+(?:a|an)\s+(?:accredited\s+)?(?:u\.?s\.?|us|united\s+states|uk)\b|\bcpt\b|\bopt\b\s+(?:eligible|status))/i;
const SPONSOR_OK_RE = /(?:visa\s+sponsorship\s+(?:is\s+)?available|we\s+(?:will\s+|can\s+)?sponsor|relocation\s+(?:and\s+visa\s+)?support)/i;

function extractMinExperience(text) {
  if (!text) return null;
  const t = String(text).toLowerCase();
  // "Master's and 0 years; Bachelor's and 5 years": the bachelor's figure is the one that applies
  const E = eligibilityRules();
  const stated = E.statedMinimum.exec(t); // final, whatever else the text says
  if (stated) return parseInt(stated[1], 10);
  const byDegree = E.higherYears.test(t) ? [...t.matchAll(E.bachelorYears)].map((m) => parseInt(m[1], 10)) : [];
  if (byDegree.length) return ENTRY_TEXT_RE.test(t.replace(ZERO_TO_TWO_RE, ' ')) ? 0 : Math.min(...byDegree);
  const nums = [];
  for (const m of t.matchAll(EXP_RE)) nums.push(parseInt(m[1], 10));
  for (const m of t.matchAll(EXP_LEAD_RE)) nums.push(parseInt(m[1], 10));
  const valid = nums.filter((n) => n >= 0 && n <= 25);
  if (ENTRY_TEXT_RE.test(t)) valid.push(0);
  if (!valid.length) {
    for (const m of t.matchAll(EXP_LOOSE_RE)) {
      const n = parseInt(m[1], 10);
      if (n <= LOOSE_MAX_YEARS) valid.push(n);
    }
  }
  return valid.length ? Math.min(...valid) : null;
}

/**
 * Score one job. `skills` = profile skills; returns the same shape the routes already use
 * plus roleTier / locationStatus / keep.
 */
function scoreJob(job = {}, { skills = [], prefs = null, roleTier = null, locationStatus = null } = {}) {
  const p = prefs || getPreferences();
  const { extractSkillsFromText, normalizeSkillList } = require('./skillDictionary');
  const title = String(job.title || '').replace(/_/g, ' ');
  const description = String(job.description || '');
  const blob = `${title}\n${description}`;

  const tier = roleTier || classifyTitle(title, job.department).tier;
  const loc = locationStatus
    ? { status: locationStatus, reason: job.locationReason || '' }
    : evaluateLocation(job.location, p.locations, { title, keepAmbiguous: p.filtering.keep_ambiguous_locations !== false });

  // skills: whole-word matches of profile skills, and dictionary skills the JD wants
  const profileSkills = normalizeSkillList(skills);
  const lowerBlob = blob.toLowerCase().replace(/\s+/g, ' ');
  const matched = [];
  const seen = new Set();
  for (const s of profileSkills) {
    const k = skillKey(s);
    if (seen.has(k)) continue;
    if (skillPattern(k).test(lowerBlob)) { seen.add(k); matched.push(s); }
  }
  const missing = extractSkillsFromText(blob).filter((s) => !seen.has(skillKey(s))).slice(0, 8);
  const skillPts = 20 * Math.min(1, matched.length / 8);

  const exp = p.experience || {};
  const maxYears = typeof exp.max_years === 'number' ? exp.max_years : 1;
  const tolerance = Number(exp.tolerance_years || 0);
  const strict = exp.strict !== false;
  const entryTitle = isEntryTitle(title);
  const minExp = extractMinExperience(title) ?? extractMinExperience(`${description}\n${job.experienceReq || ''}`);
  let eligibility = 'eligible';
  const concerns = [];
  let excluded = false;
  if (minExp !== null && minExp > maxYears + tolerance) {
    if (entryTitle && minExp <= 2) concerns.push(`JD mentions ${minExp}+ years but the title is entry-level.`);
    else {
      eligibility = 'concern';
      concerns.push(`Job asks for ${minExp}+ years; you target ≤${maxYears}.`);
      if (strict) excluded = true;
    }
  }
  if (needsAdvancedDegree(description) || (PHD_ONLY_RE.test(description) && !UNDERGRAD_OK_RE.test(description))) {
    eligibility = 'mismatch';
    concerns.push("Requires a Master's / PhD / MBA.");
    excluded = true;
  }
  const batch = batchVerdict(title, description, p.graduation_year);
  if (batch === 'miss') {
    eligibility = 'mismatch';
    concerns.push(`Open to other graduating batches, not ${p.graduation_year}.`);
    excluded = true;
  }

  let locKey = loc.status === 'reject' ? 'reject' : loc.status;
  let authPenalty = 0;
  if (loc.status === 'match') {
    const home = homeCountry(p);
    const r = resolve(job.location);
    if (!r.countries.size) resolve(title, { titleMode: true }).countries.forEach((c) => r.countries.add(c));
    if (home && (r.countries.has(home) || (r.remote && !r.countries.size))) locKey = 'home';
    else if (WORK_AUTH_RE.test(description) && !SPONSOR_OK_RE.test(description)) {
      authPenalty = 18;
      concerns.push('Needs local work authorization / no visa sponsorship.');
      if (eligibility === 'eligible') eligibility = 'concern';
    }
  }

  const rolePts = ROLE_POINTS[tier] ?? 15;
  let levelPts = 15;
  if (entryTitle || minExp === 0 || batch === 'match') levelPts = 30;
  else if (minExp !== null && minExp <= maxYears + tolerance) levelPts = 22;
  const locPts = LOCATION_POINTS[locKey] || 0;
  const batchPts = batch === 'match' ? BATCH_BONUS : 0;
  const posted = job.postedAt ? new Date(job.postedAt).getTime() : NaN;
  const age = Number.isNaN(posted) ? null : Math.floor((Date.now() - posted) / 86400000);
  let stalePts = 0;
  if (age !== null && batch !== 'match') {
    const hit = STALE.find(([days]) => age > (entryTitle ? ENTRY_STALE_DAYS : days));
    stalePts = hit ? hit[1] : 0;
  }
  const raw = rolePts + levelPts + skillPts + locPts + batchPts - authPenalty - stalePts;
  let fit = Math.round(Math.min(100, Math.max(0, raw)) * 10) / 10;
  if (excluded) fit = Math.min(fit, 30);
  if (description.trim().length < MIN_DESCRIPTION_CHARS && minExp === null && !entryTitle) {
    concerns.push('No job description available, so the experience requirement is unchecked.');
    fit = Math.min(fit, HIGH_AT - 1);
  }
  if (minExp === null && !entryTitle && batch !== 'match' && eligibilityRules().experienced.test(description)) {
    concerns.push('States no years, but the wording asks for someone experienced.');
    fit = Math.min(fit, HIGH_AT - 1);
  }
  if (eligibilityRules().research.test(title) && !rules().entryStrong.test(title) && !acceptsUndergrad(description)) {
    concerns.push("Scientist / researcher role that never mentions a bachelor's degree: a long shot.");
    fit = Math.min(fit, HIGH_AT - 1);
  }
  let level = fit >= HIGH_AT ? 'HIGH' : fit >= MEDIUM_AT ? 'MEDIUM' : 'LOW';
  if (excluded) level = 'LOW';

  const skipped = skipReason(job.company, title, p);
  const keep = tier !== 'reject' && loc.status !== 'reject' && !skipped;
  const explanation = [
    `Match ${level} — fit ${Math.round(fit)}/100 (role ${tier} ${rolePts}, level ${levelPts}, skills ${Math.round(skillPts)}, location ${locKey} ${locPts}${batchPts ? `, your batch +${batchPts}` : ''}${stalePts ? `, posted ${age}d ago -${stalePts}` : ''}${authPenalty ? `, work-auth -${authPenalty}` : ''}).`,
    matched.length ? `Matched: ${matched.slice(0, 10).join(', ')}.` : '',
    missing.length ? `Missing: ${missing.slice(0, 6).join(', ')}.` : '',
    concerns.length ? `Concern: ${concerns.join(' ')}` : '',
    loc.reason ? `Location: ${loc.reason}.` : '',
  ].filter(Boolean).join(' ');

  return {
    keep,
    skipped,
    matchScore: Math.max(0, Math.min(100, Math.round(fit))),
    matchLevel: level,
    matchedSkills: matched,
    missingSkills: missing,
    eligibility,
    matchExplanation: explanation,
    roleTier: tier,
    locationStatus: loc.status,
    locationReason: loc.reason,
  };
}

module.exports = {
  resolve,
  parsePrefs,
  evaluateLocation,
  classifyTitle,
  isSeniorTitle,
  isEntryTitle,
  getPreferences,
  writePreferenceList,
  homeCountry,
  extractMinExperience,
  isSkippedCompany,
  skipReason,
  batchVerdict,
  needsAdvancedDegree,
  wantsExperienced: (text) => eligibilityRules().experienced.test(String(text || '')),
  scoreJob,
  PREFS_PATH,
};
