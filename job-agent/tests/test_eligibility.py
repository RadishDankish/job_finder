"""Skip list, batch and degree rules (fixture shared with server/tests), plus dates and dedupe."""
import json
import sqlite3
from datetime import date
from pathlib import Path

import pytest

from src.database.repository import Repository
from src.database.schema import SCHEMA_SQL
from src.matching.dates import age_days, parse_posted
from src.matching.eligibility import batch_verdict, needs_advanced_degree, skip_reason, wants_experienced
from src.matching.location import workday_office
from src.matching.text import clean_text
from src.models import Company, Job
from src.scrapers.greenhouse import GreenhouseScraper

FIX = json.loads((Path(__file__).parent / "fixtures" / "eligibility_cases.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("c", FIX["batch"], ids=lambda c: (c["title"] + " | " + c["text"])[:60])
def test_batch(c):
    assert batch_verdict(c["title"], c["text"], FIX["graduation_year"]) == c["expected"]


@pytest.mark.parametrize("c", FIX["degree"], ids=lambda c: c["text"][:50])
def test_degree(c):
    assert needs_advanced_degree(c["text"]) is c["expected"]


@pytest.mark.parametrize("c", FIX["skip"], ids=lambda c: f"{c['company']}-{c['title']}")
def test_skip(c):
    assert bool(skip_reason(c["company"], c["title"], FIX["prefs"])) is c["expected"]


def test_posted_dates():
    day = date(2026, 12, 24)
    for raw, want in [("2026-12-01T10:00:00Z", "2026-12-01"), ("Posted Today", "2026-12-24"),
                      ("Posted Yesterday", "2026-12-23"), ("Posted 5 Days Ago", "2026-12-19"),
                      ("Posted 30+ Days Ago", "2026-11-24"), ("December 22, 2026", "2026-12-22"),
                      ("1766534400", "2025-12-24"), ("1766534400000", "2025-12-24"), ("", None), ("soon", None)]:
        assert parse_posted(raw, day) == want, raw
    assert age_days("2026-12-14", day) == 10
    assert age_days(None, day) is None


def test_workday_office_from_link():
    assert workday_office("https://acme.wd1.myworkdayjobs.com/en-US/Careers/job/Bangalore-India/SWE_R1") == "Bangalore India"
    assert workday_office("https://acme.wd1.myworkdayjobs.com/Careers/job/Main-Campus/SWE_R1") == ""


# ---- posting quality ------------------------------------------------------------------
@pytest.fixture
def repo():
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.executescript(SCHEMA_SQL)
    return Repository(conn)


def _match(repo):
    for r in repo.conn.execute("SELECT id FROM jobs").fetchall():
        repo.save_match(r["id"], {"role_match": "x", "location_match": "x", "skill_match": 1, "eligibility": "eligible",
                                  "match_level": "HIGH", "match_explanation": "", "matched_skills": [], "missing_skills": [],
                                  "fit_score": 90, "role_tier": "core", "location_status": "match", "location_reason": ""})


def _job(jid, url, title="SDE", desc="Build Python services. " * 20):
    return Job(company="A", title=title, location="Pune, India", url=url, description=desc, external_job_id=jid)


def test_duplicate_postings_keep_one(repo):
    a, b = (repo.upsert_company(Company(name=n)) for n in ("Broadcom", "VMware"))
    repo.sync_jobs(a, [_job("1", "https://x/job?id=1"), _job("2", "https://x/job?id=2", title="SDE II")])
    repo.sync_jobs(b, [_job("1", "https://X/job?id=1")])  # the same link under a second company
    _match(repo)
    assert len(repo.drop_duplicate_matches()) == 1
    assert repo.conn.execute("SELECT count(*) FROM job_matches").fetchone()[0] == 2


def test_cut_description_is_fetched_again(repo):
    cid = repo.upsert_company(Company(name="A"))
    repo.sync_jobs(cid, [_job("cut", "https://x/1", desc="x" * 8000), _job("full", "https://x/2", desc="x" * 7999)])
    assert repo.described_job_ids(cid) == {"full"}


def test_greenhouse_uses_offices_when_location_is_only_hybrid(monkeypatch):
    class Resp:
        status_code = 200

        def raise_for_status(self):
            pass

        def json(self):
            base = {"title": "SDE", "absolute_url": "https://x/1", "content": "", "first_published": "2026-12-01T00:00:00-05:00"}
            return {"jobs": [{**base, "id": 1, "location": {"name": "Hybrid"}, "offices": [{"name": "Bengaluru, India"}]},
                             {**base, "id": 2, "location": {"name": "Austin, TX"}, "offices": [{"name": "Bengaluru, India"}]}]}

    monkeypatch.setattr(GreenhouseScraper, "polite_get", lambda self, *a, **k: Resp())
    jobs = GreenhouseScraper().scrape("Acme", "https://boards.greenhouse.io/acme").jobs
    assert [j.location for j in jobs] == ["Bengaluru, India (Hybrid)", "Austin, TX"]
    assert jobs[0].posted_date == "2026-12-01T00:00:00-05:00"


def test_html_never_hides_the_years(repo):
    escaped = "&lt;ul&gt;&lt;li&gt;&lt;strong&gt;15&lt;/strong&gt;+ Years of experience&amp;nbsp;&lt;/li&gt;&lt;li&gt;C &amp;amp; C++&lt;/li&gt;&lt;/ul&gt;"
    assert clean_text(escaped) == "15+ Years of experience\n\nC & C++"
    assert clean_text("Pay if a < b and c > d") == "Pay if a < b and c > d"
    cid = repo.upsert_company(Company(name="A"))
    repo.sync_jobs(cid, [_job("1", "https://x/1", desc="<p><b>15</b>+ years of experience</p>" + "Python. " * 40)])
    assert repo.strip_stored_html() == 1 and repo.strip_stored_html() == 0
    assert repo.conn.execute("SELECT description FROM jobs").fetchone()[0].startswith("15+ years of experience")


@pytest.mark.parametrize("c", FIX["experienced"], ids=lambda c: c["text"][:50])
def test_experienced_wording(c):
    assert wants_experienced(c["text"]) is c["expected"]
