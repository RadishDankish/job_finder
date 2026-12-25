"""Shared dataclasses: Company and Job (common normalized schema)."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib


def utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@dataclass
class Company:
    id: int | None = None
    name: str = ""
    career_url: str | None = None
    priority: str = "Medium"
    locations: str | None = None
    last_checked: str | None = None
    status: str = "pending"
    # Manual link-health verdict from the sheet ('Jobs visible', 'Blocked/unreachable', ...)
    visibility: str | None = None

    @staticmethod
    def from_excel_row(row: dict) -> "Company":
        priority = str(row.get("Priority") or "Medium").strip().title()
        if priority not in ("High", "Medium", "Low"):
            priority = "Medium"
        url = (row.get("Career URL") or "").strip() or None
        vis = (row.get("Visibility") or "").strip() or None
        return Company(
            name=str(row.get("Company") or "").strip(),
            career_url=url,
            priority=priority,
            locations=(row.get("Locations") or None),
            visibility=vis,
        )


# Shorter than this is a listing snippet, not a job description: nothing in it can
# confirm (or rule out) an experience requirement.
MIN_DESCRIPTION_CHARS = 200
# Requirements usually come last, after pages of company text: keep enough to reach them.
MAX_DESCRIPTION_CHARS = 20000
OLD_DESCRIPTION_CAPS = (4000, 8000)  # rows stored by earlier versions were cut at these lengths


@dataclass
class Job:
    company: str = ""
    title: str = ""
    location: str = ""
    url: str = ""
    description: str = ""
    external_job_id: str | None = None
    employment_type: str | None = None
    department: str | None = None
    posted_date: str | None = None
    deadline: str | None = None
    requirements: str | None = None
    preferred_qualifications: str | None = None
    experience_requirement: str | None = None
    salary: str | None = None
    platform: str = "generic"

    def canonical_url(self) -> str:
        return (self.url or "").strip()

    def stable_id(self) -> str:
        base = f"{self.company.strip().lower()}|{self.title.strip().lower()}|{self.location.strip().lower()}|{self.canonical_url().lower()}"
        if self.external_job_id:
            return str(self.external_job_id).strip()
        return "hash-" + hashlib.sha256(base.encode("utf-8")).hexdigest()[:24]

    def to_db_row(self, company_id: int) -> dict:
        from src.matching.dates import parse_posted

        now = utcnow_iso()
        return {
            "company_id": company_id,
            "external_job_id": self.stable_id(),
            "title": self.title,
            "canonical_url": self.canonical_url(),
            "location": self.location,
            "employment_type": self.employment_type,
            "department": self.department,
            "description": self.description,
            "requirements": self.requirements,
            "preferred_qualifications": self.preferred_qualifications,
            "experience_requirement": self.experience_requirement,
            "posted_date": parse_posted(self.posted_date),
            "deadline": self.deadline,
            "first_seen": now,
            "last_seen": now,
            "last_updated": now,
            "status": "NEW",
            "missed_runs": 0,
        }
