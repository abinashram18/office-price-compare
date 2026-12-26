'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadWith, plain } = require('./load');
const { fakeGoogle } = require('./fake-google');
const { FILES } = require('../tools/build-paste');

const thursday = new Date('2026-12-24T03:00:00Z'); // 08:30 in India
const saturday = new Date('2026-12-26T03:00:00Z');
const APIFY = 'apify-secret-1';
const BOT = '999:telegram-secret';

function start({ dryRun = 'No', used = 0, approve = true, keys = true } = {}) {
  const google = fakeGoogle();
  const app = loadWith(google, ...FILES);
  app.setup();
  const ss = [...google.files.values()][0];
  ss.getSheetByName('Settings').getRange(2, 2, 6, 1).setValues([['560001'], [12.5], [77.5], ['admin@example.com'], [50], [dryRun]]);
  if (keys) {
    google.properties.set('APIFY_TOKEN', APIFY);
    google.properties.set('TELEGRAM_BOT_TOKEN', BOT);
    google.properties.set('TELEGRAM_CHAT_ID', '42');
  }
  // Every store free, so totals are known.
  ss.getSheetByName('Fee Rules').getRange(2, 2, 5, 5).setValues(Array(5).fill([0, 0, 0, 0, 0]));
  const links = ss.getSheetByName('Store Links');
  const items = plain(app.readItems(ss));
  if (approve) {
    plain(app.readLinks(ss)).forEach((link, i) => {
      if (link.store !== 'Zepto') return;
      const item = items.find((one) => one.itemId === link.itemId);
      const filled = { ...link, link: `https://zepto.example/${item.itemId}`, productId: item.itemId, matchStatus: 'match', approved: true };
      filled.checkedFor = app.linkStamp(item, filled);
      links.getRange(i + 2, 1, 1, 10).setValues([plain(app.linkToCells_(filled))]);
    });
  }
  const state = { used, telegram: { code: 200, body: { ok: true, result: {} } }, run: null };
  google.http.reply = (req) => {
    if (req.url.includes('api.telegram.org')) return state.telegram;
    if (req.url.includes('/users/me/limits')) {
      return { body: { data: { monthlyUsageCycle: { endAt: '2026-12-31T23:59:59.999Z' }, limits: { maxMonthlyUsageUsd: 5 }, current: { monthlyUsageUsd: state.used } } } };
    }
    if (req.url.includes('/runs?')) {
      if (state.run) return state.run;
      state.asked = req.body;
      return { code: 201, body: { data: { id: 'r', status: 'SUCCEEDED', defaultDatasetId: 'd' } } };
    }
    return { body: state.asked.itemIds.map((id) => {
      const productId = id.split(':')[1];
      const item = items.find((one) => one.itemId === productId);
      return { status: 'ok', platform: 'Zepto', productId, name: item.name, quantity: `${item.packValue} ${item.packUnit}`, price: 100, mrp: 120, available: true, inventory: 500 };
    }) };
  };
  const sent = () => google.http.requests.filter((r) => r.url.includes('/sendMessage'));
  const runs = () => google.http.requests.filter((r) => r.url.includes('/runs?'));
  const today = () => ss.getSheetByName('Today').getRange(1, 1).getValues()[0][0];
  const everything = () => JSON.stringify([google.logs, google.mail, ss.getSheets().map((s) => [...s.values]), sent().map((r) => r.body)]);
  return { google, app, ss, state, sent, runs, today, everything };
}

test('test mode checks prices and sends nothing', () => {
  const t = start({ dryRun: 'Yes' });
  t.app.dailyRun_(thursday, { manual: false });
  assert.equal(t.google.mail.length + t.sent().length, 0);
  assert.match(t.today(), /Buy everything at Zepto/);
  assert.ok(t.google.logs.some((line) => /Dry run/.test(line) && /Zepto/.test(line)));
});

test('sends one email and one Telegram message, only once a day', () => {
  const t = start();
  t.app.dailyRun_(thursday, { manual: false });
  t.app.dailyRun_(thursday, { manual: false });
  assert.equal(t.google.mail.length, 1);
  assert.equal(t.sent().length, 1);
  assert.equal(t.runs().length, 1, 'no second paid check');
  assert.equal(t.google.mail[0].to, 'admin@example.com');
  assert.match(t.google.mail[0].subject, /Zepto/);
  assert.equal(t.sent()[0].body.chat_id, '42');
  assert.match(t.google.mail[0].htmlBody, /href="https:\/\/zepto\.example\/I1"/);
});

test('does nothing at the weekend unless a person runs it', () => {
  const t = start();
  t.app.dailyRun_(saturday, { manual: false });
  assert.equal(t.google.http.requests.length, 0);
  t.app.dailyRun_(saturday, { manual: true });
  assert.equal(t.google.mail.length, 1);
});

test('used-up credit: no lookup, a clear message and no old prices', () => {
  const t = start();
  t.app.dailyRun_(thursday, { manual: false });
  t.state.used = 5;
  t.app.dailyRun_(new Date('2026-12-28T03:00:00Z'), { manual: false });
  assert.equal(t.runs().length, 1);
  assert.match(t.google.mail[1].subject, /no prices today/);
  assert.match(t.google.mail[1].body, /used up.*31 Dec/);
  assert.match(t.today(), /^No prices today/);
});

test('warns when the free credit is nearly gone', () => {
  const t = start({ used: 4.6 });
  t.app.dailyRun_(thursday, { manual: false });
  assert.match(t.sent()[0].body.text, /credit is low: about \$0\.39 left/);
});

test('a failed price check is reported without keys anywhere', () => {
  const t = start();
  t.state.run = { code: 401, body: { error: { type: 'user-or-token-not-found', message: APIFY } } };
  t.app.dailyRun_(thursday, { manual: false });
  assert.match(t.google.mail[0].body, /did not accept the key/);
  assert.match(t.today(), /^No prices today/);
  assert.ok(!t.everything().includes(APIFY) && !t.everything().includes(BOT));
});

test('if Telegram fails the email still goes, and only Telegram is tried again', () => {
  const t = start();
  t.state.telegram = { code: 401, body: { ok: false, description: 'Unauthorized' } };
  assert.throws(() => t.app.dailyRun_(thursday, { manual: false }), /Telegram/);
  assert.equal(t.google.mail.length, 1);
  assert.ok(!t.everything().replace(/"url".*?,/g, '').includes(BOT));
  t.state.telegram = { code: 200, body: { ok: true, result: {} } };
  t.app.dailyRun_(thursday, { manual: false });
  assert.equal(t.google.mail.length, 1);
  assert.equal(t.sent().length, 2);
});

test('the lookup limit and monthly budget stop a run before it costs anything', () => {
  for (const [row, value, words] of [[8, 4, /limit of 4/], [9, 0.5, /monthly budget/i]]) {
    const t = start();
    t.ss.getSheetByName('Settings').getRange(row, 2).setValue(value);
    t.app.dailyRun_(thursday, { manual: false });
    assert.equal(t.runs().length, 0);
    assert.match(t.google.mail[0].body, words);
  }
});

test('two runs cannot overlap', () => {
  const t = start();
  t.google.lock.free = false;
  t.app.dailyRun_(thursday, { manual: false });
  assert.equal(t.google.http.requests.length, 0);
});

test('the daily trigger is created once, for 08:30 India time', () => {
  const t = start();
  t.app.turnOnDailyRun();
  t.app.turnOnDailyRun();
  const daily = t.google.triggers.filter((trigger) => trigger.getHandlerFunction() === 'runDaily');
  assert.equal(daily.length, 1);
  assert.deepEqual(plain(daily[0].spec), { everyDays: 1, hour: 8, minute: 30, zone: 'Asia/Kolkata' });
  t.app.turnOffDailyRun();
  assert.equal(t.google.triggers.length, 0);
});

test('connects Telegram to the one chat that wrote to the bot, preferring a group', () => {
  const t = start();
  const update = (id, type, name) => ({ message: { chat: { id, type, title: type === 'private' ? undefined : name, first_name: name } } });
  const answer = (result) => { t.state.telegram = { code: 200, body: { ok: true, result } }; };
  t.google.properties.delete('TELEGRAM_CHAT_ID');
  answer([]);
  assert.throws(() => t.app.connectTelegram(), /Start/);
  answer([update(1, 'private', 'A'), update(2, 'private', 'B')]);
  assert.throws(() => t.app.connectTelegram(), /More than one/);
  assert.equal(t.google.properties.has('TELEGRAM_CHAT_ID'), false);
  answer([update(1, 'private', 'A'), update(-5, 'group', 'Admin team')]);
  t.app.connectTelegram();
  assert.equal(t.google.properties.get('TELEGRAM_CHAT_ID'), '-5');
});

test('findProducts fills the Store Links tab for a person to approve', () => {
  const t = start({ approve: false });
  t.google.http.reply = (req) => {
    if (req.url.includes('/runs?')) return { code: 201, body: { data: { id: 'r', status: 'SUCCEEDED', defaultDatasetId: 'd' } } };
    return { body: [{ status: 'ok', platform: 'BlinkIt', productId: 77, name: 'Amul Taaza Toned Milk', brand: 'Amul', quantity: '1 L', url: 'https://b.example/77', query: 'Amul Taaza Toned Milk 1 L' }] };
  };
  t.app.findProducts();
  const rows = plain(t.app.readLinks(t.ss)).filter((r) => r.store === 'Blinkit' && r.itemId === 'I5');
  assert.deepEqual([rows[0].productId, rows[0].matchStatus, rows[0].approved], ['77', 'match', false]);
});

test('every source file is in the paste file', () => {
  const source = fs.readdirSync(path.join(__dirname, '..', 'src'), { recursive: true })
    .filter((file) => file.endsWith('.js') && !file.endsWith('mock.js')).sort();
  assert.deepEqual([...FILES].sort(), source);
});
