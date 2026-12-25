"""A failed or capped scrape must not hide jobs, and caps must keep preferred locations."""
import json
import sqlite3
from pathlib import Path

import pytest

import src.scrapers.router as router
from src.database.repository import Repository
from src.database.schema import SCHEMA_SQL
from src.matching.resume_parser import ResumeProfile
from src.matching.scoring import extract_min_experience, score_job
from src.models import Company, Job
from src.scrapers.base import ScrapeOutcome, needs_detail
from src.scrapers.eightfold import EightfoldScraper
from src.scrapers.workday import requisition_id, WorkdayScraper, location_facets

LONG = "Build and ship Python services with a friendly team. " * 8
PREFS = {"locations": ["India", "Remote"], "home_country": "India",
         "experience": {"max_years": 0, "strict": True, "tolerance_years": 1}}


def _rank(location, title=""):
    return 0 if "India" in location else 1 if not location else 2


def _job(jid, location="Pune, India", title="Software Engineer", description=LONG):
    return Job(company="Acme", title=title, location=location, url=f"https://x/{jid}",
               description=description, external_job_id=str(jid))


@pytest.fixture
def repo():
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.executescript(SCHEMA_SQL)
    return Repository(conn)


def _statuses(repo):
    return {r["external_job_id"]: r["status"] for r in repo.conn.execute("SELECT * FROM jobs")}


# ---- failed scrapes -------------------------------------------------------------------
def test_failed_scrape_never_closes_jobs(repo):
    cid = repo.upsert_company(Company(name="Acme"))
    repo.sync_jobs(cid, [_job(1), _job(2)])
    for _ in range(3):
        assert repo.sync_jobs(cid, [], complete=False)["expired"] == 0
    assert _statuses(repo) == {"1": "NEW", "2": "NEW"}
    repo.sync_jobs(cid, [_job(1)])  # a complete scrape still detects the closed one
    assert _statuses(repo)["2"] == "SUSPECTED_CLOSED"
    repo.sync_jobs(cid, [_job(1), _job(2)])  # back on the board -> judged again
    assert _statuses(repo)["2"] == "UPDATED"


def test_listing_only_view_keeps_stored_details(repo):
    cid = repo.upsert_company(Company(name="Acme"))
    repo.sync_jobs(cid, [_job(1, location="Pune, India; Delhi, India")])
    r = repo.sync_jobs(cid, [_job(1, location="2 Locations", description="")])
    row = repo.conn.execute("SELECT * FROM jobs").fetchone()
    assert r["updated"] == 0
    assert row["description"] == LONG and row["location"] == "Pune, India; Delhi, India"
    assert repo.described_job_ids(cid) == {"1"}


# ---- caps -----------------------------------------------------------------------------
class _Fake:
    def __init__(self, jobs):
        self.jobs = jobs

    def scrape(self, *a, **k):
        return ScrapeOutcome(self.jobs)


def _route(monkeypatch, jobs, cap):
    monkeypatch.setattr(router, "get_scraper", lambda *a, **k: _Fake(jobs))
    return router.scrape_company("Acme", "https://x", max_jobs=cap, location_rank=_rank,
                                 title_filter=lambda t: "Sales" not in t)


def test_cap_keeps_preferred_locations_first(monkeypatch):
    abroad = [_job(i, location="Austin, TX") for i in range(20)]
    india = [_job(100 + i) for i in range(3)]
    out = _route(monkeypatch, abroad + india, 5)
    assert len(out.jobs) == 5
    assert {"100", "101", "102"} <= {j.external_job_id for j in out.jobs}
    assert not out.truncated  # only out-of-preference jobs were dropped


def test_cap_reports_truncation_and_prefers_relevant_titles(monkeypatch):
    out = _route(monkeypatch, [_job(i, title="Sales Manager") for i in range(5)] + [_job(9)], 3)
    assert out.jobs[0].external_job_id == "9"
    assert not out.truncated  # every relevant job was kept
    assert _route(monkeypatch, [_job(i) for i in range(5)], 3).truncated


def test_needs_detail():
    kw = {"title_filter": lambda t: "Sales" not in t, "location_rank": _rank, "described": {"7"}}
    assert needs_detail("Engineer", "Pune, India", "1", **kw)
    assert not needs_detail("Engineer", "Austin", "1", **kw)
    assert not needs_detail("Sales", "Pune, India", "1", **kw)
    assert not needs_detail("Engineer", "Pune, India", "7", **kw)


# ---- Workday location filter ------------------------------------------------------------
COUNTRY = [{"facetParameter": "locationMainGroup", "values": [
    {"facetParameter": "locationCountry", "descriptor": "Country", "values": [
        {"descriptor": "India", "id": "in1"}, {"descriptor": "Indonesia", "id": "id1"}]}]}]
OFFICES = [{"facetParameter": "hiringCompany", "values": [{"descriptor": "Acme India", "id": "h1"}]},
           {"facetParameter": "locations", "values": [
               {"descriptor": "Bangalore, India", "id": "b"}, {"descriptor": "IN - Mumbai, India", "id": "m"},
               {"descriptor": "Home - Indiana (United States)", "id": "x"}]}]


def test_location_facets():
    assert location_facets(COUNTRY, ["IN"], ["India"]) == {"locationCountry": ["in1"]}
    assert location_facets(OFFICES, ["IN"], ["India"]) == {"locations": ["b", "m"]}
    assert location_facets([], ["IN"], ["India"]) == {}


def test_workday_big_board_lists_home_country(monkeypatch):
    s = WorkdayScraper()
    calls = []

    def post(endpoint, search, offset, facets=None):
        calls.append((search, bool(facets)))
        if facets:
            return {"total": 1, "jobPostings": [
                {"title": "Software Engineer", "externalPath": "/job/1", "locationsText": "Pune, India",
                 "bulletFields": ["R1"]}]}
        return {"total": 0 if search else 9000, "facets": COUNTRY, "jobPostings": []}

    class Detail:
        status_code = 200

        def json(self):
            return {"jobPostingInfo": {"jobDescription": LONG, "location": "Pune, India"}}

    monkeypatch.setattr(s, "_post", post)
    monkeypatch.setattr(s.session, "get", lambda *a, **k: Detail())
    out = s.scrape("Acme", "https://acme.wd1.myworkdayjobs.com/Careers", limit=500,
                   countries=["IN"], country_names=["India"], location_rank=_rank)
    assert [j.external_job_id for j in out.jobs] == ["R1"] and "Python" in out.jobs[0].description
    assert ("", True) in calls and ("remote", False) in calls and not out.truncated


def test_smartrecruiters_big_board_queries_countries(monkeypatch):
    from src.scrapers.smartrecruiters import SmartRecruitersScraper

    s = SmartRecruitersScraper()
    seen = []

    class Resp:
        status_code = 200

        def __init__(self, data):
            self.data = data

        def raise_for_status(self):
            pass

        def json(self):
            return self.data

    def get(url, params=None, **kw):
        seen.append({k: v for k, v in params.items() if k not in ("limit", "offset")})
        if params.get("country") == "in":
            return Resp({"totalFound": 1, "content": [
                {"id": "1", "uuid": "", "name": "Engineer", "location": {"city": "Pune", "country": "in"}}]})
        return Resp({"totalFound": 0 if params.get("locationType") else 4424, "content": []})

    monkeypatch.setattr(s, "polite_get", get)
    out = s.scrape("Acme", "", board="acme", limit=500, countries=["IN"])
    assert seen == [{}, {"country": "in"}, {"locationType": "REMOTE"}]
    assert [j.location for j in out.jobs] == ["Pune, India"] and out.error is None


# ---- experience and missing descriptions (same fixture runs in the Node suite) ----------
CASES = json.loads((Path(__file__).parent / "fixtures" / "experience_cases.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("case", CASES["cases"], ids=lambda c: c["text"][:40])
def test_experience_fixture(case):
    assert extract_min_experience(case["text"]) == case["expected"]


def _score(title, description):
    profile = ResumeProfile(skills=["Python", "SQL", "React", "Git", "C++", "Pandas", "Numpy", "Express"])
    return score_job({"title": title, "location": "Pune, India", "description": description}, profile, PREFS)


def test_missing_description_is_capped_at_medium():
    blurb = "Python SQL React Git C++ Pandas Numpy Express"
    capped = _score("Software Engineer", blurb)
    assert capped["match_level"] == "MEDIUM" and "unchecked" in capped["match_explanation"]
    assert _score("Software Engineer", blurb + LONG)["match_level"] == "HIGH"
    assert _score("Software Engineer Intern", blurb)["match_level"] == "HIGH"


def test_undetected_years_now_exclude():
    assert _score("Software Engineer - C++, Linux - 5 to 8 years - Bangalore", LONG)["match_level"] == "LOW"
    assert _score("Software Engineer", LONG + "3+ years of building ML models")["match_level"] == "LOW"


# ---- paging ---------------------------------------------------------------------------
def test_workday_total_only_on_first_page(monkeypatch):
    """Many tenants answer total=0 from page 2 on; the scraper used to stop at 40 jobs."""
    s = WorkdayScraper()

    def post(endpoint, search, offset, facets=None):
        n = min(20, max(0, 95 - offset))
        return {"total": 0 if offset else 95, "jobPostings": [
            {"title": "SWE", "externalPath": f"/job/{offset + i}", "bulletFields": [f"R{offset + i}"]} for i in range(n)]}

    monkeypatch.setattr(s, "_post", post)
    monkeypatch.setattr("src.scrapers.workday.time.sleep", lambda *_: None)
    out = s.scrape("Acme", "https://acme.wd1.myworkdayjobs.com/Careers", title_filter=lambda t: False)
    assert len(out.jobs) == 95 and not out.truncated


@pytest.mark.parametrize("pages_ok, truncated", [(3, False), (2, True)])
def test_eightfold_early_stop_closes_nothing(monkeypatch, pages_ok, truncated):
    s = EightfoldScraper()

    def get(url, params):
        page = params["start"] // 10
        rows = [{"id": page * 10 + i, "name": "SWE", "locations": ["Pune, India"]} for i in range(10)]
        return {"data": {"count": 30, "positions": rows}} if page < pages_ok else None

    monkeypatch.setattr(s, "_get", get)
    out = s.scrape("Acme", "", board="h|d|pcsx", title_filter=lambda t: False)
    assert out.truncated is truncated


@pytest.mark.parametrize("bullets, expected", [
    (["R00381996", "Mumbai"], "R00381996"),
    (["ATCI-5323686-S2025207", "Bengaluru, Bdc9A"], "ATCI-5323686-S2025207"),
    (["Pune, India", "R1234"], "R1234"),
    (["Regular"], "/job/x_260001"),
    ([], "/job/x_260001"),
])
def test_workday_id_is_never_a_city(bullets, expected):
    assert requisition_id(bullets, "/job/x_260001") == expected


def test_same_link_shares_its_description(repo):
    a, b = (repo.upsert_company(Company(name=n)) for n in "AB")
    url = "https://x.wd1.myworkdayjobs.com/S/job/1"
    repo.sync_jobs(a, [Job(company="A", title="SWE", url=url, external_job_id="R1", description=LONG, location="Pune, India")])
    repo.sync_jobs(b, [Job(company="B", title="SWE", url=url, external_job_id="R1", description="", location="Pune")])
    assert repo.share_descriptions() == 1 and repo.share_descriptions() == 0
    assert {r[0] for r in repo.conn.execute("SELECT location FROM jobs")} == {"Pune, India"}
