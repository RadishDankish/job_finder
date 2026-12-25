"""Repository: upserts for companies/jobs, new/updated/expired detection, match storage."""
from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from typing import Iterable

from src.matching.dates import parse_posted
from src.matching.text import HAS_HTML, clean_text
from src.models import MIN_DESCRIPTION_CHARS, OLD_DESCRIPTION_CAPS, Company, Job, utcnow_iso


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


class Repository:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    # ---- companies ----
    def upsert_company(self, company: Company) -> int:
        cur = self.conn.execute("SELECT id FROM companies WHERE name = ?", (company.name,))
        row = cur.fetchone()
        if row:
            self.conn.execute(
                "UPDATE companies SET career_url=COALESCE(?, career_url), priority=?, locations=?, status=? WHERE id=?",
                (company.career_url, company.priority, company.locations, company.status, row["id"]),
            )
            self.conn.commit()
            return int(row["id"])
        cur = self.conn.execute(
            "INSERT INTO companies (name, career_url, priority, locations, status) VALUES (?,?,?,?,?)",
            (company.name, company.career_url, company.priority, company.locations, company.status),
        )
        self.conn.commit()
        return int(cur.lastrowid)

    def update_company_check(self, company_id: int, career_url: str | None, status: str) -> None:
        self.conn.execute(
            "UPDATE companies SET last_checked=?, status=?, career_url=COALESCE(?, career_url) WHERE id=?",
            (_now(), status, career_url, company_id),
        )
        self.conn.commit()

    def list_companies(self) -> list[dict]:
        return [dict(r) for r in self.conn.execute("SELECT * FROM companies ORDER BY id")]

    def known_career_urls(self) -> dict[str, str]:
        """name.lower() -> career_url for companies with a stored URL.

        Lets daily runs skip re-discovery when the sheet has no URL.
        """
        out: dict[str, str] = {}
        for r in self.conn.execute(
                "SELECT name, career_url FROM companies WHERE career_url IS NOT NULL AND career_url != ''"):
            out[str(r["name"]).strip().lower()] = str(r["career_url"])
        return out

    # ---- scrape runs ----
    def start_run(self, company_id: int) -> int:
        cur = self.conn.execute(
            "INSERT INTO scrape_runs (company_id, started_at, status) VALUES (?,?,?)",
            (company_id, _now(), "running"),
        )
        self.conn.commit()
        return int(cur.lastrowid)

    def finish_run(self, run_id: int, *, jobs_found=0, new_jobs=0, updated_jobs=0,
                   expired_jobs=0, status="ok", error=None) -> None:
        self.conn.execute(
            """UPDATE scrape_runs SET completed_at=?, jobs_found=?, new_jobs=?,
               updated_jobs=?, expired_jobs=?, status=?, error=? WHERE id=?""",
            (_now(), jobs_found, new_jobs, updated_jobs, expired_jobs, status, error, run_id),
        )
        self.conn.commit()

    # ---- jobs ----
    def described_job_ids(self, company_id: int) -> set[str]:
        """External ids whose full description is already stored (no need to fetch it again).

        Descriptions an earlier version cut short do not count, so they are fetched once more."""
        return {str(r["external_job_id"]) for r in self.conn.execute(
            "SELECT external_job_id FROM jobs WHERE company_id=? AND length(coalesce(description,'')) >= ? "
            f"AND length(description) NOT IN ({','.join('?' * len(OLD_DESCRIPTION_CAPS))})",
            (company_id, MIN_DESCRIPTION_CHARS, *OLD_DESCRIPTION_CAPS))}

    def sync_jobs(self, company_id: int, jobs: Iterable[Job], complete: bool = True) -> dict:
        """Insert new jobs, update changed ones, mark missing as suspected/expired.

        complete=False (the scrape failed or returned only part of the board): a job that is
        absent proves nothing, so no job is marked missing.

        Returns counts: {found, new, updated, expired}
        """
        now = utcnow_iso()
        seen_ids: set[str] = set()
        new_count = 0
        updated_count = 0

        for job in jobs:
            sid = job.stable_id()
            seen_ids.add(sid)
            row = self.conn.execute(
                "SELECT * FROM jobs WHERE company_id=? AND external_job_id=?",
                (company_id, sid),
            ).fetchone()
            db_row = job.to_db_row(company_id)
            if row is None:
                self.conn.execute(
                    """INSERT INTO jobs (company_id, external_job_id, title, canonical_url, location,
                       employment_type, department, description, requirements, preferred_qualifications,
                       experience_requirement, posted_date, deadline, first_seen, last_seen, last_updated,
                       status, missed_runs)
                       VALUES (:company_id, :external_job_id, :title, :canonical_url, :location,
                       :employment_type, :department, :description, :requirements, :preferred_qualifications,
                       :experience_requirement, :posted_date, :deadline, :first_seen, :last_seen, :last_updated,
                       :status, :missed_runs)""",
                    db_row,
                )
                new_count += 1
            else:
                if (len(db_row["description"] or "") < MIN_DESCRIPTION_CHARS
                        <= len(row["description"] or "")):
                    # listing-only view (detail page not fetched this time): keep the details we have
                    for col in ("description", "location", "employment_type"):
                        db_row[col] = row[col] or db_row[col]
                old_posted = parse_posted(row["posted_date"])
                if old_posted and "+" in str(job.posted_date or "") and old_posted < (db_row["posted_date"] or "9"):
                    db_row["posted_date"] = old_posted  # "30+ Days Ago" would stay 30 days old forever
                changed = (
                    row["title"] != db_row["title"]
                    or row["location"] != db_row["location"]
                    or (row["description"] or "") != (db_row["description"] or "")
                    or row["canonical_url"] != db_row["canonical_url"]
                )
                status = row["status"]
                if status in ("CLOSED", "EXPIRED", "SUSPECTED_CLOSED"):
                    status = "UPDATED"  # re-appeared: judge it again
                elif changed and status != "NEW":
                    status = "UPDATED"
                elif status == "NEW":
                    pass  # stay NEW until notified once
                else:
                    status = "ACTIVE"
                self.conn.execute(
                    """UPDATE jobs SET title=:title, canonical_url=:canonical_url, location=:location,
                       employment_type=:employment_type, department=:department, description=:description,
                       requirements=:requirements, preferred_qualifications=:preferred_qualifications,
                       experience_requirement=:experience_requirement, posted_date=:posted_date,
                       deadline=:deadline, last_seen=:last_seen, last_updated=:last_updated,
                       status=:status, missed_runs=0
                       WHERE company_id=:company_id AND external_job_id=:external_job_id""",
                    {**db_row, "last_seen": now,
                     "last_updated": now if changed else row["last_updated"], "status": status},
                )
                if changed:
                    updated_count += 1

        # Expiration: jobs of this company not seen in this run
        expired_count = 0
        threshold = 2
        try:
            import yaml  # optional; default threshold 2
        except Exception:
            pass
        existing = self.conn.execute(
            "SELECT id, external_job_id, status, missed_runs FROM jobs WHERE company_id=? AND status NOT IN ('CLOSED','EXPIRED')",
            (company_id,),
        ).fetchall() if complete else []
        for r in existing:
            if r["external_job_id"] in seen_ids:
                continue
            missed = int(r["missed_runs"] or 0) + 1
            if missed >= threshold:
                self.conn.execute(
                    "UPDATE jobs SET missed_runs=?, status='EXPIRED', last_updated=? WHERE id=?",
                    (missed, now, r["id"]),
                )
                expired_count += 1
            else:
                self.conn.execute(
                    "UPDATE jobs SET missed_runs=?, status='SUSPECTED_CLOSED' WHERE id=?",
                    (missed, r["id"]),
                )
        self.conn.commit()
        return {"found": len(seen_ids), "new": new_count, "updated": updated_count, "expired": expired_count}

    def get_new_jobs(self, company_id: int | None = None, limit: int = 500) -> list[dict]:
        q = "SELECT j.*, c.name AS company_name FROM jobs j JOIN companies c ON c.id=j.company_id WHERE j.status IN ('NEW','UPDATED')"
        params: list = []
        if company_id is not None:
            q += " AND j.company_id=?"
            params.append(company_id)
        q += " ORDER BY j.last_seen DESC LIMIT ?"
        params.append(limit)
        return [dict(r) for r in self.conn.execute(q, params)]

    def mark_notified(self, job_ids: list[int]) -> None:
        if not job_ids:
            return
        now = utcnow_iso()
        self.conn.executemany(
            "UPDATE jobs SET status=CASE WHEN status='NEW' THEN 'ACTIVE' WHEN status='UPDATED' THEN 'ACTIVE' ELSE status END, last_updated=? WHERE id=?",
            [(now, j) for j in job_ids],
        )
        self.conn.commit()

    # ---- matches / prefs / resume ----
    def save_match(self, job_id: int, match: dict, commit: bool = True) -> None:
        """One current match row per job (re-scoring replaces the old verdict)."""
        self.conn.execute("DELETE FROM job_matches WHERE job_id=?", (job_id,))
        self.conn.execute(
            """INSERT INTO job_matches (job_id, resume_version, role_match, location_match, skill_match,
               eligibility, match_level, match_explanation, matched_skills, missing_skills, created_at,
               fit_score, role_tier, location_status, location_reason)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                job_id,
                match.get("resume_version"),
                match.get("role_match"),
                int(bool(match.get("location_match"))),
                float(match.get("skill_match") or 0),
                match.get("eligibility", "unknown"),
                match.get("match_level", "LOW"),
                match.get("match_explanation", ""),
                json.dumps(match.get("matched_skills", [])),
                json.dumps(match.get("missing_skills", [])),
                _now(),
                float(match.get("fit_score") or 0),
                match.get("role_tier"),
                match.get("location_status"),
                match.get("location_reason"),
            ),
        )
        if commit:
            self.conn.commit()

    def delete_match(self, job_id: int, commit: bool = True) -> None:
        self.conn.execute("DELETE FROM job_matches WHERE job_id=?", (job_id,))
        if commit:
            self.conn.commit()

    def drop_duplicate_matches(self) -> set[int]:
        """Keep one match per real opening; returns the job ids dropped.

        Duplicates: the same link under two companies (Broadcom / VMware share a board), or one
        company posting the same title, place and description several times (newest kept)."""
        rows = self.conn.execute(
            """SELECT j.id, j.company_id, j.title, j.location, j.canonical_url,
                      CASE WHEN length(j.description) >= ? THEN j.description END AS description
               FROM job_matches m JOIN jobs j ON j.id = m.job_id
               WHERE j.status IN ('NEW','UPDATED','ACTIVE')
               ORDER BY coalesce(j.posted_date, substr(j.first_seen, 1, 10)) DESC, j.id""",
            (MIN_DESCRIPTION_CHARS,)).fetchall()
        seen: set = set()
        dropped: set[int] = set()
        for r in rows:
            keys: list = [r["canonical_url"].lower()]
            if r["description"]:
                keys.append((r["company_id"], r["title"].lower(), r["location"], hash(r["description"])))
            if any(k in seen for k in keys):
                dropped.add(r["id"])
            seen.update(keys)
        self.conn.executemany("DELETE FROM job_matches WHERE job_id=?", [(i,) for i in dropped])
        self.conn.commit()
        return dropped

    def latest_seen(self) -> str:
        """When any job was last seen on its board = the latest run ('' for an empty database)."""
        return self.conn.execute("SELECT max(last_seen) FROM jobs").fetchone()[0] or ""

    def normalize_posted_dates(self) -> int:
        """Rewrite dates stored by earlier versions ("Posted 5 Days Ago", epoch numbers) as YYYY-MM-DD."""
        rows = self.conn.execute(
            "SELECT id, posted_date, last_seen FROM jobs WHERE posted_date IS NOT NULL "
            "AND posted_date NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'").fetchall()
        self.conn.executemany(
            "UPDATE jobs SET posted_date=? WHERE id=?",
            [(parse_posted(r["posted_date"], datetime.fromisoformat(r["last_seen"]).date()), r["id"])
             for r in rows])
        self.conn.commit()
        return len(rows)

    def strip_stored_html(self) -> int:
        """Descriptions saved by earlier versions still held HTML, which hid "<b>15</b>+ years"."""
        rows = [(clean_text(r["description"]), r["id"]) for r in self.conn.execute(
            "SELECT id, description FROM jobs WHERE status IN ('NEW','UPDATED','ACTIVE') "
            "AND (description LIKE '%</%' OR description LIKE '%&%;%')") if HAS_HTML.search(r["description"])]
        self.conn.executemany("UPDATE jobs SET description=? WHERE id=?", rows)
        self.conn.commit()
        return len(rows)

    def share_descriptions(self) -> int:
        """One board listed under two companies (Accenture twice): details fetched for one copy also
        fill the other, or the empty copy outranks the one whose "3 years required" is known."""
        cur = self.conn.execute(
            """UPDATE jobs SET description=d.description, location=d.location
               FROM (SELECT canonical_url, description, location, max(last_updated) FROM jobs
                     WHERE length(description) >= ? GROUP BY canonical_url) AS d
               WHERE jobs.canonical_url = d.canonical_url AND length(coalesce(jobs.description,'')) < ?
                 AND jobs.status IN ('NEW','UPDATED','ACTIVE')""",
            (MIN_DESCRIPTION_CHARS, MIN_DESCRIPTION_CHARS))
        self.conn.commit()
        return cur.rowcount

    def get_active_jobs(self) -> list[dict]:
        """Every job still listed on its board (for --rescore)."""
        q = ("SELECT j.*, c.name AS company_name FROM jobs j JOIN companies c ON c.id=j.company_id "
             "WHERE j.status IN ('NEW','UPDATED','ACTIVE')")
        return [dict(r) for r in self.conn.execute(q)]

    def save_preferences(self, prefs: dict) -> None:
        self.conn.execute(
            """INSERT INTO user_preferences (id, locations, roles, employment_types, max_experience)
               VALUES (1,?,?,?,?)
               ON CONFLICT(id) DO UPDATE SET locations=excluded.locations, roles=excluded.roles,
               employment_types=excluded.employment_types, max_experience=excluded.max_experience""",
            (
                json.dumps(prefs.get("locations", [])),
                json.dumps(prefs.get("roles", [])),
                json.dumps(prefs.get("employment_types", [])),
                (prefs.get("experience") or {}).get("max_years"),
            ),
        )
        self.conn.commit()

    def save_resume_profile(self, profile: dict) -> None:
        self.conn.execute(
            """INSERT INTO resume_profile (resume_version, skills, projects, education, experience,
               certifications, embedding, created_at) VALUES (?,?,?,?,?,?,?,?)""",
            (
                profile.get("resume_version", "v1"),
                json.dumps(profile.get("skills", [])),
                json.dumps(profile.get("projects", [])),
                json.dumps(profile.get("education", "")),
                json.dumps(profile.get("experience", "")),
                json.dumps(profile.get("certifications", [])),
                profile.get("embedding"),
                _now(),
            ),
        )
        self.conn.commit()

    def record_notification(self, jobs_included: int, email: str, status: str) -> None:
        self.conn.execute(
            "INSERT INTO notifications (created_at, jobs_included, email_address, status) VALUES (?,?,?,?)",
            (_now(), jobs_included, email, status),
        )
        self.conn.commit()
