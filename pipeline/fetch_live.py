"""Pull new incidents from the CyberOutages RSS feed into data/live.json.

Runs daily in GitHub Actions. data/live.json is restored from the deployed site first, so
live rows accumulate between runs without committing to the repository (main stays PR-only).
Only items tagged "Cyber incident" are kept; each item's incident page is parsed for place,
sector, cause and sources, using the same rules as the curated 12-month log. The source's
wording is not kept: summarise.own_words() turns the facts into our own short summary.
"""
import html, json, re, sys, time, urllib.request
from pathlib import Path

from summarise import own_words

ROOT = Path(__file__).resolve().parent.parent
LIVE = ROOT / "data/live.json"
FEED = "https://cyberoutages.com/feed.xml"
UA = {"User-Agent": "terra-cyber-monitor/1.0 (+GitHub Actions; daily RSS check)"}

def get(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", "ignore")

def tx(s):
    return html.unescape(re.sub(r"<[^>]+>", "", s or "")).strip()

REGIONS = {
    "North America": "United States,Canada,Mexico,Puerto Rico",
    "Latin America": "Brazil,Argentina,Chile,Colombia,Peru,Venezuela,Ecuador,Uruguay,Paraguay,Bolivia,Costa Rica,Panama,Guatemala,Dominican Republic,Guadeloupe,Honduras,El Salvador,Jamaica,Cuba",
    "Europe": "United Kingdom,Ireland,France,Germany,Spain,Portugal,Italy,Netherlands,Belgium,Luxembourg,Switzerland,Austria,Denmark,Norway,Sweden,Finland,Iceland,Poland,Czechia,Slovakia,Hungary,Romania,Bulgaria,Greece,Croatia,Slovenia,Serbia,Estonia,Latvia,Lithuania,Ukraine,Moldova,Albania,Malta,Cyprus,European Union,Bosnia,Montenegro,North Macedonia,Kosovo,Belarus,Russia,Türkiye,Turkey",
    "Asia-Pacific": "Japan,South Korea,China,Hong Kong,Taiwan,Singapore,Malaysia,Indonesia,Philippines,Thailand,Vietnam,India,Pakistan,Bangladesh,Sri Lanka,Nepal,Australia,New Zealand,Kazakhstan,Uzbekistan,Mongolia,Cambodia,Myanmar,Laos,Macau",
    "Middle East & Africa": "Israel,Iran,Iraq,Saudi Arabia,United Arab Emirates,Qatar,Kuwait,Bahrain,Oman,Jordan,Lebanon,Syria,Yemen,Egypt,Libya,Tunisia,Algeria,Morocco,South Africa,Nigeria,Kenya,Ghana,Ethiopia,Uganda,Tanzania,Zambia,Zimbabwe,Senegal,Côte d'Ivoire,Cameroon,Congo,Angola,Namibia,Botswana,Mozambique,Rwanda,Armenia,Georgia,Azerbaijan",
}
C2R = {c: r for r, cs in REGIONS.items() for c in cs.split(",")}

def region(c):
    if c.startswith("Global"): return "Global"
    rs = {C2R.get(x.strip(), "Not stated") for x in c.split(",")}
    return rs.pop() if len(rs) == 1 else "Multiple"

VECTORS = [("ransomware", "Ransomware"), ("ddos", "DDoS"), ("denial-of-service", "DDoS"), ("denial of service", "DDoS"),
           ("phish", "Phishing/social engineering"), ("social engineering", "Phishing/social engineering"),
           ("supply chain", "Supply chain/third party"), ("supply-chain", "Supply chain/third party"),
           ("third-party", "Supply chain/third party"), ("third party", "Supply chain/third party"),
           ("vendor", "Supply chain/third party"), ("supplier", "Supply chain/third party"),
           ("cve-", "Vulnerability exploitation"), ("vulnerab", "Vulnerability exploitation"), ("zero-day", "Vulnerability exploitation"),
           ("credential", "Stolen credentials"), ("password", "Stolen credentials"), ("insider", "Insider"),
           ("misconfig", "Misconfiguration/exposure"), ("exposed database", "Misconfiguration/exposure"),
           ("hacking/it incident", "Hacking (unspecified)"), ("unauthori", "Unauthorized access (unspecified)")]

def vector(t):
    t = t.lower()
    for k, v in VECTORS:
        if k in t: return v
    return "Not disclosed"

TIME = re.compile(r"(\d{1,2}:\d{2}\s*(?:a\.m\.|p\.m\.|am|pm)?|\b\d{1,2}\s?(?:a\.m\.|p\.m\.)|overnight|early morning|morning|afternoon|evening|night)", re.I)
MON = dict(jan=1, feb=2, mar=3, apr=4, may=5, jun=6, jul=7, aug=8, sep=9, oct=10, nov=11, dec=12)

def parse_incident(url, s):
    h1 = re.search(r"<h1>(.*?)</h1>", s, re.S)
    if not h1: return None
    tags = [tx(t) for t in re.findall(r'<span class="tag[^"]*">(.*?)</span>', s)]
    if "Cyber incident" not in tags: return None
    title = tx(h1.group(1))
    date = re.search(r'First reported <time datetime="([\d-]+)"', s)
    dl = {tx(a): tx(b) for a, b in re.findall(r"<dt>(.*?)</dt><dd>(.*?)</dd>", s, re.S)}
    srcs = re.findall(r'<li><a href="(https?://[^"]+)" rel="nofollow', s)
    crumbs = re.search(r'<nav class="crumbs".*?</nav>', s, re.S)
    country = ", ".join(tx(x) for x in re.findall(r'href="/country/[^"]+">(.*?)</a>', crumbs.group(0))) if crumbs else ""
    m = re.match(r"(.*?) — (.*?):\s*(.*)", title)
    who, kind, summ = m.groups() if m else (title, "", "")
    place = dl.get("Organization and place", "")
    if not country:
        country = "Global (online)" if place.lower().startswith("global") else "Not stated"
    slug = url.rstrip("/").rsplit("/", 1)[1]
    mm = re.search(r"-([a-z]{3})(\d{1,2})-(\d{4})$", slug)
    start = f"{mm.group(3)}-{MON[mm.group(1)]:02d}-{int(mm.group(2)):02d}" if mm and mm.group(1) in MON else "Not stated"
    when = dl.get("When it happened", "")
    tm = TIME.search(when)
    cause = dl.get("Cause", "")
    return {
        "Reported date": date.group(1) if date else time.strftime("%Y-%m-%d"), "Victim": who, "Country": country,
        "Location (as reported)": place, "Region": region(country), "Sector": dl.get("Sector", "") or "Not stated",
        "Incident type": kind, "Attack vector": vector(cause + " " + summ), "What happened": summ[:1].upper() + summ[1:],
        "Impact": dl.get("Impact", ""), "Threat actor": "Not named",
        "Severity": "Major" if any("Major" in t for t in tags) or kind.startswith(("Major", "Suspected major")) else "Standard",
        "Service outage": "Yes" if any("outage" in t.lower() for t in tags) else "No",
        "Incident start": start, "Time of day (as reported)": tm.group(0) if tm else "Not disclosed",
        "When it happened (as reported)": when, "Cause (as reported)": cause, "Primary sources": " | ".join(srcs),
        "Record": url, "Compiled by": "CyberOutages (live feed)", "Verification": "Unverified (live)",
    }

def main():
    # own_words also cleans rows restored from a site that was deployed before summaries existed
    live = [own_words(r) for r in json.loads(LIVE.read_text())] if LIVE.exists() else []
    import csv
    known = {r["Record"] for r in live}
    with open(ROOT / "data/attacks.csv", newline="", encoding="utf-8") as f:
        known |= {r["Record"] for r in csv.DictReader(f)}
    try:
        feed = get(FEED)
    except Exception as e:  # network trouble: keep what we have, the build still runs
        print("feed error:", e); LIVE.write_text(json.dumps(live, ensure_ascii=False)); return
    links = re.findall(r"<item>.*?<link>(.*?)</link>", feed, re.S)
    added = 0
    for url in links:
        url = html.unescape(url.strip())
        if url in known or "/incident/" not in url: continue
        try:
            row = parse_incident(url, get(url))
        except Exception as e:
            print("skip", url, e); continue
        time.sleep(1)
        known.add(url)
        if row: live.append(own_words(row)); added += 1
    live.sort(key=lambda r: r["Reported date"], reverse=True)
    LIVE.write_text(json.dumps(live, ensure_ascii=False, indent=0))
    print(f"feed items {len(links)}, new incidents {added}, live total {len(live)}")

if __name__ == "__main__":
    sys.exit(main())
