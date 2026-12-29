# Data dictionary

## `data/attacks.csv` (incident log)

| Column | Meaning |
|---|---|
| Reported date | Date the incident was first publicly reported (YYYY-MM-DD) |
| Victim | Organisation affected, as named in the report |
| Country | Victim's country (several separated by commas) |
| Location (as reported) | Place name only, e.g. city or "Washington residents" |
| Region | North America, Europe, Asia-Pacific, Latin America, Middle East & Africa, Global, Multiple |
| Sector | Sector as reported |
| Incident type | e.g. Data breach, Ransomware, Service disruption |
| Attack vector | How the attack worked, if disclosed |
| What happened | One-line summary in our own words, built by `pipeline/summarise.py` |
| Impact | Kinds of data, services and amounts mentioned in reports; may be empty |
| Threat actor | Named group, if any |
| Severity | Major or Standard |
| Service outage | Yes, No or Not stated |
| Incident start | When the attack began, if known |
| Time of day (as reported) | Rarely published |
| When it happened (as reported) | Start date, or the month if that is all that is known |
| Cause (as reported) | Short standard phrase based on the attack vector |
| Primary sources | Source links separated by `\|` |
| Record | Link to the compiled record (e.g. CyberOutages page) |
| Compiled by | Which list or agent added the row |
| Summary by | `terra-cyber-monitor` once the row is in our own words; rows without it are converted when the site is built |
| Verification | The validator's result: Confirmed or Partly confirmed. Empty for rows of the original log it has not reached |

## `data/same-incident.csv` (live rows already in the log)

`victim`, `live record` (link of the live feed row), `log record` (link of the same incident in the log). The live row is
left off the site, so an incident reported under two links counts once. Pairs are added by hand.

## `data/geocode-cache.csv` (reviewed locations)

`key` (record link, or victim and date when rows share a link), `victim`, `country`, `lat`, `lon`, `precision` (site, hq,
city, state, country), `label`, `source`, `confidence` (name match 0–1), `status` (ok, review,
rejected; only ok is used), `note`.

## Fields added by the pipeline (`public/data/incidents.json`)

| Field | Meaning |
|---|---|
| `sectorGroup` | One of 14 sector groups, e.g. Healthcare, Technology & cloud |
| `type` | Normalised incident type (attack family is derived in the browser) |
| `lat`, `lon`, `precision`, `place` | Location used on the map |
| `locSource`, `locConfidence` | Where the location came from and the name-match score |
| `usState` | US state used for prediction |
| `strength`, `nSources` | Source strength category and number of distinct source websites |
| `topic` | Attack-pattern cluster |
| `verification` | The validator's result, *Unverified (live)* for live rows, or empty |
| `live` | Added by the daily live feed rather than the curated log |
