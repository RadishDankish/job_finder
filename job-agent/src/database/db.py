"""SQLite connection helper."""
from __future__ import annotations

import sqlite3
from pathlib import Path

from .schema import SCHEMA_SQL


def connect(db_path: str | Path) -> sqlite3.Connection:
    db_path = Path(db_path)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.executescript(SCHEMA_SQL)
    _migrate(conn)
    conn.commit()
    return conn


# Columns added after the first release; existing databases get them via ALTER TABLE.
_ADDED_COLUMNS = {
    "job_matches": [("fit_score", "REAL DEFAULT 0"), ("role_tier", "TEXT"),
                    ("location_status", "TEXT"), ("location_reason", "TEXT")],
}


def _migrate(conn: sqlite3.Connection) -> None:
    for table, cols in _ADDED_COLUMNS.items():
        have = {r[1] for r in conn.execute(f"PRAGMA table_info({table})")}
        for name, decl in cols:
            if name not in have:
                conn.execute(f"ALTER TABLE {table} ADD COLUMN {name} {decl}")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_job_matches_job ON job_matches(job_id)")
