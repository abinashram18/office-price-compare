'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadWith, plain } = require('./load');
const { fakeGoogle } = require('./fake-google');

const FILES = [
  'providers/provider.js', 'providers/mock.js', 'logic/money.js', 'logic/packs.js',
  'logic/validate.js', 'logic/fees.js', 'logic/compare.js', 'logic/mapping.js', 'logic/safe.js',
  'logic/run.js', 'logic/report.js', 'config.js', 'sheets.js', 'main.js',
];
function start() {
  const google = fakeGoogle();
  const app = loadWith(google, ...FILES);
  app.setup();
  const ss = [...google.files.values()][0];
  return { google, app, ss };
}
const now = new Date('2026-12-24T03:00:00Z');

test('setup creates every tab and can run twice without changing data', () => {
  const { app, ss, google } = start();
  assert.deepEqual(ss.getSheets().map((s) => s.name),
    ['Items', 'Store Links', 'Fee Rules', 'Settings', 'Today', 'Price Log', 'Run Log']);
  ss.getSheetByName('Items').getRange(2, 8).setValue(9);
  ss.getSheetByName('Fee Rules').getRange(2, 2).setValue(99);
  const before = ss.getSheets().map((s) => [...s.values]);
  app.setup();
  assert.deepEqual(ss.getSheets().map((s) => [...s.values]), before);
  assert.equal(google.files.size, 1, 'no second spreadsheet');
  for (const sheet of ss.getSheets()) assert.equal(sheet.protections.length, 1, sheet.name);
});

test('setup fills five items, their store rows, unverified fees and safe settings', () => {
  const { app, ss } = start();
  const items = plain(app.readItems(ss));
  assert.equal(items.length, 5);
  assert.deepEqual([items[0].itemId, items[0].packValue, items[0].packUnit, items[0].qty, items[0].active], ['I1', 750, 'g', 4, true]);
  assert.equal(app.readLinks(ss).length, 25);
  const rules = plain(app.readFeeRules(ss));
  assert.equal(Object.keys(rules).length, 5);
  assert.deepEqual([rules.Blinkit.handling, rules.Zepto.smallCartFee, rules.Blinkit.verified], [13, '', false]);
  const settings = plain(app.readSettings(ss));
  assert.deepEqual([settings.dryRun, settings.minSplitSaving, settings.emailTo, settings.latitude], [true, 50, [], null]);
});

test('only the columns a person should edit are unprotected', () => {
  const { ss } = start();
  const open = (name) => plain(ss.getSheetByName(name).protections[0].unprotected.map((r) => [r.col, r.cols]));
  assert.deepEqual(open('Store Links'), [[3, 1], [8, 1]]);
  assert.deepEqual(open('Today'), []);
  assert.deepEqual(open('Price Log'), []);
  assert.deepEqual(open('Settings'), [[2, 1]]);
});

test('editing a link clears what was found and the approval', () => {
  const { app, ss } = start();
  const sheet = ss.getSheetByName('Store Links');
  sheet.getRange(2, 3, 1, 8).setValues([['https://a', '1', 'name', '48 g', 'match', true, 'today', 'stamp']]);
  sheet.getRange(2, 3).setValue('https://b');
  app.onSheetEdit({ range: sheet.getRange(2, 3) });
  assert.deepEqual(plain(sheet.getRange(2, 3, 1, 8).getValues()[0]),
    ['https://b', '', '', '', 'unresolved', false, '', '']);
});

test('ticking approval does not clear the row', () => {
  const { app, ss } = start();
  const sheet = ss.getSheetByName('Store Links');
  sheet.getRange(2, 3, 1, 8).setValues([['https://a', '1', 'n', '48 g', 'match', true, 'today', 'stamp']]);
  app.onSheetEdit({ range: sheet.getRange(2, 8) });
  assert.equal(sheet.getRange(2, 4).getValues()[0][0], '1');
});

test('a new ticked item gets an ID and one row per store', () => {
  const { app, ss } = start();
  const sheet = ss.getSheetByName('Items');
  sheet.getRange(7, 1, 1, 8).setValues([[true, '', 'Parle-G', 'Parle', 800, 'g', '', 3]]);
  app.onSheetEdit({ range: sheet.getRange(7, 1) });
  assert.equal(sheet.getRange(7, 2).getValues()[0][0], 'I6');
  assert.equal(app.readLinks(ss).filter((l) => l.itemId === 'I6').length, 5);
});

test('the edit check is installed once', () => {
  const { app, google } = start();
  app.turnOnEditChecks();
  app.turnOnEditChecks();
  assert.equal(google.triggers.length, 1);
});

test('a run writes Today, the price log and the run log', () => {
  const { app, ss } = start();
  const links = ss.getSheetByName('Store Links');
  const one = app.readItems(ss)[0];
  const stamp = app.linkStamp(one, { link: 'https://a' });
  // Row 2 is item I1 at Blinkit.
  links.getRange(2, 3, 1, 8).setValues([['https://a', '77', 'Muesli', '750 g', 'match', true, 'today', stamp]]);
  links.getRange(3, 3, 1, 8).setValues([['https://z', '88', 'Muesli', '750 g', 'match', true, 'today',
    app.linkStamp(one, { link: 'https://z' })]]);
  const provider = app.createMockProvider({
    'Blinkit:77': { price: 500, packText: '750 g' },
    'Zepto:88': { price: 5, packText: '=HYPERLINK("x")' },
  }, 'now');
  app.runWithProvider_(provider, now);
  const today = ss.getSheetByName('Today');
  assert.match(String(today.getRange(1, 1).getValues()[0][0]), /^Buy|^Split|^No rec/);
  const log = plain(app.readHistory(ss, now));
  assert.deepEqual(log['I1|Blinkit'], [500]);
  assert.equal(ss.getSheetByName('Price Log').getLastRow(), 26);
  assert.equal(ss.getSheetByName('Run Log').getLastRow(), 2);
  assert.deepEqual(ss.getSheets().flatMap((s) => s.formulas), [], 'nothing runs as a formula');
});

test('history older than 7 days is ignored, and the logs grow past 1000 rows', () => {
  const { app, ss } = start();
  const log = ss.getSheetByName('Price Log');
  app.appendRows_(log, [['r', new Date('2026-12-01T00:00:00Z'), 'I1', 'Blinkit', 'ok', 10, '', '', '', 'Yes', '']]);
  app.appendRows_(log, Array.from({ length: 1200 }, () => ['r', now, 'I2', 'Zepto', 'ok', 20, '', '', '', 'Yes', '']));
  const history = plain(app.readHistory(ss, now));
  assert.equal(history['I1|Blinkit'], undefined);
  assert.equal(history['I2|Zepto'].length, 1200);
});

test('a changed header row stops the run with a clear message', () => {
  const { app, ss } = start();
  ss.getSheetByName('Items').getRange(1, 3).setValue('Thing');
  assert.throws(() => app.readItems(ss), /Items.*column 3.*Item name/);
});

test('the script asks only for the permissions it uses', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'appsscript.json'), 'utf8'));
  assert.equal(manifest.timeZone, 'Asia/Kolkata');
  assert.deepEqual(manifest.oauthScopes, [
    'https://www.googleapis.com/auth/spreadsheets',
    'https://www.googleapis.com/auth/script.scriptapp',
    'https://www.googleapis.com/auth/script.external_request',
    'https://www.googleapis.com/auth/script.send_mail',
  ]);
});

test('the paste-in file matches the source files', () => {
  const { build } = require('../tools/build-paste');
  const file = path.join(__dirname, '..', 'dist', 'Code.gs');
  assert.equal(fs.readFileSync(file, 'utf8'), build(), 'run: npm run paste');
});
