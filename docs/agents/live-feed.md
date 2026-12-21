# Live feed job

**Purpose.** Show new incidents on the site within the hour, without changing the repository.

**Trigger and schedule.** GitHub Action `deploy.yml`, hourly at minute 17, plus every merge to `main`
and manual runs. Skips quietly while GitHub Pages is off.

**Inputs.** `https://cyberoutages.com/feed.xml` and the incident pages it links to; the previously
deployed `data/live.json`.

**Steps.**
1. Restore the live incidents from the deployed site.
2. `pipeline/fetch_live.py` reads the feed, keeps items tagged *Cyber incident* that are not already in
   `data/attacks.csv`, and parses each incident page (title, dates, place, sector, sources).
3. Re-run the pipeline (`npm run data`) and `pipeline/build_agents.py --live-run`.
4. Build and deploy to GitHub Pages.

**Outputs.** An updated site and `data/live.json` on the site. Live incidents are marked as live in
the data and get a pulsing ring.

**Permissions and guardrails.** Read-only access to the repository contents; Pages write only; no
secrets; never commits; actions pinned to commit SHAs; feed text is escaped before display and only
http(s) links are kept.

**Human in the loop.** None for live rows; they are replaced by reviewed rows when the log is next
merged.

**Logs and monitoring.** Actions tab → *Build and deploy dashboard*. The site header shows the latest
data date and when the page last checked for updates.

**Failure modes.** If the feed is unreachable the run keeps the previous live rows. If Pages is off the
build is skipped with a notice.

**Change history.**
- 2026-12-21: created; skip-while-Pages-off added.
