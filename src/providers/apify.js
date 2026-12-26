/**
 * Prices from the Apify actor "quickcommerceapi/quickcommerce-prices".
 * Field names come from the actor's published input and example output.
 */

var APIFY_ITEM_USD = 0.00199;
var APIFY_SEARCH_ROW_USD = 0.00099;

/** The actor's name for each store. */
function apifyPlatform(store) {
  var names = {
    'Blinkit': 'BlinkIt', 'Zepto': 'Zepto', 'Swiggy Instamart': 'Swiggy',
    'BigBasket': 'BigBasket', 'Flipkart Minutes': 'Minutes'
  };
  return names[store] || store;
}

/** A spending cap for one run: the expected cost and a little over. */
function apifyCap(usd) {
  return Math.ceil((usd + 0.01) * 1000) / 1000;
}

/** @return {Object} The location part of the actor input. Throws if unfinished. */
function apifyLocation(location, stores) {
  var latitude = location.latitude;
  var longitude = location.longitude;
  if (typeof latitude !== 'number' || typeof longitude !== 'number') {
    throw new Error('Fill in the office latitude and longitude in the Settings tab.');
  }
  var input = { latitude: latitude, longitude: longitude };
  if (/^\d{6}$/.test(location.pincode || '')) input.pincode = location.pincode;
  else if (stores.indexOf('Flipkart Minutes') !== -1) {
    throw new Error('Fill in the 6-digit office pincode in the Settings tab.');
  }
  return input;
}

function apifyRowKey_(platform, productId) {
  return String(platform).toLowerCase() + ':' + String(productId);
}

function apifyRowResult_(request, row) {
  var base = { itemId: request.itemId, store: request.store };
  if (!row) return providerResult(Object.assign(base, { status: 'error', error: 'no answer for this item' }));
  Object.assign(base, {
    productName: row.name, packText: row.quantity, url: row.url, fetchedAt: row.scrapedAt,
    inventory: typeof row.inventory === 'number' ? row.inventory : null
  });
  if (row.status === 'ok') {
    if (row.available === false) return providerResult(Object.assign(base, { status: 'out_of_stock' }));
    return providerResult(Object.assign(base, { status: 'ok', price: row.price, mrp: row.mrp }));
  }
  if (row.status === 'not_found' || row.status === 'no_results' || row.status === 'not_available') {
    return providerResult(Object.assign(base, { status: 'not_found' }));
  }
  return providerResult(Object.assign(base, { status: 'error', error: row.error || String(row.status) }));
}

/**
 * @param {function(Object, number): Array<Object>} runActor Runs the actor with an
 *   input and a spending cap in dollars, and returns its rows.
 */
function createApifyProvider(runActor, location) {
  return {
    name: 'apify',
    fetchItems: function (requests) {
      var input = Object.assign({
        mode: 'items',
        itemIds: requests.map(function (r) { return apifyPlatform(r.store) + ':' + r.productId; })
      }, apifyLocation(location, requests.map(function (r) { return r.store; })));
      var found = {};
      runActor(input, apifyCap(requests.length * APIFY_ITEM_USD)).forEach(function (row) {
        found[apifyRowKey_(row.platform, row.productId)] = row;
      });
      return requests.map(function (request) {
        return apifyRowResult_(request, found[apifyRowKey_(apifyPlatform(request.store), request.productId)]);
      });
    }
  };
}
