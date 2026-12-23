'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./load');

const app = load(
  'providers/provider.js', 'providers/mock.js',
  'logic/money.js', 'logic/validate.js', 'logic/fees.js', 'logic/compare.js',
);
const NOW = '2026-12-23T03:00:00.000Z';
const KEYS = ['itemId', 'store', 'status', 'price', 'mrp', 'productName', 'packText',
  'inventory', 'maxOrderQty', 'url', 'fetchedAt', 'error'];

test('every result has the same fields, blank ones as null', () => {
  const result = plain(app.providerResult({ itemId: 'A', store: 'X', status: 'not_found' }));
  assert.deepEqual(Object.keys(result), KEYS);
  assert.equal(result.price, null);
});

test('refuses an unknown status', () => {
  assert.throws(() => app.providerResult({ itemId: 'A', store: 'X', status: 'maybe' }), /Unknown status/);
});

test('mock returns ok, out of stock, not found, unmapped and error, in order', () => {
  const mock = app.createMockProvider({
    'X:1': { price: 60, mrp: 70, packText: '1 L' },
    'X:2': { status: 'out_of_stock' },
    'X:3': { status: 'error', error: 'timeout' },
  }, NOW);
  const results = plain(mock.fetchItems(['1', '2', '3', '4', ''].map(
    (productId, i) => ({ itemId: `i${i}`, store: 'X', productId }))));
  assert.deepEqual(results.map((r) => r.status), ['ok', 'out_of_stock', 'error', 'not_found', 'unmapped']);
  assert.deepEqual([results[0].price, results[0].fetchedAt, results[2].error], [60, NOW, 'timeout']);
});

test('mock results flow through checks and comparison to the worked example', () => {
  const prices = { A: { X: 60, Y: 56, Z: 62 }, B: { X: 120, Y: 125, Z: 110 }, C: { X: 30, Y: 33 } };
  const items = [{ id: 'A', qty: 2 }, { id: 'B', qty: 1 }, { id: 'C', qty: 3 }];
  const stores = ['X', 'Y', 'Z'];
  const table = {};
  for (const [id, byStore] of Object.entries(prices)) {
    for (const [store, price] of Object.entries(byStore)) table[`${store}:${id}`] = { price };
  }
  table['Z:C'] = { status: 'out_of_stock' };
  const requests = items.flatMap((i) => stores.map((store) => ({ itemId: i.id, store, productId: i.id })));

  const offers = {};
  for (const result of app.createMockProvider(table, NOW).fetchItems(requests)) {
    const { qty } = items.find((i) => i.id === result.itemId);
    offers[result.itemId] = offers[result.itemId] || {};
    offers[result.itemId][result.store] = app.checkOffer(result, qty, []);
  }
  const fee = (handling, from) => ({
    handling, deliveryFee: 30, freeDeliveryFrom: from, smallCartFee: 0, smallCartBelow: 0, minimumOrder: '',
  });
  const out = plain(app.compareBasket({
    items, stores, offers, rules: { X: fee(13, 199), Y: fee(10, 299), Z: fee(0, 99) }, minSplitSaving: 50,
  }));
  assert.deepEqual(out.recommendation.plan.stores, ['X']);
  assert.equal(out.recommendation.plan.totalPaise, 34300);
  assert.equal(out.bestSplit.totalPaise, 33300);
});
