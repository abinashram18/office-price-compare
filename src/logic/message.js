/** The email and the short Telegram message. Pure text building. */

var TELEGRAM_LIMIT = 4096;

function escapeHtml_(text) {
  return String(text == null ? '' : text).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function webLink_(url) {
  return /^https?:\/\//i.test(String(url || '')) ? String(url) : '';
}

function subjectLine_(comparison) {
  var rec = comparison.recommendation;
  if (rec.type === 'none') return 'no recommendation';
  var where = rec.type === 'split' ? 'split between ' + rec.plan.stores.join(' and ') : rec.plan.stores[0];
  return where + ', about ' + formatRupees(rec.plan.totalPaise);
}

function storeLine_(single, names) {
  if (!single.feesKnown) return single.store + ': total unknown (fees not filled in)';
  var line = single.store + ': ' + formatRupees(single.totalPaise) + ' with fees';
  if (single.missing.length) {
    line += ', without ' + single.missing.map(function (id) { return names[id]; }).join(', ');
  }
  if (!single.canOrder) line += ' (below minimum order)';
  if (single.subtotalPaise === 0) line = single.store + ': nothing available';
  return line;
}

/** One block per item: the winner, then every other store's price or reason. */
function itemBlocks_(run, stores) {
  return run.items.map(function (item, i) {
    var winners = run.cheapest[i].stores;
    var offers = run.offers[item.id];
    var best = winners.length
      ? winners.join(' or ') + ', ' + formatRupees(offers[winners[0]].pricePaise) + ' each'
      : '';
    var others = stores.filter(function (store) { return winners.indexOf(store) === -1; })
      .map(function (store) {
        var offer = offers[store];
        return store + ' ' + (offer.usable ? formatRupees(offer.pricePaise) : offer.reason);
      });
    return { id: item.id, name: item.name, qty: item.qty, winners: winners, best: best, others: others.join(' · ') };
  });
}

/** For a split order: which items to buy at which store. */
function orderLines_(run) {
  var rec = run.comparison.recommendation;
  if (rec.type !== 'split') return [];
  return rec.plan.stores.map(function (store) {
    return store + ': ' + rec.plan.perStore[store].items.map(function (id) {
      var item = run.items.filter(function (one) { return one.id === id; })[0];
      return item.name + ' x' + item.qty;
    }).join(', ');
  });
}

/** A cheaper price passed over because that store's total cannot be worked out. */
function unusedCheaper_(run) {
  var plan = run.comparison.recommendation.plan;
  if (!plan) return [];
  var unknown = run.comparison.singles.filter(function (single) { return !single.feesKnown; })
    .map(function (single) { return single.store; });
  return run.items.reduce(function (notes, item, i) {
    var winners = run.cheapest[i].stores;
    var bought = plan.assignment[item.id];
    var passedOver = winners.length && bought && winners.indexOf(bought) === -1 &&
      winners.every(function (store) { return unknown.indexOf(store) !== -1; });
    if (passedOver) {
      notes.push(winners[0] + ' has ' + item.name + ' at ' +
        formatRupees(run.offers[item.id][winners[0]].pricePaise) +
        ', but it is not used: its fees are not filled in.');
    }
    return notes;
  }, []);
}

function attention_(run, stores, info) {
  var notes = info.warnings.concat(unusedCheaper_(run));
  if (run.skipped.length) {
    notes.push('Skipped, no quantity: ' + run.skipped.map(function (id) { return run.names[id]; }).join(', '));
  }
  run.cheapest.forEach(function (entry, i) {
    if (!entry.stores.length) notes.push('Not available anywhere: ' + run.items[i].name);
  });
  var unmapped = 0;
  run.rows.forEach(function (row) {
    if (row.offer.status === 'unmapped') unmapped++;
    if (row.offer.status === 'invalid') {
      notes.push(row.item.name + ' at ' + row.store + ': ' + row.offer.reason);
    }
    if (row.offer.checkPrice) {
      notes.push('Check price: ' + row.item.name + ' at ' + row.store + ' is far from its usual price');
    }
  });
  if (unmapped) notes.push('No approved product link for ' + unmapped + ' item and store pairs');
  if (run.errors) notes.push(run.errors + ' price checks failed');
  var unchecked = stores.filter(function (store) {
    return info.feeWarnings[store] && info.feeWarnings[store].length;
  });
  if (unchecked.length) notes.push('Check the fees in the app: ' + unchecked.join(', '));
  return notes;
}

function footer_(info) {
  return 'Checked ' + info.dateText + ', ' + info.timeText + ' for pincode ' + info.pincode +
    '. Totals are estimates: coupons, memberships, bank offers and surge fees are not included.';
}

function htmlPage_(parts) {
  return '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.4;max-width:600px">' +
    parts.join('') + '</div>';
}

function shortMessage_(head, order, blocks, notes, info) {
  var end = ['Sheet: ' + info.sheetUrl];
  if (notes.length) {
    var shown = notes.slice(0, 4).map(function (note) { return '• ' + note; });
    if (notes.length > 4) shown.push('• ' + (notes.length - 4) + ' more in the email');
    end = ['', 'Needs attention:'].concat(shown, end);
  }
  var lines = head.concat(order.length ? ['', 'Order like this:'].concat(order.map(function (line) {
    return '• ' + line;
  })) : [], ['', 'Cheapest for each item:'], blocks.map(function (block) {
    return '• ' + block.name + ' x' + block.qty + ': ' + (block.best || 'not available');
  }));
  var text = lines.concat(end).join('\n');
  if (text.length <= TELEGRAM_LIMIT) return text;
  var cut = '\n…\nThe full list is in the email and the Sheet.\nSheet: ' + info.sheetUrl;
  return lines.join('\n').slice(0, TELEGRAM_LIMIT - cut.length) + cut;
}

/**
 * @param {Object} run Result of runComparison.
 * @param {{dateText: string, timeText: string, pincode: string, sheetUrl: string,
 *   warnings: Array<string>, urls: Object, feeWarnings: Object}} info
 *   urls['itemId|store'] is the product page.
 * @return {{subject: string, text: string, html: string, short: string}}
 */
function buildMessage(run, stores, info) {
  var recommendation = recommendationText(run.comparison, run.names);
  var storeLines = run.comparison.singles.map(function (single) { return storeLine_(single, run.names); });
  var blocks = itemBlocks_(run, stores);
  var notes = attention_(run, stores, info);
  var order = orderLines_(run);

  var text = [recommendation].concat(order.length ? ['', 'Order like this:'].concat(order) : [],
    ['', 'Whole list, one store:'], storeLines, ['', 'Item by item:']);
  blocks.forEach(function (block) {
    text.push(block.name + ' x' + block.qty);
    text.push('  ' + (block.best ? 'Cheapest: ' + block.best : 'Not available'));
    if (block.others) text.push('  ' + block.others);
  });
  text.push('', 'Needs attention:');
  text = text.concat(notes.length ? notes : ['Nothing.'], ['', footer_(info), 'Sheet: ' + info.sheetUrl]);

  var html = emailHtml_(run, stores, info, notes);

  return {
    subject: 'Office supplies ' + info.dateText + ': ' + subjectLine_(run.comparison),
    text: text.join('\n'),
    html: html,
    short: shortMessage_(['Office supplies, ' + info.dateText + ', ' + info.timeText, recommendation],
      order, blocks, notes, info)
  };
}

/** A day without prices. It never shows old ones. */
function buildProblem(reason, info) {
  var lines = ['No prices today. ' + reason, 'Check prices in the store apps before ordering.'];
  return {
    subject: 'Office supplies ' + info.dateText + ': no prices today',
    text: lines.concat(['', 'Sheet: ' + info.sheetUrl]).join('\n'),
    html: htmlPage_(lines.map(function (line) { return '<p>' + escapeHtml_(line) + '</p>'; })),
    short: ['Office supplies, ' + info.dateText].concat(lines).join('\n')
  };
}
