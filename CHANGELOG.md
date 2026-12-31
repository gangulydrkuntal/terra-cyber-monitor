# Changelog

## 2026-12-31

- Blinking rings appear on the map only while the month-by-month time-lapse plays, on the newest 3 days of each month
  shown. The rest of the time the map is still.
- The time-lapse shows its last month for as long as the others.
- A click or tap up to about 10 pixels from a dot's centre opens its incident.

## 2026-12-30

- The live site counts visits through the public download count of a small GitHub release file, once a day per browser
  and without cookies. README says how it works and how to opt out.
- Fixed: the incident window on the map stayed open. It now closes with a click or tap anywhere outside it, with Escape,
  or with its × button, which was hidden behind the Layers button on phones. Dragging or zooming keeps it open.
- The whole blinking ring opens its incident, not only the small dot in the middle.
- Clicks on the map are no longer lost on devices that draw slowly.

## 2026-12-29

- Fixed: the page froze for several seconds while loading and after each filter change, because keeping stacked dots on
  land became slow as incidents were added. Every dot is still in the same place.
- "Ask the monitor" answers questions about outages. It can also filter by incident type, source strength and threat
  actor, and it sees the same headline numbers as the page.
- It reads everyday words such as "hospitals", "UK" or "zero-day" as the data's own categories and says which one it used.
  Location precision, time of day and check status are filters too.
- A word search for "outage" uses the outage field, so it no longer answers 0. Other category words do the same when no
  incident contains them.
- Refreshing the page always loads the newest assistant; browsers could keep an old one for ten minutes.
- Counts it gives after changing the map are always for the new view; on slow devices they could be for the old one.
- The assistant's window can be resized, made bigger and minimised.
- Fixed: 72 incidents taken from roundup pages were drawn in the wrong city (Seoul, Saint-Mandé or Columbus), because
  rows sharing one record link also shared one saved location. Each now has its own.
- 366 incidents found by the Collector and marked Confirmed or Partly confirmed by the Validator are on the map, dated
  3 to 29 December 2026. 122 of them were shown before as unchecked live entries and now appear once, as checked.
- From now on, newly checked incidents are added to the map every day without a pull request (publisher agent). The daily
  build runs at 10:17 UTC instead of 09:17.

## 2026-12-28

- "Ask the monitor": an assistant of two agents that runs in the visitor's browser, answers from the site's data and
  steers the map. It runs on the visitor's own AI key, which they can change or remove in the panel.
- The map's pulse animation slows down on devices that draw slowly, so the page stays responsive.
- README opens with an animated tour of the dashboard instead of a static screenshot.
- Agent pages call the Collector and Validator "scheduled AI agents".

## 2026-12-23

- Licence changed to non-commercial: PolyForm Noncommercial 1.0.0 for code, CC BY-NC 4.0 for text,
  summaries and charts. Copies taken earlier keep the former MIT-with-attribution licence.
- Incident descriptions rewritten in our own words by `pipeline/summarise.py`; the live feed job uses it too.
- Source credits added in DATA-SOURCES.md and on the site, including Have I Been Pwned (CC BY 4.0).
- Attack-pattern groups shift because they are now built from the new summaries.

## 2026-12-22

- Live feed job now runs daily at 09:17 UTC instead of hourly.

## 2026-12-21

- Dashboard released: map and globe, filters, spatial analysis, 30-day prediction, attack patterns,
  Agents at work pop-up (PR #1).
- Map toolbar with Sectors, Dates and Layers menus; phone filter drawer; colour dots by sector.
- Head-office locations from public registers for 72 incidents; Washington-residents filings fixed.
- Source-strength tag and filter; single-source incidents drawn hollow (PR #2).
- Deploy skips while GitHub Pages is off; Dependabot grouped, minor and patch only; PR guard fixes (PR #2).
- Licence: MIT with attribution to Dr. Kuntal Ganguly; CITATION.cff (PR #17).
- Documentation: README, architecture, methods, data dictionary, one page per agent.
