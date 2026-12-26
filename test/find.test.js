'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./load');

const app = load('providers/provider.js', 'providers/apify.js', 'logic/packs.js', 'logic/mapping.js', 'logic/find.js');
const lays = { itemId: 'I3', active: true, name: "Lay's India's Magic Masala", brand: "Lay's", packValue: 48, packUnit: 'g', packs: 1, qty: 20 };
const hearts = { itemId: 'I4', active: true, name: 'Britannia Little Hearts Classic', brand: 'Britannia', packValue: 79, packUnit: 'g', packs: 1, qty: 15 };
const found = (platform, productId, name, quantity, extra = {}) => ({
  status: 'ok', platform, productId, name, brand: name.split(' ')[0], quantity,
  url: `https://shop.example/${platform}/${productId}`, query: "Lay's India's Magic Masala 48 g", ...extra,
});
const emptyLink = (itemId, store, row) => ({ row, itemId, store, link: '', productId: '', matchStatus: 'unresolved', approved: false, checkedFor: '' });

test('only the exact brand, pack and every word of the name are accepted', () => {
  const good = found('BlinkIt', '1', "Lay's India's Magic Masala Potato Chips", '48 g');
  const wrong = [
    found('BlinkIt', '2', "Lay's American Style Cream & Onion", '48 g'),
    found('BlinkIt', '3', "Lay's India's Magic Masala Potato Chips", '52.9 g'),
    found('BlinkIt', '4', "Kurkure India's Magic Masala", '48 g'),
  ];
  assert.equal(app.pickFound(lays, [good, ...wrong]).row.productId, '1');
  assert.match(app.pickFound(lays, wrong).note, /Not found/);
});

test('two products that both look right are left for a person', () => {
  const two = [found('BlinkIt', '1', "Lay's India's Magic Masala", '48 g'), found('BlinkIt', '2', "Lay's India's Magic Masala", '48 g')];
  const picked = app.pickFound(lays, two);
  assert.equal(picked.row, null);
  assert.match(picked.note, /More than one/);
});

function run(links, answer, items = [lays, hearts]) {
  const calls = [];
  const updates = app.findLinks({
    items, links, location: { latitude: 1, longitude: 2, pincode: '560001' }, checkedOn: '26 Dec 2026',
    runActor: (input, maxUsd) => { calls.push(plain({ input, maxUsd })); return answer(input); },
    outOfTime: () => false,
  });
  return { calls, updates: plain(updates) };
}

test('searches in one run for rows without a link and leaves approval to a person', () => {
  const { calls, updates } = run([emptyLink('I3', 'Blinkit', 2), emptyLink('I3', 'Zepto', 3)],
    () => [found('BlinkIt', '1', "Lay's India's Magic Masala", '48 g')]);
  assert.equal(calls.length, 1);
  assert.deepEqual([calls[0].input.mode, calls[0].input.queries, calls[0].input.platforms, calls[0].input.maxResultsPerPlatform],
    ['search', ["Lay's India's Magic Masala 48 g"], ['BlinkIt', 'Zepto'], 10]);
  assert.ok(calls[0].maxUsd <= 0.05);
  const [blinkit, zepto] = updates;
  assert.deepEqual([blinkit.row, blinkit.productId, blinkit.matchStatus, blinkit.approved, blinkit.link],
    [2, '1', 'match', false, 'https://shop.example/BlinkIt/1']);
  assert.equal(blinkit.checkedFor, app.linkStamp(lays, blinkit));
  assert.deepEqual([zepto.row, zepto.productId, zepto.matchStatus, zepto.link], [3, '', 'unresolved', '']);
  assert.match(zepto.nameFound, /Not found/);
});

test('a pasted link is looked up as it is and its pack is checked', () => {
  const pasted = [{ ...emptyLink('I3', 'Swiggy Instamart', 4), link: 'https://instamart.example/p/a' },
    { ...emptyLink('I4', 'Swiggy Instamart', 5), link: 'https://instamart.example/p/b' }];
  const answers = {
    'https://instamart.example/p/a': found('Swiggy', 'A', "Lay's India's Magic Masala", '52.9 g'),
    'https://instamart.example/p/b': found('Swiggy', 'B', 'Britannia Little Hearts Biscuits', '79 g'),
  };
  const { calls, updates } = run(pasted, (input) => input.itemIds.map((url) => answers[url]));
  assert.equal(calls.length, 2, 'one link per store in each run, so answers cannot be mixed up');
  assert.deepEqual(updates.map((u) => [u.row, u.productId, u.matchStatus, u.approved, u.link]), [
    [4, 'A', 'pack_mismatch', false, 'https://instamart.example/p/a'],
    [5, 'B', 'match', false, 'https://instamart.example/p/b'],
  ]);
});

test('rows already looked up are not paid for again, a changed item is', () => {
  const done = { ...emptyLink('I3', 'Blinkit', 2), link: 'https://a', productId: '1', matchStatus: 'match', approved: true };
  done.checkedFor = app.linkStamp(lays, done);
  assert.equal(run([done], () => []).calls.length, 0);
  assert.equal(run([done], () => [], [{ ...lays, packValue: 52 }, hearts]).calls.length, 1);
});

test('stops starting new lookups when time is short', () => {
  const updates = app.findLinks({
    items: [lays], links: [emptyLink('I3', 'Blinkit', 2)], location: { latitude: 1, longitude: 2 },
    checkedOn: 'x', runActor: () => { throw new Error('must not run'); }, outOfTime: () => true,
  });
  assert.equal(updates.length, 0);
});

// Real search results from the actor, 26 Dec 2026, with the location removed.
const real = require('./fixtures/apify-search.json');
const catalogue = [
  ["Kellogg's Muesli Fruit, Nut & Seeds", "Kellogg's", 750, 'g'], ['Bingo! Mad Angles Achaari Masti', 'Bingo!', 117, 'g'],
  ["Lay's India's Magic Masala", "Lay's", 48, 'g'], ['Britannia Little Hearts Classic', 'Britannia', 79, 'g'], ['Amul Taaza Toned Milk', 'Amul', 1, 'L'],
].map(([name, brand, packValue, packUnit], i) => ({ itemId: `I${i + 1}`, active: true, name, brand, packValue, packUnit, packs: 1 }));
function pickReal(item, platform) {
  const query = `${item.name} ${item.packValue} ${item.packUnit}`;
  return app.pickFound(item, real.filter((r) => r.query === query && r.platform === platform));
}

test('finds real products whose names leave out the brand, or whose pack says Pouch', () => {
  const [muesli, , lays, hearts, milk] = catalogue;
  for (const platform of ['BlinkIt', 'Swiggy', 'BigBasket', 'Minutes']) {
    assert.equal(pickReal(muesli, platform).row?.brand, "Kellogg's", `muesli ${platform}`);
    assert.match(pickReal(hearts, platform).row?.name || '', /Classic/, `hearts ${platform}`);
  }
  for (const platform of ['BlinkIt', 'Zepto', 'Swiggy', 'BigBasket']) {
    assert.match(pickReal(milk, platform).row?.name || '', /Taaza/, `milk ${platform}`);
  }
  assert.equal(pickReal(lays, 'BigBasket').row?.quantity, '48 g');
});

test('real results never give a different brand, size or flavour', () => {
  for (const item of catalogue) {
    for (const platform of ['BlinkIt', 'Zepto', 'Swiggy', 'BigBasket', 'Minutes']) {
      const { row } = pickReal(item, platform);
      if (!row) continue;
      const wantedGrams = item.packUnit === 'L' ? /^1 ?(l|ltr)$/i : new RegExp(`^${item.packValue} g( Pouch)?$`);
      assert.match(row.quantity, wantedGrams, `${item.name} ${platform}`);
      assert.ok(row.brand.toLowerCase().startsWith(item.brand.toLowerCase().replace('!', '')), row.brand);
    }
  }
  assert.equal(pickReal(catalogue[1], 'Swiggy').row, null, 'only 100 g packs are sold');
  assert.equal(pickReal(catalogue[2], 'Swiggy').row, null, 'only 52.9 g is sold');
});

test('a store that failed is not reported as not selling the item', () => {
  const { updates } = run([emptyLink('I3', 'Blinkit', 2)],
    () => [{ status: 'error', platform: 'BlinkIt', query: "Lay's India's Magic Masala 48 g", error: 'timeout' }]);
  assert.match(updates[0].nameFound, /did not answer/);
});
