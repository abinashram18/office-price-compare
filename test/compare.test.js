'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./load');

const app = load('logic/money.js', 'logic/fees.js', 'logic/compare.js');

const rule = (extra) => ({
  handling: 0, deliveryFee: 0, freeDeliveryFrom: 0, smallCartFee: 0, smallCartBelow: 0,
  minimumOrder: '', ...extra,
});
const delivery = (handling, from) => rule({ handling, deliveryFee: 30, freeDeliveryFrom: from });

/** table: { itemId: [qty, {store: rupees | null}] } */
function basket(table, rules, extra = {}) {
  const items = Object.entries(table).map(([id, [qty]]) => ({ id, qty }));
  const offers = {};
  for (const [id, [, prices]] of Object.entries(table)) {
    offers[id] = {};
    for (const [store, price] of Object.entries(prices)) {
      offers[id][store] = price === null
        ? { usable: false, pricePaise: null }
        : { usable: true, pricePaise: price * 100 };
    }
  }
  return { items, stores: Object.keys(rules), offers, rules, minSplitSaving: 50, ...extra };
}
const run = (input) => plain(app.compareBasket(input));

const worked = () => basket(
  { A: [2, { X: 60, Y: 56, Z: 62 }], B: [1, { X: 120, Y: 125, Z: 110 }], C: [3, { X: 30, Y: 33, Z: null }] },
  { X: delivery(13, 199), Y: delivery(10, 299), Z: delivery(0, 99) },
);

test('worked example: cheapest store per item', () => {
  const input = worked();
  const rows = plain(app.cheapestPerItem(input.items, input.stores, input.offers));
  assert.deepEqual(rows.map((r) => [r.itemId, r.stores]), [['A', ['Y']], ['B', ['Z']], ['C', ['X']]]);
  assert.deepEqual([rows[0].pricePaise, rows[0].nextPricePaise, rows[0].differencePaise], [5600, 6000, 400]);
});

test('worked example: buying each item at its cheapest costs 395', () => {
  const input = worked();
  const plan = plain(app.planFromAssignment(input.items, { A: 'Y', B: 'Z', C: 'X' }, input.offers, input.rules));
  assert.deepEqual([plan.subtotalPaise, plan.feesPaise, plan.totalPaise], [31200, 8300, 39500]);
});

test('worked example: X alone at 343, because splitting to 333 saves only 10', () => {
  const result = run(worked());
  assert.equal(result.bestSingle.totalPaise, 34300);
  assert.deepEqual(result.bestSingle.stores, ['X']);
  assert.equal(result.bestSplit.totalPaise, 33300);
  assert.deepEqual(result.bestSplit.assignment, { A: 'X', B: 'Z', C: 'X' });
  assert.deepEqual([result.recommendation.type, result.recommendation.reason], ['single', 'split_saving_too_small']);
  assert.equal(result.recommendation.plan.totalPaise, 34300);
  assert.equal(result.recommendation.savingPaise, 1000);
});

test('recommends the split when it saves at least the minimum', () => {
  const result = run({ ...worked(), minSplitSaving: 10 });
  assert.deepEqual([result.recommendation.type, result.recommendation.reason], ['split', 'split_saves_enough']);
  assert.equal(result.recommendation.plan.totalPaise, 33300);
});

test('shows ties together', () => {
  const input = basket({ A: [1, { X: 10, Y: 10, Z: 12 }] }, { X: rule(), Y: rule(), Z: rule() });
  const [row] = plain(app.cheapestPerItem(input.items, input.stores, input.offers));
  assert.deepEqual(row.stores, ['X', 'Y']);
  assert.deepEqual([row.nextStores, row.differencePaise], [['Z'], 200]);
  assert.deepEqual(run(input).bestSingle.tiedStores, ['X', 'Y']);
});

test('works with one store only', () => {
  const result = run(basket({ A: [2, { X: 10 }] }, { X: rule({ handling: 5 }) }));
  assert.equal(result.recommendation.plan.totalPaise, 2500);
  assert.equal(result.bestSplit, null);
});

test('recommends a split when no store has everything', () => {
  const result = run(basket(
    { A: [1, { X: 100, Y: null }], B: [1, { X: null, Y: 50 }] },
    { X: rule(), Y: rule() },
  ));
  assert.equal(result.bestSingle, null);
  assert.deepEqual([result.recommendation.type, result.recommendation.reason], ['split', 'no_single_has_everything']);
  assert.equal(result.recommendation.plan.totalPaise, 15000);
  assert.deepEqual(result.singles.map((s) => [s.store, s.missing]), [['X', ['B']], ['Y', ['A']]]);
});

test('leaves an item unavailable everywhere out of every total', () => {
  const result = run(basket(
    { A: [1, { X: 100 }], B: [4, { X: null }] },
    { X: rule() },
  ));
  assert.deepEqual(result.unavailable, ['B']);
  assert.equal(result.bestSingle.totalPaise, 10000);
  assert.deepEqual(result.singles[0].missing, []);
});

test('says so when nothing is available', () => {
  const result = run(basket({ A: [1, { X: null }] }, { X: rule() }));
  assert.deepEqual([result.recommendation.type, result.recommendation.reason], ['none', 'nothing_available']);
});

test('moves one item to unlock free delivery', () => {
  // Y is cheaper for A, but moving it to X lifts X over 199 and drops the 30 fee.
  const result = run(basket(
    { A: [1, { X: 41, Y: 40 }], B: [1, { X: 170, Y: null }], C: [1, { X: null, Y: 50 }] },
    { X: delivery(0, 199), Y: rule() },
  ));
  assert.deepEqual(result.bestSplit.assignment, { A: 'X', B: 'X', C: 'Y' });
  assert.equal(result.bestSplit.totalPaise, 26100);
});

test('moves two items together when neither move helps alone', () => {
  const result = run(basket(
    {
      A: [1, { X: 170, Y: null }], B: [1, { X: 21, Y: 20 }],
      C: [1, { X: 21, Y: 20 }], D: [1, { X: null, Y: 100 }],
    },
    { X: delivery(0, 199), Y: rule() },
  ));
  assert.deepEqual(result.bestSplit.assignment, { A: 'X', B: 'X', C: 'X', D: 'Y' });
  assert.equal(result.bestSplit.totalPaise, 31200);
});

test('does not use a store below its minimum order', () => {
  const result = run(basket(
    { A: [1, { X: 100, Y: 80 }] },
    { X: rule(), Y: rule({ minimumOrder: 99 }) },
  ));
  assert.deepEqual(result.bestSingle.stores, ['X']);
  assert.equal(result.singles[1].canOrder, false);
});

test('a total with unknown fees never wins', () => {
  const result = run(basket(
    { A: [1, { X: 100, Y: 10 }] },
    { X: rule(), Y: rule({ handling: '' }) },
  ));
  assert.deepEqual(result.recommendation.plan.stores, ['X']);
  assert.equal(result.singles[1].feesKnown, false);
  assert.deepEqual(result.singles[1].missingFees, ['handling fee']);
});

test('gives no recommendation when no store can be costed', () => {
  const result = run(basket({ A: [1, { X: 100 }] }, { X: rule({ handling: '' }) }));
  assert.deepEqual([result.recommendation.type, result.recommendation.reason], ['none', 'no_usable_plan']);
});

// The search is not exhaustive. This pins down how close it gets on lists that
// sit near fee thresholds: never below the true cheapest, rarely above it.
test('is within Rs 20 of trying every assignment, on 1500 small random lists', () => {
  let seed = 7;
  const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const stores = ['X', 'Y', 'Z'];
  const misses = [];
  for (let round = 0; round < 1500; round++) {
    const table = {};
    for (let i = 0; i < 6; i++) {
      const base = 10 + random(90);
      table[`i${i}`] = [1 + random(3), Object.fromEntries(
        stores.map((s) => [s, random(8) === 0 ? null : base + random(12)]),
      )];
    }
    const rules = Object.fromEntries(stores.map((s) => [s, rule({
      handling: random(15), deliveryFee: 30, freeDeliveryFrom: 99 + random(4) * 100,
      smallCartFee: 20, smallCartBelow: 99, minimumOrder: random(3) * 40,
    })]));
    const input = basket(table, rules);

    let brute = Infinity;
    const walk = (index, assignment) => {
      if (index === input.items.length) {
        const plan = app.planFromAssignment(input.items, assignment, input.offers, input.rules);
        if (plan.canOrder) brute = Math.min(brute, plan.totalPaise);
        return;
      }
      const { id } = input.items[index];
      if (!stores.some((s) => input.offers[id][s].usable)) return walk(index + 1, assignment);
      for (const s of stores) {
        if (input.offers[id][s].usable) walk(index + 1, { ...assignment, [id]: s });
      }
    };
    walk(0, {});

    const result = app.compareBasket(input);
    const best = Math.min(
      result.bestSingle ? result.bestSingle.totalPaise : Infinity,
      result.bestSplit ? result.bestSplit.totalPaise : Infinity,
    );
    assert.ok(best >= brute, `round ${round}: ${best} is below the true cheapest ${brute}`);
    if (best > brute) misses.push(best - brute);
  }
  assert.ok(misses.length <= 30, `missed ${misses.length} of 1500`);
  assert.ok(Math.max(0, ...misses) <= 2000, `worst miss ${Math.max(0, ...misses)} paise`);
});

test('uses Rs 50 when the minimum split saving is not set', () => {
  for (const minSplitSaving of [undefined, '']) {
    const result = run({ ...worked(), minSplitSaving });
    assert.equal(result.recommendation.type, 'single', `setting ${JSON.stringify(minSplitSaving)}`);
  }
});
