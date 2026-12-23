/**
 * Store fees for one order. Rule values are rupees; blank ('' or null) means
 * unknown, except a blank minimum order, which means there is none.
 *
 * @typedef {{handling: *, deliveryFee: *, freeDeliveryFrom: *, smallCartFee: *,
 *   smallCartBelow: *, minimumOrder: *, verified: boolean, lastVerified: *}} FeeRule
 */

/**
 * A fee that applies below a threshold.
 * @return {{paise: number, missing: ?string}}
 */
function thresholdFee_(subtotal, fee, below, feeName, belowName) {
  if (fee === 0) return { paise: 0, missing: null };
  if (below !== null && subtotal >= below) return { paise: 0, missing: null };
  if (below === null) return { paise: 0, missing: belowName };
  if (fee === null) return { paise: 0, missing: feeName };
  return { paise: fee, missing: null };
}

/**
 * @param {FeeRule} rule
 * @param {number} subtotal Paise.
 */
function storeFees(rule, subtotal) {
  var handling = toPaise(rule.handling);
  var delivery = thresholdFee_(subtotal, toPaise(rule.deliveryFee), toPaise(rule.freeDeliveryFrom),
    'delivery fee', 'free delivery from');
  var smallCart = thresholdFee_(subtotal, toPaise(rule.smallCartFee), toPaise(rule.smallCartBelow),
    'small-cart fee', 'small-cart limit');
  var missing = [handling === null ? 'handling fee' : null, delivery.missing, smallCart.missing]
    .filter(Boolean);
  var minimum = toPaise(rule.minimumOrder);
  return {
    canOrder: minimum === null || subtotal >= minimum,
    known: missing.length === 0,
    missing: missing,
    handling: handling || 0,
    delivery: delivery.paise,
    smallCart: smallCart.paise,
    total: (handling || 0) + delivery.paise + smallCart.paise
  };
}

/** @return {Array<string>} Reasons to re-check a rule. */
function feeRuleWarnings(rule, today) {
  var warnings = [];
  if (rule.verified !== true) warnings.push('not verified');
  if (!rule.lastVerified) {
    warnings.push('no verification date');
  } else {
    var days = Math.floor((today.getTime() - new Date(rule.lastVerified).getTime()) / 86400000);
    if (days > 30) warnings.push('last verified over 30 days ago');
  }
  return warnings;
}
