import test from 'node:test';
import assert from 'node:assert/strict';
import {COUNTER, visitUrl} from '../src/visits.js';

const params = o => new URL(visitUrl(o)).searchParams;

test('a visit is sent to the counter for the home page', () => {
  assert.ok(visitUrl().startsWith(COUNTER + '?'));
  assert.equal(params().get('p'), '/');
});

test('the referring page is sent without its query string, which can hold private details', () => {
  assert.equal(params({referrer: 'https://medium.com/@someone/post?token=abc#x'}).get('r'), 'https://medium.com/@someone/post');
});

test('no referrer is sent for direct visits, the site itself or odd addresses', () => {
  for (const referrer of ['', 'https://gangulydrkuntal.github.io/other/', 'android-app://com.example/', 'not a url'])
    assert.equal(params({referrer}).get('r'), null);
});
