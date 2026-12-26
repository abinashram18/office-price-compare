'use strict';
// A small in-memory stand-in for the parts of Google's services the code uses.

class Range {
  constructor(sheet, row, col, rows = 1, cols = 1) {
    if (row + rows - 1 > sheet.maxRows) throw new Error(`Range past the last row of ${sheet.name}`);
    Object.assign(this, { sheet, row, col, rows, cols });
  }
  each(fn) {
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) fn(this.row + r, this.col + c, r, c);
    return this;
  }
  getValues() {
    return Array.from({ length: this.rows }, (_, r) => Array.from({ length: this.cols },
      (_, c) => this.sheet.cell(this.row + r, this.col + c)));
  }
  setValues(values) {
    if (values.length !== this.rows || values.some((v) => v.length !== this.cols)) throw new Error('Size mismatch');
    return this.each((row, col, r, c) => this.sheet.put(row, col, values[r][c]));
  }
  setValue(value) { return this.each((row, col) => this.sheet.put(row, col, value)); }
  clearContent() { return this.setValue(''); }
  setBackground(colour) { return this.each((r, c) => this.sheet.backgrounds.set(`${r},${c}`, colour)); }
  setNote(note) { this.sheet.notes.set(`${this.row},${this.col}`, note); return this; }
  setDataValidation(rule) { this.sheet.validations.push({ range: this, rule }); return this; }
  setFontWeight() { return this; }
  setNumberFormat() { return this; }
  setWrap() { return this; }
  getRow() { return this.row; }
  getColumn() { return this.col; }
  getNumRows() { return this.rows; }
  getNumColumns() { return this.cols; }
  getSheet() { return this.sheet; }
}

class Sheet {
  constructor(name) {
    Object.assign(this, { name, maxRows: 1000, values: new Map(), notes: new Map(), backgrounds: new Map(), validations: [], protections: [], formulas: [] });
  }
  cell(r, c) { return this.values.has(`${r},${c}`) ? this.values.get(`${r},${c}`) : ''; }
  put(r, c, value) {
    let stored = value === null || value === undefined ? '' : value;
    if (typeof stored === 'string' && stored.startsWith("'")) stored = stored.slice(1);
    else if (typeof stored === 'string' && stored.startsWith('=')) this.formulas.push(stored);
    if (stored === '') this.values.delete(`${r},${c}`);
    else this.values.set(`${r},${c}`, stored);
  }
  getName() { return this.name; }
  getRange(row, col, rows, cols) { return new Range(this, row, col, rows, cols); }
  getLastRow() { return Math.max(0, ...[...this.values.keys()].map((k) => Number(k.split(',')[0]))); }
  getMaxRows() { return this.maxRows; }
  insertRowsAfter(after, count) { this.maxRows += count; return this; }
  clear() { this.values.clear(); this.backgrounds.clear(); return this; }
  setFrozenRows() { return this; }
  setColumnWidth() { return this; }
  hideColumns(col) { this.hidden = col; return this; }
  getProtections() { return this.protections.slice(); }
  protect() {
    const sheet = this;
    const protection = {
      unprotected: [],
      setDescription(d) { this.description = d; return this; },
      getDescription() { return this.description; },
      setUnprotectedRanges(ranges) { this.unprotected = ranges; return this; },
      getEditors() { return []; },
      removeEditors() { return this; },
      canDomainEdit() { return false; },
      remove() { sheet.protections.splice(sheet.protections.indexOf(this), 1); },
    };
    this.protections.push(protection);
    return protection;
  }
}

class Spreadsheet {
  constructor(id) { this.id = id; this.sheets = [new Sheet('Sheet1')]; }
  getId() { return this.id; }
  getUrl() { return `https://sheet.invalid/${this.id}`; }
  getSheetByName(name) { return this.sheets.find((s) => s.name === name) || null; }
  insertSheet(name) { const sheet = new Sheet(name); this.sheets.push(sheet); return sheet; }
  getSheets() { return this.sheets.slice(); }
  deleteSheet(sheet) { this.sheets.splice(this.sheets.indexOf(sheet), 1); }
}

function formatDate(date, timeZone, pattern) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).map((p) => [p.type, p.value]));
  const word = (options) => new Intl.DateTimeFormat('en-US', { timeZone, ...options }).format(date);
  const values = {
    yyyy: parts.year, MMM: word({ month: 'short' }), MM: parts.month, dd: parts.day,
    d: String(Number(parts.day)), HH: parts.hour, mm: parts.minute, ss: parts.second, EEE: word({ weekday: 'short' }),
  };
  return pattern.replace(/yyyy|MMM|MM|dd|d|HH|mm|ss|EEE/g, (key) => values[key]);
}

function fakeGoogle() {
  const files = new Map();
  const properties = new Map();
  const triggers = [];
  const builder = () => {
    const rule = {};
    const api = {
      requireCheckbox() { rule.type = 'checkbox'; return api; },
      requireValueInList(list) { rule.type = 'list'; rule.list = list; return api; },
      build: () => rule,
    };
    return api;
  };
  const SpreadsheetApp = {
    ProtectionType: { SHEET: 'SHEET' },
    create() { const ss = new Spreadsheet(`id${files.size + 1}`); files.set(ss.id, ss); return ss; },
    openById(id) { if (!files.has(id)) throw new Error('No such file'); return files.get(id); },
    newDataValidation: builder,
  };
  const PropertiesService = {
    getScriptProperties: () => ({
      getProperty: (k) => (properties.has(k) ? properties.get(k) : null),
      setProperty: (k, v) => { properties.set(k, String(v)); },
      deleteProperty: (k) => { properties.delete(k); },
    }),
  };
  const http = { requests: [], reply: () => ({ code: 500, body: {} }) };
  const UrlFetchApp = {
    fetch(url, options = {}) {
      const request = {
        url, method: (options.method || 'get').toLowerCase(), headers: options.headers || {},
        body: options.payload ? JSON.parse(options.payload) : null, muted: options.muteHttpExceptions === true,
      };
      http.requests.push(request);
      const { code = 200, body = {} } = http.reply(request);
      return { getResponseCode: () => code, getContentText: () => JSON.stringify(body) };
    },
  };
  const mail = [];
  const MailApp = { sendEmail: (message) => { mail.push(message); } };
  const lock = { free: true };
  const LockService = { getScriptLock: () => ({ tryLock: () => lock.free, releaseLock() {} }) };
  const logs = [];
  const ScriptApp = {
    getProjectTriggers: () => triggers.slice(),
    deleteTrigger: (t) => triggers.splice(triggers.indexOf(t), 1),
    newTrigger(handler) {
      const spec = {};
      const chain = {
        forSpreadsheet() { return chain; },
        onEdit() { return chain; },
        timeBased() { return chain; },
        everyDays(n) { spec.everyDays = n; return chain; },
        atHour(h) { spec.hour = h; return chain; },
        nearMinute(m) { spec.minute = m; return chain; },
        inTimezone(zone) { spec.zone = zone; return chain; },
        create() { triggers.push({ getHandlerFunction: () => handler, spec }); },
      };
      return chain;
    },
  };
  const Logger = { log: (line) => { logs.push(String(line)); } };
  const Utilities = { formatDate, sleep() {} };
  return {
    SpreadsheetApp, PropertiesService, ScriptApp, Logger, Utilities, UrlFetchApp, MailApp, LockService,
    files, triggers, properties, http, mail, lock, logs,
  };
}

module.exports = { fakeGoogle };
