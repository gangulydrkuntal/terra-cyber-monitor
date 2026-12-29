# Methods

## Locations

Each incident is placed at the victim organisation's location, never the attacker's, at the best
precision available:

1. **Head-office or site address** from public registers: the US national provider register (NPPES)
   for healthcare providers, geocoded with the US Census geocoder, and Wikidata for organisations
   elsewhere. A match is used only when the name matches and there is a single address in the right
   state; uncertain matches are kept in `data/geocode-cache.csv` with status `review` and are not used.
2. **City** when the report names a town (GeoNames places with 1,000+ people).
3. **US state** or **country** centre otherwise.

"Washington residents" filings on the Washington Attorney General's list say where affected people
live, not where the organisation is, so they are placed at country level unless an address is found.
Points that share a centre are spread in a small spiral that stays on land for display only; the
analysis uses the real location.

## Incident summaries

Summaries are built by fixed rules, not copied. `pipeline/summarise.py` takes the incident type and attack
vector, the count given in the source's headline, and the kinds of data and services its report mentions,
and writes a new sentence. Sentences containing a negative ("passwords were not included") are skipped, so
a summary can leave out something a report mentions. Follow the source links for the full account.

## Source strength

From the websites each incident cites, links are classed as official (regulators, breach portals,
government sites), news, or the organisation itself. An incident is **Multiple kinds of source** when
two or more classes appear, otherwise **Official source only**, **News only**, **Victim's own statement
only**, or **List entry only** when it comes from a curated list without links. This measures
independence of sources, not whether each claim was checked; that is the validator's job.

## Spatial analysis (in the browser, follows the filters)

- **Hot and cold spots:** Getis-Ord Gi* on a latitude/longitude grid (default 4°, 1,500 km distance
  band, log-transformed counts) with Benjamini–Hochberg false-discovery-rate control, the method behind
  ArcGIS Pro's Hot Spot Analysis. Cold spots are rarely significant because the data is very skewed.
- **Emerging hot spots:** a Mann–Kendall trend test on each hot cell's monthly counts gives New,
  Intensifying, Persistent, Diminishing or Sporadic, simplified from ESRI's Emerging Hot Spot Analysis.
- **Global Moran's I** tests whether incidents cluster at all.
- **DBSCAN** with great-circle distance finds dense clusters of any shape.

## Prediction: next 30 days

**What it predicts.** For every place × sector pair (countries, and US states inside the US), the
chance that at least one attack is publicly reported there in the next 30 days. It does not predict
which organisation, the attack type or the day.

**Features.** Counts over the last 30 and 90 days for the pair, its place and its sector; recency-
weighted counts; days since the pair's last incident; share of major incidents; overall momentum. This
is the self-exciting ("near-repeat") idea used in crime forecasting and cyber-insurance models.

**Models.** Gradient boosting, logistic regression and their average are trained on two-week snapshots
and tested on the three most recent held-out windows against a baseline that ranks by recent activity
only. The model with the best precision–recall AUC is used.

**Latest backtest (29 Dec 2026, live rows included).** Average of the two models: ROC AUC 0.80, PR AUC 0.33;
baseline 0.71 and 0.33. Only about 9% of pairs have an incident in any 30-day window. Among the top 25 picks, 55%
were hit against 69% for the baseline, so the model's advantage is across the whole ranking rather than at the
very top.

**How to read it.** Treat it as a watch list, not a forecast of specific attacks. A high score means
the pair is very likely to report another incident soon given its recent run. Low scores mean "quiet in
the data", not "safe". Because Japan and the US are covered most heavily, the model partly predicts where
reporting happens.

**Ways to improve it.** A longer history, adjusting for each country's reporting rate, and outside
signals such as CISA's Known Exploited Vulnerabilities list or ransomware leak-site counts.

## Patterns

- **Attack patterns:** our summaries (what happened, cause, vector) as TF-IDF vectors, reduced with SVD
  and grouped with k-means.
- **Sector × vector:** adjusted standardised residuals of a chi-square test; cells beyond ±1.96 occur
  more or less often than chance at p < 0.05.
- **Unusual weeks:** more than 3.5 robust z-scores above the rolling 8-week median.

## Caveats

- These are reported incidents, not all attacks. Reporting rules differ by country, so the US (breach
  notification portals) and Japan (company disclosures) dominate.
- Coverage grows sharply in November–December 2026, so recent spikes partly reflect more sources.
- About 40% of US rows are healthcare breach filings to the HHS portal.
- Time of day and threat actor are rarely published.
