"""Email agent: select new relevant jobs, build + send digest, record notification."""
from __future__ import annotations

from urllib.parse import urlparse

from src.matching.roles import (
    NON_JOB_URL,
    STRONG_JOB_URL,
    STRONG_ROLE_NOUN,
    has_jd_signals,
    is_non_job_title,
)
from src.notifications.email import build_digest, send_digest

LEVEL_RANK = {"HIGH": 3, "MEDIUM": 2, "LOW": 1}


def is_emailable(job: dict) -> bool:
    """Final safety net: never email marketing/docs/nav/category links.

    Catches stale DB rows discovered before the scraper/role filters were
    tightened. Three checks (a job must pass all of them):
    1. title blocklist (marketing/nav text without a role noun),
    2. product/docs/blog URL paths (unless an ATS/posting marker is present),
    3. weak titles ("Responsible AI") with neither JD text nor a location
       — the exact shape of the generic-scraper junk (empty `()` location).
    """
    title = str(job.get("title") or "")
    if is_non_job_title(title):
        return False
    url = str(job.get("canonical_url") or job.get("url") or "")
    if url:
        try:
            path = urlparse(url).path or ""
        except Exception:
            path = url
        if NON_JOB_URL.search(path) and not STRONG_JOB_URL.search(url):
            return False
    if not STRONG_ROLE_NOUN.search(title):
        if not has_jd_signals(str(job.get("description") or ""), url):
            if not str(job.get("location") or "").strip():
                return False
    return True


def select_for_email(scored: list[dict], min_level: str = "MEDIUM", max_jobs: int = 30) -> list[dict]:
    min_rank = LEVEL_RANK.get((min_level or "MEDIUM").upper(), 2)
    filt = [j for j in scored if LEVEL_RANK.get(str(j.get("match_level", "LOW")).upper(), 0) >= min_rank]
    filt = [j for j in filt if is_emailable(j)]
    filt.sort(key=lambda j: (LEVEL_RANK.get(str(j.get("match_level")).upper(), 0),
                             float(j.get("skill_match") or 0)), reverse=True)
    return filt[:max_jobs]


def run_email_agent(scored: list[dict], stats: dict, email_cfg: dict, repo=None) -> dict:
    selected = select_for_email(scored, email_cfg.get("min_level", "MEDIUM"),
                                int(email_cfg.get("max_jobs", 30)))
    stats = {**stats, "relevant": len(selected)}
    incl = bool(email_cfg.get("include_explanations", False))
    subject, text, html = build_digest(selected, stats, incl)
    result = send_digest(selected, stats, email_cfg)
    if repo is not None:
        try:
            repo.record_notification(len(selected), email_cfg.get("recipient", ""), result.get("status", ""))
        except Exception:
            pass
    result.update({"jobs_included": len(selected), "subject": subject, "text": text, "html": html})
    return result
