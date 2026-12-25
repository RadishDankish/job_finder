"""Career-page discovery agent.

Strategy (free, no paid APIs):
1. If Excel already has a career URL -> use it.
2. Else check curated KNOWN_BOARDS mapping (Greenhouse/Lever board tokens + Workday tenants).
3. Else fetch https://<company-slug>.com, follow /careers link heuristics.
4. Detect platform from URL/HTML (greenhouse.io, lever.co, myworkdayjobs.com).
5. Store discovered URL for reuse (Repository.upsert_company does this).

All network calls use plain requests + polite User-Agent; failures are recorded, never raised.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from urllib.parse import urljoin, urlparse

import requests

# Curated board identifiers — every entry verified live against the official API
# (2026-11-27 probe). A verified board ALWAYS beats a marketing careers URL from the sheet,
# because the generic HTML scraper cannot see jobs rendered by JavaScript.
# Greenhouse: boards-api.greenhouse.io/v1/boards/{token}/jobs
# Lever: api.lever.co/v0/postings/{token}
# Ashby: api.ashbyhq.com/posting-api/job-board/{token}
# SmartRecruiters: api.smartrecruiters.com/v1/companies/{token}/postings
KNOWN_BOARDS: dict[str, dict] = {
    # Greenhouse
    "coinbase": {"platform": "greenhouse", "board": "coinbase"},
    "stripe": {"platform": "greenhouse", "board": "stripe"},
    "twilio": {"platform": "greenhouse", "board": "twilio"},
    "databricks": {"platform": "greenhouse", "board": "databricks"},
    "cloudflare": {"platform": "greenhouse", "board": "cloudflare"},
    "mongodb": {"platform": "greenhouse", "board": "mongodb"},
    "zscaler": {"platform": "greenhouse", "board": "zscaler"},
    "rubrik": {"platform": "greenhouse", "board": "rubrik"},
    "datadog": {"platform": "greenhouse", "board": "datadog"},
    "airbnb": {"platform": "greenhouse", "board": "airbnb"},
    "jane street": {"platform": "greenhouse", "board": "janestreet"},
    "graviton research capital": {"platform": "greenhouse", "board": "gravitonresearchcapital"},
    "jump trading": {"platform": "greenhouse", "board": "jumptrading"},
    "squarepoint capital": {"platform": "greenhouse", "board": "squarepointcapital"},
    "tower research capital": {"platform": "greenhouse", "board": "towerresearchcapital"},
    "hudson river trading": {"platform": "greenhouse", "board": "wehrtyou"},
    "imc": {"platform": "greenhouse", "board": "imc"},
    "worldquant": {"platform": "greenhouse", "board": "worldquant"},
    "inmobi": {"platform": "greenhouse", "board": "inmobi"},
    "bloomreach": {"platform": "greenhouse", "board": "bloomreach"},
    "dialpad": {"platform": "greenhouse", "board": "dialpad"},
    "druva": {"platform": "greenhouse", "board": "druva"},
    "celigo": {"platform": "greenhouse", "board": "celigo"},
    "netradyne": {"platform": "greenhouse", "board": "netradyne"},
    "groww": {"platform": "greenhouse", "board": "groww"},
    "glance": {"platform": "greenhouse", "board": "glance"},
    "slice": {"platform": "greenhouse", "board": "slice"},
    "yugabyte": {"platform": "greenhouse", "board": "yugabyte"},
    "commerceiq": {"platform": "greenhouse", "board": "commerceiq"},
    "contentstack": {"platform": "greenhouse", "board": "contentstack"},
    "porter": {"platform": "greenhouse", "board": "porter"},
    "mercari": {"platform": "greenhouse", "board": "mercari"},
    "sumo logic": {"platform": "greenhouse", "board": "sumologic"},
    "motive": {"platform": "greenhouse", "board": "motive"},
    "commvault": {"platform": "greenhouse", "board": "commvault"},
    "razorpay": {"platform": "greenhouse", "board": "razorpaysoftwareprivatelimited"},
    "alphasense": {"platform": "greenhouse", "board": "alphasense"},
    "okta": {"platform": "greenhouse", "board": "okta"},
    "pure storage": {"platform": "greenhouse", "board": "purestorage"},
    "bitgo": {"platform": "greenhouse", "board": "bitgo"},
    "new relic": {"platform": "greenhouse", "board": "newrelic"},
    "celonis": {"platform": "greenhouse", "board": "celonis"},
    "gitlab": {"platform": "greenhouse", "board": "gitlab"},
    "harness": {"platform": "greenhouse", "board": "harnessinc"},
    "dremio": {"platform": "greenhouse", "board": "dremio"},
    "nk securities": {"platform": "greenhouse", "board": "nksecuritiesresearch"},
    "fs investments": {"platform": "greenhouse", "board": "futurestandard"},
    # Lever
    "meesho": {"platform": "lever", "board": "meesho"},
    "cred": {"platform": "lever", "board": "cred"},
    "hotstar": {"platform": "lever", "board": "hotstar"},
    "mindtickle": {"platform": "lever", "board": "mindtickle"},
    "epifi (fi money)": {"platform": "lever", "board": "epifi"},
    "pocketfm": {"platform": "lever", "board": "pocketfm"},
    "paytm": {"platform": "lever", "board": "paytm"},
    "shopify": {"platform": "lever", "board": "shopify"},
    "quora": {"platform": "lever", "board": "quora"},
    "quizizz": {"platform": "lever", "board": "Wayground"},
    "greenlight": {"platform": "lever", "board": "greenlight"},
    "saviynt": {"platform": "lever", "board": "saviynt"},
    "coupa software": {"platform": "lever", "board": "coupa"},
    # Workable
    "bharatx": {"platform": "workable", "board": "bharatx"},
    "kaleyra": {"platform": "workable", "board": "kaleyra"},
    # Ashby
    "snowflake": {"platform": "ashby", "board": "snowflake"},
    "uipath": {"platform": "ashby", "board": "uipath"},
    "tekion": {"platform": "ashby", "board": "tekion"},
    "confluent": {"platform": "ashby", "board": "confluent"},
    "atlan": {"platform": "ashby", "board": "atlan"},
    "verint": {"platform": "ashby", "board": "verint"},
    "alphonso": {"platform": "ashby", "board": "lgads"},
    "bidgely": {"platform": "ashby", "board": "bidgely-inc"},
    # SmartRecruiters
    "servicenow": {"platform": "smartrecruiters", "board": "servicenow"},
    "swiggy": {"platform": "smartrecruiters", "board": "swiggy"},
    "grab": {"platform": "smartrecruiters", "board": "grab"},
    "western digital": {"platform": "smartrecruiters", "board": "westerndigital"},
    "sembly": {"platform": "smartrecruiters", "board": "sembly"},
    "cars24": {"platform": "smartrecruiters", "board": "cars24"},
    "bosch global software technologies": {"platform": "smartrecruiters", "board": "BoschGroup"},
    "sixt r&d": {"platform": "smartrecruiters", "board": "Sixt"},
    "renesas": {"platform": "smartrecruiters", "board": "RenesasElectronics"},
    # Jibe (iCIMS career sites) — board = host
    "amd": {"platform": "jibe", "board": "careers.amd.com"},
    "docusign": {"platform": "jibe", "board": "careers.docusign.com"},
    "zs associates": {"platform": "jibe", "board": "jobs.zs.com"},
    # Oracle Cloud Recruiting — board = "host|site"
    "nokia": {"platform": "oracle", "board": "fa-evmr-saasfaprod1.fa.ocs.oraclecloud.com|CX_1"},
    "texas instruments": {"platform": "oracle", "board": "edbz.fa.us2.oraclecloud.com|CX"},
    "chubb business services": {"platform": "oracle", "board": "fa-ewgu-saasfaprod1.fa.ocs.oraclecloud.com|CX_1"},
    # Custom public APIs
    "amazon": {"platform": "amazon", "board": "amazon"},
}

# Workday CXS tenants {company_key: (tenant, wdN, site)} — verified 2026-11-27.
KNOWN_WORKDAY: dict[str, tuple[str, str, str]] = {
    "nvidia": ("nvidia", "wd5", "NVIDIAExternalCareerSite"),
    "salesforce": ("salesforce", "wd12", "External_Career_Site"),
    "slack": ("salesforce", "wd12", "External_Career_Site"),
    "intel": ("intel", "wd1", "External"),
    "adobe": ("adobe", "wd5", "external_experienced"),
    "mastercard": ("mastercard", "wd1", "CorporateCareers"),
    "palo alto networks": ("paloaltonetworks", "wd5", "panwexternalcareers"),
    "autodesk": ("autodesk", "wd1", "Ext"),
    "broadcom": ("broadcom", "wd1", "External_Career"),
    "vmware": ("broadcom", "wd1", "External_Career"),
    "workday": ("workday", "wd5", "Workday"),
    "cloudera": ("cloudera", "wd5", "External_Career"),
    "hewlett packard enterprise": ("hpe", "wd5", "Jobsathpe"),
    "samsung": ("sec", "wd3", "Samsung_Careers"),
    "samsung r&d": ("sec", "wd3", "Samsung_Careers"),
    "deutsche bank": ("db", "wd3", "DBWebsite"),
    "ebay": ("ebay", "wd5", "apply"),
    "syncrohny": ("synchronyfinancial", "wd5", "careers"),
    "baker hughes": ("bakerhughes", "wd5", "BakerHughes"),
    "globalfoundries": ("globalfoundries", "wd1", "External"),
    "carrier tech": ("carrier", "wd5", "jobs"),
    "sabre corporation": ("sabre", "wd1", "SabreJobs"),
    "sifive": ("sifive", "wd1", "sifivecareers"),
    "amadeus": ("amadeus", "wd502", "jobs"),
    "signify (philips lighting)": ("lighting", "wd3", "jobs-and-careers"),
    "mavenir": ("mavenir", "wd1", "Mavenir_Careers"),
    "accenture": ("accenture", "wd103", "AccentureCareers"),
    "accenture strategy & consulting": ("accenture", "wd103", "AccentureCareers"),
    "capital one": ("capitalone", "wd12", "Capital_One"),
    "crowdstrike": ("crowdstrike", "wd5", "crowdstrikecareers"),
    "blackrock": ("blackrock", "wd1", "BlackRock_Professional"),
    "expedia": ("expedia", "wd108", "search"),
    "paypal": ("paypal", "wd1", "jobs"),
    "micron technology": ("micron", "wd1", "External"),
    "kla": ("kla", "wd1", "Search"),
    "gartner": ("gartner", "wd5", "EXT"),
    "guidewire software": ("guidewire", "wd5", "external"),
    "fox corporation": ("fox", "wd1", "Domestic"),
    "citi bank": ("citi", "wd5", "2"),
    "morgan stanley": ("ms", "wd5", "External"),
    "visa": ("visa", "wd5", "visa"),
    "cisco": ("cisco", "wd5", "cisco_Careers"),
    "cohesity": ("cohesity", "wd5", "cohesity_Careers"),
    "ringcentral": ("ringcentral", "wd1", "ringcentral_Careers"),
}

# Eightfold career sites {company_key: (host, domain, api)} — api "pcsx" or "v2".
KNOWN_EIGHTFOLD: dict[str, tuple[str, str, str]] = {
    "microsoft": ("apply.careers.microsoft.com", "microsoft.com", "pcsx"),
    "netflix": ("explore.jobs.netflix.net", "netflix.com", "v2"),
    "qualcomm": ("careers.qualcomm.com", "qualcomm.com", "pcsx"),
    "lam research": ("careers.lamresearch.com", "lamresearch.com", "pcsx"),
}

ATS_URL_MARKERS = ("greenhouse.io", "lever.co", "ashbyhq.com", "smartrecruiters.com",
                   "myworkdayjobs.com", "apply.workable.com")
_WD_URL = re.compile(r"https?://([a-z0-9\-]+)\.(wd\d+)\.myworkdayjobs\.com/(?:[a-z]{2}-[A-Z]{2}/)?([A-Za-z0-9_\-]+)")


def _slug(name: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "", name.lower())
    return s


@dataclass
class DiscoveryResult:
    company: str
    career_url: str | None
    platform: str  # greenhouse | lever | workday | generic | unknown
    board: str | None = None
    source: str = "provided"  # provided | curated | discovered | failed
    error: str | None = None


def workday_url(tenant: str, wd: str, site: str) -> str:
    return f"https://{tenant}.{wd}.myworkdayjobs.com/{site}"


def detect_platform(url: str, html: str = "") -> tuple[str, str | None]:
    u = url.lower()
    if "greenhouse.io" in u:
        m = re.search(r"(?:boards(?:-api)?\.greenhouse\.io/(?:v1/boards/)?|job-boards(?:\.eu)?\.greenhouse\.io/)([a-z0-9_\-]+)", u)
        return "greenhouse", (m.group(1) if m else None)
    if "lever.co" in u:
        m = re.search(r"api\.lever\.co/v0/postings/([a-z0-9_\-]+)", u) or re.search(r"lever\.co/([a-z0-9_\-]+)", u)
        return "lever", (m.group(1) if m else None)
    if "ashbyhq.com" in u:
        m = re.search(r"ashbyhq\.com/(?:posting-api/job-board/)?([a-z0-9_\-\.]+)", u)
        board = m.group(1) if m and m.group(1) not in ("posting-api",) else None
        return "ashby", board
    if "smartrecruiters" in u:
        m = re.search(r"(?:jobs\.smartrecruiters\.com/|careers\.smartrecruiters\.com/|companies/)([a-z0-9_\-]+)", url, re.I)
        return "smartrecruiters", (m.group(1) if m else None)
    if "apply.workable.com" in u:
        m = re.search(r"apply\.workable\.com/(?:api/v\d/accounts/)?([a-z0-9_\-]+)", u)
        return "workable", (m.group(1) if m else None)
    m = _WD_URL.search(url)
    if m:
        return "workday", None
    blob = html or ""
    m = _WD_URL.search(blob)
    if m:
        # the marketing page links to its Workday tenant -> use the real board
        return "workday", workday_url(m.group(1), m.group(2), m.group(3))
    low = blob.lower()
    m = re.search(r"(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io/(?:embed/job_board\?for=)?([a-z0-9_\-]+)", low)
    if m and m.group(1) not in ("embed", "v1"):
        return "greenhouse", m.group(1)
    m = re.search(r"jobs\.lever\.co/([a-z0-9_\-]+)", low)
    if m:
        return "lever", m.group(1)
    m = re.search(r"jobs\.ashbyhq\.com/([a-z0-9_\-\.]+)", low)
    if m:
        return "ashby", m.group(1)
    m = re.search(r"jobs\.smartrecruiters\.com/([A-Za-z0-9_\-]+)", blob)
    if m:
        return "smartrecruiters", m.group(1)
    m = re.search(r"apply\.workable\.com/([a-z0-9_\-]+)", low)
    if m and m.group(1) not in ("api", "j"):
        return "workable", m.group(1)
    return "generic", None


def _curated(company: str) -> DiscoveryResult | None:
    key = company.strip().lower()
    if key in KNOWN_BOARDS:
        info = KNOWN_BOARDS[key]
        plat, board = info["platform"], info["board"]
        url = {
            "greenhouse": f"https://boards-api.greenhouse.io/v1/boards/{board}/jobs",
            "ashby": f"https://api.ashbyhq.com/posting-api/job-board/{board}",
            "smartrecruiters": f"https://api.smartrecruiters.com/v1/companies/{board}/postings",
            "lever": f"https://api.lever.co/v0/postings/{board}",
            "amazon": "https://www.amazon.jobs/en/search.json",
            "workable": f"https://apply.workable.com/{board}/",
            "jibe": f"https://{board}/careers-home/jobs",
            "oracle": f"https://{board.split('|')[0]}/hcmUI/CandidateExperience/en/sites/{board.split('|')[-1]}",
        }[plat]
        return DiscoveryResult(company, url, plat, board, source="curated")
    if key in KNOWN_WORKDAY:
        tenant, wd, site = KNOWN_WORKDAY[key]
        return DiscoveryResult(company, workday_url(tenant, wd, site), "workday", None, source="curated")
    if key in KNOWN_EIGHTFOLD:
        host, domain, api = KNOWN_EIGHTFOLD[key]
        return DiscoveryResult(company, f"https://{host}", "eightfold", f"{host}|{domain}|{api}",
                               source="curated")
    return None


def has_reliable_source(company: str, provided_url: str | None = None) -> bool:
    """True when the company has a verified board or the sheet links straight to an ATS."""
    if provided_url and any(m in provided_url.lower() for m in ATS_URL_MARKERS):
        return True
    return _curated(company) is not None


def discover_career_page(company: str, provided_url: str | None = None,
                         timeout: int = 20, user_agent: str = "job-discovery-agent/1.0") -> DiscoveryResult:
    """Pick the most reliable job source for a company.

    1. sheet URL that already points at an ATS API/board  -> use it
    2. verified curated board (Greenhouse/Lever/Ashby/SmartRecruiters/Workday/Eightfold/Amazon)
    3. sheet URL (marketing page) -> look inside its HTML for an embedded ATS board
    4. heuristic guesses
    """
    if provided_url and any(m in provided_url.lower() for m in ATS_URL_MARKERS):
        platform, board = detect_platform(provided_url)
        return DiscoveryResult(company, provided_url, platform, board, source="provided")
    cur = _curated(company)
    if cur is not None:
        return cur
    if provided_url:
        try:
            resp = requests.get(provided_url, headers={"User-Agent": user_agent}, timeout=timeout,
                                allow_redirects=True)
            if resp.status_code == 200:
                platform, board = detect_platform(resp.url, resp.text)
                if platform == "workday" and board:
                    return DiscoveryResult(company, board, "workday", None, source="discovered")
                if platform != "generic":
                    return DiscoveryResult(company, resp.url, platform, board, source="discovered")
        except requests.RequestException:
            pass
        return DiscoveryResult(company, provided_url, "generic", None, source="provided")
    headers = {"User-Agent": user_agent}
    guesses = [
        f"https://www.{_slug(company)}.com/careers",
        f"https://www.{_slug(company)}.com/careers/jobs",
        f"https://{_slug(company)}.com/careers",
        f"https://careers.{_slug(company)}.com",
    ]
    for guess in guesses:
        try:
            resp = requests.get(guess, headers=headers, timeout=timeout, allow_redirects=True)
            if resp.status_code == 200 and len(resp.text) > 2000:
                platform, board = detect_platform(resp.url, resp.text)
                return DiscoveryResult(company, resp.url, platform, board, source="discovered")
        except requests.RequestException:
            continue
    # Fallback: official homepage -> find careers anchor
    try:
        home = f"https://www.{_slug(company)}.com"
        resp = requests.get(home, headers=headers, timeout=timeout, allow_redirects=True)
        if resp.status_code == 200:
            m = re.search(r'href="([^"]*(?:career|jobs)[^"]*)"', resp.text, re.IGNORECASE)
            if m:
                url = urljoin(resp.url, m.group(1))
                platform, board = detect_platform(url, resp.text)
                return DiscoveryResult(company, url, platform, board, source="discovered")
    except requests.RequestException as e:
        return DiscoveryResult(company, None, "unknown", None, source="failed", error=str(e))
    return DiscoveryResult(company, None, "unknown", None, source="failed", error="no career page found")
