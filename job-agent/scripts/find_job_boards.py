"""Look for a company's public job board (Greenhouse, Lever, Ashby, SmartRecruiters, Workable,
Workday) by trying likely board names against each platform's public API.

    python scripts/find_job_boards.py "Razorpay" "Coupa Software"
    python scripts/find_job_boards.py --zero-jobs        # every company whose last scrape found 0 jobs

A "hit" means the API answered with real postings. Check the sample locations: a hit can belong to
a different company with the same name (e.g. "Navi" in San Francisco vs Navi in Bengaluru).
Add good hits to KNOWN_BOARDS / KNOWN_WORKDAY in src/agents/career_discovery.py, or paste the
board link into the sheet's Careers Page column.
"""
from __future__ import annotations

import re
import sqlite3
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36",
      "Accept": "application/json", "Accept-Encoding": "gzip, deflate"}
WD_SITES = ["External", "Careers", "careers", "External_Careers", "External_Career_Site", "jobs", "Search"]


def slugs(name: str) -> list[str]:
    words = re.findall(r"[a-z0-9]+", re.sub(r"\(.*?\)", " ", name.lower()))
    base = "".join(words)
    out = [base] + words[:1] + (["-".join(words)] if len(words) > 1 else [])
    for suf in ("labs", "tech", "technologies", "inc", "capital", "securities", "software", "ai", "india", "money"):
        if base.endswith(suf) and len(base) - len(suf) >= 3:
            out.append(base[: -len(suf)])
    return list(dict.fromkeys(s for s in out if s))[:5]


def _get(url):
    try:
        return requests.get(url, headers=UA, timeout=12)
    except requests.RequestException:
        return None


def _post(url, body):
    try:
        return requests.post(url, json=body, headers={**UA, "Content-Type": "application/json"}, timeout=12)
    except requests.RequestException:
        return None


def check(name: str) -> tuple[str, list[str]]:
    hits: list[str] = []
    for s in slugs(name):
        r = _get(f"https://boards-api.greenhouse.io/v1/boards/{s}/jobs")
        if r is not None and r.status_code == 200 and r.json().get("jobs"):
            j = r.json()["jobs"]
            hits.append(f"greenhouse:{s} ({len(j)} jobs, e.g. {', '.join(x['location']['name'] for x in j[:2])})")
        r = _get(f"https://api.lever.co/v0/postings/{s}?mode=json")
        if r is not None and r.status_code == 200 and isinstance(r.json(), list) and r.json():
            j = r.json()
            hits.append(f"lever:{s} ({len(j)} jobs, e.g. {', '.join(str(x.get('categories', {}).get('location')) for x in j[:2])})")
        r = _get(f"https://api.ashbyhq.com/posting-api/job-board/{s}")
        if r is not None and r.status_code == 200 and r.json().get("jobs"):
            j = r.json()["jobs"]
            hits.append(f"ashby:{s} ({len(j)} jobs, e.g. {', '.join(str(x.get('location')) for x in j[:2])})")
        r = _get(f"https://api.smartrecruiters.com/v1/companies/{s}/postings?limit=2")
        if r is not None and r.status_code == 200 and r.json().get("totalFound"):
            hits.append(f"smartrecruiters:{s} ({r.json()['totalFound']} jobs)")
        r = _get(f"https://apply.workable.com/api/v1/widget/accounts/{s}")
        if r is not None and r.status_code == 200 and r.json().get("jobs"):
            hits.append(f"workable:{s} ({len(r.json()['jobs'])} jobs)")
    tenant = re.sub(r"[^a-z0-9]", "", name.lower())
    for wd in ("wd1", "wd3", "wd5", "wd12", "wd103"):
        try:
            requests.head(f"https://{tenant}.{wd}.myworkdayjobs.com", timeout=6)
        except requests.RequestException:
            continue
        for site in WD_SITES + [f"{tenant}_Careers", tenant]:
            r = _post(f"https://{tenant}.{wd}.myworkdayjobs.com/wday/cxs/{tenant}/{site}/jobs",
                      {"appliedFacets": {}, "limit": 1, "offset": 0, "searchText": ""})
            if r is not None and r.status_code == 200 and r.json().get("total"):
                hits.append(f"workday:{tenant}|{wd}|{site} ({r.json()['total']} jobs) -> "
                            f"https://{tenant}.{wd}.myworkdayjobs.com/{site}")
                return name, hits
    return name, hits


def main(argv: list[str]) -> None:
    if "--zero-jobs" in argv:
        conn = sqlite3.connect(ROOT / "data" / "jobs.db")
        names = [r[0] for r in conn.execute(
            """SELECT c.name FROM scrape_runs sr JOIN companies c ON c.id = sr.company_id
               WHERE sr.id IN (SELECT MAX(id) FROM scrape_runs GROUP BY company_id)
                 AND COALESCE(sr.jobs_found, 0) = 0""")]
    else:
        names = [a for a in argv if not a.startswith("--")]
    if not names:
        print(__doc__)
        return
    with ThreadPoolExecutor(8) as ex:
        for name, hits in ex.map(check, names):
            print(f"{name}: " + ("; ".join(hits) if hits else "no public board found"))


if __name__ == "__main__":
    main(sys.argv[1:])
