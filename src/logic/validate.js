/**
 * Decides whether one provider result can be used in the comparison.
 *
 * @typedef {{status: string, usable: boolean, pricePaise: ?number, reason: string,
 *   checkPrice: boolean, stockChecked: boolean}} Offer
 */

function unusable_(status, reason) {
  return {
    status: status, usable: false, pricePaise: null, reason: reason,
    checkPrice: false, stockChecked: false
  };
}

function median_(values) {
  var sorted = values.slice().sort(function (a, b) { return a - b; });
  var mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * @param {Object} result Normalised provider result.
 * @param {number} qty Quantity needed.
 * @param {Array<number>} history Valid prices in rupees from the last 7 days.
 * @return {Offer}
 */
function checkOffer(result, qty, history) {
  var reasons = {
    out_of_stock: 'out of stock', not_found: 'not sold here', unmapped: 'no approved link',
    invalid: 'price looks wrong', error: 'could not be checked'
  };
  if (result.status !== 'ok') return unusable_(result.status, reasons[result.status] || 'not available');

  var price = toPaise(result.price);
  if (price === null || price <= 0) return unusable_('invalid', 'price looks wrong');
  var mrp = toPaise(result.mrp);
  if (mrp !== null && mrp > 0 && price > mrp) return unusable_('invalid', 'price is above MRP');

  var hasStock = typeof result.inventory === 'number';
  var hasCap = typeof result.maxOrderQty === 'number';
  var offer = {
    status: 'ok', usable: true, pricePaise: price, reason: '',
    checkPrice: false, stockChecked: hasStock || hasCap
  };
  if (hasStock && result.inventory < qty) {
    offer.usable = false;
    offer.reason = 'only ' + result.inventory + ' in stock, need ' + qty;
  } else if (hasCap && result.maxOrderQty < qty) {
    offer.usable = false;
    offer.reason = 'limit of ' + result.maxOrderQty + ' per order, need ' + qty;
  }

  var past = (history || []).map(toPaise).filter(function (p) { return p !== null && p > 0; });
  if (past.length) {
    var usual = median_(past);
    offer.checkPrice = Math.abs(price - usual) * 100 > usual * 40;
  }
  return offer;
}
