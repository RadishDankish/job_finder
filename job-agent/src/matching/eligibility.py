"""Can this person apply at all? Skip list, graduating batch and degree requirements.

The regexes live in config/eligibility_rules.json so the Node server
(server/services/jobFilter.js) makes the same decisions; both are checked against
tests/fixtures/eligibility_cases.json.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

_R = json.loads((Path(__file__).resolve().parents[2] / "config" / "eligibility_rules.json")
                .read_text(encoding="utf-8"))
_BATCH = [re.compile(p.replace("{Y}", _R["years"]), re.I) for p in _R["batch"]]
_LATER = re.compile(_R["batch_or_later"], re.I)
_EARLIER = re.compile(_R["batch_or_earlier"], re.I)
_OPTIONAL_SECTION = re.compile(_R["optional_section"], re.I)
_OPTIONAL_LINE = re.compile(_R["optional_line"], re.I)
_ADVANCED = re.compile(_R["advanced_degree"], re.I)
_ADVANCED_MUST = re.compile(_R["advanced_must"], re.I)
_MBA_ONLY = re.compile(_R["mba_students_only"], re.I)
_UNDERGRAD_OK = re.compile(_R["undergrad_ok"], re.I)
_EXPERIENCED = re.compile(_R["experienced_wording"], re.I)
_STATED_MINIMUM = re.compile(_R["stated_minimum"], re.I)
_BACHELOR_YEARS = re.compile(_R["bachelor_years"], re.I)
_HIGHER_YEARS = re.compile(_R["higher_degree_years"], re.I)
_RESEARCH = re.compile(_R["research_track"], re.I)
FIRST_YEAR, LAST_YEAR = 2024, 2030


def _key(s: str | None) -> str:
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


def is_skipped_company(company: str | None, prefs: dict) -> bool:
    """On preferences.skip.companies? "Jump Trading" also covers "Jump Trading Group"."""
    k = _key(company)
    for name in (prefs.get("skip") or {}).get("companies") or []:
        s = _key(str(name))
        if s and k and (k == s or (len(s) >= 6 and k.startswith(s))):
            return True
    return False


def skip_reason(company: str | None, title: str | None, prefs: dict) -> str | None:
    """Why preferences.skip rules this job out, or None."""
    if is_skipped_company(company, prefs):
        return f"company on your skip list ({company})"
    for w in (prefs.get("skip") or {}).get("title_words") or []:
        w = str(w).strip()
        if w and re.search(r"(?<![a-z0-9])" + re.escape(w.lower()) + r"(?![a-z0-9])", (title or "").lower()):
            return f"role on your skip list ({w})"
    return None


def batch_years(text: str | None) -> set[int]:
    """Graduation years a posting says it accepts ("2026/2027 batch", "graduating by June 2027")."""
    out: set[int] = set()
    text = text or ""
    for rx in _BATCH:
        for m in rx.finditer(text):
            ys = [int(y) if len(y) == 4 else 2000 + int(y)
                  for y in re.findall(r"20\d\d|(?<!\d)2\d(?!\d)", m.group(1))]
            lo, hi = min(ys), max(ys)
            tail = text[m.end(1):m.end(1) + 25]
            if _LATER.search(tail):
                hi = LAST_YEAR
            elif _EARLIER.search(tail):
                lo = FIRST_YEAR
            out.update(range(lo, hi + 1))
    return out


def batch_verdict(title: str | None, description: str | None, graduation_year) -> str | None:
    """'match' | 'miss' | None (posting names no batch). A batch in the title wins."""
    if not graduation_year:
        return None
    title = (title or "").replace("_", " ")
    years = batch_years(title) or batch_years(description)
    if not years:
        return None
    return "match" if int(graduation_year) in years else "miss"


def accepts_undergrad(text: str | None) -> bool:
    return bool(_UNDERGRAD_OK.search(text or ""))


def needs_advanced_degree(description: str | None) -> bool:
    """True when a Master's / PhD / MBA is a stated requirement and no bachelor's route exists."""
    text = description or ""
    # "Must have ... a Master's degree" counts wherever it stands, even under "Preferred"
    if any(_ADVANCED_MUST.search(x) and not _UNDERGRAD_OK.search(x) for x in re.split(r"[\n;•]|\.\s", text)):
        return True
    m = _OPTIONAL_SECTION.search(text)
    lines = [x for x in re.split(r"[\n;•]|\.\s", text[:m.start()] if m else text)
             if not _OPTIONAL_LINE.search(x)]
    # "Currently enrolled in an MBA program" shuts undergraduates out even when the posting also
    # asks for a prior bachelor's degree
    if any(_MBA_ONLY.search(x) and not _UNDERGRAD_OK.search(x) for x in lines) \
            and not re.search(r"final[\s-]year", text, re.I):
        return True
    return not accepts_undergrad(text) and any(_ADVANCED.search(x) for x in lines)


def stated_minimum(text: str | None) -> int | None:
    """"Minimum 7.5 year(s) of experience is required" -> 7: final, whatever else the text says."""
    m = _STATED_MINIMUM.search(text or "")
    return int(m.group(1)) if m else None


def bachelor_years(text: str | None) -> int | None:
    """"Master's and 0 years; Bachelor's and 5 years" -> 5. None unless years differ by degree."""
    text = text or ""
    if not _HIGHER_YEARS.search(text):
        return None
    return min((int(m.group(1)) for m in _BACHELOR_YEARS.finditer(text)), default=None)


def wants_experienced(description: str | None) -> bool:
    """No number of years given, but the wording asks for someone already experienced."""
    return bool(_EXPERIENCED.search(description or ""))


def is_research_track(title: str | None) -> bool:
    return bool(_RESEARCH.search(title or ""))
