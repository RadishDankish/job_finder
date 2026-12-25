"""Router: pick the right adapter from discovery result / URL."""
from __future__ import annotations

from .amazon import AmazonScraper
from .ashby import AshbyScraper
from .base import BaseScraper, ScrapeOutcome
from .eightfold import EightfoldScraper
from .generic import GenericScraper
from .jibe import JibeScraper
from .oracle import OracleScraper
from .greenhouse import GreenhouseScraper
from .lever import LeverScraper
from .smartrecruiters import SmartRecruitersScraper
from .workable import WorkableScraper
from .workday import WorkdayScraper

_SCRAPERS = {
    "greenhouse": GreenhouseScraper,
    "lever": LeverScraper,
    "ashby": AshbyScraper,
    "smartrecruiters": SmartRecruitersScraper,
    "smart-recruiters": SmartRecruitersScraper,
    "workday": WorkdayScraper,
    "amazon": AmazonScraper,
    "eightfold": EightfoldScraper,
    "workable": WorkableScraper,
    "jibe": JibeScraper,
    "oracle": OracleScraper,
}


def get_scraper(platform: str, timeout: int = 25, user_agent: str = "job-discovery-agent/1.0") -> BaseScraper:
    cls = _SCRAPERS.get((platform or "generic").lower(), GenericScraper)
    return cls(timeout, user_agent)


def scrape_company(company: str, career_url: str | None, platform: str = "generic",
                   board: str | None = None, timeout: int = 25,
                   user_agent: str = "job-discovery-agent/1.0",
                   max_jobs: int = 500, generic_detail_cap: int | None = None,
                   countries: list[str] | None = None, country_names: list[str] | None = None,
                   title_filter=None, location_rank=None, described=None) -> ScrapeOutcome:
    """countries (ISO2) / country_names / title_filter let big boards (Workday, Amazon,
    Eightfold, SmartRecruiters) query only what can match instead of paging through thousands
    of postings.

    location_rank(location, title) -> 0 preferred | 1 unclear | 2 outside the preferences.
    The max_jobs cap keeps the best-placed, role-relevant jobs, so it can only drop a job in a
    preferred location once max_jobs of them are kept. described = external ids whose
    description is already stored."""
    if not career_url:
        return ScrapeOutcome([], error="no career url")
    scraper = get_scraper(platform, timeout, user_agent)
    try:
        outcome = scraper.scrape(company, career_url, board=board, limit=max_jobs,
                                 max_jobs=max_jobs, detail_cap=generic_detail_cap,
                                 countries=countries, country_names=country_names,
                                 title_filter=title_filter, location_rank=location_rank,
                                 described=described)
    except Exception as e:
        return ScrapeOutcome([], error=f"{platform} scraper crashed: {e}")
    jobs, truncated = outcome.jobs, outcome.truncated
    if len(jobs) > max_jobs:
        if location_rank is None:
            truncated = True
        else:
            def rank(j):
                return (location_rank(j.location, j.title),
                        0 if title_filter is None or title_filter(j.title) else 1)

            jobs = sorted(jobs, key=rank)  # stable: keeps the board's own order within a rank
            place, title_miss = rank(jobs[max_jobs])  # best job the cap drops
            truncated = truncated or (place < 2 and not title_miss)
        jobs = jobs[:max_jobs]
    return ScrapeOutcome(jobs, outcome.error, truncated)
