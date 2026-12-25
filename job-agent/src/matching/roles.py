"""Two-stage role filtering: (1) deterministic hard filter, (2) semantic match.

Stage 1 drops clearly irrelevant functions (HR, sales, legal, ...).
Stage 2 scores the title (+department) against user roles with TF-IDF cosine,
upgraded to sentence-transformers when installed. Always returns a reason.
"""
from __future__ import annotations

import re

# Title classification rules live in config/role_rules.json so the Node server
# (server/services/jobFilter.js) applies exactly the same decisions.
import json as _json
from pathlib import Path as _Path

_RULES = _json.loads((_Path(__file__).resolve().parents[2] / "config" / "role_rules.json")
                     .read_text(encoding="utf-8"))
_CORE = [re.compile(p, re.I) for p in _RULES["core"]]
_DENY = [re.compile(p, re.I) for p in _RULES["deny"]]
_ADJACENT = [re.compile(p, re.I) for p in _RULES["adjacent"]]
_HARD_DENY = [re.compile(p, re.I) for p in _RULES["hard_deny"]]
_DEGREE_ONLY = re.compile(_RULES["degree_only"], re.I)
ENTRY_STRONG = re.compile(_RULES["entry_strong"], re.I)
_UNDERGRAD = re.compile(_RULES["undergrad"], re.I)
_LISTING = re.compile(r"\b\d+\s+(?:open\s+)?(?:\S+\s+){0,4}(?:jobs|positions|roles|openings)\b", re.I)

# Strong role nouns — real job postings almost always contain one.
# Word-boundaried so "Engineering blog" / "Engineering department" do NOT
# count (only the actual role noun "Engineer" does). Checked BEFORE the
# marketing blocklist so legit titles like "Solutions Architect" /
# "Product Manager" / "Platform Engineer" survive.
STRONG_ROLE_NOUN = re.compile(
    r"\b(engineer|developer|scientist|analyst|intern|trainee|apprentice|fellow|"
    r"sde|swe|manager|designer|architect|specialist|consultant|"
    r"researcher|administrator|technician|assistant|associate|staff|"
    r"principal|senior|junior|lead|director|vp)\b",
    re.I)

# Marketing / docs / nav / category titles — never a job posting on their own.
# Only consulted when NO strong role noun is present (see is_non_job_title).
NON_JOB_TITLE = re.compile(
    r"(^\s*(learn(\s+more)?|explore|discover|view(\s+all)?|see(\s+all)?|browse|search|find|"
    r"teams?|solutions?|products?|platform|features?|pricing|overview|home|menu|"
    r"about(\s+us)?|contact(\s+us)?|locations?|careers?|all\s+jobs|find\s+jobs|job\s+alerts|"
    r"get\s+started|sign\s?up|log\s?in|create\s+account|read\s+more|see\s+how|watch\s|"
    r"book\s+a\s+demo|try\s|join(\s+a|\s+our|\s+the)?\s+community|life\s+at|working\s+at|"
    r"why\s|our\s+culture|benefits|perks|diversity(\s+and\s+inclusion)?|"
    r"r\s?&\s?d|research\s*&\s*development)\b"
    r"|\b(blog|engineering\s+blog|engineering|research|guide|handbook|playbook|whitepaper|e-?book|case\s+study|"
    r"webinar|podcast|documentation|docs|changelog|roadmap|community|forum|academy|university|"
    r"course|tutorial|demo|trial|tour|faq|testimonials?|customers?(\s+stories?)?|partners?|"
    r"consulting|services|solutions?|products?|platform|features?|integrations?|cookbook)\b"
    r"|\b\d+\s+(open\s+)?(jobs|positions|roles|openings)\b"
    r"|(^\s*\d+\s+.+\b(jobs|positions|roles|openings)\s*$)"
    r"|\b(search\s+(careers|jobs)|view\s+all\s+jobs|see\s+all\s+jobs|find\s+jobs)\b)",
    re.I)

# URL path segments that mark product/docs/marketing pages, not postings.
# Matched against the URL *path* only (so "product-manager" slugs survive).
NON_JOB_URL = re.compile(
    r"/(blog|blogs|docs?|documentation|learn|learning|guides?|tutorials?|courses?|academy|"
    r"university|community|forum|events?|webinars?|news|press|customers?|partners?|pricing|"
    r"products?|solutions?|platform|features?|integrations?|changelog|roadmap|demo|trial|tour|"
    r"about|contact|support|help|faq|legal|privacy|terms)(/|$|[?#])",
    re.I)

# Strong posting signals: ATS markers, job ids, requisition numbers, /job/ paths.
STRONG_JOB_URL = re.compile(
    r"(job[-_ ]?id|posting|requisition|req[-_ ]?id|req[-_ ]?no|gh_jid|"
    r"greenhouse|lever\.co|ashby|workday|myworkday|smartrecruiters|"
    r"/jobs?/|/positions?/|/openings?/|/vacanc|/apply)",
    re.I)

# Phrases a real job description almost always contains.
# NOTE: bare "apply" is intentionally NOT enough (it matches "applies to" /
# "applications" in marketing/docs copy) — it needs a hiring context.
JD_SIGNAL = re.compile(
    r"(to\s+apply\b|apply\s+(now|today|here|below|for\s+this\s+(job|role|position))|"
    r"job\s+description|"
    r"about\s+(the|this)\s+(role|job|position)|responsibilities|qualifications|"
    r"minimum\s+qualifications|preferred\s+qualifications|what\s+you(\W|_)+(ll|will)\s+do|"
    r"who\s+you\s+are|nice\s+to\s+have|job\s+(id|req\b|requisition)|"
    r"requisition\s+(id|no)|employment\s+type|this\s+position|"
    r"years?\s+of\s+experience|equal\s+opportunity\s+employer)",
    re.I)


# Seniority: the user targets interns / fresh grads (preferences experience.max_years: 0),
# so senior-track titles are rejected outright instead of being shown at LOW.
SENIOR_TITLE = re.compile(_RULES["senior"], re.I)
ENTRY_TITLE = re.compile(_RULES["entry"], re.I)


def is_senior_title(title: str | None) -> bool:
    """True for senior-track titles (Senior/Staff/Principal/Lead/Manager/L5+/Engineer III ...).

    Internship / graduate / entry-level markers always win ("Lead Gen Intern" stays).
    """
    t = (title or "").strip()
    # only strong entry markers (intern/graduate/campus...) override seniority words, so
    # "Staff Engineer I" stays senior while "Lead Generation Intern" does not
    if not t or ENTRY_STRONG.search(t):
        return False
    return bool(SENIOR_TITLE.search(t))


def is_non_job_title(title: str | None) -> bool:
    """True when the link text is marketing/docs/nav, not a posting title.

    Any title carrying a strong role noun (engineer/intern/manager/...)
    is trusted — the blocklist only applies to noun-less marketing text
    like "Learn More", "Explore AI", "Vector Databases", "Search Careers".
    """
    t = (title or "").strip()
    if len(t) < 4:
        return True
    if STRONG_ROLE_NOUN.search(t):
        return False
    return bool(NON_JOB_TITLE.search(t))


def has_jd_signals(description: str | None, url: str | None = None) -> bool:
    """True when the detail page looks like a posting (JD phrases or ATS URL)."""
    if url and STRONG_JOB_URL.search(url or ""):
        return True
    return bool(JD_SIGNAL.search(description or ""))


def _t(text: str) -> str:
    return text.lower()


def is_entry_title(title: str | None) -> bool:
    return bool(ENTRY_TITLE.search(title or ""))


def classify_title(title: str | None, department: str | None = None) -> tuple[str, str]:
    """Return (tier, reason). tier: core | adjacent | unknown | reject.

    core      the roles in preferences (SWE/SDE, ML/AI, data science, research, PM, quant dev)
    adjacent  related engineering (data eng, DevOps/SRE, security, embedded, QA automation,
              generic "Engineer"/"Developer") — kept but ranked lower
    unknown   no rule fired (e.g. "AI Resident") — decided by semantic match / LLM
    reject    senior, PhD-only, marketing/nav text, or a non-target function (sales, HR,
              support, hardware, finance ...)
    """
    t = (title or "").replace("_", " ").strip()  # "2027 Campus Hire_Engineer_SW"
    core_hit = next((rx.search(t) for rx in _CORE if rx.search(t)), None)
    # Real ATS titles like "Software Development Engineering (Embedded)" carry a core
    # phrase; listing/category text ("114 AI & Machine Learning Jobs") never counts.
    if is_non_job_title(t) and not (core_hit and not _LISTING.search(t)):
        return "reject", "non-job/marketing title"
    for rx in _HARD_DENY:
        m = rx.search(t)
        if m:
            return "reject", f"non-target ({m.group(0).strip()[:30]})"
    if is_senior_title(t):
        return "reject", "senior-level title"
    m = _DEGREE_ONLY.search(t)
    if m and not _UNDERGRAD.search(t):
        return "reject", f"{m.group(0)}-only posting"
    if core_hit:
        return "core", f"core role ({core_hit.group(0).strip()})"
    for rx in _DENY:
        m = rx.search(t)
        if m:
            return "reject", f"non-target function ({m.group(0).strip()})"
    for rx in _ADJACENT:
        m = rx.search(t)
        if m:
            return "adjacent", f"related role ({m.group(0).strip()[:40]})"
    dept = (department or "").strip()
    if dept:
        for rx in _CORE:
            if rx.search(dept):
                return "adjacent", f"department ({dept[:40]})"
    return "unknown", "no title rule matched"


def hard_filter(title: str, department: str | None = None) -> tuple[bool, str]:
    """Returns (keep, reason)."""
    tier, why = classify_title(title, department)
    if tier == "reject":
        if why.startswith("senior"):
            return False, "hard-filter reject: senior-level title"
        if why.startswith("non-job"):
            return False, "hard-filter reject: non-job/marketing title"
        return False, f"hard-filter reject: {why}"
    if tier in ("core", "adjacent"):
        return True, f"hard-filter pass: {why}"
    return True, "hard-filter pass: not clearly irrelevant (needs semantic check)"


def semantic_role_score(job_text: str, user_roles: list[str], threshold: float = 0.15) -> tuple[float, bool, str]:
    """Cosine similarity between job text and the role list.

    Uses sentence-transformers when available, else TF-IDF fallback (no downloads).
    Returns (score, is_match, reason).
    """
    job_text = (job_text or "").strip()
    roles = [r for r in (user_roles or []) if r and r.strip()]
    if not job_text or not roles:
        return 0.0, False, "empty title/roles"
    # Try sentence-transformers (optional)
    try:
        from sentence_transformers import SentenceTransformer, util  # type: ignore

        model = semantic_role_score._model  # type: ignore[attr-defined]
    except Exception:
        model = None
    if model is not None:
        try:
            import torch  # noqa: F401
            from sentence_transformers import util as _util

            emb_job = model.encode(job_text, convert_to_tensor=True)
            emb_roles = model.encode(roles, convert_to_tensor=True)
            scores = _util.cos_sim(emb_job, emb_roles)[0]
            best = float(scores.max())
            idx = int(scores.argmax())
            reason = f"semantic(st): best role '{roles[idx]}' score={best:.2f}"
            return best, best >= threshold, reason
        except Exception:
            pass
    # TF-IDF fallback
    try:
        from sklearn.feature_extraction.text import TfidfVectorizer
        from sklearn.metrics.pairwise import cosine_similarity

        docs = [job_text] + roles
        vec = TfidfVectorizer(ngram_range=(1, 2), stop_words="english").fit_transform(docs)
        sims = cosine_similarity(vec[0:1], vec[1:])[0]
        best_idx = int(sims.argmax())
        best = float(sims[best_idx])
        # small bonus for direct substring overlap
        jt = _t(job_text)
        for i, r in enumerate(roles):
            if _t(r) in jt or any(w in jt for w in _t(r).split() if len(w) > 3):
                best = max(best, float(sims[i]) + 0.1)
        reason = f"semantic(tfidf): best role '{roles[best_idx]}' score={best:.2f}"
        return best, best >= threshold, reason
    except Exception as e:
        jt = _t(job_text)
        for r in roles:
            if _t(r) in jt:
                return 0.5, True, f"substring match '{r}'"
        return 0.0, False, f"semantic unavailable: {e}"


def _get_st_model(name: str = "all-MiniLM-L6-v2"):
    if hasattr(semantic_role_score, "_model"):
        return getattr(semantic_role_score, "_model")
    try:
        from sentence_transformers import SentenceTransformer  # type: ignore

        m = SentenceTransformer(name)
        semantic_role_score._model = m  # type: ignore[attr-defined]
        return m
    except Exception:
        semantic_role_score._model = None  # type: ignore[attr-defined]
        return None


def role_decision(title: str, department: str | None, description: str,
                  user_roles: list[str], threshold: float = 0.15,
                  llm=None, llm_adjudicate: bool = True, llm_min_score: float = 0.08,
                  verdict_cache=None, embedder=None) -> dict:
    """Two-stage decision + cached/RAG-assisted LLM adjudication.

    - TF-IDF score >= threshold -> keep, no LLM.
    - score in [llm_min_score, threshold) -> uncertain: exact cache, then
      RAG-similar reuse, then LLM (stored for reuse afterwards).
    - score < llm_min_score -> reject without spending an LLM call.
    """
    from src.matching.llm import verdict_key

    tier, why = classify_title(title, department)
    if tier == "reject":
        _, hard_reason = hard_filter(title, department)
        return {"keep": False, "stage": "hard", "tier": tier, "score": 0.0, "reason": hard_reason}
    if tier == "core":
        return {"keep": True, "stage": "rules", "tier": tier, "score": 1.0, "reason": why}
    if tier == "adjacent":
        return {"keep": True, "stage": "rules", "tier": tier, "score": 0.6, "reason": why}
    hard_reason = "unknown title"
    score, ok, sem_reason = semantic_role_score(f"{title} {department or ''}", user_roles, threshold)
    # descriptions mentioning internships/entry-level get a pass even on modest scores
    reason = f"{hard_reason} | {sem_reason}"
    if ok:
        return {"keep": True, "stage": "semantic", "tier": "unknown", "score": score, "reason": reason}
    # (no description-similarity fallback: almost every JD at a tech company "looks" technical,
    #  which used to let "Deployment Strategist" / "SAP Functional SME" through)
    if llm is None or not llm_adjudicate:
        return {"keep": False, "stage": "semantic", "score": score, "reason": reason}
    # A. exact cache (free)
    cache_key = None
    if verdict_cache is not None and getattr(llm, "model", None):
        try:
            cache_key = verdict_key(llm.model, title, department, user_roles)
            hit = verdict_cache.get_exact(cache_key)
            if hit is not None:
                return _verdict_result(hit, score, reason, "cache")
        except Exception:
            cache_key = None
    # B. RAG-similar reuse (free, local embeddings)
    job_text = f"{title} {department or ''} {(description or '')[:1500]}"
    if verdict_cache is not None and embedder is not None:
        try:
            hit, sim = verdict_cache.find_similar(job_text)
            if hit is not None:
                return _verdict_result(hit, score, reason, f"rag-similar({sim:.2f})")
        except Exception:
            pass
    # C. narrow band: only genuinely torn cases reach the paid LLM
    if score < llm_min_score:
        return {"keep": False, "stage": "semantic-low", "score": score,
                "reason": reason + " | below LLM review band"}
    try:
        verdict = llm.classify_role(title, department, user_roles)
    except Exception:
        verdict = None
    if verdict is None:
        return {"keep": False, "stage": "semantic", "score": score, "reason": reason}
    # store for reuse (exact + RAG)
    if verdict_cache is not None and cache_key:
        try:
            emb = embedder.encode(job_text)[0] if embedder is not None else None
            verdict_cache.put(cache_key, title, verdict, emb)
        except Exception:
            pass
    return _verdict_result(verdict, score, reason, "llm")


def _verdict_result(verdict: dict, score: float, reason: str, stage: str) -> dict:
    if verdict.get("relevant"):
        return {"keep": True, "stage": stage, "tier": "unknown", "score": max(score, 0.15),
                "reason": reason + f" | {stage}: {verdict.get('reason')}"}
    return {"keep": False, "stage": stage, "score": score,
            "reason": reason + f" | {stage}: {verdict.get('reason')}"}
