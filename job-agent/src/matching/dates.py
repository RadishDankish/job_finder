"""One date format for ten job boards: epoch seconds/ms, "Posted 5 Days Ago", "December 22, 2026"."""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta, timezone


def parse_posted(raw, anchor: date | None = None) -> str | None:
    """-> 'YYYY-MM-DD' or None. anchor = the day the text was read (for "N Days Ago")."""
    s = re.sub(r"\s+", " ", str(raw or "")).strip()
    if not s:
        return None
    if m := re.match(r"(\d{4}-\d\d-\d\d)(?!\d)", s):
        return m.group(1)
    if re.fullmatch(r"\d{10}|\d{13}", s):
        return datetime.fromtimestamp(int(s[:10]), timezone.utc).date().isoformat()
    anchor = anchor or date.today()
    low = s.lower()
    if "today" in low or "just posted" in low:
        return anchor.isoformat()
    if "yesterday" in low:
        return (anchor - timedelta(days=1)).isoformat()
    if m := re.search(r"(\d+)\+? days? ago", low):
        return (anchor - timedelta(days=int(m.group(1)))).isoformat()
    for fmt in ("%B %d, %Y", "%b %d, %Y", "%d %B %Y", "%d %b %Y"):
        try:
            return datetime.strptime(s, fmt).date().isoformat()
        except ValueError:
            pass
    return None


def age_days(day: str | None, today: date | None = None) -> int | None:
    try:
        return max(0, ((today or date.today()) - date.fromisoformat(str(day)[:10])).days)
    except ValueError:
        return None
