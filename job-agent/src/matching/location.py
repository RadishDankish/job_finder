"""Location filter (runs before any expensive role/LLM work).

Thin wrapper over src/matching/geo.py, which resolves every city / country / region /
ISO code in a location string against config/geo.json and compares the resulting
countries with the preferences. A job is rejected when it names only places outside
the preferences (e.g. "Shenzhen, cn", "Remote - Ireland", "Beijing OR Shanghai").
"""
from __future__ import annotations

import re
from urllib.parse import unquote

from .geo import evaluate, resolve

CITY_ALIASES = {
    "bengaluru": "bangalore", "bangalore": "bangalore", "gurugram": "gurgaon", "gurgaon": "gurgaon",
    "new delhi": "delhi", "delhi ncr": "delhi", "ncr": "delhi", "bombay": "mumbai", "madras": "chennai",
    "calcutta": "kolkata", "poona": "pune", "hyderabad": "hyderabad", "mumbai": "mumbai",
    "chennai": "chennai", "pune": "pune", "noida": "noida", "kolkata": "kolkata", "delhi": "delhi",
}


def normalize_token(loc: str) -> str:
    """Canonical city name for display/grouping (Bengaluru -> bangalore)."""
    n = re.sub(r"\s+", " ", (loc or "").lower().strip())
    for alias, canon in CITY_ALIASES.items():
        if alias in n:
            return canon
    return n


def posting_location(job: dict) -> str:
    """The job's location text. Workday lists multi-office jobs as "2 Locations" (or nothing) until
    the detail page is read; its URL still names the main office (/job/China-Shanghai/...)."""
    loc = str(job.get("location") or "").strip()
    if len(str(job.get("description") or "").strip()) < 200 and re.fullmatch(r"(?:\d+ locations?)?", loc, re.I):
        return workday_office(job.get("canonical_url")) or loc
    return loc


def workday_office(url: str | None) -> str:
    m = re.search(r"myworkdayjobs\.com/.*?/job/([^/]+)/", str(url or ""))
    office = re.sub(r"-+", " ", unquote(m.group(1))).strip() if m else ""
    return office if resolve(office).countries else ""


def location_status(job_location: str | None, preferred: list | None, keep_ambiguous: bool = True,
                    title: str | None = None) -> tuple[str, str]:
    """('match' | 'ambiguous' | 'reject', reason)."""
    status, reason = evaluate(job_location, preferred, title=title, keep_ambiguous=keep_ambiguous)
    if status == "ambiguous" and not keep_ambiguous:
        return "reject", reason
    return status, reason


def location_matches(job_location: str | None, preferred: list | None,
                     keep_ambiguous: bool = True, title: str | None = None) -> tuple[bool, str]:
    """Backward-compatible boolean form: ambiguous counts as a match only when keep_ambiguous."""
    status, reason = location_status(job_location, preferred, keep_ambiguous, title)
    return status != "reject", reason


__all__ = ["location_matches", "location_status", "normalize_token", "posting_location",
           "resolve", "workday_office"]
