"""Automation fixes: DB URL reuse, generic detail cap, failure email."""
import sqlite3

import pandas as pd

from src.database.repository import Repository
from src.models import Company


def _mem_repo():
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    from src.database.schema import SCHEMA_SQL

    conn.executescript(SCHEMA_SQL)
    return Repository(conn)


def test_known_career_urls():
    repo = _mem_repo()
    repo.upsert_company(Company(name="Acme", career_url="https://boards-api.greenhouse.io/v1/boards/acme/jobs"))
    repo.upsert_company(Company(name="Beta", career_url=None))
    m = repo.known_career_urls()
    assert m == {"acme": "https://boards-api.greenhouse.io/v1/boards/acme/jobs"}


def test_pipeline_reuses_stored_url(tmp_path, monkeypatch):
    """Sheet has no URL but DB does -> scrape must use the stored URL (no discovery HTTP)."""
    from src.pipeline import workflow

    xls = tmp_path / "co.xlsx"
    pd.DataFrame([{"Company": "Acme", "Career URL": "", "Priority": "Medium"}]).to_excel(xls, index=False)
    prefs = tmp_path / "prefs.yaml"
    prefs.write_text(
        "locations: [India]\nroles: [Software Engineer]\nemployment_types: [Internship]\n"
        "experience: {max_years: 0}\nfiltering: {keep_ambiguous_locations: true}\n"
        "matching: {semantic_threshold: 0.15}\nllm: {enabled: false}\n"
        "notification: {min_match_level: MEDIUM, max_jobs_per_email: 5}\n"
        "email: {enabled: false}\nscraping: {generic_detail_cap: 30}\n")

    import src.database.db as dbmod

    seen = {}

    class FakeOutcome:
        jobs = []
        error = None
        truncated = False

    def fake_scrape(company, career_url, platform="generic", board=None, timeout=25,
                    user_agent="x", max_jobs=500, generic_detail_cap=None, **kwargs):
        seen["url"] = career_url
        seen["platform"] = platform
        return FakeOutcome()

    def no_network(*a, **k):
        import requests
        raise requests.RequestException("offline test")

    monkeypatch.setattr(workflow, "scrape_company", fake_scrape)
    monkeypatch.setattr("src.agents.career_discovery.requests.get", no_network)
    db_path = tmp_path / "t.db"
    conn = dbmod.connect(db_path)
    repo = Repository(conn)
    repo.upsert_company(Company(name="Acme", career_url="https://example.com/stored-careers"))
    conn.close()

    out = workflow.run_pipeline(excel=xls, prefs_path=prefs, db_path=db_path,
                                max_companies=1, verbose=False, save_digest=False)
    assert seen["url"] == "https://example.com/stored-careers"
    assert out["stats"]["companies_checked"] == 1


def test_generic_detail_cap(monkeypatch):
    from src.scrapers.generic import GenericScraper

    links = "".join(f'<a href="/job{i}">Software Engineer {i}</a>' for i in range(30))

    class FakeResp:
        status_code = 200
        headers = {"Content-Type": "text/html"}
        url = "https://acme.example/careers"
        text = f"<html><body>{links}</body></html>"

        def raise_for_status(self):
            pass

    class FakeDetail:
        status_code = 200
        headers = {"Content-Type": "text/html"}
        text = "<html><body>Python backend role, Bangalore India</body></html>"

        def raise_for_status(self):
            pass

    calls = []

    s = GenericScraper()

    def fake_get(url, **kw):
        calls.append(url)
        if url == "https://acme.example/careers":
            return FakeResp()
        return FakeDetail()

    monkeypatch.setattr(s, "polite_get", fake_get)
    out = s.scrape("Acme", "https://acme.example/careers", max_jobs=500, detail_cap=5)
    assert len(calls) == 6  # 1 listing page + 5 capped detail fetches
    assert len(out.jobs) == 5


def test_generic_rejects_boilerplate(monkeypatch):
    from src.scrapers.generic import GenericScraper

    html = ("<html><body>"
            '<a href="/jobs/1">Skip to main content</a>'
            '<a href="/jobs/2">Cookie Settings</a>'
            '<a href="/jobs/3">Overview</a>'
            '<a href="/jobs/4">Careers</a>'
            '<a href="/jobs/5">Backend Engineer, Platform</a>'
            "</body></html>")

    class FakeResp:
        status_code = 200
        headers = {"Content-Type": "text/html"}
        url = "https://acme.example/careers"
        text = html

        def raise_for_status(self):
            pass

    class FakeDetail:
        status_code = 200
        headers = {"Content-Type": "text/html"}
        text = "<html><body>Python backend role, Bangalore India</body></html>"

        def raise_for_status(self):
            pass

    def fake_get(url, **kw):
        return FakeResp() if url.endswith("/careers") else FakeDetail()

    s = GenericScraper()
    monkeypatch.setattr(s, "polite_get", fake_get)
    out = s.scrape("Acme", "https://acme.example/careers", max_jobs=50)
    titles = [j.title for j in out.jobs]
    assert titles == ["Backend Engineer, Platform"], titles


def test_generic_rejects_marketing_pages(monkeypatch):
    """Regression: product/docs/blog links must not become 'jobs'."""
    from src.scrapers.generic import GenericScraper

    html = ("<html><body>"
            '<a href="https://acme.example/products/vector-database">Vector Databases</a>'
            '<a href="https://acme.example/docs/guides">AI Fleet Management Guide</a>'
            '<a href="https://acme.example/blog/engineering">Engineering blog</a>'
            '<a href="https://acme.example/community/forum">Community Join us</a>'
            '<a href="https://acme.example/careers/learn-more">Learn More</a>'
            '<a href="https://acme.example/careers/all-jobs">114 AI Jobs</a>'
            '<a href="https://acme.example/jobs/swe-intern-1">Software Engineer Intern</a>'
            "</body></html>")

    class FakeResp:
        status_code = 200
        headers = {"Content-Type": "text/html"}
        url = "https://acme.example/careers"
        text = html

        def raise_for_status(self):
            pass

    class FakeDetail:
        status_code = 200
        headers = {"Content-Type": "text/html"}
        text = ("<html><body>Responsibilities: build APIs. Qualifications: Python. "
                "Bangalore, India. Apply now.</body></html>")

        def raise_for_status(self):
            pass

    def fake_get(url, **kw):
        return FakeResp() if url.endswith("/careers") else FakeDetail()

    s = GenericScraper()
    monkeypatch.setattr(s, "polite_get", fake_get)
    out = s.scrape("Acme", "https://acme.example/careers", max_jobs=50)
    assert [j.title for j in out.jobs] == ["Software Engineer Intern"]


def test_email_drops_non_job_links():
    """Regression: stale marketing rows must never reach the digest."""
    from src.agents.email_agent import select_for_email

    scored = [
        {"title": "Vector Databases", "match_level": "MEDIUM", "skill_match": 0.9,
         "canonical_url": "https://acme.example/products/vector-database",
         "location": "", "description": "Explore our database. Book a demo."},
        {"title": "Responsible AI", "match_level": "MEDIUM", "skill_match": 0.9,
         "canonical_url": "https://acme.example/ai-ethics", "location": "",
         "description": "Our AI principles. Read more."},
        {"title": "Learn More", "match_level": "MEDIUM", "skill_match": 0.9,
         "canonical_url": "https://acme.example/careers/learn-more", "location": "",
         "description": "Life at Acme."},
        {"title": "Software Quality Engineer", "match_level": "MEDIUM", "skill_match": 0.5,
         "canonical_url": "https://acme.example/jobs/sqe-1", "location": "",
         "description": "Test software."},
    ]
    sel = select_for_email(scored)
    assert [j["title"] for j in sel] == ["Software Quality Engineer"], sel


def test_failure_email_sent_and_skipped(monkeypatch):
    from src.notifications.email import send_failure_email

    sent = []

    class FakeSMTP:
        def __init__(self, *a, **k):
            pass

        def starttls(self):
            pass

        def login(self, *a):
            pass

        def sendmail(self, *a):
            sent.append(a)

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    monkeypatch.setattr("smtplib.SMTP", FakeSMTP)
    cfg = {"enabled": True, "smtp_host": "x", "smtp_port": 587, "use_tls": True,
           "sender": "a@x", "recipient": "b@x", "username": "", "password": ""}
    res = send_failure_email(ValueError("boom"), cfg)
    assert res["status"] == "sent" and len(sent) == 1
    res2 = send_failure_email(ValueError("boom"), {**cfg, "enabled": False})
    assert res2["status"] == "skipped"


def test_visibility_column_read(tmp_path):
    from src.agents.excel_manager import read_companies_excel

    p = tmp_path / "v.xlsx"
    pd.DataFrame([
        {"Company": "Vis", "Career URL": "http://x", "Jobs Visible? (checked)": "Jobs visible"},
        {"Company": "Blocked", "Career URL": "http://y", "Jobs Visible? (checked)": "Blocked/unreachable"},
        {"Company": "Plain", "Career URL": "http://z"},
    ]).to_excel(p, index=False)
    cos = {c.name: c for c in read_companies_excel(p)}
    assert cos["Vis"].visibility == "Jobs visible"
    assert cos["Blocked"].visibility == "Blocked/unreachable"
    assert cos["Plain"].visibility is None


def test_pipeline_skips_blocked_visibility(tmp_path, monkeypatch):
    from src.pipeline import workflow

    xls = tmp_path / "co.xlsx"
    pd.DataFrame([
        {"Company": "SkipMe", "Career URL": "http://x", "Jobs Visible?": "Blocked/unreachable"},
        {"Company": "DoMe", "Career URL": "http://y", "Jobs Visible?": "Jobs visible"},
    ]).to_excel(xls, index=False)
    prefs = tmp_path / "prefs.yaml"
    prefs.write_text(
        "locations: [India]\nroles: [Software Engineer]\nemployment_types: [Internship]\n"
        "experience: {max_years: 0}\nfiltering: {keep_ambiguous_locations: true}\n"
        "matching: {semantic_threshold: 0.15}\nllm: {enabled: false}\n"
        "notification: {min_match_level: MEDIUM, max_jobs_per_email: 5}\n"
        "email: {enabled: false}\nscraping: {generic_detail_cap: 30, skip_visibility: [Blocked/unreachable]}\n")

    scraped = []

    class FakeOutcome:
        jobs = []
        error = None
        truncated = False

    def fake_scrape(company, career_url, *args, **kw):
        scraped.append(company)
        return FakeOutcome()

    monkeypatch.setattr(workflow, "scrape_company", fake_scrape)
    out = workflow.run_pipeline(excel=xls, prefs_path=prefs, db_path=tmp_path / "t.db",
                                    verbose=False, save_digest=False)
    assert scraped == ["DoMe"]
    assert out["stats"]["skipped"] == 1
    statuses = {c["company"]: c["status"] for c in out["companies"]}
    assert statuses == {"SkipMe": "skipped", "DoMe": "ok"}


def test_manual_check_list_is_skipped_unless_board_link(tmp_path, monkeypatch):
    """Companies in the 'Not Auto-Tracked' sheet are skipped, except when a job-board link is pasted."""
    from src.pipeline import workflow

    xls = tmp_path / "co.xlsx"
    with pd.ExcelWriter(xls) as xw:
        pd.DataFrame([{"Company": "Acme", "Career URL": "https://acme.com/careers"},
                      {"Company": "Beta", "Career URL": "https://beta.com/careers"},
                      {"Company": "Gamma", "Career URL": "https://gamma.com/careers"}]).to_excel(
            xw, sheet_name="Companies to Apply", index=False)
        pd.DataFrame([{"Company": "Beta", "Careers Page": "https://beta.com/careers"},
                      {"Company": "Gamma", "Careers Page": "https://jobs.lever.co/gamma"}]).to_excel(
            xw, sheet_name="Not Auto-Tracked", index=False)
    prefs = tmp_path / "prefs.yaml"
    prefs.write_text("locations: [India]\nroles: [Software Engineer]\nllm: {enabled: false}\n"
                     "email: {enabled: false}\n")
    seen = []

    class FakeOutcome:
        jobs = []
        error = None

    monkeypatch.setattr(workflow, "scrape_company",
                        lambda company, career_url, *a, **k: seen.append((company, career_url)) or FakeOutcome())
    monkeypatch.setattr("src.agents.career_discovery.requests.get",
                        lambda *a, **k: (_ for _ in ()).throw(__import__("requests").RequestException("offline")))
    workflow.run_pipeline(excel=xls, prefs_path=prefs, db_path=tmp_path / "t.db", verbose=False, save_digest=False)
    names = dict(seen)
    assert "Acme" in names and "Beta" not in names
    assert names.get("Gamma") == "https://jobs.lever.co/gamma"
