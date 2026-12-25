'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./load');

const app = load(
  'providers/provider.js', 'providers/mock.js', 'logic/money.js', 'logic/packs.js',
  'logic/validate.js', 'logic/fees.js', 'logic/compare.js', 'logic/mapping.js',
  'logic/run.js', 'logic/report.js',
);
const free = { handling: 0, deliveryFee: 0, freeDeliveryFrom: 0, smallCartFee: 0, smallCartBelow: 0, minimumOrder: '' };
const item = (extra) => ({
  active: true, itemId: 'I1', name: 'Magic Masala', brand: "Lay's",
  packValue: 48, packUnit: 'g', packs: 1, qty: 2, ...extra,
});
function link(forItem, store, productId, extra) {
  const row = { itemId: forItem.itemId, store, link: `https://x/${store}/${productId}`, productId, matchStatus: 'match', approved: true, ...extra };
  return { checkedFor: app.linkStamp(forItem, row), ...row };
}
function run(items, links, table, extra) {
  return app.runComparison({
    items, links, stores: ['X', 'Y'], rules: { X: free, Y: free }, history: {},
    provider: app.createMockProvider(table, 'now'), minSplitSaving: 50, ...extra,
  });
}
const ok = (price) => ({ price, packText: '48 g' });

test('compares approved links and reports the rest as not mapped', () => {
  const one = item();
  const out = plain(run([one], [link(one, 'X', '1')], { 'X:1': ok(20) }));
  assert.equal(out.offers.I1.X.pricePaise, 2000);
  assert.equal(out.offers.I1.Y.status, 'unmapped');
  assert.equal(out.lookups, 1);
  assert.deepEqual(out.comparison.recommendation.plan.stores, ['X']);
});

test('ignores a link that changed, or an item that changed, since it was checked', () => {
  const one = item();
  const moved = { ...link(one, 'X', '1'), link: 'https://x/X/other' };
  const renamed = item({ name: 'Classic Salted' });
  for (const [items, links] of [[[one], [moved]], [[renamed], [link(one, 'X', '1')]]]) {
    const out = plain(run(items, links, { 'X:1': ok(20) }));
    assert.equal(out.offers.I1.X.status, 'unmapped');
    assert.equal(out.lookups, 0);
  }
});

test('never uses a price for a different or unreadable pack size', () => {
  const one = item();
  for (const packText of ['52 g', 'family pack', null]) {
    const out = plain(run([one], [link(one, 'X', '1')], { 'X:1': { price: 20, packText } }));
    assert.deepEqual([out.offers.I1.X.usable, out.offers.I1.X.status], [false, 'invalid'], String(packText));
    assert.equal(out.offers.I1.X.pricePaise, null);
  }
});

test('skips inactive items and items with no quantity', () => {
  const items = [item({ active: false }), item({ itemId: 'I2', qty: '' })];
  const out = plain(run(items, [], {}));
  assert.deepEqual(out.items, []);
  assert.deepEqual(out.skipped, ['I2']);
});

test('gives no recommendation when more than half the lookups fail', () => {
  const one = item();
  const links = [link(one, 'X', '1'), link(one, 'Y', '2')];
  const out = plain(run([one], links, { 'X:1': { status: 'error' }, 'Y:2': { status: 'error' } }));
  assert.equal(out.failedTooMany, true);
  assert.deepEqual([out.comparison.recommendation.type, out.comparison.recommendation.reason], ['none', 'too_many_errors']);
  const half = plain(run([one], links, { 'X:1': { status: 'error' }, 'Y:2': ok(20) }));
  assert.equal(half.failedTooMany, false);
});

test('writes rupees the Indian way', () => {
  assert.equal(app.formatRupees(214000), 'Rs 2,140');
  assert.equal(app.formatRupees(1234567850), 'Rs 1,23,45,678.50');
  assert.equal(app.formatRupees(0), 'Rs 0');
});

test('the Today table marks the winner with a star and explains missing prices', () => {
  const one = item();
  const out = run([one], [link(one, 'X', '1'), link(one, 'Y', '2')], { 'X:1': ok(22), 'Y:2': ok(20) });
  const table = plain(app.todayTable(out, ['X', 'Y'], '24 Dec, 08:30'));
  assert.equal(table.rows[0][0], 'Buy everything at Y: about Rs 40.');
  assert.match(table.rows[1][0], /24 Dec, 08:30.*not included/);
  const itemRow = table.rows.find((r) => r[0] === 'Magic Masala');
  assert.deepEqual(itemRow.slice(0, 5), ['Magic Masala', 2, 'Rs 22', '★ Rs 20', 'Y']);
  assert.equal(table.highlights.length, 1);
  const [row, col] = table.highlights[0];
  assert.equal(table.rows[row - 1][col - 1], '★ Rs 20');
  assert.ok(table.rows.every((r) => r.length === table.rows[0].length), 'rectangular');
  const storeRow = table.rows.find((r) => r[0] === 'X' && r.includes('Rs 44'));
  assert.ok(storeRow);
});

test('the recommendation says why', () => {
  const names = { I1: 'Magic Masala', I2: 'Milk' };
  const plan = (stores, total) => ({
    stores, totalPaise: total,
    perStore: Object.fromEntries(stores.map((s) => [s, { items: ['I1'] }])),
  });
  const say = (comparison) => app.recommendationText(comparison, names);
  assert.equal(
    say({ unavailable: ['I2'], recommendation: { type: 'split', reason: 'split_saves_enough', savingPaise: 10000, plan: plan(['X', 'Y'], 50000) } }),
    'Split the order: X (1 item), Y (1 item): about Rs 500. Saves Rs 100 over the best single store. Not available anywhere: Milk.',
  );
  assert.equal(
    say({ unavailable: [], bestSingle: { tiedStores: ['X'] }, recommendation: { type: 'single', reason: 'split_saving_too_small', savingPaise: 1000, plan: plan(['X'], 34300) } }),
    'Buy everything at X: about Rs 343. Splitting the order would save only Rs 10.',
  );
  assert.equal(
    say({ unavailable: [], recommendation: { type: 'none', reason: 'no_usable_plan' } }),
    'No recommendation: check the Fee Rules and Store Links tabs.',
  );
});
