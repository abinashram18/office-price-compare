'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./load');

const app = load('logic/packs.js');
const parse = (text) => plain(app.parsePack(text));
const compare = (a, b) => app.comparePacks(app.parsePack(a), app.parsePack(b));

test('normalises weight and volume to g and ml', () => {
  assert.deepEqual(parse('500 g'), { base: 'g', each: 500, count: 1 });
  assert.deepEqual(parse('0.5 kg'), { base: 'g', each: 500, count: 1 });
  assert.deepEqual(parse('117g'), { base: 'g', each: 117, count: 1 });
  assert.deepEqual(parse('1 L'), { base: 'ml', each: 1000, count: 1 });
  assert.deepEqual(parse('1 ltr'), { base: 'ml', each: 1000, count: 1 });
  assert.deepEqual(parse('1000 ml'), { base: 'ml', each: 1000, count: 1 });
});

test('reads multipacks and piece counts', () => {
  assert.deepEqual(parse('2 x 500 ml'), { base: 'ml', each: 500, count: 2 });
  assert.deepEqual(parse('500 ml x 2'), { base: 'ml', each: 500, count: 2 });
  assert.deepEqual(parse('Pack of 4 x 48 g'), { base: 'g', each: 48, count: 4 });
  assert.deepEqual(parse('Pack of 6'), { base: 'pcs', each: 6, count: 1 });
  assert.deepEqual(parse('6 pcs'), { base: 'pcs', each: 6, count: 1 });
});

test('returns unknown (null) for text it is not sure about', () => {
  const unsure = [
    '', null, undefined, 'family pack', '200-250 g', '500 g + 100 g free',
    'approx 1 kg', '100 g (Pack of 2)', '0 g', '1,5 kg', '2 x 3 x 100 g',
  ];
  for (const text of unsure) {
    assert.equal(app.parsePack(text), null, `expected unknown for ${text}`);
  }
});

test('equal units match, different sizes and bundles do not', () => {
  assert.equal(compare('0.5 kg', '500 g'), 'match');
  assert.equal(compare('1 L', '1000 ml'), 'match');
  assert.equal(compare('Pack of 6', '6 pcs'), 'match');
  assert.equal(compare('1 L', '900 ml'), 'mismatch');
  assert.equal(compare('2 x 500 ml', '1 L'), 'mismatch');
  assert.equal(compare('500 g', '500 ml'), 'mismatch');
});

test('cannot compare unreadable text, or a piece count with a weight', () => {
  assert.equal(compare('500 g', 'family pack'), 'unknown');
  assert.equal(compare('48 g', 'Pack of 6'), 'unknown');
});

test('builds a pack from the Items tab columns', () => {
  assert.deepEqual(plain(app.packFromParts(1, 'L', 1)), { base: 'ml', each: 1000, count: 1 });
  assert.deepEqual(plain(app.packFromParts(48, 'g', 4)), { base: 'g', each: 48, count: 4 });
  assert.deepEqual(plain(app.packFromParts(750, 'g', '')), { base: 'g', each: 750, count: 1 });
  assert.equal(app.packFromParts('', 'g', 1), null);
  assert.equal(app.packFromParts(750, 'box', 1), null);
});

test('unit price is per kg, per litre or per piece', () => {
  assert.deepEqual(plain(app.unitPrice(30000, app.parsePack('750 g'))), { paise: 40000, per: 'kg' });
  assert.deepEqual(plain(app.unitPrice(6000, app.parsePack('2 x 500 ml'))), { paise: 6000, per: 'L' });
  assert.deepEqual(plain(app.unitPrice(6000, app.parsePack('6 pcs'))), { paise: 1000, per: 'piece' });
  assert.equal(app.unitPrice(6000, null), null);
});

test('a packaging word after the size is ignored', () => {
  for (const [text, same] of [['750 g Pouch', '750 g'], ['1 kg Jar', '1 kg'], ['500 g pouch', '500 g']]) {
    assert.deepEqual(parse(text), parse(same), text);
  }
  assert.equal(parse('1 Combo'), null);
});
