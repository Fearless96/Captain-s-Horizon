// High-resolution local coastline (Natural Earth 1:10m) rasterised on demand around the ship.
// Produces a land mask + signed distance field (metres, + = inland, - = offshore) that drives
// the 3D terrain, shallow-water colouring, close-quarters grounding and harbour approaches.
import { feature } from 'topojson-client';
import land10 from 'world-atlas/land-10m.json';
import { CARVE } from './data/ports.js';
import { DEG, clamp } from './util.js';

export const fine = { rings: [], ready: false, nav: null, far: null, seq: 1, channels: [] };
const MPD = 111320;

export function initFine() {
  const f = feature(land10, land10.objects.land);
  const geos = f.type === 'FeatureCollection' ? f.features.map(x => x.geometry) : [f.geometry];
  for (const geo of geos) {
    if (!geo) continue;
    const polys = geo.type === 'Polygon' ? [geo.coordinates] : geo.type === 'MultiPolygon' ? geo.coordinates : [];
    for (const poly of polys) for (const ring of poly) addRing(ring);
  }
  fine.ready = true;
}
function addRing(ring) {
  const pts = []; let off = 0, prev = null;
  for (const [lon, lat] of ring) {
    if (prev !== null) { const d = lon - prev; if (d > 180) off -= 360; else if (d < -180) off += 360; }
    pts.push(lon + off, lat); prev = lon;
  }
  const net = pts[pts.length - 2] - pts[0];
  if (Math.abs(net) > 180) {
    let s = 0; for (let i = 1; i < pts.length; i += 2) s += pts[i];
    const pole = s / (pts.length / 2) < 0 ? -90 : 90;
    pts.push(pts[pts.length - 2], pole, pts[0], pole);
  }
  let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
  for (let i = 0; i < pts.length; i += 2) { a = Math.min(a, pts[i]); b = Math.max(b, pts[i]); c = Math.min(c, pts[i + 1]); d = Math.max(d, pts[i + 1]); }
  fine.rings.push({ p: new Float32Array(pts), x0: a, x1: b, y0: c, y1: d });
}

// Build a square tile of `size` metres with N×N pixels centred on (lat0, lon0).
export function buildTile(lat0, lon0, size, N, opts = {}) {
  const res = size / N, cosl = Math.max(0.05, Math.cos(lat0 * DEG));
  const kx = MPD * cosl / res, ky = MPD / res;
  const dLat = size / 2 / MPD * 1.02, dLon = size / 2 / (MPD * cosl) * 1.02;
  const cv = document.createElement('canvas'); cv.width = N; cv.height = N;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
  g.fillStyle = '#fff'; g.beginPath();
  for (const r of fine.rings) {
    if (r.y1 < lat0 - dLat || r.y0 > lat0 + dLat) continue;
    for (const sh of [0, -360, 360]) {
      if (r.x1 + sh < lon0 - dLon || r.x0 + sh > lon0 + dLon) continue;
      const p = r.p; let lx = -1e9, ly = -1e9;
      for (let i = 0; i < p.length; i += 2) {
        const x = (p[i] + sh - lon0) * kx + N / 2, y = N / 2 - (p[i + 1] - lat0) * ky;
        if (i === 0) g.moveTo(x, y);
        else if (Math.abs(x - lx) + Math.abs(y - ly) > 0.35) g.lineTo(x, y); else continue;
        lx = x; ly = y;
      }
      g.closePath();
    }
  }
  g.fill('evenodd');
  if (lat0 < -76) { g.fillRect(0, N / 2 - (-78.5 - lat0) * ky, N, N); }
  // navigable channels: straits, canals, river approaches, harbour channels
  g.strokeStyle = '#000'; g.lineCap = 'round'; g.lineJoin = 'round';
  const stroke = (line, w) => {
    g.lineWidth = Math.max(1.5, w / res); g.beginPath();
    line.forEach(([la, lo], i) => { let dl = lo - lon0; if (dl > 180) dl -= 360; if (dl < -180) dl += 360; const x = dl * kx + N / 2, y = N / 2 - (la - lat0) * ky; i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.stroke();
  };
  for (const line of CARVE) stroke(line, 900);
  for (const ch of fine.channels) stroke(ch.pts, ch.w);
  const img = g.getImageData(0, 0, N, N).data;
  const mask = new Uint8Array(N * N);
  let landCount = 0;
  for (let i = 0, j = 0; i < mask.length; i++, j += 4) { mask[i] = img[j] > 110 ? 1 : 0; landCount += mask[i]; }
  const sdf = signedDistance(mask, N, res);
  return { lat0, lon0, size, N, res, cosl, kx, ky, mask, sdf, canvas: cv, landCount, id: fine.seq++ };
}

// two-pass chamfer distance transform (metres) to the nearest pixel of the other class
function signedDistance(mask, N, res) {
  const INF = 1e9, d1 = res, d2 = res * Math.SQRT2;
  const dl = new Float32Array(N * N), dw = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) { dl[i] = mask[i] ? INF : 0; dw[i] = mask[i] ? 0 : INF; }
  for (const D of [dl, dw]) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x; let v = D[i]; if (v === 0) continue;
      if (x > 0) v = Math.min(v, D[i - 1] + d1);
      if (y > 0) { v = Math.min(v, D[i - N] + d1); if (x > 0) v = Math.min(v, D[i - N - 1] + d2); if (x < N - 1) v = Math.min(v, D[i - N + 1] + d2); }
      D[i] = v;
    }
    for (let y = N - 1; y >= 0; y--) for (let x = N - 1; x >= 0; x--) {
      const i = y * N + x; let v = D[i]; if (v === 0) continue;
      if (x < N - 1) v = Math.min(v, D[i + 1] + d1);
      if (y < N - 1) { v = Math.min(v, D[i + N] + d1); if (x < N - 1) v = Math.min(v, D[i + N + 1] + d2); if (x > 0) v = Math.min(v, D[i + N - 1] + d2); }
      D[i] = v;
    }
  }
  const s = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) s[i] = mask[i] ? dl[i] - res * 0.5 : -(dw[i] - res * 0.5);
  for (let i = 0; i < N * N; i++) if (s[i] > 5e8 || s[i] < -5e8) s[i] = mask[i] ? 50000 : -50000;
  return s;
}

// tile-local metres (east, north) relative to tile centre
export function tileEN(t, lat, lon) { let dl = lon - t.lon0; if (dl > 180) dl -= 360; if (dl < -180) dl += 360; return [dl * MPD * t.cosl, (lat - t.lat0) * MPD]; }
export function tileLatLon(t, e, n) { return [t.lat0 + n / MPD, t.lon0 + e / (MPD * t.cosl)]; }
// bilinear SDF sample at tile-local metres; null when outside
export function sdfEN(t, e, n) {
  const fx = e / t.res + t.N / 2 - 0.5, fy = t.N / 2 - n / t.res - 0.5;
  if (fx < 0 || fy < 0 || fx >= t.N - 1 || fy >= t.N - 1) return null;
  const x = fx | 0, y = fy | 0, tx = fx - x, ty = fy - y, N = t.N, s = t.sdf, i = y * N + x;
  return (s[i] * (1 - tx) + s[i + 1] * tx) * (1 - ty) + (s[i + N] * (1 - tx) + s[i + N + 1] * tx) * ty;
}
export function sdfAt(t, lat, lon) { if (!t) return null; const [e, n] = tileEN(t, lat, lon); return sdfEN(t, e, n); }

// ---- tile maintained around the ship (used by game logic and renderer) ----
export function updateNavTile(lat, lon, coarseNearLand) {
  const t = fine.nav;
  if (t) {
    const [e, n] = tileEN(t, lat, lon);
    if (Math.max(Math.abs(e), Math.abs(n)) < t.size * 0.22) return t;
  }
  if (!coarseNearLand()) { if (t) { const [e, n] = tileEN(t, lat, lon); if (Math.max(Math.abs(e), Math.abs(n)) > t.size * 0.45) fine.nav = null; } return fine.nav; }
  fine.nav = buildTile(lat, lon, 60000, 600);
  return fine.nav;
}
export function updateFarTile(lat, lon) {
  const t = fine.far;
  if (t) { const [e, n] = tileEN(t, lat, lon); if (Math.max(Math.abs(e), Math.abs(n)) < t.size * 0.15) return t; }
  fine.far = buildTile(lat, lon, 320000, 400);
  return fine.far;
}

// ---- harbour approaches: put every port's berth in real (1:10m) water, connected to the sea ----
export function computeHarbour(p, coarseWater) {
  const N = 260, size = 26000;
  let t = buildTile(p.lat, p.lon, size, N);
  let res = harbourSearch(t, p, coarseWater, 140) || harbourSearch(t, p, coarseWater, 60);
  if (!res) {
    // dredged channel from the old (coarse) anchorage straight to the port
    fine.channels.push({ pts: [[p.alat, p.alon], [p.lat, p.lon]], w: 450 });
    t = buildTile(p.lat, p.lon, size, N);
    res = harbourSearch(t, p, coarseWater, 60);
    if (!res) return;
  }
  p.alat = res.anch[0]; p.alon = res.anch[1];
  p.approach = res.path; // sea → berth
}
function harbourSearch(t, p, coarseWater, clear) {
  const N = t.N, s = t.sdf;
  const prev = new Int32Array(N * N).fill(-2);
  const q = new Int32Array(N * N); let qh = 0, qt = 0;
  // sources: open water (well offshore, coarse-navigable) or water at the tile border
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x; if (s[i] > -clear) continue;
    const border = x < 2 || y < 2 || x > N - 3 || y > N - 3;
    if (border || s[i] < -2500) {
      const [la, lo] = tileLatLon(t, (x + .5 - N / 2) * t.res, (N / 2 - y - .5) * t.res);
      if (coarseWater(la, lo)) { prev[i] = -1; q[qt++] = i; }
    }
  }
  if (!qt) return null;
  while (qh < qt) {
    const i = q[qh++], x = i % N, y = (i / N) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const j = ny * N + nx; if (prev[j] !== -2 || s[j] > -clear) continue;
      prev[j] = i; q[qt++] = j;
    }
  }
  // reached pixel closest to the port position (prefer a little extra clearance)
  let best = -1, bd = Infinity;
  for (let k = 0; k < qt; k++) {
    const i = q[k], x = i % N, y = (i / N) | 0;
    const e = (x + .5 - N / 2) * t.res, n = (N / 2 - y - .5) * t.res;
    const d = Math.hypot(e, n) + Math.max(0, 400 + s[i]) * 0.5;
    if (d < bd) { bd = d; best = i; }
  }
  if (best < 0 || bd > 14000) return null;
  const cells = []; for (let i = best; i >= 0; i = prev[i]) cells.push(i);
  cells.reverse(); // sea → berth
  const toLL = i => tileLatLon(t, ((i % N) + .5 - N / 2) * t.res, (N / 2 - ((i / N) | 0) - .5) * t.res);
  // simplify with line-of-sight on the clearance field
  const clearLine = (a, b) => {
    const ax = a % N, ay = (a / N) | 0, bx = b % N, by = (b / N) | 0;
    const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 2 + 1;
    for (let k = 0; k <= n; k++) { const x = Math.round(ax + (bx - ax) * k / n), y = Math.round(ay + (by - ay) * k / n); if (s[y * N + x] > -clear * 0.7) return false; }
    return true;
  };
  const out = [cells[0]]; let i = 0;
  while (i < cells.length - 1) { let j = cells.length - 1; while (j > i + 1 && !clearLine(cells[i], cells[j])) j--; out.push(cells[j]); i = j; }
  const path = out.map(toLL);
  return { anch: path[path.length - 1], path };
}

// ---------- precise leg check for route planning (1:10m coastline, no rasterising) ----------
let edgeIdx = null;
const cellKey = (cx, cy) => ((cy + 90) * 360 + ((cx % 360) + 540) % 360);
function buildEdgeIndex() {
  edgeIdx = new Map();
  for (const r of fine.rings) {
    const p = r.p;
    for (let i = 2; i < p.length; i += 2) {
      const x0 = p[i - 2], y0 = p[i - 1], x1 = p[i], y1 = p[i + 1];
      if (Math.abs(x1 - x0) > 2 || Math.abs(y1 - y0) > 2) continue; // pole closures
      const ax = Math.floor(Math.min(x0, x1)), bx = Math.floor(Math.max(x0, x1));
      const ay = Math.floor(Math.min(y0, y1)), by = Math.floor(Math.max(y0, y1));
      for (let cy = ay; cy <= by; cy++) for (let cx = ax; cx <= bx; cx++) {
        const k = cellKey(cx, cy); let a = edgeIdx.get(k); if (!a) edgeIdx.set(k, a = []);
        a.push(x0, y0, x1, y1);
      }
    }
  }
}
function segDist2(ax, ay, bx, by, px, py) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  let t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = ax + dx * t - px, ey = ay + dy * t - py; return ex * ex + ey * ey;
}
function segsCross(ax, ay, bx, by, cx, cy, dx, dy) {
  const o = (px, py, qx, qy, rx, ry) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
  return o(ax, ay, bx, by, cx, cy) !== o(ax, ay, bx, by, dx, dy) && o(cx, cy, dx, dy, ax, ay) !== o(cx, cy, dx, dy, bx, by);
}
// Does the straight leg a→b ([lat,lon]) stay at least marginKm off the detailed coastline?
// Coast contacts inside navigable channels (canals, straits, harbour fairways) are allowed.
export function fineLegClear(a, b, marginKm = 0.8) {
  if (!fine.ready) return true;
  if (!edgeIdx) buildEdgeIndex();
  let dl = b[1] - a[1]; if (dl > 180) dl -= 360; if (dl < -180) dl += 360;
  const lat0 = (a[0] + b[0]) / 2, kx = 111.32 * Math.max(0.05, Math.cos(lat0 * DEG)), ky = 111.32;
  const AX = 0, AY = 0, BX = dl * kx, BY = (b[0] - a[0]) * ky;
  const m2 = marginKm * marginKm, mDeg = marginKm / kx + 0.01;
  const x0 = Math.floor(Math.min(a[1], a[1] + dl) - mDeg), x1 = Math.floor(Math.max(a[1], a[1] + dl) + mDeg);
  const y0 = Math.floor(Math.min(a[0], b[0]) - marginKm / ky - 0.01), y1 = Math.floor(Math.max(a[0], b[0]) + marginKm / ky + 0.01);
  if ((x1 - x0 + 1) * (y1 - y0 + 1) > 400) return true; // very long ocean legs: coarse check suffices
  const inChannel = (la, lo) => {
    for (const line of CARVE) for (let i = 1; i < line.length; i++) if (chanD(line[i - 1], line[i], la, lo) < 1.6) return true;
    for (const ch of fine.channels) for (let i = 1; i < ch.pts.length; i++) if (chanD(ch.pts[i - 1], ch.pts[i], la, lo) < 1.2) return true;
    return false;
  };
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    const e = edgeIdx.get(cellKey(cx, cy)); if (!e) continue;
    for (let i = 0; i < e.length; i += 4) {
      let ex0 = e[i] - a[1], ex1 = e[i + 2] - a[1];
      while (ex0 > 180) { ex0 -= 360; ex1 -= 360; } while (ex0 < -180) { ex0 += 360; ex1 += 360; }
      const px = ex0 * kx, py = (e[i + 1] - a[0]) * ky, qx = ex1 * kx, qy = (e[i + 3] - a[0]) * ky;
      // quick reject
      if (Math.max(px, qx) < Math.min(AX, BX) - marginKm || Math.min(px, qx) > Math.max(AX, BX) + marginKm) continue;
      if (Math.max(py, qy) < Math.min(AY, BY) - marginKm || Math.min(py, qy) > Math.max(AY, BY) + marginKm) continue;
      const hit = segsCross(AX, AY, BX, BY, px, py, qx, qy) || segDist2(AX, AY, BX, BY, px, py) < m2 || segDist2(AX, AY, BX, BY, qx, qy) < m2 ||
        segDist2(px, py, qx, qy, AX, AY) < m2 || segDist2(px, py, qx, qy, BX, BY) < m2;
      if (hit && !inChannel(e[i + 1], e[i])) return false;
    }
  }
  return true;
}
function chanD(p, q, la, lo) {
  const kx = 111.32 * Math.cos(la * DEG);
  let d1 = p[1] - lo, d2 = q[1] - lo; if (d1 > 180) d1 -= 360; if (d1 < -180) d1 += 360; if (d2 > 180) d2 -= 360; if (d2 < -180) d2 += 360;
  return Math.sqrt(segDist2(d1 * kx, (p[0] - la) * 111.32, d2 * kx, (q[0] - la) * 111.32, 0, 0));
}

// Re-route one leg a→b ([lat,lon]) over a high-resolution water raster when it clips the detailed
// coastline. Returns the intermediate points to insert (may be empty) or null if no water path exists.
export function fineRepairLeg(a, b) {
  if (!fine.ready || typeof document === 'undefined') return null;
  const MPDk = 111.32;
  let dl = b[1] - a[1]; if (dl > 180) dl -= 360; if (dl < -180) dl += 360;
  const midLat = (a[0] + b[0]) / 2, midLon = a[1] + dl / 2;
  const dKm = Math.hypot(dl * MPDk * Math.cos(midLat * DEG), (b[0] - a[0]) * MPDk);
  const size = clamp(dKm * 1.35 + 10, 14, 320) * 1000;
  const N = Math.round(clamp(size / 120, 240, 520));
  const t = buildTile(midLat, midLon, size, N);
  const s = t.sdf;
  const pix = p => { const [e, n] = tileEN(t, p[0], p[1]); return [Math.floor(e / t.res + N / 2), Math.floor(N / 2 - n / t.res)]; };
  const toLL = i => tileLatLon(t, ((i % N) + .5 - N / 2) * t.res, (N / 2 - ((i / N) | 0) - .5) * t.res);
  for (const clear of [Math.max(150, t.res * 1.5), Math.max(50, t.res * 0.8)]) {
    const nearestWater = p => {
      const [x0, y0] = pix(p); let best = -1, bd = Infinity; const R = Math.ceil(3000 / t.res);
      for (let y = Math.max(0, y0 - R); y <= Math.min(N - 1, y0 + R); y++) for (let x = Math.max(0, x0 - R); x <= Math.min(N - 1, x0 + R); x++) {
        const i = y * N + x; if (s[i] > -clear) continue; const d = (x - x0) ** 2 + (y - y0) ** 2; if (d < bd) { bd = d; best = i; }
      }
      return best;
    };
    const si = nearestWater(a), ei = nearestWater(b);
    if (si < 0 || ei < 0) continue;
    const prev = new Int32Array(N * N).fill(-2), q = new Int32Array(N * N); let qh = 0, qt = 0;
    prev[si] = -1; q[qt++] = si;
    while (qh < qt && prev[ei] === -2) {
      const i = q[qh++], x = i % N, y = (i / N) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const j = ny * N + nx; if (prev[j] !== -2 || s[j] > -clear) continue;
        prev[j] = i; q[qt++] = j;
      }
    }
    if (prev[ei] === -2) continue;
    const cells = []; for (let i = ei; i >= 0; i = prev[i]) cells.push(i); cells.reverse();
    // prefer staying further from shore when simplifying
    const clearLine = (p, r, c) => {
      const ax = p % N, ay = (p / N) | 0, bx = r % N, by = (r / N) | 0;
      const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 2 + 1;
      for (let k = 0; k <= n; k++) { const x = Math.round(ax + (bx - ax) * k / n), y = Math.round(ay + (by - ay) * k / n); if (s[y * N + x] > -c) return false; }
      return true;
    };
    const out = [cells[0]]; let i = 0;
    while (i < cells.length - 1) { let j = cells.length - 1; while (j > i + 1 && !clearLine(cells[i], cells[j], clear * 0.9)) j--; out.push(cells[j]); i = j; }
    return out.map(toLL);
  }
  return null;
}
