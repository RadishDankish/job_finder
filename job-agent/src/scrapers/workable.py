"""Workable adapter: public JSON used by apply.workable.com (no auth).

List:   POST https://apply.workable.com/api/v3/accounts/{slug}/jobs
        body {"query": "", "location": [], "department": [], "worktype": [], "remote": [], "token": <next>}
        -> {"total", "results": [{"shortcode","title","location":{"city","region","country"},
                                  "remote","employment_type","published", ...}], "nextPage"}
Detail: GET  https://apply.workable.com/api/v2/accounts/{slug}/jobs/{shortcode}
        -> {"description","requirements","benefits", ...}
"""
from __future__ import annotations

import re
import time

from src.models import MAX_DESCRIPTION_CHARS, Job
from .base import BaseScraper, ScrapeOutcome, clean_text, needs_detail

DETAIL_CAP = 40


def _slug_from_url(url: str) -> str | None:
    m = re.search(r"apply\.workable\.com/(?:api/v\d/accounts/)?([A-Za-z0-9_\-]+)", url or "")
    return m.group(1) if m and m.group(1) not in ("api", "j") else None


class WorkableScraper(BaseScraper):
    platform = "workable"

    def scrape(self, company: str, career_url: str, board: str | None = None, limit: int = 500,
               title_filter=None, location_rank=None, described=None, **kwargs) -> ScrapeOutcome:
        slug = board or _slug_from_url(career_url) or re.sub(r"[^a-z0-9]", "", company.lower())
        api = f"https://apply.workable.com/api/v3/accounts/{slug}/jobs"
        items: list[dict] = []
        token = None
        try:
            while len(items) < limit:
                body = {"query": "", "location": [], "department": [], "worktype": [], "remote": []}
                if token:
                    body["token"] = token
                for attempt in range(4):
                    time.sleep(0.4 + 5 * attempt)
                    resp = self.session.post(api, json=body, timeout=self.timeout,
                                             headers={"Accept": "application/json", "Content-Type": "application/json"})
                    if resp.status_code != 429:
                        break
                if resp.status_code == 404:
                    return ScrapeOutcome([], error=f"workable account not found: {slug}")
                resp.raise_for_status()
                data = resp.json()
                items.extend(data.get("results") or [])
                token = data.get("nextPage")
                if not token or not data.get("results"):
                    break
        except Exception as e:
            if not items:
                # the search API rate-limits hard; the public widget feed is a lighter fallback
                try:
                    w = self.session.get(f"https://apply.workable.com/api/v1/widget/accounts/{slug}",
                                         timeout=self.timeout, headers={"Accept": "application/json"})
                    w.raise_for_status()
                    for j in w.json().get("jobs") or []:
                        items.append({"shortcode": j.get("shortcode"), "title": j.get("title"),
                                      "location": {"city": j.get("city"), "region": j.get("state"),
                                                   "country": j.get("country")},
                                      "remote": j.get("telecommuting"),
                                      "employment_type": j.get("employment_type"),
                                      "department": j.get("department"),
                                      "published": j.get("published_on")})
                except Exception:
                    return ScrapeOutcome([], error=f"workable failed for {slug}: {e}")
        jobs: list[Job] = []
        details = 0
        for it in items[:limit]:
            code = str(it.get("shortcode") or "")
            title = str(it.get("title") or "").strip()
            loc = it.get("location") or {}
            parts = [loc.get("city"), loc.get("region"), loc.get("country")]
            location = ", ".join(str(x) for x in parts if x)
            if it.get("remote") and "remote" not in location.lower():
                location = f"{location} (Remote)" if location else "Remote"
            desc = ""
            if code and details < DETAIL_CAP and needs_detail(
                    title, location, code, title_filter=title_filter,
                    location_rank=location_rank, described=described):
                details += 1
                try:
                    time.sleep(0.3)
                    d = self.session.get(f"https://apply.workable.com/api/v2/accounts/{slug}/jobs/{code}",
                                         timeout=self.timeout, headers={"Accept": "application/json"})
                    if d.status_code == 200:
                        dj = d.json()
                        desc = "\n\n".join(clean_text(dj.get(k) or "") for k in ("description", "requirements")
                                           if dj.get(k))
                except Exception:
                    pass
            jobs.append(Job(company=company, title=title, location=location,
                            url=f"https://apply.workable.com/{slug}/j/{code}/", description=desc[:MAX_DESCRIPTION_CHARS],
                            external_job_id=code or title, employment_type=it.get("employment_type"),
                            department=(it.get("department") or [None])[0] if isinstance(it.get("department"), list) else it.get("department"),
                            posted_date=it.get("published"), platform="workable"))
        return ScrapeOutcome(jobs)
