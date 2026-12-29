"""Refine incident locations to the most exact public place available and cache the result.

Output: data/geocode-cache.csv, one row per incident key (Record URL, or victim|date when the
row has no URL or shares it with other rows, as roundup pages do), with lat, lon,
precision (site | hq | city | state | country), label, source, confidence (0-1) and a note.
build_data.py uses a cached row instead of its own text geocoder whenever one exists, so every
location shown on the map can be traced to a source and reviewed in a pull request.

Stage 1 (offline): explicit "Town, State" / "Town, Country" text matched against the GeoNames
  towns-over-1,000-people list (pass its CSV with --towns), and fixes for list-based filings that
  name where residents were notified rather than where the victim is (e.g. "Washington residents").
Stage 2 (online, --lookup): head office or site from public registries:
  Wikidata (coordinates of the organisation or its headquarters), US national provider register
  (NPPES) for US healthcare providers, SEC EDGAR business addresses for US listed companies,
  US Census geocoder to turn US street addresses into coordinates.
Matches that are not clearly unique are written with status "review" and are not used on the map
until the owner accepts them (status "ok").
"""
import argparse, csv, json, re, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "data/geocode-cache.csv"
FIELDS = ["key", "victim", "country", "lat", "lon", "precision", "label", "source", "confidence", "status", "note"]
UA = "terra-cyber-monitor/1.0 (geocoding victim head offices; GitHub)"
US = {"AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas", "CA": "California", "CO": "Colorado", "CT": "Connecticut",
      "DE": "Delaware", "FL": "Florida", "GA": "Georgia", "HI": "Hawaii", "ID": "Idaho", "IL": "Illinois", "IN": "Indiana", "IA": "Iowa",
      "KS": "Kansas", "KY": "Kentucky", "LA": "Louisiana", "ME": "Maine", "MD": "Maryland", "MA": "Massachusetts", "MI": "Michigan",
      "MN": "Minnesota", "MS": "Mississippi", "MO": "Missouri", "MT": "Montana", "NE": "Nebraska", "NV": "Nevada", "NH": "New Hampshire",
      "NJ": "New Jersey", "NM": "New Mexico", "NY": "New York", "NC": "North Carolina", "ND": "North Dakota", "OH": "Ohio", "OK": "Oklahoma",
      "OR": "Oregon", "PA": "Pennsylvania", "RI": "Rhode Island", "SC": "South Carolina", "SD": "South Dakota", "TN": "Tennessee",
      "TX": "Texas", "UT": "Utah", "VT": "Vermont", "VA": "Virginia", "WA": "Washington", "WV": "West Virginia", "WI": "Wisconsin",
      "WY": "Wyoming", "DC": "District of Columbia", "PR": "Puerto Rico"}
ABBR = {v: k for k, v in US.items()}

def norm(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()

def shared_records(rows):
    """Record links used by more than one row (roundup pages): they do not identify a single incident."""
    n = Counter((r.get("Record") or "").strip() for r in rows)
    return {rec for rec, k in n.items() if k > 1}

def key_of(r, shared):
    rec = (r.get("Record") or "").strip()
    if rec.startswith("http") and rec not in shared: return rec
    return f"{r.get('Victim') or ''}|{r.get('Reported date') or ''}"

def load_cache():
    if not CACHE.exists(): return {}
    with open(CACHE, newline="", encoding="utf-8") as f:
        return {row["key"]: row for row in csv.DictReader(f)}

def save_cache(c):
    rows = sorted(c.values(), key=lambda r: r["key"])
    with open(CACHE, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS); w.writeheader(); w.writerows(rows)

# ------------------------------------------------------------------ stage 1: towns
def load_towns(path):
    import geonamescache
    iso = {c["name"]: k for k, c in geonamescache.GeonamesCache().get_countries().items()}
    iso.update({"United States": "US", "South Korea": "KR", "Russia": "RU", "Taiwan": "TW", "Hong Kong": "HK", "Türkiye": "TR",
                "Czechia": "CZ", "Iran": "IR", "Vietnam": "VN"})
    idx = {}
    with open(path, newline="", encoding="utf-8") as f:
        for t in csv.DictReader(f):
            idx.setdefault((t["cc"], norm(t["name"])), []).append(t)
    return idx, iso

def town_from_text(loc, country, towns, iso):
    """Only explicit patterns: 'Town, ST', 'Town, State, United States', 'Town, Country'."""
    head = re.split(r"[(;:]", loc or "")[0]
    cc = iso.get(country.split(",")[0].strip())
    if not cc: return None
    parts = [p.strip() for p in head.split(",") if p.strip()]
    for i in range(len(parts) - 1):
        town, nxt = parts[i], parts[i + 1]
        town = re.sub(r"^(near|in|the city of|city of)\s+", "", town, flags=re.I)
        cands = towns.get((cc, norm(town)), [])
        if not cands: continue
        if cc == "US":
            st = US.get(nxt.upper()) if len(nxt) == 2 else (nxt if nxt in ABBR else None)
            if not st: continue
            cands = [t for t in cands if t["admin1"] == st]
        else:
            if norm(nxt) != norm(country.split(",")[0]) and not any(norm(nxt) == norm(t["admin1"]) for t in cands): continue
        if len(cands) == 1 or len({(round(float(t["lat"]), 1), round(float(t["lon"]), 1)) for t in cands}) == 1:
            t = cands[0]
            return {"lat": t["lat"], "lon": t["lon"], "precision": "city", "label": f"{t['name']}, {t['admin1']}, {country.split(',')[0]}",
                    "source": "GeoNames towns (explicit place in report)", "confidence": "0.9", "status": "ok", "note": ""}
    return None

# ------------------------------------------------------------------ stage 2: registries
def get_json(url, data=None, headers=None, tries=3):
    for i in range(tries):
        req = urllib.request.Request(url, data=data, headers={"User-Agent": UA, "Accept": "application/json", **(headers or {})})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code != 429 or i == tries - 1: raise
            time.sleep(min(60, int(e.headers.get("Retry-After") or 10)))  # respect the service's rate limit

def census_geocode(street, city, state, zipc):
    q = urllib.parse.urlencode({"street": street, "city": city, "state": state, "zip": zipc, "benchmark": "Public_AR_Current", "format": "json"})
    j = get_json("https://geocoding.geo.census.gov/geocoder/locations/address?" + q)
    m = j.get("result", {}).get("addressMatches", [])
    if m: return m[0]["coordinates"]["y"], m[0]["coordinates"]["x"], m[0]["matchedAddress"]
    return None

def fix_case(label):
    """Census addresses are upper case; after .title() put state codes and ordinals back ('Nh' -> 'NH', '9Th' -> '9th')."""
    label = re.sub(r", ([A-Z][a-z]),? (\d{5})", lambda m: f", {m.group(1).upper()} {m.group(2)}", label)
    return re.sub(r"\b(\d+)(St|Nd|Rd|Th)\b", lambda m: m.group(1) + m.group(2).lower(), label)

def similar(a, b):
    A, B = set(norm(a).split()) - {"inc", "llc", "the", "of", "and", "co", "corp", "ltd", "pc", "pa", "pllc", "pl", "sc"}, set(norm(b).split()) - {"inc", "llc", "the", "of", "and", "co", "corp", "ltd", "pc", "pa", "pllc", "pl", "sc"}
    return len(A & B) / max(1, len(A | B))

def nppes(victim, state):
    q = {"version": "2.1", "organization_name": victim.split(",")[0][:60] + "*", "enumeration_type": "NPI-2", "limit": "50"}
    if state: q["state"] = ABBR.get(state, "")
    j = get_json("https://npiregistry.cms.hhs.gov/api/?" + urllib.parse.urlencode({k: v for k, v in q.items() if v}))
    best = []
    for r in j.get("results", []):
        name = r.get("basic", {}).get("organization_name", "")
        s = similar(victim, name)
        loc = next((a for a in r.get("addresses", []) if a.get("address_purpose") == "LOCATION"), None)
        if loc and s >= 0.6: best.append((s, name, loc))
    if not best: return None
    best.sort(key=lambda x: -x[0])
    addrs = {(b[2]["address_1"].lower(), b[2]["city"].lower()) for b in best if b[0] == best[0][0]}
    s, name, loc = best[0]
    g = census_geocode(loc["address_1"], loc["city"], loc["state"], loc["postal_code"][:5])
    if not g: return None
    lat, lon, addr = g
    unique = len(addrs) == 1 and s >= 0.8 and loc["state"] == ABBR.get(state, "")
    return {"lat": f"{lat:.5f}", "lon": f"{lon:.5f}", "precision": "hq", "label": fix_case(f"{name.title()}, {addr.title()}"),
            "source": "US national provider register (NPPES) + US Census geocoder", "confidence": f"{min(0.95, s):.2f}",
            "status": "ok" if unique else "review", "note": "" if unique else f"{len(addrs)} possible locations; best name match {s:.2f}"}

def _wd_entities(ids):
    j = get_json("https://www.wikidata.org/w/api.php?" + urllib.parse.urlencode({"action": "wbgetentities", "ids": "|".join(ids), "props": "labels|claims", "languages": "en", "format": "json"}))
    time.sleep(1)
    return j.get("entities", {})

def _claim(e, pid):
    for c in e.get("claims", {}).get(pid, []):
        v = c.get("mainsnak", {}).get("datavalue", {}).get("value")
        if v is not None: return v
    return None

COUNTRY_QID = {}
def wikidata(victim, country):
    """Organisation's own coordinates (a hospital, university, plant…) or its headquarters' coordinates.
    Uses the Wikidata API (not the query service), one request per second."""
    name = re.sub(r"\s*\(.*?\)|,\s*[^,]+$", "", victim).strip() or victim
    j = get_json("https://www.wikidata.org/w/api.php?" + urllib.parse.urlencode({"action": "wbsearchentities", "search": name[:80], "language": "en", "type": "item", "limit": "5", "format": "json"}))
    time.sleep(1)
    ids = [x["id"] for x in j.get("search", []) if similar(name, x.get("label", "")) >= 0.6]
    if not ids: return None
    ents = _wd_entities(ids)
    out = []
    for q, e in ents.items():
        label = e.get("labels", {}).get("en", {}).get("value", q)
        ctry = _claim(e, "P17")
        if ctry and country and not country.startswith("Global"):
            cq = ctry.get("id")
            if cq not in COUNTRY_QID:
                ce = _wd_entities([cq]).get(cq, {}); COUNTRY_QID[cq] = ce.get("labels", {}).get("en", {}).get("value", "")
            cl = norm(COUNTRY_QID[cq]); want = [norm(c) for c in country.split(",")]
            if not any(w and (w in cl or cl in w) for w in want) and not ("united states" in cl and "united states" in want): continue
        coord, site, hqname = _claim(e, "P625"), True, ""
        if not coord:
            hq = _claim(e, "P159")
            if hq:
                he = _wd_entities([hq["id"]]).get(hq["id"], {})
                coord, site, hqname = _claim(he, "P625"), False, he.get("labels", {}).get("en", {}).get("value", "")
        if coord: out.append((q, label, coord["latitude"], coord["longitude"], site, hqname))
    if not out: return None
    q, label, lat, lon, site, hq = max(out, key=lambda o: similar(name, o[1]))
    sim = similar(name, label)
    ok = len(out) == 1 and sim >= 0.8
    return {"lat": f"{lat:.5f}", "lon": f"{lon:.5f}", "precision": "site" if site else "hq",
            "label": label + (f" (HQ city: {hq})" if hq and not site else ""), "source": f"Wikidata {q}",
            "confidence": f"{sim:.2f}", "status": "ok" if ok else "review", "note": "" if ok else f"{len(out)} candidate entities; name match {sim:.2f}"}

_sec = None
def sec(victim):
    global _sec
    if _sec is None:
        try:
            _sec = get_json("https://www.sec.gov/files/company_tickers.json")
        except Exception as ex:  # SEC asks for a contact address in the User-Agent; skip SEC if refused
            print("SEC company list unavailable, skipping SEC:", ex); _sec = {}
    if not _sec: return None
    best = max(_sec.values(), key=lambda c: similar(victim, c["title"]))
    s = similar(victim, best["title"])
    if s < 0.75: return None
    sub = get_json(f"https://data.sec.gov/submissions/CIK{int(best['cik_str']):010d}.json")
    a = sub.get("addresses", {}).get("business", {})
    if not a or a.get("stateOrCountry") not in US: return None
    g = census_geocode(a.get("street1", ""), a.get("city", ""), a.get("stateOrCountry", ""), (a.get("zipCode") or "")[:5])
    if not g: return None
    lat, lon, addr = g
    return {"lat": f"{lat:.5f}", "lon": f"{lon:.5f}", "precision": "hq", "label": fix_case(f"{best['title'].title()} HQ, {addr.title()}"),
            "source": f"SEC EDGAR CIK {best['cik_str']} + US Census geocoder", "confidence": f"{s:.2f}",
            "status": "ok" if s >= 0.9 else "review", "note": "" if s >= 0.9 else f"name match {s:.2f}"}

GENERIC = re.compile(r"multiple|several|unnamed|undisclosed|unidentified|organi[sz]ations\b|companies\b|agencies\b|users\b|customers\b", re.I)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--towns", help="GeoNames towns CSV (lat,lon,name,admin1,admin2,cc)")
    ap.add_argument("--lookup", action="store_true", help="query the online registries")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--no-wikidata", action="store_true", help="skip Wikidata (e.g. when its rate limit blocks this network)")
    ap.add_argument("--only-country", help="only look up victims in this country")
    a = ap.parse_args()
    with open(ROOT / "data/attacks.csv", newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    cache, shared = load_cache(), shared_records(rows)
    towns = iso = None
    if a.towns: towns, iso = load_towns(a.towns)
    done = 0
    for r in rows:
        k = key_of(r, shared); victim = r["Victim"]; country = r["Country"]; loc = r["Location (as reported)"]
        prev = cache.get(k)
        if prev and prev["status"] in ("ok", "review", "rejected") and prev["precision"] in ("site", "hq"): continue
        base = {"key": k, "victim": victim, "country": country}
        # residents-notified lists say where people were told, not where the victim is
        if re.search(r"·\s*Washington residents", loc) and not (prev and prev["precision"] in ("site", "hq")):
            cache[k] = {**base, "lat": "", "lon": "", "precision": "country", "label": "United States (HQ not stated; filing lists Washington residents)",
                        "source": "Washington AG breach list", "confidence": "1", "status": "ok", "note": "residents-notified list"}
        if towns and not (prev and prev["precision"] == "city"):
            t = town_from_text(loc, country, towns, iso)
            if t: cache[k] = {**base, **t}
        if a.only_country and country != a.only_country: continue
        if a.lookup and not GENERIC.search(victim) and country not in ("Not stated",) and not country.startswith("Global"):
            if a.limit and done >= a.limit: continue
            hit = None
            try:
                st = None
                m = re.search(r"United States · ([A-Za-z .]+?)(?: residents)?$", loc)
                if m: st = US.get(m.group(1)) or (m.group(1) if m.group(1) in ABBR else None)
                if country == "United States" and st == "Washington" and "residents" in loc: st = None
                hit = None if a.no_wikidata else wikidata(victim, country)
                # provider register only inside a known state: big chains have many sites and the wrong one is worse than none
                if not hit and st and country == "United States" and re.search(r"health|hospital|medical|clinic|dental|pharm|surgery|care", r["Sector"] + " " + victim, re.I):
                    hit = nppes(victim, st)
                if not hit and country == "United States": hit = sec(victim)
            except Exception as e:
                print("lookup error", victim, e, file=sys.stderr)
            done += 1
            if hit: cache[k] = {**base, **hit}
            if done % 25 == 0: save_cache(cache); print("progress", done, flush=True)
            time.sleep(0.4)
    save_cache(cache)
    print("cache rows", len(cache), Counter((c["precision"], c["status"]) for c in cache.values()))

if __name__ == "__main__":
    main()
