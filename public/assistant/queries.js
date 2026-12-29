// Read-only questions over the incident list and the prediction model, as plain functions.
// They take the page's own data, touch no page state and never write.

// argument name -> field on an incident. The page has these filters too, so set_map_view takes them all.
export const FIELDS = {region: 'region', sector: 'sectorGroup', attack_family: 'family', vector: 'vector', incident_type: 'type', severity: 'severity', outage: 'outage', threat_actor: 'actor', source_strength: 'strength', location_precision: 'precision'};
// The page has no filter for these, so only search_incidents and count_incidents take them.
export const EXTRA_FIELDS = {time_of_day: d => d.timeOfDay || 'Not reported', check_status: d => d.verification || 'Curated log, not cross-checked'};
// What each filter means, for the assistant. tests/assistant.test.mjs fails if a filter has no entry.
export const MEANINGS = {
  country: "Country of the affected organisation, never the attacker's.", us_state: 'US state of the affected organisation.', region: 'World region.',
  sector: 'Industry of the affected organisation, in broad groups.',
  attack_family: 'The four colours on the map. Use this for ransomware and supply chain questions.',
  vector: 'How the attackers got in, where reported. Use this for phishing, DDoS, stolen logins, insiders and software flaws.',
  incident_type: 'How the report labels it. It rarely says Ransomware or DDoS; use attack_family or vector for those.',
  severity: 'Major or Standard.', outage: 'Whether services were reported disrupted. Use this for outages, downtime and disruption.',
  threat_actor: 'Named attacker group. Most incidents name none.', source_strength: 'What kinds of source back the incident.',
  location_precision: 'How exact the map position is: hq, city, state, country, multi or none.',
  time_of_day: 'When it happened, if reported. Most incidents do not say.', check_status: 'Whether the validator cross-checked it, or it is a new live-feed entry that nobody has checked yet.',
  text: 'Words in the organisation, summary, place, group, sector, impact or cause. Use it for a name or for kinds of data such as passwords.',
};

// Everyday words for the data's own names. Only for words with one clear meaning here.
const WORDS = {
  country: {'United Kingdom': 'uk, u.k., great britain, britain, england, scotland, wales, northern ireland', 'United States': 'us, u.s., usa, u.s.a., america, united states of america', 'South Korea': 'korea, republic of korea', 'Türkiye': 'turkey, turkiye', 'Netherlands': 'holland, the netherlands', 'United Arab Emirates': 'uae', 'Czechia': 'czech republic'},
  sector: {
    'Healthcare': 'health, health care, hospital, clinic, doctor, medical, pharmacy, nhs', 'Government & public': 'government, public sector, council, police, ministry, city hall',
    'Finance & insurance': 'finance, financial, financial services, bank, banking, insurance, insurer, crypto', 'Technology & cloud': 'technology, tech, it, software, cloud',
    'Retail & e-commerce': 'retail, retailer, shop, store, supermarket, e-commerce, ecommerce, online shop', 'Energy & utilities': 'energy, utility, utilities, power, electricity, water, gas, oil',
    'Education': 'school, university, college', 'Transport & logistics': 'transport, transportation, logistics, airline, airport, aviation, rail, railway, shipping, delivery',
    'Media & entertainment': 'media, entertainment, news, newspaper, television, tv, gaming', 'Manufacturing': 'manufacturer, factory, industrial, automotive, car maker',
    'Food & agriculture': 'food, agriculture, farming, restaurant', 'Telecom': 'telecoms, telecommunications, telephone, mobile operator, internet provider', 'Business & professional': 'professional services, consulting, legal, law firm',
  },
  attack_family: {'Ransomware': 'ransom', 'Supply chain': 'supplier, third party, third-party', 'Data breach': 'breach, data leak, leak'},
  vector: {'Supply chain/third party': 'supply chain, supplier, third party, third-party', 'Vulnerability exploitation': 'vulnerability, zero-day, zero day, exploit, software flaw', 'Phishing/social engineering': 'phishing, social engineering', 'Stolen credentials': 'stolen login, stolen password, password, credential', 'DDoS': 'denial of service, denial-of-service', 'Misconfiguration/exposure': 'misconfiguration, exposed, exposed database', 'Insider': 'employee, insider threat', 'Ransomware': 'ransom'},
  region: {'Asia-Pacific': 'asia, asia pacific, apac, oceania', 'Middle East & Africa': 'middle east, africa, mea', 'Latin America': 'south america, latam', 'Europe': 'eu'},
  outage: {Yes: 'true, outage, disrupted, disruption, downtime', No: 'false'},
  severity: {Major: 'serious, severe, critical, high', Standard: 'minor, low'},
  check_status: {'Unverified (live)': 'unverified, live, new, unchecked', 'Confirmed': 'verified, validated', 'Partly confirmed': 'partly verified', 'Curated log, not cross-checked': 'log, curated log'},
  time_of_day: {'Night (00–06)': 'night, overnight', 'Morning (06–12)': 'morning', 'Afternoon (12–18)': 'afternoon', 'Evening (18–24)': 'evening'},
  location_precision: {hq: 'head office, headquarters', multi: 'multiple', none: 'unknown'},
};
const plain = v => String(v ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const single = v => v.replace(/ies$/, 'y').replace(/s$/, '');

/** The data's own value for what was asked, or undefined. */
export function resolve(field, asked, allowed) {
  const want = plain(asked);
  const hit = allowed.find(v => plain(v) === want);
  if (hit) return hit;
  for (const [value, words] of Object.entries(WORDS[field] || {})) {
    if (allowed.includes(value) && words.split(', ').some(w => w === want || single(w) === single(want))) return value;
  }
  return undefined;
}
export const GROUPS = ['country', 'us_state', 'region', 'sector', 'attack_family', 'vector', 'incident_type', 'severity', 'outage', 'source_strength', 'threat_actor', 'time_of_day', 'check_status', 'location_precision', 'month', 'week'];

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
  incident_type: d => [d.type], outage: d => [d.outage], time_of_day: d => [EXTRA_FIELDS.time_of_day(d)], check_status: d => [EXTRA_FIELDS.check_status(d)], location_precision: d => [d.precision],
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
  return {country: list('country'), us_state: list('us_state'), region: list('region'), sector: list('sector'), attack_family: list('attack_family'), vector: list('vector'), incident_type: list('incident_type'), severity: list('severity'), outage: list('outage'), threat_actor: list('threat_actor'), source_strength: list('source_strength'), location_precision: list('location_precision'), time_of_day: list('time_of_day'), check_status: list('check_status')};
}

// AI models often put a category into the text search, such as text "outage". The incidents do not use that word,
// so it would find nothing. Move such words to the filter that holds the fact and search only for what is left.
const OUTAGE = /\b(outages?|disrupt\w*|downtime|offline)\b/;
const FILLER = /\b(outages?|disrupt\w*|downtime|offline|caus\w*|services?|related|reported|incidents?|events?|data|an?|the|with|of|to|that|and|or|no|not|without)\b/g;
function moveText(data, clean, understoodAs) {
  let asked = plain(clean.text);
  if (OUTAGE.test(asked)) {
    if (clean.outage == null) clean.outage = /\b(no|not|without)\b/.test(asked) ? 'No' : 'Yes';
    asked = asked.replace(FILLER, ' ').replace(/[^\p{L}\p{N}.&' -]/gu, ' ').replace(/(^|\s)[-.&'\s]+(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
    clean.text = asked;
    understoodAs.text = `outage: ${clean.outage}${asked ? `, and the words "${asked}"` : ''}`;
  }
  if (!asked || filterRows(data, {text: asked}).length) return;
  const opts = options(data);
  for (const field of ['country', 'vector', 'attack_family', 'sector', 'region', 'severity', 'incident_type']) {
    const value = resolve(field, asked, opts[field]);
    if (!value || (clean[field] != null && resolve(field, clean[field], opts[field]) !== value)) continue;
    clean[field] = value;
    clean.text = '';
    understoodAs.text = [clean.outage && understoodAs.text ? `outage: ${clean.outage}` : '', `${field}: ${value}`].filter(Boolean).join(', ');
    return;
  }
}

/** Check filter arguments. Returns {ok: true, args} with exact spellings, or {ok: false, reason, field}. */
export function checkFilters(data, args) {
  const opts = options(data), clean = {...args}, understoodAs = {};
  if (args.text) moveText(data, clean, understoodAs);
  // the reports label few of these by type, so the type filter alone would badly undercount them
  if (['ransomware', 'ddos'].includes(plain(args.incident_type)) && !args.vector) {
    clean.vector = plain(args.incident_type) === 'ddos' ? 'DDoS' : 'Ransomware';
    delete clean.incident_type;
    understoodAs.incident_type = `vector: ${clean.vector}`;
  }
  for (const [field, allowed] of Object.entries(opts)) {
    if (clean[field] == null) continue;
    const hit = resolve(field, clean[field], allowed);
    if (!hit) return {ok: false, field, reason: `No incidents are recorded under ${field.replace('_', ' ')} "${args[field]}". ${allowed.length <= 20 ? 'Known values: ' + allowed.join(', ') + '.' : 'Check the spelling; it may simply have no reported incidents.'}`};
    if (plain(hit) !== plain(clean[field])) understoodAs[field] = hit;
    clean[field] = hit;
  }
  for (const f of ['from', 'to']) if (args[f] != null && !/^\d{4}-\d{2}-\d{2}$/.test(args[f])) return {ok: false, field: f, reason: `${f} must be a date like 2026-12-01.`};
  if (args.from && args.to && args.from > args.to) return {ok: false, field: 'from', reason: 'The start date is after the end date.'};
  return {ok: true, args: clean, ...(Object.keys(understoodAs).length ? {understoodAs} : {})};
}

export function filterRows(data, a) {
  let q = plain(a.text);
  if (q.length > 5) q = q.replace(/s$/, ''); // hospitals also finds hospital
  return data.filter(d => {
    if (a.from && d.date < a.from) return false;
    if (a.to && d.date > a.to) return false;
    if (a.country && !countries(d).includes(a.country)) return false;
    if (a.us_state && d.usState !== a.us_state) return false;
    for (const [arg, key] of Object.entries(FIELDS)) if (a[arg] && d[key] !== a[arg]) return false;
    for (const [arg, read] of Object.entries(EXTRA_FIELDS)) if (a[arg] && read(d) !== a[arg]) return false;
    // the page's own search box looks in the first five of these
    if (q && !plain([d.victim, d.what, d.place, d.actor, d.sector, d.sectorGroup, d.impact, d.cause].join(' ')).includes(q)) return false;
    return true;
  });
}

export const brief = d => ({
  id: d.id, date: d.date, organisation: d.victim, place: d.place, sector: d.sectorGroup, attack: d.type, vector: d.vector,
  severity: d.severity, outage: d.outage, impact: d.impact || 'Not reported', timeOfDay: d.timeOfDay || 'Not reported', checkStatus: EXTRA_FIELDS.check_status(d), threatActor: d.actor, summary: d.what, sourceStrength: d.strength,
  sources: [...new Set([d.record, ...d.sources].filter(u => /^https?:\/\//.test(u || '')))].slice(0, 3),
});

/** The same headline numbers the dashboard shows above the map. */
export const headline = rows => ({
  incidents: rows.length, countries: new Set(rows.flatMap(countries).filter(c => c !== 'Not stated' && !c.startsWith('Global'))).size,
  major: rows.filter(d => d.severity === 'Major').length,
  causedOutages: rows.filter(d => d.outage === 'Yes').length, ransomware: rows.filter(d => d.vector === 'Ransomware').length,
});

// Tell the assistant which of its words were read as something else.
export const understood = c => c.understoodAs ? {understoodAs: c.understoodAs} : {};

// An empty text search must not read as "none reported": the word may belong to a filter instead.
const textNote = (data, a, rows) => a.text && !rows.length && filterRows(data, {...a, text: ''}).length
  ? {note: `No incident uses the words "${a.text}", but the text search covers only the organisation, summary, place, threat actor, sector, impact and cause. This does not show that there were none. Try the outage, incident_type, vector or attack_family filter without text.`} : {};

export function search(data, args) {
  const c = checkFilters(data, args);
  if (!c.ok) return c;
  const rows = filterRows(data, c.args).sort((a, b) => b.date.localeCompare(a.date));
  const limit = args.limit || 8;
  return {ok: true, ...understood(c), total: rows.length, shown: Math.min(limit, rows.length), order: 'newest first', ...textNote(data, c.args, rows), headline: headline(rows), incidents: rows.slice(0, limit).map(brief)};
}

export function tally(data, args) {
  const c = checkFilters(data, args);
  if (!c.ok) return c;
  const rows = filterRows(data, c.args), groups = countBy(rows, args.group_by);
  const timed = args.group_by === 'month' || args.group_by === 'week', limit = args.limit || 12;
  return {ok: true, ...understood(c), total: rows.length, ...textNote(data, c.args, rows), headline: headline(rows), groupedBy: args.group_by, groupCount: groups.length, groups: timed ? groups.slice(-Math.max(limit, 13)) : groups.slice(0, limit)};
}

const pct = p => p > 0.99 ? 'over 99%' : p < 0.01 ? 'under 1%' : `${Math.round(p * 100)}%`;

export function predictions(model, args) {
  const p = model.predictions, places = [...new Set(p.cells.map(c => c.place))], sectors = [...new Set(p.cells.map(c => c.sector))];
  let place = null, sector = null;
  if (args.place) {
    place = places.find(x => same(x, args.place)) || resolve('country', args.place, places) || places.find(x => same(x, `US · ${args.place}`)); // states are stored as "US · Texas"
    if (!place) return {ok: false, field: 'place', reason: `The model has no score for "${args.place}". It scores only countries and US states with enough reported incidents. No score does not mean safe.`};
  }
  if (args.sector) {
    sector = resolve('sector', args.sector, sectors);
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
