"""CLI entry point.

Test with a few companies only (per request — never the full 243 by default):

    python -m src.main --test --companies Coinbase Stripe Twilio
    python -m src.main --test --max-companies 3
    python -m src.main --excel ..\\..\\companies_15lpa_plus.xlsx --companies Coinbase --max-companies 1
    python -m src.main --eval
"""
from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from dotenv import load_dotenv  # noqa: E402

load_dotenv(ROOT / ".env")
load_dotenv(Path.cwd() / ".env")


def _default_excel() -> Path:
    for cand in [ROOT / "data" / "companies.xlsx",
                 ROOT / "data" / "companies_merged_by_ctc.xlsx",
                 Path.cwd() / "companies_15lpa_plus.xlsx",
                 Path(__file__).resolve().parents[2] / "companies_15lpa_plus.xlsx"]:
        if cand.exists():
            return cand
    return ROOT / "data" / "companies.xlsx"


def _default_resume() -> str | None:
    cand = ROOT / "data" / "resume.pdf"
    return str(cand) if cand.exists() else None


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="Autonomous job discovery agent")
    p.add_argument("--excel", default=str(_default_excel()))
    p.add_argument("--sheet", default="Companies to Apply",
                   help="Excel sheet to read (e.g. '60+ LPA', '30-60 LPA', '20-30 LPA')")
    p.add_argument("--prefs", default=str(ROOT / "config" / "preferences.yaml"))
    p.add_argument("--db", default=str(ROOT / "data" / "jobs.db"))
    p.add_argument("--resume", default=_default_resume(), help="Path to resume.pdf (optional)")
    p.add_argument("--companies", nargs="*", default=None, help="Only run these companies")
    p.add_argument("--max-companies", type=int, default=None)
    p.add_argument("--skip", type=int, default=0, help="Skip first N companies (resume a band)")
    p.add_argument("--test", action="store_true",
                   help="Test mode: max 3 companies (Coinbase, Stripe, Twilio defaults)")
    p.add_argument("--eval", action="store_true", help="Run judge evaluation and exit")
    p.add_argument("--rescore", action="store_true",
                   help="Re-apply current location/role/scoring rules to every stored active job "
                        "(no scraping) and exit")
    p.add_argument("--rescore-llm", action="store_true",
                   help="With --rescore: also let the LLM adjudicate unclear titles")
    p.add_argument("--quiet", action="store_true")
    return p


LOCK = ROOT / "data" / ".agent.lock"


def _write_lock() -> None:
    """pid file so the website can tell a scrape is already running (and not start a second one)."""
    import atexit

    try:
        LOCK.write_text(str(os.getpid()))
        atexit.register(lambda: LOCK.unlink(missing_ok=True))
    except OSError:
        pass


def main(argv=None) -> int:
    # Windows consoles (cp1252) crash on unicode titles — never let printing kill a run.
    try:
        sys.stdout.reconfigure(errors="replace")
        sys.stderr.reconfigure(errors="replace")
    except Exception:
        pass
    args = build_parser().parse_args(argv)
    if args.rescore:
        from src.pipeline.workflow import rescore_all

        rescore_all(prefs_path=args.prefs, db_path=args.db, resume_path=args.resume,
                    use_llm=args.rescore_llm, verbose=True)
        return 0
    if not args.eval:
        _write_lock()
    if args.eval:
        from src.agents.judge import evaluate
        from src.matching.location import location_matches
        from src.matching.roles import role_decision
        import yaml

        prefs = yaml.safe_load(open(args.prefs, encoding="utf-8")) or {}
        ds = ROOT / "data" / "evaluation_dataset.csv"

        def predict(row):
            loc_ok, _ = location_matches(row.get("location", ""), prefs.get("locations", []), True)
            if not loc_ok:
                return False
            rd = role_decision(row.get("title", ""), None, row.get("description", ""),
                               prefs.get("roles", []), 0.15)
            return rd["keep"]

        res = evaluate(predict, ds)
        print(f"n={res['n']} P={res['precision']} R={res['recall']} F1={res['f1']} "
              f"TP={res['tp']} FP={res['fp']} TN={res['tn']} FN={res['fn']}")
        return 0

    if args.test and not args.companies and not args.max_companies:
        args.companies = ["Coinbase", "Stripe", "Twilio"]
        args.max_companies = 3
    if args.test and args.max_companies is None:
        args.max_companies = 3

    from src.pipeline.workflow import run_pipeline

    try:
        out = run_pipeline(excel=args.excel, prefs_path=args.prefs, db_path=args.db,
                           resume_path=args.resume, company_filter=args.companies,
                           max_companies=args.max_companies, sheet=args.sheet,
                           skip=args.skip, verbose=not args.quiet)
    except Exception as e:
        print(f"RUN FAILED: {type(e).__name__}: {e}")
        try:
            import yaml as _yaml

            from src.notifications.email import send_failure_email

            prefs = _yaml.safe_load(open(args.prefs, encoding="utf-8")) or {}
            ecfg = (prefs.get("email") or {})
            import os as _os

            res = send_failure_email(e, {
                "enabled": bool(ecfg.get("enabled", False) or _os.getenv("EMAIL_ENABLED", "").lower() == "true"),
                "smtp_host": ecfg.get("smtp_host") or _os.getenv("SMTP_HOST", "smtp.gmail.com"),
                "smtp_port": int(ecfg.get("smtp_port") or _os.getenv("SMTP_PORT", "587")),
                "use_tls": bool(ecfg.get("use_tls", True)),
                "sender": ecfg.get("sender") or _os.getenv("SMTP_SENDER", "") or _os.getenv("SMTP_USER", ""),
                "recipient": ecfg.get("recipient") or _os.getenv("SMTP_RECIPIENT", ""),
                "username": _os.getenv("SMTP_USER", ""),
                "password": _os.getenv("SMTP_PASSWORD", ""),
                "subject_prefix": ecfg.get("subject_prefix", "New Job Matches"),
            })
            print(f"Failure email: {res.get('status')}")
        except Exception as mail_e:
            print(f"(could not send failure email: {mail_e})")
        return 1
    s = out["stats"]
    print(f"\nCompanies checked: {s['companies_checked']} | discovered: {s['jobs_discovered']} | "
          f"new: {s['new_jobs']} | relevant: {s['relevant']} | llm: {s.get('llm_backend')} "
          f"(calls={s.get('llm_calls', 0)})")
    for m in out["matches"][:20]:
        print(f" - [{m.get('match_level')}] {m.get('title')} @ {m.get('company_name')} "
              f"({m.get('location')}) score={m.get('skill_match')}")
    failed = [c for c in out["companies"] if c.get("status") == "failed"]
    for c in failed:
        print(f" ! FAILED {c.get('company')}: {c.get('error')}")
    print(f"Email: {out['email'].get('status')} ({out['email'].get('reason', '')})")
    print("Digest: output/last_digest.html")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
