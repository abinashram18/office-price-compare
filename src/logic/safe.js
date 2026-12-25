/** Product names come from outside: keep them from running as Sheet formulas. */
function safeCell(value) {
  if (value == null) return '';
  return typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
}
