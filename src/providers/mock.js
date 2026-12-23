/**
 * Offline provider for tests and samples.
 * table['Store:productId'] = fields of a result (status defaults to 'ok').
 */
function createMockProvider(table, now) {
  return {
    name: 'mock',
    fetchItems: function (requests) {
      return requests.map(function (request) {
        var base = { itemId: request.itemId, store: request.store, fetchedAt: now || null };
        if (!request.productId) return providerResult(Object.assign(base, { status: 'unmapped' }));
        var found = table[request.store + ':' + request.productId];
        return providerResult(Object.assign(base, { status: found ? 'ok' : 'not_found' }, found));
      });
    }
  };
}
