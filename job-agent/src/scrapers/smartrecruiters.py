"""SmartRecruiters adapter: free public API (no auth).

List:   GET https://api.smartrecruiters.com/v1/companies/{id}/postings?limit=100&offset=N
        (&country=in or &locationType=REMOTE narrows it: used for boards bigger than the cap)
Detail: GET https://api.smartrecruiters.com/v1/companies/{id}/postings/{uuid}
        -> jobAd.sections (SUBTITLE/BODY text) for the description.

Detail pages are fetched per posting but capped (DETAIL_CAP) to bound runtime;
beyond the cap the description is synthesized from title/department/function.
"""
from __future__ import annotations

import re
import time

from src.models import MAX_DESCRIPTION_CHARS, Job
from .base import BaseScraper, ScrapeOutcome, clean_text, needs_detail

DETAIL_CAP = 200
LIST_MAX = 1000          # per list query


def _country_name(code: str) -> str:
    """'cn' -> 'China' (SmartRecruiters gives lowercase ISO codes)."""
    if not code:
        return ""
    try:
        from src.matching.geo import _gazetteer

        return _gazetteer()["names"].get(code.upper(), code)
    except Exception:
        return code


def _board_from_url(url: str) -> str | None:
    m = re.search(r"smartrecruiters\.com/(?:v1/companies/)?([A-Za-z0-9_\-]+)", url, re.I)
    if m and m.group(1).lower() not in ("v1", "companies"):
        return m.group(1)
    m2 = re.search(r"jobs\.smartrecruiters\.com/([A-Za-z0-9_\-]+)", url, re.I)
    if m2:
        return m2.group(1)
    return None


def _sections_text(detail: dict) -> str:
    parts: list[str] = []
    job_ad = detail.get("jobAd") or {}
    sections = job_ad.get("sections", []) or []
    if isinstance(sections, dict):  # SmartRecruiters returns a keyed object
        sections = list(sections.values())
    for sec in sections:
        if not isinstance(sec, dict):
            continue
        title = (sec.get("title") or "").strip()
        text = clean_text(sec.get("text") or "")
        if title and text:
            parts.append(f"{title}\n{text}")
        elif text:
            parts.append(text)
    quals = detail.get("qualifications") or detail.get("requirements")
    if quals and not parts:
        parts.append(clean_text(str(quals)))
    return "\n\n".join(parts)[:MAX_DESCRIPTION_CHARS]


class SmartRecruitersScraper(BaseScraper):
    platform = "smartrecruiters"

    def scrape(self, company: str, career_url: str, board: str | None = None,
               limit: int = 500, countries: list[str] | None = None, title_filter=None,
               location_rank=None, described=None, **kwargs) -> ScrapeOutcome:
        board = board or _board_from_url(career_url)
        if not board:
            board = re.sub(r"[^a-z0-9]", "", company.lower())
        found: dict[str, dict] = {}
        truncated = False
        partial = None
        # small boards: everything; boards bigger than the cap: wanted countries + remote only
        queries: list[dict] = [{}]
        try:
            first = True
            while queries:
                query = queries.pop(0)
                offset = 0
                while True:
                    resp = self.polite_get(
                        f"https://api.smartrecruiters.com/v1/companies/{board}/postings",
                        params={"limit": 100, "offset": offset, **query},
                        headers={"Accept": "application/json"},
                    )
                    if resp.status_code == 404:
                        return ScrapeOutcome([], error=f"smartrecruiters company not found: {board}")
                    resp.raise_for_status()
                    data = resp.json()
                    total = int(data.get("totalFound") or 0)
                    if first and countries and total > limit:
                        queries = [{"country": c.lower()} for c in countries] + [{"locationType": "REMOTE"}]
                        first = False
                        break
                    first = False
                    batch = data.get("content") or []
                    for it in batch:
                        found.setdefault(str(it.get("id") or it.get("uuid") or len(found)), it)
                    offset += len(batch)
                    if not batch or offset >= total:
                        break
                    if offset >= LIST_MAX:
                        truncated = True
                        break
        except Exception as e:
            if not found:
                return ScrapeOutcome([], error=f"smartrecruiters list failed for {board}: {e}")
            partial = f"smartrecruiters partial: {e}"  # still process what we have
        items = list(found.values())

        jobs: list[Job] = []
        details = 0
        for item in items:
            uuid = item.get("uuid") or item.get("id", "")
            loc = item.get("location") or {}
            city = loc.get("city") or ""
            region = loc.get("region") or ""
            country = _country_name(loc.get("country") or "")
            location = ", ".join(x for x in (city, region, country) if x)
            if loc.get("remote"):
                location = (location + ", Remote" if location else "Remote").strip(", ")
            dept = item.get("department") or {}
            emp = item.get("typeOfEmployment") or {}
            desc = ""
            title = str(item.get("name") or "").strip()
            ext_id = str(item.get("id") or item.get("refNumber", "") or uuid)
            if uuid and details < DETAIL_CAP and needs_detail(
                    title, location, ext_id, title_filter=title_filter,
                    location_rank=location_rank, described=described):
                details += 1
                try:
                    time.sleep(0.35)  # gentle pace: detail bursts get rate-limited otherwise
                    d = self.session.get(
                        f"https://api.smartrecruiters.com/v1/companies/{board}/postings/{uuid}",
                        timeout=self.timeout, headers={"Accept": "application/json"})
                    if d.status_code == 200:
                        desc = _sections_text(d.json())
                except Exception:
                    desc = ""
            if not desc:
                func = item.get("function") or {}
                desc = " | ".join(x for x in [
                    str(item.get("name") or ""),
                    f"Department: {dept.get('label')}" if dept.get("label") else "",
                    f"Function: {func.get('label')}" if func.get("label") else "",
                    f"Type: {emp.get('label')}" if emp.get("label") else "",
                    f"Location: {location}"] if x)
            url = (f"https://jobs.smartrecruiters.com/{board}/{uuid}"
                   if uuid and not str(uuid).startswith("http") else str(uuid or career_url))
            jobs.append(Job(
                company=company, title=title, location=location,
                url=url, description=desc[:MAX_DESCRIPTION_CHARS],
                external_job_id=ext_id,
                employment_type=emp.get("label"), department=dept.get("label"),
                posted_date=item.get("releasedDate"), platform="smartrecruiters"))
        err = partial if items else f"smartrecruiters: no postings for {board}"
        return ScrapeOutcome(jobs, err, truncated)
