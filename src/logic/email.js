/**
 * The email as a picture a person can scan: the order, a price table, the
 * one-store totals and what to check. Tables and inline styles only, because
 * mail apps ignore most other styling.
 */

var SHORT_STORE_NAMES = { 'Swiggy Instamart': 'Instamart', 'Flipkart Minutes': 'Flipkart' };
var CELL_STYLE = 'padding:7px 2px;text-align:center;border:1px solid #e5e7eb;font-size:14px';
var LINE_STYLE = 'padding:8px 6px;border-bottom:1px solid #e5e7eb';

function rupeeSign_(paise) {
  return formatRupees(paise).replace('Rs ', '₹');
}

/** Already-safe content, linked to the product page if there is a good link. */
function productLink_(info, itemId, store, content, style) {
  var url = webLink_(info.urls[itemId + '|' + store]);
  return url ? '<a href="' + escapeHtml_(url) + '" style="' + style + '">' + content + '</a>' : content;
}

function heading_(text) {
  return '<div style="font-size:15px;font-weight:bold;margin:20px 0 8px">' + text + '</div>';
}

function table_(rows, extra) {
  return '<table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse' +
    (extra || '') + '">' + rows + '</table>';
}

function orderSummary_(run) {
  var rec = run.comparison.recommendation;
  if (rec.type === 'none') {
    return '<div style="background:#fef3c7;border-radius:10px;padding:14px 16px;margin-bottom:10px">' +
      '<div style="font-size:18px;font-weight:bold">No recommendation today</div>' +
      '<div>' + escapeHtml_(recommendationText(run.comparison, run.names)) + '</div></div>';
  }
  var orders = rec.plan.stores.length;
  var reason = '';
  if (rec.reason === 'split_saves_enough') reason = rupeeSign_(rec.savingPaise) + ' cheaper than one store';
  if (rec.reason === 'no_single_has_everything') reason = 'No one store has everything';
  if (rec.reason === 'no_single_can_be_used') reason = 'No one store can take the whole order';
  if (rec.reason === 'split_saving_too_small') {
    reason = 'Splitting would save only ' + rupeeSign_(rec.savingPaise);
  }
  var tied = rec.type === 'single' ? run.comparison.bestSingle.tiedStores : [];
  if (tied.length > 1) reason = 'Same total at ' + tied.join(' or ');
  return '<div style="background:#14532d;color:#ffffff;border-radius:10px;padding:14px 16px;margin-bottom:10px">' +
    '<div style="font-size:13px;text-transform:uppercase">Order like this · ' + orders +
    (orders === 1 ? ' order' : ' orders') + '</div>' +
    '<div style="font-size:34px;font-weight:bold">' + rupeeSign_(rec.plan.totalPaise) + '</div>' +
    (reason ? '<div style="font-size:14px">' + escapeHtml_(reason) + '</div>' : '') + '</div>';
}

function orderLine_(name, detail, amount) {
  return '<tr><td style="padding:6px 12px">' + name +
    '<div style="color:#6b7280;font-size:12px">' + detail + '</div></td>' +
    '<td style="padding:6px 12px;text-align:right;vertical-align:top">' + amount + '</td></tr>';
}

/** One box per store to order from: each item, its cost and the fees. */
function orderBoxes_(run, info) {
  var plan = run.comparison.recommendation.plan;
  if (!plan) return '';
  return plan.stores.map(function (store, i) {
    var part = plan.perStore[store];
    var head = 'padding:10px 12px;font-size:16px;font-weight:bold;background:#f3f4f6';
    var title = (plan.stores.length > 1 ? (i + 1) + '. ' : '') + store;
    var lines = part.items.map(function (id) {
      var item = run.items.filter(function (one) { return one.id === id; })[0];
      var each = run.offers[id][store].pricePaise;
      return orderLine_(productLink_(info, id, store, escapeHtml_(item.name), 'color:#1d4ed8'),
        escapeHtml_(item.qty) + ' × ' + rupeeSign_(each), rupeeSign_(each * item.qty));
    }).join('');
    return '<div style="border:1px solid #d1d5db;border-radius:8px;margin-bottom:8px">' + table_(
      '<tr><td style="' + head + '">' + escapeHtml_(title) + '</td><td style="' + head + ';text-align:right">' +
      rupeeSign_(part.subtotalPaise + part.fees.total) + '</td></tr>' +
      lines + orderLine_('Fees', 'estimate', rupeeSign_(part.fees.total))) + '</div>';
  }).join('');
}

function missingItems_(run) {
  if (run.comparison.recommendation.type === 'none') return '';
  return run.comparison.unavailable.map(function (id) {
    return '<div style="color:#b45309;font-weight:bold">⚠ Buy ' + escapeHtml_(run.names[id]) +
      ' separately: no price today.</div>';
  }).join('');
}

/** What goes in a cell when there is no price to use. */
function noPrice_(offer) {
  var words = { out_of_stock: 'out of stock', error: 'no answer', invalid: 'check' };
  var text = offer.pricePaise === null ? words[offer.status] : 'low stock';
  return '<span style="color:#9ca3af;font-size:' + (text ? '11px' : '14px') + '">' + (text || '–') + '</span>';
}

/** Items down the page and stores across it, so it fits a phone. */
function priceTable_(run, stores, info) {
  var width = stores.length;
  var head = '<tr>' + stores.map(function (store) {
    return '<th style="' + CELL_STYLE + ';font-size:11px;background:#111827;color:#ffffff">' +
      escapeHtml_(SHORT_STORE_NAMES[store] || store) + '</th>';
  }).join('') + '</tr>';

  var body = run.items.map(function (item, i) {
    var winners = run.cheapest[i].stores;
    var offers = run.offers[item.id];
    var priced = stores.filter(function (store) { return offers[store].usable; });
    var allEqual = priced.length > 1 && winners.length === priced.length;
    var size = (item.packs > 1 ? item.packs + ' × ' : '') + item.packValue + ' ' + item.packUnit;
    var same = !allEqual ? '' : (priced.length === width ? ' · same price everywhere' : ' · same price wherever found');
    var name = '<tr><td colspan="' + width + '" style="padding:8px 6px 4px;border:1px solid #e5e7eb;' +
      'background:#f9fafb;font-weight:bold;font-size:14px">' + escapeHtml_(item.name) + ' ' + escapeHtml_(size) +
      ' <span style="font-weight:normal;color:#6b7280">× ' + escapeHtml_(item.qty) + same + '</span></td></tr>';
    var allAbsent = stores.every(function (store) {
      return !offers[store].usable && offers[store].pricePaise === null;
    });
    if (allAbsent) {
      return name + '<tr><td colspan="' + width + '" style="' + CELL_STYLE +
        ';color:#b45309">No price in any store</td></tr>';
    }
    return name + '<tr>' + stores.map(function (store) {
      var offer = offers[store];
      var wins = !allEqual && winners.indexOf(store) !== -1;
      var content = !offer.usable ? noPrice_(offer) :
        productLink_(info, item.id, store, (wins ? '★ ' : '') + rupeeSign_(offer.pricePaise),
          'color:inherit;text-decoration:none') + (offer.checkPrice ? ' ⚠' : '');
      return '<td style="' + CELL_STYLE + (wins ? ';background:#bbf7d0;font-weight:bold;color:#14532d' : '') +
        '">' + content + '</td>';
    }).join('') + '</tr>';
  }).join('');

  return heading_('Price for one pack') + table_(head + body, ';table-layout:fixed') +
    '<div style="color:#6b7280;font-size:12px;margin-top:5px">★ green = cheapest · – = no product there' +
    ' · ⚠ = far from the usual price</div>';
}

/** Complete stores first, then the rest, cheapest first within each. */
function storeTotals_(run) {
  var count = run.items.length - run.comparison.unavailable.length;
  if (!count) return '';
  var rows = run.comparison.singles.slice().sort(function (a, b) {
    return a.missing.length - b.missing.length || b.feesKnown - a.feesKnown ||
      b.canOrder - a.canOrder || a.totalPaise - b.totalPaise;
  }).map(function (single) {
    var has = count - single.missing.length;
    var complete = has === count;
    var items = !has ? 'nothing' : (complete ? 'all ' + count + ' items' : 'only ' + has + ' of ' + count);
    var total = !has ? '–' : (!single.feesKnown ? 'fees missing' : rupeeSign_(single.totalPaise));
    if (has && !single.canOrder) total += '<div style="font-size:11px">below minimum</div>';
    return '<tr><td style="' + LINE_STYLE + '">' + escapeHtml_(single.store) + '</td>' +
      '<td style="' + LINE_STYLE + ';text-align:center;color:' + (complete ? '#14532d' : '#b45309') + '">' +
      items + '</td><td style="' + LINE_STYLE + ';text-align:right' +
      (complete && single.feesKnown ? ';font-weight:bold' : '') + '">' + total + '</td></tr>';
  }).join('');
  return heading_('Everything from one store') + table_(rows);
}

/** The "not available" lines are left out: the order and the table show them. */
function checkList_(notes) {
  var shown = notes.filter(function (note) { return note.indexOf('Not available anywhere:') !== 0; });
  if (!shown.length) return '';
  return heading_('Please check') + '<div style="background:#fffbeb;border-radius:8px;padding:10px 12px">' +
    shown.map(function (note) { return '<div style="margin:3px 0">• ' + escapeHtml_(note) + '</div>'; }).join('') +
    '</div>';
}

function emailHtml_(run, stores, info, notes) {
  return htmlPage_([
    '<div style="color:#6b7280;margin-bottom:8px">Office supplies · ' + escapeHtml_(info.dateText) + ', ' +
      escapeHtml_(info.timeText) + '</div>',
    orderSummary_(run), orderBoxes_(run, info), missingItems_(run),
    priceTable_(run, stores, info), storeTotals_(run), checkList_(notes),
    '<p style="color:#6b7280;font-size:12px">' + escapeHtml_(footer_(info)) + '<br><a href="' +
      escapeHtml_(webLink_(info.sheetUrl)) + '">Open the Sheet</a></p>'
  ]);
}
