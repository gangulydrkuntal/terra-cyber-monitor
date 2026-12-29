// The operations the assistant's agents can call on this page, as website_<name> tools.
// agent-manifest.json loads this module. Every action is a read, or a change to the map view that
// the visitor can undo with the page's own controls. Nothing here sends, stores or deletes anything.
import {CAVEATS, EXTRA_FIELDS, FIELDS, GROUPS, MEANINGS, checkFilters, countBy, headline, options, predictions, search, tally, understood} from './queries.js';

const page = () => globalThis.CyberMonitor;
// src/pageApi.js sets CyberMonitor once the data has loaded, which can be after the chat is ready.
const whenLoaded = run => async args => {
  for (let i = 0; i < 100 && !globalThis.CyberMonitor; i++) await new Promise(r => setTimeout(r, 200));
  return page() ? run(args) : {ok: false, reason: 'The incident data has not loaded. Reload the page and try again.'};
};
const text = (description, maxLength = 80) => ({type: 'string', maxLength, description});
const FILTERS = {
  country: text('Country name in English, such as Japan.'),
  us_state: text('US state name, such as Texas.'),
  region: text('World region, from website_get_monitor_state.'),
  sector: text('Sector, from website_get_monitor_state.'),
  attack_family: text('Ransomware, Data breach, Supply chain or Other attack.'),
  vector: text('Attack vector, from website_get_monitor_state.'),
  incident_type: text('Such as Data breach or Cyberattack; values from website_get_monitor_state.'),
  severity: text('Major or Standard.'),
  outage: text('Yes for incidents reported to have disrupted services, No, or Not stated. Use this for any question about outages, downtime or disruption, never the text filter.'),
  threat_actor: text('Exact name of the group, such as a ransomware gang.'),
  source_strength: text('Kind of source, from website_get_monitor_state.'),
  from: text('First date, YYYY-MM-DD.', 10),
  to: text('Last date, YYYY-MM-DD.', 10),
  location_precision: text('How exact the location is; values from website_get_monitor_state.'),
  time_of_day: text('Night, Morning, Afternoon, Evening or Not reported.'),
  check_status: text('Confirmed or Partly confirmed by the validator, Unverified (live) for new entries nobody has checked, or Curated log, not cross-checked for the older list.'),
  text: text('Words to find in the organisation, summary, place, threat actor, sector, impact or cause.'),
};
const LAYERS = {incidents: 'points', heatmap: 'heat', hexagons: 'hex', country_totals: 'choropleth', hot_spots: 'gistar', clusters: 'clusters', predicted_risk: 'risk'};
const layerNames = keys => Object.keys(LAYERS).filter(n => keys.includes(LAYERS[n]));
const object = (properties, required = []) => ({type: 'object', additionalProperties: false, required, properties});
const weekday = iso => `${iso} (${new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', {weekday: 'short', timeZone: 'UTC'})})`;
const range = data => { const d = data.map(x => x.date).sort(); return {from: d[0], to: d[d.length - 1]}; };
const viewNow = v => ({...v, layers: layerNames(v.layers), headline: headline(page().shown())});

function getState() {
  const p = page(), data = p.data(), r = range(data), {country, us_state, threat_actor, ...values} = options(data);
  return {
    today: weekday(new Date().toISOString().slice(0, 10)), dataFrom: weekday(r.from), dataTo: weekday(r.to),
    totalIncidents: data.length, countriesWithIncidents: country.length, view: viewNow(p.view()), filterMeanings: MEANINGS, filterValues: values, caveats: CAVEATS,
  };
}

function hotSpots() {
  const h = page().hotSpots(), v = page().view();
  return {
    method: 'Getis-Ord Gi* with false-discovery-rate correction, on the incidents the page shows now', incidentsShown: v.incidentsShown,
    filters: v.filters, from: v.from, to: v.to, spatiallyClustered: h.moran ? h.moran.p < 0.01 : null, hotSpotCells: h.cells.length,
    hotSpots: h.cells.slice(0, 10).map(c => ({places: countBy(c.items, 'country').slice(0, 2).map(x => x.value), mainPlace: mode(c.items.map(d => d.place)), incidents: c.n, z: +c.z.toFixed(2), confidence: `${c.conf}%`, trend: c.label || 'Not labelled'})),
  };
}
function mode(list) {
  const m = {};
  for (const x of list) m[x] = (m[x] || 0) + 1;
  return Object.entries(m).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
}

async function setMapView(a) {
  const p = page(), data = p.data(), r = range(data);
  const c = checkFilters(data, a);
  if (!c.ok) return c;
  const f = c.args, filters = {};
  const last = f.to || (a.reset ? r.to : p.view().to), first = f.from || (a.reset ? r.from : p.view().from);
  if (first > last || first > r.to || last < r.from) return {ok: false, field: 'from', reason: `The page holds incidents from ${r.from} to ${r.to}. Choose dates in that range, with the start before the end.`};
  for (const [arg, key] of Object.entries({country: 'country', ...FIELDS})) if (f[arg]) filters[key] = [f[arg]];
  const next = {reset: !!a.reset, filters, from: f.from && (f.from < r.from ? r.from : f.from), to: f.to && (f.to > r.to ? r.to : f.to), search: f.text, mode: a.view && (a.view === 'globe' ? 'globe' : 'map'), layers: a.layers && a.layers.map(l => LAYERS[l])};
  if (f.country) {
    const spots = data.filter(d => d.lon != null && d.country === f.country);
    if (spots.length) {
      // a country-level point sits at the country's centre; else use the middle incident
      const at = spots.find(d => d.precision === 'country') || spots[Math.floor(spots.length / 2)];
      // on a wide screen the chat covers the right of the map, so aim a little east to keep the country in view
      next.flyTo = [at.lon + (globalThis.innerWidth > 1100 ? 14 : 0), at.lat, 3.5];
    }
  }
  return {ok: true, ...understood(c), view: viewNow(await p.setView(next))};
}

async function showIncident({id}) {
  const d = await page().openIncident(id);
  if (!d) return {ok: false, field: 'id', reason: 'There is no incident with that id. Search again and use an id from the result.'};
  return {ok: true, opened: {id: d.id, date: d.date, organisation: d.victim, place: d.place}, onMap: d.lon != null};
}

// the page itself has no filter for US state, time of day or check status
const VIEW_FILTERS = Object.fromEntries(Object.entries(FILTERS).filter(([name]) => name !== 'us_state' && !(name in EXTRA_FIELDS)));
VIEW_FILTERS.text = text('Words for the page search box, which looks in the organisation, summary, place, threat actor and sector.');

export const ACTIONS = [
  {
    name: 'get_monitor_state', effect: 'read', execute: getState, inputSchema: object({}),
    description: "Read today's date, the dates the data covers, what the page shows now with the headline numbers above the map, the values each filter accepts, and the data's caveats. Call it first when a question uses a relative date, or a region, sector or vector name.",
  },
  {
    name: 'search_incidents', effect: 'read', execute: a => search(page().data(), a),
    inputSchema: object({...FILTERS, limit: {type: 'integer', minimum: 1, maximum: 15, description: 'How many to return, 8 if left out.'}}),
    description: 'Find reported incidents, newest first, with date, organisation, place, attack, summary, source strength and source links. Returns the total too. Does not change the page.',
  },
  {
    name: 'count_incidents', effect: 'read', execute: a => tally(page().data(), a),
    inputSchema: object({group_by: {type: 'string', enum: GROUPS, description: 'What to count by.'}, ...FILTERS, limit: {type: 'integer', minimum: 1, maximum: 40, description: 'How many groups, 12 if left out.'}}, ['group_by']),
    description: 'Count reported incidents by country, sector, vector, outage, month and so on, with optional filters. Use it for rankings, trends and comparisons. The headline part holds the same totals as the numbers above the map: incidents, major, caused outages and ransomware. Does not change the page.',
  },
  {
    name: 'set_map_view', effect: 'write', execute: setMapView,
    inputSchema: object({
      reset: {type: 'boolean', description: 'Clear all current filters first. Use true unless the visitor wants to add to them.'},
      ...VIEW_FILTERS,
      view: {type: 'string', enum: ['map', 'globe'], description: '2D map or 3D globe.'},
      layers: {type: 'array', maxItems: 7, items: {type: 'string', enum: Object.keys(LAYERS)}, description: 'The layers to show; the others are hidden. heatmap and hexagons need the 2D map.'},
    }),
    description: "Change what the dashboard's map and charts show: filters, dates, 2D or 3D, and layers. Call it when the visitor asks to see something on the map. The visitor can undo it with the page's own controls. Returns the new view and how many incidents it shows.",
  },
  {
    name: 'show_incident', effect: 'write', execute: showIncident,
    inputSchema: object({id: text('Incident id from website_search_incidents in this turn.', 40)}, ['id']),
    description: "Open one incident's details on the map. Call it only when the visitor asks to see that incident.",
  },
  {
    name: 'get_predictions', effect: 'read', execute: a => predictions(page().model(), a),
    inputSchema: object({place: text('Country or US state. Leave out for all places.'), sector: text('Sector name. Leave out for all sectors.'), limit: {type: 'integer', minimum: 1, maximum: 20, description: 'How many rows, 8 if left out.'}}),
    description: 'Read the 30-day model: the chance that an incident is publicly reported for a place and sector, the recent counts behind it, and how the model did in its backtest.',
  },
  {
    name: 'get_hot_spots', effect: 'read', execute: hotSpots, inputSchema: object({}),
    description: 'Read the statistically significant hot spots for the incidents the page shows now, with trend. They follow the page filters.',
  },
];

export function registerActions(actions) {
  for (const a of ACTIONS) actions.register({...a, execute: whenLoaded(a.execute)});
}
