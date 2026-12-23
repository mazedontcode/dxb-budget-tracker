/** Budget Tracker backend. Paste into Extensions > Apps Script of a blank Google Sheet. */
const TABS = {
  Transactions: ['id', 'date', 'type', 'category', 'amount', 'note'],
  Budgets: ['id', 'category', 'amount'],
  Recurring: ['id', 'type', 'category', 'amount', 'note', 'day', 'start', 'lastPosted'],
  Goals: ['id', 'name', 'target', 'saved', 'deadline'],
  Settings: ['id', 'value'],
};
const NUMBERS = ['amount', 'day', 'target', 'saved'];

/** Run once from the editor. Creates the tabs and prints your secret key. */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(TABS).forEach(function (name) {
    const sheet = ss.getSheetByName(name) || ss.insertSheet(name);
    const headers = TABS[name];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
    headers.forEach(function (h, i) {
      // Text format stops Sheets from turning "2026-01" into a date.
      if (NUMBERS.indexOf(h) === -1) sheet.getRange(2, i + 1, sheet.getMaxRows() - 1).setNumberFormat('@');
    });
  });
  const props = PropertiesService.getScriptProperties();
  let key = props.getProperty('KEY');
  if (!key) {
    key = Utilities.getUuid().replace(/-/g, '');
    props.setProperty('KEY', key);
  }
  Logger.log('Your secret key: ' + key);
}

function reply(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return reply({ ok: true, message: 'Budget Tracker is running.' });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const req = JSON.parse(e.postData.contents);
    const key = PropertiesService.getScriptProperties().getProperty('KEY');
    if (!key || req.key !== key) return reply({ ok: false, error: 'Wrong secret key.' });
    lock.waitLock(20000);
    if (req.action === 'load') return reply({ ok: true, data: loadAll() });
    if (!TABS[req.tab]) throw new Error('Unknown tab.');
    if (req.action === 'upsert') upsert(req.tab, req.rows);
    else if (req.action === 'remove') remove(req.tab, req.id);
    else throw new Error('Unknown action.');
    return reply({ ok: true });
  } catch (err) {
    return reply({ ok: false, error: String(err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function getSheet(name) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sheet) throw new Error('Tab "' + name + '" is missing. Run setup() again.');
  return sheet;
}

function loadAll() {
  const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  const out = {};
  Object.keys(TABS).forEach(function (name) {
    const sheet = getSheet(name);
    const headers = TABS[name];
    const last = sheet.getLastRow();
    const values = last < 2 ? [] : sheet.getRange(2, 1, last - 1, headers.length).getValues();
    out[name] = [];
    values.forEach(function (row, r) {
      if (row.every(function (v) { return v === ''; })) return;
      if (row[0] === '') { // row typed by hand: give it an id
        row[0] = Utilities.getUuid();
        sheet.getRange(r + 2, 1).setValue(row[0]);
      }
      const item = {};
      headers.forEach(function (h, i) {
        item[h] = row[i] instanceof Date ? Utilities.formatDate(row[i], tz, 'yyyy-MM-dd') : row[i];
      });
      out[name].push(item);
    });
  });
  return out;
}

/** Stops typed text such as "=1+1" from being run as a formula. */
function safe(value) {
  if (value === undefined || value === null) return '';
  return typeof value === 'string' && /^[=+\-@']/.test(value) ? "'" + value : value;
}

function findRow(sheet, id) {
  const last = sheet.getLastRow();
  if (last < 2) return 0;
  const ids = sheet.getRange(2, 1, last - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  return 0;
}

function upsert(name, rows) {
  const sheet = getSheet(name);
  const headers = TABS[name];
  rows.forEach(function (item) {
    let row = findRow(sheet, item.id);
    if (!row) {
      row = sheet.getLastRow() + 1;
      if (row > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 200);
    }
    headers.forEach(function (h, i) {
      const cell = sheet.getRange(row, i + 1);
      if (NUMBERS.indexOf(h) === -1) cell.setNumberFormat('@');
      cell.setValue(safe(item[h]));
    });
  });
}

function remove(name, id) {
  const sheet = getSheet(name);
  const row = findRow(sheet, id);
  if (row) sheet.deleteRow(row);
}
