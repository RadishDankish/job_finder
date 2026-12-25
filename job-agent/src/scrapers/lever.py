"""Lever adapter: uses the free public postings API (no auth)."""
from __future__ import annotations

import re

from src.models import MAX_DESCRIPTION_CHARS, Job
from .base import BaseScraper, ScrapeOutcome, clean_text


def _board_from_url(url: str) -> str | None:
    m = re.search(r"api\.lever\.co/v0/postings/([A-Za-z0-9_\-]+)", url)
    if m:
        return m.group(1)
    m = re.search(r"jobs\.lever\.co/([A-Za-z0-9_\-]+)", url)
    if m:
        return m.group(1)
    return None


def _lists_text(lists) -> str:
    """Lever 'lists' are [{"text": "Requirements", "content": "<li>..</li>"}, ...]."""
    out = []
    for item in lists or []:
        if isinstance(item, dict):
            head = str(item.get("text") or "").strip()
            body = clean_text(str(item.get("content") or ""))
            out.append(f"{head}\n{body}".strip())
        elif item:
            out.append(clean_text(str(item)))
    return "\n\n".join(x for x in out if x)


class LeverScraper(BaseScraper):
    platform = "lever"

    def scrape(self, company: str, career_url: str, board: str | None = None, **kwargs) -> ScrapeOutcome:
        board = board or _board_from_url(career_url)
        if not board or board.lower() == "v0":
            board = re.sub(r"[^a-z0-9]", "", company.lower())
        api_url = f"https://api.lever.co/v0/postings/{board}?mode=json"
        try:
            resp = self.polite_get(api_url, headers={"Accept": "application/json"})
            if resp.status_code == 404:
                return ScrapeOutcome([], error=f"lever board not found: {board}")
            resp.raise_for_status()
            items = resp.json()
            if isinstance(items, dict):
                items = [items]
        except Exception as e:
            return ScrapeOutcome([], error=f"lever api failed for {board}: {e}")
        jobs: list[Job] = []
        for item in items or []:
            try:
                cats = item.get("categories") or {}
                locs = cats.get("allLocations") or ([cats.get("location")] if cats.get("location") else [])
                loc = "; ".join(str(x) for x in locs if x)
                country = str(item.get("country") or "").strip()
                if country and country.lower() not in loc.lower():
                    loc = f"{loc}, {country}" if loc else country
                if str(item.get("workplaceType") or "").lower() == "remote" and "remote" not in loc.lower():
                    loc = f"{loc} (Remote)" if loc else "Remote"
                desc = str(item.get("descriptionPlain") or "") or clean_text(item.get("description") or "")
                full = "\n\n".join(x for x in (desc, _lists_text(item.get("lists")),
                                               str(item.get("additionalPlain") or "")) if x).strip()
                jobs.append(Job(
                    company=company,
                    title=str(item.get("text") or "").strip(),
                    location=loc.strip(),
                    url=str(item.get("hostedUrl") or item.get("applyUrl") or api_url),
                    description=full[:MAX_DESCRIPTION_CHARS],
                    external_job_id=str(item.get("id")),
                    employment_type=cats.get("commitment"),
                    department=cats.get("department") or cats.get("team"),
                    posted_date=str(item.get("createdAt")) if item.get("createdAt") else None,
                    platform="lever",
                ))
            except Exception:
                continue  # one malformed posting never sinks the whole board
        return ScrapeOutcome(jobs)
