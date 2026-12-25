"""Adapter unit tests with mocked HTTP (no network)."""
import json

from src.models import Job
from src.scrapers.greenhouse import GreenhouseScraper
from src.scrapers.lever import LeverScraper
from src.scrapers.router import get_scraper


class FakeResp:
    def __init__(self, payload, status=200):
        self._payload = payload
        self.status_code = status
        self.headers = {"Content-Type": "application/json"}
        self.url = "http://fake"

    def raise_for_status(self):
        if self.status_code >= 400:
            raise Exception(f"http {self.status_code}")

    def json(self):
        return self._payload


def test_greenhouse_parses_jobs(monkeypatch):
    payload = {"jobs": [
        {"id": 1, "title": "ML Intern", "absolute_url": "https://x/1",
         "location": {"name": "Bangalore, India"}, "departments": [{"name": "Eng"}],
         "content": "<p>Python PyTorch</p>"},
        {"id": 2, "title": "HR Intern", "absolute_url": "https://x/2",
         "location": {"name": "Mumbai, India"}, "departments": [], "content": "recruiting"},
    ]}
    s = GreenhouseScraper()
    monkeypatch.setattr(s, "polite_get", lambda url, **kw: FakeResp(payload))
    out = s.scrape("Acme", "https://boards-api.greenhouse.io/v1/boards/acme/jobs", board="acme")
    assert out.error is None and len(out.jobs) == 2
    assert out.jobs[0].title == "ML Intern" and out.jobs[0].platform == "greenhouse"
    assert "Python" in out.jobs[0].description


def test_lever_parses_jobs(monkeypatch):
    payload = [{"id": "a1", "text": "Software Engineer Intern",
                "hostedUrl": "https://jobs.lever.co/x/a1",
                "categories": {"location": "Bangalore, India", "commitment": "Internship"},
                "description": "<p>Python backend</p>", "lists": [], "createdAt": 1727000000000}]
    s = LeverScraper()
    monkeypatch.setattr(s, "polite_get", lambda url, **kw: FakeResp(payload))
    out = s.scrape("Acme", "https://api.lever.co/v0/postings/acme", board="acme")
    assert len(out.jobs) == 1 and out.jobs[0].employment_type == "Internship"


def test_router():
    assert get_scraper("greenhouse").platform == "greenhouse"
    assert get_scraper("lever").platform == "lever"
    assert get_scraper("ashby").platform == "ashby"
    assert get_scraper("smartrecruiters").platform == "smartrecruiters"
    assert get_scraper("workday").platform == "workday"
    assert get_scraper("whatever").platform == "generic"


def test_greenhouse_404_recorded(monkeypatch):
    s = GreenhouseScraper()
    monkeypatch.setattr(s, "polite_get", lambda url, **kw: FakeResp({}, status=404))
    out = s.scrape("Nope", "https://boards-api.greenhouse.io/v1/boards/nope/jobs", board="nope")
    assert out.jobs == [] and out.error


def test_ashby_parses_jobs(monkeypatch):
    from src.scrapers.ashby import AshbyScraper

    payload = {"jobs": [
        {"id": "a1", "title": "ML Engineer", "jobUrl": "https://jobs.ashbyhq.com/x/a1",
         "locationName": "Bangalore, India", "departmentName": "Engineering",
         "employmentType": "FULL_TIME", "descriptionPlain": "Python ML platform work",
         "compensationTierSummary": "$100k", "publishedAt": "2026-09-01"},
    ]}
    s = AshbyScraper()
    monkeypatch.setattr(s, "polite_get", lambda url, **kw: FakeResp(payload))
    out = s.scrape("Acme", "https://api.ashbyhq.com/posting-api/job-board/acme", board="acme")
    assert out.error is None and len(out.jobs) == 1
    j = out.jobs[0]
    assert j.title == "ML Engineer" and j.platform == "ashby"
    assert j.location == "Bangalore, India" and j.salary == "$100k"


def test_ashby_404_recorded(monkeypatch):
    from src.scrapers.ashby import AshbyScraper

    s = AshbyScraper()
    monkeypatch.setattr(s, "polite_get", lambda url, **kw: FakeResp({}, status=404))
    out = s.scrape("Nope", "https://api.ashbyhq.com/posting-api/job-board/nope", board="nope")
    assert out.jobs == [] and out.error


def test_smartrecruiters_parses_jobs(monkeypatch):
    from src.scrapers.smartrecruiters import SmartRecruitersScraper

    listing = {"content": [
        {"id": "1", "uuid": "u1", "name": "Backend Engineer",
         "location": {"city": "Bangalore", "country": "India"},
         "department": {"label": "Engineering"},
         "typeOfEmployment": {"label": "Full-time"},
         "function": {"label": "Software"},
         "releasedDate": "2026-09-01", "refNumber": "REQ1"},
    ], "totalFound": 1}
    # sections as a keyed OBJECT (real SmartRecruiters shape)
    detail = {"jobAd": {"sections": {
        "about": {"title": "About", "text": "<p>Build APIs in Python.</p>"}}}}

    class FakeDetail:
        status_code = 200

        def json(self):
            return detail

    s = SmartRecruitersScraper()
    monkeypatch.setattr(s, "polite_get", lambda url, **kw: FakeResp(listing))
    monkeypatch.setattr(s.session, "get", lambda url, **kw: FakeDetail())
    out = s.scrape("Acme", "https://api.smartrecruiters.com/v1/companies/acme/postings", board="acme")
    assert out.error is None and len(out.jobs) == 1
    j = out.jobs[0]
    assert j.title == "Backend Engineer" and j.platform == "smartrecruiters"
    assert j.location == "Bangalore, India"
    assert "Python" in j.description


def test_smartrecruiters_404_recorded(monkeypatch):
    from src.scrapers.smartrecruiters import SmartRecruitersScraper

    s = SmartRecruitersScraper()
    monkeypatch.setattr(s, "polite_get", lambda url, **kw: FakeResp({}, status=404))
    out = s.scrape("Nope", "https://api.smartrecruiters.com/v1/companies/nope/postings", board="nope")
    assert out.jobs == [] and out.error
