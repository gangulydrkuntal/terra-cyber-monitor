// Read-only questions over the incident list and the prediction model, as plain functions.
// They take the page's own data, touch no page state and never write.

// argument name -> field on an incident. set_map_view uses the same names, so every filter works in both places.
export const FIELDS = {region: 'region', sector: 'sectorGroup', attack_family: 'family', vector: 'vector', incident_type: 'type', severity: 'severity', outage: 'outage', threat_actor: 'actor', source_strength: 'strength'};
export const GROUPS = ['country', 'us_state', 'region', 'sector', 'attack_family', 'vector', 'incident_type', 'severity', 'outage', 'source_strength', 'threat_actor', 'time_of_day', 'month', 'week'];

const same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
const countries = d => d.country.split(', ');

function monday(date) {
  const t = new Date(date + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  return t.toISOString().slice(0, 10);
}

const KEYS = {
  country: countries, us_state: d => d.usState ? [d.usState] : [], region: d => [d.region], sector: d => [d.sectorGroup],
  attack_family: d => [d.family], vector: d => [d.vector], severity: d => [d.severity], source_strength: d => [d.strength],
  incident_type: d => [d.type], outage: d => [d.outage], time_of_day: d => [d.timeOfDay || 'Not reported'],
  threat_actor: d => [d.actor], month: d => [d.date.slice(0, 7)], week: d => [monday(d.date)],
};

export function countBy(rows, group) {
  const m = new Map();
  for (const d of rows) for (const k of KEYS[group](d)) m.set(k, (m.get(k) || 0) + 1);
  const out = [...m].map(([value, incidents]) => ({value, incidents}));
  return group === 'month' || group === 'week' ? out.sort((a, b) => a.value.localeCompare(b.value)) : out.sort((a, b) => b.incidents - a.incidents);
}

/** Values the filters accept, so a wrong name gets a helpful refusal instead of an empty result. */
export function options(data) {
  const list = g => countBy(data, g).map(x => x.value);
  return {country: list('country'), us_state: list('us_state'), region: list('region'), sector: list('sector'), attack_family: list('attack_family'), vector: list('vector'), incident_type: list('incident_type'), severity: list('severity'), outage: list('outage'), threat_actor: list('threat_actor'), source_strength: list('source_strength')};
}

/** Check filter arguments. Returns {ok: true, args} with exact spellings, or {ok: false, reason, field}. */
export function checkFilters(data, args) {
  const opts = options(data), clean = {...args};
  for (const [field, allowed] of Object.entries(opts)) {
    if (args[field] == null) continue;
    const hit = allowed.find(v => same(v, args[field]));
    if (!hit) return {ok: false, field, reason: `No incidents are recorded under ${field.replace('_', ' ')} "${args[field]}". ${allowed.length <= 20 ? 'Known values: ' + allowed.join(', ') + '.' : 'Check the spelling; it may simply have no reported incidents.'}`};
    clean[field] = hit;
  }
  for (const f of ['from', 'to']) if (args[f] != null && !/^\d{4}-\d{2}-\d{2}$/.test(args[f])) return {ok: false, field: f, reason: `${f} must be a date like 2026-12-01.`};
  if (args.from && args.to && args.from > args.to) return {ok: false, field: 'from', reason: 'The start date is after the end date.'};
  return {ok: true, args: clean};
}

export function filterRows(data, a) {
  const q = (a.text || '').trim().toLowerCase();
  return data.filter(d => {
    if (a.from && d.date < a.from) return false;
    if (a.to && d.date > a.to) return false;
    if (a.country && !countries(d).includes(a.country)) return false;
    if (a.us_state && d.usState !== a.us_state) return false;
    for (const [arg, key] of Object.entries(FIELDS)) if (a[arg] && d[key] !== a[arg]) return false;
    // the same fields the page's own search box looks in
    if (q && !(d.victim + ' ' + d.what + ' ' + d.place + ' ' + d.actor + ' ' + d.sector).toLowerCase().includes(q)) return false;
    return true;
  });
}

export const brief = d => ({
  id: d.id, date: d.date, organisation: d.victim, place: d.place, sector: d.sectorGroup, attack: d.type, vector: d.vector,
  severity: d.severity, outage: d.outage, threatActor: d.actor, summary: d.what, sourceStrength: d.strength,
  sources: [...new Set([d.record, ...d.sources].filter(u => /^https?:\/\//.test(u || '')))].slice(0, 3),
});

/** The same headline numbers the dashboard shows above the map. */
export const headline = rows => ({
  incidents: rows.length, countries: new Set(rows.flatMap(countries).filter(c => c !== 'Not stated' && !c.startsWith('Global'))).size,
  major: rows.filter(d => d.severity === 'Major').length,
  causedOutages: rows.filter(d => d.outage === 'Yes').length, ransomware: rows.filter(d => d.vector === 'Ransomware').length,
});

// An empty text search must not read as "none reported": the word may belong to a filter instead.
const textNote = (data, a, rows) => a.text && !rows.length && filterRows(data, {...a, text: ''}).length
  ? {note: `No incident uses the words "${a.text}", but the text search covers only the organisation, summary, place, threat actor and sector. This does not show that there were none. Try the outage, incident_type, vector or attack_family filter without text.`} : {};

export function search(data, args) {
  const c = checkFilters(data, args);
  if (!c.ok) return c;
  const rows = filterRows(data, c.args).sort((a, b) => b.date.localeCompare(a.date));
  const limit = args.limit || 8;
  return {ok: true, total: rows.length, shown: Math.min(limit, rows.length), order: 'newest first', ...textNote(data, c.args, rows), headline: headline(rows), incidents: rows.slice(0, limit).map(brief)};
}

export function tally(data, args) {
  const c = checkFilters(data, args);
  if (!c.ok) return c;
  const rows = filterRows(data, c.args), groups = countBy(rows, args.group_by);
  const timed = args.group_by === 'month' || args.group_by === 'week', limit = args.limit || 12;
  return {ok: true, total: rows.length, headline: headline(rows), groupedBy: args.group_by, groupCount: groups.length, groups: timed ? groups.slice(-Math.max(limit, 13)) : groups.slice(0, limit)};
}

const pct = p => p > 0.99 ? 'over 99%' : p < 0.01 ? 'under 1%' : `${Math.round(p * 100)}%`;

export function predictions(model, args) {
  const p = model.predictions, places = [...new Set(p.cells.map(c => c.place))], sectors = [...new Set(p.cells.map(c => c.sector))];
  let place = null, sector = null;
  if (args.place) {
    place = places.find(x => same(x, args.place)) || places.find(x => same(x, `US · ${args.place}`)); // states are stored as "US · Texas"
    if (!place) return {ok: false, field: 'place', reason: `The model has no score for "${args.place}". It scores only countries and US states with enough reported incidents. No score does not mean safe.`};
  }
  if (args.sector) {
    sector = sectors.find(x => same(x, args.sector));
    if (!sector) return {ok: false, field: 'sector', reason: `Unknown sector "${args.sector}". Known values: ${sectors.join(', ')}.`};
  }
  const rows = p.cells.filter(c => (!place || c.place === place) && (!sector || c.sector === sector)).sort((a, b) => b.prob - a.prob);
  const used = p.backtest.models.find(m => m.name === p.backtest.used), base = p.backtest.models.find(m => m.name.startsWith('Baseline'));
  const overall = place && p.places.find(x => x.place === place);
  return {
    ok: true, meaning: `Chance that at least one incident is publicly reported there in the ${p.horizonDays} days after ${p.asOf}. It is not a forecast of who will be attacked.`,
    ...(overall ? {anySector: {place, chance: pct(overall.prob)}} : {}),
    rows: rows.slice(0, args.limit || 8).map(c => ({place: c.place, sector: c.sector, chance: pct(c.prob), incidentsLast90Days: c.cell90, placeLast90Days: c.place90, sectorLast90Days: c.sector90, daysSinceLast: c.daysSince})),
    backtest: {model: used.name, rocAuc: +used.rocAuc.toFixed(2), prAuc: +used.prAuc.toFixed(2), top25HitRate: pct(used.precisionAt25), baselinePrAuc: +base.prAuc.toFixed(2), baselineTop25HitRate: pct(base.precisionAt25)},
  };
}

export const CAVEATS = [
  'These are publicly reported incidents, not all attacks.',
  'The United States (breach portals) and Japan (company disclosures) report most, so they dominate counts, hot spots and predictions.',
  'Coverage grows sharply in November and December 2026, so recent rises partly reflect more sources.',
  'About 40% of US rows are healthcare breach filings, which inflates US healthcare.',
  'Locations are the affected organisation, never the attacker. Many are only country or state level.',
  'Threat actor and time of day are rarely published.',
];
