# Live feed job

**Purpose.** Show new incidents from the CyberOutages feed on the site once a day, without changing the repository.

**Trigger and schedule.** GitHub Action `deploy.yml`, as soon as the [publisher](publisher.md) saves checked incidents, plus every merge to `main`
and manual runs. A daily run set for 10:17 UTC is the backup; GitHub often starts it hours late. Skips quietly while GitHub Pages is off.

**Inputs.** `https://cyberoutages.com/feed.xml` and the incident pages it links to; the previously
deployed `data/live.json`.

**Steps.**
1. Restore the live incidents from the deployed site.
2. `pipeline/fetch_live.py` reads the feed, keeps items tagged *Cyber incident* that are not already in
   `data/attacks.csv`, and parses each incident page (title, dates, place, sector, sources).
   `pipeline/summarise.py` turns the facts into our own short summary; the source's wording is not kept.
3. Re-run the pipeline (`npm run data`) and `pipeline/build_agents.py --live-run`.
4. Build and deploy to GitHub Pages.

**Outputs.** An updated site and `data/live.json` on the site. Live incidents are marked as live in
the data and get a pulsing ring.

**Permissions and guardrails.** Read-only access to the repository contents; Pages write only; no
secrets; never commits; actions pinned to commit SHAs; feed text is escaped before display and only
http(s) links are kept.

**Human in the loop.** None for live rows; they are replaced by checked rows when the
[publisher](publisher.md) next runs. If the checked row has another link, the pair is listed in `same-incident.csv`.

**Logs and monitoring.** Actions tab → *Build and deploy dashboard*. The site header shows the latest
data date and when the page last checked for updates.

**Failure modes.** If the feed is unreachable the run keeps the previous live rows. If Pages is off the
build is skipped with a notice.

**Change history.**
- 2026-12-21: created (hourly); skip-while-Pages-off added.
- 2026-12-22: switched to daily at 09:17 UTC, as asked by the owner.
- 2026-12-23: summaries in our own words, also applied to live rows restored from the site.
- 2026-12-29: moved to 10:17 UTC, after the publisher.
- 2027-01-02: also starts as soon as the publisher saves checked incidents.
