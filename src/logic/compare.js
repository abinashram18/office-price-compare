/**
 * Cheapest store per item, and the cheapest way to buy the whole list.
 *
 * offers[itemId][store] = {usable, pricePaise, checkPrice}
 * items = [{id, qty}]
 */

function isUsable_(offers, itemId, store) {
  return Boolean(offers[itemId] && offers[itemId][store] && offers[itemId][store].usable);
}

function cheapestPerItem(items, stores, offers) {
  return items.map(function (item) {
    var priced = stores.filter(function (s) { return isUsable_(offers, item.id, s); });
    var price = function (s) { return offers[item.id][s].pricePaise; };
    var best = priced.length ? Math.min.apply(null, priced.map(price)) : null;
    var rest = priced.filter(function (s) { return price(s) > best; });
    var next = rest.length ? Math.min.apply(null, rest.map(price)) : null;
    var winners = priced.filter(function (s) { return price(s) === best; });
    return {
      itemId: item.id,
      stores: winners,
      pricePaise: best,
      nextStores: rest.filter(function (s) { return price(s) === next; }),
      nextPricePaise: next,
      differencePaise: next === null ? null : next - best,
      checkPrice: winners.some(function (s) { return offers[item.id][s].checkPrice; })
    };
  });
}

/** Costs a given {itemId: store}. Items not in the assignment are not bought. */
function planFromAssignment(items, assignment, offers, rules) {
  var perStore = {};
  items.forEach(function (item) {
    var store = assignment[item.id];
    if (!store) return;
    perStore[store] = perStore[store] || { items: [], subtotalPaise: 0 };
    perStore[store].items.push(item.id);
    perStore[store].subtotalPaise += offers[item.id][store].pricePaise * item.qty;
  });
  var plan = {
    stores: Object.keys(perStore).sort(), assignment: assignment, perStore: perStore,
    subtotalPaise: 0, feesPaise: 0, totalPaise: 0, feesKnown: true, canOrder: true
  };
  plan.stores.forEach(function (store) {
    var part = perStore[store];
    part.fees = storeFees(rules[store] || {}, part.subtotalPaise);
    plan.subtotalPaise += part.subtotalPaise;
    plan.feesPaise += part.fees.total;
    plan.feesKnown = plan.feesKnown && part.fees.known;
    plan.canOrder = plan.canOrder && part.fees.canOrder;
  });
  plan.totalPaise = plan.subtotalPaise + plan.feesPaise;
  return plan;
}

/** Orderable beats not, known fees beat unknown, then the lower total. */
function isBetter_(a, b) {
  if (a.canOrder !== b.canOrder) return a.canOrder;
  if (a.feesKnown !== b.feesKnown) return a.feesKnown;
  if (a.totalPaise !== b.totalPaise) return a.totalPaise < b.totalPaise;
  return a.stores.length < b.stores.length;
}

function withMoves_(assignment, moves) {
  var copy = Object.assign({}, assignment);
  moves.forEach(function (move) { copy[move[0]] = move[1]; });
  return copy;
}

/**
 * Groups of items moved into one store to take it over a fee threshold,
 * cheapest first by extra cost, and by extra cost per rupee gained.
 */
function fillMoves_(plan, items, stores, offers, rules) {
  var moves = [];
  stores.forEach(function (store) {
    var rule = rules[store] || {};
    var subtotal = plan.perStore[store] ? plan.perStore[store].subtotalPaise : 0;
    var candidates = items.filter(function (item) {
      return plan.assignment[item.id] !== store && isUsable_(offers, item.id, store);
    }).map(function (item) {
      var gain = offers[item.id][store].pricePaise * item.qty;
      var now = offers[item.id][plan.assignment[item.id]].pricePaise * item.qty;
      return { id: item.id, gain: gain, extra: gain - now };
    });
    var orders = [
      candidates.slice().sort(function (a, b) { return a.extra - b.extra; }),
      candidates.slice().sort(function (a, b) { return a.extra / a.gain - b.extra / b.gain; })
    ];
    [rule.freeDeliveryFrom, rule.smallCartBelow, rule.minimumOrder].forEach(function (value) {
      var threshold = toPaise(value);
      if (threshold === null || threshold <= subtotal) return;
      orders.forEach(function (order) {
        var total = subtotal;
        var group = [];
        for (var i = 0; i < order.length && total < threshold; i++) {
          total += order[i].gain;
          group.push([order[i].id, store]);
        }
        if (total >= threshold) moves.push(group);
      });
    });
  });
  return moves;
}

/** Changes of one item, then pairs, then threshold-filling groups, while the total falls. */
function improve_(start, items, stores, offers, rules) {
  var minStores = stores.length > 1 ? 2 : 1;
  var plan = start;

  function accept(moves) {
    var next = planFromAssignment(items, withMoves_(plan.assignment, moves), offers, rules);
    if (next.stores.length < minStores || !isBetter_(next, plan)) return false;
    plan = next;
    return true;
  }

  function singles() {
    var all = [];
    items.forEach(function (item) {
      stores.forEach(function (store) {
        if (isUsable_(offers, item.id, store)) all.push([item.id, store]);
      });
    });
    return all;
  }

  var one = singles();
  var changed = true;
  while (changed) {
    changed = one.some(function (move) { return accept([move]); });
    if (!changed) changed = fillMoves_(plan, items, stores, offers, rules).some(accept);
    if (!changed) {
      changed = one.some(function (a, i) {
        return one.slice(i + 1).some(function (b) { return a[0] !== b[0] && accept([a, b]); });
      });
    }
  }
  return plan;
}

/**
 * Cheapest-item assignment within a set of stores, or null if the set cannot
 * supply every item. A set of two or more stores is made to use at least two.
 */
function startPlan_(items, stores, offers, rules) {
  var assignment = {};
  for (var i = 0; i < items.length; i++) {
    var id = items[i].id;
    var priced = stores.filter(function (s) { return isUsable_(offers, id, s); });
    if (!priced.length) return null;
    assignment[id] = priced.reduce(function (best, s) {
      return offers[id][s].pricePaise < offers[id][best].pricePaise ? s : best;
    });
  }
  var plan = planFromAssignment(items, assignment, offers, rules);
  if (stores.length < 2 || plan.stores.length > 1) return plan;

  var cheapestMove = null;
  items.forEach(function (item) {
    stores.forEach(function (store) {
      if (store === assignment[item.id] || !isUsable_(offers, item.id, store)) return;
      var extra = (offers[item.id][store].pricePaise -
        offers[item.id][assignment[item.id]].pricePaise) * item.qty;
      if (!cheapestMove || extra < cheapestMove.extra) {
        cheapestMove = { extra: extra, move: [item.id, store] };
      }
    });
  });
  if (!cheapestMove || items.length < 2) return null;
  return planFromAssignment(items, withMoves_(assignment, [cheapestMove.move]), offers, rules);
}

function subsets_(stores) {
  var all = [];
  for (var mask = 1; mask < (1 << stores.length); mask++) {
    all.push(stores.filter(function (s, i) { return mask & (1 << i); }));
  }
  return all;
}

function singleStore_(items, store, offers, rules) {
  var assignment = {};
  var missing = [];
  items.forEach(function (item) {
    if (isUsable_(offers, item.id, store)) assignment[item.id] = store;
    else missing.push(item.id);
  });
  var plan = planFromAssignment(items, assignment, offers, rules);
  var fees = plan.perStore[store] ? plan.perStore[store].fees : null;
  return {
    store: store, stores: [store], assignment: assignment, missing: missing,
    subtotalPaise: plan.subtotalPaise, feesPaise: plan.feesPaise, totalPaise: plan.totalPaise,
    feesKnown: plan.feesKnown, missingFees: fees ? fees.missing : [],
    canOrder: fees ? plan.canOrder : false
  };
}

function recommend_(bestSingle, bestSplit, singles, minSaving, anything) {
  var saving = bestSingle && bestSplit ? bestSingle.totalPaise - bestSplit.totalPaise : null;
  var result = function (type, reason, plan) {
    return { type: type, reason: reason, plan: plan, savingPaise: saving };
  };
  if (!anything) return result('none', 'nothing_available', null);
  if (bestSingle) {
    if (saving !== null && saving >= minSaving) return result('split', 'split_saves_enough', bestSplit);
    if (saving !== null && saving > 0) return result('single', 'split_saving_too_small', bestSingle);
    return result('single', 'single_is_cheapest', bestSingle);
  }
  if (!bestSplit) return result('none', 'no_usable_plan', null);
  var complete = singles.some(function (s) { return !s.missing.length; });
  return result('split', complete ? 'no_single_can_be_used' : 'no_single_has_everything', bestSplit);
}

/**
 * @param {{items: Array, stores: Array<string>, offers: Object, rules: Object,
 *   minSplitSaving: number}} input minSplitSaving is in rupees.
 */
function compareBasket(input) {
  var offers = input.offers;
  var rules = input.rules;
  var items = input.items.filter(function (item) {
    return input.stores.some(function (s) { return isUsable_(offers, item.id, s); });
  });
  var unavailable = input.items.filter(function (item) { return items.indexOf(item) === -1; })
    .map(function (item) { return item.id; });
  var singles = input.stores.map(function (s) { return singleStore_(items, s, offers, rules); });

  var bestSingle = null;
  var bestSplit = null;
  function consider(plan) {
    if (!plan.canOrder || !plan.feesKnown) return;
    if (plan.stores.length === 1) {
      if (!bestSingle || isBetter_(plan, bestSingle)) bestSingle = plan;
    } else if (!bestSplit || isBetter_(plan, bestSplit)) {
      bestSplit = plan;
    }
  }
  if (items.length) {
    subsets_(input.stores).forEach(function (subset) {
      var start = startPlan_(items, subset, offers, rules);
      if (!start) return;
      consider(start);
      consider(improve_(start, items, subset, offers, rules));
      // Also search from "buy as much as possible at this store".
      subset.forEach(function (store) {
        if (subset.length < 2) return;
        var moves = items.filter(function (item) { return isUsable_(offers, item.id, store); })
          .map(function (item) { return [item.id, store]; });
        var other = planFromAssignment(items, withMoves_(start.assignment, moves), offers, rules);
        if (other.stores.length > 1) consider(improve_(other, items, subset, offers, rules));
      });
    });
  }
  if (bestSingle) {
    bestSingle.tiedStores = singles.filter(function (s) {
      return !s.missing.length && s.canOrder && s.feesKnown && s.totalPaise === bestSingle.totalPaise;
    }).map(function (s) { return s.store; });
  }
  var minSaving = toPaise(input.minSplitSaving);
  return {
    unavailable: unavailable,
    singles: singles,
    bestSingle: bestSingle,
    bestSplit: bestSplit,
    recommendation: recommend_(bestSingle, bestSplit, singles,
      minSaving === null ? 5000 : minSaving, items.length > 0)
  };
}
