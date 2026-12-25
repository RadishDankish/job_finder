"""Greenhouse adapter: uses the free public Boards API (no auth)."""
from __future__ import annotations

import re

from src.models import MAX_DESCRIPTION_CHARS, Job
from src.matching.geo import resolve
from .base import BaseScraper, ScrapeOutcome, clean_text


def _board_from_url(url: str) -> str | None:
    m = re.search(r"boards(?:-api)?\.greenhouse\.io/(?:v1/boards/)?([A-Za-z0-9_\-]+)", url)
    if m:
        return m.group(1)
    m = re.search(r"job-boards\.greenhouse\.io/([A-Za-z0-9_\-]+)", url)
    if m:
        return m.group(1)
    return None


class GreenhouseScraper(BaseScraper):
    platform = "greenhouse"

    def scrape(self, company: str, career_url: str, board: str | None = None, **kwargs) -> ScrapeOutcome:
        board = board or _board_from_url(career_url)
        if not board:
            # career_url might be a marketing page; try company slug as board token
            board = re.sub(r"[^a-z0-9]", "", company.lower())
        api_url = f"https://boards-api.greenhouse.io/v1/boards/{board}/jobs?content=true"
        try:
            resp = self.polite_get(api_url, headers={"Accept": "application/json"})
            if resp.status_code == 404:
                return ScrapeOutcome([], error=f"greenhouse board not found: {board}")
            resp.raise_for_status()
            data = resp.json()
        except Exception as e:
            return ScrapeOutcome([], error=f"greenhouse api failed for {board}: {e}")
        jobs: list[Job] = []
        for item in data.get("jobs", []):
            loc = (item.get("location") or {}).get("name", "") if isinstance(item.get("location"), dict) else str(item.get("location") or "")
            if not resolve(loc).has_place:
                # "Hybrid" / "In-Office" / "Remote": the real places are in the offices list
                offices = [str(o.get("name") or "") for o in item.get("offices") or []]
                if any(resolve(o).has_place for o in offices):
                    loc = "; ".join(offices) + (f" ({loc.strip()})" if loc.strip() else "")
            depts = item.get("departments") or []
            dept = depts[0].get("name") if depts else None
            desc = clean_text(item.get("content") or "")
            jobs.append(
                Job(
                    company=company,
                    title=str(item.get("title") or "").strip(),
                    location=loc.strip(),
                    url=str(item.get("absolute_url") or api_url),
                    description=desc[:MAX_DESCRIPTION_CHARS],
                    external_job_id=str(item.get("id")),
                    employment_type=None,
                    department=dept,
                    posted_date=item.get("first_published"),
                    platform="greenhouse",
                )
            )
        return ScrapeOutcome(jobs)
