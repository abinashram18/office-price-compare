'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./load');

const app = load('providers/provider.js', 'providers/mock.js', 'logic/money.js', 'logic/packs.js', 'logic/validate.js',
  'logic/fees.js', 'logic/compare.js', 'logic/mapping.js', 'logic/run.js', 'logic/report.js', 'logic/message.js', 'logic/email.js');

const stores = ['Blinkit', 'Zepto'];
const free = { handling: 0, deliveryFee: 0, freeDeliveryFrom: 0, smallCartFee: 0, smallCartBelow: 0, minimumOrder: '', verified: true };
const item = (itemId, name, qty) => ({ itemId, active: true, name, brand: name.split(' ')[0], packValue: 48, packUnit: 'g', packs: 1, qty });

function runWith(items, table) {
  const links = items.flatMap((i) => stores.map((store) => {
    const link = { itemId: i.itemId, store, link: `https://${store}.example/${i.itemId}`, productId: i.itemId, matchStatus: 'match', approved: true };
    return { ...link, checkedFor: app.linkStamp(i, link) };
  }));
  return app.runComparison({ items, links, stores, rules: { Blinkit: free, Zepto: free }, history: {},
    provider: app.createMockProvider(table), minSplitSaving: 50 });
}
const info = (extra = {}) => ({ dateText: '26 Dec', timeText: '08:34', pincode: '560001', sheetUrl: 'https://sheet.example/1',
  warnings: [], urls: { 'I1|Zepto': 'https://zepto.example/p/1' }, feeWarnings: {}, ...extra });
const price = (p) => ({ price: p, packText: '48 g' });
const items = [item('I1', "Lay's Magic <b>Masala</b>", 20), item('I2', 'Bingo Mad Angles', 2)];
const usual = () => runWith(items, { 'Blinkit:I1': price(22), 'Zepto:I1': price(20) });

test('says where to buy first, then stores, items, what needs attention and the footer', () => {
  const message = app.buildMessage(usual(), stores, info());
  assert.equal(message.subject, 'Office supplies 26 Dec: Zepto, about Rs 400');
  const at = ['Buy everything at Zepto', 'Whole list', 'Item by item', 'Needs attention', 'Checked 26 Dec, 08:34'].map((part) => message.text.indexOf(part));
  assert.ok(at.every((position, i) => position >= 0 && (i === 0 || position > at[i - 1])), String(at));
  assert.match(message.text, /Cheapest: Zepto, Rs 20 each/);
  assert.match(message.text, /Blinkit Rs 22/);
  assert.match(message.text, /Not available anywhere: Bingo Mad Angles/);
  assert.match(message.text, /560001/);
  assert.match(message.text, /coupons/);
  assert.match(message.html, /href="https:\/\/sheet\.example\/1"/);
});

test('store names and links come out safe in HTML', () => {
  const message = app.buildMessage(usual(), stores, info());
  assert.ok(!message.html.includes('<b>Masala</b>'));
  assert.match(message.html, /&lt;b&gt;Masala/);
  assert.match(message.html, /href="https:\/\/zepto\.example\/p\/1"/);
  const unsafe = app.buildMessage(usual(), stores, info({ urls: { 'I1|Zepto': 'javascript:alert(1)' } }));
  assert.ok(!unsafe.html.includes('javascript:'));
});

test('the short message is a few lines and fits one Telegram message', () => {
  const short = app.buildMessage(usual(), stores, info({ warnings: ['Free Apify credit is low.'] })).short;
  assert.deepEqual(short.split('\n').slice(0, 2), ['Office supplies, 26 Dec, 08:34', 'Buy everything at Zepto: about Rs 400. Not available anywhere: Bingo Mad Angles.']);
  assert.match(short, /• Lay's Magic <b>Masala<\/b> x20: Zepto, Rs 20 each/);
  assert.match(short, /Free Apify credit is low/);
  const many = Array.from({ length: 80 }, (_, i) => item(`I${i}`, `Brand ${'long name '.repeat(6)}${i}`, 1));
  const long = app.buildMessage(runWith(many, {}), stores, info()).short;
  assert.ok(long.length <= 4096);
  assert.match(long, /full list/i);
});

test('a failed day says so and carries no prices', () => {
  const message = app.buildProblem('The free Apify credit is used up.', info());
  assert.equal(message.subject, 'Office supplies 26 Dec: no prices today');
  assert.match(message.short, /used up/);
  assert.ok(!/Rs \d/.test(message.text + message.short));
});

test('a split order says what to buy where', () => {
  const two = [item('I1', 'Alpha Chips', 10), item('I2', 'Beta Bites', 10)];
  const run = runWith(two, { 'Blinkit:I1': price(20), 'Zepto:I1': price(40), 'Blinkit:I2': price(40), 'Zepto:I2': price(20) });
  const message = app.buildMessage(run, stores, info());
  for (const part of [message.text, message.short]) {
    assert.match(part, /Order like this:\n(• )?Blinkit: Alpha Chips x10\n(• )?Zepto: Beta Bites x10/);
  }
  assert.match(message.html, /Order like this/);
  assert.ok(!app.buildMessage(usual(), stores, info()).text.includes('Order like this'));
});
