/**
 * Pack sizes, normalised to g, ml or pcs. Anything not clearly understood is
 * unknown (null), so a human decides.
 *
 * @typedef {{base: 'g'|'ml'|'pcs', each: number, count: number}} Pack
 */

/** @return {?{base: string, factor: number}} */
function packUnit_(unit) {
  var units = {
    g: ['g', 1], gm: ['g', 1], gms: ['g', 1], gram: ['g', 1], grams: ['g', 1],
    kg: ['g', 1000], kgs: ['g', 1000],
    ml: ['ml', 1], l: ['ml', 1000], ltr: ['ml', 1000], litre: ['ml', 1000],
    litres: ['ml', 1000], liter: ['ml', 1000], liters: ['ml', 1000],
    pc: ['pcs', 1], pcs: ['pcs', 1], piece: ['pcs', 1], pieces: ['pcs', 1]
  };
  var key = String(unit).trim().toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(units, key)) return null;
  return { base: units[key][0], factor: units[key][1] };
}

/** @return {?Pack} */
function makePack_(value, unit, count) {
  var u = packUnit_(unit);
  var each = u ? Math.round(Number(value) * u.factor * 1000) / 1000 : 0;
  if (!u || !(each > 0) || !(count > 0) || count !== Math.floor(count)) return null;
  return { base: u.base, each: each, count: count };
}

/** @return {?Pack} */
function parsePack(text) {
  var s = String(text == null ? '' : text).trim().toLowerCase().replace(/\s+/g, ' ');
  // Stores add the kind of packet after the size, as in "750 g Pouch".
  s = s.replace(/ (pouch|jar|box|bottle|carton|can|tin|packet)$/, '');
  var size = '(\\d+(?:\\.\\d+)?) ?([a-z]+)';
  var m;

  m = s.match(new RegExp('^' + size + '$'));
  if (m) return makePack_(m[1], m[2], 1);

  m = s.match(new RegExp('^(?:pack of )?(\\d+) ?x ?' + size + '$'));
  if (m) return makePack_(m[2], m[3], Number(m[1]));

  m = s.match(new RegExp('^' + size + ' ?x ?(\\d+)$'));
  if (m) return makePack_(m[1], m[2], Number(m[3]));

  m = s.match(/^pack of (\d+)$/);
  if (m) return makePack_(m[1], 'pcs', 1);

  return null;
}

/** Builds a pack from the Items tab: pack value, pack unit, packs in bundle. */
function packFromParts(value, unit, bundle) {
  if (value === '' || value == null) return null;
  var count = bundle === '' || bundle == null ? 1 : Number(bundle);
  return makePack_(value, unit, count);
}

/** @return {'match'|'mismatch'|'unknown'} */
function comparePacks(wanted, found) {
  if (!wanted || !found) return 'unknown';
  if (wanted.base !== found.base) {
    // A piece count says nothing about weight or volume.
    return wanted.base === 'pcs' || found.base === 'pcs' ? 'unknown' : 'mismatch';
  }
  return wanted.each === found.each && wanted.count === found.count ? 'match' : 'mismatch';
}

/** For information only. @return {?{paise: number, per: 'kg'|'L'|'piece'}} */
function unitPrice(pricePaise, pack) {
  if (!pack || !(pricePaise > 0)) return null;
  var scale = pack.base === 'pcs' ? 1 : 1000;
  var per = { g: 'kg', ml: 'L', pcs: 'piece' }[pack.base];
  return { paise: Math.round(pricePaise * scale / (pack.each * pack.count)), per: per };
}
