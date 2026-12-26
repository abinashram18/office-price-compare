/** Entry points: the functions a person or a trigger runs. */

function openSpreadsheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('Run setup first.');
  return SpreadsheetApp.openById(id);
}

/** Creates the Sheet the first time, then keeps it complete. */
function setup() {
  var properties = PropertiesService.getScriptProperties();
  if (!properties.getProperty('SPREADSHEET_ID')) {
    properties.setProperty('SPREADSHEET_ID', SpreadsheetApp.create('Office price compare').getId());
  }
  var ss = openSpreadsheet_();
  setupSheet(ss);
  tidyItems_(ss);
  Logger.log('Sheet ready: ' + ss.getUrl());
}

/** Creates one trigger so that edits to the Sheet are noticed. */
function turnOnEditChecks() {
  var ss = openSpreadsheet_();
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() === 'onSheetEdit') ScriptApp.deleteTrigger(trigger);
  });
  ScriptApp.newTrigger('onSheetEdit').forSpreadsheet(ss.getId()).onEdit().create();
}

function onSheetEdit(e) {
  var range = e.range;
  var name = range.getSheet().getName();
  if (name === 'Items') {
    tidyItems_(openSpreadsheet_());
  } else if (name === 'Store Links' && range.getColumn() <= 3) {
    clearLinkRows_(openSpreadsheet_(), range.getRow(), range.getRow() + range.getNumRows() - 1);
  }
}

function runId_(now) {
  return Utilities.formatDate(now, 'Asia/Kolkata', 'yyyyMMdd-HHmmss');
}

/** One full price check: look up, compare and write the Sheet. */
function runWithProvider_(provider, now) {
  var ss = openSpreadsheet_();
  var stores = storeNames();
  var rules = readFeeRules(ss);
  var runId = runId_(now);
  var run = runComparison({
    items: readItems(ss), links: readLinks(ss), stores: stores, rules: rules,
    history: readHistory(ss, now), provider: provider,
    minSplitSaving: readSettings(ss).minSplitSaving
  });

  appendRows_(ss.getSheetByName('Price Log'), run.rows.map(function (row) {
    var result = row.result || {};
    var price = row.offer.pricePaise === null ? '' : row.offer.pricePaise / 100;
    return [runId, now, row.item.id, row.store, row.offer.status, price, result.mrp, result.packText,
      result.inventory, row.offer.usable ? 'Yes' : 'No', row.offer.reason];
  }));

  var warnings = {};
  stores.forEach(function (store) { warnings[store] = feeRuleWarnings(rules[store] || {}, now); });
  run.feeWarnings = warnings;
  writeToday(ss, todayTable(run, stores, Utilities.formatDate(now, 'Asia/Kolkata', 'd MMM, HH:mm'), warnings));

  var errors = run.rows.filter(function (row) { return row.result && row.result.status === 'error'; })
    .map(function (row) { return row.store + ' ' + row.item.id + ': ' + (row.result.error || 'error'); });
  var status = run.failedTooMany ? 'too many failures' : (run.errors ? 'partial' : 'ok');
  var cost = provider.rupeesPerLookup ? Math.round(run.lookups * provider.rupeesPerLookup * 100) / 100 : '';
  appendRows_(ss.getSheetByName('Run Log'),
    [[runId, now, new Date(), status, run.lookups, cost, errors.join('; ')]]);
  return run;
}
