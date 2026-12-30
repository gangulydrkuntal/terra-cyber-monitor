"""Bring incidents checked by the validator from the tracker sheet into data/attacks.csv.

    python3 pipeline/sync_log.py tracker.xlsx                      # the sheet, exported as .xlsx (needs openpyxl)
    python3 pipeline/sync_log.py tracker.xlsx --out data/tracker   # leave the log alone, write the changes there

The publisher agent uses --out every day: verified.csv then holds only the rows that differ from the log on
main, and pipeline/merge_tracker.py adds them when the site is built.

Only rows the validator marked Confirmed or Partly confirmed are copied. Unverified, Single source,
Disputed and unmarked rows stay in the sheet, and a copied row that later loses its status is taken out
again. A row of the original log that the validator has checked takes its corrections from the sheet too; with
any other status it stays as it is on main, like the rows not checked yet. Text is rewritten by
summarise.own_words() before it is saved, and the validator's notes are not copied.

The live feed may already show the same incident. With the same record link the checked row replaces the
live one when the site is built. With another link the pair has to be listed in data/same-incident.csv;
the script prints likely pairs that are not listed (pass --live with the site's data/live.json).
"""
import argparse, csv, json, math, re, sys, unicodedata
from collections import Counter
from datetime import date, datetime
from pathlib import Path

from build_data import same_incident
from merge_tracker import PUBLISH, WITHDRAWN, merge_rows, write
from summarise import COUNT, HEDGE, own_words

ROOT = Path(__file__).resolve().parent.parent
LOG = ROOT / "data/attacks.csv"
STATUS = "Verification"
# Rows that are part of another row's incident: they would count it twice.
PART_OF_OTHER = {"Seruyan civil registry office (Dukcapil)": "Indonesia civil registration system"}

def cell(v):
    if v is None: return ""
    if isinstance(v, (date, datetime)): return v.strftime("%Y-%m-%d")
    return str(v).strip()

def read_sheet(path):
    import openpyxl
    ws = openpyxl.load_workbook(path, read_only=True, data_only=True)["Last 12 months"]
    it = ws.iter_rows(values_only=True)
    head = [cell(h) for h in next(it)]
    rows = ({**dict.fromkeys(head, ""), **dict(zip(head, map(cell, row)))} for row in it)  # blank end cells are left out of a row
    return [r for r in rows if r["Victim"]]

def with_count(r):
    """The collector writes the number affected at the start of Impact, not in the headline. Move it to the
    headline, where own_words() looks for it, unless the text says it is not the number affected."""
    head, imp = r["What happened"], r["Impact"]
    first = re.split(r"(?<=[.;])\s", imp)[0]
    m = COUNT.match(first)
    if COUNT.search(head) or not m or re.search(r"number affected (is )?not|not the number of", imp, re.I): return r
    unsure = HEDGE.search(first) or re.search(r"not (yet )?confirmed|no leak confirmed|cannot be ruled out", imp, re.I)
    found = m.group(0)
    if m["unit"].lower() in PEOPLE_WORDS and re.match(r"\s*(\([^)]*\)\s*)?(,|and)\s+(?!\d)", first[m.end():]):  # "staff and business contacts"
        found = first[:m.start("mid")] + "people"
    return {**r, "What happened": f"{head}{' may' if unsure else ''}: {found}"}

PEOPLE_WORDS = {"patients", "students", "customers", "clients", "members", "employees", "staff", "workers", "users"}

def key(r): return r["Record"], r["Victim"]

def words(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return set(re.findall(r"[a-z0-9]{2,}", s)) - {"the", "of", "and", "via", "incl", "for"}

def likely_pairs(added, live, listed):
    """Live rows that look like a copied row under another link: same country, within 30 days, similar name or a shared source."""
    n = Counter(w for r in added + live for w in words(r["Victim"]))
    weight = lambda ws: sum(math.log((len(added) + len(live) + 1) / n[w]) for w in ws)
    have = {r["Record"] for r in added}
    for q in live:
        if q["Record"] in have or q["Record"] in listed: continue
        for r in added:
            if not set(q["Country"].split(", ")) & set(r["Country"].split(", ")): continue
            if abs((date.fromisoformat(q["Reported date"]) - date.fromisoformat(r["Reported date"])).days) > 30: continue
            a, b = words(q["Victim"]), words(r["Victim"])
            near = weight(a & b) / (min(weight(a), weight(b)) or 1)
            if near >= 0.65 or set(q["Primary sources"].split(" | ")) & set(r["Primary sources"].split(" | ")):
                yield q, r

def update(log, sheet, cols):
    """The log with the validator's results added, and how many rows were handled in which way."""
    at = {key(r): i for i, r in enumerate(log)}
    log, done, new, gone = list(log), Counter(), [], set()
    for s in sheet:
        ok, i, original = s[STATUS] in PUBLISH, at.get(key(s)), not s["Added by"]
        if original and (i is None or not s[STATUS]): continue
        if s["Victim"] in PART_OF_OTHER: done["part of another row"] += 1; continue
        if not ok:
            if original: print("left as it is:", s["Victim"], s[STATUS])
            elif i is not None: gone.add(i); print("taken out:", s["Victim"], s[STATUS])
            done["left in the sheet: " + (s[STATUS] or "unmarked")] += 1
            continue
        row = {c: v for c, v in own_words(with_count(s)).items() if c in cols}
        if i is None: new.append(row); done["added"] += 1
        else: log[i] = row; done["original log, checked" if original else "refreshed"] += 1
    log = sorted([r for i, r in enumerate(log) if i not in gone] + new, key=lambda r: r["Reported date"], reverse=True)
    return [{c: r.get(c, "") for c in cols} for r in log], done

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("sheet")
    ap.add_argument("--live", help="the site's data/live.json, to look for the same incident under another link")
    ap.add_argument("--out", type=Path, help="write the changes to verified.csv in this folder instead of editing the log")
    a = ap.parse_args()
    with open(LOG, newline="", encoding="utf-8") as f:
        rd = csv.DictReader(f); cols = list(rd.fieldnames); log = list(rd)
    if STATUS not in cols: cols.append(STATUS)
    before = {key(r): dict(r) for r in log}
    log, done = update(log, read_sheet(a.sheet), cols)
    pairs = same_incident()
    if a.out:
        now = {key(r) for r in log}
        changes = [r for r in log if before.get(key(r)) != r] + [{**r, STATUS: WITHDRAWN} for k, r in before.items() if k not in now]
        merge_rows(list(before.values()), changes, date.today())  # the same checks as in the build
        a.out.mkdir(parents=True, exist_ok=True); write(a.out / "verified.csv", cols, changes)
        print(f"{len(changes)} rows differ from the log")
        pairs |= same_incident(a.out / "same-incident.csv")
    else: write(LOG, cols, log)
    print(dict(done), "| log now", len(log))
    if a.live:
        checked = [r for r in log if r.get(STATUS)]
        for q, r in likely_pairs(checked, json.loads(Path(a.live).read_text()), pairs):
            print("same incident?", q["Reported date"], q["Victim"], q["Record"], "<->", r["Reported date"], r["Victim"], r["Record"])

if __name__ == "__main__":
    sys.exit(main())
