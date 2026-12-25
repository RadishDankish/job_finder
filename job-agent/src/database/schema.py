"""SQLite schema for the job discovery agent (per spec section 9)."""
from __future__ import annotations

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS companies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    career_url TEXT,
    priority TEXT DEFAULT 'Medium',
    locations TEXT,
    last_checked TEXT,
    status TEXT DEFAULT 'pending'
);

CREATE TABLE IF NOT EXISTS jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_id INTEGER NOT NULL REFERENCES companies(id),
    external_job_id TEXT NOT NULL,
    title TEXT NOT NULL,
    canonical_url TEXT NOT NULL,
    location TEXT DEFAULT '',
    employment_type TEXT,
    department TEXT,
    description TEXT DEFAULT '',
    requirements TEXT,
    preferred_qualifications TEXT,
    experience_requirement TEXT,
    posted_date TEXT,
    deadline TEXT,
    first_seen TEXT NOT NULL,
    last_seen TEXT NOT NULL,
    last_updated TEXT NOT NULL,
    status TEXT DEFAULT 'NEW',
    missed_runs INTEGER DEFAULT 0,
    UNIQUE(company_id, external_job_id)
);

CREATE TABLE IF NOT EXISTS job_requirements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    requirement TEXT NOT NULL,
    requirement_type TEXT DEFAULT 'OTHER',
    importance TEXT DEFAULT 'preferred'
);

CREATE TABLE IF NOT EXISTS user_preferences (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    locations TEXT,
    roles TEXT,
    employment_types TEXT,
    max_experience REAL
);

CREATE TABLE IF NOT EXISTS resume_profile (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    resume_version TEXT NOT NULL,
    skills TEXT,
    projects TEXT,
    education TEXT,
    experience TEXT,
    certifications TEXT,
    embedding TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS job_matches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    resume_version TEXT,
    role_match TEXT,
    location_match INTEGER DEFAULT 0,
    skill_match REAL DEFAULT 0,
    eligibility TEXT DEFAULT 'unknown',
    match_level TEXT DEFAULT 'LOW',
    match_explanation TEXT,
    matched_skills TEXT,
    missing_skills TEXT,
    created_at TEXT NOT NULL,
    fit_score REAL DEFAULT 0,
    role_tier TEXT,
    location_status TEXT,
    location_reason TEXT
);

CREATE TABLE IF NOT EXISTS scrape_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_id INTEGER REFERENCES companies(id),
    started_at TEXT NOT NULL,
    completed_at TEXT,
    jobs_found INTEGER DEFAULT 0,
    new_jobs INTEGER DEFAULT 0,
    updated_jobs INTEGER DEFAULT 0,
    expired_jobs INTEGER DEFAULT 0,
    status TEXT DEFAULT 'ok',
    error TEXT
);

CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL,
    jobs_included INTEGER DEFAULT 0,
    email_address TEXT,
    status TEXT DEFAULT 'pending'
);

-- Persistent LLM verdict cache (exact + RAG-similar reuse across runs).
-- key: exact prompt hash. embedding: JSON vector for similarity search.
CREATE TABLE IF NOT EXISTS llm_cache (
    key TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    title TEXT,
    response TEXT NOT NULL,
    embedding TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_llm_cache_kind ON llm_cache(kind);
"""
