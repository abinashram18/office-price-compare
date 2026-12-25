/** One price check: look up approved links, validate, compare. */

/**
 * @param {{items: Array, links: Array, stores: Array<string>, rules: Object,
 *   history: Object, provider: Object, minSplitSaving: number}} input
 *   history['itemId|store'] = prices in rupees from the last 7 days.
 */
function runComparison(input) {
  var items = [];
  var skipped = [];
  input.items.forEach(function (item) {
    if (item.active !== true || !item.itemId) return;
    if (!(Number(item.qty) > 0)) skipped.push(item.itemId);
    else items.push(Object.assign({}, item, { id: item.itemId, qty: Number(item.qty) }));
  });

  var trusted = {};
  approvedLinks(input.links).forEach(function (link) {
    trusted[link.itemId + '|' + link.store] = link;
  });

  var rows = [];
  var requests = [];
  var pending = [];
  items.forEach(function (item) {
    input.stores.forEach(function (store) {
      var row = { item: item, store: store, result: null, offer: null };
      var link = trusted[item.id + '|' + store];
      if (link && link.checkedFor === linkStamp(item, link)) {
        requests.push({ itemId: item.id, store: store, productId: String(link.productId) });
        pending.push(row);
      } else {
        row.offer = checkOffer({ status: 'unmapped' }, item.qty, []);
      }
      rows.push(row);
    });
  });

  var results = requests.length ? input.provider.fetchItems(requests) : [];
  if (results.length !== requests.length) throw new Error('The price provider skipped some lookups.');
  pending.forEach(function (row, i) {
    var result = results[i];
    if (result.itemId !== row.item.id || result.store !== row.store) {
      throw new Error('The price provider returned results out of order.');
    }
    row.result = result;
    row.offer = checkOffer(result, row.item.qty, input.history[row.item.id + '|' + row.store]);
    var wanted = packFromParts(row.item.packValue, row.item.packUnit, row.item.packs);
    if (result.status === 'ok' && comparePacks(wanted, parsePack(result.packText)) !== 'match') {
      row.offer = unusable_('invalid', 'pack size does not match');
    }
  });

  var offers = {};
  rows.forEach(function (row) {
    offers[row.item.id] = offers[row.item.id] || {};
    offers[row.item.id][row.store] = row.offer;
  });
  var errors = results.filter(function (r) { return r.status === 'error'; }).length;
  var failedTooMany = errors * 2 > requests.length;
  var comparison = compareBasket({
    items: items, stores: input.stores, offers: offers, rules: input.rules,
    minSplitSaving: input.minSplitSaving
  });
  var none = failedTooMany ? 'too_many_errors' : (requests.length ? null : 'nothing_mapped');
  if (none) comparison.recommendation = { type: 'none', reason: none, plan: null, savingPaise: null };

  var names = {};
  input.items.forEach(function (item) { if (item.itemId) names[item.itemId] = item.name; });
  return {
    items: items, skipped: skipped, names: names, rows: rows, offers: offers,
    lookups: requests.length, errors: errors, failedTooMany: failedTooMany,
    cheapest: cheapestPerItem(items, input.stores, offers), comparison: comparison
  };
}
