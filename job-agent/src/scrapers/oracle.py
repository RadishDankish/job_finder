"""Oracle Cloud Recruiting (Candidate Experience) — Nokia, Texas Instruments, Chubb, ...

GET https://{host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions
    ?onlyData=true&expand=requisitionList.secondaryLocations
    &finder=findReqs;siteNumber={site},limit=25,offset=N,sortBy=POSTING_DATES_DESC
-> {"items": [{"TotalJobsCount", "requisitionList": [{"Id","Title","PrimaryLocation",
                "secondaryLocations":[{"Name"}],"PostedDate","ShortDescriptionStr",
                "ExternalQualificationsStr","ExternalResponsibilitiesStr","JobSchedule", ...}]}]}
board = "host|site"
"""
from __future__ import annotations

import time

from src.models import MAX_DESCRIPTION_CHARS, Job
from .base import BaseScraper, ScrapeOutcome, clean_text

PAGE = 25
MAX_JOBS = 1500


class OracleScraper(BaseScraper):
    platform = "oracle"

    def scrape(self, company: str, career_url: str, board: str | None = None, **kwargs) -> ScrapeOutcome:
        try:
            host, site = (board or "").split("|")
        except ValueError:
            return ScrapeOutcome([], error=f"oracle: bad board spec {board!r}")
        api = f"https://{host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions"
        jobs: list[Job] = []
        offset, total, err = 0, None, None
        # whole board, not `limit`: the router caps after putting preferred locations first
        while len(jobs) < MAX_JOBS:
            try:
                resp = self.polite_get(api, params={
                    "onlyData": "true", "expand": "requisitionList.secondaryLocations",
                    "finder": f"findReqs;siteNumber={site},limit={PAGE},offset={offset},sortBy=POSTING_DATES_DESC"},
                    headers={"Accept": "application/json"})
                resp.raise_for_status()
                items = resp.json().get("items") or [{}]
            except Exception as e:
                err = f"oracle {'partial' if jobs else 'failed'}: {e}"
                break
            block = items[0]
            total = int(block.get("TotalJobsCount") or 0) if total is None else total
            reqs = block.get("requisitionList") or []
            for r in reqs:
                rid = str(r.get("Id") or "")
                locs = [r.get("PrimaryLocation")] + [s.get("Name") for s in (r.get("secondaryLocations") or [])]
                loc = "; ".join(str(x) for x in locs if x)
                country = r.get("PrimaryLocationCountry")
                desc = "\n\n".join(clean_text(str(r.get(k) or "")) for k in
                                   ("ShortDescriptionStr", "ExternalResponsibilitiesStr", "ExternalQualificationsStr")
                                   if r.get(k))
                jobs.append(Job(company=company, title=str(r.get("Title") or "").strip(),
                                location=f"{loc}, {country}" if country and country not in loc else loc,
                                url=f"https://{host}/hcmUI/CandidateExperience/en/sites/{site}/job/{rid}",
                                description=desc[:MAX_DESCRIPTION_CHARS], external_job_id=rid,
                                employment_type=r.get("JobSchedule"), department=r.get("Department"),
                                posted_date=r.get("PostedDate"), platform="oracle"))
            offset += PAGE
            if not reqs or offset >= (total or 0):
                break
            time.sleep(0.3)
        return ScrapeOutcome(jobs, err, truncated=offset < (total or 0))
