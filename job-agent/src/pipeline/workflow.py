"""End-to-end daily workflow (spec section 17).

Excel -> prefs -> resume -> per-company: discovery -> scrape -> sync(new/updated/expired)
-> location filter -> role filter -> resume scoring -> judge-lite -> save -> email digest.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

from src.agents.career_discovery import discover_career_page, has_reliable_source
from src.agents.email_agent import run_email_agent
from src.agents.excel_manager import read_companies_excel, read_manual_check_list
from src.database.repository import Repository
from src.matching.eligibility import is_skipped_company, skip_reason
from src.matching.embeddings import Embedder
from src.matching.llm import OpenRouterLLM
from src.matching.location import location_status, posting_location
from src.matching.resume_parser import ResumeProfile, load_resume
from src.matching.roles import classify_title, is_non_job_title, role_decision
from src.matching.scoring import score_job
from src.scrapers.router import scrape_company


def _load_prefs(path: str | Path) -> dict:
    import yaml

    with open(path, encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


def _email_cfg(prefs: dict, env_override: bool = True) -> dict:
    import os

    e = (prefs.get("email") or {})
    n = (prefs.get("notification") or {})
    cfg = {
        "enabled": bool(e.get("enabled", False) or os.getenv("EMAIL_ENABLED", "").lower() == "true"),
        "smtp_host": e.get("smtp_host") or os.getenv("SMTP_HOST", "smtp.gmail.com"),
        "smtp_port": int(e.get("smtp_port") or os.getenv("SMTP_PORT", "587")),
        "use_tls": bool(e.get("use_tls", True)),
        "sender": e.get("sender") or os.getenv("SMTP_SENDER", "") or os.getenv("SMTP_USER", ""),
        "recipient": e.get("recipient") or os.getenv("SMTP_RECIPIENT", ""),
        "username": os.getenv("SMTP_USER", ""),
        "password": os.getenv("SMTP_PASSWORD", ""),
        "subject_prefix": e.get("subject_prefix", "New Job Matches"),
        "min_level": (prefs.get("notification") or {}).get("min_match_level", "MEDIUM"),
        "max_jobs": int((prefs.get("notification") or {}).get("max_jobs_per_email", 30)),
        "include_explanations": bool((prefs.get("notification") or {}).get("include_explanations", False)),
    }
    return cfg


def evaluate_job(row: dict, ctx: dict, stats: dict | None = None) -> dict | None:
    """Location -> role -> score for one stored job row. None = filtered out."""
    stats = stats if stats is not None else {}
    prefs = ctx["prefs"]
    llm = ctx["llm"]
    use_llm = llm if getattr(llm, "available", False) else None
    # mailto:/tel:/empty links are not postings (generic scraper picks up contact links)
    if not str(row.get("canonical_url") or "").lower().startswith(("http://", "https://")):
        stats["non_job_filtered"] = stats.get("non_job_filtered", 0) + 1
        return None
    title = row.get("title", "") or ""
    if skip_reason(row.get("company_name"), title, prefs):
        stats["skip_listed"] = stats.get("skip_listed", 0) + 1
        return None
    if str(row.get("last_seen") or "9") < ctx.get("unseen_cutoff", ""):
        stats["gone"] = stats.get("gone", 0) + 1
        return None
    if is_non_job_title(title) and classify_title(title)[0] == "reject":
        stats["non_job_filtered"] = stats.get("non_job_filtered", 0) + 1
        return None
    row = {**row, "location": posting_location(row)}
    loc_status, loc_reason = location_status(row["location"], prefs.get("locations", []),
                                             ctx["keep_amb"], title=title)
    if loc_status == "reject":
        stats["location_rejected"] = stats.get("location_rejected", 0) + 1
        return None
    rd = role_decision(title, row.get("department"), row.get("description", ""),
                       prefs.get("roles", []), ctx["sem_thr"],
                       llm=use_llm, llm_adjudicate=ctx["llm_adjudicate"],
                       llm_min_score=ctx["llm_min_score"],
                       verdict_cache=ctx["verdict_cache"], embedder=ctx["embedder"])
    if not rd["keep"]:
        stats["role_rejected"] = stats.get("role_rejected", 0) + 1
        return None
    sc = score_job(row, ctx["profile"], prefs, ctx["embedder"], llm=use_llm,
                   llm_explain_levels=ctx["llm_explain_levels"],
                   role_tier=rd.get("tier", "unknown"), location_status=loc_status)
    sc.update({"location_match": loc_status == "match", "location_reason": loc_reason,
               "role_reason": rd["reason"], "role_score": round(rd["score"], 3)})
    return sc


def _unseen_cutoff(repo: Repository, prefs: dict) -> str:
    """Jobs last seen before this are treated as gone: their company left the sheet or its board
    stopped answering. Counted from the latest run, so a holiday from running drops nothing."""
    days = (prefs.get("filtering") or {}).get("max_unseen_days")
    latest = repo.latest_seen()
    if not days or not latest:
        return ""
    return (datetime.fromisoformat(latest) - timedelta(days=float(days))).isoformat()


def rescore_all(*, prefs_path: str | Path, db_path: str | Path, resume_path: str | Path | None = None,
                use_llm: bool = False, verbose: bool = True) -> dict:
    """Re-judge every job still on its board with the current filters/scoring - no scraping.

    Removes stale matches for jobs that no longer pass (wrong country, wrong role ...).
    """
    import src.database.db as dbmod

    prefs = _load_prefs(prefs_path)
    if not use_llm:
        prefs = {**prefs, "llm": {**(prefs.get("llm") or {}), "enabled": False}}
    conn = dbmod.connect(db_path)
    repo = Repository(conn)
    repo.save_preferences(prefs)
    profile = load_resume(resume_path, "v1")
    repo.save_resume_profile(profile.to_dict())
    repo.normalize_posted_dates()
    repo.strip_stored_html()
    repo.share_descriptions()
    matching = prefs.get("matching", {}) or {}
    embedder = Embedder(matching.get("embedding_model", "all-MiniLM-L6-v2"))
    llm = OpenRouterLLM.from_prefs(prefs)
    verdict_cache = None
    try:
        from src.matching.llm import VerdictCache

        verdict_cache = VerdictCache(conn, embedder,
                                     threshold=float(matching.get("similar_reuse_threshold", 0.93)),
                                     enabled=bool(matching.get("similar_reuse_enabled", True)))
    except Exception:
        pass
    ctx = {"prefs": prefs,
           "keep_amb": bool((prefs.get("filtering") or {}).get("keep_ambiguous_locations", True)),
           "sem_thr": float(matching.get("semantic_threshold", 0.15)), "llm": llm,
           "llm_adjudicate": bool((prefs.get("llm") or {}).get("adjudicate_roles", True)),
           "llm_min_score": float(matching.get("llm_min_score", 0.08)),
           "verdict_cache": verdict_cache, "embedder": embedder, "profile": profile,
           "llm_explain_levels": [], "unseen_cutoff": _unseen_cutoff(repo, prefs)}
    stats: dict[str, Any] = {"jobs": 0, "kept": 0, "HIGH": 0, "MEDIUM": 0, "LOW": 0}
    levels: dict[int, str] = {}
    for row in repo.get_active_jobs():
        stats["jobs"] += 1
        sc = evaluate_job(row, ctx, stats)
        if sc is None:
            repo.delete_match(row["id"], commit=False)
            continue
        repo.save_match(row["id"], sc, commit=False)
        levels[row["id"]] = sc["match_level"]
    conn.commit()
    dropped = repo.drop_duplicate_matches()
    stats["duplicates"] = len(dropped)
    for job_id, level in levels.items():
        if job_id not in dropped:
            stats["kept"] += 1
            stats[level] += 1
    # matches pointing at closed/expired jobs are stale too
    conn.execute("DELETE FROM job_matches WHERE job_id IN "
                 "(SELECT id FROM jobs WHERE status IN ('EXPIRED','SUSPECTED_CLOSED'))")
    conn.commit()
    conn.close()
    if verbose:
        print(f"Rescored {stats['jobs']} active jobs -> kept {stats['kept']} "
              f"(HIGH {stats['HIGH']}, MEDIUM {stats['MEDIUM']}, LOW {stats['LOW']}); "
              f"location-rejected {stats.get('location_rejected', 0)}, "
              f"role-rejected {stats.get('role_rejected', 0)}, junk {stats.get('non_job_filtered', 0)}, "
              f"skip list {stats.get('skip_listed', 0)}, gone {stats.get('gone', 0)}, "
              f"duplicates {stats['duplicates']}")
    return stats


def run_pipeline(*, excel: str | Path, prefs_path: str | Path, db_path: str | Path,
                 resume_path: str | Path | None = None, resume_version: str = "v1",
                 company_filter: list[str] | None = None, max_companies: int | None = None,
                 sheet: str | None = None, skip: int = 0,
                 save_digest: bool = True, verbose: bool = True) -> dict:
    import src.database.db as dbmod

    prefs = _load_prefs(prefs_path)
    conn = dbmod.connect(db_path)
    repo = Repository(conn)
    repo.save_preferences(prefs)

    profile: ResumeProfile = load_resume(resume_path, resume_version)
    repo.save_resume_profile(profile.to_dict())

    companies = read_companies_excel(excel, sheet=sheet)
    # Reuse previously discovered/stored URLs so daily runs skip re-discovery
    # when the sheet has no URL (sheet URLs always win when present).
    try:
        stored_urls = repo.known_career_urls()
        for comp in companies:
            if not comp.career_url and comp.name.lower() in stored_urls:
                comp.career_url = stored_urls[comp.name.lower()]
    except Exception:
        pass
    # Block list: companies in the 'Not Auto-Tracked' sheet have no readable job board and
    # are checked by hand on the website's "Manual check" page. A supported job-board link
    # pasted for them (in either sheet) puts them back into the scrape.
    manual = read_manual_check_list(excel)
    blocked: list[str] = []
    if manual:
        kept = []
        for comp in companies:
            key = comp.name.lower()
            if key not in manual:
                kept.append(comp)
                continue
            if manual[key] and has_reliable_source(comp.name, manual[key]):
                comp.career_url = manual[key]
            if has_reliable_source(comp.name, comp.career_url):
                kept.append(comp)
            else:
                blocked.append(comp.name)
        companies = kept
    n_listed = len(companies)
    companies = [c for c in companies if not is_skipped_company(c.name, prefs)]
    n_skipped = n_listed - len(companies)
    if company_filter:
        wanted = {c.lower() for c in company_filter}
        companies = [c for c in companies if c.name.lower() in wanted]
    # High priority first so test runs hit the good stuff first
    order = {"High": 0, "Medium": 1, "Low": 2}
    companies.sort(key=lambda c: order.get(c.priority, 1))
    if max_companies:
        companies = companies[:max_companies]
    if skip:
        companies = companies[skip:]

    if verbose:
        if blocked:
            print(f"Skipping {len(blocked)} companies on the manual-check list (sheet '{'Not Auto-Tracked'}')",
                  flush=True)
        if n_skipped:
            print(f"Skipping {n_skipped} companies on your skip list (preferences.yaml)", flush=True)
        print(f"Companies to check: {len(companies)}", flush=True)

    scraping = prefs.get("scraping", {}) or {}
    timeout = int(scraping.get("request_timeout_seconds", 25))
    ua = scraping.get("user_agent", "job-discovery-agent/1.0")
    max_jobs = int(scraping.get("max_jobs_per_company", 500))
    generic_cap = scraping.get("generic_detail_cap", 30)
    try:
        generic_cap = int(generic_cap) if generic_cap is not None else None
    except (TypeError, ValueError):
        generic_cap = 30
    # Sheet visibility verdicts to skip (e.g. manually confirmed bot-blocked pages)
    skip_vis = set(scraping.get("skip_visibility", ["Blocked/unreachable"]) or [])
    filtering = prefs.get("filtering", {}) or {}
    keep_amb = bool(filtering.get("keep_ambiguous_locations", True))
    matching = prefs.get("matching", {}) or {}
    sem_thr = float(matching.get("semantic_threshold", 0.15))
    embedder = Embedder(matching.get("embedding_model", "all-MiniLM-L6-v2"))
    # OpenRouter LLM (active only when OPENROUTER_API_KEY is set; otherwise silent fallback)
    llm = OpenRouterLLM.from_prefs(prefs)
    llm_cfg = (prefs.get("llm") or {})
    llm_adjudicate = bool(llm_cfg.get("adjudicate_roles", True))
    # Summaries removed from the digest by default -> skip explanation calls entirely
    include_expl = bool((prefs.get("notification") or {}).get("include_explanations", False))
    llm_explain_levels = llm_cfg.get("explain_match_levels", ["HIGH", "MEDIUM"]) if include_expl else []
    llm_min_score = float(matching.get("llm_min_score", 0.08))
    # Persistent verdict cache + RAG-similar reuse (pay once per unique job, ever)
    verdict_cache = None
    try:
        from src.matching.llm import VerdictCache

        verdict_cache = VerdictCache(
            conn, embedder,
            threshold=float(matching.get("similar_reuse_threshold", 0.93)),
            enabled=bool(matching.get("similar_reuse_enabled", True)))
    except Exception:
        verdict_cache = None

    # Countries to query on big boards (Amazon / Eightfold): home country first.
    from src.matching.geo import country_names as _cnames, parse_prefs
    from src.matching.scoring import home_country

    _pp = parse_prefs(prefs.get("locations", []))
    _home = home_country(prefs)
    target_countries = ([_home] if _home else []) + sorted((_pp.countries | _pp.city_countries) - {_home})
    target_country_names = [_cnames([c]) for c in target_countries]

    def _title_ok(title: str) -> bool:
        return classify_title(title)[0] != "reject"

    loc_rank_cache: dict[tuple[str, str], int] = {}

    def _location_rank(location: str, title: str) -> int:
        """0 = preferred, 1 = unclear, 2 = outside the preferences."""
        key = (location or "", title or "")
        if key not in loc_rank_cache:
            status, _ = location_status(location, prefs.get("locations", []), keep_amb, title=title)
            loc_rank_cache[key] = {"match": 0, "ambiguous": 1}.get(status, 2)
        return loc_rank_cache[key]

    ctx = {"prefs": prefs, "keep_amb": keep_amb, "sem_thr": sem_thr, "llm": llm,
           "llm_adjudicate": llm_adjudicate, "llm_min_score": llm_min_score,
           "verdict_cache": verdict_cache, "embedder": embedder, "profile": profile,
           "llm_explain_levels": llm_explain_levels}
    processed_ids: list[int] = []
    stats: dict[str, Any] = {"companies_checked": 0, "jobs_discovered": 0, "new_jobs": 0,
                             "relevant": 0, "skipped": 0, "non_job_filtered": 0,
                             "location_rejected": 0, "role_rejected": 0,
                             "date": date.today().isoformat()}
    scored_all: list[dict] = []
    company_reports: list[dict] = []

    for comp in companies:
        cid = repo.upsert_company(comp)
        run_id = repo.start_run(cid)
        stats["companies_checked"] += 1
        # 'Blocked/unreachable' refers to the marketing page; a known ATS board still works
        if comp.visibility in skip_vis and not has_reliable_source(comp.name, comp.career_url):
            repo.finish_run(run_id, status="skipped",
                            error=f"sheet visibility: {comp.visibility}")
            repo.update_company_check(cid, comp.career_url, "skipped")
            stats["skipped"] += 1
            company_reports.append({"company": comp.name, "status": "skipped",
                                    "error": comp.visibility})
            if verbose:
                print(f"[{stats['companies_checked']}] {comp.name}: skipped ({comp.visibility})", flush=True)
            continue
        try:
            disc = discover_career_page(comp.name, comp.career_url,
                                        timeout=int((prefs.get("discovery") or {}).get("request_timeout_seconds", 20)),
                                        user_agent=ua)
            career_url = disc.career_url
            platform = disc.platform if disc.platform != "unknown" else "generic"
            if not career_url:
                repo.finish_run(run_id, status="failed", error=disc.error or "no career url")
                repo.update_company_check(cid, None, "failed")
                company_reports.append({"company": comp.name, "status": "failed", "error": disc.error})
                continue
            outcome = scrape_company(comp.name, career_url, platform, disc.board,
                                     timeout, ua, max_jobs, generic_cap,
                                     countries=target_countries, country_names=target_country_names,
                                     title_filter=_title_ok, location_rank=_location_rank,
                                     described=repo.described_job_ids(cid))
            sync = repo.sync_jobs(cid, outcome.jobs,
                                  complete=not outcome.error and not outcome.truncated)
            repo.update_company_check(cid, career_url, "ok" if not outcome.error else "partial")
            repo.finish_run(run_id, jobs_found=sync["found"], new_jobs=sync["new"],
                            updated_jobs=sync["updated"], expired_jobs=sync["expired"],
                            status="ok" if not outcome.error else "partial", error=outcome.error)
            stats["jobs_discovered"] += sync["found"]
            stats["new_jobs"] += sync["new"]
            company_reports.append({"company": comp.name, "status": "ok", "platform": platform,
                                    "url": career_url, **sync, "error": outcome.error})

            # Filter + score only the fresh jobs (NEW/UPDATED) to keep the digest focused
            fresh = repo.get_new_jobs(cid)
            for row in fresh:
                sc = evaluate_job(row, ctx, stats)
                if sc is None:
                    continue
                repo.save_match(row["id"], sc)
                scored_all.append({**row, **sc})
            processed_ids.extend(r["id"] for r in fresh)
        except Exception as e:  # never let one company kill the run
            try:
                repo.finish_run(run_id, status="failed", error=str(e))
                repo.update_company_check(cid, None, "failed")
            except Exception:
                pass
            company_reports.append({"company": comp.name, "status": "failed", "error": str(e)})
        if verbose:
            print(f"[{stats['companies_checked']}] {comp.name}: done", flush=True)

    dropped = repo.drop_duplicate_matches()
    scored_all = [j for j in scored_all if j["id"] not in dropped]
    email_cfg = _email_cfg(prefs)
    email_result = run_email_agent(scored_all, stats, email_cfg, repo)
    stats["relevant"] = email_result.get("jobs_included", 0)
    stats["llm_backend"] = llm.model if llm.available else "disabled (no OPENROUTER_API_KEY)"
    stats["llm_calls"] = llm.calls_made
    if verdict_cache is not None:
        stats["llm_cache_hits"] = (verdict_cache.hits_exact, verdict_cache.hits_similar)
    # NEW/UPDATED -> ACTIVE once included in a digest run (even if email disabled,
    # so the next run only surfaces truly new items)
    try:
        # every fresh job has now been judged (kept or filtered) -> ACTIVE, so filtered
        # jobs are not re-evaluated (and re-surfaced as NEW) on every run
        repo.mark_notified(processed_ids)
    except Exception:
        pass

    if save_digest:
        out = Path("output")
        out.mkdir(exist_ok=True, parents=True)
        (out / "last_digest.html").write_text(email_result.get("html", ""), encoding="utf-8")
        (out / "last_digest.txt").write_text(email_result.get("text", ""), encoding="utf-8")

    conn.close()
    return {"stats": stats, "companies": company_reports, "matches": scored_all, "email": email_result}
