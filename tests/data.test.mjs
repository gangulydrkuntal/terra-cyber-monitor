// Checks the published incident data: checked rows, and no incident shown twice. Run: npm test
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';

const text = p => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
const data = JSON.parse(await text('public/data/incidents.json'));
const pairs = (await text('data/same-incident.csv')).trim().split('\n').slice(1).map(l => l.split(',').slice(-2));

test('only rows the validator confirmed, live rows and the original log are published', () => {
  const allowed = new Set(['Confirmed', 'Partly confirmed', '']);
  for (const d of data) assert.ok(d.live ? d.verification === 'Unverified (live)' : allowed.has(d.verification), `${d.victim}: ${d.verification}`);
});

test('an incident listed under two links is shown once, as the checked row', () => {
  const records = new Set(data.map(d => d.record));
  for (const [live, log] of pairs) {
    assert.ok(records.has(log), `${log} is not in the log`);
    assert.ok(!records.has(live), `${live} is shown as well as ${log}`);
  }
});

test('every incident has its own id', () => assert.equal(new Set(data.map(d => d.id)).size, data.length));
