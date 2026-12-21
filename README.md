# Global Cyber Attack Monitor (terra-cyber-monitor)

Monitors and predicts global cyber attacks, runs spatial analysis and projects risk country by country.

An interactive WebGL dashboard of publicly reported cyber attacks worldwide: a live map and 3D globe,
filters on every dimension, spatial statistics (hot and cold spots, clusters, emerging trends) and
machine-learning models that rank which place and sector is most likely to report the next incident.

Built with React, deck.gl (WebGL) and ECharts. Hosted on GitHub Pages; no server needed.
Once Pages is on, the site is at https://gangulydrkuntal.github.io/terra-cyber-monitor/.

## What it does

| Area | Tools |
|---|---|
| Map | 2D map and 3D globe, incident points (pulsing rings for the last 3 days and live arrivals), KDE heatmap, 3D hexagon density, country choropleth, fly-to on click, month-by-month playback |
| Filters | date range, region, country, sector, attack family, vector, incident type, severity, outage, location precision, threat actor, source strength, free-text search; every chart and model re-runs on the filtered data; click bars to cross-filter |
| Spatial analysis | Getis-Ord Gi* hot and cold spots with FDR correction, emerging hot-spot trends (Mann–Kendall), global Moran's I, DBSCAN clustering with great-circle distance |
| ML and prediction | place × sector risk for the next 30 days (gradient boosting, logistic regression and ensemble, backtested against a recent-activity baseline), self-exciting (Hawkes-style) live risk score, permutation feature importance, TF-IDF + k-means attack-pattern clusters with an incident-similarity map, sector × vector association matrix, unusual-week detection |
| Live | an hourly GitHub Action reads the CyberOutages RSS feed, adds new incidents, re-runs the models and redeploys; open pages check for new data every 5 minutes |

## Data

`data/attacks.csv` is the curated 12-month log (December 2025 onward) compiled from
[CyberOutages](https://cyberoutages.com) incident records, the CSIS Significant Cyber Incidents list and
CM-Alliance roundups. Each row links to its primary sources.

Locations are the victim organisation's site or headquarters as reported, geocoded to city, US state or
country with the precision shown on every incident. They are not attacker locations.

**Boundaries.** The map uses Natural Earth's India point-of-view boundaries (1:10m, simplified), which
follow the Government of India's official map: all of Jammu & Kashmir and Ladakh (including Aksai Chin
and Gilgit-Baltistan) and Arunachal Pradesh are shown as part of India. See `pipeline/centroids.mjs`.

**Caveats.** These are reported incidents, not all attacks. US breach-notification portals and Japanese
company disclosures dominate; coverage grows sharply in November–December 2026; about 40% of US rows are
HHS healthcare breach filings. Predictions show where reporting is most likely to show the next incident.

### Source strength

Each incident is tagged by how well it is backed, from the links it cites: **Multiple kinds of source**
(two or more of official body, news, the organisation itself), **Official source only** (regulator or
breach-portal filing), **Victim's own statement only**, **News only**, or **List entry only** (CSIS /
CM-Alliance summaries with no link). The last three are drawn as hollow rings on the map and can be
filtered out under *Source strength*. Tagging is by website type, so it says how many independent kinds
of source exist, not whether each claim was checked; the validator agent does that.

## Run locally

```bash
npm install
pip install -r requirements.txt
npm run data      # geocode + spatial/ML pipeline -> public/data/*.json
npm run dev       # http://localhost:5173
```

`npm run live` pulls new incidents from the RSS feed into `data/live.json` before `npm run data`.

## Deploy

1. Settings → Pages → Source: **GitHub Actions**.
2. Merge to `main`. `.github/workflows/deploy.yml` builds and deploys, and then runs hourly.

The hourly job never commits; it keeps live incidents in the deployed `data/live.json`. Changes to code or
to `data/attacks.csv` go through pull requests. Add a ruleset on `main` with "Require a pull request
before merging" and the `guard` and `analyze` checks required, and leave auto-merge off. GitHub does not
let you approve your own pull request, so set required approvals to 0 while you are the only maintainer
and raise it to 1 when someone else joins; see SECURITY.md.

## Security

See [SECURITY.md](SECURITY.md): PR guard agent, pinned actions, CodeQL, Dependabot and the repository settings to turn on.

## Layout

```
data/attacks.csv           curated incident log
pipeline/centroids.mjs     country / US state centroids; copies the India-view map boundaries into public/data
pipeline/build_data.py     geocoding, sector grouping, prediction model, topics, anomalies
pipeline/fetch_live.py     hourly RSS collector
src/analysis.js            in-browser Gi*, Moran's I, Mann–Kendall, DBSCAN, Hawkes score, associations
src/MapPanel.jsx           deck.gl map and globe layers
src/App.jsx                dashboard layout, filters, charts
```

## License

MIT licence with an attribution requirement, see [LICENSE](LICENSE). You may use, change and share
this project, commercially or not, as long as you give visible credit to **Dr. Kuntal Ganguly** with a
link to this repository, for example:

> Based on Global Cyber Attack Monitor by Dr. Kuntal Ganguly (https://github.com/gangulydrkuntal/terra-cyber-monitor).

GitHub's "Cite this repository" button uses [CITATION.cff](CITATION.cff). Incident records summarise
public reports; each links to its sources.
