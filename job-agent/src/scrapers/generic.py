"""Generic HTML fallback: extracts job-like links + titles from any career page.

Heuristic only — used when no platform adapter applies. Prefers anchors whose
href/text contain job-ish keywords; fetches each detail page for a description snippet.
"""
from __future__ import annotations

import re
from urllib.parse import urljoin, urlparse

from src.matching.roles import (
    NON_JOB_URL,
    STRONG_JOB_URL,
    STRONG_ROLE_NOUN,
    has_jd_signals,
    is_non_job_title,
)
from src.models import MAX_DESCRIPTION_CHARS, Job
from .base import BaseScraper, ScrapeOutcome, clean_text

JOB_HREF = re.compile(r"(job|career|position|opening|greenhouse|lever|workday|myworkday|ashby|smartrecruiters)", re.I)
# Boilerplate nav/footer/chrome text — never a job, even on a careers page.
BOILERPLATE_TEXT = re.compile(
    r"(skip to|cookie|privacy|terms of|sign ?in|log ?in|create account|job alerts|"
    r"^\s*(overview|home|menu|search|careers?|jobs?|about us|contact us|locations?)\s*$)",
    re.I)


class GenericScraper(BaseScraper):
    platform = "generic"
    # Detail pages fetched per company max — the fallback must stay cheap
    # when crawling hundreds of unknown career sites in one run.
    DETAIL_CAP = 50

    def scrape(self, company: str, career_url: str, max_jobs: int = 60,
               detail_cap: int | None = None, **kwargs) -> ScrapeOutcome:
        try:
            from bs4 import BeautifulSoup
        except ImportError:
            return ScrapeOutcome([], error="beautifulsoup4 not installed")
        try:
            resp = self.polite_get(career_url, headers={"Accept": "text/html"})
            resp.raise_for_status()
        except Exception as e:
            return ScrapeOutcome([], error=f"generic fetch failed: {e}")
        soup = BeautifulSoup(resp.text, "lxml")
        base_host = urlparse(resp.url).netloc
        candidates: list[tuple[str, str]] = []
        seen: set[str] = set()
        for a in soup.find_all("a", href=True):
            href = a["href"].strip()
            text = a.get_text(" ", strip=True)
            if not text or len(text) < 4 or len(text) > 140:
                continue
            abs_url = urljoin(resp.url, href)
            if urlparse(abs_url).netloc != base_host and not JOB_HREF.search(abs_url):
                continue
            if abs_url in seen:
                continue
            if BOILERPLATE_TEXT.search(text):
                continue
            # Layer 1 — marketing/docs/nav titles are never postings.
            if is_non_job_title(text):
                continue
            # Layer 2 — weak titles ("Vector Databases", "Responsible AI", ...)
            # match on generic words like data/AI, so they additionally need a
            # real posting URL. Strong titles (Engineer/Intern/Manager/...) pass.
            url_jobish = bool(JOB_HREF.search(abs_url))
            title_strong = bool(STRONG_ROLE_NOUN.search(text))
            if not (url_jobish or title_strong):
                continue
            # Layer 3 — product/docs/blog paths are never postings
            # (matched on path segments so "product-manager" slugs survive).
            path = urlparse(abs_url).path or ""
            if NON_JOB_URL.search(path) and not STRONG_JOB_URL.search(abs_url):
                continue
            # Weak titles on a /careers/ listing URL still need a posting-grade
            # detail URL (ATS marker, /job/ path, requisition id, ...).
            if not title_strong and url_jobish and not STRONG_JOB_URL.search(abs_url):
                continue
            seen.add(abs_url)
            candidates.append((text, abs_url))
            if len(candidates) >= max_jobs * 2:
                break
        # Prefer ones whose text looks like a role
        ranked = sorted(candidates, key=lambda t: (0 if STRONG_ROLE_NOUN.search(t[0]) else 1, len(t[0])))
        jobs: list[Job] = []
        cap = detail_cap if detail_cap is not None else self.DETAIL_CAP
        for title, url in ranked[: min(max_jobs, cap)]:
            desc = ""
            try:
                d = self.polite_get(url, headers={"Accept": "text/html"})
                if d.status_code == 200 and "html" in d.headers.get("Content-Type", "html"):
                    from bs4 import BeautifulSoup as BS

                    s2 = BS(d.text, "lxml")
                    for tag in s2(["script", "style", "nav", "header", "footer"]):
                        tag.decompose()
                    desc = clean_text(s2.get_text("\n"))[:MAX_DESCRIPTION_CHARS]
            except Exception:
                pass
            # Layer 4 — detail-page validation: a weak title must resolve to a
            # page that reads like a posting (JD phrases / ATS URL). Strong
            # titles are always kept to preserve recall.
            if not STRONG_ROLE_NOUN.search(title) and not has_jd_signals(desc, url):
                continue
            # naive location guess from description head
            loc = ""
            m = re.search(r"([A-Z][a-z]+(?:\s[A-Z][a-z]+)*,\s*India|Bengaluru|Bangalore|Hyderabad|Mumbai|Delhi|Chennai|Pune|Remote[^.\n]{0,20})", desc)
            if m:
                loc = m.group(1)
            jobs.append(Job(company=company, title=title, location=loc, url=url,
                            description=desc or title, platform="generic"))
        if not jobs:
            return ScrapeOutcome([], error="generic: no job-like links found")
        return ScrapeOutcome(jobs)
