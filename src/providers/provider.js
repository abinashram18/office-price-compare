/**
 * Every price provider returns this shape, one per request, in request order.
 * A provider is {name: string, fetchItems: function(Array<Request>): Array<Result>}.
 *
 * @typedef {{itemId: string, store: string, productId: string}} Request
 * @typedef {{itemId: string, store: string,
 *   status: 'ok'|'out_of_stock'|'not_found'|'unmapped'|'invalid'|'error',
 *   price: ?number, mrp: ?number, productName: ?string, packText: ?string,
 *   inventory: ?number, maxOrderQty: ?number, url: ?string, fetchedAt: ?string,
 *   error: ?string}} Result
 */

/** @return {Result} */
function providerResult(fields) {
  var statuses = ['ok', 'out_of_stock', 'not_found', 'unmapped', 'invalid', 'error'];
  if (statuses.indexOf(fields.status) === -1) throw new Error('Unknown status: ' + fields.status);
  var result = {};
  ['itemId', 'store', 'status', 'price', 'mrp', 'productName', 'packText', 'inventory',
    'maxOrderQty', 'url', 'fetchedAt', 'error'].forEach(function (key) {
    result[key] = fields[key] === undefined ? null : fields[key];
  });
  return result;
}
