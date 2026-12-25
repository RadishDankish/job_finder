"""Eightfold career sites (Microsoft, Netflix, Qualcomm ...) — public JSON used by their own UI.

board = "host|domain|api" where api is:
  pcsx: GET https://{host}/api/pcsx/search?domain={domain}&query=&location=India&start=0&num=10
        -> {"data": {"count", "positions": [{"id","name","locations","standardizedLocations",
                                             "postedTs","department","positionUrl"}]}}
        detail: /api/pcsx/position_details?position_id=ID&domain={domain}&hl=en -> data.jobDescription
  v2:   GET https://{host}/api/apply/v2/jobs?domain={domain}&start=0&num=10
        -> {"count", "positions": [{"id","name","location","locations","job_description",
                                     "canonicalPositionUrl","t_create"}]}
These endpoints rate-limit aggressively (HTTP 429), so requests are paced and retried.
"""
from __future__ import annotations

import time

from src.models import MAX_DESCRIPTION_CHARS, Job
from .base import BaseScraper, ScrapeOutcome, clean_text, needs_detail

PAGE = 10
HOME_MAX = 800          # every posting in the home country (up to this many)
ABROAD_QUERIES = ["intern", "graduate", "software engineer", "machine learning", "data scientist"]
ABROAD_MAX_PER_QUERY = 60
DETAIL_CAP = 150
PACE = 1.1


class EightfoldScraper(BaseScraper):
    platform = "eightfold"

    def _get(self, url: str, params: dict) -> dict | None:
        for attempt in range(4):
            time.sleep(PACE)
            resp = self.session.get(url, params=params, timeout=self.timeout,
                                    headers={"Accept": "application/json"})
            if resp.status_code == 429:
                time.sleep(4 * (attempt + 1))
                continue
            resp.raise_for_status()
            try:
                return resp.json()
            except ValueError:
                return None
        return None

    def scrape(self, company: str, career_url: str, board: str | None = None,
               country_names: list[str] | None = None, title_filter=None,
               location_rank=None, described=None, **kwargs) -> ScrapeOutcome:
        try:
            host, domain, api = (board or "").split("|")
        except ValueError:
            return ScrapeOutcome([], error=f"eightfold: bad board spec {board!r}")
        names = country_names or ["India"]
        positions: dict[str, dict] = {}
        errors: list[str] = []

        def run(query: str, location: str, cap: int) -> bool:
            """True when every posting the board counts for this search was collected."""
            start = total = 0
            ids: set[str] = set()
            while start < cap:
                if api == "pcsx":
                    data = self._get(f"https://{host}/api/pcsx/search",
                                     {"domain": domain, "query": query, "location": location,
                                      "start": start, "num": PAGE})
                    block = (data or {}).get("data") or {}
                    batch, count = block.get("positions") or [], int(block.get("count") or 0)
                else:
                    data = self._get(f"https://{host}/api/apply/v2/jobs",
                                     {"domain": domain, "query": query, "location": location,
                                      "start": start, "num": PAGE})
                    batch, count = (data or {}).get("positions") or [], int((data or {}).get("count") or 0)
                total = max(total, count)
                for p in batch:
                    ids.add(str(p.get("id")))
                    positions.setdefault(str(p.get("id")), p)
                start += PAGE
                if not batch or start >= total:
                    break
            return len(ids) >= total

        complete = False
        try:
            for i, loc in enumerate(names):
                if i == 0:
                    complete = run("", loc, HOME_MAX)
                else:
                    for q in ABROAD_QUERIES:
                        run(q, loc, ABROAD_MAX_PER_QUERY)
        except Exception as e:
            errors.append(str(e)[:120])

        jobs: list[Job] = []
        details = 0
        for pid, p in positions.items():
            title = str(p.get("name") or p.get("posting_name") or "").strip()
            locs = p.get("locations") or ([p.get("location")] if p.get("location") else [])
            std = p.get("standardizedLocations") or []
            loc = "; ".join(str(x) for x in (locs or std) if x)
            if std and not locs:
                loc = "; ".join(std)
            desc = clean_text(str(p.get("job_description") or ""))
            ext_id = str(p.get("displayJobId") or pid)
            if not desc and details < DETAIL_CAP and needs_detail(
                    title, loc, ext_id, title_filter=title_filter,
                    location_rank=location_rank, described=described):
                details += 1
                try:
                    if api == "pcsx":
                        d = self._get(f"https://{host}/api/pcsx/position_details",
                                      {"position_id": pid, "domain": domain, "hl": "en"})
                        desc = clean_text(str(((d or {}).get("data") or {}).get("jobDescription") or ""))
                    else:
                        d = self._get(f"https://{host}/api/apply/v2/jobs/{pid}", {"domain": domain})
                        desc = clean_text(str((d or {}).get("job_description") or ""))
                except Exception:
                    pass
            url = p.get("canonicalPositionUrl") or p.get("publicUrl") or ""
            if not url:
                path = p.get("positionUrl") or f"/careers/job/{pid}"
                url = f"https://{host}{path}"
            posted = p.get("postedTs") or p.get("t_create")
            jobs.append(Job(company=company, title=title, location=loc, url=str(url),
                            description=desc[:MAX_DESCRIPTION_CHARS], external_job_id=ext_id,
                            department=p.get("department"),
                            posted_date=str(posted) if posted else None, platform="eightfold"))
        err = None
        if errors:
            err = f"eightfold partial: {errors[0]}" if jobs else f"eightfold failed: {errors[0]}"
        return ScrapeOutcome(jobs, err, truncated=not complete or len(names) > 1)
