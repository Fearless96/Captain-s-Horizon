// World model: real coastline land mask (Natural Earth 1:50m), ocean currents, weather,
// sun position and ocean route planning.
import { feature } from 'topojson-client';
import landTopo from 'world-atlas/land-50m.json';
import { CURRENTS, FISHING_GROUNDS, PIRACY_ZONES } from './data/geo.js';
import { PORTS, CARVE, CANALS } from './data/ports.js';
import { DEG, KN, clamp, distKm, wrapLon, mulberry32 } from './util.js';
import { initFine, computeHarbour, fineLegClear, fineRepairLeg } from './fineland.js';

export const MASK_S = 16;                // pixels per degree
export const MASK_W = 360 * MASK_S, MASK_H = 180 * MASK_S;
export const GRID_S = 4;                 // route grid cells per degree
export const GRID_W = 360 * GRID_S, GRID_H = 180 * GRID_S;

export const world = {
  mask: null,          // Uint8Array, 1 = land
  landFeature: null,
  grid: null,          // Uint8Array route grid, 1 = water
  gcx: null, gcy: null,// water centroid per cell (mask px)
  cur: null,           // Float32Array currents u,v (m/s) per 1° cell
  storms: [],
  stormSeq: 1,
  mapCanvas: null,     // pretty base chart (rendered once)
};

const mx = lon => (lon + 180) * MASK_S;
const my = lat => (90 - lat) * MASK_S;

export function initWorld(progress = () => {}) {
  progress('Loading coastlines…');
  world.landFeature = feature(landTopo, landTopo.objects.land);
  const cv = document.createElement('canvas');
  cv.width = MASK_W; cv.height = MASK_H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.fillRect(0, 0, MASK_W, MASK_H);
  g.fillStyle = '#fff';
  g.beginPath();
  forEachRing(world.landFeature, ring => traceRing(g, ring, MASK_S, MASK_S));
  g.fill('evenodd');
  // carve narrow straits & canals so they are navigable at this resolution
  g.strokeStyle = '#000'; g.lineWidth = 3.2; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const line of CARVE) {
    g.beginPath();
    line.forEach(([lat, lon], i) => i ? g.lineTo(mx(lon), my(lat)) : g.moveTo(mx(lon), my(lat)));
    g.stroke();
  }
  progress('Building land mask…');
  const img = g.getImageData(0, 0, MASK_W, MASK_H).data;
  const mask = new Uint8Array(MASK_W * MASK_H);
  for (let i = 0, j = 0; i < mask.length; i++, j += 4) mask[i] = img[j] > 127 ? 1 : 0;
  // Antarctica's southern edge & far north: treat as land
  for (let y = 0; y < MASK_H; y++) {
    const lat = 90 - (y + .5) / MASK_S;
    if (lat < -78 || lat > 85) mask.fill(1, y * MASK_W, (y + 1) * MASK_W);
  }
  world.mask = mask;

  progress('Building route grid…');
  buildGrid();
  progress('Computing ocean currents…');
  buildCurrents();
  progress('Locating harbours…');
  for (const p of PORTS) {
    const a = nearestWater(p.lat, p.lon, 40);
    p.alat = a ? a[0] : p.lat; p.alon = a ? a[1] : p.lon;
  }
  progress('Surveying harbours (1:10m coastlines)…');
  initFine();
  for (const p of PORTS) { try { computeHarbour(p, (la, lo) => !isLand(la, lo)); } catch (e) { console.warn('harbour', p.id, e); } }
  progress('Drawing nautical chart…');
  world.mapCanvas = renderBaseChart();
}

function forEachRing(f, cb) {
  const geoms = f.type === 'FeatureCollection' ? f.features.map(x => x.geometry) : [f.geometry];
  for (const geo of geoms) {
    if (!geo) continue;
    const polys = geo.type === 'Polygon' ? [geo.coordinates] : geo.type === 'MultiPolygon' ? geo.coordinates : [];
    for (const poly of polys) for (const ring of poly) cb(ring);
  }
}
export { forEachRing };

// Trace a lon/lat ring onto a 2D path in equirectangular space, handling antimeridian crossings
// (unwrap + draw copies shifted by ±360°) and pole-encircling rings (close via the pole).
export function traceRing(g, ring, sx, sy) {
  const pts = []; let off = 0, prev = null;
  for (const [lon, lat] of ring) {
    if (prev !== null) { const d = lon - prev; if (d > 180) off -= 360; else if (d < -180) off += 360; }
    pts.push([lon + off, lat]); prev = lon;
  }
  const net = pts[pts.length - 1][0] - pts[0][0];
  if (Math.abs(net) > 180) {
    const avgLat = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    const pole = avgLat < 0 ? -90 : 90;
    pts.push([pts[pts.length - 1][0], pole], [pts[0][0], pole]);
  }
  let mn = Infinity, mxx = -Infinity; for (const p of pts) { mn = Math.min(mn, p[0]); mxx = Math.max(mxx, p[0]); }
  const shifts = [0]; if (mn < -180) shifts.push(360); if (mxx > 180) shifts.push(-360);
  for (const sh of shifts) {
    pts.forEach(([lon, lat], i) => { const x = (lon + sh + 180) * sx, y = (90 - lat) * sy; i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.closePath();
  }
}

export function maskAt(lat, lon) {
  lon = wrapLon(lon);
  let x = Math.floor(mx(lon)), y = Math.floor(my(lat));
  if (y < 0 || y >= MASK_H) return 1;
  x = (x % MASK_W + MASK_W) % MASK_W;
  return world.mask[y * MASK_W + x];
}
export function isLand(lat, lon) { return maskAt(lat, lon) === 1; }
// "hard" land: land pixel whose neighbours are also land (forgiving at the coastline)
export function isHardLand(lat, lon) {
  if (!maskAt(lat, lon)) return false;
  const d = 1 / MASK_S;
  return maskAt(lat + d, lon) && maskAt(lat - d, lon) && maskAt(lat, lon + d) && maskAt(lat, lon - d);
}
export function nearestWater(lat, lon, maxR = 40) {
  if (!isLand(lat, lon)) return [lat, lon];
  const d = 1 / MASK_S;
  for (let r = 1; r <= maxR; r++) {
    let best = null, bd = 1e9;
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
      const la = lat + i * d, lo = lon + j * d;
      if (!isLand(la, lo) && !isLand(la + d, lo) && !isLand(la - d, lo)) {
        const dd = i * i + j * j; if (dd < bd) { bd = dd; best = [la, lo]; }
      }
    }
    if (best) return best;
  }
  return null;
}
// distance to nearest land in km (approx, search radius limited)
export function distToLandKm(lat, lon, maxKm = 30) {
  const step = 1 / MASK_S, cosl = Math.max(.2, Math.cos(lat * DEG));
  const maxR = Math.ceil(maxKm / 111 / step);
  for (let r = 0; r <= maxR; r++) {
    for (let a = 0; a < 16; a++) {
      const ang = a / 16 * Math.PI * 2;
      if (isLand(lat + Math.sin(ang) * r * step, lon + Math.cos(ang) * r * step / cosl)) return r * step * 111;
    }
  }
  return maxKm;
}

function buildGrid() {
  const grid = new Uint8Array(GRID_W * GRID_H);
  const gcx = new Float32Array(GRID_W * GRID_H), gcy = new Float32Array(GRID_W * GRID_H);
  const k = MASK_S / GRID_S;
  const mask = world.mask;
  for (let gy = 0; gy < GRID_H; gy++) for (let gx = 0; gx < GRID_W; gx++) {
    let n = 0, sx = 0, sy = 0;
    for (let y = gy * k; y < gy * k + k; y++) for (let x = gx * k; x < gx * k + k; x++) {
      if (!mask[y * MASK_W + x]) { n++; sx += x; sy += y; }
    }
    const i = gy * GRID_W + gx;
    if (n >= 2) { grid[i] = 1; gcx[i] = sx / n + .5; gcy[i] = sy / n + .5; }
  }
  world.grid = grid; world.gcx = gcx; world.gcy = gcy;
}

// ---------- currents ----------
function buildCurrents() {
  const cur = new Float32Array(360 * 180 * 2);
  const segs = [];
  for (const c of CURRENTS) for (let i = 0; i < c.pts.length - 1; i++) {
    const [la1, lo1] = c.pts[i]; let [la2, lo2] = c.pts[i + 1];
    if (lo2 - lo1 > 180) lo2 -= 360; if (lo2 - lo1 < -180) lo2 += 360;
    segs.push({ la1, lo1, la2, lo2, sp: c.speed * KN, w: c.width });
  }
  for (let y = 0; y < 180; y++) {
    const lat = 89.5 - y, cosl = Math.cos(lat * DEG);
    for (let x = 0; x < 360; x++) {
      const lon = -179.5 + x;
      let u = 0, v = 0;
      for (const s of segs) {
        let lo = lon; const mid = (s.lo1 + s.lo2) / 2;
        if (lo - mid > 180) lo -= 360; if (lo - mid < -180) lo += 360;
        const cm = Math.cos(((s.la1 + s.la2) / 2) * DEG);
        const ax = s.lo1 * 111 * cm, ay = s.la1 * 111, bx = s.lo2 * 111 * cm, by = s.la2 * 111;
        const px = lo * 111 * cm, py = lat * 111;
        const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
        const t = clamp(((px - ax) * dx + (py - ay) * dy) / L2, 0, 1);
        const d = Math.hypot(px - ax - dx * t, py - ay - dy * t);
        if (d > s.w * 2.5) continue;
        const wgt = Math.exp(-((d / s.w) ** 2));
        const L = Math.sqrt(L2);
        u += dx / L * s.sp * wgt; v += dy / L * s.sp * wgt;
      }
      const mag = Math.hypot(u, v), cap = 2.2;
      if (mag > cap) { u *= cap / mag; v *= cap / mag; }
      // weak general gyre drift in open ocean
      cur[(y * 360 + x) * 2] = u; cur[(y * 360 + x) * 2 + 1] = v;
    }
  }
  world.cur = cur;
}
export function currentAt(lat, lon) {
  if (isLand(lat, lon)) return [0, 0];
  const fx = wrapLon(lon) + 179.5, fy = 89.5 - lat;
  const x0 = Math.floor(fx), y0 = clamp(Math.floor(fy), 0, 178), tx = fx - x0, ty = clamp(fy - y0, 0, 1);
  const g = (x, y) => { x = (x + 360) % 360; const i = (y * 360 + x) * 2; return [world.cur[i], world.cur[i + 1]]; };
  const a = g(x0, y0), b = g(x0 + 1, y0), c = g(x0, y0 + 1), d = g(x0 + 1, y0 + 1);
  const u = (a[0] * (1 - tx) + b[0] * tx) * (1 - ty) + (c[0] * (1 - tx) + d[0] * tx) * ty;
  const v = (a[1] * (1 - tx) + b[1] * tx) * (1 - ty) + (c[1] * (1 - tx) + d[1] * tx) * ty;
  return [u, v];
}

// ---------- noise ----------
function hash3(x, y, z) { let h = x * 374761393 + y * 668265263 + z * 2147483647; h = (h ^ (h >> 13)) * 1274126177; return ((h ^ (h >> 16)) >>> 0) / 4294967296; }
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const s = t => t * t * (3 - 2 * t), u = s(xf), v = s(yf), w = s(zf);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (i, j, k) => hash3(xi + i, yi + j, zi + k);
  return L(L(L(c(0,0,0), c(1,0,0), u), L(c(0,1,0), c(1,1,0), u), v), L(L(c(0,0,1), c(1,0,1), u), L(c(0,1,1), c(1,1,1), u), v), w);
}

// ---------- time & sun ----------
export const EPOCH = Date.UTC(2027, 0, 1, 8, 0, 0);
export function gameDate(t) { return new Date(EPOCH + t * 1000); }
export function dayOfYear(t) { const d = gameDate(t); return (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5; }
export function sunPosition(t, lat, lon) {
  const d = gameDate(t);
  const doy = dayOfYear(t);
  const decl = -23.44 * Math.cos(2 * Math.PI * (doy + 10) / 365) * DEG;
  const utcH = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;
  const H = ((utcH + lon / 15 - 12) * 15) * DEG;
  const phi = lat * DEG;
  const el = Math.asin(Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(decl) * Math.cos(phi) - Math.sin(phi) * Math.cos(H));
  return { el: el / DEG, az: (az / DEG + 360) % 360 };
}
export function localHour(t, lon) { const d = gameDate(t); return ((d.getUTCHours() + d.getUTCMinutes() / 60 + lon / 15) % 24 + 24) % 24; }

// ---------- weather ----------
const STORM_NAMES = ['Ada','Bruno','Celia','Dmitri','Elsa','Farid','Greta','Hugo','Ines','Jonas','Keoni','Lena','Mateo','Nadia','Oskar','Priya','Quentin','Rosa','Soren','Tala','Umberto','Vera','Wim','Xena','Yusuf','Zara'];
const BASINS = [
  { name: 'North Atlantic', lat: [10, 20], lon: [-55, -25], months: [5, 10], rate: 2.2, type: 'tropical', dir: -1 },
  { name: 'NW Pacific', lat: [8, 20], lon: [130, 160], months: [4, 11], rate: 3.5, type: 'tropical', dir: -1 },
  { name: 'NE Pacific', lat: [10, 16], lon: [-115, -95], months: [5, 10], rate: 2, type: 'tropical', dir: -1 },
  { name: 'North Indian', lat: [8, 18], lon: [62, 92], months: [3, 11], rate: 1, type: 'tropical', dir: -1 },
  { name: 'South Indian', lat: [-18, -8], lon: [55, 100], months: [10, 3], rate: 2, type: 'tropical', dir: -1 },
  { name: 'South Pacific', lat: [-18, -10], lon: [150, 190], months: [11, 3], rate: 1.4, type: 'tropical', dir: -1 },
  { name: 'Australia', lat: [-16, -10], lon: [110, 150], months: [11, 3], rate: 1.2, type: 'tropical', dir: -1 },
  { name: 'N Atlantic lows', lat: [40, 55], lon: [-60, -30], months: [0, 11], rate: 5, type: 'extra', dir: 1 },
  { name: 'N Pacific lows', lat: [38, 52], lon: [145, 200], months: [0, 11], rate: 5, type: 'extra', dir: 1 },
  { name: 'Southern Ocean lows', lat: [-58, -42], lon: [-180, 180], months: [0, 11], rate: 9, type: 'extra', dir: 1 },
];
function inMonths(m, [a, b]) { return a <= b ? m >= a && m <= b : m >= a || m <= b; }

export function updateWeather(t, dtH, rng = Math.random) {
  const month = gameDate(t).getUTCMonth();
  for (const b of BASINS) {
    if (!inMonths(month, b.months)) continue;
    // rate = storms per month in season
    if (rng() < b.rate * dtH / (30 * 24)) spawnStorm(b, rng);
  }
  for (const s of world.storms) {
    s.age += dtH;
    const life = s.age / s.life;
    const intensityCurve = life < .3 ? life / .3 : life > .75 ? Math.max(0, 1 - (life - .75) / .25) : 1;
    s.wind = s.maxWind * (0.35 + 0.65 * intensityCurve);
    if (s.type === 'tropical') {
      const hemi = s.lat >= 0 ? 1 : -1;
      if (Math.abs(s.lat) < 25) { s.vx = -18; s.vy = 6 * hemi; } else { s.vx = 25; s.vy = 12 * hemi; }
      // landfall weakens
      if (isLand(s.lat, s.lon)) s.maxWind *= Math.pow(0.97, dtH);
    } else { s.vx = 38; s.vy = (s.lat > 0 ? 4 : -2); }
    s.lat += s.vy * dtH / 111;
    s.lon = wrapLon(s.lon + s.vx * dtH / (111 * Math.max(.2, Math.cos(s.lat * DEG))));
  }
  world.storms = world.storms.filter(s => s.age < s.life && Math.abs(s.lat) < 75);
}
function spawnStorm(b, rng) {
  const lat = b.lat[0] + rng() * (b.lat[1] - b.lat[0]);
  const lon = wrapLon(b.lon[0] + rng() * (b.lon[1] - b.lon[0]));
  if (isLand(lat, lon)) return;
  const tropical = b.type === 'tropical';
  const maxWind = tropical ? 22 + rng() * rng() * 48 : 16 + rng() * 14;
  world.storms.push({
    id: world.stormSeq++, name: STORM_NAMES[(world.stormSeq + Math.floor(rng() * 26)) % 26], type: b.type, lat, lon,
    radius: tropical ? 250 + rng() * 300 : 500 + rng() * 500, maxWind, wind: maxWind * .35,
    vx: 0, vy: 0, age: 0, life: tropical ? 120 + rng() * 150 : 72 + rng() * 96,
  });
}
export function seedStorms(t) { for (let i = 0; i < 30 * 24; i += 6) updateWeather(t - (720 - i) * 3600, 6); }

function baseWind(lat, lon, t) {
  const doy = dayOfYear(t);
  const itcz = 5 * Math.sin(2 * Math.PI * (doy - 80) / 365);
  const L = lat - itcz, a = Math.abs(L);
  const s = (e0, e1, x) => clamp((x - e0) / (e1 - e0), 0, 1);
  // zonal component (east +), meridional (north +)
  let u = 0, v = 0, hemi = L >= 0 ? 1 : -1;
  const wTrade = s(3, 8, a) * (1 - s(25, 33, a));
  const wWest = s(33, 40, a) * (1 - s(60, 66, a));
  const wPolar = s(62, 70, a);
  u += -7 * wTrade; v += -3.5 * hemi * wTrade;               // trades blow toward the equator & west
  const westerly = L < 0 ? 12 : 9;
  u += westerly * wWest; v += 1.5 * hemi * wWest;
  u += -5 * wPolar;
  // variability
  const n1 = vnoise(lat / 9, lon / 9, t / 86400 / 1.5), n2 = vnoise(lat / 9 + 50, lon / 9 + 50, t / 86400 / 1.5);
  u += (n1 - .5) * 10; v += (n2 - .5) * 10;
  const g = vnoise(lat / 2, lon / 2, t / 3600 / 3);
  const k = 0.75 + g * 0.5;
  return [u * k, v * k];
}

// returns { u, v, speed (m/s), from (deg), hs (m), stormId, rain, fog }
export function weatherAt(lat, lon, t) {
  let [u, v] = baseWind(lat, lon, t);
  let rain = 0, inStorm = null;
  for (const s of world.storms) {
    const d = distKm(lat, lon, s.lat, s.lon);
    if (d > s.radius * 2.5) continue;
    const Rm = s.radius * (s.type === 'tropical' ? .12 : .3);
    const vt = d < Rm ? s.wind * (d / Rm) : s.wind * Math.pow(Rm / d, s.type === 'tropical' ? .65 : .4);
    const fade = 1 - clamp((d - s.radius * 1.5) / (s.radius), 0, 1);
    // tangential (cyclonic) + inflow
    const dy = (lat - s.lat) * 111, dx = (wrapLon(lon - s.lon)) * 111 * Math.cos(lat * DEG);
    const r = Math.hypot(dx, dy) || 1, ux = dx / r, uy = dy / r;
    const hemi = s.lat >= 0 ? 1 : -1;
    const tx = -uy * hemi, ty = ux * hemi;
    u += (tx * .94 - ux * .34) * vt * fade; v += (ty * .94 - uy * .34) * vt * fade;
    if (d < s.radius) { rain = Math.max(rain, 1 - d / s.radius); inStorm = s; }
  }
  const speed = Math.hypot(u, v);
  const from = (Math.atan2(-u, -v) / DEG + 360) % 360;
  const swell = 0.3 + Math.abs(lat) / 90 * 1.1 + (lat < -40 ? 0.9 : 0);
  let hs = Math.min(15, 0.0246 * speed * speed * 0.72 + swell * .55);
  const fogN = vnoise(lat / 4 + 9, lon / 4 + 9, t / 86400 / 0.8);
  const fogBias = (Math.abs(lat) > 40 && Math.abs(lat) < 62 ? .12 : 0);
  const fog = clamp((fogN + fogBias - .72) * 4, 0, 1) * (speed < 12 ? 1 : .3);
  const cloudN = vnoise(lat / 6 + 3, lon / 6 + 3, t / 86400);
  const cloud = clamp(cloudN * 1.1 - .2 + rain, 0, 1);
  if (cloud > .82 && rain < .3) rain = (cloud - .82) * 2;
  return { u, v, speed, from, hs, storm: inStorm, rain, fog, cloud };
}

// ---------- regions ----------
export function fishingGroundAt(lat, lon) {
  let best = null, bw = 0;
  for (const g of FISHING_GROUNDS) {
    const d = distKm(lat, lon, g.lat, g.lon);
    if (d < g.r) { const w = 1 - d / g.r * .6; if (w > bw) { bw = w; best = g; } }
  }
  return best ? { ground: best, w: bw } : null;
}
export function piracyZoneAt(lat, lon) { return PIRACY_ZONES.find(z => distKm(lat, lon, z.lat, z.lon) < z.r) || null; }
export function canalAt(lat, lon) { return CANALS.find(c => lat >= c.box[0] && lat <= c.box[2] && lon >= c.box[1] && lon <= c.box[3]) || null; }

// ---------- route planning (A* on 0.25° grid) ----------
const toCell = (lat, lon) => [((Math.floor((wrapLon(lon) + 180) * GRID_S) % GRID_W) + GRID_W) % GRID_W, clamp(Math.floor((90 - lat) * GRID_S), 0, GRID_H - 1)];
const cellLatLon = i => { const gx = i % GRID_W, gy = (i / GRID_W) | 0; const cx = world.gcx[i], cy = world.gcy[i]; return cx ? [90 - cy / MASK_S, cx / MASK_S - 180] : [90 - (gy + .5) / GRID_S, (gx + .5) / GRID_S - 180]; };

function nearestWaterCell(lat, lon) {
  const [gx, gy] = toCell(lat, lon);
  for (let r = 0; r < 20; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
    const x = (gx + i + GRID_W) % GRID_W, y = gy + j; if (y < 0 || y >= GRID_H) continue;
    if (world.grid[y * GRID_W + x]) return y * GRID_W + x;
  }
  return -1;
}

export function planRoute(lat1, lon1, lat2, lon2) {
  const s = nearestWaterCell(lat1, lon1), e = nearestWaterCell(lat2, lon2);
  if (s < 0 || e < 0) return null;
  const N = GRID_W * GRID_H;
  const g = new Float32Array(N).fill(Infinity);
  const came = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const heap = new MinHeap();
  const [elat, elon] = cellLatLon(e);
  const h = i => { const [la, lo] = cellLatLon(i); return distKm(la, lo, elat, elon); };
  g[s] = 0; heap.push(s, h(s));
  const dlatKm = 111 / GRID_S;
  let iter = 0;
  while (heap.size) {
    const cur = heap.pop();
    if (cur === e) break;
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (++iter > 1500000) return null;
    const cx = cur % GRID_W, cy = (cur / GRID_W) | 0;
    const lat = 90 - (cy + .5) / GRID_S, dlonKm = dlatKm * Math.max(.05, Math.cos(lat * DEG));
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const ny = cy + dy; if (ny < 0 || ny >= GRID_H) continue;
      const nx = (cx + dx + GRID_W) % GRID_W, ni = ny * GRID_W + nx;
      if (!world.grid[ni] || closed[ni]) continue;
      if (dx && dy && (!world.grid[cy * GRID_W + nx] && !world.grid[ny * GRID_W + cx])) continue;
      // keep a little away from coasts: penalise cells next to land
      let pen = 1;
      if (!world.grid[ny * GRID_W + (nx + 1) % GRID_W] || !world.grid[ny * GRID_W + (nx - 1 + GRID_W) % GRID_W]) pen = 1.15;
      const ng = g[cur] + Math.hypot(dx * dlonKm, dy * dlatKm) * pen;
      if (ng < g[ni]) { g[ni] = ng; came[ni] = cur; heap.push(ni, ng + h(ni) * 0.999); }
    }
  }
  if (came[e] < 0 && s !== e) return null;
  const cells = []; for (let c = e; c >= 0; c = came[c]) { cells.push(c); if (c === s) break; }
  cells.reverse();
  let pts = cells.map(cellLatLon);
  pts.unshift([lat1, lon1]); pts.push([lat2, lon2]);
  pts = repairRoute(smoothPath(pts));
  const distanceKm = pts.reduce((acc, p, i) => i ? acc + distKm(pts[i - 1][0], pts[i - 1][1], p[0], p[1]) : 0, 0);
  return { pts, distanceKm };
}
export function lineClear(a, b) {
  const d = distKm(a[0], a[1], b[0], b[1]);
  const n = Math.max(2, Math.ceil(d / 2.5));
  let dlon = b[1] - a[1]; if (dlon > 180) dlon -= 360; if (dlon < -180) dlon += 360;
  for (let i = 1; i < n; i++) {
    const t = i / n, la = a[0] + (b[0] - a[0]) * t, lo = a[1] + dlon * t;
    if (isLand(la, lo)) return false;
  }
  return true;
}
// Fix legs that clip the detailed (1:10m) coastline by re-routing them on a local fine raster.
function repairRoute(pts) {
  const out = [pts[0]];
  let budget = 12;
  for (let i = 1; i < pts.length; i++) {
    const a = out[out.length - 1], b = pts[i];
    if (budget > 0 && !fineLegClear(a, b, 0.15)) {
      budget--;
      const fix = fineRepairLeg(a, b);
      if (fix && fix.length > 1) { for (let k = 1; k < fix.length - 1; k++) out.push(fix[k]); }
    }
    out.push(b);
  }
  return out;
}
function smoothPath(pts) {
  const out = [pts[0]];
  let i = 0;
  while (i < pts.length - 1) {
    let j = Math.min(pts.length - 1, i + 60);
    while (j > i + 1 && !(lineClear(pts[i], pts[j]) && fineLegClear(pts[i], pts[j], i === 0 || j === pts.length - 1 ? 0.3 : 0.9))) j--;
    out.push(pts[j]); i = j;
  }
  return out;
}
class MinHeap {
  constructor() { this.k = []; this.p = []; }
  get size() { return this.k.length; }
  push(k, p) { const K = this.k, P = this.p; let i = K.length; K.push(k); P.push(p); while (i > 0) { const pi = (i - 1) >> 1; if (P[pi] <= p) break; K[i] = K[pi]; P[i] = P[pi]; i = pi; } K[i] = k; P[i] = p; }
  pop() { const K = this.k, P = this.p, top = K[0], lk = K.pop(), lp = P.pop(); const n = K.length; if (n) { let i = 0; while (true) { let l = 2 * i + 1, r = l + 1, m = i; let mp = lp; if (l < n && P[l] < mp) { m = l; mp = P[l]; } if (r < n && P[r] < mp) { m = r; } if (m === i) break; K[i] = K[m]; P[i] = P[m]; i = m; } K[i] = lk; P[i] = lp; } return top; }
}

// ---------- base chart rendering ----------
function renderBaseChart() {
  const W = 4096, H = 2048, sx = W / 360, sy = H / 180;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  // ocean gradient by latitude
  const grd = g.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, '#2a4a63'); grd.addColorStop(.25, '#1b5a7e'); grd.addColorStop(.5, '#14668f'); grd.addColorStop(.75, '#1b5a7e'); grd.addColorStop(1, '#2a4a63');
  g.fillStyle = grd; g.fillRect(0, 0, W, H);
  // shallow-water glow along coasts
  const path = new Path2D();
  forEachRing(world.landFeature, ring => traceRing(path, ring, sx, sy));
  g.save(); g.strokeStyle = 'rgba(90,190,210,0.35)'; g.lineWidth = 9; g.lineJoin = 'round'; g.stroke(path);
  g.strokeStyle = 'rgba(120,210,220,0.35)'; g.lineWidth = 4; g.stroke(path); g.restore();
  // land with elevation-ish tint by latitude
  const lg = g.createLinearGradient(0, 0, 0, H);
  lg.addColorStop(0, '#e8eef0'); lg.addColorStop(.12, '#b9c2a4'); lg.addColorStop(.3, '#8f9e6a'); lg.addColorStop(.42, '#b7a56f'); lg.addColorStop(.5, '#6f9255'); lg.addColorStop(.58, '#b7a56f'); lg.addColorStop(.72, '#8f9e6a'); lg.addColorStop(.86, '#c9cfc2'); lg.addColorStop(1, '#f1f5f7');
  g.fillStyle = lg; g.fill(path, 'evenodd');
  g.strokeStyle = 'rgba(40,40,30,0.55)'; g.lineWidth = 1; g.stroke(path);
  // graticule
  g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = 1;
  for (let lon = -180; lon <= 180; lon += 15) { g.beginPath(); g.moveTo((lon + 180) * sx, 0); g.lineTo((lon + 180) * sx, H); g.stroke(); }
  for (let lat = -75; lat <= 75; lat += 15) { g.beginPath(); g.moveTo(0, (90 - lat) * sy); g.lineTo(W, (90 - lat) * sy); g.stroke(); }
  g.strokeStyle = 'rgba(255,220,120,0.18)'; g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
  return cv;
}

// small deterministic RNG for world events
export const worldRng = mulberry32(1337);

// Full route: harbour approach out of the departure port, ocean route, harbour approach into the
// destination; through straits / rivers the route is pulled onto the channel centre line.
export function planRouteFull(lat1, lon1, lat2, lon2, fromPort, toPort) {
  const head = fromPort && fromPort.approach ? fromPort.approach.slice().reverse() : [[lat1, lon1]];
  const tail = toPort && toPort.approach ? toPort.approach.slice() : [[lat2, lon2]];
  const a = head[head.length - 1], b = tail[0];
  const core = planRoute(a[0], a[1], b[0], b[1]);
  if (!core) return null;
  const mid = snapToChannels(core.pts, fromPort && fromPort.approach ? a : null, toPort && toPort.approach ? b : null);
  const pts = [...head.slice(0, -1), ...mid, ...tail.slice(1)];
  if (!fromPort) pts[0] = [lat1, lon1];
  const distanceKm = pts.reduce((acc, p, i) => i ? acc + distKm(pts[i - 1][0], pts[i - 1][1], p[0], p[1]) : 0, 0);
  return { pts, distanceKm };
}
function snapToChannels(pts, keepA = null, keepB = null) {
  if (pts.length < 2) return pts;
  // densify (every ~2 km)
  const dense = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [la0, lo0] = pts[i - 1], [la1, lo1] = pts[i];
    let dl = lo1 - lo0; if (dl > 180) dl -= 360; if (dl < -180) dl += 360;
    const n = Math.max(1, Math.ceil(distKm(la0, lo0, la1, lo1) / 2));
    for (let k = 1; k <= n; k++) dense.push([la0 + (la1 - la0) * k / n, wrapLon(lo0 + dl * k / n)]);
  }
  let touched = false;
  const out = [dense[0]];
  for (let idx = 1; idx < dense.length; idx++) {
    const p = dense[idx];
    if (idx === dense.length - 1) { out.push(p); break; }
    // harbour approaches already give a surveyed fairway: don't drag points near them back into a channel
    if ((keepA && distKm(p[0], p[1], keepA[0], keepA[1]) < 14) || (keepB && distKm(p[0], p[1], keepB[0], keepB[1]) < 14)) { out.push(p); continue; }
    let best = null, bd = 9;
    for (const line of CARVE) for (let i = 1; i < line.length; i++) {
      const q = closestOnSeg(p, line[i - 1], line[i]); const d = distKm(p[0], p[1], q[0], q[1]);
      if (d < bd) { bd = d; best = q; }
    }
    // only take the snapped point if the legs to and from it stay clear of the detailed coastline
    if (best && fineLegClear(out[out.length - 1], best, 0.25) && fineLegClear(best, dense[idx + 1], 0.25)) { touched = true; out.push(best); }
    else out.push(p);
  }
  if (!touched) return pts;
  // Douglas–Peucker simplification (~120 m)
  const keep = new Uint8Array(out.length); keep[0] = keep[out.length - 1] = 1;
  const stack = [[0, out.length - 1]];
  while (stack.length) {
    const [i0, i1] = stack.pop(); let md = 0, mi = -1;
    for (let i = i0 + 1; i < i1; i++) { const q = closestOnSeg(out[i], out[i0], out[i1]); const d = distKm(out[i][0], out[i][1], q[0], q[1]); if (d > md) { md = d; mi = i; } }
    if (mi >= 0 && (md > 0.12 || !fineLegClear(out[i0], out[i1], 0.25))) { keep[mi] = 1; stack.push([i0, mi], [mi, i1]); }
  }
  return out.filter((_, i) => keep[i]);
}
function closestOnSeg(p, a, b) {
  const c = Math.cos(p[0] * DEG);
  let bx = b[1] - a[1], px = p[1] - a[1]; if (bx > 180) bx -= 360; if (bx < -180) bx += 360; if (px > 180) px -= 360; if (px < -180) px += 360;
  bx *= c; px *= c; const by = b[0] - a[0], py = p[0] - a[0];
  const t = clamp((px * bx + py * by) / (bx * bx + by * by || 1), 0, 1);
  return [a[0] + by * t, wrapLon(a[1] + (bx / c) * t)];
}
