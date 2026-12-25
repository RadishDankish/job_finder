"""SMTP email digest (HTML + plain-text fallback). Credentials via env/.env only."""
from __future__ import annotations

import os
import smtplib
import traceback
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from html import escape


def build_digest(jobs: list[dict], stats: dict, include_explanations: bool = False) -> tuple[str, str, str]:
    """Minimal digest: title + company + location + level + apply link.

    Summaries/skill lists are off by default (include_explanations=True restores
    the old verbose format).
    """
    n = len(jobs)
    date = stats.get("date", "")
    subject = f"{n} New Job Matches" + (f" — {date}" if date else "")
    text_lines = [subject, "", f"Companies checked: {stats.get('companies_checked', '?')}  |  "
                   f"Jobs discovered: {stats.get('jobs_discovered', '?')}  |  "
                   f"New: {stats.get('new_jobs', '?')}  |  Relevant: {stats.get('relevant', n)}", ""]
    html_parts = [f"<h2>{escape(subject)}</h2>",
                  f"<p>Companies checked: {stats.get('companies_checked','?')} | "
                  f"Jobs discovered: {stats.get('jobs_discovered','?')} | "
                  f"New: {stats.get('new_jobs','?')} | Relevant: {stats.get('relevant', n)}</p>",
                  "<ul>"]
    for i, j in enumerate(jobs, 1):
        title = j.get("title", "Untitled")
        company = j.get("company_name") or j.get("company", "")
        loc = j.get("location", "")
        url = j.get("canonical_url") or j.get("url", "#")
        level = j.get("match_level", "")
        text_lines += [f"{i}. {title} — {company} ({loc}) [{level}]",
                       f"   Apply: {url}", ""]
        html_parts.append(
            f"<li><b>{escape(str(title))}</b> — {escape(str(company))}"
            f" ({escape(str(loc))}) [{escape(str(level))}] "
            f"<a href='{escape(str(url))}'>Apply</a></li>")
        if include_explanations:
            expl = (j.get("match_explanation") or "").replace("\n", "<br>")
            matched = _as_list(j.get("matched_skills", []))
            missing = _as_list(j.get("missing_skills", []))
            text_lines += [f"   Matched: {', '.join(matched) if matched else '-'}",
                           f"   Missing: {', '.join(missing) if missing else '-'}",
                           f"   {j.get('match_explanation', '')}", ""]
            html_parts.append(
                f"<p>Matched: {escape(', '.join(matched) if matched else '-')} <br>"
                f"Missing: {escape(', '.join(missing) if missing else '-')}</p>"
                f"<p>{expl}</p>")
    html_parts.append("</ul>")
    return subject, "\n".join(text_lines), "".join(html_parts)


def _as_list(v) -> list:
    if isinstance(v, list):
        return [str(x) for x in v]
    if isinstance(v, str):
        import json as _json
        try:
            parsed = _json.loads(v)
            return [str(x) for x in parsed] if isinstance(parsed, list) else [v]
        except Exception:
            return [v] if v else []
    return []


def send_failure_email(error: Exception, cfg: dict) -> dict:
    """Notify that a scheduled run crashed. Never raises; returns status dict."""
    recipient = cfg.get("recipient") or os.getenv("SMTP_RECIPIENT", "")
    sender = cfg.get("sender") or os.getenv("SMTP_SENDER", "") or cfg.get("username", "")
    if not cfg.get("enabled", False) or not recipient:
        return {"status": "skipped", "reason": "email disabled or no recipient"}
    body = (f"The job agent run crashed before finishing.\n\n"
            f"{type(error).__name__}: {error}\n\n"
            f"{traceback.format_exc()[-3000:]}")
    msg = MIMEText(body, "plain", "utf-8")
    msg["Subject"] = f"{cfg.get('subject_prefix', 'New Job Matches')}: RUN FAILED"
    msg["From"] = sender
    msg["To"] = recipient
    try:
        with smtplib.SMTP(cfg.get("smtp_host", "smtp.gmail.com"), int(cfg.get("smtp_port", 587))) as s:
            if cfg.get("use_tls", True):
                s.starttls()
            if cfg.get("username"):
                s.login(cfg["username"], cfg.get("password", ""))
            s.sendmail(sender, [recipient], msg.as_string())
        return {"status": "sent"}
    except Exception as e:
        return {"status": "failed", "reason": str(e)}


def send_digest(jobs: list[dict], stats: dict, cfg: dict) -> dict:
    """cfg: {enabled, smtp_host, smtp_port, use_tls, sender, recipient, username, password,
             include_explanations}"""
    subject, text, html = build_digest(jobs, stats, bool(cfg.get("include_explanations", False)))
    recipient = cfg.get("recipient") or os.getenv("SMTP_RECIPIENT", "")
    sender = cfg.get("sender") or os.getenv("SMTP_SENDER", "") or cfg.get("username", "")
    if not cfg.get("enabled", False):
        return {"status": "skipped", "reason": "email.enabled=false", "subject": subject,
                "text": text, "html": html}
    if not recipient:
        return {"status": "skipped", "reason": "no recipient configured", "subject": subject,
                "text": text, "html": html}
    msg = MIMEMultipart("alternative")
    msg["Subject"] = f"{cfg.get('subject_prefix', 'New Job Matches')}: {subject}"
    msg["From"] = sender
    msg["To"] = recipient
    msg.attach(MIMEText(text, "plain", "utf-8"))
    msg.attach(MIMEText(html, "html", "utf-8"))
    try:
        with smtplib.SMTP(cfg.get("smtp_host", "smtp.gmail.com"), int(cfg.get("smtp_port", 587))) as s:
            if cfg.get("use_tls", True):
                s.starttls()
            if cfg.get("username"):
                s.login(cfg["username"], cfg.get("password", ""))
            s.sendmail(sender, [recipient], msg.as_string())
        return {"status": "sent", "subject": subject}
    except Exception as e:
        # Never crash the pipeline on email failure; also dump the digest to output/
        try:
            from pathlib import Path

            out = Path("output") / "last_digest.html"
            out.parent.mkdir(exist_ok=True, parents=True)
            out.write_text(html, encoding="utf-8")
        except Exception:
            pass
        return {"status": "failed", "reason": str(e), "subject": subject, "text": text, "html": html}
