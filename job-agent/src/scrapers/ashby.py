"""Ashby adapter: free public posting API (no auth).

GET https://api.ashbyhq.com/posting-api/job-board/{board}
-> {"jobs": [{"id","title","department","team","location","secondaryLocations",
              "address":{"postalAddress":{"addressCountry",...}},"isRemote","workplaceType",
              "employmentType","jobUrl","descriptionPlain","publishedAt", ...}]}
"""
from __future__ import annotations

import re

from src.models import MAX_DESCRIPTION_CHARS, Job
from .base import BaseScraper, ScrapeOutcome


def _board_from_url(url: str) -> str | None:
    m = re.search(r"job-board/([A-Za-z0-9_\-\.]+)", url)
    if m:
        return m.group(1)
    m = re.search(r"ashbyhq\.com/([A-Za-z0-9_\-\.]+)", url)
    if m and m.group(1) not in ("posting-api",):
        return m.group(1)
    return None


def _location(item: dict) -> str:
    parts: list[str] = []
    primary = str(item.get("location") or item.get("locationName") or "").strip()
    if primary:
        parts.append(primary)
    for sec in item.get("secondaryLocations") or []:
        name = str((sec or {}).get("location") or (sec or {}).get("locationName") or "").strip()
        if name and name not in parts:
            parts.append(name)
    loc = "; ".join(parts)
    country = str(((item.get("address") or {}).get("postalAddress") or {}).get("addressCountry") or "").strip()
    if country and country.lower() not in loc.lower():
        loc = f"{loc}, {country}" if loc else country
    if (item.get("isRemote") or str(item.get("workplaceType") or "").lower() == "remote") \
            and "remote" not in loc.lower():
        loc = f"{loc} (Remote)" if loc else "Remote"
    return loc


class AshbyScraper(BaseScraper):
    platform = "ashby"

    def scrape(self, company: str, career_url: str, board: str | None = None, **kwargs) -> ScrapeOutcome:
        board = board or _board_from_url(career_url)
        if not board:
            board = re.sub(r"[^a-z0-9]", "", company.lower())
        api_url = f"https://api.ashbyhq.com/posting-api/job-board/{board}"
        try:
            resp = self.polite_get(api_url, headers={"Accept": "application/json"})
            if resp.status_code == 404:
                return ScrapeOutcome([], error=f"ashby board not found: {board}")
            resp.raise_for_status()
            data = resp.json()
        except Exception as e:
            return ScrapeOutcome([], error=f"ashby api failed for {board}: {e}")
        jobs: list[Job] = []
        for item in data.get("jobs", []):
            if item.get("isListed") is False:
                continue
            jobs.append(
                Job(
                    company=company,
                    title=str(item.get("title") or "").strip(),
                    location=_location(item),
                    url=str(item.get("jobUrl") or api_url),
                    description=str(item.get("descriptionPlain") or "")[:MAX_DESCRIPTION_CHARS],
                    external_job_id=str(item.get("id")),
                    employment_type=item.get("employmentType"),
                    department=item.get("department") or item.get("departmentName") or item.get("team"),
                    posted_date=item.get("publishedAt"),
                    salary=item.get("compensationTierSummary"),
                    platform="ashby",
                )
            )
        return ScrapeOutcome(jobs)
