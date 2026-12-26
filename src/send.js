/**
 * Sending by email and Telegram. The bot token is part of Telegram's address,
 * so addresses and error texts from these calls are never logged or shown.
 */

function sendEmail_(addresses, message) {
  try {
    MailApp.sendEmail({
      to: addresses.join(','), subject: message.subject, body: message.text,
      htmlBody: message.html, name: 'Office price check'
    });
  } catch (ignored) {
    throw new Error('Email could not be sent. Check the address in Settings.');
  }
}

function telegramRequest_(method, payload) {
  var token = PropertiesService.getScriptProperties().getProperty('TELEGRAM_BOT_TOKEN');
  if (!token) throw new Error('Add TELEGRAM_BOT_TOKEN in Project Settings, Script Properties.');
  var body;
  try {
    var response = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'post', contentType: 'application/json', payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
    body = JSON.parse(response.getContentText());
  } catch (ignored) {
    throw new Error('Could not reach Telegram.');
  }
  if (!body.ok) throw new Error('Telegram refused: ' + (body.description || 'no reason given'));
  return body.result;
}

function sendTelegram_(text) {
  var chat = PropertiesService.getScriptProperties().getProperty('TELEGRAM_CHAT_ID');
  telegramRequest_('sendMessage', { chat_id: chat, text: text });
}

/** Run once after pressing Start in the bot, or sending /start in a group with it. */
function connectTelegram() {
  var chats = {};
  telegramRequest_('getUpdates', {}).forEach(function (update) {
    var chat = update.message && update.message.chat;
    if (chat) chats[chat.id] = chat;
  });
  var all = Object.keys(chats).map(function (id) { return chats[id]; });
  var groups = all.filter(function (chat) { return chat.type === 'group' || chat.type === 'supergroup'; });
  var found = groups.length ? groups : all;
  var nameOf = function (chat) { return chat.title || chat.first_name || 'unnamed'; };
  if (!found.length) {
    throw new Error('No message yet. Open your bot in Telegram, press Start, then run this again.');
  }
  if (found.length > 1) {
    throw new Error('More than one chat wrote to the bot (' + found.map(nameOf).join(', ') +
      '). Make a Telegram group with the people you want, add the bot, send /start there, and run this again.');
  }
  PropertiesService.getScriptProperties().setProperty('TELEGRAM_CHAT_ID', String(found[0].id));
  Logger.log('Telegram connected to: ' + nameOf(found[0]));
}
