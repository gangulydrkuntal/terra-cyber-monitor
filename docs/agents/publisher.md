# Publisher

**Purpose.** Put newly checked incidents on the map every day, without a pull request for each batch.

**Trigger and schedule.** Scheduled AI agent, daily at 09:53 London, after the validator. Each push starts the
site's build straight away.

**Inputs.** The project's incident log, the live incidents on the site (`data/live.json`), `data/` on `main`.

**Steps.**
1. `pipeline/sync_log.py --out data/tracker` picks the rows the validator marked *Confirmed* or *Partly
   confirmed* that differ from the log on `main`, with the validator's corrections, and rewrites them in our
   own words. A collector row that lost its status is listed as *Withdrawn*; a row of the original log stays
   as it is until it is *Confirmed* or *Partly confirmed*.
2. Judge the likely duplicates of live incidents that the script prints, and check where new incidents are drawn.
3. Merge the files into a scratch copy, build the data and run `npm test`.
4. Push the files to the `tracker-data` branch.

The push runs `start-build.yml`, a small workflow on that branch that starts `deploy.yml` on `main`. `deploy.yml`
reads the files, and `pipeline/merge_tracker.py` checks them and adds them to the
data for that build.

**Outputs.** Three data files on the `tracker-data` branch: `verified.csv`, `same-incident.csv` and
`geocode-cache.csv`. The branch also holds `start-build.yml`, which the agent leaves alone.

**Permissions and guardrails.** Writes only to `tracker-data`, never to `main`. The build takes only the three
named files from that branch and runs no code from it. It refuses a file with other columns, an unchecked
status, links that are not http(s), markup, impossible dates or coordinates, or that takes out more than a
tenth of the log.

**Human in the loop.** None for checked incidents, as chosen by the owner. Code and everything else on `main`
still change only through pull requests the owner merges. To stop publishing, delete the `tracker-data` branch
and pause the agent; the next build then uses `main` alone.

**Logs and monitoring.** One line per run in the run log, with the model and times. The agent also saves the
estimated cost and output tokens of every finished run to a table, because a run cannot read its own. The
branch's history shows each day's change.

**Failure modes.** If the files are refused, the build stops and the site keeps its last version. If the agent
does not run, the site keeps the last published files. If a push does not start the build, the daily build picks
the files up later.

**Change history.**
- 2026-12-29: created.
- 2026-12-30: model, time and cost logged for each run.
- 2026-12-30: corrections to rows of the original log are published too, not only their status.
- 2027-01-02: each push starts the site build at once; runs at 09:53 London.
