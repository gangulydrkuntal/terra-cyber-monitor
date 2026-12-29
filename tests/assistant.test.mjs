// Checks the assistant's network, manifest and actions against the real data. Run: npm test
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {ActionRegistry} from '../public/runtime/actions.js';
import {AgentNetwork} from '../public/runtime/kernel.js';
import {ACTIONS, registerActions} from '../public/assistant/site-actions.js';
import {countBy, filterRows, predictions, search, tally} from '../public/assistant/queries.js';

const json = async p => JSON.parse(await readFile(new URL(`../public/${p}`, import.meta.url), 'utf8'));
const family = d => d.vector === 'Ransomware' ? 'Ransomware' : d.vector.startsWith('Supply chain') ? 'Supply chain' : d.type === 'Data breach' ? 'Data breach' : 'Other attack';
const data = (await json('data/incidents.json')).map(d => ({...d, family: family(d)}));
const model = await json('data/model.json');
const manifest = await json('agent-manifest.json');
const network = await json('cyber_monitor.network.json');

const page = () => {
  const calls = [];
  const view = {from: '2025-12-01', to: '2026-12-21', search: '', filters: {}, mode: 'map', layers: ['points', 'choropleth'], incidentsShown: data.length, openIncident: null};
  return {calls, data: () => data, shown: () => data, model: () => model, view: () => view, hotSpots: () => ({moran: {p: 0.001}, cells: []}),
    setView: async n => { calls.push(n); return view; }, openIncident: async id => data.find(d => d.id === id) || null};
};
const action = n => ACTIONS.find(a => a.name === n).execute;

test('manifest, network and actions name the same things', () => {
  const net = new AgentNetwork(network, 'cyber_monitor');
  assert.equal(net.findFrontMan(), manifest.networks[0].front_man);
  assert.deepEqual([...manifest.actions.agentTools].sort(), ACTIONS.map(a => a.name).sort());
  const used = new Set(network.tools.flatMap(t => t.tools || []));
  for (const a of ACTIONS) assert.ok(used.has(`website_${a.name}`), a.name);
});

test('the runtime accepts every action definition', () => {
  const registry = new ActionRegistry(), scope = {base: 'https://example.test/', network: 'cyber_monitor'};
  registerActions({register: d => registry.register(scope, d)});
  assert.equal(registry.catalog(scope).length, ACTIONS.length);
  assert.ok(ACTIONS.every(a => a.effect !== 'irreversible'));
});

test('search totals match a direct count and carry sources', () => {
  const r = search(data, {country: 'japan', sector: 'Healthcare', limit: 5});
  const want = data.filter(d => d.country.split(', ').includes('Japan') && d.sectorGroup === 'Healthcare');
  assert.equal(r.total, want.length);
  assert.ok(want.length > 0 && r.incidents.length <= 5);
  assert.ok(r.incidents.every(i => i.sources.every(u => /^https?:/.test(u))));
  assert.deepEqual(r.incidents.map(i => i.date), r.incidents.map(i => i.date).sort().reverse());
});

test('counts add up, and dates are inclusive', () => {
  const r = tally(data, {group_by: 'sector', from: '2026-12-21', to: '2026-12-21', limit: 40});
  assert.equal(r.total, data.filter(d => d.date === '2026-12-21').length);
  assert.equal(r.groups.reduce((a, g) => a + g.incidents, 0), r.total);
  assert.equal(countBy(data, 'week').reduce((a, g) => a + g.incidents, 0), data.length);
  assert.equal(filterRows(data, {}).length, data.length);
});

test('unknown names and bad dates are refused, not answered with zero', () => {
  assert.equal(search(data, {country: 'Atlantis'}).ok, false);
  assert.equal(search(data, {from: '21/12/2026'}).field, 'from');
  assert.equal(tally(data, {group_by: 'month', from: '2026-12-02', to: '2026-12-01'}).ok, false);
  assert.equal(predictions(model, {place: 'Atlantis'}).ok, false);
});

test('predictions use the model file, find US states and report the baseline', () => {
  const r = predictions(model, {place: 'Texas'});
  assert.ok(r.ok && r.rows.every(x => x.place === 'US · Texas'));
  const top = [...model.predictions.cells].sort((a, b) => b.prob - a.prob)[0];
  assert.equal(predictions(model, {limit: 1}).rows[0].place, top.place);
  assert.equal(r.backtest.baselineTop25HitRate, '60%');
  assert.ok(!JSON.stringify(r).includes('100%'));
});

test('the map view gets exact filter names, clamped dates and a place to fly to', async () => {
  const p = globalThis.CyberMonitor = page();
  assert.equal((await action('set_map_view')({reset: true, country: 'japan', sector: 'healthcare', from: '2020-01-01', layers: ['heatmap']})).ok, true);
  const n = p.calls[0];
  assert.deepEqual(n.filters, {country: ['Japan'], sectorGroup: ['Healthcare']});
  assert.equal(n.from, '2025-12-01');
  assert.deepEqual(n.layers, ['heat']);
  assert.ok(n.flyTo[0] > 120 && n.flyTo[0] < 150);
  assert.equal((await action('set_map_view')({from: '2027-05-01'})).ok, false);
  assert.equal((await action('set_map_view')({country: 'Atlantis'})).ok, false);
  assert.equal(p.calls.length, 1);
  assert.equal((await action('show_incident')({id: 'nope'})).ok, false);
});

test('results stay under the runtime limit of 64 KB', () => {
  globalThis.CyberMonitor = page();
  for (const r of [action('get_monitor_state')(), search(data, {limit: 15}), tally(data, {group_by: 'country', limit: 40}), predictions(model, {limit: 20})]) assert.ok(JSON.stringify(r).length < 64000);
});

test('outage questions use the outage field, and match the number above the map', () => {
  const yes = data.filter(d => d.outage === 'Yes');
  const r = tally(data, {group_by: 'country', outage: 'yes', limit: 40});
  assert.ok(yes.length > 0);
  assert.equal(r.total, yes.length);
  assert.equal(r.headline.causedOutages, yes.length);
  assert.equal(tally(data, {group_by: 'outage'}).groups.find(g => g.value === 'Yes').incidents, yes.length);
  assert.equal(search(data, {outage: 'Yes', limit: 3}).total, yes.length);
});

test('an empty text search says it proves nothing', () => {
  const r = search(data, {text: 'zzzz no such words'});
  assert.equal(r.total, 0);
  assert.match(r.note, /does not show that there were none/);
});

test('the map takes the outage filter', async () => {
  const p = page();
  globalThis.CyberMonitor = p;
  const r = await action('set_map_view')({reset: true, outage: 'Yes'});
  assert.ok(r.ok);
  assert.deepEqual(p.calls[0].filters, {outage: ['Yes']});
  assert.equal(r.view.headline.incidents, data.length);
  delete globalThis.CyberMonitor;
});
