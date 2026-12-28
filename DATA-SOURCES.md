# Data sources and credits

This project records facts about cyber incidents (who, where, when, what kind, how many) and
describes them in its own words. It does not claim any rights in the sources below, and none of
them endorses this project. The project's own licences do not cover them.

## Incident reports

| Source | Used for | Terms and credit |
|---|---|---|
| [CyberOutages](https://cyberoutages.com), published by [IT RoundTable](https://itroundtable.co/) | Most incidents, and the daily live feed | No reuse licence found on the site (checked 23 December 2026). Facts only, each linked to its CyberOutages record |
| [Have I Been Pwned](https://haveibeenpwned.com/) | Breach dates and numbers of exposed email addresses, received through CyberOutages | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Adapted: shortened, reworded and mapped |
| [CSIS Significant Cyber Incidents](https://www.csis.org/programs/strategic-technologies-program/significant-cyber-incidents) | State-level incidents | [Reprinting needs permission](https://www.csis.org/about/media/reprint-permissions). Facts only, linked to the list |
| [CM-Alliance](https://www.cm-alliance.com/cybersecurity-blog/dec-2025-biggest-cyber-attacks-ransomware-attacks-and-data-breaches) | Some December 2025 incidents | No reuse terms found. Facts only, linked to the article |
| News sites, company notices and regulators | Primary sources for each incident | Linked, not copied |

## Locations and maps

| Source | Used for | Terms and credit |
|---|---|---|
| [GeoNames](https://www.geonames.org/), through the geonamescache package | City positions | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [Natural Earth](https://www.naturalearthdata.com/) | Country outlines (India point of view) | Public domain |
| US provider register (NPPES) and US Census geocoder | US healthcare addresses | US government data |
| [Wikidata](https://www.wikidata.org/) | Head offices elsewhere | CC0 |

The software libraries this project uses keep their own licences. The agent runtime in `public/runtime/` is Apache 2.0.

## How summaries are written

`pipeline/summarise.py` reads a source's text only to pick out facts, such as the number of people,
the kinds of data and the services hit, then builds new sentences from them. The source's own
sentences are not stored or shown. The pipeline applies this to every new row before it is published.

## Something wrong?

If you own a source listed here and want a credit changed or a record removed, please open an issue
on this repository.
