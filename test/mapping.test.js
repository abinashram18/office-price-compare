'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./load');

const app = load('logic/packs.js', 'logic/mapping.js', 'logic/safe.js');
const item = (extra) => ({ brand: "Lay's", packValue: 48, packUnit: 'g', packs: 1, ...extra });
const found = (extra) => ({ name: "Lay's India's Magic Masala", brand: "Lay's", packText: '48 g', ...extra });
const match = (i, f) => app.matchProduct(item(i), found(f));

test('brand and pack both equal is a match, ignoring punctuation and case', () => {
  assert.equal(match({}, {}), 'match');
  assert.equal(match({ brand: 'Bingo!' }, { brand: 'BINGO' }), 'match');
  assert.equal(match({ brand: 'Lays' }, { brand: 'Lay’s' }), 'match');
});

test('a different brand is never a match', () => {
  assert.equal(match({}, { brand: 'Bingo' }), 'brand_mismatch');
  assert.equal(match({ brand: 'Amul' }, { brand: 'Amul Kool', name: 'Amul Kool Koko' }), 'brand_mismatch');
});

test('with no brand field, the name must start with the brand', () => {
  assert.equal(match({}, { brand: null }), 'match');
  assert.equal(match({}, { brand: '', name: "Classic Salted by Lay's" }), 'brand_mismatch');
  assert.equal(match({ brand: 'Lay' }, { brand: null }), 'brand_mismatch');
});

test('a different pack is a mismatch, an unreadable one needs a human', () => {
  assert.equal(match({}, { packText: '52 g' }), 'pack_mismatch');
  assert.equal(match({ packs: 4 }, {}), 'pack_mismatch');
  assert.equal(match({}, { packText: 'family pack' }), 'unresolved');
  assert.equal(match({ packValue: '' }, {}), 'unresolved');
});

test('nothing found, or no brand to compare, is unresolved', () => {
  assert.equal(app.matchProduct(item(), null), 'unresolved');
  assert.equal(match({}, { name: '', brand: '' }), 'unresolved');
  assert.equal(match({ brand: '' }, {}), 'unresolved');
});

test('only approved match rows with a product ID enter the comparison', () => {
  const rows = [
    { itemId: 'a', approved: true, matchStatus: 'match', productId: '1' },
    { itemId: 'b', approved: false, matchStatus: 'match', productId: '2' },
    { itemId: 'c', approved: true, matchStatus: 'pack_mismatch', productId: '3' },
    { itemId: 'd', approved: true, matchStatus: 'match', productId: '' },
  ];
  assert.deepEqual(plain(app.approvedLinks(rows)).map((r) => r.itemId), ['a']);
});

test('clearing a link removes what was found and the approval, not the link', () => {
  const cleared = plain(app.clearedLink({
    itemId: 'a', store: 'Zepto', link: 'https://x', productId: '1', nameFound: 'n',
    packFound: '48 g', matchStatus: 'match', approved: true, lastChecked: 'today', checkedFor: 'x',
  }));
  assert.deepEqual(cleared, {
    itemId: 'a', store: 'Zepto', link: 'https://x', productId: '', nameFound: '',
    packFound: '', matchStatus: 'unresolved', approved: false, lastChecked: '', checkedFor: '',
  });
});

test('lists the store rows that active items are still missing', () => {
  const items = [{ itemId: 'a', active: true }, { itemId: 'b', active: false }, { itemId: '', active: true }];
  const links = [{ itemId: 'a', store: 'Blinkit' }];
  assert.deepEqual(plain(app.missingLinkRows(items, links, ['Blinkit', 'Zepto'])),
    [{ itemId: 'a', store: 'Zepto', matchStatus: 'unresolved' }]);
});

test('text that could run as a formula is stored as plain text', () => {
  for (const bad of ['=1+1', '+91', '-x', '@a', '\t=1', '\r=1']) {
    assert.equal(app.safeCell(bad), `'${bad}`);
  }
  assert.equal(app.safeCell('Amul Taaza'), 'Amul Taaza');
  assert.equal(app.safeCell(65), 65);
  assert.equal(app.safeCell(null), '');
});

test('a store brand that also names the product line is the same brand', () => {
  const hearts = { name: 'Britannia Little Hearts Classic', brand: 'Britannia', packValue: 79, packUnit: 'g', packs: 1 };
  assert.equal(app.matchProduct(hearts, { name: 'Classic', brand: 'Britannia Little Hearts', packText: '79 g' }), 'match');
  assert.equal(app.matchProduct(hearts, { name: 'Classic', brand: 'Britanniana', packText: '79 g' }), 'brand_mismatch');
});
