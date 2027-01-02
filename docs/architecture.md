# Architecture

The dashboard is a static site: all analysis that follows the filters runs in the browser, and
everything heavier is computed ahead of time by a Python pipeline. There is no server or database.

## Data flow

1. **Collect.** The collector agent (daily) adds newly reported incidents to the project's incident log.
   The live feed job (part of every site build) reads the CyberOutages RSS feed directly.
2. **Check.** The validator agent (daily) cross-checks sources and records a verification status.
3. **Publish.** The publisher agent (daily) runs `pipeline/sync_log.py`, which copies the rows the validator marked
   *Confirmed* or *Partly confirmed*, in our own words, to data files on the `tracker-data` branch. *Unverified*, *Single source* and
   *Disputed* rows stay in the tracker. `pipeline/merge_tracker.py` checks the files and adds them to `data/` in the build.
   A checked row replaces the live feed's row for the same incident, by its link or through `data/same-incident.csv`.
4. **Build.** `npm run data` runs the pipeline:
   - `pipeline/centroids.mjs`: country and US-state centres; copies the India point-of-view boundaries
     into `public/data/countries.json`.
   - `pipeline/build_data.py`: geocoding (with `data/geocode-cache.csv`), sector groups, source
     strength, the 30-day prediction model, text topics and unusual weeks. Writes
     `public/data/incidents.json` and `model.json`.
   - `pipeline/build_agents.py`: turns `data/agent-log.md` into `public/data/agents.json` for the pop-up.
5. **Deploy.** `vite build` produces `dist/`, which `deploy.yml` publishes to GitHub Pages.
6. **In the browser.** `src/analysis.js` re-runs Gi*, Moran's I, emerging trends, DBSCAN and the live
   risk score whenever a filter changes. Open pages check for new data every 5 minutes.

## Workflows

| Workflow | Trigger | Permissions | Does |
|---|---|---|---|
| `deploy.yml` | push to `main`, `start-build.yml`, daily 10:17 UTC (backup), manual | read contents, write Pages | checked incidents from `tracker-data`, live feed, pipeline, build, deploy; skips while Pages is off; never commits |
| `start-build.yml` (on `tracker-data`) | push to `tracker-data` | start workflows | starts `deploy.yml` on `main` as soon as checked incidents are saved |
| `pr-guard.yml` | every pull request | read contents, write PR labels and comments | screens the PR without running its code |
| `codeql.yml` | push, pull request, weekly | read contents and actions, write security events | static analysis of JavaScript, Python and workflows |
| `geolocate.yml` | manual | read contents | head-office lookups; uploads the cache as an artifact, never commits |
| `traffic-snapshot.yml` | daily | read contents | saves repository traffic beyond GitHub's 14 days (needs `TRAFFIC_TOKEN`) |

All third-party actions are pinned to full commit SHAs.

## Front end

| File | Role |
|---|---|
| `src/main.jsx` | loads data, polls for updates, mounts the app and the Agents at work launcher |
| `src/App.jsx` | layout, filters, map toolbar menus, stat boxes, tabs and charts |
| `src/MapPanel.jsx` | deck.gl map and globe layers, tooltips |
| `src/analysis.js` | spatial statistics and the land-constrained point spread |
| `src/AgentOps.jsx` | the Agents at work pop-up |
| `src/Chart.jsx` | ECharts wrapper |
| `src/visits.js` | counts one visit per browser per day through the download count of a GitHub release file; only on the live site |
