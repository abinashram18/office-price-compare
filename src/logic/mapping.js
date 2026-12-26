/**
 * Matching a store's product to an item. Exact brand and pack size only;
 * anything unclear is left for a human.
 */

function brandWords_(text) {
  return String(text == null ? '' : text).toLowerCase().replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * A store may give the product line as the brand ("Britannia Little Hearts").
 * That counts only if the extra words are in the item's own name.
 */
function isProductLine_(brand, wanted, itemName) {
  if (brand.indexOf(wanted + ' ') !== 0) return false;
  var named = brandWords_(itemName).split(' ');
  return brand.slice(wanted.length + 1).split(' ').every(function (word) {
    return named.indexOf(word) !== -1;
  });
}

/**
 * @param {{name: string, brand: string, packValue: *, packUnit: string, packs: *}} item
 * @param {?{name: string, brand: ?string, packText: ?string}} found
 * @return {'match'|'pack_mismatch'|'brand_mismatch'|'unresolved'}
 */
function matchProduct(item, found) {
  if (!found) return 'unresolved';
  var wanted = brandWords_(item.brand);
  var brand = brandWords_(found.brand);
  var name = brandWords_(found.name);
  if (!wanted || (!brand && !name)) return 'unresolved';
  var sameBrand = brand
    ? brand === wanted || isProductLine_(brand, wanted, item.name)
    : (name + ' ').indexOf(wanted + ' ') === 0;
  if (!sameBrand) return 'brand_mismatch';
  var pack = comparePacks(packFromParts(item.packValue, item.packUnit, item.packs), parsePack(found.packText));
  if (pack === 'mismatch') return 'pack_mismatch';
  return pack === 'match' ? 'match' : 'unresolved';
}

/**
 * What a link was checked and approved for. If the link or the item changes,
 * the stamp no longer fits and the price is not used.
 */
function linkStamp(item, link) {
  return [item.name, item.brand, item.packValue, item.packUnit, item.packs, link.link].join('|');
}

function approvedLinks(rows) {
  return rows.filter(function (row) {
    return row.approved === true && row.matchStatus === 'match' && Boolean(row.productId);
  });
}

/** A changed link or item needs resolving and approving again. */
function clearedLink(row) {
  return Object.assign({}, row, {
    productId: '', nameFound: '', packFound: '', matchStatus: 'unresolved',
    approved: false, lastChecked: '', checkedFor: ''
  });
}

/** @return {Array<{itemId: string, store: string, matchStatus: string}>} */
function missingLinkRows(items, links, stores) {
  var have = {};
  links.forEach(function (link) { have[link.itemId + '|' + link.store] = true; });
  var missing = [];
  items.forEach(function (item) {
    if (!item.itemId || item.active !== true) return;
    stores.forEach(function (store) {
      if (!have[item.itemId + '|' + store]) {
        missing.push({ itemId: item.itemId, store: store, matchStatus: 'unresolved' });
      }
    });
  });
  return missing;
}
