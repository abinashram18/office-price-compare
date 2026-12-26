/** The daily run, and the other functions a person runs by hand. */

/** Rupees per dollar, only for the estimated cost column and the monthly budget. */
var RUPEES_PER_USD = 90;

/** The trigger calls this. */
function runDaily() {
  dailyRun_(new Date(), { manual: false });
}

/** Run by hand: also works at the weekend, and sends again if already sent. */
function runNow() {
  dailyRun_(new Date(), { manual: true });
}

function withLock_(work) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) {
    Logger.log('Another run is in progress.');
    return;
  }
  try {
    work();
  } finally {
    lock.releaseLock();
  }
}

function dailyRun_(now, options) {
  withLock_(function () {
    var weekday = Utilities.formatDate(now, 'Asia/Kolkata', 'EEE');
    if (!options.manual && (weekday === 'Sat' || weekday === 'Sun')) return;

    var properties = PropertiesService.getScriptProperties();
    var day = Utilities.formatDate(now, 'Asia/Kolkata', 'yyyy-MM-dd');
    var ss = openSpreadsheet_();
    var settings = readSettings(ss);
    var channels = [];
    if (settings.emailTo.length) channels.push('email');
    if (properties.getProperty('TELEGRAM_BOT_TOKEN') && properties.getProperty('TELEGRAM_CHAT_ID')) {
      channels.push('telegram');
    }
    if (!options.manual && !settings.dryRun && channels.length) {
      channels = channels.filter(function (channel) { return properties.getProperty('SENT_' + channel) !== day; });
      if (!channels.length) {
        Logger.log('Already sent today.');
        return;
      }
    }
    deliver_(dailyMessage_(ss, settings, now), settings, channels, day, ss, now);
  });
}

function dailyMessage_(ss, settings, now) {
  var info = {
    dateText: Utilities.formatDate(now, 'Asia/Kolkata', 'd MMM'),
    timeText: Utilities.formatDate(now, 'Asia/Kolkata', 'HH:mm'),
    pincode: settings.pincode, sheetUrl: ss.getUrl(), warnings: [], urls: {}, feeWarnings: {}
  };
  var credit = null;
  try {
    credit = readCredit_();
    var run = runWithProvider_(guardedProvider_(ss, settings, now, credit), now);
    info.feeWarnings = run.feeWarnings;
    readLinks(ss).forEach(function (link) { info.urls[link.itemId + '|' + link.store] = link.link; });
    var left = credit ? credit.leftUsd - run.lookups * APIFY_ITEM_USD : null;
    if (left !== null && left < 0.75) {
      info.warnings.push('Free Apify credit is low: about $' + Math.max(0, left).toFixed(2) + ' left' +
        resetText_(credit));
    }
    return buildMessage(run, storeNames(), info);
  } catch (error) {
    var reason = error.kind === 'credit'
      ? 'The free Apify credit is used up' + (credit ? resetText_(credit) : '') + '.'
      : error.message;
    writeToday(ss, { rows: [['No prices today. ' + reason]], highlights: [] });
    appendRows_(ss.getSheetByName('Run Log'), [[runId_(now), now, new Date(), 'failed', 0, '', error.message]]);
    return buildProblem(reason, info);
  }
}

function resetText_(credit) {
  if (!credit.endsAt) return '';
  return '; it resets after ' + Utilities.formatDate(new Date(credit.endsAt), 'UTC', 'd MMM');
}

/** A missing or refused key stops the run; any other trouble here does not. */
function readCredit_() {
  try {
    return apifyCredit();
  } catch (error) {
    if (error.kind === 'setup' || error.kind === 'key') throw error;
    return null;
  }
}

function monthSpentRupees_(ss, now) {
  var month = Utilities.formatDate(now, 'Asia/Kolkata', 'yyyy-MM');
  return readRows_(ss, 'runLog', 1).reduce(function (sum, r) {
    var start = r.cells[1];
    if (!start || !start.getTime || Utilities.formatDate(start, 'Asia/Kolkata', 'yyyy-MM') !== month) return sum;
    return sum + (Number(r.cells[5]) || 0);
  }, 0);
}

/** The Apify provider, with the limits checked before anything is spent. */
function guardedProvider_(ss, settings, now, credit) {
  var apify = createApifyProvider(apifyRun, settings);
  var rupees = APIFY_ITEM_USD * RUPEES_PER_USD;
  return {
    name: apify.name,
    rupeesPerLookup: rupees,
    fetchItems: function (requests) {
      var count = requests.length;
      if (count > settings.maxLookups) {
        throw priceError_('limit', 'This run needs ' + count + ' price lookups, more than the limit of ' +
          settings.maxLookups + ' in Settings.');
      }
      if (monthSpentRupees_(ss, now) + count * rupees > settings.monthlyBudget) {
        throw priceError_('limit', 'This run would pass the monthly budget in Settings.');
      }
      if (credit && credit.leftUsd < count * APIFY_ITEM_USD) throw priceError_('credit', 'Not enough credit.');
      return apify.fetchItems(requests);
    }
  };
}

function deliver_(message, settings, channels, day, ss, now) {
  if (settings.dryRun) {
    Logger.log('Dry run, nothing sent. The short message would be:\n' + message.short);
    return;
  }
  if (!channels.length) throw new Error('Nothing to send to: add an email address or connect Telegram.');
  var properties = PropertiesService.getScriptProperties();
  var failures = [];
  channels.forEach(function (channel) {
    try {
      if (channel === 'email') sendEmail_(settings.emailTo, message);
      else sendTelegram_(message.short);
      properties.setProperty('SENT_' + channel, day);
    } catch (error) {
      failures.push(error.message);
    }
  });
  if (failures.length) {
    appendRows_(ss.getSheetByName('Run Log'),
      [[runId_(now), now, new Date(), 'send failed', 0, '', failures.join('; ')]]);
    // Throwing makes Google tell the script's owner that the run failed.
    throw new Error('Could not send. ' + failures.join(' '));
  }
}

/** Fills the Store Links tab. Approve each row after checking it. */
function findProducts() {
  withLock_(function () {
    var ss = openSpreadsheet_();
    var sheet = ss.getSheetByName('Store Links');
    var started = Date.now();
    var links = readRows_(ss, 'links', 1).map(function (r) {
      return Object.assign(linkFromCells_(r.cells), { row: r.row });
    });
    var updates = findLinks({
      items: readItems(ss), links: links, location: readSettings(ss), runActor: apifyRun,
      checkedOn: Utilities.formatDate(new Date(), 'Asia/Kolkata', 'd MMM yyyy'),
      // Apps Script stops a script after 6 minutes.
      outOfTime: function () { return Date.now() - started > 2 * 60000; },
      save: function (link) { writeRows_(sheet, link.row, [linkToCells_(link)]); }
    });
    var ready = updates.filter(function (link) { return link.matchStatus === 'match'; }).length;
    Logger.log('Looked up ' + updates.length + ' rows, ' + ready + ' ready to approve. ' +
      'Run findProducts again if rows are still empty.');
  });
}

function removeTriggers_(handler) {
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() === handler) ScriptApp.deleteTrigger(trigger);
  });
}

/** Weekday messages at about 08:30 India time. Weekends are skipped by runDaily. */
function turnOnDailyRun() {
  removeTriggers_('runDaily');
  ScriptApp.newTrigger('runDaily').timeBased().everyDays(1).atHour(8).nearMinute(30)
    .inTimezone('Asia/Kolkata').create();
  if (readSettings(openSpreadsheet_()).dryRun) {
    Logger.log('Dry run is Yes, so nothing will be sent until you change it to No in Settings.');
  }
}

function turnOffDailyRun() {
  removeTriggers_('runDaily');
}

/** Sends a short test by every channel that is set up. No price check, no cost. */
function sendTestMessage() {
  var settings = readSettings(openSpreadsheet_());
  var text = 'Test message from the office price check. No action needed.';
  if (settings.emailTo.length) {
    sendEmail_(settings.emailTo, { subject: 'Test: office price check', text: text, html: '<p>' + text + '</p>' });
    Logger.log('Test email sent.');
  }
  if (PropertiesService.getScriptProperties().getProperty('TELEGRAM_CHAT_ID')) {
    sendTelegram_(text);
    Logger.log('Test Telegram message sent.');
  }
}
