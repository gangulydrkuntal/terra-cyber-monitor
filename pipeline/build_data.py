"""Build the dashboard data: geocode incidents, group sectors, run the ML models.

Inputs
  data/attacks.csv          curated 12-month log (columns as exported from the project sheet)
  data/live.json            optional: rows collected by the live RSS job (same keys as the CSV)
  data/same-incident.csv    live rows that are already in the log under another record link
  pipeline/centroids.json   country / US state centroids (built by centroids.mjs)
Outputs
  public/data/incidents.json  one record per incident, with coordinates and precision
  public/data/model.json      ML results: next-target predictions, backtest, topics, anomalies
"""
import csv, json, math, re, sys, hashlib
from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
CENT = json.loads((ROOT / "pipeline/centroids.json").read_text())

# ---------------------------------------------------------------- geocoding
ALIAS = {"United States": "United States of America", "Türkiye": "Turkey", "Congo - Brazzaville": "Congo",
         "Czech Republic": "Czechia", "Bosnia": "Bosnia and Herz.", "North Macedonia": "Macedonia",
         "Dominican Republic": "Dominican Rep.", "Macau": "Macao", "UAE": "United Arab Emirates"}
EXTRA_POINTS = {"Guadeloupe": [-61.55, 16.25], "European Union": [4.35, 50.85], "Puerto Rico": [-66.5, 18.22]}
ISO = {}
try:
    import geonamescache
    _gc = geonamescache.GeonamesCache()
    for iso, c in _gc.get_countries().items():
        ISO[c["name"]] = iso
    CITIES = list(_gc.get_cities().values())
    US_STATES = {v["code"]: v["name"] for v in _gc.get_us_states().values()}
except ImportError:  # pragma: no cover
    sys.exit("pip install geonamescache")
ISO.update({"South Korea": "KR", "Hong Kong": "HK", "Taiwan": "TW", "Türkiye": "TR", "Russia": "RU",
            "Czechia": "CZ", "Congo - Brazzaville": "CG", "Iran": "IR", "Vietnam": "VN", "Guadeloupe": "GP"})
US_STATES["DC"] = "District of Columbia"
STATE_BY_NAME = {v: k for k, v in US_STATES.items()}

# Cities that are also common words, company or region names: never match them on their own.
CITY_STOP = {"Mobile", "Victoria", "Orange", "Florence", "Independence", "Commerce", "Concord", "Liberty", "Union",
             "Bristol", "Lincoln", "Jackson", "Washington", "Columbia", "Georgia", "Nashua", "Gary", "Eagle", "Moore",
             "Marion", "Normal", "Hope", "Unity", "Mission", "Paradise", "Enterprise", "Deal", "Reading", "Bath",
             "Sale", "Nice", "Valence", "Split", "Asia", "Europe", "America", "Cloud", "Power", "Central", "Pocket",
             "Banking", "Kansas City", "Delta", "Victor", "Allen", "Irving", "Frederick", "Clinton", "Franklin",
             "Madison", "Monroe", "Lafayette", "Warren", "Burlington", "Aurora", "Phoenix", "Plano", "Temple", "Tyler",
             "Shelby", "Ocean", "Nova", "Prince", "Taiyo", "Ono", "Tokai", "Seibu", "Sakura", "Asahi", "Toyota",
             "Kobe", "Fuji", "Hino", "Ota", "Mizuho", "Daimaru", "Keio", "Hatena", "Bank", "Sur", "Center", "Ryanair"}
CITY_IDX = defaultdict(list)
for c in CITIES:
    if c["population"] < 20000 or c["name"] in CITY_STOP or len(c["name"]) < 4:
        continue
    CITY_IDX[c["countrycode"]].append(c)
for k in CITY_IDX:
    CITY_IDX[k].sort(key=lambda c: -c["population"])

COUNTRY_RE = {}
def country_point(name):
    n = ALIAS.get(name, name)
    if n in CENT["countries"]:
        return CENT["countries"][n]
    return EXTRA_POINTS.get(name)

def find_state(text):
    m = re.search(r"United States · ([A-Za-z .]+?)(?: residents)?$", text)
    if m:
        s = m.group(1).strip()
        if s in US_STATES: return US_STATES[s]
        if s in STATE_BY_NAME: return s
    if re.search(r"\bWashington,? D\.?C\.?\b|District of Columbia", text):
        return "District of Columbia"
    m = re.search(r",\s*([A-Z]{2})\b(?:,|\s|$)", text)
    if m and m.group(1) in US_STATES:  # "Kansas City, MO": the code beats a state name inside the town name
        return US_STATES[m.group(1)]
    hits = []
    for name in STATE_BY_NAME:
        for m in re.finditer(r"\b" + re.escape(name) + r"\b", text):
            if name == "Washington" and re.search(r"Washington,? D\.?C", text[m.start():m.start() + 15]):
                continue
            if name == "New York" and "New York City" in text: pass
            hits.append((m.start(), -len(name), name))
    return min(hits)[2] if hits else None

def find_city(text, iso, state=None):
    best = None
    for c in CITY_IDX.get(iso, []):
        i = text.find(c["name"])
        if i < 0: continue
        if not re.search(r"(?<![\w-])" + re.escape(c["name"]) + r"(?![\w]|-(?!based))", text): continue
        if state and iso == "US" and US_STATES.get(c.get("admin1code")) != state: continue
        key = (i, -len(c["name"]), -c["population"])
        if best is None or key < best[0]:
            best = (key, c)
    return best[1] if best else None

def geocode(country, location):
    """Return (lon, lat, precision, label). precision: city | state | country | multi | none."""
    loc = location if isinstance(location, str) else ""
    if not isinstance(country, str) or country in ("Not stated", "") or country.startswith("Global"):
        return None, None, "none", country if isinstance(country, str) else "Not stated"
    countries = [c.strip() for c in country.split(",")]
    first = countries[0]
    multi = len(countries) > 1
    iso = ISO.get(first)
    state = find_state(loc) if first == "United States" else None
    # Only search the part before a parenthesis first (that is where the place is), then the rest.
    head = re.split(r"[(;]", loc)[0]
    city = find_city(head, iso, state) if iso else None
    if city is None and iso and not multi:
        city = find_city(loc, iso, state)
    if city is not None:
        st = US_STATES.get(city.get("admin1code")) if iso == "US" else None
        lab = city["name"] + (", " + st if st else "") + ", " + first
        return round(city["longitude"], 3), round(city["latitude"], 3), "city", lab
    if state and state in CENT["states"]:
        lon, lat = CENT["states"][state]
        return lon, lat, "state", state + ", United States"
    p = country_point(first)
    if p:
        return p[0], p[1], "multi" if multi else "country", country
    return None, None, "none", country

# ---------------------------------------------------------------- normalising
SECTOR_RULES = [
    ("Healthcare", r"health|hospital|medical|pharma|clinic"),
    ("Government & public", r"govern|politic|civil society|think tank|religious|nonprofit|defen|cross-sector|multiple"),
    ("Finance & insurance", r"financ|insur|crypto|bank|payment"),
    ("Education", r"educat|universit|school"),
    ("Energy & utilities", r"energy|electric|water|critical infra|oil|gas"),
    ("Telecom", r"telecom"),
    ("Technology & cloud", r"tech|software|internet|cloud|data cent|it services|online|consumer apps|gaming"),
    ("Retail & e-commerce", r"retail|e-commerce|consumer goods|home products|wholesale"),
    ("Transport & logistics", r"transport|logistic|aviation|airline|postal|shipping|maritime"),
    ("Manufacturing", r"manufactur|automotive|industrial"),
    ("Food & agriculture", r"food|agricult"),
    ("Media & entertainment", r"media|entertain|streaming"),
    ("Travel & hospitality", r"travel|hospitality|hotel"),
    ("Business & professional", r"business|professional|legal|real estate|construction"),
]
def sector_group(s):
    s = (s or "").lower()
    first = re.split(r"[,/]", s)[0]
    for name, rx in SECTOR_RULES:
        if re.search(rx, first): return name
    for name, rx in SECTOR_RULES:
        if re.search(rx, s): return name
    return "Other / not stated"

def norm_tod(t):
    t = (t or "").lower()
    if not t or "not disclosed" in t: return None
    m = re.search(r"(\d{1,2}):(\d{2})\s*(a\.?m|p\.?m)?", t)
    if m:
        h = int(m.group(1)) % 12 if m.group(3) else int(m.group(1))
        if m.group(3) and m.group(3).startswith("p"): h += 12
        h = h % 24
    elif "overnight" in t or "night" in t: return "Night (00–06)"
    elif "early morning" in t or "morning" in t: return "Morning (06–12)"
    elif "afternoon" in t: return "Afternoon (12–18)"
    elif "evening" in t: return "Evening (18–24)"
    else:
        m = re.search(r"(\d{1,2})\s*(a\.?m|p\.?m)", t)
        if not m: return None
        h = int(m.group(1)) % 12 + (12 if m.group(2).startswith("p") else 0)
    return ["Night (00–06)", "Morning (06–12)", "Afternoon (12–18)", "Evening (18–24)"][h // 6]

def norm_type(t):
    t = (t or "").lower()
    if "ransom" in t: return "Ransomware"
    if "breach" in t or "data theft" in t or "leak" in t or "exposure" in t: return "Data breach"
    if "ddos" in t or "denial" in t: return "DDoS"
    if "ot " in t or t.startswith("ot") or "industrial" in t: return "OT / ICS attack"
    if "suspected" in t: return "Suspected cyberattack"
    if "unauthor" in t or "intrusion" in t or "hack" in t: return "Unauthorized access"
    if "attack" in t or "espionage" in t or "wiper" in t: return "Cyberattack"
    return "Other"

def clean(v):
    return "" if v is None or (isinstance(v, float) and math.isnan(v)) else str(v)

# ---------------------------------------------------------------- load
def same_incident():
    """Record links of live rows that the log already covers under another link (reviewed by hand)."""
    p = ROOT / "data/same-incident.csv"
    if not p.exists(): return {}
    with open(p, newline="", encoding="utf-8") as f:
        return {r["live record"]: r["log record"] for r in csv.DictReader(f)}

def load():
    from summarise import own_words
    df = pd.read_csv(ROOT / "data/attacks.csv", dtype=str).fillna("")
    live_p = ROOT / "data/live.json"
    rows = df.to_dict("records")
    for r in rows: r["_live"] = False
    if live_p.exists():
        seen = {r["Record"] for r in rows}
        seen |= {q for q, kept in same_incident().items() if kept in seen}
        for r in json.loads(live_p.read_text()):
            if r.get("Record") and r["Record"] not in seen:
                r["_live"] = True; rows.append(r); seen.add(r["Record"])
    return [own_words(r) for r in rows]  # no source wording reaches the site

def load_geocache():
    """Reviewed locations from pipeline/geolocate.py (data/geocode-cache.csv); only status 'ok' is used."""
    p = ROOT / "data/geocode-cache.csv"
    if not p.exists(): return {}
    with open(p, newline="", encoding="utf-8") as f:
        return {row["key"]: row for row in csv.DictReader(f) if row["status"] == "ok"}

NEWS_HINT = re.compile(r"news|times|post|herald|daily|nhk|abc\.net|rthk|itmedia|nikkei|cyber|secur|zdnet|tech|record\.media|bleeping|register|journal|reuters|bloomberg|bbc|cnn|apnews|heise|borncity|impress|sbbit|netsecurity|hipaa|paubox|dysruption|scmp|straits|asahi|mainichi|yomiuri|kyodo|yna\.co|koreaherald|koreatimes|boannews|substack|wired|forbes|guardian|haveibeenpwned")
OFFICIAL_HINT = re.compile(r"(^|\.)(gov|gouv|gob|govt|go\.jp|go\.kr|or\.kr|admin\.ch|europa\.eu|nic\.in)(\.|$)|ocrportal\.hhs|oag\.|attorneygeneral|agportal|data\.wa\.gov|sec\.gov|ico\.org\.uk")

def source_strength(urls):
    """How well an incident is backed: independent kinds of source among its links (official body, news, the organisation itself)."""
    from urllib.parse import urlparse
    kinds = set()
    for u in urls:
        d = urlparse(u).netloc.lower().removeprefix("www.")
        kinds.add("official" if OFFICIAL_HINT.search(d) else "news" if NEWS_HINT.search(d) else "organisation")
    if not kinds: return "List entry only", []
    if len(kinds) >= 2: return "Multiple kinds of source", sorted(kinds)
    return {"official": "Official source only", "news": "News only", "organisation": "Victim's own statement only"}[kinds.pop()], sorted(kinds)

def us_state(label, fallback=None):
    """US state for the prediction grid, from an address ('..., Town, St, 12345') or a state name in the label."""
    from geolocate import US
    m = re.search(r", ([A-Za-z]{2}),? \d{5}", label or "")
    if m and m.group(1).upper() in US: return US[m.group(1).upper()]
    m = re.search(r", ([^,]+), United States$", label or "")  # "Kansas City, Missouri, United States"
    if m and m.group(1) in US.values(): return m.group(1)
    for name in US.values():
        if re.search(r"\b" + re.escape(name) + r"\b", label or ""): return name
    return fallback

def build_incidents(rows):
    from geolocate import key_of, shared_records
    out = []
    cache, shared = load_geocache(), shared_records(rows)
    for r in rows:
        lon, lat, prec, label = geocode(r.get("Country"), r.get("Location (as reported)"))
        c = cache.get(key_of(r, shared))
        loc_src, loc_conf = "Place named in the report", None
        st0 = (label.split(", ")[-2] if prec == "city" else label.split(",")[0]) if prec in ("city", "state") and clean(r.get("Country")) == "United States" else None
        if c:
            if c["lat"]:
                lat, lon = round(float(c["lat"]), 5), round(float(c["lon"]), 5)
            elif c["precision"] == "country":
                p = country_point(clean(r.get("Country")).split(",")[0].strip())
                lon, lat = (p[0], p[1]) if p else (None, None)
            prec, label, loc_src, loc_conf = c["precision"], c["label"], c["source"], float(c["confidence"] or 0)
        rid = hashlib.sha1((clean(r.get("Record")) + clean(r.get("Victim")) + clean(r.get("Reported date"))).encode()).hexdigest()[:10]
        start = clean(r.get("Incident start"))
        all_src = [u.strip() for u in clean(r.get("Primary sources")).split("|") if re.match(r"https?://", u.strip())]
        strength, kinds = source_strength(all_src)
        out.append({
            "id": rid,
            "strength": strength, "nSources": len({re.sub(r"^https?://(www\.)?", "", u).split("/")[0] for u in all_src}),
            "date": clean(r.get("Reported date"))[:10],
            "start": start if re.match(r"\d{4}-\d{2}-\d{2}$", start) else "",
            "victim": clean(r.get("Victim")),
            "country": clean(r.get("Country")) or "Not stated",
            "region": clean(r.get("Region")) or "Not stated",
            "location": clean(r.get("Location (as reported)")),
            "place": label, "lon": lon, "lat": lat, "precision": prec, "locSource": loc_src, "locConfidence": loc_conf,
            "usState": us_state(label, st0) if clean(r.get("Country")) == "United States" and prec != "country" else None,
            "sector": clean(r.get("Sector")) or "Not stated",
            "sectorGroup": sector_group(clean(r.get("Sector"))),
            "type": norm_type(clean(r.get("Incident type"))),
            "typeRaw": clean(r.get("Incident type")),
            "vector": clean(r.get("Attack vector")) or "Not disclosed",
            "actor": clean(r.get("Threat actor")) or "Not named",
            "severity": "Major" if clean(r.get("Severity")).startswith("Major") else "Standard",
            "outage": clean(r.get("Service outage")) or "Not stated",
            "timeOfDay": norm_tod(clean(r.get("Time of day (as reported)"))),
            "what": clean(r.get("What happened")),
            "impact": clean(r.get("Impact"))[:600],
            "cause": clean(r.get("Cause (as reported)"))[:400],
            # only plain web links reach the page (blocks javascript: and data: URLs from outside feeds)
            "sources": [s.strip() for s in clean(r.get("Primary sources")).split("|") if re.match(r"https?://", s.strip())][:4],
            "record": clean(r.get("Record")) if re.match(r"https?://", clean(r.get("Record"))) else "",
            "compiledBy": clean(r.get("Compiled by")),
            "verification": clean(r.get("Verification")) or "",
            "live": bool(r.get("_live")),
        })
    out.sort(key=lambda x: x["date"], reverse=True)
    return out

# ---------------------------------------------------------------- ML: next-target prediction
def geo_unit(i):
    if i.get("usState") and i["country"] == "United States":
        return "US · " + i["usState"]
    c = i["country"].split(",")[0]
    return c

def predict_targets(inc, today):
    """Gradient-boosted model on (place x sector) cells, monthly snapshots.

    Target: does the cell record >=1 incident in the next 30 days?
    Features: recency-weighted counts of the cell, its place and its sector (self-exciting signal),
    days since the cell's last incident, share of major incidents, and global momentum.
    """
    from sklearn.ensemble import HistGradientBoostingClassifier
    from sklearn.linear_model import LogisticRegression
    from sklearn.metrics import roc_auc_score, average_precision_score
    from sklearn.inspection import permutation_importance

    ev = [(date.fromisoformat(i["date"]), geo_unit(i), i["sectorGroup"], i["severity"] == "Major")
          for i in inc if i["date"] and i["country"] not in ("Not stated",) and not i["country"].startswith("Global")]
    places = sorted({e[1] for e in ev}); sectors = sorted({e[2] for e in ev})
    by_cell = defaultdict(list); by_place = defaultdict(list); by_sector = defaultdict(list); all_d = []
    for d, p, s, mj in ev:
        by_cell[(p, s)].append((d, mj)); by_place[p].append(d); by_sector[s].append(d); all_d.append(d)

    def cnt(lst, t0, t1):
        return sum(1 for d in lst if t0 <= d < t1)
    def decay(lst, t, hl=30.0):
        return sum(0.5 ** ((t - d).days / hl) for d in lst if d < t)

    FEATS = ["cell_30", "cell_90", "cell_365", "cell_decay", "days_since", "major_share",
             "place_30", "place_90", "place_decay", "sector_30", "sector_90", "sector_decay", "global_30", "global_ratio"]

    def features(p, s, t):
        cl = [d for d, _ in by_cell.get((p, s), []) if d < t]
        mj = [m for d, m in by_cell.get((p, s), []) if d < t]
        pl, sl = by_place[p], by_sector[s]
        g30 = cnt(all_d, t - timedelta(30), t); g90 = cnt(all_d, t - timedelta(90), t)
        return [cnt(cl, t - timedelta(30), t), cnt(cl, t - timedelta(90), t), len(cl), decay(cl, t),
                (t - max(cl)).days if cl else 400, (sum(mj) / len(mj)) if mj else 0,
                cnt(pl, t - timedelta(30), t), cnt(pl, t - timedelta(90), t), decay(pl, t),
                cnt(sl, t - timedelta(30), t), cnt(sl, t - timedelta(90), t), decay(sl, t),
                g30, g30 / max(g90 / 3, 1)]

    cells = [(p, s) for p in places for s in sectors]
    start = min(all_d) + timedelta(60)
    snaps = []
    t = start
    while t + timedelta(30) <= today:
        snaps.append(t); t += timedelta(14)
    X, y, T = [], [], []
    for t in snaps:
        for p, s in cells:
            if not any(d < t for d in by_place[p]):  # place never seen yet: skip (no signal possible)
                continue
            X.append(features(p, s, t)); T.append(t)
            y.append(int(any(t <= d < t + timedelta(30) for d, _ in by_cell.get((p, s), []))))
    X, y, T = np.array(X, float), np.array(y), np.array(T)
    cut = today - timedelta(75)  # hold out the most recent windows
    tr, te = T < cut - timedelta(30), T >= cut
    gbm = HistGradientBoostingClassifier(max_iter=250, learning_rate=0.05, max_leaf_nodes=15,
                                         l2_regularization=1.0, random_state=0)
    gbm.fit(X[tr], y[tr])
    lr = LogisticRegression(max_iter=2000).fit(np.log1p(np.clip(X[tr], 0, None)), y[tr])
    p_gbm = gbm.predict_proba(X[te])[:, 1]
    p_lr = lr.predict_proba(np.log1p(np.clip(X[te], 0, None)))[:, 1]
    base = X[te][:, FEATS.index("cell_decay")]  # naive "what happened recently will happen again"
    def prec_at(p, k=25):
        res = []
        for t in sorted(set(T[te])):
            m = T[te] == t
            idx = np.argsort(-p[m])[:k]
            res.append(y[te][m][idx].mean())
        return float(np.mean(res))
    p_ens = (p_gbm + p_lr) / 2
    cands = {"Gradient boosting": p_gbm, "Logistic regression": p_lr, "Ensemble (GBM + logistic)": p_ens}
    def score(p): return {"rocAuc": float(roc_auc_score(y[te], p)), "prAuc": float(average_precision_score(y[te], p)),
                          "precisionAt25": prec_at(p)}
    scores = {k: score(v) for k, v in cands.items()}
    used = max(scores, key=lambda k: scores[k]["prAuc"])
    bt = {"trainWindows": int(len(set(T[tr]))), "testWindows": int(len(set(T[te]))),
          "testFrom": str(min(T[te])), "positiveRate": float(y[te].mean()), "used": used,
          "models": [{"name": k, **v} for k, v in scores.items()] +
                    [{"name": "Baseline: recent activity only", **score(base)}]}
    pi = permutation_importance(gbm, X[te], y[te], scoring="average_precision", n_repeats=5, random_state=0)
    imp = sorted(zip(FEATS, pi.importances_mean.tolist()), key=lambda z: -z[1])
    # refit on everything, score the next 30 days
    final_g = HistGradientBoostingClassifier(max_iter=250, learning_rate=0.05, max_leaf_nodes=15,
                                             l2_regularization=1.0, random_state=0).fit(X, y)
    final_l = LogisticRegression(max_iter=2000).fit(np.log1p(np.clip(X, 0, None)), y)
    cur = [(p, s) for p, s in cells if by_place[p]]
    F = np.array([features(p, s, today) for p, s in cur])
    pg = final_g.predict_proba(F)[:, 1]; pl = final_l.predict_proba(np.log1p(np.clip(F, 0, None)))[:, 1]
    pr = {"Gradient boosting": pg, "Logistic regression": pl}.get(used, (pg + pl) / 2)
    # coordinates for each place
    pts = defaultdict(list)
    for i in inc:
        if i["lon"] is not None and i["country"] not in ("Not stated",):
            pts[geo_unit(i)].append((i["lon"], i["lat"]))
    def center(p):
        if p.startswith("US · ") and p[5:] in CENT["states"]: return CENT["states"][p[5:]]
        cp = country_point(p)
        if cp: return cp
        v = pts.get(p)
        return [float(np.mean([a for a, _ in v])), float(np.mean([b for _, b in v]))] if v else None
    preds = []
    for (p, s), prob, f in zip(cur, pr, F):
        c = center(p)
        if c is None: continue
        preds.append({"place": p, "sector": s, "prob": round(float(prob), 4), "lon": c[0], "lat": c[1],
                      "cell90": int(f[1]), "place90": int(f[7]), "sector90": int(f[10]),
                      "daysSince": int(f[4]) if f[4] < 400 else None})
    preds.sort(key=lambda z: -z["prob"])
    place_risk = defaultdict(float)
    for q in preds:  # P(at least one incident in place) assuming independence across sectors
        place_risk[q["place"]] = 1 - (1 - place_risk[q["place"]]) * (1 - q["prob"])
    places_out = sorted(({"place": k, "prob": round(v, 4), "lon": center(k)[0], "lat": center(k)[1]}
                         for k, v in place_risk.items()), key=lambda z: -z["prob"])
    return {"asOf": str(today), "horizonDays": 30, "backtest": bt,
            "importance": [{"feature": f, "value": round(v, 4)} for f, v in imp],
            "cells": preds[:300], "places": places_out[:120]}

# ---------------------------------------------------------------- ML: attack-pattern topics
def topics(inc, k=9):
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.cluster import KMeans
    from sklearn.decomposition import TruncatedSVD
    docs = [" ".join([i["what"], i["cause"], i["vector"], i["typeRaw"]]) for i in inc]
    from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS
    sw = list(ENGLISH_STOP_WORDS | {"disclosed", "unspecified", "incident", "said", "according", "reported", "selected", "portal", "does", "reporting", "entity", "classifies", "register", "state", "event", "method", "unconfirmed",
              "affecting", "exposing", "involving", "possibly", "services", "disrupted", "disruption", "mentioned", "reports", "data", "specified", "breach", "cyberattack", "attack", "major", "people", "000"})
    vec = TfidfVectorizer(stop_words=sw, min_df=4, max_df=0.5, ngram_range=(1, 2), sublinear_tf=True)
    Xt = vec.fit_transform(docs)
    svd = TruncatedSVD(60, random_state=0); Z = svd.fit_transform(Xt)
    Z /= np.linalg.norm(Z, axis=1, keepdims=True) + 1e-9
    km = KMeans(k, n_init=10, random_state=0).fit(Z)
    terms = np.array(vec.get_feature_names_out())
    out = []
    for c in range(k):
        m = km.labels_ == c
        cen = np.asarray(Xt[m].mean(axis=0)).ravel()
        top = [t for t in terms[np.argsort(-cen)] if not t.isdigit()][:8]
        sec = Counter(inc[j]["sectorGroup"] for j in np.where(m)[0]).most_common(3)
        vecs = Counter(inc[j]["vector"] for j in np.where(m)[0]).most_common(3)
        out.append({"id": c, "size": int(m.sum()), "terms": top, "sectors": sec, "vectors": vecs})
    for j, i in enumerate(inc): i["topic"] = int(km.labels_[j])
    # 2-D embedding for the scatter view
    from sklearn.decomposition import PCA
    xy = PCA(2, random_state=0).fit_transform(Z)
    for j, i in enumerate(inc): i["emb"] = [round(float(xy[j, 0]), 3), round(float(xy[j, 1]), 3)]
    return out

# ---------------------------------------------------------------- weekly anomalies
def anomalies(inc):
    s = pd.Series(1, index=pd.to_datetime([i["date"] for i in inc if i["date"]])).resample("W-MON").sum()
    med = s.rolling(8, min_periods=4).median().shift(1)
    mad = (s - med).abs().rolling(8, min_periods=4).median().shift(1)
    z = (s - med) / (1.4826 * mad.replace(0, np.nan))
    return [{"week": str(d.date()), "count": int(v), "expected": None if pd.isna(m) else float(m),
             "z": None if pd.isna(zz) else round(float(zz), 2), "flag": bool(zz > 3.5) if not pd.isna(zz) else False}
            for d, v, m, zz in zip(s.index, s.values, med.values, z.values)]

def main():
    rows = load()
    inc = build_incidents(rows)
    today = max(date.fromisoformat(i["date"]) for i in inc if i["date"])
    model = {"generated": str(today)}
    model["predictions"] = predict_targets(inc, today)
    model["topics"] = topics(inc)
    model["weekly"] = anomalies(inc)
    prec = Counter(i["precision"] for i in inc)
    model["geocoding"] = dict(prec)
    (ROOT / "public/data").mkdir(parents=True, exist_ok=True)
    (ROOT / "public/data/incidents.json").write_text(json.dumps(inc, ensure_ascii=False, separators=(",", ":")))
    (ROOT / "public/data/model.json").write_text(json.dumps(model, ensure_ascii=False, separators=(",", ":")))
    bt = model["predictions"]["backtest"]
    print(len(inc), "incidents;", dict(prec))
    print(" used:", bt["used"])
    for m in bt["models"]: print(" ", m)

if __name__ == "__main__":
    main()
