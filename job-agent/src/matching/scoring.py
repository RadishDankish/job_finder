"""Resume-aware fit scoring: role tier + entry-level fit + skills + location confidence.

fit_score (0-100) =
    role      core 40 | adjacent 22 | unknown (kept by semantic/LLM) 15
  + level     entry-level title or JD says 0-1 yrs / new grad 30 | no requirement found 15
  + skills    resume skills present in the JD (word-boundary match) + embedding cosine, up to 20
  + location  home country (preferences.home_country, default = first country in
              preferences.locations) 10 | other preferred location 6 | ambiguous 3

  + batch     posting names your graduating batch (preferences.graduation_year) +8
  - stale     posted over 45 / 90 days ago 4 / 8 (entry-level titles: over 150; your batch: never)

Foreign postings that demand local work authorization ("no visa sponsorship", "must be
authorized to work in the US", "currently enrolled at a US university") lose 18 points.

match_level: HIGH >= 72, MEDIUM >= 50, else LOW.
Hard exclusions (always LOW, never emailed): JD asks for more experience than
preferences.experience.max_years (+tolerance) when strict, postings that need a Master's / PhD /
MBA or only accept other graduating batches, employment type not wanted.
Scientist / researcher roles that never mention a bachelor's degree stop at MEDIUM.
No description to read = experience unchecked, so MEDIUM at most unless the title itself
is entry-level ("... Intern", "New Grad ...").

It is a triage signal for ranking what to read first — not an objective suitability measure.
"""
from __future__ import annotations

import re
from functools import lru_cache

from src.models import MIN_DESCRIPTION_CHARS

from .dates import age_days
from .eligibility import accepts_undergrad, bachelor_years, batch_verdict, stated_minimum, is_research_track, needs_advanced_degree, wants_experienced
from .embeddings import Embedder

HIGH_AT = 72
MEDIUM_AT = 50
ROLE_POINTS = {"core": 40, "adjacent": 22, "unknown": 15}
LOCATION_POINTS = {"home": 10, "match": 6, "ambiguous": 3}
BATCH_BONUS = 8
STALE = [(90, 8), (45, 4)]  # posted more than N days ago -> minus points
ENTRY_STALE_DAYS = 150

# "3+ years of experience", "2-4 yrs experience", "minimum 5 years", "at least 1 year of industry experience"
_NUM = r"(\d{1,2})"
EXP_RE = re.compile(
    r"(?:minimum\s+(?:of\s+)?|at\s+least\s+|min\.?\s+)?" + _NUM +
    r"\s*(?:\+|plus)?\s*(?:(?:-|–|to)\s*\d{1,2}\s*)?\+?\s*(?:years?|yrs?)\b(?:'s)?"
    r"(?:\s+(?:of\s+)?(?:[a-z/&+\-]+\s+){0,4}?(?:experience|exp\b|industry|professional|work))",
    re.I)
EXP_LEAD_RE = re.compile(r"(?:minimum\s+(?:of\s+)?|at\s+least\s+)" + _NUM + r"\s*\+?\s*(?:years?|yrs?)\b", re.I)
# Fallback when the two patterns above find nothing: "3+ years of building ML models",
# "4+ years' C++", "2-5 years as a Software Engineer". Needs a plus, a range or a linking
# word, and must not be company history ("for over 25 years", "10+ years of innovation").
EXP_LOOSE_RE = re.compile(
    r"(?<![\d.,$])(?<!over )(?<!than )(?<!past )(?<!last )(?<!nearly )(?<!almost )(?<!for )(?<!every )(?<!next )"
    r"(\d{1,2})(?:\s*(?:-|–|—|to)\s*\d{1,2}\s*\+?\s*(?:years?|yrs?)\b"
    r"|\s*(?:\+|plus\b)\s*(?:years?|yrs?)\b"
    r"|\s*(?:years?|yrs?)\b['’]?\s+(?:of|in|as|with|working|building|developing|designing)\b)"
    r"(?!['’]?\s+(?:ago|old|in\s+business|(?:of\s+)?(?:history|innovation|growth|heritage|excellence|success|"
    r"(?:(?:a|an|your|their)\s+)?(?:college|university|study|education|coursework|undergraduate|bachelor|degree)|vesting|service\s+award)))",
    re.I)
LOOSE_MAX_YEARS = 15
ZERO_TO_TWO_RE = re.compile(r"0\s*(?:-|–|to)\s*[12]\s*(?:years?|yrs?)", re.I)
ENTRY_TEXT_RE = re.compile(
    r"\b(?:fresher|freshers|entry[\s-]?level|new\s+grad(?:uate)?s?|recent\s+grad(?:uate)?s?|"
    r"no\s+(?:prior\s+)?experience\s+(?:is\s+)?required|0\s*(?:-|–|to)\s*[12]\s*(?:years?|yrs?)|"
    r"(?:20(?:26|27))\s+(?:grad|graduates|graduating|batch|pass[\s-]?outs?)|graduating\s+in\s+20(?:26|27)|"
    r"class\s+of\s+20(?:26|27)|currently\s+(?:enrolled|pursuing)\s+(?:in\s+)?(?:a\s+)?(?:bachelor|b\.?tech|undergraduate|degree))\b",
    re.I)
WORK_AUTH_RE = re.compile(
    r"(?:(?:must|need\s+to|required\s+to)\s+(?:be|have)\s+(?:legally\s+)?(?:authori[sz]ed|eligible)\s+to\s+work|"
    r"work\s+authori[sz]ation\s+(?:in|for)\s+the|"
    r"(?:will\s+not|won't|unable\s+to|cannot|can't|do(?:es)?\s+not)\s+(?:provide\s+|offer\s+)?(?:visa\s+)?sponsor|"
    r"\bno\s+(?:visa\s+)?sponsorship|sponsorship\s+(?:is\s+)?not\s+(?:available|provided|offered)|"
    r"without\s+(?:the\s+need\s+for\s+)?(?:visa\s+)?sponsorship|"
    r"\b(?:u\.?s\.?|us|uk|british)\s+citizen(?:s|ship)?\b|security\s+clearance|green\s+card|"
    r"currently\s+enrolled\s+(?:in|at)\s+(?:a|an)\s+(?:accredited\s+)?(?:u\.?s\.?|us|united\s+states|uk)\b|"
    r"\bcpt\b|\bopt\b\s+(?:eligible|status))",
    re.I)
SPONSOR_OK_RE = re.compile(r"(?:visa\s+sponsorship\s+(?:is\s+)?available|we\s+(?:will\s+|can\s+)?sponsor|relocation\s+(?:and\s+visa\s+)?support)", re.I)
PHD_ONLY_RE = re.compile(r"\b(?:currently\s+)?(?:pursuing|enrolled\s+in|candidate\s+for)\s+(?:a\s+)?ph\.?\s?d\b", re.I)
UNDERGRAD_OK_RE = re.compile(r"\b(?:bachelor|b\.?\s?tech|undergraduate|bs/ms|bs,\s*ms|b\.?s\.?\s*(?:or|/)|all\s+degree)", re.I)


def home_country(prefs: dict) -> str | None:
    """ISO code of preferences.home_country, else the first country named in locations."""
    from .geo import resolve

    explicit = prefs.get("home_country")
    if explicit:
        r = resolve(str(explicit))
        if r.countries:
            return sorted(r.countries)[0]
    for loc in prefs.get("locations") or []:
        if loc and str(loc).strip().lower() != "remote":
            r = resolve(str(loc))
            if r.countries:
                return sorted(r.countries)[0]
    return None


def extract_min_experience(text: str | None) -> int | None:
    """Smallest years-of-experience figure stated in the text, or 0 for explicit
    entry-level wording, or None when the posting says nothing."""
    if not text:
        return None
    t = text.lower()
    stated = stated_minimum(t)
    if stated is not None:
        return stated
    by_degree = bachelor_years(t)
    if by_degree is not None:  # the bachelor's figure is the one that applies
        return 0 if ENTRY_TEXT_RE.search(ZERO_TO_TWO_RE.sub(" ", t)) else by_degree
    nums = [int(m.group(1)) for m in EXP_RE.finditer(t)]
    nums += [int(m.group(1)) for m in EXP_LEAD_RE.finditer(t)]
    nums = [n for n in nums if 0 <= n <= 25]
    if ENTRY_TEXT_RE.search(t):
        nums.append(0)
    if not nums:
        nums = [n for n in (int(m.group(1)) for m in EXP_LOOSE_RE.finditer(t)) if n <= LOOSE_MAX_YEARS]
    return min(nums) if nums else None


@lru_cache(maxsize=1024)
def _skill_re(skill: str) -> re.Pattern:
    from .resume_parser import skill_pattern

    return skill_pattern(skill)


def skill_overlap(job_text: str, resume_skills: list[str]) -> tuple[list[str], list[str], list[str]]:
    """(matched, missing-likely, job_keywords). Whole-word matching ("Go" never matches "good")."""
    from .resume_parser import SKILL_GAZETTEER

    jt = re.sub(r"\s+", " ", (job_text or "").lower())
    have = {s.lower().strip(): s for s in resume_skills if s and s.strip()}
    matched = [s for s in have.values() if _skill_re(s).search(jt)]
    job_keys = [g for g in SKILL_GAZETTEER if g.lower() not in have and _skill_re(g).search(jt)]
    return matched, job_keys[:8], job_keys[:12]


def score_job(job: dict, profile, prefs: dict, embedder: Embedder | None = None,
              llm=None, llm_explain_levels: tuple | list = ("HIGH", "MEDIUM"),
              role_tier: str = "core", location_status: str = "match") -> dict:
    from .roles import ENTRY_STRONG, is_entry_title

    title = (job.get("title", "") or "").replace("_", " ")
    desc = job.get("description", "") or ""
    reqs = job.get("requirements") or ""
    blob = f"{title}\n{desc}\n{reqs}"
    resume_skills: list[str] = list(getattr(profile, "skills", []) or [])
    matched, missing, _ = skill_overlap(blob, resume_skills)

    emb_score = 0.0
    if embedder is not None and resume_skills:
        try:
            vecs = embedder.encode([" ".join(resume_skills), f"{title} {desc[:2000]}"])
            emb_score = max(0.0, embedder.cosine(vecs[0], vecs[1]))
        except Exception:
            emb_score = 0.0
    skill_pts = 20 * (0.75 * min(1.0, len(matched) / 8) + 0.25 * min(1.0, emb_score / 0.3))

    # ---- eligibility -------------------------------------------------------------
    exp_cfg = prefs.get("experience") or {}
    max_years = exp_cfg.get("max_years", 1)
    strict_exp = bool(exp_cfg.get("strict", True))
    tolerance = float(exp_cfg.get("tolerance_years", 0) or 0)
    entry_title = is_entry_title(title)
    min_exp = extract_min_experience(title)  # "... 5 to 8 years - Bangalore" beats the JD text
    if min_exp is None:
        min_exp = extract_min_experience(f"{desc}\n{reqs}\n{job.get('experience_requirement') or ''}")
    eligibility = "eligible"
    concerns: list[str] = []
    excluded = False
    if min_exp is not None and max_years is not None and min_exp > float(max_years) + tolerance:
        # an internship that mentions "2+ years of coursework/projects" is still an internship
        if entry_title and min_exp <= 2:
            concerns.append(f"JD mentions {min_exp}+ years but the title is entry-level.")
        else:
            eligibility = "concern"
            concerns.append(f"Job asks for {min_exp}+ years; you target ≤{max_years}.")
            if strict_exp:
                excluded = True
    if needs_advanced_degree(desc) or (PHD_ONLY_RE.search(desc) and not UNDERGRAD_OK_RE.search(desc)):
        eligibility = "mismatch"
        concerns.append("Requires a Master's / PhD / MBA.")
        excluded = True
    grad_year = prefs.get("graduation_year")
    batch = batch_verdict(title, desc, grad_year)
    if batch == "miss":
        eligibility = "mismatch"
        concerns.append(f"Open to other graduating batches, not {grad_year}.")
        excluded = True
    emp_pref = [e.lower() for e in (prefs.get("employment_types") or [])]
    emp_job = (job.get("employment_type") or "").lower()
    if emp_job and emp_pref:
        wants_intern = any("intern" in e for e in emp_pref)
        wants_ft = any("full" in e for e in emp_pref)
        if "intern" in emp_job and not wants_intern:
            eligibility = "mismatch"
            concerns.append("Internship (not preferred).")
            excluded = True
        elif "full" in emp_job and not wants_ft:
            eligibility = "mismatch"
            concerns.append("Full-time (not preferred).")
            excluded = True

    # ---- location: home country first; foreign roles that need local work rights sink --
    loc_key = location_status
    auth_penalty = 0
    if location_status == "match":
        home = home_country(prefs)
        from .geo import resolve

        res = resolve(job.get("location"))
        if not res.countries:
            res.countries |= resolve(title, title_mode=True).countries
        if home and (home in res.countries or (res.remote and not res.countries)):
            loc_key = "home"
        elif WORK_AUTH_RE.search(desc) and not SPONSOR_OK_RE.search(desc):
            auth_penalty = 18
            concerns.append("Needs local work authorization / no visa sponsorship.")
            if eligibility == "eligible":
                eligibility = "concern"

    # ---- fit score -----------------------------------------------------------------
    role_pts = ROLE_POINTS.get(role_tier, 15)
    if entry_title or min_exp == 0 or batch == "match":
        level_pts = 30
    elif min_exp is not None and max_years is not None and min_exp <= float(max_years) + tolerance:
        level_pts = 22
    else:
        level_pts = 15
    loc_pts = LOCATION_POINTS.get(loc_key, 0)
    batch_pts = BATCH_BONUS if batch == "match" else 0
    age = age_days(job.get("posted_date"))
    stale_pts = 0
    if age is not None and batch != "match":
        # campus and intern drives stay open for months, so they only count as old after ENTRY_STALE
        stale_pts = next((pts for days, pts in STALE if age > (ENTRY_STALE_DAYS if entry_title else days)), 0)
    fit = round(min(100.0, max(0.0, role_pts + level_pts + skill_pts + loc_pts + batch_pts
                               - auth_penalty - stale_pts)), 1)
    if excluded:
        fit = min(fit, 30.0)
    if len(desc.strip()) < MIN_DESCRIPTION_CHARS and min_exp is None and not entry_title:
        concerns.append("No job description available, so the experience requirement is unchecked.")
        fit = min(fit, HIGH_AT - 1.0)
    if min_exp is None and not entry_title and batch != "match" and wants_experienced(desc):
        concerns.append("States no years, but the wording asks for someone experienced.")
        fit = min(fit, HIGH_AT - 1.0)
    if is_research_track(title) and not ENTRY_STRONG.search(title) and not accepts_undergrad(desc):
        concerns.append("Scientist / researcher role that never mentions a bachelor's degree: a long shot.")
        fit = min(fit, HIGH_AT - 1.0)
    level = "HIGH" if fit >= HIGH_AT else "MEDIUM" if fit >= MEDIUM_AT else "LOW"
    if excluded:
        level = "LOW"

    lines = [f"MATCH: {level} (fit {fit:.0f}/100: role {role_tier} {role_pts}, "
             f"level {level_pts}, skills {skill_pts:.0f}, location {loc_key} {loc_pts}"
             + (f", your batch +{batch_pts}" if batch_pts else "")
             + (f", posted {age}d ago -{stale_pts}" if stale_pts else "")
             + (f", work-auth -{auth_penalty}" if auth_penalty else "") + ")."]
    if matched:
        lines.append("Matched: " + ", ".join(matched[:10]))
    if missing:
        lines.append("Missing: " + ", ".join(missing[:8]))
    if concerns:
        lines.append("Concern: " + " ".join(concerns))
    if not resume_skills:
        lines.append("Note: no resume provided — skills not scored.")
    explanation = "\n".join(lines)
    llm_used = False
    if llm is not None and level in set(llm_explain_levels or ()):
        try:
            llm_text = llm.explain_match(
                title, job.get("company_name") or job.get("company", ""),
                job.get("location", ""), matched, missing, eligibility, level)
        except Exception:
            llm_text = None
        if llm_text:
            explanation = explanation + "\n\nLLM summary: " + llm_text.strip()
            llm_used = True
    return {
        "resume_version": getattr(profile, "resume_version", "v1"),
        "role_match": title,
        "skill_match": round(fit / 100, 3),
        "fit_score": fit,
        "role_tier": role_tier,
        "location_status": location_status,
        "min_experience": min_exp,
        "eligibility": eligibility,
        "match_level": level,
        "match_explanation": explanation,
        "matched_skills": matched,
        "missing_skills": missing,
        "llm_explained": llm_used,
    }
