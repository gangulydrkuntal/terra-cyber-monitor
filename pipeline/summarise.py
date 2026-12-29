"""Describe each incident in this project's own words.

Source sites own the wording of their write-ups; the facts in them are free to use. This module reads
a source's text only to pick out facts (how many people, which kinds of data, which services, any
amount stolen) and builds new, short sentences from them. The source's sentences are not kept.

fetch_live.py uses it for every new feed item and build_data.py for any row that has not been through
it, so copied text cannot reach the site. To convert rows before committing them:

    python3 pipeline/summarise.py            # rewrites data/attacks.csv in place
"""
import csv, re, sys
from pathlib import Path

MARK, OWN = "Summary by", "terra-cyber-monitor"

# ---------------------------------------------------------------- facts
NUM = r"(?P<n>\d[\d,]*(?:\.\d+)?)(?:\s?(?P<mag>million|billion|M|k)\b)?(?P<plus>\+)?"
QUAL = r"(?P<q>up to|at least|more than|over|nearly|almost|about|around|roughly|approximately|some|~)?\s*"
UNITS = [("email addresses", r"email[- ]addresses"), ("Washington residents", r"Washington residents"), ("Texas residents", r"Texas residents"),
         ("accounts", r"accounts"), ("records", r"records|entries|sets of data"), ("files", r"files"),
         ("patients", r"patients"), ("students", r"students"), ("customers", r"customers|shoppers|subscribers|clients|insured|policyholders"),
         ("members", r"members"), ("employees", r"employees|staff|workers"), ("users", r"users"), ("people", r"people|individuals|residents|persons|citizens|taxpayers|donors|drivers|passengers|guests|applicants|candidates|holders|investors|bondholders|foreigners|consumers|recipients|congregants|practitioners|owners")]
PEOPLE = {"patients", "students", "customers", "members", "employees", "users"}
GROUP = r"staff|employees|contractors|partners|agents|suppliers|customers|clients|patients|bondholders|students"
COUNT = re.compile(QUAL + NUM + r"\s+(?P<mid>(?:(?!and\b|by\b|in\b|at\b|from\b|to\b|for\b|after\b|\d|transfers\b)[\w’'&.-]+,?\s+(?:and\s+)?){0,5}?)(?P<unit>" + "|".join(p for _, p in UNITS) + r")\b", re.I)
MONEY = re.compile(QUAL + r"(?P<cur>US\$|\$|€|£|¥|Rs\.?\s?)" + NUM, re.I)
LOSS = re.compile(r"stol|steal|theft|divert|drain|fraud|siphon|loss|redeem|\blost\b", re.I)
NEG = re.compile(r"\b(no|not|nor|none|without|never|except|unaffected|cannot|excluding|excluded|unlikely|apart from|other than|safe|secure)\b|n[’']t\b", re.I)
ADVICE = re.compile(r"\b(reset|change|changing|recommend\w*|advis\w*|urg\w*|asked|warn\w*|must)\b", re.I)
HEDGE = re.compile(r"\b(may|might|possibl[ey]|potential\w*|suspected|at risk|likely|believed|claim\w*)\b", re.I)
EXPOSED = re.compile(r"expos|leak|tak(e|en)\b|stol|steal|access|cop(y|ied)|download|includ|obtain|involv|compromis|cover|exfiltrat|publish|quer(y|ied)|breach", re.I)
DISRUPT = re.compile(r"offline|unavailab|suspend|\bdown\b|disrupt|stop|halt|clos|shut|restrict|interrupt|outage|lost|block|delay|paus", re.I)

DATA = [("names", r"(?<!domain )(?<!host )\bnames?\b"),
        ("contact details", r"\b(e-?mail|postal|home|delivery|billing) address|\baddresses\b(?! space)|(tele)?phone numbers?|contact (details|data|information)"),
        ("dates of birth", r"dates? of birth|birth ?dates?|birth years?"),
        ("identity or tax numbers", r"social security|national id|passport|licen[cs]e (number|detail)|PESEL|tax id|identity[- ]document|identification number|id numbers?|government id|resident registration"),
        ("bank or payment details", r"bank (account|detail)|account and routing|(credit|debit|payment|bank)[- ]card|masked card|cardholder|financial account|payment (data|detail|information)|IBAN"),
        ("passwords or login details", r"passwords?|login (id|data|detail|credential)|credentials|api keys?|access keys?"),
        ("health information", r"medical (record|information|data|histor)|health (information|data|insurance)|treatment|diagnos|prescription|clinical (data|information)"),
        ("order or booking details", r"order (number|detail|histor|information|record)|purchase|booking (detail|information|record|data)|reservation"),
        ("customer enquiries or messages", r"inquir|enquir|message (content|excerpt)|support (ticket|record|case)"),
        ("staff records", r"(employee|staff|payroll|personnel|HR) (data|record|information|number)")]
SERVICES = [("websites or online services", r"website|\bsites?\b|portal|online|web shop|web service|login"),
            ("mobile apps", r"\bapps?\b"), ("phone lines", r"\bphones?\b|telephon|call cent"), ("email", r"\bemail\b(?! address)"),
            ("payments or banking", r"payment|banking|\bATM|card terminal|online checkout|payroll"),
            ("patient care", r"appointments|surger|operations (postponed|cancelled)|ambulance|emergency (department|admission)|patient care|outpatient"),
            ("offices or shops", r"\boffices\b|(stores|shops) (closed|shut)|librar(y|ies) (closed|shut)"),
            ("production or deliveries", r"\bproduction (line|site|halt|stop|system)|factor(y|ies)|deliveries|shipment"),
            ("cloud or hosting services", r"cloud|hosting|servers?"), ("teaching", r"classes|campus|semester")]

def sentences(t):
    return [s for s in re.split(r"(?<=[.;!?])\s+|;\s*", t or "") if s.strip()]

def listing(xs):
    return xs[0] if len(xs) == 1 else ", ".join(xs[:-1]) + " and " + xs[-1]

def _amount(m):
    q = {"~": "about", "some": "about", "roughly": "about", "around": "about", "approximately": "about", "over": "more than", "nearly": "almost"}.get((m["q"] or "").lower(), (m["q"] or "").lower())
    if m["plus"]: q = "more than"
    mag = {"m": " million", "k": ",000"}.get((m["mag"] or "").lower(), " " + m["mag"].lower() if m["mag"] else "")
    return (q + " " if q else ""), m["n"].rstrip(",") + mag

def find_count(headline):
    """Number of people, accounts or records, from the headline only: figures deeper in a report are
    often the size of the organisation, not of the incident."""
    for m in COUNT.finditer(headline):
        before = headline[:m.start()]
        if before.endswith(("$", "€", "£", "¥", "-", ".")) or re.search(r"\b(version|v)$", before): continue
        if re.fullmatch(r"20[012]\d", m["n"]): continue   # a year
        unit = next(u for u, p in UNITS if re.fullmatch(p, m["unit"], re.I))
        if unit in PEOPLE and re.match(r"\s+records\b", headline[m.end():], re.I): unit = "records"  # "customer and staff records"
        # "customers and staff": the figure covers both groups
        if unit in PEOPLE and re.match(r"(,| and) (?!\d)[\w-]+", headline[m.end():]) and re.match(r"(, [\w-]+)* and (" + GROUP + r")\b", headline[m.end():], re.I): unit = "people"
        q, n = _amount(m)
        return q + n, unit
    return None

def find_loss(text):
    for s in sentences(text):
        if NEG.search(s) or not LOSS.search(s): continue
        m = MONEY.search(s)
        if m and LOSS.search(s[max(0, m.start() - 60):m.end() + 60]):
            q, n = _amount(m)
            return q + m["cur"].strip() + (" " if m["cur"][0] in "Rr" else "") + n
    return None

def mentioned(table, text, cue):
    out = []
    for s in sentences(text):
        if NEG.search(s) or ADVICE.search(s) or not cue.search(s): continue
        out += [name for name, rx in table if name not in out and re.search(rx, s, re.I)]
    return [name for name, _ in table if name in out]

# ---------------------------------------------------------------- wording
HOW = {"Hacking (unspecified)": " after hacking", "Unauthorized access (unspecified)": " involving unauthorised access",
       "Supply chain/third party": " involving a supplier or other third party", "Vulnerability exploitation": " through a software weakness",
       "Phishing/social engineering": " involving phishing or social engineering", "Stolen credentials": " involving stolen login details",
       "Insider": " involving an insider", "Misconfiguration/exposure": " caused by an exposed or misconfigured system"}
CAUSE = {"Ransomware": "Ransomware.", "DDoS": "Traffic flood (denial of service).", "Hacking (unspecified)": "Hacking, method not specified.",
         "Unauthorized access (unspecified)": "Unauthorised access, method not specified.", "Supply chain/third party": "Compromise at a supplier or other third party.",
         "Vulnerability exploitation": "Weakness in software was exploited.", "Phishing/social engineering": "Phishing or social engineering.",
         "Stolen credentials": "Stolen login details.", "Insider": "Insider activity.", "Misconfiguration/exposure": "Exposed or misconfigured system.",
         "Wiper/destructive": "Destructive malware."}

def lead(kind, vector):
    k = kind.lower()
    maybe = "suspected" in k or "claimed" in k or "attempted" in k
    breach = any(w in k for w in ("breach", "data theft", "data extortion", "leak", "exposure"))
    if vector == "Ransomware": s = "ransomware attack" + (" with a data breach" if breach else "")
    elif vector == "DDoS": s = "denial-of-service attack"
    elif breach: s = "data breach"
    elif "espionage" in k: s = "espionage campaign"
    elif re.match(r"ot\b", k) or "(ot)" in k: s = "attack on industrial control systems"
    elif "supply-chain" in k: s = "supply-chain attack"
    elif "exploit" in k: s = "exploit"
    elif "unauthor" in k or "intrusion" in k: s = "intrusion"
    else: s = "cyberattack"
    s = ("suspected " if maybe else "") + s
    return s[0].upper() + s[1:]

def month_only(when):
    m = re.search(r"\b(20\d\d-\d\d)(-\d\d)?\b", when)
    if m: return m.group(0)
    m = re.search(r"\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(?:\d{1,2},?\s+)?(20\d\d)\b", when)
    return f"{m.group(1)} {m.group(2)}" if m else "Not stated"

def own_words(r):
    """Return the row with its descriptive fields rewritten from extracted facts. Safe to call twice."""
    if r.get(MARK) == OWN: return r
    r = dict(r)
    head, imp = r.get("What happened") or "", r.get("Impact") or ""
    kind, vector = r.get("Incident type") or "", r.get("Attack vector") or ""
    s = lead(kind, vector) + HOW.get(vector, "")
    c = find_count(head)
    if c:
        verb = "exposing" if c[1] in ("email addresses", "accounts", "records", "files") and "breach" in s.lower() else "affecting"
        s += ", " + ("possibly " if HEDGE.search(head) or s.startswith("Suspected") else "") + f"{verb} {c[0]} {c[1]}"
    text = head + ". " + imp
    notes = []
    loss = find_loss(text)
    if loss: notes.append(f"Reported amount involved: {loss}.")
    hhs_500 = "/hhs-" in (r.get("Record") or "") and c and re.fullmatch(r"(at least )?50[01]", c[0])
    if hhs_500: notes.append("Health organisations often file 500 as a placeholder, so the final number may be higher.")
    if re.search(r"breach|theft|leak|extortion|exposure", kind + " " + head, re.I) or EXPOSED.search(head):
        d = mentioned(DATA, text, EXPOSED)
        if d: notes.append(f"Data mentioned in reports: {listing(d)}.")
    if r.get("Service outage") == "Yes":
        v = mentioned(SERVICES, text, DISRUPT)
        s += ". Services were disrupted"
        if v: notes.append(f"Disruption mentioned in reports: {listing(v)}.")
    start = r.get("Incident start") or ""
    r.update({"What happened": s + ".", "Impact": " ".join(notes), "Cause (as reported)": CAUSE.get(vector, "Not disclosed."),
              "When it happened (as reported)": start if re.match(r"\d{4}-", start) else month_only(r.get("When it happened (as reported)") or ""),
              "Location (as reported)": short_place(r.get("Country") or "", r.get("Location (as reported)") or ""), MARK: OWN})
    return r

def short_place(country, loc):
    """Keep the place name and drop the description around it, as long as the map position stays the same."""
    from build_data import geocode
    want = geocode(country, loc)
    if want[2] == "none": return country
    for cand in (re.split(r"\s*[(;]", loc)[0].strip(), want[3], country):
        if cand and (len(cand) <= 60 or cand == country) and geocode(country, cand) == want: return cand
    return "Country level"

def main():
    p = Path(__file__).resolve().parent.parent / "data/attacks.csv"
    with open(p, newline="", encoding="utf-8") as f:
        rd = csv.DictReader(f); cols = list(rd.fieldnames); rows = [own_words(r) for r in rd]
    if MARK not in cols: cols.append(MARK)
    with open(p, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, cols, lineterminator="\n"); w.writeheader(); w.writerows(rows)
    print(len(rows), "rows in our own words")

if __name__ == "__main__":
    sys.exit(main())
