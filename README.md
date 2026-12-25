# CareerOS — a job finder you understand end to end

> **Who this is for:** you, a job seeker who wants to (1) actually find good roles and (2) learn the
> technologies behind a real data pipeline well enough to explain them in an interview.
>
> **How to read it:** Part A gets you running in ten minutes. Part B is the course — twelve short
> lessons, each answering *what* the code does, *why* it is built that way, and *how* it works
> underneath. Every lesson ends with "Try it" so you learn by poking the real system.

---

## Contents

**Part A — Use it**
1. [The problem this project solves](#1-the-problem-this-project-solves)
2. [The big picture in one diagram](#2-the-big-picture-in-one-diagram)
3. [Run it](#3-run-it)
4. [Your daily routine](#4-your-daily-routine)

**Part B — Learn it**
- [Lesson 1 — Where job data really comes from (ATS APIs)](#lesson-1--where-job-data-really-comes-from)
- [Lesson 2 — Discovery: picking the best source per company](#lesson-2--discovery-picking-the-best-source-per-company)
- [Lesson 3 — Storing jobs and noticing change (SQLite + a state machine)](#lesson-3--storing-jobs-and-noticing-change)
- [Lesson 4 — Location filtering (why China jobs used to leak in)](#lesson-4--location-filtering)
- [Lesson 5 — Role classification with rules](#lesson-5--role-classification-with-rules)
- [Lesson 6 — The fit score: ranking, not judging](#lesson-6--the-fit-score-ranking-not-judging)
- [Lesson 7 — Where AI fits (LLMs, embeddings, TF-IDF)](#lesson-7--where-ai-fits)
- [Lesson 8 — One brain, two languages (shared rules + contract tests)](#lesson-8--one-brain-two-languages)
- [Lesson 9 — The website: a MERN app](#lesson-9--the-website-a-mern-app)
- [Lesson 10 — The manual-check list (knowing your limits)](#lesson-10--the-manual-check-list)
- [Lesson 11 — Testing so you can change things without fear](#lesson-11--testing)
- [Lesson 12 — How this project was debugged (the most interview-worthy part)](#lesson-12--how-this-project-was-debugged)

**Part C — Reference**
- [Project map](#project-map) · [Configuration](#configuration-preferencesyaml) · [Command cheat sheet](#command-cheat-sheet) · [Troubleshooting](#troubleshooting) · [Talking about it in interviews](#talking-about-this-project-in-interviews) · [Exercises](#exercises-to-go-deeper) · [Honest limits](#honest-limits)

---

# Part A — Use it

## 1. The problem this project solves

Job hunting has two very different halves:

| Half | What it feels like | What this project does |
|---|---|---|
| **Finding** | Opening 200+ careers pages, most showing senior roles in other countries | Checks every company's job board for you, throws away what doesn't fit, ranks the rest |
| **Converting** | Remembering where you applied, who to follow up with, what each interview asked | A tracker, referral/outreach helpers, resume matcher, question bank |

The finding half is the hard engineering problem, and it's what most of this guide teaches. The
idea is simple: **a machine reads every job posting at every company you care about, every day,
and shows you only the ones you could realistically get** — entry-level, in a location you chose,
in a role family you want.

It never applies for you. It's a filter and a to-do list, not a bot.

## 2. The big picture in one diagram

```mermaid
flowchart LR
    XL["companies.xlsx<br/>(your company list,<br/>salary bands)"] --> PY
    PREFS["preferences.yaml<br/>(locations, roles,<br/>experience)"] --> PY
    RULES["geo.json, role_rules.json,<br/>eligibility_rules.json, skills.json<br/>(shared rules)"] --> PY
    RULES --> NODE

    subgraph PY["job-agent (Python) — the collector"]
      D[Discovery] --> S[Scrapers] --> DB[(SQLite<br/>jobs.db)]
      DB --> F[Location → Role → Fit score]
      F --> DB
    end

    DB -- "sync (only approved jobs)" --> NODE
    subgraph NODE["server (Node/Express) — the API"]
      SYNC[Data sync] --> M[(MongoDB)]
      POLL[Live pollers] --> M
    end
    M --> UI["client (React) — the website<br/>Jobs · Tracker · Companies · Manual check"]
    PY -- email --> YOU((You))
    UI --> YOU
```

Read it left to right:

1. **You** maintain two things: a spreadsheet of companies (`job-agent/data/companies.xlsx`) and
   your preferences (`job-agent/config/preferences.yaml`).
2. **The Python agent** visits each company's job board, saves every posting into a small database
   file (SQLite), and judges each new posting: right country? right kind of role? entry-level?
3. **The Node server** copies only the approved jobs into MongoDB and serves them to the website.
4. **The React website** is where you browse, track applications, and do manual checks.

Why two languages? Python is the best tool for data work (scraping, text processing, ML libraries);
JavaScript is the natural language of web apps. Rather than force one to do the other's job, the
project splits along that line — and Lesson 8 shows how the two halves are kept in agreement.

## 3. Run it

**One-time setup** (Windows PowerShell):

```powershell
# Python side
cd C:\Users\DANISH\Desktop\job_finder\job-agent
python -m pip install -r requirements.txt

# Web side
cd ..\server; npm install
cd ..\client; npm install; npm run build
```

You also need **MongoDB** running locally (`mongodb://127.0.0.1:27017`). The Python side needs no
database server — SQLite is just a file.

**Collect jobs** (takes 1–2 hours for all companies, because big boards are rate-limited on purpose):

```powershell
cd C:\Users\DANISH\Desktop\job_finder\job-agent; python -m src.main
```

**Open the website** (one process serves both the API and the built React app):

```powershell
cd C:\Users\DANISH\Desktop\job_finder; npm start
```

Then open <http://localhost:5000>.

> **Developing the UI?** Run `npm run server` and `npm run client` in two terminals and open
> <http://localhost:5173> instead — Vite reloads the page instantly when you edit a React file.

## 4. Your daily routine

1. **Run the collector** (or let Windows Task Scheduler do it at 09:00): `python -m src.main`.
   When it finishes it writes `job-agent/output/last_digest.html` and, if email is configured,
   mails you the new HIGH/MEDIUM matches.
2. **Website → Jobs**: sorted best match first. Click a job to open it on the company's site; press
   *Track* to add it to your pipeline.
3. **Website → Tracker**: move applications through Wishlist → Applied → OA → Interviewing → Offer.
4. **Website → Manual check**: the companies the agent can't read. Visit the ones marked due, set a
   status, write a note. They come back after 7 days.
5. **Changed your preferences?** Edit `preferences.yaml` (or the Profile page) and run
   `python -m src.main --rescore` — it re-judges every stored job in about a minute, no scraping.
6. **New resume?** Copy it over `job-agent/data/resume.pdf`, update `config/resume_profile.json`
   (projects, CGPA), run `--rescore`, then restart the website or run `npm run sync`. Skills you
   added or removed yourself on the Profile page stay as you left them.
7. **Company you have no chance at?** Add its name under `skip.companies` in `preferences.yaml`.
   Delete the line to bring it back.

---

# Part B — Learn it

## Lesson 1 — Where job data really comes from

### What

Almost no company builds its own job system. They rent one called an **ATS** (Applicant Tracking
System). The ATS hosts the careers page and — this is the key insight — exposes the job list as
**public JSON** so the careers page can display it. This project reads that JSON directly.

| ATS | Used by (examples from your list) | Public endpoint (simplified) |
|---|---|---|
| Greenhouse | Stripe, Databricks, Razorpay, Rubrik | `GET boards-api.greenhouse.io/v1/boards/{company}/jobs` |
| Lever | CRED, Meesho, Saviynt, Coupa | `GET api.lever.co/v0/postings/{company}` |
| Ashby | Snowflake, Atlan, Confluent | `GET api.ashbyhq.com/posting-api/job-board/{company}` |
| SmartRecruiters | Swiggy, ServiceNow, Renesas | `GET api.smartrecruiters.com/v1/companies/{company}/postings` |
| Workday | NVIDIA, Salesforce, Intel, Cisco, Visa | `POST {tenant}.wd5.myworkdayjobs.com/wday/cxs/{tenant}/{site}/jobs` |
| Eightfold | Microsoft, Netflix, Qualcomm, Lam Research | `GET {host}/api/pcsx/search?domain=…` |
| Jibe (iCIMS) | AMD, DocuSign, ZS Associates | `GET {host}/api/jobs?page=1&limit=100` |
| Oracle Cloud | Nokia, Texas Instruments, Chubb | `GET {host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions` |
| Workable | BharatX, Kaleyra | `POST apply.workable.com/api/v3/accounts/{company}/jobs` |
| Amazon (own) | Amazon | `GET amazon.jobs/en/search.json?normalized_country_code[]=IND` |

Each one lives in its own file under `job-agent/src/scrapers/` and turns that platform's format into
one common shape, the `Job` dataclass in `src/models/__init__.py` (title, location, url,
description, …). This is called **normalization**: ten input formats, one output format, so every
later step only has to understand one thing.

### Why not just download the careers web page?

Try it: open a modern careers page, right-click → *View page source*. You'll often see almost no
jobs in the HTML. The page ships an empty shell plus JavaScript, and the JavaScript fetches the jobs
*after* loading. A simple HTTP download (what Python's `requests` does) never runs that JavaScript,
so it sees nothing. The project still has a "generic" HTML scraper (`scrapers/generic.py`) as a last
resort, but it rarely finds real postings — which is exactly why roughly 150 companies used to
return zero jobs.

> **Concept: JSON API vs HTML scraping.** An API returns structured data meant for programs; HTML is
> meant for humans and changes whenever a designer redesigns the page. Prefer the API whenever one
> exists — it's faster, more complete, and far less fragile.

### How — three details that matter in real scrapers

**Pagination.** APIs return results in pages. Workday allows at most **20 per page**; the original
code asked for 100, Workday answered `HTTP 400 Bad Request`, and *every* Workday company silently
failed. The fix in `scrapers/workday.py` is one constant (`PAGE = 20`) — a reminder to read API
limits instead of guessing. A second trap hid behind it for longer: many Workday boards state the
`total` on page 1 only and answer `0` afterwards, so the scraper believed it was finished after two
pages. The clue was in the data: seven companies with *exactly* 40 jobs. Round numbers deserve
suspicion.

**Searching instead of downloading everything.** NVIDIA lists ~2,000 jobs. Rather than page through
all of them, the Workday scraper uses the board's own location filter to list the jobs in your
countries, plus a search for remote ones (boards without that filter get targeted searches such as
`intern` or `machine learning`). SmartRecruiters boards bigger than the cap are narrowed the same way.
Full descriptions are fetched only for jobs that pass the title and location filters and aren't
stored yet. When a board still exceeds `scraping.max_jobs_per_company`, `scrapers/router.py` puts
your locations first, so the cap drops jobs you couldn't take anyway.

**Politeness and rate limits.** Every scraper waits a little between requests
(`BaseScraper.polite_get` sleeps 0.4 s), and the Eightfold and Workable scrapers retry with growing
delays when they get `HTTP 429 Too Many Requests`. Hammering a server gets you blocked — and it's
rude.

### Try it

```powershell
cd C:\Users\DANISH\Desktop\job_finder\job-agent
python -c "import requests; d=requests.get('https://api.lever.co/v0/postings/cred?mode=json').json(); print(len(d), d[0]['text'], d[0]['categories'])"
```

You just did what the Lever scraper does. Now look at `src/scrapers/lever.py` and find where it
turns `categories.allLocations` and `country` into the `location` string.

---

## Lesson 2 — Discovery: picking the best source per company

### What

`src/agents/career_discovery.py` answers one question per company: *where should I read jobs from?*
It tries options in this order and stops at the first that works:

1. **The sheet already links to an ATS board** (e.g. `https://jobs.lever.co/cred`) → use it.
2. **A verified board is known** — the curated lists `KNOWN_BOARDS`, `KNOWN_WORKDAY`,
   `KNOWN_EIGHTFOLD` (each entry was confirmed live against the real API).
3. **The sheet links to a marketing page** → download it and look *inside* the HTML for an
   embedded board link (e.g. a `nvidia.wd5.myworkdayjobs.com/...` URL).
4. **Fall back** to the generic HTML scraper.

### Why this order

The original code put the sheet's URL first, always. But your sheet mostly had *marketing* careers
pages (`databricks.com/company/careers`). So Databricks — which has 880 jobs on a perfectly good
Greenhouse board that was already in the curated list — got scraped as HTML and returned junk.

The lesson is general: **when you have a trusted source and an untrusted one, decide by
reliability, not by which one the user typed.** The sheet still wins when it points at a real board,
because then it's the most specific information available.

### How new boards were found

Company names don't always match board names (Razorpay's Greenhouse board is
`razorpaysoftwareprivatelimited`, Hudson River Trading's is `wehrtyou`). To find them, a probe tries
likely names against every ATS API and keeps the ones that return real postings. That tool is
included:

```powershell
python scripts/find_job_boards.py "Some Company"
python scripts/find_job_boards.py --zero-jobs      # every company that returned nothing last run
```

Always sanity-check a hit's locations — "Navi" on Ashby turned out to be a San Francisco startup,
not Navi in Bengaluru.

### Try it

Open `career_discovery.py`, find `discover_career_page`, and trace what happens for
`("Databricks", "https://www.databricks.com/company/careers")`. Then run:

```powershell
python -c "import sys; sys.path.insert(0,'.'); from src.agents.career_discovery import discover_career_page as d; print(d('Databricks','https://www.databricks.com/company/careers'))"
```

---

## Lesson 3 — Storing jobs and noticing change

### What

Every scraped posting goes into **SQLite** — a full SQL database stored in a single file,
`job-agent/data/jobs.db`. The schema is in `src/database/schema.py`; the important tables:

| Table | One row per… | Why it exists |
|---|---|---|
| `companies` | company | where we scrape it from, when we last checked |
| `jobs` | posting | title, location, description, **status**, first/last seen |
| `job_matches` | approved posting | the verdict: fit score, level, role tier, location reason |
| `scrape_runs` | company per run | how many found / new / expired, and any error |
| `llm_cache` | AI decision | so the same question is never paid for twice (Lesson 7) |

### Why SQLite

No server to install, nothing to configure, and it's fast enough for millions of rows. For a
personal tool written mostly by one process, it's the right default. (The website uses MongoDB for
its own reasons — Lesson 9.)

### How change detection works — a small state machine

Each run sees a snapshot of a company's board. To tell you what's *new* and what *disappeared*, every
job carries a `status`, updated in `Repository.sync_jobs`:

```mermaid
stateDiagram-v2
    [*] --> NEW: first time seen
    NEW --> ACTIVE: judged once by the filters
    ACTIVE --> UPDATED: title / location / description changed
    UPDATED --> ACTIVE: judged again
    ACTIVE --> SUSPECTED_CLOSED: missing from 1 run
    SUSPECTED_CLOSED --> UPDATED: seen again (judged again)
    SUSPECTED_CLOSED --> EXPIRED: missing from 2 runs in a row
    EXPIRED --> UPDATED: re-posted
```

Two ideas worth learning here:

- **Stable IDs.** How do you know today's "Software Engineer Intern" is the *same* posting as
  yesterday's? Use the platform's own job ID when there is one (`external_job_id`), otherwise a hash
  of company + title + location + URL (`Job.stable_id()`). Without a stable ID every run would look
  like hundreds of "new" jobs.
- **Don't trust one missing observation.** A board can time out or hiccup. That's why a job is only
  *suspected* closed after one miss and *expired* after two. A scrape that failed outright counts as
  no observation at all: `sync_jobs(..., complete=False)` leaves every stored job as it was. The same
  goes for a scrape that stopped early, which is why scrapers report `truncated`.

Only `NEW`/`UPDATED` jobs get judged on each run, so a daily run spends its time on what changed.

### Try it

```powershell
python -c "import sqlite3; c=sqlite3.connect('data/jobs.db'); print(c.execute('select status, count(*) from jobs group by status').fetchall())"
```

---

## Lesson 4 — Location filtering

### What

`src/matching/geo.py` decides whether a job's location fits your preferences. It returns one of three
answers — **match**, **ambiguous**, or **reject** — plus a human-readable reason.

### Why it needed rebuilding (the China story)

The old filter had a hard-coded list of "foreign" words (`usa`, `london`, `berlin`, …) and rejected a
job only if one appeared. China wasn't on the list, so "Shenzhen, cn" sailed through. Worse, the
website imported unfiltered jobs and its live pollers had no location check at all. A list of
"things to reject" can never be complete — the world has too many cities.

The fix flips the logic: **understand where the job is, then compare with where you want to be.**

### How

**1. A gazetteer.** `job-agent/config/geo.json` maps 118 countries to their names, aliases, ISO
codes (`IN`, `IND`), regions/states, and major cities, plus macro-regions like *APAC* or *EMEA*.

**2. Longest match first.** Phrases are matched from longest to shortest, and matched characters are
"consumed". So in "New Delhi" the phrase `new delhi` matches before `delhi` can, and in "Latin
America" the word `america` doesn't wrongly add the USA. Matching uses word boundaries
(`(?<![a-z0-9])phrase(?![a-z0-9])`) so `us` inside `campus` never counts.

**3. Codes are the tricky part.** `CA` is California *and* Canada; `IN` is Indiana *and* India. The
rule in `_codes()`: a code only counts if nothing more specific (a city or country name) was found
in that part of the string; uppercase two-letter codes prefer US states ("Austin, TX"), lowercase
prefer countries ("Shanghai, cn", the SmartRecruiters style); and `IN` always means India.

**4. Compare with preferences.** Your list is parsed the same way. Country-level preferences
(India, USA) accept any city in that country; city-level ones (London, Dubai) accept only that
city. Remote jobs are accepted only if unrestricted or restricted to somewhere you can work —
"Remote – Ireland" is rejected, "Remote – India" and "Remote – APAC" pass.

**5. Admit uncertainty.** "2 Locations", "Hybrid", or an empty field can't be resolved. Those become
**ambiguous**: kept, but ranked lower (Lesson 6). And when the location field is empty, the title is
checked ("Software Engineering Intern (Warsaw, Summer 2027)" → Poland → reject).

> **Concept: three-valued logic.** Forcing every decision into yes/no hides uncertainty. A third
> answer — *I don't know* — lets the rest of the system treat unclear cases differently instead of
> guessing.

### Try it

```powershell
python -c "import sys; sys.path.insert(0,'.'); from src.matching.geo import evaluate; print(evaluate('Beijing OR Shanghai', ['India','USA','Remote'])); print(evaluate('Remote - APAC', ['India','Remote']))"
```

Then open `tests/fixtures/location_cases.json` — 57 real location strings with the expected answer.
Add one of your own and run `python -m pytest tests/test_geo.py`.

---

## Lesson 5 — Role classification with rules

### What

`src/matching/roles.py` sorts every job title into one of four tiers using regular expressions stored
in `job-agent/config/role_rules.json`:

| Tier | Meaning | Examples |
|---|---|---|
| **core** | exactly what you want | Software Engineer Intern, ML Engineer, Data Scientist, SDE 1, Product Manager |
| **adjacent** | related, worth a look | Data Engineer, DevOps/SRE, Security Engineer, Firmware, QA Automation |
| **unknown** | no rule fired | "AI Resident, Cohort 2026" → decided by similarity / LLM (Lesson 7) |
| **reject** | not for you | Senior/Staff/Lead, PhD- or MBA-only, Sales, Support, Solutions Engineer, hardware, HR, finance, recruiting |

### Why rules (and not just AI)?

Rules are **fast, free, explainable, and testable**. When a job is rejected you can see exactly
which rule fired ("non-target function (Sales)"). An LLM is used only for the leftover *unknown*
cases. A good habit for any ML-flavoured project: **solve the easy 90% deterministically and spend
expensive intelligence on the hard 10%.**

### How — the order of checks is the real design

```
hard_deny → senior (unless strong entry marker) → degree-only → core → deny → adjacent → unknown
```

Each step exists because of a real mistake:

- **`core` before `deny`** — "Software Engineer, *Sales* Platform" is a software job. If the `deny`
  rule for "sales" ran first, you'd lose it.
- **`hard_deny` before everything** — "Campus *Recruiter*, Machine Learning" contains "machine
  learning" (core!) but is a recruiting job. Some words are decisive no matter what else appears.
- **Strong entry markers beat seniority words** — "Lead Generation *Intern*" is still an internship.
  But weak markers don't: "*Staff* Engineer I" stays senior even though "Engineer I" looks junior.
- **Degree-only** — "Research Intern – MS/PhD" is rejected, but "SWE Intern (BS/MS/PhD)" passes,
  because a bachelor's marker is present.

> **Concept: precision vs. recall.** *Precision* = of the jobs shown, how many are good. *Recall* = of
> the good jobs out there, how many are shown. Every rule trades one for the other. This project
> leans toward precision for rejects (a wrongly shown sales job wastes a minute) but keeps an
> *adjacent* tier so recall doesn't collapse.

### Try it

```powershell
python -c "import sys; sys.path.insert(0,'.'); from src.matching.roles import classify_title as c; [print(t, '->', c(t)) for t in ['Software Engineer, Sales Platform','Campus Recruiter, Machine Learning','Staff Engineer I','Lead Generation Intern']]"
```

Practise regex at <https://regex101.com> (pick the Python flavour) using patterns copied from
`role_rules.json`.

---

## Lesson 6 — The fit score: ranking, not judging

### What

Every job that survives location and role filtering gets a **fit score from 0 to 100**
(`src/matching/scoring.py`) and a level: **HIGH ≥ 72**, **MEDIUM ≥ 50**, otherwise **LOW**.

| Part | Points | How it's decided |
|---|---|---|
| Role | core 40 · adjacent 22 · unknown 15 | the tier from Lesson 5 |
| Level | 30 · 22 · 15 | 30 if the title is entry-level, the JD says 0–1 years / new grad, or it names your batch; 22 if the stated requirement is within your limit; 15 if the JD says nothing |
| Skills | up to 20 | resume skills found in the JD (whole words only — "Go" doesn't match "good"), plus a text-similarity bonus |
| Location | home 10 · other preferred 6 · ambiguous 3 | your `home_country` ranks first |
| Your batch | +8 | the posting names your `graduation_year` ("2027 batch", "graduating by June 2027") |
| Old posting | −4 · −8 | posted more than 45 / 90 days ago (entry-level titles: only after 150 days) |
| Work authorization | −18 | foreign job that says "no visa sponsorship", "must be authorized to work in the US", "US citizen" … |

**Hard exclusions** cap the score at 30 and force LOW: more experience required than
`experience.max_years`, open only to other graduating batches, a Master's / PhD / MBA required, or an
employment type you didn't ask for. Companies and title words under `skip` in `preferences.yaml`
(quant firms, for now) are never scraped or shown.

**No description, no HIGH.** Without a real description (200+ characters) the experience requirement
can't be checked, so the job stops at MEDIUM unless its title is clearly entry-level. The same cap applies when the JD
gives no number but asks for someone experienced ("extensive years of…", "proven track record"), and
to scientist / researcher roles that never mention a bachelor's degree.

### Why a score instead of yes/no

Before, every eligible job was MEDIUM — which tells you nothing about what to open first. A score
orders the list so your best ten minutes go to your best ten jobs. It is deliberately called a
*triage signal*: it ranks, it doesn't decide for you.

### How experience is read

`extract_min_experience` finds phrases like "3+ years of experience", "2–4 yrs", "minimum 5 years",
and takes the **smallest** number (a JD that says "3+ years required, 5+ preferred" needs 3). When years
differ by degree ("Master's: 0 years; Bachelor's: 5 years"), the bachelor's figure counts. Phrases
such as "freshers", "2027 graduates", "0–1 years" count as 0. A loose number near "experience" is
ignored unless it's in an experience phrase — "a company with 20 offices" is not a requirement.
If nothing matches, a looser pattern catches "3+ years of building ML models" while skipping company
history ("for over 25 years"). Years in the title ("5 to 8 years") win over the description.

### Try it

Open `job-agent/output/last_digest.html` after a run, or in the website click a job and read its
explanation — it shows the exact breakdown, e.g.
`fit 85/100: role core 40, level 30, skills 5, location home 10`.

---

## Lesson 7 — Where AI fits

### What

Three techniques, from cheapest to most expensive:

1. **TF-IDF similarity** (scikit-learn). Turns text into a vector where rare, specific words weigh
   more than common ones, then compares vectors with *cosine similarity* (the angle between them).
   Used to decide *unknown* titles against your role list, and for the skills bonus.
2. **Embeddings** (`src/matching/embeddings.py`). If `sentence-transformers` is installed, texts are
   turned into dense vectors that capture meaning ("ML engineer" ≈ "machine learning developer").
   If not, a hashing fallback keeps everything working offline.
3. **An LLM** (`src/matching/llm.py`). Asked only for *unknown* titles whose similarity score sits in
   an uncertain band. It works through OpenRouter
   when `OPENROUTER_API_KEY` is set in `job-agent/.env` (model: `llm.model` in `preferences.yaml`).

### Why so cautious with the LLM

- **The pipeline never depends on it.** No key, no network, garbage answer → it falls back to the
  rules. `chat()` never raises an exception.
- **Every verdict is cached forever** in `llm_cache`. The same title is never asked twice, and a
  *similar* posting (embedding cosine ≥ 0.93) reuses the earlier verdict — a small form of **RAG**
  (retrieval-augmented generation: look up what you already know before generating).
- **Clear cases skip it.** Most titles are decided by rules for free in microseconds.

> **Interview angle:** "I used an LLM only where deterministic logic was uncertain, cached every
> answer, and made the system degrade gracefully without it" is a far stronger story than "I sent
> everything to GPT".

---

## Lesson 8 — One brain, two languages

### The problem

The Python agent and the Node server both need to decide "is this location OK?" and "is this role
relevant?". Two separate implementations **will** drift apart — that's exactly how China jobs
reached the website while the Python side was rejecting them.

### The solution: data, not code, as the source of truth

| Shared file | Read by Python | Read by Node |
|---|---|---|
| `job-agent/config/geo.json` | `src/matching/geo.py` | `server/services/jobFilter.js` |
| `job-agent/config/role_rules.json` | `src/matching/roles.py` | `server/services/jobFilter.js` |
| `job-agent/config/eligibility_rules.json` | `src/matching/eligibility.py` | `server/services/jobFilter.js` |
| `job-agent/config/skills.json` | `src/matching/resume_parser.py` | `server/services/jobFilter.js` |
| `job-agent/config/preferences.yaml` | `src/pipeline/workflow.py` | `jobFilter.getPreferences()` |

The rules live in JSON, so both languages load the *same* regexes and city lists. Only the small
algorithm around them is written twice.

### Contract tests keep the two honest

`location_cases.json` (57 cases), `role_cases.json` (98) and `eligibility_cases.json` (27) in
`job-agent/tests/fixtures/` hold inputs with expected answers. **Both** test suites read them:

- Python: `tests/test_geo.py`, `tests/test_roles_fixture.py`, `tests/test_eligibility.py`
- Node: `server/tests/jobFilter.test.js`

If someone changes the Python algorithm and forgets the Node one, a Node test fails. This pattern —
one fixture, several implementations — is called a **contract test**.

### One more detail: preferences have one home

`preferences.yaml` is the single source of truth. The website's Profile page *displays* it and
*writes back* to it (`writePreferenceList` replaces just the `locations:` or `roles:` block so your
comments survive). Node reads YAML by asking Python to convert it to JSON — slightly unusual, but it
avoids adding a YAML library and guarantees both sides parse it identically.

---

## Lesson 9 — The website: a MERN app

**MERN** = **M**ongoDB (database) + **E**xpress (web server) + **R**eact (user interface) +
**N**ode.js (runs JavaScript on the server).

### The request journey

Clicking *Jobs* in the browser:

1. **React** (`client/src/views/JobsView.jsx`) calls `api.getJobs()` in `client/src/api.js`.
2. That's an HTTP request to `GET /api/jobs?matchLevel=HIGH&page=1`, sent with **axios**.
3. **Express** routes it (`server/index.js` → `server/routes/jobs.js`).
4. The route builds a query and asks **Mongoose** (the MongoDB library) for matching documents
   (`server/models/Job.js` defines their shape).
5. JSON comes back; React re-renders the list.

In development, Vite runs the UI on port 5173 and *proxies* `/api` to port 5000 (see
`client/vite.config.js`), so the browser thinks it's one site. In production (`npm start`), Express
serves the built React files from `client/dist` itself.

### Why MongoDB here when Python uses SQLite?

The website's data is document-shaped and changes often: an application has nested interview
rounds, contacts, notes. MongoDB stores such nested objects naturally without schema migrations. The
Python side's data is tabular and append-heavy — a good fit for SQL. Use the tool that fits the data.

### How data gets from SQLite to MongoDB

`server/services/dataSyncService.js` (`runFullSync`):

1. Reads companies from `companies.xlsx` (band sheets, master sheet, and the *Not Auto-Tracked*
   sheet).
2. Reads **only approved jobs** from SQLite (`job_matches` joined with `jobs` still listed).
3. Keeps Python's verdict (fit score, level, reason) — one brain, one score — and re-checks location
   and role with `jobFilter.js` as a safety net.
4. Upserts into MongoDB (insert if new, update if existing, keyed by `stableId`).
5. Runs `cleanupJobs()`, which deletes untracked jobs that fail the rules or were dropped by Python.
   **Jobs you've tracked are never deleted.**

The sync runs automatically after the website launches a Python run (Companies page → *Run
Python*), on server start if the agent has run since the last sync, or on demand (`npm run sync` with the server running).

### The other pages, briefly

| Page | What it teaches you |
|---|---|
| **Tracker** | a Kanban board; follow-up dates computed from stage (service-level reminders) |
| **Live sources** | calls ATS APIs directly from Node (`atsPollerService.js`) and public feeds like SimplifyJobs and Remotive (`externalPollerService.js`) — same filters applied |
| **Outreach** | builds Google "X-ray" searches (`site:linkedin.com/in "Company" "Recruiter"`) and message templates |
| **Resume studio** | splits a JD into must-have vs bonus keywords and compares them with each resume variant |
| **Digest & eval** | precision / recall / F1 of the matcher against a labelled CSV (`data/evaluation_dataset.csv`) |
| **Smart import / bookmarklet** | paste a job URL or text, or click a bookmark on any job page, and it's parsed into your tracker |

### Try it

With the server running, open <http://localhost:5000/api/jobs?matchLevel=HIGH&limit=3> in your
browser. That raw JSON is exactly what the React page receives.

---

## Lesson 10 — The manual-check list

### What

94 companies (Google-style custom sites: Uber, Goldman Sachs, Flipkart, PhonePe, D.E. Shaw, Two
Sigma …) have no job board this project can read. Instead of pretending, the project:

1. **Lists them** in a separate sheet, `Not Auto-Tracked`, in `companies.xlsx` — every original
   column plus *Moved From Band*, *Why Not Auto-Tracked*, *What To Do*, *Last Checked*. They were
   removed from the salary-band sheets but stay in *Companies to Apply*.
2. **Blocks them** from scraping (the pipeline skips anything in that sheet), saving ~30 minutes per
   run.
3. **Gives you a checklist** on the website (*Manual check*): careers and LinkedIn links, a status
   (Not checked / No relevant roles / Found roles / Applied / Skip), notes, and a *Checked today*
   button. Anything not checked for 7 days is **due** again; the sidebar badge shows how many.

### Why

Good systems know their limits and hand the rest to a human in an organised way. A silent "0 jobs
found" is worse than an honest "check this yourself".

### How a company comes back

Find its board (Lesson 2's `find_job_boards.py`, or click any job on its site and look for
greenhouse/lever/ashby/smartrecruiters/myworkdayjobs/workable in the URL), paste that link into its
**Careers Page** cell, and it's scraped on the next run. Then run
`python scripts/move_unreadable.py` to move it back into its salary band.

Your manual-check progress lives in MongoDB and survives every re-sync from the workbook.

---

## Lesson 11 — Testing

### What exists

- **Python:** `cd job-agent; python -m pytest` — 299 tests.
- **Node:** `cd server; npm test` — runs the shared fixtures through `jobFilter.js`.

### Ideas worth stealing

- **Fixtures as data.** Tests read JSON files of cases instead of hard-coding them — adding a case
  is one line, and two languages can share them (Lesson 8).
- **Hermetic tests.** `tests/test_automation.py` uses pytest's `monkeypatch` to replace
  `requests.get` and the scraper with fakes, so tests never touch the internet and never flake.
- **Regression tests for real bugs.** When the Workday or China bug was fixed, a test case was added
  so it can never silently come back. Every bug should leave a test behind.
- **Test behaviour, not implementation.** Tests ask "is 'Beijing OR Shanghai' rejected?", not "does
  function X call function Y?" — so internals can be rewritten freely.

### Try it

Break something on purpose: in `config/role_rules.json`, delete `"sales|"` from the first `deny`
pattern, run both test suites, watch them fail, then undo it.

---

## Lesson 12 — How this project was debugged

This is the part to tell in interviews, because it shows *method*, not just code.

**Symptom:** "I can't find good jobs, and I see jobs in China."

**Step 1 — Measure before guessing.** Counting by status in both databases showed: the website held
90 China jobs, the Python side had matched zero. So the leak was in the website path — the sync
imported 1,500 *unfiltered* rows and the pollers had no location filter.

**Step 2 — Follow the data, not the code.** Of ~340 companies, ~150 returned zero real jobs. Grouping
the errors revealed four separate bugs:

| Bug | Effect | Fix |
|---|---|---|
| Sheet URL beat the verified board | Databricks, Stripe, Datadog… scraped as useless HTML | Verified boards first (Lesson 2) |
| Lever: joined a list of dicts as strings | every Lever company crashed | read `text`/`content` properly |
| Ashby: read `locationName` (doesn't exist) | all Ashby jobs had empty locations, shown as "India" | read `location`, `secondaryLocations`, `address` |
| Workday: `limit=100` (max 20) | every Workday company failed with HTTP 400 | `PAGE = 20` |

**Step 3 — Verify against reality.** Each fix was checked against the live API, not just unit tests.
That's how the Ashby field name was discovered: by printing the actual JSON keys.

**Step 4 — Make it impossible to regress.** Shared rule files and contract tests (Lesson 8) so the
two halves can't disagree again.

**Result:** NVIDIA, Microsoft, Amazon and others went from 0–2 junk results to hundreds of real
postings; the website went from inflated, unfiltered results to ~2,000 jobs that all match your
location and role preferences, ranked by a meaningful score.

**A later example: jobs asking for 15 years marked HIGH.** Reading every HIGH job that stated no
experience showed stored text like `<strong>15</strong>+ Years`. Greenhouse sends its HTML *escaped*,
so stripping tags once left them in, and the pattern "15+ years" never matched. The fix
(`src/matching/text.py`) unescapes first, and `--rescore` cleans the descriptions already stored.

The general recipe: **symptom → measure → group the failures → find root causes → fix → verify on real
data → add a guard.**

---

# Part C — Reference

## Project map

```
job_finder/
├── README.md                    ← this guide
├── package.json                 ← root shortcuts: npm start / server / client / build / sync
├── .claude/launch.json          ← lets the Claude desktop app start the site for previews
│
├── job-agent/                   ← PYTHON: collects and judges jobs
│   ├── config/
│   │   ├── preferences.yaml     ← YOUR settings (locations, roles, experience, email, LLM)
│   │   ├── geo.json             ← shared gazetteer (countries, cities, codes, regions)
│   │   ├── role_rules.json      ← shared title rules (core / adjacent / deny / senior …)
│   │   ├── eligibility_rules.json ← shared batch, degree and experience wording rules
│   │   ├── skills.json          ← shared skill names and their other spellings
│   │   └── resume_profile.json  ← YOUR projects, CGPA, resume versions (from the resume)
│   ├── data/
│   │   ├── companies.xlsx       ← YOUR company list: master, 3 salary bands, Not Auto-Tracked
│   │   ├── resume.pdf           ← YOUR resume (skills are read from it)
│   │   ├── jobs.db              ← SQLite database (created automatically)
│   │   ├── evaluation_dataset.csv  ← labelled examples for precision/recall
│   │   └── backups/             ← workbook snapshots taken before big changes
│   ├── output/last_digest.*     ← the latest digest (HTML + text)
│   ├── scripts/
│   │   ├── find_job_boards.py   ← find a company's ATS board
│   │   └── move_unreadable.py   ← move unreadable companies to/from Not Auto-Tracked
│   ├── src/
│   │   ├── main.py              ← command-line entry point
│   │   ├── pipeline/workflow.py ← the daily run, --rescore, per-job evaluation
│   │   ├── agents/              ← discovery, Excel reading, email, evaluation judge
│   │   ├── scrapers/            ← one file per ATS + router.py that picks the right one
│   │   ├── matching/            ← geo, location, roles, eligibility, scoring, llm, embeddings, resume parser
│   │   ├── database/            ← SQLite schema, migrations, repository
│   │   ├── models/__init__.py   ← the common Job / Company shapes
│   │   └── notifications/       ← email digest
│   └── tests/                   ← pytest suite + shared fixtures/
│
├── server/                      ← NODE: API + data sync
│   ├── index.js                 ← Express app, routes, startup cleanup, serves client/dist
│   ├── models/                  ← Mongoose schemas: Job, Company, Application, Profile
│   ├── routes/                  ← /api/jobs, /api/companies (incl. manual-check), /api/profile …
│   ├── services/
│   │   ├── jobFilter.js         ← shared rules + fit score (Node twin of the Python matcher)
│   │   ├── dataSyncService.js   ← SQLite + Excel → MongoDB, cleanup
│   │   ├── resumeProfile.js     ← resume → Profile page, keeping your own edits
│   │   ├── atsPollerService.js / externalPollerService.js  ← live feeds
│   │   └── pythonBridgeService.js  ← starts the Python agent from the website
│   └── tests/jobFilter.test.js  ← runs the shared fixtures
│
├── client/                      ← REACT: the website (Vite + Tailwind)
│   └── src/  App.jsx · api.js · views/ (Jobs, Tracker, Companies, ManualCheck, …) · components/
│
├── autonomous_job_discovery_agent.md  ← the original specification the agent was built from
└── data.csv                     ← college placement data (your reference; not used by the code)
```

## Configuration (`preferences.yaml`)

| Key | What it does | Your value |
|---|---|---|
| `home_country` | jobs here rank first; foreign jobs needing local work rights are pushed down | India |
| `locations` | countries (any city) or cities (that city only); `Remote` allows unrestricted remote | India + Indian cities, Remote |
| `roles` | used for unclear titles (similarity / LLM) | ML/AI/SWE/Data Science/PM |
| `employment_types` | Internship / Full Time | both |
| `experience.max_years` + `strict` | jobs asking for more are forced to LOW | 0, strict |
| `graduation_year` | jobs for your batch rank higher; jobs only for other batches are excluded | 2027 |
| `skip.companies` / `skip.title_words` | never scraped or shown | 19 quant firms; quant, trader, trading … |
| `filtering.max_unseen_days` | a job no run has seen for this long counts as closed | 14 |
| `filtering.keep_ambiguous_locations` | keep "2 Locations"/empty locations (ranked lower) | true |
| `notification.min_match_level` | lowest level included in the email | MEDIUM |
| `scraping.skip_visibility` | sheet labels to skip (empty = check everyone) | empty |
| `llm.*` | how unclear titles are adjudicated (OpenRouter), call budget | `openrouter/free`, 25 calls per run |

Secrets (SMTP password, API keys) live in `job-agent/.env`, never in the YAML.

## Command cheat sheet

| Goal | Command (run in `job-agent/` unless noted) |
|---|---|
| Full collection run | `python -m src.main` |
| A few companies | `python -m src.main --companies "CRED" "Razorpay"` |
| One salary band | `python -m src.main --sheet "60+ LPA"` |
| Re-judge stored jobs (no scraping) | `python -m src.main --rescore` |
| Precision / recall check | `python -m src.main --eval` |
| Find a company's job board | `python scripts/find_job_boards.py "Company"` |
| Refresh Not Auto-Tracked sheet | `python scripts/move_unreadable.py` (`--dry-run` to preview) |
| Python tests | `python -m pytest` |
| Website (production) | `npm start` *(in project root)* → <http://localhost:5000> |
| Website (development) | `npm run server` and `npm run client` *(root)* → <http://localhost:5173> |
| Rebuild UI after edits | `npm run build` *(root)* |
| Re-sync SQLite → MongoDB | `npm run sync` *(root, server running)* |
| Node tests | `npm test` *(in `server/`)* |

## Troubleshooting

| Symptom | Likely cause → fix |
|---|---|
| Website shows nothing / "server unreachable" | MongoDB isn't running, or the server isn't started (`npm start`). |
| New jobs collected but not on the website | Restart the website, or run `npm run sync` with it running. |
| A company always returns 0 jobs | It's probably on the manual-check list; or its board needs finding (`find_job_boards.py`). |
| Changed preferences, nothing changed | Run `python -m src.main --rescore`, then `npm run sync`. |
| `PermissionError` saving `companies.xlsx` | The workbook is open in Excel — close it and re-run. |
| UI edits don't show at :5000 | Run `npm run build`; port 5000 serves the built copy. |
| "A scrape is already running" | A run is active (lock file `data/.agent.lock`); wait, or delete the lock if the process died. |

## Talking about this project in interviews

A crisp 60-second version:

> "I built a personal job-discovery pipeline. A Python agent pulls postings from ten ATS platforms
> through their public JSON APIs — Greenhouse, Lever, Workday, Eightfold and others — stores them in
> SQLite with a state machine that tracks new and expired postings, and filters them with a
> country-aware location resolver and a tiered rule-based role classifier. Jobs get a 0–100 fit
> score from role fit, seniority, skills overlap and visa constraints. An LLM only handles ambiguous
> titles, with every answer cached. A MERN web app serves the results; both halves share their rules
> as JSON and are kept in sync by contract tests. When I found it was missing half the companies, I
> measured where results were lost and traced it to four scraper bugs. After fixing them and adding
> new platforms, 174 of my 268 target companies are tracked automatically, and the rest go to a
> manual checklist."

Questions you should be ready for — and where the answer is in this guide:

- *Why not scrape HTML?* → Lesson 1 · *How do you detect a closed posting?* → Lesson 3
- *How do you handle "CA" meaning California or Canada?* → Lesson 4
- *Why rules before ML? How do you measure quality?* → Lessons 5, 7, and precision/recall in 9
- *How do you keep Python and JavaScript consistent?* → Lesson 8
- *Tell me about a bug you found.* → Lesson 12

## Exercises to go deeper

1. **Add a city.** Pick a city your fixtures don't cover, add it to `geo.json`, add a case to
   `location_cases.json`, and make both test suites pass.
2. **Add a role rule.** Make "Developer Advocate" an *adjacent* role instead of a reject. Which test
   breaks, and why?
3. **Write a scraper.** Pick a company from the manual-check list whose site uses a platform not
   covered (Phenom and SuccessFactors are common). Copy `scrapers/jibe.py`, adapt it, register it in
   `scrapers/router.py`.
4. **Add an index.** Use `EXPLAIN QUERY PLAN` in SQLite on the query in `get_new_jobs`, add an index
   in `database/db.py`, and compare.
5. **Measure your matcher.** Label 30 real jobs as relevant/not in `evaluation_dataset.csv`, run
   `python -m src.main --eval`, and tune one rule to improve F1 without hurting precision.

## Honest limits

- **Custom careers sites** (Google, Meta, Apple, Uber, Goldman Sachs …) can't be read; they're on the
  manual-check list.
- **The fit score is a heuristic.** It ranks; it can be wrong. Always read the posting.
- **Locations need the gazetteer.** A small town not in `geo.json` becomes *ambiguous* (kept, ranked
  lower) — add it if it matters to you.
- **Board names change.** If a company moves to a new ATS, its curated entry breaks; the run log and
  the manual-check list will show it.
- **"No experience stated" is not "none needed".** Such jobs can still reach HIGH; open the posting.
- **Visa detection reads text only.** A JD that's silent about sponsorship isn't penalised.
