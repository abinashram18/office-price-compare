'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./load');

const app = load('logic/money.js', 'logic/validate.js');
const offer = (extra) => ({ status: 'ok', price: 100, mrp: 120, inventory: null, maxOrderQty: null, ...extra });
const check = (extra, qty = 1, history = []) => plain(app.checkOffer(offer(extra), qty, history));

test('money is kept in whole paise', () => {
  assert.equal(app.toPaise(13.68), 1368);
  assert.equal(app.toPaise('63'), 6300);
  assert.equal(app.toPaise(''), null);
  assert.equal(app.toPaise('₹63'), null);
  assert.equal(app.toPaise(NaN), null);
});

test('accepts a normal price', () => {
  assert.deepEqual(check({}), {
    status: 'ok', usable: true, pricePaise: 10000, reason: '', checkPrice: false, stockChecked: false,
  });
});

test('rejects zero, negative, text and missing prices', () => {
  for (const price of [0, -5, 'free', '', null, undefined]) {
    const result = check({ price });
    assert.equal(result.status, 'invalid', `price ${price}`);
    assert.equal(result.usable, false);
    assert.equal(result.pricePaise, null);
  }
});

test('a price above MRP is invalid, equal to MRP is fine, no MRP is allowed', () => {
  assert.equal(check({ price: 121 }).status, 'invalid');
  assert.equal(check({ price: 120 }).usable, true);
  assert.equal(check({ mrp: null }).usable, true);
});

test('a store cannot fulfil more than its stock or per-order cap, and says why', () => {
  const stock = check({ inventory: 9 }, 10);
  assert.equal(stock.usable, false);
  assert.equal(stock.reason, 'only 9 in stock, need 10');
  const cap = check({ maxOrderQty: 5 }, 10);
  assert.equal(cap.usable, false);
  assert.equal(cap.reason, 'limit of 5 per order, need 10');
  assert.equal(check({ inventory: 10, maxOrderQty: 10 }, 10).usable, true);
});

test('records whether stock could be checked', () => {
  assert.equal(check({ inventory: 50 }, 10).stockChecked, true);
  assert.equal(check({ maxOrderQty: 12 }, 10).stockChecked, true);
  assert.equal(check({}, 10).stockChecked, false);
});

test('flags a price more than 40% from its 7-day median but keeps it', () => {
  const history = [100, 98, 102, 100];
  const jump = check({ price: 141, mrp: 200 }, 1, history);
  assert.equal(jump.checkPrice, true);
  assert.equal(jump.usable, true);
  assert.equal(check({ price: 59 }, 1, history).checkPrice, true);
  assert.equal(check({ price: 140, mrp: 200 }, 1, history).checkPrice, false);
  assert.equal(check({ price: 60 }, 1, history).checkPrice, false);
  assert.equal(check({ price: 500, mrp: 600 }, 1, []).checkPrice, false);
});

test('passes through a missing price with a plain reason', () => {
  const reasons = {
    out_of_stock: 'out of stock', not_found: 'not sold here', unmapped: 'no approved link',
    invalid: 'price looks wrong', error: 'could not be checked',
  };
  for (const [status, reason] of Object.entries(reasons)) {
    const result = check({ status });
    assert.deepEqual([result.status, result.usable, result.pricePaise, result.reason], [status, false, null, reason]);
  }
});
