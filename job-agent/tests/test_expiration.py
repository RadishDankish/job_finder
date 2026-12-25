"""New/updated/expired detection tests (SQLite in-memory)."""
import src.database.db as dbmod
from src.database.repository import Repository
from src.models import Job


def _repo():
    import sqlite3

    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    from src.database.schema import SCHEMA_SQL

    conn.executescript(SCHEMA_SQL)
    return Repository(conn)


def _job(title="ML Intern", loc="Bangalore, India", jid="1"):
    return Job(company="Acme", title=title, location=loc, url=f"https://x/{jid}",
               description="Python", external_job_id=jid)


def test_new_updated_expired():
    repo = _repo()
    cid = repo.upsert_company.__self__ if False else repo.upsert_company(
        __import__("src.models", fromlist=["Company"]).Company(name="Acme", career_url="http://x"))
    r1 = repo.sync_jobs(cid, [_job("ML Intern", jid="1"), _job("SWE Intern", jid="2")])
    assert r1 == {"found": 2, "new": 2, "updated": 0, "expired": 0}
    # second run: one changed title -> updated; one missing once -> suspected (not expired yet)
    r2 = repo.sync_jobs(cid, [_job("ML Intern (edited)", jid="1")])
    assert r2["new"] == 0 and r2["updated"] == 1 and r2["expired"] == 0
    rows = {r["external_job_id"]: r for r in repo.conn.execute("SELECT * FROM jobs")}
    assert rows["2"]["status"] == "SUSPECTED_CLOSED"
    # third run still missing -> expired
    r3 = repo.sync_jobs(cid, [_job("ML Intern (edited)", jid="1")])
    assert r3["expired"] == 1
    rows = {r["external_job_id"]: r for r in repo.conn.execute("SELECT * FROM jobs")}
    assert rows["2"]["status"] == "EXPIRED"
    # re-appears -> revived
    r4 = repo.sync_jobs(cid, [_job("ML Intern (edited)", jid="1"), _job("SWE Intern", jid="2")])
    rows = {r["external_job_id"]: r for r in repo.conn.execute("SELECT * FROM jobs")}
    assert rows["2"]["status"] in ("UPDATED", "ACTIVE")


def test_excel_layouts(tmp_path):
    import pandas as pd

    from src.agents.excel_manager import read_companies_excel

    # spec layout
    p1 = tmp_path / "a.xlsx"
    pd.DataFrame([{"Company": "Acme", "Career URL": "http://x", "Priority": "High", "Locations": "India"}]).to_excel(p1, index=False)
    assert read_companies_excel(p1)[0].name == "Acme"
    # provided-file layout
    p2 = tmp_path / "b.xlsx"
    pd.DataFrame([{"S.No": 1, "Company": "Beta", "Careers Page": "http://y"}]).to_excel(p2, index=False)
    assert read_companies_excel(p2)[0].career_url == "http://y"
