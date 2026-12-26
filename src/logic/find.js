/**
 * Finds each item's product in each store. It only fills in rows; a person
 * approves them before any price is used.
 */

function nameWords_(text) {
  return brandWords_(text).split(' ').filter(function (word) {
    return word && ['and', 'the', 'with'].indexOf(word) === -1;
  });
}

/**
 * @return {{row: ?Object, note: string}} The one search result that has the
 *   exact brand, pack and every word of the item's name, or why there is none.
 */
function pickFound(item, rows) {
  var wanted = nameWords_(item.name);
  var good = {};
  rows.forEach(function (row) {
    if (row.status !== 'ok' || !row.productId) return;
    if (matchProduct(item, { name: row.name, brand: row.brand, packText: row.quantity }) !== 'match') return;
    // Stores often leave the brand out of the name and give it separately.
    var have = nameWords_((row.brand || '') + ' ' + row.name);
    if (wanted.every(function (word) { return have.indexOf(word) !== -1; })) good[row.productId] = row;
  });
  var ids = Object.keys(good);
  if (ids.length === 1) return { row: good[ids[0]], note: '' };
  return {
    row: null,
    note: (ids.length ? 'More than one looks right' : 'Not found') + ': paste the product link'
  };
}

function searchQuery_(item) {
  var pack = item.packValue + ' ' + item.packUnit;
  if (Number(item.packs) > 1) pack += ' x ' + item.packs;
  return item.name + ' ' + pack;
}

function filledLink_(job, row, address, matchStatus, checkedOn) {
  var link = Object.assign({}, job.link, {
    link: address, productId: String(row.productId), nameFound: row.name, packFound: row.quantity,
    matchStatus: matchStatus, approved: false, lastChecked: checkedOn
  });
  link.checkedFor = linkStamp(job.item, link);
  return link;
}

function emptyResult_(job, note, checkedOn) {
  return Object.assign(clearedLink(job.link), { nameFound: note, lastChecked: checkedOn });
}

function unique_(values) {
  return values.filter(function (value, i) { return values.indexOf(value) === i; });
}

/**
 * @param {{items: Array, links: Array, location: Object, checkedOn: string,
 *   runActor: function(Object, number): Array, outOfTime: function(): boolean,
 *   save: (function(Object)|undefined)}} input
 * @return {Array} The link rows that changed.
 */
function findLinks(input) {
  var items = {};
  input.items.forEach(function (item) { if (item.itemId && item.active === true) items[item.itemId] = item; });
  var search = [];
  var pasted = {};
  input.links.forEach(function (link) {
    var item = items[link.itemId];
    if (!item || (link.link && link.checkedFor === linkStamp(item, link))) return;
    var job = { item: item, link: link };
    if (!link.link) search.push(job);
    else (pasted[link.store] = pasted[link.store] || []).push(job);
  });

  var updates = [];
  var keep = function (link) {
    updates.push(link);
    if (input.save) input.save(link);
  };
  var perStore = 10;
  if (search.length && !input.outOfTime()) {
    var queries = unique_(search.map(function (job) { return searchQuery_(job.item); }));
    var stores = unique_(search.map(function (job) { return job.link.store; }));
    var rows = input.runActor(Object.assign({
      mode: 'search', queries: queries, platforms: stores.map(apifyPlatform), maxResultsPerPlatform: perStore
    }, apifyLocation(input.location, stores)),
    apifyCap(queries.length * stores.length * perStore * APIFY_SEARCH_ROW_USD));
    search.forEach(function (job) {
      var query = searchQuery_(job.item);
      var platform = apifyPlatform(job.link.store).toLowerCase();
      var mine = rows.filter(function (row) {
        return row.query === query && String(row.platform).toLowerCase() === platform;
      });
      var picked = pickFound(job.item, mine);
      var failed = mine.some(function (row) { return row.status === 'error'; });
      if (!picked.row) {
        var note = failed ? 'The store did not answer: run findProducts again' : picked.note;
        keep(emptyResult_(job, note, input.checkedOn));
      }
      else {
        var address = picked.row.url || apifyPlatform(job.link.store) + ':' + picked.row.productId;
        keep(filledLink_(job, picked.row, address, 'match', input.checkedOn));
      }
    });
  }

  // One pasted link per store in each run, so each answer belongs to one row.
  for (var turn = 0; !input.outOfTime(); turn++) {
    var batch = Object.keys(pasted).map(function (store) { return pasted[store][turn]; }).filter(Boolean);
    if (!batch.length) break;
    var answers = input.runActor(Object.assign({
      mode: 'items', itemIds: batch.map(function (job) { return job.link.link; })
    }, apifyLocation(input.location, batch.map(function (job) { return job.link.store; }))),
    apifyCap(batch.length * APIFY_ITEM_USD));
    batch.forEach(function (job) {
      var platform = apifyPlatform(job.link.store).toLowerCase();
      var row = answers.filter(function (a) {
        return a.status === 'ok' && String(a.platform).toLowerCase() === platform;
      })[0];
      if (!row) {
        keep(Object.assign({}, job.link, {
          nameFound: 'Link not found in this store', lastChecked: input.checkedOn
        }));
        return;
      }
      var match = matchProduct(job.item, { name: row.name, brand: row.brand, packText: row.quantity });
      keep(filledLink_(job, row, job.link.link, match, input.checkedOn));
    });
  }
  return updates;
}
