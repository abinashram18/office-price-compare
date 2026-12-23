'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./load');

const app = load('logic/money.js', 'logic/fees.js');
const rule = (extra) => ({
  handling: 13, deliveryFee: 30, freeDeliveryFrom: 199, smallCartFee: 20, smallCartBelow: 99,
  minimumOrder: 49, verified: true, lastVerified: '2026-12-20', ...extra,
});
const fees = (subtotalRupees, extra) => plain(app.storeFees(rule(extra), subtotalRupees * 100));

test('delivery is charged below the free threshold only', () => {
  assert.equal(fees(198.99).delivery, 3000);
  assert.equal(fees(199).delivery, 0);
  assert.equal(fees(199.01).delivery, 0);
});

test('small-cart fee is charged below its limit only', () => {
  assert.equal(fees(98.99).smallCart, 2000);
  assert.equal(fees(99).smallCart, 0);
  assert.equal(fees(99.01).smallCart, 0);
});

test('a store cannot be used below its minimum order', () => {
  assert.equal(fees(48.99).canOrder, false);
  assert.equal(fees(49).canOrder, true);
  assert.equal(fees(49.01).canOrder, true);
});

test('handling is always charged and the total adds up', () => {
  assert.equal(fees(500).total, 1300);
  assert.equal(fees(60).total, 1300 + 3000 + 2000);
  assert.equal(fees(500, { handling: 13.68 }).total, 1368);
});

test('a blank value matters only when the total needs it', () => {
  assert.equal(fees(300, { deliveryFee: '' }).known, true);
  assert.deepEqual(fees(100, { deliveryFee: '' }).missing, ['delivery fee']);
  assert.deepEqual(fees(300, { handling: '' }).missing, ['handling fee']);
  assert.deepEqual(fees(500, { freeDeliveryFrom: null }).missing, ['free delivery from']);
  assert.deepEqual(fees(500, { smallCartFee: '', smallCartBelow: '' }).missing, ['small-cart limit']);
  assert.deepEqual(fees(50, { smallCartFee: '' }).missing, ['small-cart fee']);
  assert.equal(fees(150, { smallCartFee: '' }).known, true);
});

test('zero means there is no such fee, so its threshold may be blank', () => {
  const result = fees(10, { deliveryFee: 0, freeDeliveryFrom: '', smallCartFee: 0, smallCartBelow: '' });
  assert.equal(result.known, true);
  assert.equal(result.total, 1300);
});

test('a blank minimum order means there is none', () => {
  assert.equal(fees(1, { minimumOrder: '' }).canOrder, true);
});

test('warns about unverified rules and rules checked over 30 days ago', () => {
  const warn = (extra) => plain(app.feeRuleWarnings(rule(extra), new Date('2026-12-23T03:00:00Z')));
  assert.deepEqual(warn({}), []);
  assert.deepEqual(warn({ verified: false }), ['not verified']);
  assert.deepEqual(warn({ lastVerified: '2026-11-23' }), []);
  assert.deepEqual(warn({ lastVerified: '2026-11-22' }), ['last verified over 30 days ago']);
  assert.deepEqual(warn({ lastVerified: '' }), ['no verification date']);
});
