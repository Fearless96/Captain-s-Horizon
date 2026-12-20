export function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const DEG = Math.PI / 180;
export const KN = 0.514444; // m/s per knot
export const NM = 1852;
export function wrapLon(l) { while (l > 180) l -= 360; while (l < -180) l += 360; return l; }
export function wrap360(a) { a %= 360; return a < 0 ? a + 360 : a; }
export function angDiff(a, b) { let d = wrap360(b - a); return d > 180 ? d - 360 : d; } // signed b-a
// great-circle distance in km
export function distKm(lat1, lon1, lat2, lon2) {
  const R = 6371, p1 = lat1 * DEG, p2 = lat2 * DEG, dp = (lat2 - lat1) * DEG, dl = (lon2 - lon1) * DEG;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}
export function bearing(lat1, lon1, lat2, lon2) {
  const p1 = lat1 * DEG, p2 = lat2 * DEG, dl = (lon2 - lon1) * DEG;
  const y = Math.sin(dl) * Math.cos(p2), x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return wrap360(Math.atan2(y, x) / DEG);
}
export function money(v) {
  const s = v < 0 ? '-' : ''; v = Math.abs(v);
  if (v >= 1e9) return s + '$' + (v / 1e9).toFixed(2) + 'B';
  if (v >= 1e6) return s + '$' + (v / 1e6).toFixed(2) + 'M';
  return s + '$' + Math.round(v).toLocaleString('en-US');
}
export function fmtNum(v, d = 0) { return Number(v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }); }
export function fmtLat(l) { const a = Math.abs(l), d = Math.floor(a), m = (a - d) * 60; return `${d}°${m.toFixed(1).padStart(4, '0')}'${l >= 0 ? 'N' : 'S'}`; }
export function fmtLon(l) { const a = Math.abs(l), d = Math.floor(a), m = (a - d) * 60; return `${d}°${m.toFixed(1).padStart(4, '0')}'${l >= 0 ? 'E' : 'W'}`; }
export function pick(arr, r = Math.random) { return arr[Math.floor(r() * arr.length)]; }
export function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
