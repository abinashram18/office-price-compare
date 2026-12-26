'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./load');

const app = load('providers/provider.js', 'providers/mock.js', 'logic/money.js', 'logic/packs.js', 'logic/validate.js',
  'logic/fees.js', 'logic/compare.js', 'logic/mapping.js', 'logic/run.js', 'logic/report.js', 'logic/message.js', 'logic/email.js');

const stores = ['Blinkit', 'Zepto', 'Swiggy Instamart'];
const free = { handling: 0, deliveryFee: 0, freeDeliveryFrom: 0, smallCartFee: 0, smallCartBelow: 0, minimumOrder: '', verified: true };
const rules = (extra = {}) => ({ Blinkit: free, Zepto: free, 'Swiggy Instamart': free, ...extra });
const item = (itemId, name, qty) => ({ itemId, active: true, name, brand: name.split(' ')[0], packValue: 48, packUnit: 'g', packs: 1, qty });
const price = (p) => ({ price: p, packText: '48 g' });

function runWith(items, table, feeRules = rules()) {
  const links = items.flatMap((i) => stores.map((store) => {
    const link = { itemId: i.itemId, store, link: 'https://x.example/', productId: i.itemId, matchStatus: 'match', approved: true };
    return { ...link, checkedFor: app.linkStamp(i, link) };
  }));
  return app.runComparison({ items, links, stores, rules: feeRules, history: {},
    provider: app.createMockProvider(table), minSplitSaving: 50 });
}
const info = (extra = {}) => ({ dateText: '26 Dec', timeText: '08:34', pincode: '560001', sheetUrl: 'https://sheet.example/1',
  warnings: [], urls: {}, feeWarnings: {}, ...extra });
const seen = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const emailFor = (run, extra) => app.buildMessage(run, stores, info(extra)).html;

const two = [item('I1', 'Alpha Chips', 10), item('I2', 'Beta Bites', 10)];
const splitRun = () => runWith(two, { 'Blinkit:I1': price(20), 'Zepto:I1': price(40), 'Blinkit:I2': price(40), 'Zepto:I2': price(20) },
  rules({ Blinkit: { ...free, handling: 8 } }));

test('a split order starts with the total, then what to buy at each store with line amounts', () => {
  const text = seen(emailFor(splitRun()));
  assert.match(text, /Order like this · 2 orders ₹408 ₹192 cheaper than one store/);
  assert.match(text, /1\. Blinkit ₹208 Alpha Chips 10 × ₹20 ₹200 Fees estimate ₹8/);
  assert.match(text, /2\. Zepto ₹200 Beta Bites 10 × ₹20 ₹200 Fees estimate ₹0/);
});

test('the price table has a column for every store and marks the cheapest', () => {
  const html = emailFor(splitRun());
  const text = seen(html);
  assert.match(text, /Price for one pack Blinkit Zepto Instamart Alpha Chips 48 g × 10 ★ ₹20 ₹40 –/);
  assert.equal((html.match(/★ ₹/g) || []).length, 2);
});

test('equal prices are said to be equal instead of all being marked', () => {
  const run = runWith([two[0]], { 'Blinkit:I1': price(80), 'Zepto:I1': price(80), 'Swiggy Instamart:I1': price(80) });
  const html = emailFor(run);
  assert.match(seen(html), /× 10 · same price everywhere ₹80 ₹80 ₹80/);
  assert.ok(!html.includes('★ ₹'));
});

test('an item with no price anywhere is called out, once', () => {
  const run = runWith(two, { 'Blinkit:I1': price(20) });
  const text = seen(emailFor(run));
  assert.match(text, /Buy Beta Bites separately: no price today\./);
  assert.match(text, /Beta Bites 48 g × 10 No price in any store/);
  assert.ok(!text.includes('Not available anywhere:'));
});

test('one-store totals list the complete stores first and say what the others lack', () => {
  const run = runWith(two, { 'Blinkit:I1': price(1), 'Zepto:I1': price(40), 'Zepto:I2': price(20), 'Swiggy Instamart:I1': price(5) },
    rules({ 'Swiggy Instamart': { ...free, smallCartBelow: '', smallCartFee: '' } }));
  const text = seen(emailFor(run));
  const table = text.slice(text.indexOf('Everything from one store'));
  assert.match(table, /^Everything from one store Zepto all 2 items ₹600 Blinkit only 1 of 2 ₹10 Swiggy Instamart only 1 of 2 fees missing/);
});

test('says why a cheaper price was left out when that store has no fee total', () => {
  const run = runWith([two[0]], { 'Blinkit:I1': price(25), 'Swiggy Instamart:I1': price(23) },
    rules({ 'Swiggy Instamart': { ...free, smallCartBelow: '', smallCartFee: '' } }));
  const message = app.buildMessage(run, stores, info());
  for (const part of [message.text, seen(message.html).replace(/&#39;/g, "'")]) {
    assert.match(part, /Swiggy Instamart has Alpha Chips at (Rs |₹)23, but it is not used: its fees are not filled in\./);
  }
});

test('a doubtful or unavailable price is flagged in its cell', () => {
  const run = runWith([two[0]], { 'Blinkit:I1': price(20), 'Zepto:I1': { status: 'out_of_stock' }, 'Swiggy Instamart:I1': price(90) });
  run.offers.I1.Blinkit.checkPrice = true;
  assert.match(seen(emailFor(run)), /★ ₹20 ⚠ out of stock ₹90/);
});

test('with no recommendation there is a reason and no order', () => {
  const run = runWith([two[0]], {}, rules());
  const text = seen(emailFor(run));
  assert.match(text, /No recommendation today None of the items are available today\./);
  assert.ok(!text.includes('Order like this'));
});

test('names and links stay safe, and the order links to the product page', () => {
  const run = runWith([item('I1', 'Alpha <img> Chips', 2)], { 'Blinkit:I1': price(20), 'Zepto:I1': price(30) });
  const html = emailFor(run, { urls: { 'I1|Blinkit': 'https://blinkit.example/p/1', 'I1|Zepto': 'javascript:alert(1)' } });
  assert.ok(!html.includes('<img>'));
  assert.match(html, /href="https:\/\/blinkit\.example\/p\/1"[^>]*>Alpha &lt;img&gt; Chips</);
  assert.ok(!html.includes('javascript:'));
});
