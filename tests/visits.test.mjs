import test from 'node:test';
import assert from 'node:assert/strict';
import {firstToday} from '../src/visits.js';

const memory = () => { const m = new Map(); return {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v)}; };

test('a browser counts once a day and again the next day', () => {
  const store = memory();
  assert.equal(firstToday(store, new Date('2026-12-30T09:00:00Z')), true);
  assert.equal(firstToday(store, new Date('2026-12-30T23:59:00Z')), false);
  assert.equal(firstToday(store, new Date('2026-12-31T00:01:00Z')), true);
});

test('a visit still counts when the browser blocks storage', () => {
  assert.equal(firstToday(null), true);
  assert.equal(firstToday({getItem() { throw new Error('blocked'); }}), true);
});
