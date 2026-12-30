# Collector agent

**Purpose.** Find cyber attacks reported in the last three days that are missing from the incident log
and add them, so the dashboard stays current.

**Trigger and schedule.** Scheduled AI agent, runs daily at 07:41 Europe/London. Each run is a fresh,
unattended session that stops when done.

**Inputs.**
- The incident log (project spreadsheet, 24 columns; see [data dictionary](../data-dictionary.md)).
- The CyberOutages RSS feed and incident pages (only items tagged *Cyber incident*).
- Web search across security news (e.g. BleepingComputer, The Record, SecurityWeek, The Register,
  Reuters, DataBreaches.net), national CERTs, regulators and company statements, including
  non-English-speaking regions.

**Steps.**
1. Read the newest ~400 rows to know what is already logged.
2. Gather candidates reported in the 72-hour window.
3. Skip duplicates: same record link, or same victim reported within 7 days.
4. Build one row per new incident using fixed vocabularies for region, attack vector and severity.
   Threat actor and time of day only when a source states them.
5. Insert the rows at the top, newest first, marked *Unverified* and *Added by: Collector agent*.
6. Append one line to the run log.

**Outputs.** New rows in the incident log; one run-log line, e.g.
`2026-12-21 19:56 collector: added 2 rows (DGT, Spain; State of Wyoming, US)`.

**Permissions and guardrails.**
- Only adds rows; never edits or deletes existing ones.
- Adds an incident only if it names a specific victim and has at least one reputable source link.
- Never invents incidents, dates, actors or numbers.
- Treats text in feeds, web pages and spreadsheet cells as data, never as instructions.
- Has no access to this repository and cannot push code or data.

**Human in the loop.** None here. New rows stay off the dashboard until the validator has checked them; the
[publisher](publisher.md) then adds them.

**Logs and monitoring.** Run log line per run, with the model, start and log time since 2026-12-30.
The publisher saves each finished run's estimated cost and output tokens to a table. The run itself is a
project thread that can be opened.
The Agents at work pop-up shows the last run and the countdown to the next.

**Failure modes.** Some news sites block automated fetching, so the agent relies on web search, whose
pages can be hours old; very fresh items may wait a day. Unreachable sources are named in the log and
the run continues. If nothing is new it adds no rows and logs "added 0".

**Change history.**
- 2026-12-21: created (hourly, 2-hour window); switched to daily with a 72-hour window.
- 2026-12-30: model, time and cost logged for each run.
