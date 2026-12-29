// Checks the spiral that spreads incidents sharing one location. Run: npm test
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {geoContains} from 'd3-geo';
import {feature} from 'topojson-client';
import {spread} from '../src/analysis.js';

const json = async p => JSON.parse(await readFile(new URL(`../public/data/${p}`, import.meta.url), 'utf8'));
const topo = await json('countries.json');
const world = feature(topo, topo.objects.countries);
const japan = world.features.find(f => f.properties.name === 'Japan');
const at = [138.25, 36.2]; // inland, on the main island
const stack = Array.from({length: 240}, (_, i) => ({id: i, lon: at[0], lat: at[1], precision: 'country'}));

test('a large stack in a country of many islands stays on land, and does not hold up the page', () => {
  const start = performance.now();
  const pos = [...spread(stack, world).values()];
  const ms = performance.now() - start;
  assert.equal(pos.length, stack.length);
  assert.ok(pos.every(p => geoContains(japan, p)), 'a dot is in the sea');
  assert.ok(ms < 3000, `took ${Math.round(ms)} ms`); // normally well under half a second; it once took 7 s
});
