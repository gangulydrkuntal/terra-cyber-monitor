# Global Cyber Attack Monitor

Monitors and predicts global cyber attacks, runs spatial analysis and projects risk country by country.

**Live site:** https://gangulydrkuntal.github.io/terra-cyber-monitor/ (once GitHub Pages is on)
· **Author:** Dr. Kuntal Ganguly · **Licence:** non-commercial ([details](#licence-and-citation))

![Animated tour of the dashboard: 2D map, hotspots, 3D globe, sector filters, 30-day prediction, the Ask the monitor assistant and the agents at work](docs/img/dashboard.gif)

An interactive WebGL dashboard of 1,100+ publicly reported cyber incidents since December 2025. Every
number, chart and model follows the filters you choose, and a small team of agents keeps the data fresh
and checked.

## Features

| Area | What you get |
|---|---|
| Map | 2D map and 3D globe; incident dots coloured by attack family or sector; heatmap, 3D hexagon density, country totals; fly-to and detail panel on click; month-by-month time-lapse with blinking rings on each month's newest incidents |
| Filters | Sectors, Dates and Layers menus on the map; side panel (a drawer on phones) for region, country, attack family, vector, incident type, severity, outage, location precision, threat actor, source strength and free text |
| Spatial analysis | Getis-Ord Gi* hot and cold spots with false-discovery-rate control, emerging hot-spot trends, global Moran's I, DBSCAN clusters |
| Prediction | chance of at least one reported incident in the next 30 days for every place × sector pair, backtested against a simple baseline |
| Patterns | attack-pattern clusters from incident text, sector × vector associations, unusual weeks |
| Ask the monitor | an assistant that runs in your browser with your own AI key: ask about incidents, trends and the prediction, or have it set up the map |
| Agents at work | a pop-up that replays how each incident was found, checked and mapped |


## Agents

| Agent | What it does | Runs | Page |
|---|---|---|---|
| Collector | Finds newly reported attacks and adds them as *Unverified* | Daily 07:41 London | [collector](docs/agents/collector.md) |
| Validator | Cross-checks sources and marks each incident Confirmed, Partly confirmed, Single source or Disputed | Daily 08:41 London | [validator](docs/agents/validator.md) |
| Publisher | Puts newly confirmed incidents on the map | Daily 09:23 London | [publisher](docs/agents/publisher.md) |
| Live feed job | Reads the CyberOutages RSS feed and redeploys the site with new incidents | Daily 10:17 UTC | [live-feed](docs/agents/live-feed.md) |
| Ask the monitor | Answers visitors' questions from the site's data and steers the map | When a visitor asks | [ask-the-monitor](docs/agents/ask-the-monitor.md) |
| PR guard | Screens every pull request for secrets, prompt injection, risky workflow changes and suspicious accounts | Every pull request | [pr-guard](docs/agents/pr-guard.md) |
| Head-office finder | Looks up victims' head-office addresses in public registers | By hand | [head-office-finder](docs/agents/head-office-finder.md) |

Every agent page follows the same template: purpose, trigger, inputs and outputs, steps, permissions and
guardrails, human approval, logs, failure modes and change history.

## Data

`data/attacks.csv` is the curated log, compiled from [CyberOutages](https://cyberoutages.com) incident
records, the CSIS Significant Cyber Incidents list and CM-Alliance roundups, plus incidents the Collector found
in news and official notices and the Validator confirmed. Each row links to the record it came from. Summaries are in our own words; see [DATA-SOURCES.md](DATA-SOURCES.md) for credits.

- **Locations** are the victim organisation's site or head office, never the attacker's. Each incident
  shows its precision (street address, city, US state or country) and where the location came from.
- **Source strength** tags each incident by the kinds of source behind it (official filing, news, the
  organisation's own statement). Single-source incidents are hollow rings on the map.
- **Boundaries** use Natural Earth's India point-of-view boundaries, which follow the Government of
  India's official map.
- **Caveats.** These are reported incidents, not all attacks. US breach portals and Japanese company
  disclosures dominate, and coverage grows sharply from November 2026, so the map partly shows where
  reporting happens. See [methods](docs/methods.md#caveats).

## Security and contributing

Changes reach `main` only through pull requests that the owner merges; nothing merges automatically.
See [SECURITY.md](SECURITY.md) for the protections and the repository settings to turn on, and
[CHANGELOG.md](CHANGELOG.md) for what changed when.

## Visitor count

The live site counts visits with GitHub alone. Once a day, each browser requests a tiny file attached to the
[visit counter release](https://github.com/gangulydrkuntal/terra-cyber-monitor/releases/tag/visit-counter), and the
file's public download count is the number of visits. No cookies are sent and no visitor details are collected by this
project. To leave your own browser out, open the
[site with `#dont-count-me`](https://gangulydrkuntal.github.io/terra-cyber-monitor/#dont-count-me) once.

## Layout

```
data/            incident log, geocode cache, agent run log
docs/            architecture, methods, data dictionary, one page per agent
pipeline/        Python and Node data pipeline (geocoding, ML, live feed, head-office lookups)
public/          static files, the generated data the site loads, and the assistant:
                 agent-manifest.json, cyber_monitor.hocon, assistant/ (actions, panel), runtime/ (third party)
src/             React app: App.jsx (layout, filters, charts), MapPanel.jsx (deck.gl),
                 analysis.js (in-browser statistics), AgentOps.jsx (agents pop-up)
.github/         workflows, PR guard script, Dependabot, CODEOWNERS
```

## Licence and citation

This project is for **non-commercial use**.

- **Code:** [PolyForm Noncommercial 1.0.0](LICENSE).
- **Agent runtime:** `public/runtime/` is copied from [agentic-web](https://github.com/cognizant-ai-labs/agentic-web) under
  [Apache 2.0](public/runtime/LICENSE.txt). `public/assistant/site.js` and `public/cyber_monitor.hocon` adapt its templates.
- **Text, documentation, summaries and charts:** [CC BY-NC 4.0](LICENSE-CONTENT.md).
- **Third-party data:** stays under its owners' terms, see [DATA-SOURCES.md](DATA-SOURCES.md). Includes
  data from [Have I Been Pwned](https://haveibeenpwned.com/) and [GeoNames](https://www.geonames.org/),
  both [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Give visible credit to **Dr. Kuntal Ganguly** with a link to this repository, for example:

> Based on Global Cyber Attack Monitor by Dr. Kuntal Ganguly (https://github.com/gangulydrkuntal/terra-cyber-monitor).

For commercial use, ask the author first. GitHub's "Cite this repository" button uses
[CITATION.cff](CITATION.cff).
