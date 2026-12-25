/** Money is held as integer paise. Format only when displaying. */

/** @return {?number} paise, or null if the value is not a plain number. */
function toPaise(value) {
  var isText = typeof value === 'string' && /^\d+(\.\d+)?$/.test(value.trim());
  if (typeof value !== 'number' && !isText) return null;
  var number = Number(value);
  return isFinite(number) ? Math.round(number * 100) : null;
}

/** 214000 paise -> 'Rs 2,140'; thousands are grouped the Indian way. */
function formatRupees(paise) {
  var rupees = String(Math.floor(paise / 100));
  var rest = paise % 100;
  var head = rupees.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  var grouped = (head ? head + ',' : '') + rupees.slice(-3);
  return 'Rs ' + grouped + (rest ? '.' + (rest < 10 ? '0' : '') + rest : '');
}
