'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, loadWith, plain } = require('./load');
const { fakeGoogle } = require('./fake-google');

const app = load('providers/provider.js', 'providers/apify.js');
const office = { latitude: 12.5, longitude: 77.5, pincode: '560001' };
const request = (store, productId, itemId = 'I1') => ({ itemId, store, productId });
// Field names from the actor's published example row.
const row = (platform, productId, extra = {}) => ({
  mode: 'items', status: 'ok', platform, productId, name: 'Amul Salted Butter', brand: 'Amul',
  quantity: '100 g', price: 58, mrp: 62, available: true, inventory: 12,
  url: 'https://blinkit.com/prn/x/prid/160', error: null, scrapedAt: '2026-12-26T03:00:00Z', ...extra,
});

function provider(rows, location = office) {
  const calls = [];
  const made = app.createApifyProvider((input, maxUsd) => { calls.push(plain({ input, maxUsd })); return rows; }, location);
  return { calls, fetch: (requests) => plain(made.fetchItems(requests)) };
}

test('asks for every item in one run, with the office location and a spending cap', () => {
  const p = provider([]);
  p.fetch([request('Blinkit', '160'), request('Swiggy Instamart', 'AB1'), request('Flipkart Minutes', 'F9')]);
  assert.equal(p.calls.length, 1);
  assert.deepEqual(p.calls[0].input, {
    mode: 'items', itemIds: ['BlinkIt:160', 'Swiggy:AB1', 'Minutes:F9'],
    latitude: 12.5, longitude: 77.5, pincode: '560001',
  });
  assert.ok(p.calls[0].maxUsd >= 3 * 0.00199 && p.calls[0].maxUsd < 0.05);
});

test('turns a row into a result, matched by store and ID, in request order', () => {
  const p = provider([row('Zepto', 'z1', { price: 56 }), row('BlinkIt', 160)]);
  const [first, second] = p.fetch([request('Blinkit', '160'), request('Zepto', 'z1', 'I2')]);
  assert.deepEqual([first.itemId, first.store, first.status, first.price, first.mrp, first.packText, first.inventory],
    ['I1', 'Blinkit', 'ok', 58, 62, '100 g', 12]);
  assert.deepEqual([second.itemId, second.price], ['I2', 56]);
});

test('out of stock, not found, store error and no answer stay without a price', () => {
  const p = provider([
    row('BlinkIt', '1', { available: false }),
    row('BlinkIt', '2', { status: 'not_found', price: null }),
    row('BlinkIt', '3', { status: 'error', price: null, error: 'timed out' }),
  ]);
  const results = p.fetch(['1', '2', '3', '4'].map((id) => request('Blinkit', id)));
  assert.deepEqual(results.map((r) => [r.status, r.price]),
    [['out_of_stock', null], ['not_found', null], ['error', null], ['error', null]]);
  assert.equal(results[2].error, 'timed out');
});

test('an unfinished or invalid location stops before anything is spent', () => {
  for (const location of [{ ...office, latitude: null }, { ...office, longitude: null }]) {
    const p = provider([], location);
    assert.throws(() => p.fetch([request('Blinkit', '1')]), /latitude and longitude/);
    assert.equal(p.calls.length, 0);
  }
  const p = provider([], { ...office, pincode: '' });
  assert.throws(() => p.fetch([request('Flipkart Minutes', '1')]), /pincode/);
  assert.equal(p.calls.length, 0);
});

// ---- the calls to Apify itself ----

const FILES = ['providers/provider.js', 'providers/apify.js', 'apify-client.js'];
const TOKEN = 'secret-token-123';

function client(reply) {
  const google = fakeGoogle();
  google.properties.set('APIFY_TOKEN', TOKEN);
  google.http.reply = reply;
  return { google, app: loadWith(google, ...FILES) };
}
const apify = (overrides = {}) => (req) => {
  for (const [part, answer] of Object.entries(overrides)) if (req.url.includes(part)) return answer(req);
  if (req.url.includes('/items')) return { body: [row('BlinkIt', '1')] };
  if (req.url.includes('/actor-runs/')) return { body: { data: { id: 'run1', status: 'SUCCEEDED', defaultDatasetId: 'set1' } } };
  if (req.url.includes('/runs?')) return { code: 201, body: { data: { id: 'run1', status: 'RUNNING', defaultDatasetId: 'set1' } } };
  return { code: 404, body: {} };
};
const input = { mode: 'items', itemIds: ['BlinkIt:1'] };

test('starts a run, waits for it and reads the rows, with the key only in a header', () => {
  const { google, app: a } = client(apify());
  assert.equal(plain(a.apifyRun(input, 0.02)).length, 1);
  const [start, poll, items] = google.http.requests;
  assert.match(start.url, /\/v2\/acts\/quickcommerceapi~quickcommerce-prices\/runs\?/);
  assert.match(start.url, /maxTotalChargeUsd=0\.02/);
  assert.equal(start.method, 'post');
  assert.deepEqual(start.body, input);
  assert.match(poll.url, /\/v2\/actor-runs\/run1\?waitForFinish=/);
  assert.match(items.url, /\/v2\/datasets\/set1\/items/);
  for (const req of google.http.requests) {
    assert.equal(req.headers.Authorization, `Bearer ${TOKEN}`);
    assert.ok(!req.url.includes(TOKEN) && req.muted);
  }
  assert.equal(google.properties.has('APIFY_PENDING'), false);
});

test('a missing key stops with a clear message', () => {
  const { google, app: a } = client(apify());
  google.properties.delete('APIFY_TOKEN');
  assert.throws(() => a.apifyRun(input, 0.02), (e) => e.kind === 'setup' && /APIFY_TOKEN/.test(e.message));
  assert.equal(google.http.requests.length, 0);
});

test('a refused key and used-up credit are told apart, and never show the key', () => {
  const fail = (code, type) => client(apify({ '/runs?': () => ({ code, body: { error: { type, message: 'no' } } }) })).app;
  for (const [code, type, kind] of [[401, 'user-or-token-not-found', 'key'], [402, 'not-enough-usage-to-run-paid-actor', 'credit'],
    [403, 'monthly-usage-hard-limit-exceeded', 'credit'], [404, 'record-not-found', 'other'], [422, 'bad', 'other']]) {
    assert.throws(() => fail(code, type).apifyRun(input, 0.02),
      (e) => e.kind === kind && !e.message.includes(TOKEN), `${code}`);
  }
});

test('a busy reply is retried, a start that may have run is not', () => {
  let starts = 0;
  const busy = client(apify({ '/runs?': () => (++starts === 1 ? { code: 429, body: {} } : { code: 201, body: { data: { id: 'run1', status: 'SUCCEEDED', defaultDatasetId: 'set1' } } }) }));
  busy.app.apifyRun(input, 0.02);
  assert.equal(starts, 2);
  starts = 0;
  const broken = client(apify({ '/runs?': () => { starts++; return { code: 500, body: {} }; } }));
  assert.throws(() => broken.app.apifyRun(input, 0.02));
  assert.equal(starts, 1);
});

test('a network failure does not leak the address or key', () => {
  const { app: a } = client(() => { throw new Error(`Address unavailable: https://x?token=${TOKEN}`); });
  assert.throws(() => a.apifyRun(input, 0.02), (e) => e.message === 'Could not reach Apify.');
});

test('a run that is still going is picked up again, not paid for twice', () => {
  let slow = true;
  const answer = () => ({ body: { data: { id: 'run1', status: slow ? 'RUNNING' : 'SUCCEEDED', defaultDatasetId: 'set1' } } });
  const { google, app: a } = client(apify({ '/actor-runs/': answer }));
  assert.throws(() => a.apifyRun(input, 0.02), (e) => e.kind === 'slow');
  slow = false;
  a.apifyRun(input, 0.02);
  assert.equal(google.http.requests.filter((r) => r.method === 'post').length, 1);
});

test('reads how much of the monthly credit is left', () => {
  const { app: a } = client(apify({ '/users/me/limits': () => ({ body: { data: {
    monthlyUsageCycle: { startAt: '2026-12-01T00:00:00.000Z', endAt: '2026-12-31T23:59:59.999Z' },
    limits: { maxMonthlyUsageUsd: 5 }, current: { monthlyUsageUsd: 4.2 } } } }) }));
  const credit = plain(a.apifyCredit());
  assert.ok(Math.abs(credit.leftUsd - 0.8) < 1e-9);
  assert.equal(credit.endsAt, '2026-12-31T23:59:59.999Z');
});
