"""Workday adapter via the public CXS endpoints (no auth).

List:   POST https://{tenant}.{wdN}.myworkdayjobs.com/wday/cxs/{tenant}/{site}/jobs
        body {"searchText": "...", "appliedFacets": {}, "limit": 20, "offset": N}
        (limit > 20 is rejected with HTTP 400 — this is why every Workday board used to fail)
Detail: GET  https://{tenant}.{wdN}.myworkdayjobs.com/wday/cxs/{tenant}/{site}{externalPath}
        -> jobPostingInfo {jobDescription, location, additionalLocations, country, timeType}

Big tenants list thousands of jobs, so instead of paging through everything we use the
board's own location filter ("facet") to list the home country, plus a search for remote
jobs. Boards without a usable location facet, or with more home-country jobs than the cap,
get targeted keyword searches (intern / graduate / software / machine learning ...) instead.
Detail pages (full description + every location) are fetched only for postings whose title
and location pass the filters and whose description is not stored yet, capped per company.
"""
from __future__ import annotations

import re
import time
from urllib.parse import urlparse

from src.models import MAX_DESCRIPTION_CHARS, Job
from src.matching.location import workday_office
from .base import BaseScraper, ScrapeOutcome, clean_text, needs_detail

PAGE = 20
SEARCHES = ["intern", "graduate", "new grad", "software engineer", "software developer",
            "machine learning", "data scientist", "AI engineer", "research", "associate engineer"]
MAX_PAGES_PER_SEARCH = 5      # 100 postings per keyword at most
DETAIL_CAP = 200
_LOCATION_FACET = re.compile(r"location|country|region", re.I)


def _tenant_site(url: str) -> tuple[str | None, str | None, str | None]:
    try:
        p = urlparse(url)
        host = p.hostname or ""
        m = re.match(r"([a-z0-9\-]+)\.(wd\d+)\.myworkdayjobs\.com", host)
        parts = [x for x in p.path.split("/") if x]
        if parts and re.fullmatch(r"[a-z]{2}-[A-Z]{2}", parts[0]):
            parts = parts[1:]  # locale prefix: /en-US/<site>
        site = parts[0] if parts else None
        if m:
            return m.group(1), m.group(2), site
    except Exception:
        pass
    return None, None, None


def _facet_values(facets, param: str | None = None):
    """Yield (facetParameter, descriptor, id) from Workday's nested facet tree."""
    for f in facets or []:
        p = f.get("facetParameter") or param
        for v in f.get("values") or []:
            if v.get("values"):
                yield from _facet_values([v], p)
            elif p and v.get("id"):
                yield p, str(v.get("descriptor") or ""), str(v["id"])


def location_facets(facets, countries: list[str] | None, country_names: list[str] | None) -> dict:
    """appliedFacets selecting the wanted countries, or {} when the board has no such filter.

    Prefers a country-level facet ("India"); otherwise every office that resolves to a wanted
    country ("Bangalore, India", "IN - Mumbai")."""
    from src.matching.geo import resolve

    values = [v for v in _facet_values(facets) if _LOCATION_FACET.search(v[0])]
    names = {n.lower() for n in country_names or []}
    by_param: dict[str, dict[str, str]] = {}
    for p, desc, vid in values:
        if desc.strip().lower() in names:
            by_param.setdefault(p, {})[desc.strip().lower()] = vid
    for p, found in by_param.items():
        if set(found) == names:
            return {p: list(found.values())}
    wanted = set(countries or [])
    offices: dict[str, list[str]] = {}
    for p, desc, vid in values:
        if resolve(desc).countries & wanted:
            offices.setdefault(p, []).append(vid)
    if not offices:
        return {}
    best = max(offices, key=lambda p: len(offices[p]))
    return {best: offices[best]}


def requisition_id(bullets, path: str) -> str:
    """The posting's own number. Tenants order bulletFields differently: Accenture ends with the
    city, Cloudera with "Regular", and such an id makes different jobs overwrite each other."""
    for b in reversed([str(b) for b in bullets or []]):
        if re.search(r"\d{3}|^[A-Za-z]+[-_]?\d[\d_-]*$", b):
            return b
    return path


class WorkdayScraper(BaseScraper):
    platform = "workday"

    def _post(self, endpoint: str, search: str, offset: int, facets: dict | None = None) -> dict:
        for attempt in range(3):
            resp = self.session.post(
                endpoint, json={"searchText": search, "appliedFacets": facets or {},
                                "limit": PAGE, "offset": offset},
                timeout=self.timeout, headers={"Accept": "application/json", "Content-Type": "application/json"})
            if resp.status_code == 429:
                time.sleep(2 + 2 * attempt)
                continue
            resp.raise_for_status()
            return resp.json()
        resp.raise_for_status()
        return {}

    def scrape(self, company: str, career_url: str, limit: int = 500, title_filter=None,
               countries: list[str] | None = None, country_names: list[str] | None = None,
               location_rank=None, described=None, **kwargs) -> ScrapeOutcome:
        tenant, wday, site = _tenant_site(career_url)
        if not tenant or not site:
            return ScrapeOutcome([], error=f"cannot parse workday tenant/site from {career_url}")
        base = f"https://{tenant}.{wday}.myworkdayjobs.com"
        endpoint = f"{base}/wday/cxs/{tenant}/{site}/jobs"
        postings: dict[str, dict] = {}
        errors: list[str] = []
        try:
            first = self._post(endpoint, "", 0)
            total = int(first.get("total") or 0)
        except Exception as e:
            return ScrapeOutcome([], error=f"workday failed: {e}")
        # small boards: take everything; big boards: the wanted countries (via the board's own
        # location filter) + remote; keyword searches when that is impossible or still too many
        searches: list[tuple[str, dict]] = [("", {})]
        if total > limit:
            facets = location_facets(first.get("facets"), countries, country_names)
            local_total = 0
            if facets:
                try:
                    local_total = int(self._post(endpoint, "", 0, facets).get("total") or 0)
                except Exception:
                    facets = {}  # filter refused -> keyword searches over the whole board
            if facets and local_total <= limit:
                searches = [("", facets), ("remote", {})]
            else:
                searches = [(s, facets) for s in SEARCHES]
        # a keyword search or an early stop shows only part of the board, so nothing that is
        # absent may be treated as closed
        truncated = any(s and s != "remote" for s, _ in searches)
        for search, facets in searches:
            offset = found = 0  # found: many boards state the total on the first page only
            for _ in range(MAX_PAGES_PER_SEARCH if search else (limit // PAGE + 1)):
                try:
                    data = first if (not search and not facets and offset == 0) \
                        else self._post(endpoint, search, offset, facets)
                except Exception as e:
                    errors.append(f"{search or 'all'}@{offset}: {e}")
                    break
                found = max(found, int(data.get("total") or 0))
                batch = data.get("jobPostings") or []
                for post in batch:
                    path = post.get("externalPath") or ""
                    if path and path not in postings:
                        postings[path] = post
                offset += PAGE
                if not batch or offset >= found:
                    break
                time.sleep(0.25)
            truncated = truncated or (not search and offset < found)

        jobs: list[Job] = []
        details = 0
        for path, post in postings.items():
            title = str(post.get("title") or "").strip()
            loc = str(post.get("locationsText") or "").strip() or workday_office(f"{base}/{site}{path}")
            desc = ""
            emp = None
            posted = post.get("postedOn") or None
            bullets = post.get("bulletFields") or []
            ext_id = requisition_id(bullets, path)
            if details < DETAIL_CAP and needs_detail(title, loc, ext_id, title_filter=title_filter,
                                                     location_rank=location_rank, described=described):
                details += 1
                try:
                    time.sleep(0.2)
                    d = self.session.get(f"{base}/wday/cxs/{tenant}/{site}{path}", timeout=self.timeout,
                                         headers={"Accept": "application/json"})
                    if d.status_code == 200:
                        info = d.json().get("jobPostingInfo") or {}
                        desc = clean_text(info.get("jobDescription") or "")
                        locs = [info.get("location")] + list(info.get("additionalLocations") or [])
                        locs = [str(x) for x in locs if x]
                        country = ((info.get("country") or {}).get("descriptor") or "")
                        if locs:
                            loc = "; ".join(locs)
                        if country and country.lower() not in loc.lower():
                            loc = f"{loc}, {country}" if loc else country
                        emp = info.get("timeType")
                        posted = info.get("startDate") or posted
                except Exception:
                    pass
            jobs.append(Job(company=company, title=title, location=loc,
                            url=f"{base}/{site}{path}", description=desc[:MAX_DESCRIPTION_CHARS],
                            external_job_id=ext_id,
                            employment_type=emp, posted_date=str(posted) if posted else None,
                            platform="workday"))
        err = f"workday partial: {'; '.join(errors[:3])}" if errors and jobs else (
            f"workday failed: {'; '.join(errors[:3])}" if errors else None)
        return ScrapeOutcome(jobs, err, truncated)
