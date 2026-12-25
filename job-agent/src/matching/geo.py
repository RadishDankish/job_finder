"""Country-aware location resolution backed by config/geo.json.

The same gazetteer + algorithm is mirrored in server/services/locationFilter.js, and
tests/fixtures/location_cases.json is run by BOTH test suites so they cannot drift.

resolve(text) -> Resolution(countries, cities, remote, global_, macro, ambiguous)
evaluate(location, prefs, title=None, keep_ambiguous=True) -> (status, reason)
    status: "match" | "ambiguous" | "reject"
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

GEO_PATH = Path(__file__).resolve().parents[2] / "config" / "geo.json"


@lru_cache(maxsize=1)
def _gazetteer() -> dict:
    data = json.loads(GEO_PATH.read_text(encoding="utf-8"))
    phrases: list[tuple[str, str, str]] = []  # (phrase, kind, value)
    city_country: dict[str, str] = {}
    alias_country: dict[str, str] = {}
    iso2 = set()
    iso3: dict[str, str] = {}
    us_states = set()
    for code, c in data["countries"].items():
        iso2.add(code.lower())
        for a in c.get("aliases", []):
            phrases.append((a, "country", code))
            alias_country[a] = code
        phrases.append((c["name"].lower(), "country", code))
        alias_country[c["name"].lower()] = code
        for r in c.get("regions", []):
            phrases.append((r, "region", code))
        for city in c.get("cities", []):
            phrases.append((city, "city", code))
            city_country[city] = code
        for i3 in c.get("iso3", []):
            iso3[i3] = code
        if code == "US":
            us_states = set(c.get("state_codes", []))
    for name, members in data["macro_regions"].items():
        phrases.append((name, "macro", ",".join(members)))
    for t in data["global_tokens"]:
        phrases.append((t, "global", ""))
    for t in data["remote_tokens"]:
        phrases.append((t, "remote", ""))
    for t in data["ambiguous_tokens"]:
        phrases.append((t, "ambiguous", ""))
    # longest phrase first so "new delhi" wins over "delhi", "latin america" over "america"
    phrases.sort(key=lambda p: -len(p[0]))
    compiled = [(re.compile(r"(?<![a-z0-9])" + re.escape(p) + r"(?![a-z0-9])"), kind, val, p)
                for p, kind, val in phrases]
    return {"compiled": compiled, "city_country": city_country, "alias_country": alias_country,
            "iso2": iso2, "iso3": iso3, "us_states": us_states,
            "names": {code: c["name"] for code, c in data["countries"].items()},
            "macro": data["macro_regions"]}


@dataclass
class Resolution:
    countries: set[str] = field(default_factory=set)
    cities: set[str] = field(default_factory=set)
    macro: set[str] = field(default_factory=set)   # countries covered by APAC/EMEA/... mentions
    remote: bool = False
    global_: bool = False
    ambiguous: bool = False

    @property
    def has_place(self) -> bool:
        return bool(self.countries or self.macro or self.global_)


# Entries inside one location string ("Bangalore; Remote - US | Beijing OR Shanghai")
_ENTRY_SPLIT = re.compile(r"\s*(?:;|\||\n|•|·|/(?!\s*ml)|\bor\b|\band\b|&)\s*", re.I)
_CODE_TOKEN = re.compile(r"(?<![A-Za-z])([A-Za-z]{2,3})(?![A-Za-z])")


def _codes(entry: str, g: dict) -> set[str]:
    """Resolve bare ISO / US-state codes in an entry that had no named place.

    Uppercase 2-letter tokens prefer US states ("Austin, TX"), lowercase prefer ISO
    countries (SmartRecruiters "Shanghai, cn"); 'IN' always means India.
    """
    found: set[str] = set()
    for m in _CODE_TOKEN.finditer(entry):
        tok = m.group(1)
        low = tok.lower()
        if len(tok) == 3:
            if tok.isupper() and low in g["iso3"]:
                found.add(g["iso3"][low])
            continue
        if low == "in" and tok.isupper():
            found.add("IN")
        elif low == "us" and (tok.isupper() or entry.strip().lower() == "us"):
            found.add("US")
        elif low == "uk" and tok.isupper():
            found.add("GB")
        elif tok.isupper() and low in g["us_states"]:
            found.add("US")
        elif low in g["iso2"] and (tok.isupper() or entry.strip().lower().endswith(low)):
            found.add(low.upper())
    return found


def resolve(text: str | None, *, title_mode: bool = False) -> Resolution:
    """Find every place mentioned in a location string (cached: boards repeat the same few)."""
    r = _resolve(str(text or ""), title_mode)
    return Resolution(set(r.countries), set(r.cities), set(r.macro), r.remote, r.global_, r.ambiguous)


@lru_cache(maxsize=20000)
def _resolve(text: str, title_mode: bool) -> Resolution:
    """Longest-phrase-first scan of one location string.

    title_mode: scanning a job *title* for an embedded location — only city and
    country names count (no codes, no remote/ambiguous words like "Distributed").
    """
    g = _gazetteer()
    res = Resolution()
    if not text or not str(text).strip():
        return res
    raw = str(text)
    for entry in [e for e in _ENTRY_SPLIT.split(raw) if e and e.strip()]:
        low = entry.lower()
        consumed = [False] * len(low)
        named = False
        for rx, kind, val, phrase in g["compiled"]:
            if title_mode and kind not in ("city", "country"):
                continue
            if title_mode and kind == "country" and len(phrase) <= 3:
                continue
            for m in rx.finditer(low):
                s, e = m.span()
                if any(consumed[s:e]):
                    continue
                for i in range(s, e):
                    consumed[i] = True
                if kind == "city":
                    res.cities.add(phrase)
                    res.countries.add(val)
                    named = True
                elif kind in ("country", "region"):
                    res.countries.add(val)
                    named = True
                elif kind == "macro":
                    res.macro.update(val.split(","))
                    named = True
                elif kind == "global":
                    res.global_ = True
                elif kind == "remote":
                    res.remote = True
                elif kind == "ambiguous":
                    res.ambiguous = True
        if not named and not title_mode:
            # strip the words we already understood, then look for bare codes
            leftover = "".join(ch if not consumed[i] else " " for i, ch in enumerate(entry))
            res.countries |= _codes(leftover, g)
    return res


@dataclass
class Prefs:
    countries: set[str]          # whole-country preferences ("India", "USA")
    cities: set[str]             # city-level preferences ("London", "Dubai")
    city_countries: set[str]     # countries of those cities (for scoped remote jobs)
    remote: bool
    raw: list[str]


def parse_prefs(preferred: list | None) -> Prefs:
    return _parse_prefs(tuple(str(p) for p in (preferred or []) if p is not None))


@lru_cache(maxsize=32)
def _parse_prefs(preferred: tuple[str, ...]) -> Prefs:
    g = _gazetteer()
    countries, cities, city_countries = set(), set(), set()
    remote = False
    raw = [str(p).strip() for p in (preferred or []) if p is not None and str(p).strip()]
    for p in raw:
        low = p.lower()
        if low in ("remote", "remote - anywhere", "anywhere", "work from home", "wfh"):
            remote = True
            continue
        if "remote" in low:
            remote = True
        r = resolve(p)
        if r.cities:
            cities |= r.cities
            city_countries |= {g["city_country"][c] for c in r.cities}
        elif r.countries:
            countries |= r.countries
        elif r.macro:
            countries |= r.macro
    return Prefs(countries, cities, city_countries, remote, raw)


def country_names(codes) -> str:
    names = _gazetteer()["names"]
    return ", ".join(sorted(names.get(c, c) for c in codes))


def evaluate(location: str | None, preferred: list | None, title: str | None = None,
             keep_ambiguous: bool = True) -> tuple[str, str]:
    """Decide whether a job location fits the preferences.

    match     -> a mentioned city/country is preferred (or unscoped/eligible remote)
    reject    -> the job names only places outside the preferences
    ambiguous -> nothing recognisable (empty, "2 Locations", "Hybrid") — kept for review
                 when keep_ambiguous, otherwise rejected
    """
    prefs = parse_prefs(preferred)
    if not prefs.raw or not (prefs.countries or prefs.cities or prefs.remote):
        return "match", "no location preferences configured"
    g = _gazetteer()
    res = resolve(location)
    # When the location field says nothing useful, the title often does
    # ("Software Engineer Intern (Warsaw, Summer 2027)", "AI Researcher Gurugram, India").
    if not res.has_place and title:
        tres = resolve(title, title_mode=True)
        if tres.countries:
            res.countries |= tres.countries
            res.cities |= tres.cities

    # 1) explicit preferred city or country
    hit_cities = res.cities & prefs.cities
    if hit_cities:
        return "match", f"preferred city ({', '.join(sorted(hit_cities))})"
    hit_c = res.countries & prefs.countries
    if hit_c:
        return "match", f"preferred country ({country_names(hit_c)})"

    # 2) remote jobs: must be unscoped, global, or scoped to somewhere the user can work
    if res.remote:
        if not prefs.remote:
            pass
        elif not res.countries and not res.macro:
            return "match", "remote (no country restriction)"
        elif res.global_:
            return "match", "remote (worldwide)"
        else:
            eligible = prefs.countries | prefs.city_countries
            scope = res.countries | res.macro
            if not eligible:
                return "match", "remote (no country preferences set)"
            if scope & eligible:
                return "match", f"remote within {country_names(scope & eligible)}"
            return "reject", f"remote but restricted to {country_names(res.countries or res.macro)}"

    # 3) macro regions (APAC / EMEA / Asia) that include a preferred country
    if res.macro and not res.countries:
        eligible = prefs.countries | prefs.city_countries
        if res.macro & eligible:
            return "ambiguous", f"region includes {country_names(res.macro & eligible)}"
        return "reject", "region outside preferences"
    if res.global_ and not res.countries:
        return "match" if prefs.remote else "ambiguous", "global / worldwide"

    # 4) only non-preferred places named -> reject (this is where China/Ireland/etc. stop)
    if res.countries:
        if res.countries & prefs.city_countries and not res.cities:
            # e.g. "United Kingdom" with a "London" pref: could be London — keep for review
            return ("ambiguous" if keep_ambiguous else "reject"), \
                f"country of a preferred city ({country_names(res.countries & prefs.city_countries)})"
        return "reject", f"outside preferences ({country_names(res.countries)})"

    # 5) nothing recognisable
    if keep_ambiguous:
        what = (location or "").strip() or "empty"
        return "ambiguous", f"unrecognised location ({what[:60]}) kept for review"
    return "reject", "unrecognised location"
