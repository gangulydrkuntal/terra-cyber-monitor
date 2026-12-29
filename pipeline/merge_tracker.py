"""Add the publisher agent's daily files to the data, just before the site is built.

    python3 pipeline/merge_tracker.py data/tracker

The folder holds up to three files, taken from the `tracker-data` branch by deploy.yml:
  verified.csv        rows as in data/attacks.csv that are new or changed since the log on main;
                      a row marked Withdrawn takes that incident out again
  same-incident.csv   more pairs for data/same-incident.csv
  geocode-cache.csv   more places for data/geocode-cache.csv
They are data only and are checked here as untrusted input: anything unexpected stops the build, so the
site keeps the version it has. The files in data/ are changed in the working copy, never committed.
"""
import csv, re, sys
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PUBLISH = {"Confirmed", "Partly confirmed"}
WITHDRAWN = "Withdrawn"
MAX_ROWS, MAX_TEXT, MAX_LINKS = 20000, 400, 4000
MAX_WITHDRAWN = 0.1  # of the log: more than this looks like a broken export, not like corrections
LINK = re.compile(r"https?://[^\s<>\"'|]+")
ODD = re.compile(r"[<>\x00-\x1f\x7f]")

class Bad(ValueError): pass

def read(path):
    with open(path, newline="", encoding="utf-8") as f:
        rd = csv.DictReader(f, strict=True)
        rows = list(rd)
    if len(rows) > MAX_ROWS: raise Bad(f"{path.name}: {len(rows)} rows")
    for i, r in enumerate(rows, 2):
        if None in r or None in r.values(): raise Bad(f"{path.name} row {i}: wrong number of cells")
    return list(rd.fieldnames or []), rows

def write(path, cols, rows):
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, cols, lineterminator="\n"); w.writeheader(); w.writerows(rows)

def same_columns(name, cols, want):
    if cols != want: raise Bad(f"{name}: columns are {cols}, expected {want}")

def key(r): return r["Record"], r["Victim"]

def check_row(r, today):
    for c, v in r.items():
        if ODD.search(v): raise Bad(f"{c} holds a character that is not allowed")
        if len(v) > (MAX_LINKS if c == "Primary sources" else MAX_TEXT): raise Bad(f"{c} is too long")
    for c in ("Reported date", "Victim", "Country", "Region", "Incident type", "What happened", "Record"):
        if not r[c].strip(): raise Bad(f"{c} is empty")
    if r["Verification"] not in PUBLISH | {WITHDRAWN}: raise Bad(f"status {r['Verification']!r} is not for publishing")
    if not re.fullmatch(r"\d{4}-\d\d-\d\d", r["Reported date"]): raise Bad("Reported date is not YYYY-MM-DD")
    if not date(2025, 12, 1) <= date.fromisoformat(r["Reported date"]) <= today + timedelta(days=1): raise Bad("Reported date is outside the log's period")
    for u in [r["Record"], *filter(None, r["Primary sources"].split(" | "))]:
        if not LINK.fullmatch(u): raise Bad(f"not a web link: {u[:80]!r}")

def merge_rows(log, new, today):
    at, base = {key(r): r for r in log}, len(log)
    seen, out = set(), 0
    for i, r in enumerate(new, 2):
        try:
            check_row(r, today)
            if key(r) in seen: raise Bad("listed twice")
        except ValueError as e: raise Bad(f"verified.csv row {i} ({r['Victim'][:60]}): {e}") from None
        seen.add(key(r))
        if r["Verification"] == WITHDRAWN: out += at.pop(key(r), None) is not None
        else: at[key(r)] = r
    if out > base * MAX_WITHDRAWN: raise Bad(f"verified.csv takes out {out} of {base} incidents")
    return sorted(at.values(), key=lambda r: r["Reported date"], reverse=True)

def check_pair(r):
    if not (LINK.fullmatch(r["live record"]) and LINK.fullmatch(r["log record"])): raise Bad("not a web link")

def check_place(r):
    if ODD.search("".join(r.values())): raise Bad("a character that is not allowed")
    if not r["key"] or r["precision"] not in {"city", "state", "country", "hq"} or r["status"] != "ok": raise Bad("no key, unknown precision or not reviewed")
    if not (-90 <= float(r["lat"]) <= 90 and -180 <= float(r["lon"]) <= 180): raise Bad("not a place on Earth")

def merge(folder, data=ROOT / "data", today=None):
    """Check every file first, then write, so a bad file never leaves half a merge behind."""
    folder, todo = Path(folder), []
    for name, field, check in (("same-incident.csv", "live record", check_pair), ("geocode-cache.csv", "key", check_place)):
        if not (folder / name).exists(): continue
        cols, have = read(data / name); got, extra = read(folder / name)
        same_columns(name, got, cols)
        for i, r in enumerate(extra, 2):
            try: check(r)
            except ValueError as e: raise Bad(f"{name} row {i}: {e}") from None
        todo.append((data / name, cols, list({r[field]: r for r in have + extra}.values()), len(have)))
    if (folder / "verified.csv").exists():
        cols, log = read(data / "attacks.csv"); got, new = read(folder / "verified.csv")
        same_columns("verified.csv", got, cols)
        todo.append((data / "attacks.csv", cols, merge_rows(log, new, today or date.today()), len(log)))
    for path, cols, rows, before in todo:
        write(path, cols, rows); print(f"{path.name}: {before} -> {len(rows)} rows")
    if not todo: print("no tracker files, the data on main is used as it is")

if __name__ == "__main__":
    try: merge(sys.argv[1])
    except (Bad, csv.Error, UnicodeDecodeError) as e: sys.exit(f"tracker data refused: {e}")
