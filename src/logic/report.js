/** Turns a run into the words and grid a person reads. */

function recommendationText(comparison, names) {
  var rec = comparison.recommendation;
  if (rec.type === 'none') {
    return {
      nothing_available: 'None of the items are available today.',
      nothing_mapped: 'No prices yet: approve product links in the Store Links tab.',
      no_usable_plan: 'No recommendation: check the Fee Rules and Store Links tabs.',
      too_many_errors: 'No recommendation: too many price checks failed.'
    }[rec.reason];
  }
  var total = 'about ' + formatRupees(rec.plan.totalPaise) + '.';
  var text;
  if (rec.type === 'single') {
    var tied = comparison.bestSingle.tiedStores;
    text = 'Buy everything at ' + (tied.length > 1 ? tied.join(' or ') + ' (same total)' : rec.plan.stores[0]) +
      ': ' + total;
    if (rec.reason === 'split_saving_too_small') {
      text += ' Splitting the order would save only ' + formatRupees(rec.savingPaise) + '.';
    }
  } else {
    text = 'Split the order: ' + rec.plan.stores.map(function (store) {
      var count = rec.plan.perStore[store].items.length;
      return store + ' (' + count + (count === 1 ? ' item)' : ' items)');
    }).join(', ') + ': ' + total;
    if (rec.reason === 'split_saves_enough') {
      text += ' Saves ' + formatRupees(rec.savingPaise) + ' over the best single store.';
    } else if (rec.reason === 'no_single_has_everything') {
      text += ' No single store has everything.';
    } else {
      text += ' No single store can be used (unknown fees or minimum order).';
    }
  }
  if (comparison.unavailable.length) {
    text += ' Not available anywhere: ' +
      comparison.unavailable.map(function (id) { return names[id]; }).join(', ') + '.';
  }
  return text;
}

function priceCell_(offer, wins) {
  if (offer.usable) {
    return (wins ? '★ ' : '') + formatRupees(offer.pricePaise) + (offer.checkPrice ? ' (check price)' : '');
  }
  return offer.pricePaise === null ? offer.reason : formatRupees(offer.pricePaise) + ': ' + offer.reason;
}

function storeNote_(single, warnings) {
  var notes = [];
  if (single.subtotalPaise === 0) notes.push('nothing available');
  else if (!single.canOrder) notes.push('below minimum order');
  if (!single.feesKnown) notes.push('not filled in: ' + single.missingFees.join(', '));
  if (warnings && warnings.length) notes.push('fee rule ' + warnings.join(', '));
  return notes.join('; ');
}

/**
 * @return {{rows: Array<Array>, highlights: Array<Array<number>>}} A rectangular
 *   grid, and the [row, column] of each winning price, counted from 1.
 */
function todayTable(run, stores, timeText, feeWarnings) {
  var comparison = run.comparison;
  var rows = [
    [recommendationText(comparison, run.names)],
    ['Checked ' + timeText + '. Totals are estimated: coupons, memberships, bank offers and surge fees are not included.'],
    [''],
    ['Item', 'Qty'].concat(stores, ['Cheapest today'])
  ];
  var highlights = [];
  run.items.forEach(function (item, i) {
    var winners = run.cheapest[i].stores;
    var row = [item.name, item.qty];
    stores.forEach(function (store) {
      var wins = winners.indexOf(store) !== -1;
      row.push(priceCell_(run.offers[item.id][store], wins));
      if (wins) highlights.push([rows.length + 1, row.length]);
    });
    row.push(winners.length ? winners.join(', ') + (winners.length > 1 ? ' (tie)' : '') : 'Not available');
    rows.push(row);
  });
  if (run.skipped.length) {
    rows.push(['Skipped, no quantity: ' + run.skipped.map(function (id) { return run.names[id]; }).join(', ')]);
  }

  rows.push([''], ['Store', 'Items missing', 'Items total', 'Fees', 'Estimated total', 'Note']);
  comparison.singles.forEach(function (single) {
    rows.push([
      single.store,
      single.missing.map(function (id) { return run.names[id]; }).join(', ') || 'None',
      formatRupees(single.subtotalPaise),
      single.feesKnown ? formatRupees(single.feesPaise) : 'unknown',
      single.feesKnown ? formatRupees(single.totalPaise) : 'unknown',
      storeNote_(single, feeWarnings && feeWarnings[single.store])
    ]);
  });
  var split = comparison.bestSplit;
  if (split) {
    rows.push(['Best split: ' + split.stores.join(' + '), '', formatRupees(split.subtotalPaise),
      formatRupees(split.feesPaise), formatRupees(split.totalPaise), '']);
  }

  var width = Math.max.apply(null, rows.map(function (row) { return row.length; }));
  rows.forEach(function (row) { while (row.length < width) row.push(''); });
  return { rows: rows, highlights: highlights };
}
