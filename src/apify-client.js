/**
 * Calls to Apify's documented API. The key is read from Script Properties, sent
 * only in a header, and never logged.
 */

/** An error that says what kind of problem it is, for the message to the user. */
function priceError_(kind, message) {
  var error = new Error(message);
  error.kind = kind;
  return error;
}

function apifyFailure_(code, body) {
  var type = String((body && body.error && body.error.type) || '');
  if (code === 401) return priceError_('key', 'Apify did not accept the key.');
  if (code === 402 || /usage|credit|payment/i.test(type)) {
    return priceError_('credit', 'The free Apify credit is used up, or a plan limit was reached.');
  }
  var kind = code === 429 || code >= 500 ? 'busy' : 'other';
  return priceError_(kind, 'Apify answered with error ' + code + (type ? ' (' + type + ')' : '') + '.');
}

/** @param {Array<number>} retryCodes Replies that are safe to ask again. */
function apifyRequest_(path, options, retryCodes) {
  var token = PropertiesService.getScriptProperties().getProperty('APIFY_TOKEN');
  if (!token) throw priceError_('setup', 'Add APIFY_TOKEN in Project Settings, Script Properties.');
  var send = Object.assign({ muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + token } }, options);
  for (var attempt = 0; ; attempt++) {
    var code;
    var body = null;
    try {
      var response = UrlFetchApp.fetch('https://api.apify.com/v2' + path, send);
      code = response.getResponseCode();
      try { body = JSON.parse(response.getContentText()); } catch (ignored) { body = null; }
    } catch (ignored) {
      // The original text can contain the request, so it is dropped.
      throw priceError_('busy', 'Could not reach Apify.');
    }
    if (retryCodes.indexOf(code) !== -1 && attempt < 2) {
      Utilities.sleep(2000 * (attempt + 1));
      continue;
    }
    if (code >= 300 || body === null) throw apifyFailure_(code, body);
    return body;
  }
}

function apifyFinished_(status) {
  return ['SUCCEEDED', 'FAILED', 'TIMED-OUT', 'ABORTED'].indexOf(status) !== -1;
}

/**
 * Runs the actor and returns its rows. A run that was started but not collected
 * in the last 30 minutes is picked up again instead of being paid for twice.
 */
function apifyRun(input, maxUsd) {
  var properties = PropertiesService.getScriptProperties();
  var key = JSON.stringify(input);
  var started = Date.now();
  var pending = JSON.parse(properties.getProperty('APIFY_PENDING') || 'null');
  var run;
  if (pending && pending.key === key && started - pending.at < 30 * 60000) {
    run = { id: pending.id };
  } else {
    run = apifyRequest_('/acts/quickcommerceapi~quickcommerce-prices/runs?waitForFinish=30&maxTotalChargeUsd=' + maxUsd,
      { method: 'post', contentType: 'application/json', payload: key }, [429]).data;
    properties.setProperty('APIFY_PENDING', JSON.stringify({ key: key, id: run.id, at: started }));
  }
  var waitAgain = [429, 502, 503, 504];
  for (var polls = 0; !apifyFinished_(run.status); polls++) {
    // Apps Script stops a script after 6 minutes.
    if (polls >= 8 || Date.now() - started > 4 * 60000) {
      throw priceError_('slow', 'Apify had not finished in time. Run runNow again within 30 minutes.');
    }
    run = apifyRequest_('/actor-runs/' + run.id + '?waitForFinish=30', {}, waitAgain).data;
  }
  var rows = apifyRequest_('/datasets/' + run.defaultDatasetId + '/items?clean=true&format=json', {}, waitAgain);
  properties.deleteProperty('APIFY_PENDING');
  if (!rows.length && run.status !== 'SUCCEEDED') {
    throw priceError_('other', 'The Apify run ended as ' + run.status + '.');
  }
  return rows;
}

/** @return {?{leftUsd: number, endsAt: string}} Null if it cannot be read. */
function apifyCredit() {
  var data = apifyRequest_('/users/me/limits', {}, [429, 502, 503, 504]).data;
  var max = data && data.limits && data.limits.maxMonthlyUsageUsd;
  var used = data && data.current && data.current.monthlyUsageUsd;
  if (typeof max !== 'number' || typeof used !== 'number') return null;
  return { leftUsd: max - used, endsAt: (data.monthlyUsageCycle || {}).endAt || '' };
}
