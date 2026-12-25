"""Jibe (iCIMS career sites like careers.amd.com, careers.docusign.com, jobs.zs.com).

GET https://{host}/api/jobs?page=N&limit=100
-> {"totalCount", "jobs": [{"data": {"req_id","slug","title","description","qualifications",
                                     "responsibilities","city","state","country","full_location",
                                     "employment_type","posted_date","apply_url", ...}}]}
board = host
"""
from __future__ import annotations

import time

from src.models import MAX_DESCRIPTION_CHARS, Job
from .base import BaseScraper, ScrapeOutcome, clean_text

PAGE = 100
MAX_PAGES = 25


class JibeScraper(BaseScraper):
    platform = "jibe"

    def scrape(self, company: str, career_url: str, board: str | None = None, **kwargs) -> ScrapeOutcome:
        host = board or (career_url or "").split("//")[-1].split("/")[0]
        jobs: list[Job] = []
        err, total = None, 0
        # whole board, not `limit`: the router caps after putting preferred locations first
        for page in range(1, MAX_PAGES + 1):
            try:
                resp = self.polite_get(f"https://{host}/api/jobs", params={"page": page, "limit": PAGE},
                                       headers={"Accept": "application/json"})
                resp.raise_for_status()
                data = resp.json()
            except Exception as e:
                err = f"jibe {'partial' if jobs else 'failed'}: {e}"
                break
            batch = data.get("jobs") or []
            for item in batch:
                d = item.get("data") or {}
                rid = str(d.get("req_id") or d.get("slug") or "")
                loc = ", ".join(str(x) for x in (d.get("city"), d.get("state"), d.get("country")) if x) \
                    or str(d.get("full_location") or d.get("location_name") or "")
                if str(d.get("multipleLocations")).lower() == "true" and d.get("full_location"):
                    loc = f"{loc}; {d.get('full_location')}"
                desc = "\n\n".join(clean_text(str(d.get(k) or "")) for k in
                                   ("description", "responsibilities", "qualifications") if d.get(k))
                jobs.append(Job(company=company, title=str(d.get("title") or "").strip(), location=loc,
                                url=f"https://{host}/careers-home/jobs/{d.get('slug') or rid}",
                                description=desc[:MAX_DESCRIPTION_CHARS], external_job_id=rid,
                                employment_type=d.get("employment_type"),
                                department=d.get("department") or None,
                                posted_date=d.get("posted_date"), platform="jibe"))
            total = int(data.get("totalCount") or 0)
            if not batch or (total and len(jobs) >= total):
                break
            time.sleep(0.3)
        return ScrapeOutcome(jobs, err, truncated=page == MAX_PAGES and len(jobs) < total)
