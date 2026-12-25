/** All reading and writing of the Google Sheet. */

/** editable: [first column, column count] a person may change. */
function tabs_() {
  return {
    items: {
      name: 'Items', editable: [[1, 1], [3, 7]], headers: ['Active', 'Item ID', 'Item name', 'Brand',
        'Pack value', 'Pack unit', 'Packs in bundle', 'Quantity to buy', 'Notes'],
      notes: ['Tick to include this item.', 'Filled in automatically.', 'As printed on the pack.',
        'Exact brand. Other brands are never used.', 'The size of one pack, for example 750.',
        'g, kg, ml, L or pcs', 'Leave blank for a single pack.', 'How many you usually buy.', '']
    },
    links: {
      name: 'Store Links', editable: [[3, 1], [8, 1]], headers: ['Item ID', 'Store', 'Product link',
        'Product ID', 'Name found', 'Pack found', 'Match status', 'Approved by human', 'Last checked',
        'Checked for'],
      notes: ['', '', 'Paste the product link from the store app or website.', 'Filled in automatically.',
        'Filled in automatically.', 'Filled in automatically.', 'Only "match" rows can be used.',
        'Tick after checking the name and pack found are exactly right.', '', '']
    },
    fees: {
      name: 'Fee Rules', editable: [[2, 8]], headers: ['Store', 'Handling fee', 'Delivery fee',
        'Free delivery from', 'Small-cart fee', 'Small cart below', 'Minimum order',
        'Last verified on', 'Verified'],
      notes: ['', 'Rupees. 0 if there is no fee. Blank means unknown.', 'Rupees. 0 if there is none.',
        'Order value at which delivery becomes free.', 'Rupees. 0 if there is none.',
        'The small-cart fee applies below this order value.', 'Leave blank if there is none.',
        'The date you checked these in the app.', 'Yes once checked in the app.']
    },
    settings: { name: 'Settings', editable: [[2, 1]], headers: ['Setting', 'Value', 'What it means'] },
    today: { name: 'Today', editable: [], headers: [] },
    priceLog: {
      name: 'Price Log', editable: [], headers: ['Run ID', 'Time', 'Item ID', 'Store', 'Status',
        'Price', 'MRP', 'Pack found', 'Stock', 'Usable', 'Reason']
    },
    runLog: {
      name: 'Run Log', editable: [], headers: ['Run ID', 'Start', 'End', 'Status', 'Lookups',
        'Estimated cost (Rs)', 'Errors']
    }
  };
}

function seedItems_() {
  return [
    [true, 'I1', "Kellogg's Muesli Fruit, Nut & Seeds", "Kellogg's", 750, 'g', 1, 4, ''],
    [true, 'I2', 'Bingo! Mad Angles Achaari Masti', 'Bingo!', 117, 'g', 1, 10, ''],
    [true, 'I3', "Lay's India's Magic Masala", "Lay's", 48, 'g', 1, 20, ''],
    [true, 'I4', 'Britannia Little Hearts Classic', 'Britannia', 79, 'g', 1, 15, ''],
    [true, 'I5', 'Amul Taaza Toned Milk', 'Amul', 1, 'L', 1, 4, 'Carton']
  ];
}

/** Starting fees, to be checked in the apps. Blank means unknown. */
function seedFees_() {
  return [
    ['Blinkit', 13, 30, 199, 30, 99, '', '', 'No'],
    ['Zepto', 13, 30, 199, '', '', '', '', 'No'],
    ['Swiggy Instamart', 13.68, '', 299, '', '', '', '', 'No'],
    ['BigBasket', 8, '', 199, 15, 99, '', '', 'No'],
    ['Flipkart Minutes', 0, 30, 99, 0, '', '', '', 'No']
  ];
}

function ensureRows_(sheet, lastRowNeeded) {
  var max = sheet.getMaxRows();
  if (lastRowNeeded > max) sheet.insertRowsAfter(max, lastRowNeeded - max);
}

function writeRows_(sheet, firstRow, rows) {
  if (!rows.length) return;
  ensureRows_(sheet, firstRow + rows.length - 1);
  sheet.getRange(firstRow, 1, rows.length, rows[0].length)
    .setValues(rows.map(function (row) { return row.map(safeCell); }));
}

function appendRows_(sheet, rows) {
  writeRows_(sheet, sheet.getLastRow() + 1, rows);
}

/** Rows below the header whose key column is filled, after checking the headers. */
function readRows_(ss, key, keyColumn) {
  var tab = tabs_()[key];
  var sheet = ss.getSheetByName(tab.name);
  if (!sheet) throw new Error('The "' + tab.name + '" tab is missing. Run setup.');
  var header = sheet.getRange(1, 1, 1, tab.headers.length).getValues()[0];
  tab.headers.forEach(function (title, i) {
    if (header[i] !== title) {
      throw new Error('Tab "' + tab.name + '", column ' + (i + 1) + ' should be "' + title + '".');
    }
  });
  var last = sheet.getLastRow();
  if (last < 2) return [];
  return sheet.getRange(2, 1, last - 1, tab.headers.length).getValues()
    .map(function (cells, i) { return { row: i + 2, cells: cells }; })
    .filter(function (r) { return r.cells[keyColumn - 1] !== ''; });
}

function nextRow_(rows) {
  return rows.length ? rows[rows.length - 1].row + 1 : 2;
}

function readItems(ss) {
  return readRows_(ss, 'items', 3).map(function (r) {
    var c = r.cells;
    return {
      row: r.row, active: c[0] === true, itemId: String(c[1]), name: String(c[2]), brand: String(c[3]),
      packValue: c[4], packUnit: c[5], packs: c[6], qty: c[7]
    };
  });
}

function linkFromCells_(c) {
  return {
    itemId: String(c[0]), store: c[1], link: c[2], productId: String(c[3]), nameFound: c[4],
    packFound: c[5], matchStatus: c[6], approved: c[7] === true, lastChecked: c[8], checkedFor: c[9]
  };
}

function linkToCells_(link) {
  return [link.itemId, link.store, link.link || '', link.productId || '', link.nameFound || '',
    link.packFound || '', link.matchStatus, link.approved === true, link.lastChecked || '',
    link.checkedFor || ''];
}

function readLinks(ss) {
  return readRows_(ss, 'links', 1).map(function (r) { return linkFromCells_(r.cells); });
}

function readFeeRules(ss) {
  var rules = {};
  readRows_(ss, 'fees', 1).forEach(function (r) {
    var c = r.cells;
    rules[c[0]] = {
      handling: c[1], deliveryFee: c[2], freeDeliveryFrom: c[3], smallCartFee: c[4],
      smallCartBelow: c[5], minimumOrder: c[6], lastVerified: c[7], verified: c[8] === 'Yes'
    };
  });
  return rules;
}

function readSettings(ss) {
  var values = {};
  readRows_(ss, 'settings', 1).forEach(function (r) { values[r.cells[0]] = r.cells[1]; });
  return parseSettings(values);
}

/** {'itemId|store': [prices]} from the 7 days before now. */
function readHistory(ss, now) {
  var since = now.getTime() - 7 * 86400000;
  var history = {};
  readRows_(ss, 'priceLog', 1).forEach(function (r) {
    var time = r.cells[1];
    var price = r.cells[5];
    if (r.cells[4] !== 'ok' || typeof price !== 'number' || !time || !time.getTime) return;
    if (time.getTime() < since) return;
    var key = r.cells[2] + '|' + r.cells[3];
    (history[key] = history[key] || []).push(price);
  });
  return history;
}

function writeToday(ss, table) {
  var sheet = ss.getSheetByName(tabs_().today.name);
  sheet.clear();
  writeRows_(sheet, 1, table.rows);
  table.highlights.forEach(function (cell) {
    sheet.getRange(cell[0], cell[1]).setBackground('#b7e1cd').setFontWeight('bold');
  });
  sheet.setColumnWidth(1, 280);
}

/** Gives new items an ID and adds any missing store rows. */
function tidyItems_(ss) {
  var items = readItems(ss);
  var sheet = ss.getSheetByName(tabs_().items.name);
  var next = items.reduce(function (max, item) {
    var found = /^I(\d+)$/.exec(item.itemId);
    return found ? Math.max(max, Number(found[1])) : max;
  }, 0) + 1;
  var seen = {};
  items.forEach(function (item) {
    if (!item.itemId || seen[item.itemId]) {
      item.itemId = 'I' + next++;
      sheet.getRange(item.row, 2).setValue(item.itemId);
    }
    seen[item.itemId] = true;
  });
  var rows = readRows_(ss, 'links', 1);
  var missing = missingLinkRows(items, rows.map(function (r) { return linkFromCells_(r.cells); }), storeNames());
  writeRows_(ss.getSheetByName(tabs_().links.name), nextRow_(rows), missing.map(linkToCells_));
}

/** A changed link loses what was found and its approval. */
function clearLinkRows_(ss, firstRow, lastRow) {
  var sheet = ss.getSheetByName(tabs_().links.name);
  for (var row = Math.max(2, firstRow); row <= lastRow; row++) {
    var range = sheet.getRange(row, 1, 1, tabs_().links.headers.length);
    var link = linkFromCells_(range.getValues()[0]);
    if (link.itemId) writeRows_(sheet, row, [linkToCells_(clearedLink(link))]);
  }
}

function addChecks_(ss, key, sheet) {
  var rule = function (column, builder) {
    sheet.getRange(2, column, 499, 1).setDataValidation(builder.build());
  };
  var list = function (values) { return SpreadsheetApp.newDataValidation().requireValueInList(values); };
  var tick = function () { return SpreadsheetApp.newDataValidation().requireCheckbox(); };
  if (key === 'items') {
    rule(1, tick());
    rule(6, list(['g', 'kg', 'ml', 'L', 'pcs']));
  } else if (key === 'links') {
    rule(2, list(storeNames()));
    rule(7, list(['match', 'pack_mismatch', 'brand_mismatch', 'unresolved']));
    rule(8, tick());
    sheet.getRange(2, 4, 499, 1).setNumberFormat('@');
    sheet.hideColumns(10);
  } else if (key === 'fees') {
    rule(9, list(['Yes', 'No']));
  }
}

function protect_(tab, sheet) {
  var mine = 'price-compare';
  sheet.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach(function (old) {
    if (old.getDescription() === mine) old.remove();
  });
  var protection = sheet.protect().setDescription(mine);
  protection.setUnprotectedRanges(tab.editable.map(function (columns) {
    return sheet.getRange(2, columns[0], 499, columns[1]);
  }));
  protection.removeEditors(protection.getEditors());
  if (protection.canDomainEdit()) protection.setDomainEdit(false);
}

/** Creates whatever is missing. Safe to run again: filled cells are left alone. */
function setupSheet(ss) {
  var tabs = tabs_();
  Object.keys(tabs).forEach(function (key) {
    var tab = tabs[key];
    var sheet = ss.getSheetByName(tab.name) || ss.insertSheet(tab.name);
    if (tab.headers.length) {
      var header = sheet.getRange(1, 1, 1, tab.headers.length);
      if (header.getValues()[0].join('') === '') header.setValues([tab.headers]).setFontWeight('bold');
      (tab.notes || []).forEach(function (note, i) {
        if (note) sheet.getRange(1, i + 1).setNote(note);
      });
      sheet.setFrozenRows(1);
    }
    addChecks_(ss, key, sheet);
    protect_(tab, sheet);
  });
  var blank = ss.getSheetByName('Sheet1');
  if (blank && blank.getLastRow() === 0) ss.deleteSheet(blank);

  if (!readItems(ss).length) writeRows_(ss.getSheetByName(tabs.items.name), 2, seedItems_());

  var fees = readRows_(ss, 'fees', 1);
  var haveStore = fees.map(function (r) { return r.cells[0]; });
  writeRows_(ss.getSheetByName(tabs.fees.name), nextRow_(fees), seedFees_().filter(function (row) {
    return haveStore.indexOf(row[0]) === -1;
  }));

  var settings = readRows_(ss, 'settings', 1);
  var haveKey = settings.map(function (r) { return r.cells[0]; });
  writeRows_(ss.getSheetByName(tabs.settings.name), nextRow_(settings), settingDefinitions().filter(function (row) {
    return haveKey.indexOf(row[0]) === -1;
  }));
}
