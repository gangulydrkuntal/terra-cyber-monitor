# Head-office finder

**Purpose.** Place incidents at the victim organisation's real head-office or site address instead of
a city, state or country centre.

**Trigger and schedule.** By hand: `python3 pipeline/geolocate.py --lookup` locally, or the
`geolocate.yml` GitHub Action (Actions → geolocate → Run workflow, optionally for one country).

**Inputs.** `data/attacks.csv`; public registers:
- US national provider register (NPPES) for healthcare providers, only when the state is known;
- US Census geocoder to turn an address into coordinates;
- Wikidata for headquarters coordinates elsewhere;
- GeoNames towns (with `--towns`) for explicit "Town, State" mentions in reports.

**Steps.**
1. Skip vague victims ("multiple organisations", "unnamed") and rows already resolved.
2. Look the victim up; compare names (legal suffixes ignored).
3. Accept a match as `ok` only when the name matches closely and there is a single address in the right
   state; otherwise store it as `review` with the reason.
4. Save progress to `data/geocode-cache.csv` every 25 lookups.

**Outputs.** Rows in `data/geocode-cache.csv` (see [data dictionary](../data-dictionary.md)). The
Action uploads the file as an artifact and never commits. The pipeline uses only `ok` rows, and the
dashboard shows the precision and source on every point.

**Permissions and guardrails.** Read-only repository access; no secrets; a generic User-Agent without
personal contact details; waits between requests and honours rate limits. The US company register
(SEC) is skipped because it requires a personal contact address.

**Human in the loop.** The owner reviews `review` rows (accept or reject) and brings the updated cache
in through a pull request.

**Logs and monitoring.** Progress lines in the run output; the Actions run page; status counts printed
at the end.

**Failure modes.** Large chains have many sites, so their head office is used only when unambiguous.
Wikidata may rate-limit shared networks; run it from GitHub Actions instead.

**Change history.**
- 2026-12-21: created; 72 US head-office addresses accepted, 79 held for review; "Washington
  residents" filings moved off Washington state.
