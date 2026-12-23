/** Money is held as integer paise. Format only when displaying. */

/** @return {?number} paise, or null if the value is not a plain number. */
function toPaise(value) {
  var isText = typeof value === 'string' && /^\d+(\.\d+)?$/.test(value.trim());
  if (typeof value !== 'number' && !isText) return null;
  var number = Number(value);
  return isFinite(number) ? Math.round(number * 100) : null;
}
