"""Move companies the agent cannot read out of the salary-band sheets into 'Not Auto-Tracked'.

"Cannot read" = the latest scrape found 0 jobs AND the company has no supported job board
(Greenhouse / Lever / Ashby / SmartRecruiters / Workday / Workable / Eightfold / Jibe / Oracle /
Amazon). Companies with a working board that simply has no openings right now stay put.

- Rows are removed from '60+ LPA', '30-60 LPA', '20-30 LPA' (formatting kept, S.No renumbered).
- They are copied, with every column, into a new sheet 'Not Auto-Tracked' plus: the band they came
  from, why they are not tracked, and what to do.
- 'Companies to Apply' (the master list the scraper runs on) is NOT changed, so a company that
  later moves to a readable job board is picked up automatically.
- 'Summary' counts are recomputed.

Safe to re-run: companies already in 'Not Auto-Tracked' are refreshed, and a company that has
become readable is moved back to its band.
Run:  python scripts/move_unreadable.py            (writes data/companies.xlsx; makes a .bak copy)
      python scripts/move_unreadable.py --dry-run  (only prints what would move)
"""
from __future__ import annotations

import shutil
import sqlite3
import sys
from copy import copy
from datetime import date
from pathlib import Path

import openpyxl
from openpyxl.styles import Font, PatternFill

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from src.agents.career_discovery import ATS_URL_MARKERS, has_reliable_source  # noqa: E402

EMPTY_BOARD = "Board works but has no openings right now"


def classify(name: str, status: str, url: str, error: str) -> tuple[str, str]:
    u = (url or "").lower()
    e = (error or "").lower()
    if status == "ok":
        return EMPTY_BOARD, "Nothing to do - it will show up when they post jobs."
    if "google.com/search" in u or "indeed.com" in u or not u:
        return "No careers link in the sheet", "Find the careers page and follow the HOW TO steps."
    if any(m in u for m in ATS_URL_MARKERS):
        if "not found" in e or "422" in e or "400" in e or "404" in e:
            return "Job-board link in the sheet is wrong/outdated", "Click a job on their site and paste the new board link (HOW TO step 2)."
        return "Job board temporarily failed", "Usually fixes itself on the next run."
    if "404" in e or "connection" in e or "max retries" in e or "aborted" in e:
        return "Careers link is broken or the site blocks bots", "Open their site, click a job, paste the board link if it is one of the supported ones."
    if any(x in u for x in ("keka.com", "darwinbox", "kula.ai", "zohorecruit", "freshteam")):
        return "Uses an HR system with no public feed", "Check manually."
    if "403" in e or "406" in e:
        return "Site blocks automated access", "Click a job on their site: if the link is a supported board, paste it; otherwise check manually."
    return "Custom careers site (jobs load with JavaScript)", "Click a job: if the link is a supported board, paste it; otherwise check manually."


XLSX = ROOT / "data" / "companies.xlsx"
BANDS = ["60+ LPA", "30-60 LPA", "20-30 LPA"]
NEW_SHEET = "Not Auto-Tracked"
EXTRA = ["Moved From Band", "Why Not Auto-Tracked", "What To Do", "Last Checked"]


def latest_runs() -> dict[str, tuple]:
    conn = sqlite3.connect(ROOT / "data" / "jobs.db")
    rows = conn.execute(
        """SELECT LOWER(c.name), sr.status, COALESCE(sr.jobs_found, 0), COALESCE(c.career_url, ''),
                  COALESCE(sr.error, ''), sr.started_at
           FROM scrape_runs sr JOIN companies c ON c.id = sr.company_id
           WHERE sr.id IN (SELECT MAX(id) FROM scrape_runs GROUP BY company_id)""").fetchall()
    conn.close()
    return {r[0]: r[1:] for r in rows}


def is_unreadable(name: str, sheet_url: str, run) -> bool:
    if run is None:
        return False  # never checked: leave it alone
    status, found, db_url, _, _ = run
    if found > 0:
        return False
    # readable = a supported job board that actually answered (it may just have no openings)
    return not (has_reliable_source(name, sheet_url or db_url) and status == "ok")


def main(dry_run: bool = False) -> None:
    runs = latest_runs()
    wb = openpyxl.load_workbook(XLSX)
    header = [c.value for c in wb[BANDS[0]][1]]
    name_col = header.index("Company") + 1
    url_col = header.index("Careers Page") + 1

    # existing 'Not Auto-Tracked' rows (re-run support)
    parked: dict[str, tuple[str, list]] = {}
    if NEW_SHEET in wb.sheetnames:
        ws_old = wb[NEW_SHEET]
        hdr = [c.value for c in ws_old[1]]
        for row in ws_old.iter_rows(min_row=2, values_only=True):
            if row and row[name_col - 1]:
                parked[str(row[name_col - 1]).strip().lower()] = (row[hdr.index("Moved From Band")], list(row[:len(header)]))
        del wb[NEW_SHEET]

    moving: list[tuple[str, list, list]] = []   # (band, values, styles-source cells)
    for band in BANDS:
        ws = wb[band]
        for r in range(ws.max_row, 1, -1):
            name = ws.cell(r, name_col).value
            if not name:
                continue
            key = str(name).strip().lower()
            run = runs.get(key)
            if is_unreadable(str(name), str(ws.cell(r, url_col).value or ""), run):
                cells = [ws.cell(r, c) for c in range(1, len(header) + 1)]
                moving.append((band, [c.value for c in cells], [copy(c._style) for c in cells]))
                if not dry_run:
                    ws.delete_rows(r)
    # parked companies that became readable go back to their band
    restored = []
    for key, (band, values) in parked.items():
        run = runs.get(key)
        name = values[name_col - 1]
        if band in BANDS and not is_unreadable(str(name), str(values[url_col - 1] or ""), run):
            restored.append((band, values))
        elif not any(str(m[1][name_col - 1]).strip().lower() == key for m in moving):
            moving.append((band, values, None))

    print(f"moving {len(moving)} companies to '{NEW_SHEET}', restoring {len(restored)}")
    for band, values, _ in sorted(moving, key=lambda m: (BANDS.index(m[0]) if m[0] in BANDS else 9, str(m[1][name_col - 1]).lower())):
        print(f"  {band:10} {values[name_col - 1]}")
    if dry_run:
        return

    for band, values in restored:
        wb[band].append(values)

    # renumber S.No in every band
    for band in BANDS:
        ws = wb[band]
        n = 0
        for r in range(2, ws.max_row + 1):
            if ws.cell(r, name_col).value:
                n += 1
                ws.cell(r, 1).value = n

    # build the new sheet right after the bands
    ws_new = wb.create_sheet(NEW_SHEET, index=wb.sheetnames.index(BANDS[-1]) + 1)
    ws_new.append(header + EXTRA)
    head_font = copy(wb[BANDS[0]].cell(1, 1).font)
    for c in ws_new[1]:
        c.font = Font(bold=True) if not head_font or not head_font.b else head_font
        c.fill = PatternFill("solid", fgColor="FFF2CC")
    order = {b: i for i, b in enumerate(BANDS)}
    for i, (band, values, styles) in enumerate(sorted(moving, key=lambda m: (order.get(m[0], 9), str(m[1][name_col - 1]).lower())), start=1):
        key = str(values[name_col - 1]).strip().lower()
        run = runs.get(key)
        status, _, db_url, err, started = run if run else ("", 0, "", "", "")
        problem, action = classify(values[name_col - 1], status, str(values[url_col - 1] or db_url), err)
        row = list(values)
        row[0] = i
        ws_new.append(row + [band, problem, action, (started or "")[:10]])
        if styles:
            for col, st in enumerate(styles, start=1):
                ws_new.cell(ws_new.max_row, col)._style = copy(st)
    for letter, dim in wb[BANDS[0]].column_dimensions.items():
        ws_new.column_dimensions[letter].width = dim.width
    from openpyxl.utils import get_column_letter
    for j, w in enumerate([14, 48, 60, 13], start=len(header) + 1):
        ws_new.column_dimensions[get_column_letter(j)].width = w
    ws_new.freeze_panes = "C2"
    ws_new.auto_filter.ref = ws_new.dimensions

    # Summary: recompute from the sheets as they are now
    ws_s = wb["Summary"]
    ctc_col = header.index("Approx CTC (LPA)") + 1
    stats = []
    for band in BANDS:
        vals = []
        cnt = 0
        for r in range(2, wb[band].max_row + 1):
            if wb[band].cell(r, name_col).value:
                cnt += 1
                try:
                    vals.append(float(wb[band].cell(r, ctc_col).value))
                except (TypeError, ValueError):
                    pass
        stats.append((band, cnt, round(sum(vals) / len(vals), 1) if vals else None))
    parked_n = ws_new.max_row - 1
    for row in ws_s.iter_rows(min_row=4, max_row=ws_s.max_row):
        for c in row:
            c.value = None
    ws_s["A1"] = f"Companies by fresher CTC band (India, >=20 LPA) - updated {date.today().isoformat()}"
    for i, (band, cnt, avg) in enumerate(stats, start=4):
        ws_s.cell(i, 1).value, ws_s.cell(i, 2).value, ws_s.cell(i, 3).value = band, cnt, avg
    total = sum(s[1] for s in stats)
    ws_s.cell(7, 1).value, ws_s.cell(7, 2).value = "TOTAL (auto-tracked)", total
    ws_s.cell(9, 1).value, ws_s.cell(9, 2).value = NEW_SHEET, parked_n
    ws_s.cell(10, 1).value = ("Not Auto-Tracked = the job agent cannot read these companies' careers sites "
                             "(no supported job board). Check them by hand; they stay in 'Companies to Apply' "
                             "so the agent picks them up automatically if they move to a readable job board.")

    backup = XLSX.with_name(f"companies.xlsx.bak-{date.today().isoformat()}")
    if not backup.exists():
        shutil.copy2(XLSX, backup)
    wb.save(XLSX)
    print(f"saved {XLSX} (backup: {backup.name})")
    for band, cnt, avg in stats:
        print(f"  {band}: {cnt} companies, avg {avg} LPA")
    print(f"  {NEW_SHEET}: {parked_n}")


if __name__ == "__main__":
    main(dry_run="--dry-run" in sys.argv)
