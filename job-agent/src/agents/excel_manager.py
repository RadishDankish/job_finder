"""Read companies from the user's Excel file.

Supports two layouts:
1. Spec layout: columns Company | Career URL | Priority | Locations
2. Provided file layout: S.No | Company | Approx CTC (LPA) | Careers Page | LinkedIn Page | ...
"""
from __future__ import annotations

from pathlib import Path

import pandas as pd

from src.models import Company

COLUMN_ALIASES = {
    "company": "Company",
    "career url": "Career URL",
    "careers page": "Career URL",
    "career page": "Career URL",
    "priority": "Priority",
    "locations": "Locations",
    "location": "Locations",
}


def _normalize_columns(df: pd.DataFrame) -> pd.DataFrame:
    mapping = {}
    for col in df.columns:
        key = str(col).strip().lower()
        mapping[col] = COLUMN_ALIASES.get(key, str(col).strip())
    return df.rename(columns=mapping)


def read_companies_excel(path: str | Path, sheet: str | None = None) -> list[Company]:
    path = Path(path)
    if not path.exists():
        raise FileNotFoundError(f"Excel file not found: {path}")
    xls = pd.ExcelFile(path, engine="openpyxl")
    sheet_name = sheet or ("Companies to Apply" if "Companies to Apply" in xls.sheet_names else xls.sheet_names[0])
    df = pd.read_excel(xls, sheet_name=sheet_name)
    df = _normalize_columns(df)
    for col in ("Company", "Career URL", "Priority", "Locations"):
        if col not in df.columns:
            df[col] = None
    # manual link-health column ('Jobs Visible? ...') — name varies, match loosely
    vis_col = next((c for c in df.columns if "jobs visible" in str(c).strip().lower()), None)
    companies: list[Company] = []
    for _, row in df.iterrows():
        name = row.get("Company")
        if name is None or (isinstance(name, float) and pd.isna(name)):
            continue
        name = str(name).strip()
        if not name:
            continue
        url = row.get("Career URL")
        if url is not None and isinstance(url, float) and pd.isna(url):
            url = None
        url = str(url).strip() if url else None
        prio = row.get("Priority")
        if prio is None or (isinstance(prio, float) and pd.isna(prio)):
            prio = "Medium"
        loc = row.get("Locations")
        if loc is not None and isinstance(loc, float) and pd.isna(loc):
            loc = None
        vis = row.get(vis_col) if vis_col else None
        if vis is not None and isinstance(vis, float) and pd.isna(vis):
            vis = None
        companies.append(
            Company.from_excel_row(
                {"Company": name, "Career URL": url or "", "Priority": str(prio), "Locations": str(loc) if loc else None,
                 "Visibility": str(vis).strip() if vis else ""}
            )
        )
    return companies


MANUAL_SHEET = "Not Auto-Tracked"


def read_manual_check_list(path: str | Path) -> dict[str, str]:
    """{company name (lowercase): careers link} from the 'Not Auto-Tracked' sheet.

    These companies have no job board the agent can read; the pipeline skips them
    (block list) unless a supported job-board link is pasted for them.
    """
    path = Path(path)
    if not path.exists():
        return {}
    try:
        xls = pd.ExcelFile(path, engine="openpyxl")
        if MANUAL_SHEET not in xls.sheet_names:
            return {}
        df = _normalize_columns(pd.read_excel(xls, sheet_name=MANUAL_SHEET))
    except Exception:
        return {}
    out: dict[str, str] = {}
    for _, row in df.iterrows():
        name = row.get("Company")
        if name is None or (isinstance(name, float) and pd.isna(name)) or not str(name).strip():
            continue
        url = row.get("Career URL")
        url = "" if url is None or (isinstance(url, float) and pd.isna(url)) else str(url).strip()
        out[str(name).strip().lower()] = url
    return out
