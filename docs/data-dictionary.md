# Data dictionary

## `data/attacks.csv` (incident log)

| Column | Meaning |
|---|---|
| Reported date | Date the incident was first publicly reported (YYYY-MM-DD) |
| Victim | Organisation affected, as named in the report |
| Country | Victim's country (several separated by commas) |
| Location (as reported) | Place text from the source, e.g. city or "Washington residents" |
| Region | North America, Europe, Asia-Pacific, Latin America, Middle East & Africa, Global, Multiple |
| Sector | Sector as reported |
| Incident type | e.g. Data breach, Ransomware, Service disruption |
| Attack vector | How the attack worked, if disclosed |
| What happened | One-line summary |
| Impact | People affected, services hit, costs |
| Threat actor | Named group, if any |
| Severity | Major or Standard |
| Service outage | Yes, No or Not stated |
| Incident start | When the attack began, if known |
| Time of day (as reported) | Rarely published |
| When it happened (as reported) | Free-text timing from the source |
| Cause (as reported) | Root cause, if stated |
| Primary sources | Source links separated by `\|` |
| Record | Link to the compiled record (e.g. CyberOutages page) |
| Compiled by | Which list or agent added the row |

## `data/geocode-cache.csv` (reviewed locations)

`key` (record link, or victim and date), `victim`, `country`, `lat`, `lon`, `precision` (site, hq,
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
| `live` | Added by the hourly live feed rather than the curated log |
