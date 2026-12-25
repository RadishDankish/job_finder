"""Base scraper interface + shared HTTP helpers."""
from __future__ import annotations

import re
import time
from dataclasses import dataclass

import requests

from src.matching.text import clean_text  # noqa: F401  (re-exported for the scrapers)
from src.models import Job


def make_session(user_agent: str) -> requests.Session:
    s = requests.Session()
    # no zstd/br: some servers (amazon.jobs) send zstd that urllib3 cannot always decode
    s.headers.update({"User-Agent": user_agent, "Accept": "application/json, text/html",
                      "Accept-Encoding": "gzip, deflate"})
    return s


@dataclass
class ScrapeOutcome:
    jobs: list[Job]
    error: str | None = None
    # True when some relevant preferred-location jobs may be missing from `jobs` (cap or page limit hit),
    # so absence from this list does not mean a posting was closed.
    truncated: bool = False


def needs_detail(title: str, location: str, external_id: str, *, title_filter=None,
                 location_rank=None, described=None) -> bool:
    """Is a job's detail page worth a request? Not when the title or place rules it out,
    nor when its description is already stored."""
    if described and external_id in described:
        return False
    if title_filter is not None and not title_filter(title):
        return False
    return location_rank is None or location_rank(location, title) < 2


class BaseScraper:
    platform = "generic"

    def __init__(self, timeout: int = 25, user_agent: str = "job-discovery-agent/1.0"):
        self.timeout = timeout
        self.session = make_session(user_agent)

    def scrape(self, company: str, career_url: str, **kwargs) -> ScrapeOutcome:
        raise NotImplementedError

    def polite_get(self, url: str, **kw) -> requests.Response:
        time.sleep(0.4)  # polite rate limit
        return self.session.get(url, timeout=self.timeout, **kw)
