"""Amazon adapter: public amazon.jobs search JSON (no auth).

GET https://www.amazon.jobs/en/search.json?normalized_country_code[]=IND&category[]=software-development
    &result_limit=100&offset=N&sort=recent
-> {"hits": N, "jobs": [{"id_icims","title","normalized_location","location","job_path",
                          "description","basic_qualifications","preferred_qualifications",
                          "posted_date","job_category","job_schedule_type", ...}]}
Only the preferred countries and tech categories are queried.
"""
from __future__ import annotations

import time

from src.models import MAX_DESCRIPTION_CHARS, Job
from .base import BaseScraper, ScrapeOutcome, clean_text

API = "https://www.amazon.jobs/en/search.json"
CATEGORIES = ["software-development", "machine-learning-science", "data-science", "research-science"]
ISO3 = {"IN": "IND", "US": "USA", "GB": "GBR", "AE": "ARE", "SA": "SAU", "QA": "QAT", "CA": "CAN",
        "DE": "DEU", "IE": "IRL", "SG": "SGP", "JP": "JPN", "AU": "AUS", "LU": "LUX", "ES": "ESP",
        "FR": "FRA", "IT": "ITA", "NL": "NLD", "PL": "POL", "IL": "ISR", "KW": "KWT", "BH": "BHR"}
PAGE = 100
MAX_PER_COUNTRY = 600


class AmazonScraper(BaseScraper):
    platform = "amazon"

    def scrape(self, company: str, career_url: str, countries: list[str] | None = None,
               limit: int = 1500, **kwargs) -> ScrapeOutcome:
        codes = [ISO3[c] for c in (countries or ["IN"]) if c in ISO3] or ["IND"]
        jobs: list[Job] = []
        seen: set[str] = set()
        errors: list[str] = []
        for code in codes:
            offset = 0
            while offset < MAX_PER_COUNTRY and len(jobs) < limit:
                params = [("normalized_country_code[]", code), ("result_limit", PAGE),
                          ("offset", offset), ("sort", "recent")]
                params += [("category[]", c) for c in CATEGORIES]
                try:
                    resp = self.polite_get(API, params=params, headers={"Accept": "application/json"})
                    resp.raise_for_status()
                    data = resp.json()
                except Exception as e:
                    errors.append(f"{code}@{offset}: {e}")
                    break
                batch = data.get("jobs") or []
                for item in batch:
                    jid = str(item.get("id_icims") or item.get("id") or "")
                    if not jid or jid in seen:
                        continue
                    seen.add(jid)
                    desc = "\n\n".join(clean_text(str(item.get(k) or "")) for k in
                                       ("description", "basic_qualifications", "preferred_qualifications")
                                       if item.get(k))
                    path = str(item.get("job_path") or f"/en/jobs/{jid}")
                    jobs.append(Job(
                        company=company,
                        title=str(item.get("title") or "").strip(),
                        location=str(item.get("normalized_location") or item.get("location") or "").strip(),
                        url=f"https://www.amazon.jobs{path}",
                        description=desc[:MAX_DESCRIPTION_CHARS],
                        external_job_id=jid,
                        employment_type=item.get("job_schedule_type"),
                        department=item.get("job_category"),
                        posted_date=item.get("posted_date"),
                        platform="amazon",
                    ))
                offset += PAGE
                if len(batch) < PAGE or offset >= int(data.get("hits") or 0):
                    break
                time.sleep(0.5)
        err = f"amazon partial: {'; '.join(errors[:3])}" if errors else None
        return ScrapeOutcome(jobs, err if jobs or not errors else f"amazon failed: {errors[0]}")
