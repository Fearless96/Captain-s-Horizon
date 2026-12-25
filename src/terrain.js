// Coastal terrain from the 1:10m coastline: three detail levels, climate-based biomes, beaches,
// cliffs and mountains, forests, coastal villages, port cities with container terminals.
import * as THREE from 'three';
import { fine, sdfEN, tileEN, tileLatLon, updateFarTile } from './fineland.js';
import { maskAt } from './world.js';
import { PORTS } from './data/ports.js';
import { DEG, clamp, mulberry32 } from './util.js';
import { makeHuman } from './humans.js';
import { waveHeight } from './waves.js';

const MPD = 111320;
// ---------- noise ----------
function hash2(x, y) { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, o = 5) { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < o; i++) { s += a * vnoise(x * f + i * 17.3, y * f - i * 9.1); n += a; a *= 0.5; f *= 2.03; } return s / n; }
function ridged(x, y, o = 5) { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < o; i++) { let v = 1 - Math.abs(vnoise(x * f + i * 5.7, y * f + i * 3.3) * 2 - 1); v *= v; s += a * v; n += a; a *= 0.5; f *= 2.1; } return s / n; }
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------- climate & relief regions ----------
const box = (la0, la1, lo0, lo1, v) => ({ la0, la1, lo0, lo1, v });
const ARID = [box(12, 35, -18, 62, 1), box(22, 30, 62, 75, .8), box(-30, -15, 10, 25, .9), box(-35, -17, 113, 147, .85), box(-30, -4, -82, -69, 1), box(22, 34, -118, -104, .85), box(35, 48, 50, 110, .8), box(-52, -38, -72, -62, .55), box(0, 15, 38, 52, .85), box(31, 38, -120, -103, .7), box(30, 44, -10, 42, .35), box(12, 30, 32, 60, 1)];
const LOW = [box(50, 57.5, 2, 15, .12), box(20, 26, 86, 92, .1), box(25, 31, -98, -80, .12), box(24, 31, -83, -79, .08), box(-2, 2, -52, -47, .1), box(8, 12, 104, 107, .1), box(29, 33, 119, 123, .12), box(-40, -32, -62, -56, .15), box(28, 31, -92, -88, .1), box(36, 40, -77, -74, .25), box(52, 56, -1, 2, .4), box(56, 60, 20, 30, .35)];
const HIGH = [box(58, 71, 4, 30, 1), box(-56, -18, -76, -68, 1), box(48, 62, -156, -122, 1), box(30, 46, 128, 146, .9), box(-47, -34, 165, 179, .9), box(63, 67, -25, -13, .8), box(59, 84, -75, -10, 1), box(43, 45.5, 5.5, 10, .9), box(-35, -33.5, 18, 19.5, .9), box(-23.5, -22.5, -44, -42, .9), box(22, 23, 113.7, 114.5, .8), box(18, 23, -161, -154, .9), box(36, 42, 8, 20, .75), box(35, 42, 20, 30, .7), box(-10, 8, 95, 125, .7), box(5, 20, 120, 127, .7), box(9, 20, -90, -77, .65), box(-6, 2, 130, 152, .8), box(-18.5, -16, -152, -148, 1), box(17, 19, -78, -64, .6), box(27.5, 29.5, -18.5, -13, .8), box(37, 40, -32, -24, .7), box(21.5, 25.5, 120, 122.5, 1), box(34, 39, 126, 130, .6), box(56, 59, -7.5, -4.5, .6), box(-19, -16, 177, 180, .6), box(-20.6, -19.9, 57.2, 57.9, .7), box(10, 11, -69, -63, .8), box(42.5, 43.7, -9, -1.5, .7), box(40, 41.5, 13.5, 15.5, .8), box(35.8, 36.4, -5.7, -5.2, .7), box(36, 42, 26, 44, .6), box(32, 33.5, -17.5, -16, .9)];
function region(list, lat, lon, margin = 3) {
  let best = 0;
  for (const b of list) {
    const d = Math.min(lat - b.la0, b.la1 - lat, lon - b.lo0, b.lo1 - lon);
    if (d > -margin) best = Math.max(best, b.v * sstep(-margin, margin * 0.3, d));
  }
  return best;
}
function climate(lat, lon) {
  const a = Math.abs(lat);
  const arid = region(ARID, lat, lon);
  const cold = sstep(52, 68, a);
  const ice = Math.max(sstep(66, 76, a), lat > 59 && lon > -75 && lon < -10 ? sstep(60, 70, lat) : 0, lat < -62 ? 1 : 0);
  const tropic = (1 - sstep(18, 28, a)) * (1 - arid);
  const low = region(LOW, lat, lon, 1.5), high = region(HIGH, lat, lon, 2);
  const snowLine = 300 + 5200 * Math.cos(a * DEG) ** 2.2;
  return { arid, cold, ice, tropic, low, high, snowLine, lat };
}

// ---------- height & colour ----------
// s = signed distance to the coastline (m, + inland); X,Y = km coordinates for noise
function heightFn(s, X, Y, C, ports) {
  if (s < 0) return Math.max(-45, -0.8 + s * 0.025);
  const cliffy = sstep(0.52, 0.72, fbm(X / 5, Y / 5, 3)) * (1 - C.low * 0.9);
  const R = clamp(0.12 + 0.88 * sstep(0.3, 0.78, fbm(X / 70, Y / 70, 3)) * (1 - C.low) + C.high * 0.6, 0, 1.3) * (1 - C.low * 0.85);
  const amp = 30 + R * R * 1500 * (1 - C.arid * 0.35);
  const beach = 0.35 + Math.min(s, 300) * 0.009;
  const cliffH = (12 + 45 * fbm(X / 2, Y / 2, 2)) * (0.4 + R);
  const coast = beach * (1 - cliffy) + cliffH * sstep(0, 45 + cliffH, s) * cliffy;
  const rise = sstep(0, 450 + R * 1300, s) * (0.55 + 0.45 * sstep(0, 3500, s));
  const terr = 0.45 * fbm(X / 7, Y / 7, 5) + 0.55 * ridged(X / 18, Y / 18, 5);
  let h = coast + amp * rise * terr * (0.35 + 0.65 * sstep(0.25, 0.6, fbm(X / 30, Y / 30, 2)));
  // flatten port cities
  for (const p of ports) {
    const d = Math.hypot(p.e, p.n);
    if (d < p.r * 1.3) { const k = 1 - sstep(p.r * 0.6, p.r * 1.3, d); h = h * (1 - k) + (2.4 + Math.min(s, 1500) * 0.006) * k; }
  }
  return h;
}
const COL = {
  sand: new THREE.Color('#cdbb8f'), whiteSand: new THREE.Color('#e9dcb8'), wet: new THREE.Color('#8c7f62'), rock: new THREE.Color('#6f6a62'), darkRock: new THREE.Color('#4d4a45'),
  grass: new THREE.Color('#5b7a35'), lush: new THREE.Color('#3b7426'), forest: new THREE.Color('#2c4620'), conifer: new THREE.Color('#223420'), jungle: new THREE.Color('#1d4419'),
  scrub: new THREE.Color('#857f52'), desert: new THREE.Color('#c6a676'), redDesert: new THREE.Color('#b47e55'), tundra: new THREE.Color('#77765a'), snow: new THREE.Color('#eef1f5'),
  field1: new THREE.Color('#99a24c'), field2: new THREE.Color('#b8a663'), field3: new THREE.Color('#6d8a39'), urban: new THREE.Color('#77756f'),
};
const tmpC = new THREE.Color();
function colourFn(out, h, s, slope, X, Y, C, urban) {
  const n1 = fbm(X / 1.2, Y / 1.2, 3), n2 = fbm(X / 6 + 50, Y / 6, 3);
  // vegetation base by climate
  const veg = tmpC;
  if (C.tropic > 0.5) veg.copy(COL.lush).lerp(COL.jungle, sstep(0.45, 0.65, n2));
  else { veg.copy(COL.grass).lerp(C.cold > 0.4 ? COL.conifer : COL.forest, sstep(0.48, 0.62, n2)); if (C.cold < 0.5 && C.arid < 0.3 && h < 250) { const f = fbm(X * 1.7, Y * 1.7, 2); if (f > 0.56) veg.lerp(f > 0.62 ? COL.field2 : COL.field1, 0.75); else if (f < 0.4) veg.lerp(COL.field3, 0.5); } }
  veg.lerp(COL.tundra, C.cold * 0.8);
  veg.lerp(COL.scrub, sstep(0.2, 0.6, C.arid));
  veg.lerp(n2 > 0.5 ? COL.redDesert : COL.desert, sstep(0.55, 0.95, C.arid));
  out.copy(veg);
  // rock on steep slopes and high ground
  out.lerp(n1 > 0.5 ? COL.rock : COL.darkRock, clamp(sstep(0.55, 0.95, slope) + sstep(C.snowLine * 0.6, C.snowLine * 0.95, h) * 0.6, 0, 1));
  // beaches
  const beachW = 35 + 110 * n1;
  if (s < beachW && slope < 0.5 && h < 6) { const b = 1 - sstep(beachW * 0.5, beachW, s); out.lerp(C.tropic > 0.5 ? COL.whiteSand : C.cold > 0.6 ? COL.rock : COL.sand, b); }
  if (s < 12 && slope < 0.6) out.lerp(COL.wet, 0.55 * (1 - s / 12));
  if (urban > 0) out.lerp(COL.urban, urban * 0.6);
  // snow & ice caps
  const snow = Math.max(sstep(C.snowLine, C.snowLine * 1.15, h + (n1 - 0.5) * 300) * (1 - sstep(0.85, 1.2, slope) * 0.6), C.ice * (s > 30 ? 1 : 0.6));
  out.lerp(COL.snow, clamp(snow, 0, 1));
  if (s < 0) out.copy(COL.wet).multiplyScalar(0.7);
  return out;
}

// ---------- shader material ----------
function terrainMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0, side: THREE.DoubleSide });
  m.userData.hole = { value: new THREE.Vector4(1e9, 1e9, -1e9, -1e9) };
  m.onBeforeCompile = sh => {
    sh.uniforms.uHole = m.userData.hole;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLocal;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vLocal; uniform vec4 uHole;
float th(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float tn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(th(i),th(i+vec2(1,0)),f.x), mix(th(i+vec2(0,1)),th(i+vec2(1,1)),f.x), f.y); }`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
if (vLocal.x > uHole.x && vLocal.x < uHole.z && vLocal.z > uHole.y && vLocal.z < uHole.w) discard;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ vec2 q = vLocal.xz; float n = tn(q*0.45)*0.35 + tn(q*0.06)*0.4 + tn(q*0.008)*0.25;
  diffuseColor.rgb *= 0.78 + 0.44*n; }`);
  };
  return m;
}

function facadeTextures(kind) {
  const W = 256, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const em = document.createElement('canvas'); em.width = W; em.height = H;
  const g = cv.getContext('2d'), ge = em.getContext('2d');
  const r = mulberry32(kind === 'glass' ? 7 : kind === 'ware' ? 3 : 11);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H); ge.fillStyle = '#000'; ge.fillRect(0, 0, W, H);
  if (kind === 'ware') { // corrugated industrial walls
    for (let x = 0; x < W; x += 4) { g.fillStyle = x % 8 ? '#e4e4e4' : '#c8c8c8'; g.fillRect(x, 0, 2, H); }
    g.fillStyle = '#9aa0a6'; g.fillRect(40, H - 90, 70, 90); g.fillRect(150, H - 90, 70, 90);
  } else {
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const x = i * 64, y = j * 64;
      if (kind === 'glass') { g.fillStyle = '#5d7486'; g.fillRect(x + 2, y + 6, 60, 52); g.fillStyle = '#8fa5b5'; g.fillRect(x + 2, y + 6, 60, 10); }
      else { g.fillStyle = '#3a3f46'; g.fillRect(x + 18, y + 14, 28, 36); g.fillStyle = '#d8d2c4'; g.fillRect(x + 16, y + 48, 32, 4); }
      if (r() < 0.45) { ge.fillStyle = r() < 0.5 ? '#ffcf8a' : '#fff0c8'; if (kind === 'glass') ge.fillRect(x + 2, y + 6, 60, 52); else ge.fillRect(x + 18, y + 14, 28, 36); }
    }
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  const e = new THREE.CanvasTexture(em); e.colorSpace = THREE.SRGBColorSpace; e.wrapS = e.wrapT = THREE.RepeatWrapping;
  return [t, e];
}

// geometry builder for merged boxes / prisms with world-scaled UVs
// quay paving: large concrete slabs with dark joints, weathering and oil stains (1 tile = 6 m)
function pavingTexture() {
  const W = 256, cv = document.createElement('canvas'); cv.width = cv.height = W;
  const g = cv.getContext('2d'), r = mulberry32(5);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, W);
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const v = 228 + Math.floor(r() * 24); g.fillStyle = `rgb(${v},${v - 2},${v - 6})`; g.fillRect(i * 128, j * 128, 128, 128); }
  const img = g.getImageData(0, 0, W, W), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * 22; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
  for (let k = 0; k < 14; k++) { const x = r() * W, y = r() * W, rr = 4 + r() * 18; const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, 'rgba(60,55,50,0.1)'); gr.addColorStop(1, 'rgba(60,55,50,0)'); g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
  g.fillStyle = '#a6a39b'; for (const x of [0, 128]) { g.fillRect(x, 0, 1, W); g.fillRect(0, x, W, 1); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}
class GeoBuilder {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; }
  quad(a, b, c, d, nrm, uw, vh, col) {
    const k = this.p.length / 3;
    for (const v of [a, b, c, d]) this.p.push(v[0], v[1], v[2]);
    for (let j = 0; j < 4; j++) { this.n.push(nrm[0], nrm[1], nrm[2]); this.c.push(col.r, col.g, col.b); }
    this.uv.push(0, 0, uw, 0, uw, vh, 0, vh);
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  tri(a, b, c, nrm, col) { const k = this.p.length / 3; for (const v of [a, b, c]) { this.p.push(v[0], v[1], v[2]); this.n.push(nrm[0], nrm[1], nrm[2]); this.c.push(col.r, col.g, col.b); this.uv.push(0, 0); } this.i.push(k, k + 1, k + 2); }
  // oriented box: centre (x,z), base y0, size w (along dir) × d, height h, rotation a; uv in metres/scale
  box(x, y0, z, w, d, h, a, col, uS = 4, vS = 3.2, top = true, topCol = null) {
    const ca = Math.cos(a), sa = Math.sin(a);
    const P = (u, v, y) => [x + u * ca - v * sa, y, z + u * sa + v * ca];
    const hw = w / 2, hd = d / 2, y1 = y0 + h;
    const cs = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
    for (let k = 0; k < 4; k++) {
      const [u0, v0] = cs[k], [u1, v1] = cs[(k + 1) % 4];
      const len = Math.hypot(u1 - u0, v1 - v0);
      const nx = (v1 - v0) / len, nz = -(u1 - u0) / len;
      const nrm = [nx * ca - nz * sa, 0, nx * sa + nz * ca];
      this.quad(P(u0, v0, y0), P(u1, v1, y0), P(u1, v1, y1), P(u0, v0, y1), nrm, len / uS, h / vS, col);
    }
    if (top) { const tc = topCol || col; const k = this.p.length / 3; this.quad(P(-hw, -hd, y1), P(-hw, hd, y1), P(hw, hd, y1), P(hw, -hd, y1), [0, 1, 0], 0.01, 0.01, tc); }
  }
  gable(x, y0, z, w, d, rh, a, col) { // pitched roof along w
    const ca = Math.cos(a), sa = Math.sin(a);
    const P = (u, v, y) => [x + u * ca - v * sa, y, z + u * sa + v * ca];
    const hw = w / 2 + 0.4, hd = d / 2 + 0.4, yr = y0 + rh;
    const sl = Math.hypot(hd, rh);
    this.quad(P(-hw, -hd, y0), P(-hw, 0, yr), P(hw, 0, yr), P(hw, -hd, y0), [sa * rh / sl, hd / sl, -ca * rh / sl], 0.01, 0.01, col);
    this.quad(P(hw, hd, y0), P(hw, 0, yr), P(-hw, 0, yr), P(-hw, hd, y0), [-sa * rh / sl, hd / sl, ca * rh / sl], 0.01, 0.01, col);
    this.tri(P(-hw, -hd, y0), P(-hw, hd, y0), P(-hw, 0, yr), [-ca, 0, -sa], col);
    this.tri(P(hw, hd, y0), P(hw, -hd, y0), P(hw, 0, yr), [ca, 0, sa], col);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i); g.computeBoundingSphere();
    return g;
  }
}

// ---- shared harbour props (built once) ----
function mergeColored(parts) {
  const P = [], N = [], Cc = [];
  for (const [geo, colStr, mtx] of parts) {
    const col = new THREE.Color(colStr);
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.applyMatrix4(mtx || new THREE.Matrix4());
    if (!g.attributes.normal) g.computeVertexNormals();
    const pa = g.attributes.position, na = g.attributes.normal;
    for (let i = 0; i < pa.count; i++) { P.push(pa.getX(i), pa.getY(i), pa.getZ(i)); N.push(na.getX(i), na.getY(i), na.getZ(i)); Cc.push(col.r, col.g, col.b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
  g.userData.shared = true;
  return g;
}
const Mx = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
// simple round-bilge hull, bow toward −z, waterline at y = 0
function hullGeo(L, B, D, draft) {
  const sec = 14, pos = [];
  const ring = (t) => {
    const b = B / 2 * (t < 0.62 ? 1 - 0.12 * ((0.62 - t) / 0.62) ** 2 : Math.sqrt(Math.max(0, 1 - ((t - 0.62) / 0.38) ** 2)) * 0.98 + 0.02);
    const sheer = D + 0.35 * D * Math.max(0, (t - 0.55) / 0.45) ** 2;
    const z = L / 2 - t * L;
    return [[-b, sheer, z], [-b * 0.97, 0.1, z], [-b * 0.7, -draft * 0.7, z], [0, -draft, z], [b * 0.7, -draft * 0.7, z], [b * 0.97, 0.1, z], [b, sheer, z]];
  };
  const quad = (a, b, c, d) => pos.push(...a, ...c, ...b, ...a, ...d, ...c); // outward-facing
  let prev = ring(0);
  for (let i = 1; i <= sec; i++) {
    const cur = ring(i / sec);
    for (let k = 0; k < 6; k++) quad(prev[k], prev[k + 1], cur[k + 1], cur[k]);
    // deck strip
    quad(prev[6], prev[0], cur[0], cur[6]);
    prev = cur;
  }
  const st = ring(0); for (let k = 1; k < 6; k++) pos.push(...st[0], ...st[k], ...st[k + 1]); // transom
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}
let QUAY = null;
function quayGeos() {
  if (QUAY) return QUAY;
  const dark = '#2b2b2b', cyl = (rt, rb, h, seg = 10) => new THREE.CylinderGeometry(rt, rb, h, seg);
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  QUAY = {
    mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.15 }),
    boatMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.05 }),
    glowMat: new THREE.MeshBasicMaterial({ color: '#ffd9a0' }),
    // cast mooring bollard: base plate, waisted post, mushroom head
    bollard: mergeColored([[cyl(0.32, 0.36, 0.08, 12), dark, Mx(0, 0.04, 0)], [cyl(0.2, 0.26, 0.55, 12), dark, Mx(0, 0.35, 0)], [cyl(0.32, 0.28, 0.14, 12), dark, Mx(0, 0.68, 0)]]),
    // rubber fender hanging on the quay wall
    fender: mergeColored([[box(0.5, 2.4, 0.35), '#1a1a1a', Mx(0, -1.3, 0)]]),
    // painted kerb along the quay edge, 90 m long (edge runs along x)
    kerb: mergeColored([[box(90, 0.22, 0.45), '#d8c24a', Mx(0, 0.11, 0)]]),
    // street light: pole, arm toward −z, lamp housing (glow added separately)
    pole: mergeColored([[cyl(0.07, 0.11, 8, 8), '#4a5258', Mx(0, 4, 0)], [cyl(0.04, 0.04, 1.6, 6), '#4a5258', Mx(0, 7.9, -0.75, Math.PI / 2, 0, 0)], [box(0.35, 0.16, 0.6), '#3a4046', Mx(0, 7.85, -1.5)], [cyl(0.25, 0.3, 0.3, 8), '#3a4046', Mx(0, 0.15, 0)]]),
    glow: mergeColored([[box(0.28, 0.05, 0.5), '#ffffff', Mx(0, 7.75, -1.5)]]),
    // slatted bench facing −z (the water)
    bench: mergeColored([
      ...[0, 1, 2].map(i => [box(1.8, 0.04, 0.11), '#8a6a44', Mx(0, 0.45, -0.18 + i * 0.13)]),
      ...[0, 1].map(i => [box(1.8, 0.1, 0.035), '#8a6a44', Mx(0, 0.62 + i * 0.14, 0.2, -0.2, 0, 0)]),
      ...[-0.8, 0.8].map(x => [box(0.06, 0.45, 0.5), '#3a3a3a', Mx(x, 0.22, 0)]),
      ...[-0.8, 0.8].map(x => [box(0.05, 0.45, 0.05), '#3a3a3a', Mx(x, 0.65, 0.22)]),
    ]),
  };
  // moored boats (bow toward −z)
  QUAY.sail = mergeColored([
    [hullGeo(10, 3.3, 0.9, 0.6), '#f2f1ec'], [box(3.2, 0.05, 0.02), '#1f3550', Mx(0, 0.75, 0, 0, 0, 0, 1.0, 1, 1)],
    [box(1.9, 0.55, 3.6), '#ecebe6', Mx(0, 1.15, 0.3)], [box(1.6, 0.18, 0.05), '#26313a', Mx(0, 1.28, -1.5)],
    [cyl(0.07, 0.09, 13.5, 8), '#c8ccd0', Mx(0, 7.6, -1.2)], [cyl(0.05, 0.05, 4.2, 6), '#c8ccd0', Mx(0, 2.3, 0.9, Math.PI / 2, 0, 0)],
    [cyl(0.2, 0.17, 3.8, 8), '#1f4f8a', Mx(0, 2.5, 0.9, Math.PI / 2, 0, 0)], // sail cover on the boom
    [cyl(0.012, 0.012, 13.6, 3), '#9aa0a6', Mx(0, 7.2, -3.6, 0.36, 0, 0)], [cyl(0.012, 0.012, 13.6, 3), '#9aa0a6', Mx(0, 7.2, 2.8, -0.33, 0, 0)], // forestay, backstay
  ]);
  QUAY.motor = mergeColored([
    [hullGeo(9, 3.1, 1.0, 0.5), '#f4f4f2'], [box(3.1, 0.12, 0.02), '#3a3a3a', Mx(0, 0.5, 0)],
    [box(2.5, 1.1, 3.6), '#f4f4f2', Mx(0, 1.55, 0.6)], [box(2.52, 0.42, 3.0), '#1c242c', Mx(0, 1.7, 0.4)],
    [box(2.2, 0.08, 2.4), '#f4f4f2', Mx(0, 2.15, 0.9)], [box(0.9, 0.5, 0.05), '#22303a', Mx(0, 2.4, 0.1, -0.3, 0, 0)],
  ]);
  QUAY.fish = mergeColored([
    [hullGeo(13, 4.4, 1.5, 1.1), '#2f5f9a'], [box(4.4, 0.18, 0.02), '#f2f2ee', Mx(0, 1.25, 0)],
    [box(2.8, 2.2, 2.8), '#f2f2ee', Mx(0, 2.6, -2.2)], [box(2.82, 0.6, 2.4), '#1c242c', Mx(0, 3.2, -2.4)], [box(3.0, 0.12, 3.0), '#c43b2b', Mx(0, 3.75, -2.2)],
    [cyl(0.12, 0.14, 6, 8), '#e8e8e2', Mx(0, 6.5, -2.0)], [box(0.9, 0.1, 0.1), '#e8e8e2', Mx(0, 7.6, -2.0)],
    [cyl(0.1, 0.1, 4.2, 6), '#d97a1f', Mx(-1.7, 3.3, 4.6, 0, 0, 0.18)], [cyl(0.1, 0.1, 4.2, 6), '#d97a1f', Mx(1.7, 3.3, 4.6, 0, 0, -0.18)], [box(3.6, 0.2, 0.2), '#d97a1f', Mx(0, 5.3, 4.6)], // stern gantry
    [cyl(0.6, 0.6, 1.4, 12), '#3a3a3a', Mx(0, 2.0, 3.0, 0, 0, Math.PI / 2)], // net drum
  ]);
  return QUAY;
}
// Crowd figures for quaysides, built once and cloned (clones share geometry).
let CROWD = null;
function crowdTemplates() {
  if (CROWD) return CROWD;
  let seed = 1234567; const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const walkSet = (role) => { const s0 = seed; return [-1, 0, 1].map(ph => { seed = s0; return makeHuman({ role, pose: 'walk', phase: ph, lod: 'low', rng }); }); };
  const mark = (o) => { o.traverse(m => { if (m.geometry) m.geometry.userData.shared = true; }); return o; };
  CROWD = { walk: [], hivis: [], stand: [], hivisStand: [], sit: [], angler: [] };
  for (const role of ['local', 'local', 'tourist', 'tourist', 'casual', 'casual', 'casual', 'local', 'tourist', 'casual']) { CROWD.walk.push(walkSet(role).map(mark)); seed = (seed * 48271) % 2147483647; }
  for (let i = 0; i < 3; i++) { CROWD.hivis.push(walkSet('hivis').map(mark)); seed = (seed * 48271) % 2147483647; }
  for (const role of ['local', 'tourist', 'casual', 'local']) CROWD.stand.push(mark(makeHuman({ role, pose: 'stand', lod: 'low', rng })));
  for (let i = 0; i < 3; i++) CROWD.hivisStand.push(mark(makeHuman({ role: 'hivis', pose: i === 2 ? 'wave' : 'stand', lod: 'low', rng })));
  for (const role of ['local', 'tourist', 'casual']) { const h = makeHuman({ role, pose: 'sit', lod: 'low', rng }); h.position.z = 0; CROWD.sit.push(mark(h)); }
  for (let i = 0; i < 3; i++) { // angler with a rod over the edge
    const g = new THREE.Group(); g.add(makeHuman({ role: i ? 'local' : 'fisher', pose: 'stand', lod: 'low', rng }));
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.018, 3.2, 5), new THREE.MeshStandardMaterial({ color: '#2a2a2a', roughness: 0.4 }));
    rod.position.set(0.25, 1.6, -1.2); rod.rotation.x = -1.0; g.add(rod);
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 4, 3), new THREE.MeshBasicMaterial({ color: '#dddddd' })); line.position.set(0.25, 0.6, -2.6); g.add(line);
    CROWD.angler.push(mark(g));
  }
  return CROWD;
}

export class Terrain {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group(); scene.add(this.group);
    this.near = null; this.mid = null; this.far = null; this.objs = null;
    this.midId = -1; this.farId = -1; this.nearCenter = null;
    this.nightMats = [];
    this.lamps = [];
    this.walkers = []; this.moored = []; this.crowd = null; this.lifeT = performance.now();
    this.mats = { near: terrainMaterial(), mid: terrainMaterial(), far: terrainMaterial() };
    const [ft, fe] = facadeTextures('house'), [gt, ge] = facadeTextures('glass'), [wt] = facadeTextures('ware');
    const mk = (map, emissiveMap, rough, metal) => { const m = new THREE.MeshStandardMaterial({ map, emissiveMap: emissiveMap || null, emissive: emissiveMap ? '#ffffff' : '#000000', emissiveIntensity: 0, vertexColors: true, roughness: rough, metalness: metal }); if (emissiveMap) this.nightMats.push(m); return m; };
    this.bMats = { house: mk(ft, fe, .85, 0), glass: mk(gt, ge, .25, .5), ware: mk(wt, null, .7, .3), roof: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 }), pave: new THREE.MeshStandardMaterial({ map: pavingTexture(), vertexColors: true, roughness: .92 }) };
    // shared tree geometries
    const merge = (parts) => { const g = new THREE.BufferGeometry(); const P = [], N = [], C = [], I = []; for (const [geo, col, mtx] of parts) { const gg = geo.toNonIndexed(); gg.applyMatrix4(mtx); const pa = gg.attributes.position, na = gg.attributes.normal; const base = P.length / 3; for (let i = 0; i < pa.count; i++) { P.push(pa.getX(i), pa.getY(i), pa.getZ(i)); N.push(na.getX(i), na.getY(i), na.getZ(i)); C.push(col.r, col.g, col.b); I.push(base + i); } } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); return g; };
    const M = (x, y, z, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
    const trunk = new THREE.Color('#5a4630'), leaf = new THREE.Color('#ffffff');
    this.treeGeo = {
      conifer: merge([[new THREE.CylinderGeometry(0.15, 0.25, 3, 5), trunk, M(0, 1.5, 0)], [new THREE.ConeGeometry(2.2, 6, 7), leaf, M(0, 5, 0)], [new THREE.ConeGeometry(1.7, 5, 7), leaf, M(0, 7.5, 0)], [new THREE.ConeGeometry(1.1, 4, 7), leaf, M(0, 10, 0)]]),
      broad: merge([[new THREE.CylinderGeometry(0.2, 0.35, 4, 5), trunk, M(0, 2, 0)], [new THREE.IcosahedronGeometry(2.8, 1), leaf, M(0, 6, 0, 1, 0.85, 1)], [new THREE.IcosahedronGeometry(2, 1), leaf, M(1.2, 7, 0.6)], [new THREE.IcosahedronGeometry(1.9, 1), leaf, M(-1, 6.6, -0.8)]]),
      palm: merge([[new THREE.CylinderGeometry(0.18, 0.3, 9, 6), trunk, M(0.4, 4.5, 0, 1, 1, 1)], ...[0, 1, 2, 3, 4, 5].map(k => { const a = k / 6 * Math.PI * 2; const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.9, a, 0, 'YXZ')); return [new THREE.BoxGeometry(0.9, 0.08, 4), leaf, new THREE.Matrix4().compose(new THREE.Vector3(0.8 + Math.sin(a) * 1.6, 9, Math.cos(a) * 1.6), q, new THREE.Vector3(1, 1, 1))]; })]),
      bush: merge([[new THREE.IcosahedronGeometry(1.4, 0), leaf, M(0, 0.8, 0, 1.4, 0.7, 1.2)]]),
    };
    this.treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  }

  // called every frame
  update(lat, lon, day) {
    const nav = fine.nav;
    for (const m of this.nightMats) m.emissiveIntensity = (1 - day) * 1.3;
    for (const l of this.lamps) l.visible = day < 0.6;
    // far tile: only when coarse land within ~150 km
    if (!this.farCheckT || performance.now() - this.farCheckT > 1500) {
      this.farCheckT = performance.now();
      let any = false; const cosl = Math.max(.1, Math.cos(lat * DEG));
      for (let a = -1.3; a <= 1.3 && !any; a += 0.13) for (let b = -1.3; b <= 1.3; b += 0.13) if (maskAt(lat + a, lon + b / cosl)) { any = true; break; }
      if (any) updateFarTile(lat, lon); else fine.far = null;
    }
    if ((fine.far?.id ?? -1) !== this.farId) { this.farId = fine.far?.id ?? -1; this.rebuildFar(); }
    if ((nav?.id ?? -1) !== this.midId) { this.midId = nav?.id ?? -1; this.rebuildMid(); this.nearCenter = null; }
    if (nav) {
      const [e, n] = tileEN(nav, lat, lon);
      if (!this.nearCenter || Math.hypot(e - this.nearCenter[0], n - this.nearCenter[1]) > 4500) { this.nearCenter = [e, n]; this.rebuildNear(nav, e, n); }
    } else if (this.near) { this.disposeMesh('near'); this.clearObjs(); }
    // position meshes relative to the ship (ship sits at scene origin)
    const place = (mesh, t) => { if (!mesh || !t) return; const [e, n] = tileEN(t, lat, lon); mesh.position.set(-e, 0, n); };
    place(this.mid, nav); place(this.near, nav); place(this.objs, nav); place(this.far, fine.far);
    this.animateLife();
    // holes so finer levels show through
    if (nav && this.near) { const [cx, cn] = this.nearCenter, h = this.nearHalf; this.mats.mid.userData.hole.value.set(cx - h, -cn - h, cx + h, -cn + h); }
    else this.mats.mid.userData.hole.value.set(1e9, 1e9, -1e9, -1e9);
    if (nav && fine.far) { const [e, n] = tileEN(fine.far, nav.lat0, nav.lon0), h = nav.size / 2; this.mats.far.userData.hole.value.set(e - h, -n - h, e + h, -n + h); }
    else this.mats.far.userData.hole.value.set(1e9, 1e9, -1e9, -1e9);
  }
  disposeMesh(k) { const m = this[k]; if (!m) return; this.group.remove(m); m.geometry.dispose(); this[k] = null; }
  clearObjs() {
    if (this.objs) { this.group.remove(this.objs); this.objs.traverse(o => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); }); this.objs = null; }
    this.lamps = []; this.walkers = []; this.moored = []; this.crowd = null;
  }
  // walkers stroll along the quays; moored boats ride the swell
  animateLife() {
    const now = performance.now(), dt = Math.min(0.1, (now - this.lifeT) / 1000); this.lifeT = now;
    if (!this.objs) return;
    const ox = this.objs.position.x, oz = this.objs.position.z;
    const near = (x, z, r) => (x + ox) ** 2 + (z + oz) ** 2 < r * r;
    for (const w of this.walkers) {
      const o = w.obj;
      w.s += w.dir * w.speed * dt;
      if (Math.abs(w.s) > w.len / 2) { w.s = Math.sign(w.s) * w.len / 2; w.dir = -w.dir; }
      const e = w.ax + w.tx * w.s, n = w.an + w.ty * w.s;
      o.position.set(e, w.y, -n);
      const vis = near(e, -n, 900); o.visible = vis; if (!vis) continue;
      o.rotation.y = Math.atan2(-w.tx * w.dir, w.ty * w.dir);
      w.t += dt * w.speed / 1.3 * 3.6; // four frames per gait cycle, ~1.8 steps/s at 1.3 m/s
      const f = [0, 1, 2, 1][Math.floor(w.t) % 4];
      o.userData.frames.forEach((c, i) => { c.visible = i === f; });
    }
    if (this.moored.length) {
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1), tt = now / 1000;
      for (const { im, list } of this.moored) {
        list.forEach((b, i) => {
          const x = b.e, z = -b.n, sx = x + ox, sz = z + oz;
          const h = waveHeight(sx, -sz) * 0.5; // sheltered alongside the quay
          eu.set(Math.sin(tt * 0.9 + b.ph) * 0.02, b.ang, Math.sin(tt * 0.7 + b.ph) * 0.035, 'YXZ');
          q.setFromEuler(eu); p.set(x, h, z); m4.compose(p, q, sc); im.setMatrixAt(i, m4);
        });
        im.instanceMatrix.needsUpdate = true;
      }
    }
  }

  portsIn(t) {
    const out = [];
    for (const p of PORTS) {
      const [e, n] = tileEN(t, p.lat, p.lon); if (Math.max(Math.abs(e), Math.abs(n)) > t.size * 0.75) continue;
      const X = p.lon * MPD / 1000 * Math.cos(p.lat * DEG), Y = p.lat * MPD / 1000;
      out.push({ p, e, n, X, Y, r: 500 + p.size * 550 });
    }
    return out;
  }
  // height & colour at tile-local metres
  sampler(t) {
    const ports = this.portsIn(t);
    const C = climate(t.lat0, t.lon0);
    return {
      ports,
      h: (e, n) => {
        const s = sdfEN(t, e, n); if (s === null) return null;
        const [la, lo] = tileLatLon(t, e, n);
        const X = lo * MPD / 1000 * Math.cos(la * DEG), Y = la * MPD / 1000;
        // port distance uses km-coords relative to port centres
        const pp = ports.map(q => ({ e: (X - q.X) * 1000, n: (Y - q.Y) * 1000, r: q.r }));
        return { s, X, Y, hgt: heightFn(s, X, Y, C, pp), C, urban: pp.reduce((a, q) => Math.max(a, 1 - sstep(q.r * 0.5, q.r * 1.2, Math.hypot(q.e, q.n))), 0) };
      }
    };
  }
  gridMesh(t, cx, cn, half, N, mat, skirt = true) {
    const S = this.sampler(t);
    const step = half * 2 / N;
    const pos = new Float32Array((N + 1) * (N + 1) * 3), col = new Float32Array((N + 1) * (N + 1) * 3);
    const H = new Float32Array((N + 1) * (N + 1)), sArr = new Float32Array((N + 1) * (N + 1)), meta = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const e = cx - half + i * step, n = cn + half - j * step;
      const k = j * (N + 1) + i;
      const r = S.h(e, n);
      let hgt = r ? r.hgt : -40;
      H[k] = hgt; sArr[k] = r ? r.s : -1e4; meta[k] = r;
      pos[k * 3] = e; pos[k * 3 + 1] = hgt; pos[k * 3 + 2] = -n;
    }
    const c = new THREE.Color();
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const k = j * (N + 1) + i, r = meta[k];
      const hx = H[j * (N + 1) + Math.min(N, i + 1)] - H[j * (N + 1) + Math.max(0, i - 1)], hy = H[Math.min(N, j + 1) * (N + 1) + i] - H[Math.max(0, j - 1) * (N + 1) + i];
      const slope = Math.hypot(hx, hy) / (2 * step);
      if (r) colourFn(c, H[k], r.s, slope, r.X, r.Y, r.C, r.urban); else c.copy(COL.wet);
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
    const idx = new Uint32Array(N * N * 6); let q = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i, b = a + 1, c2 = a + N + 1, d = c2 + 1;
      if (sArr[a] < -600 && sArr[b] < -600 && sArr[c2] < -600 && sArr[d] < -600) continue; // open water: skip
      idx[q++] = a; idx[q++] = c2; idx[q++] = b; idx[q++] = b; idx[q++] = c2; idx[q++] = d;
    }
    let P = pos, Cc = col, I = Array.from(idx.slice(0, q));
    if (skirt) { // vertical curtain along the border hides cracks against the coarser level
      const border = [];
      for (let i = 0; i <= N; i++) border.push(i);
      for (let j = 1; j <= N; j++) border.push(j * (N + 1) + N);
      for (let i = N - 1; i >= 0; i--) border.push(N * (N + 1) + i);
      for (let j = N - 1; j >= 1; j--) border.push(j * (N + 1));
      const base = (N + 1) * (N + 1), nb = border.length;
      P = new Float32Array((base + nb) * 3); P.set(pos); Cc = new Float32Array((base + nb) * 3); Cc.set(col);
      border.forEach((k, m) => { P[(base + m) * 3] = pos[k * 3]; P[(base + m) * 3 + 1] = pos[k * 3 + 1] - 60; P[(base + m) * 3 + 2] = pos[k * 3 + 2]; Cc.set(col.subarray(k * 3, k * 3 + 3), (base + m) * 3); });
      for (let m = 0; m < nb; m++) { const a = border[m], b = border[(m + 1) % nb]; if (sArr[a] < -600 && sArr[b] < -600) continue; I.push(a, base + m, b, b, base + m, base + (m + 1) % nb); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
    g.setIndex(I);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.frustumCulled = false;
    mesh.userData = { S, step };
    return mesh;
  }
  rebuildFar() {
    this.disposeMesh('far');
    const t = fine.far; if (!t || !t.landCount) return;
    const N = 220; this.farCell = t.size / N;
    this.far = this.gridMesh(t, 0, 0, t.size / 2, N, this.mats.far, false);
    this.far.receiveShadow = false;
    this.group.add(this.far);
  }
  rebuildMid() {
    this.disposeMesh('mid'); this.disposeMesh('near'); this.clearObjs();
    const t = fine.nav; if (!t || !t.landCount) return;
    const N = 200; this.midCell = t.size / N;
    this.mid = this.gridMesh(t, 0, 0, t.size / 2, N, this.mats.mid);
    this.group.add(this.mid);
  }
  rebuildNear(t, e, n) {
    this.disposeMesh('near'); this.clearObjs();
    if (!t.landCount) return;
    const half = 10000, N = 250; this.nearHalf = half;
    this.near = this.gridMesh(t, e, n, half, N, this.mats.near);
    this.group.add(this.near);
    this.objs = new THREE.Group(); this.group.add(this.objs);
    this.crowd = new THREE.Group(); this.objs.add(this.crowd);
    this.populate(t, e, n, half, this.near.userData.S);
  }

  // ---------------- vegetation, villages, ports ----------------
  populate(t, cx, cn, half, S) {
    const rnd = mulberry32(Math.floor(t.lat0 * 1000 + cx) ^ Math.floor(t.lon0 * 1000 + cn));
    const C = climate(t.lat0, t.lon0);
    const groundH = (e, n) => { const r = S.h(e, n); return r; };
    // ---- trees ----
    const kinds = C.tropic > 0.5 ? ['palm', 'broad', 'broad'] : C.cold > 0.45 ? ['conifer', 'conifer', 'conifer', 'broad'] : C.arid > 0.6 ? ['bush', 'bush', 'palm'] : ['broad', 'broad', 'conifer'];
    if (C.ice < 0.6 && C.arid < 0.97) {
      const lists = {};
      const want = C.arid > 0.6 ? 2500 : 14000;
      for (let k = 0; k < want * 3 && Object.values(lists).reduce((a, l) => a + l.length, 0) < want; k++) {
        const e = cx + (rnd() * 2 - 1) * half * 0.95, n = cn + (rnd() * 2 - 1) * half * 0.95;
        const r = groundH(e, n); if (!r || r.s < 35 || r.urban > 0.25 || r.hgt < 1.5 || r.hgt > r.C.snowLine * 0.85) continue;
        const dens = fbm(r.X / 6 + 50, r.Y / 6, 3); // matches forest colour patches
        const fieldsN = fbm(r.X * 1.7, r.Y * 1.7, 2);
        if (dens < 0.47 && rnd() > 0.06) continue;
        if (fieldsN > 0.56 && C.cold < 0.5 && C.arid < 0.3 && r.hgt < 250 && rnd() > 0.05) continue;
        const r2 = groundH(e + 25, n), r3 = groundH(e, n + 25); if (!r2 || !r3) continue;
        if (Math.hypot(r2.hgt - r.hgt, r3.hgt - r.hgt) / 25 > 0.8) continue;
        let kind = kinds[Math.floor(rnd() * kinds.length)];
        if (r.s < 120 && C.tropic > 0.5) kind = 'palm';
        (lists[kind] ||= []).push([e, r.hgt - 0.6, n]);
      }
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
      const leafCols = { conifer: ['#1f3a22', '#2a4426', '#22361d'], broad: C.tropic > 0.5 ? ['#2f6a22', '#3c7a2a', '#285c1d'] : ['#3d5f27', '#4a6b2e', '#33502a', '#5a6e2f'], palm: ['#4f7a2a', '#5e8a33'], bush: ['#6e6a40', '#5f6438', '#7a7448'] };
      for (const [kind, list] of Object.entries(lists)) {
        const im = new THREE.InstancedMesh(this.treeGeo[kind], this.treeMat, list.length);
        list.forEach(([e, y, n], i) => {
          const s = 0.7 + rnd() * 0.9;
          q.setFromAxisAngle(up, rnd() * 6.28);
          m4.compose(new THREE.Vector3(e, y, -n), q, new THREE.Vector3(s, s * (0.85 + rnd() * 0.4), s));
          im.setMatrixAt(i, m4); im.setColorAt(i, col.set(leafCols[kind][Math.floor(rnd() * leafCols[kind].length)]).offsetHSL(0, 0, (rnd() - .5) * 0.06));
        });
        im.castShadow = true; im.receiveShadow = true; this.objs.add(im);
      }
    }
    // ---- settlements ----
    const B = { house: new GeoBuilder(), glass: new GeoBuilder(), ware: new GeoBuilder(), roof: new GeoBuilder(), pave: new GeoBuilder() };
    const wallCols = C.arid > 0.5 ? ['#e8dcc2', '#d9c7a3', '#efe6d4', '#cdb894'] : C.tropic > 0.5 ? ['#f2efe6', '#e6d7b8', '#cfe0e2', '#f0d8c0'] : C.cold > 0.5 ? ['#b23a2c', '#e8e1d2', '#d9b44a', '#3d5a7a', '#efefe8'] : ['#e6ded0', '#d4c3a8', '#bfa58a', '#efe9df', '#c9b79c'];
    const roofCols = C.arid > 0.5 ? null : C.cold > 0.5 ? ['#2d2d2d', '#5a2b22', '#3a4652'] : ['#9c4a32', '#8a3c2a', '#5b5f66', '#7a3a2a', '#4a4d52'];
    const col = new THREE.Color(), col2 = new THREE.Color();
    const house = (e, n, y, a, big = false) => {
      const w = big ? 14 + rnd() * 20 : 7 + rnd() * 6, d = big ? 12 + rnd() * 14 : 6 + rnd() * 4;
      // sit on the lowest corner; skip steep plots
      let lo = Infinity, hi = -Infinity;
      for (const [u, v] of [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]]) { const r = S.h(e + u * w * Math.cos(a) - v * d * Math.sin(a), n - (u * w * Math.sin(a) + v * d * Math.cos(a))); if (!r || r.s < 8) return; lo = Math.min(lo, r.hgt); hi = Math.max(hi, r.hgt); }
      if (hi - lo > (big ? 6 : 9)) return;
      y = lo + 0.2;
      const fl = big ? 3 + Math.floor(rnd() * 5) : 1 + Math.floor(rnd() * 2);
      const h = fl * 3.1;
      col.set(wallCols[Math.floor(rnd() * wallCols.length)]);
      B.house.box(e, y - 1.5, -n, w, d, h + 1.5 + (hi - lo), a, col, 4, 3.1, !roofCols || big, col2.set('#8d8a84'));
      if (roofCols && !big) B.roof.gable(e, y + h + (hi - lo), -n, w, d, 1.8 + rnd() * 1.6, a, col2.set(roofCols[Math.floor(rnd() * roofCols.length)]));
    };
    // villages along the coast
    const nVill = C.ice > 0.5 ? 0 : 12;
    for (let v = 0, tries = 0; v < nVill && tries < 400; tries++) {
      const e = cx + (rnd() * 2 - 1) * half * 0.9, n = cn + (rnd() * 2 - 1) * half * 0.9;
      const r = groundH(e, n); if (!r || r.s < 60 || r.s > 900 || r.hgt > 60 || r.urban > 0) continue;
      v++;
      const cnt = 8 + Math.floor(rnd() * 30), baseA = rnd() * 3;
      for (let k = 0; k < cnt; k++) {
        const e2 = e + (rnd() - .5) * 600, n2 = n + (rnd() - .5) * 600; const r2 = groundH(e2, n2); if (!r2 || r2.s < 25) continue;
        const r3 = groundH(e2 + 12, n2); if (!r3 || Math.abs(r3.hgt - r2.hgt) > 6) continue;
        house(e2, n2, r2.hgt, baseA + (rnd() < .7 ? 0 : 1.57) + (rnd() - .5) * 0.2);
      }
      // church / chapel tower
      if (rnd() < 0.6) { const r2 = groundH(e, n); if (r2) { B.house.box(e, r2.hgt - 1, -n, 5, 5, 22, baseA, col.set('#e9e4d8'), 4, 3, false); B.roof.gable(e, r2.hgt + 21, -n, 5, 5, 7, baseA, col2.set('#5a5f66')); } }
    }
    // port cities
    for (const P of S.ports) {
      const p = P.p; const [pe, pn] = tileEN(t, p.lat, p.lon);
      if (Math.max(Math.abs(pe - cx), Math.abs(pn - cn)) > half) continue;
      this.buildPort(t, p, pe, pn, P.r, S, B, rnd, house, C);
    }
    const add = (b, m) => { if (!b.i.length) return; const mesh = new THREE.Mesh(b.build(), m); mesh.castShadow = true; mesh.receiveShadow = true; this.objs.add(mesh); };
    add(B.house, this.bMats.house); add(B.glass, this.bMats.glass); add(B.ware, this.bMats.ware); add(B.roof, this.bMats.roof); add(B.pave, this.bMats.pave);
  }

  buildPort(t, p, pe, pn, R, S, B, rnd, house, C) {
    const col = new THREE.Color(), col2 = new THREE.Color();
    // city blocks
    const nB = 250 + p.size * 450;
    const grid = 30 + rnd() * 20, ga = rnd() * Math.PI;
    for (let k = 0; k < nB; k++) {
      const rr = Math.sqrt(rnd()) * R * 1.05, a = rnd() * Math.PI * 2;
      let e = pe + Math.cos(a) * rr, n = pn + Math.sin(a) * rr;
      // snap to a street grid
      const u = Math.round((e * Math.cos(ga) + n * Math.sin(ga)) / grid) * grid, v = Math.round((-e * Math.sin(ga) + n * Math.cos(ga)) / grid) * grid;
      e = u * Math.cos(ga) - v * Math.sin(ga); n = u * Math.sin(ga) + v * Math.cos(ga);
      const r = S.h(e, n); if (!r || r.s < 30) continue;
      const centre = 1 - rr / R;
      if (p.size >= 2 && centre > 0.6 && rnd() < 0.05 * p.size) {
        const w = 20 + rnd() * 16, h = 24 + rnd() * rnd() * (p.size * 45);
        col.set(['#4f6272', '#6a7f8f', '#8a9aa6', '#5c6670', '#9a8f80'][Math.floor(rnd() * 5)]);
        B.glass.box(e, r.hgt - 1, -n, w, w * (0.7 + rnd() * 0.5), h, ga, col, 4, 3.2, true, col2.set('#6b6f73'));
      } else house(e, n, r.hgt, ga, centre > 0.25 || rnd() < 0.3);
    }
    // waterfront: shore points around the berth
    const ae = tileEN(t, p.alat, p.alon);
    const shore = [];
    for (let rad = 120; rad < 2600; rad += 90) for (let k = 0; k < 40; k++) {
      const a = k / 40 * Math.PI * 2, e = ae[0] + Math.cos(a) * rad, n = ae[1] + Math.sin(a) * rad;
      const s = sdfEN(t, e, n); if (s !== null && s > 5 && s < 70) shore.push([e, n, rad]);
    }
    shore.sort((a, b) => a[2] - b[2]);
    const grad = (e, n) => { const a = sdfEN(t, e + 30, n) ?? 0, b = sdfEN(t, e - 30, n) ?? 0, c = sdfEN(t, e, n + 30) ?? 0, d = sdfEN(t, e, n - 30) ?? 0; const l = Math.hypot(a - b, c - d) || 1; return [(a - b) / l, (c - d) / l]; }; // points inland
    const used = [];
    const free = (e, n, r) => used.every(u => Math.hypot(u[0] - e, u[1] - n) > r);
    const nCr = p.size >= 3 ? 6 : p.size === 2 ? 3 : 0;
    let cranes = 0;
    const craneM = new THREE.MeshStandardMaterial({ color: '#c33a26', roughness: .55, metalness: .4 });
    const craneM2 = new THREE.MeshStandardMaterial({ color: '#2a63b8', roughness: .55, metalness: .4 });
    const boxG = new THREE.BoxGeometry(1, 1, 1);
    const stacks = [], quays = [];
    for (const [e, n] of shore) {
      if (!free(e, n, 85)) continue;
      const [gx, gy] = grad(e, n); const ang = Math.atan2(gy, gx); // inland direction
      const r = S.h(e + gx * 30, n + gy * 30); if (!r) continue;
      used.push([e, n]);
      const y = Math.max(1.5, r.hgt);
      quays.push({ e, n, gx, gy, y, crane: cranes < nCr });
      // quay apron
      B.house.box(e + gx * 15, -3, -(n + gy * 15), 90, 70, y + 3, -ang + Math.PI / 2, col.set('#9a9790'), 50, 50, false);
      { const a = -ang + Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a), x = e + gx * 15, z = -(n + gy * 15), Pt = (u, v) => [x + u * ca - v * sa, y, z + u * sa + v * ca];
        B.pave.quad(Pt(-45, -35), Pt(-45, 35), Pt(45, 35), Pt(45, -35), [0, 1, 0], 90 / 6, 70 / 6, col2.set(['#c9c6be', '#bdb9b0', '#c4c0b6'][Math.floor(rnd() * 3)])); }
      if (cranes < nCr) {
        cranes++;
        const g = new THREE.Group(); const m = cranes % 3 === 0 ? craneM2 : craneM;
        const part = (w, h, d, x, yy, z) => { const mm = new THREE.Mesh(boxG, m); mm.scale.set(w, h, d); mm.position.set(x, yy, z); mm.castShadow = true; g.add(mm); };
        for (const sx of [-9, 9]) for (const sz of [0, 30]) part(1.6, 44, 1.6, sx, 22, sz);
        part(20, 2, 2, 0, 43, 0); part(20, 2, 2, 0, 43, 30); part(2, 2, 32, -9, 30, 15); part(2, 2, 32, 9, 30, 15);
        part(4, 3, 120, 0, 46, -20); part(2.5, 2.5, 50, 0, 58, 30); part(7, 5, 8, 0, 41, 2);
        for (const sz of [-55, 15]) { const tie = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 30, 4), m); tie.position.set(0, 57, sz * 0.5); tie.rotation.x = sz < 0 ? -1.1 : 1.1; g.add(tie); }
        g.position.set(e + gx * 10, y, -(n + gy * 10)); g.rotation.y = Math.atan2(gx, -gy); // boom points to sea
        this.objs.add(g);
        for (let k = 0; k < 3; k++) stacks.push([e + gx * (90 + k * 45), n + gy * (90 + k * 45), ang]);
      } else if (rnd() < 0.5) {
        // warehouse
        const w = 60 + rnd() * 60, d = 30 + rnd() * 20, h = 9 + rnd() * 6;
        const r2 = S.h(e + gx * 120, n + gy * 120); if (r2 && r2.s > 30) B.ware.box(e + gx * 120, r2.hgt - 1, -(n + gy * 120), w, d, h + 1, -ang + Math.PI / 2, col.set(['#d7d9db', '#b9c4cc', '#c9b89a', '#8fa0ab'][Math.floor(rnd() * 4)]), 8, 8, true, col2.set('#7c8288'));
      }
      if (used.length > 40) break;
    }
    // container yard
    if (stacks.length) {
      const cols = ['#b5352b', '#2b5fa6', '#2f7d4a', '#d68a1f', '#6e6e6e', '#8a2f6e', '#0f7c84', '#c2b23a', '#e9e9e9', '#5b3d2a'];
      const list = [];
      for (const [e, n, ang] of stacks) for (let i = -3; i <= 3; i++) for (let j = -1; j <= 1; j++) {
        const ux = Math.cos(ang), uy = Math.sin(ang);
        const ee = e - uy * i * 14 + ux * j * 3, nn = n + ux * i * 14 + uy * j * 3;
        const r = S.h(ee, nn); if (!r || r.s < 30) continue;
        const tiers = 1 + Math.floor(rnd() * 4);
        for (let k = 0; k < tiers; k++) list.push([ee, Math.max(1.5, r.hgt) + 1.3 + k * 2.6, nn, ang]);
      }
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, 2.55, 12), new THREE.MeshStandardMaterial({ roughness: .6, metalness: .3 }), list.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
      list.forEach(([e, y, n, a], i) => { q.setFromAxisAngle(up, -a); m4.compose(new THREE.Vector3(e, y, -n), q, new THREE.Vector3(1, 1, 1)); im.setMatrixAt(i, m4); im.setColorAt(i, col.set(cols[Math.floor(rnd() * cols.length)])); });
      im.castShadow = true; im.receiveShadow = true; this.objs.add(im);
    }
    // lighthouse at the harbour entrance
    const ap = p.approach;
    if (ap && ap.length) {
      const [se, sn] = tileEN(t, ap[0][0], ap[0][1]);
      let best = null, bd = Infinity;
      for (let rad = 150; rad < 4000 && !best; rad += 150) for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2, e = se + Math.cos(a) * rad, n = sn + Math.sin(a) * rad; const s = sdfEN(t, e, n); if (s !== null && s > 15 && s < 80 && rad < bd) { bd = rad; best = [e, n]; } }
      if (best) this.lighthouse(best[0], best[1], S);
    }
    if (quays.length) this.dressQuays(t, p, quays, S, rnd, C);
  }

  // Quayside life, as seen in real harbours: painted quay edge, mooring bollards, rubber fenders on
  // the wall, street lights (lit at night), benches and trees along the promenade, boats moored
  // alongside, and people — walkers, dock workers in hi-vis near the cranes, anglers at the edge,
  // people sitting on benches.
  dressQuays(t, p, quays, S, rnd, C) {
    const pick = a => a[Math.floor(rnd() * a.length) % a.length];
    const lists = { bollard: [], fender: [], kerb: [], pole: [], head: [], bench: [], tree: [] };
    const boats = [], people = [];
    const isWater = (e, n) => { const s = sdfEN(t, e, n); return s !== null && s < -1.5; };
    const ind = p.size >= 2;
    for (const q of quays) {
      const tx = -q.gy, ty = q.gx; // along the quay (east, north)
      const ex = q.e - q.gx * 20, en = q.n - q.gy * 20; // seaward edge centre
      const at = (s, back) => [ex + tx * s + q.gx * back, en + ty * s + q.gy * back];
      const ang = Math.atan2(ty, tx); // scene rotation that lays local x along the quay and −z toward the water
      const wet = isWater(ex - q.gx * 3, en - q.gy * 3);
      lists.kerb.push([ex + q.gx * 0.4, q.y, en + q.gy * 0.4, ang]);
      for (let s = -40; s <= 40; s += 10) { const [e, n] = at(s, 1.0); lists.bollard.push([e, q.y, n, ang]); }
      if (wet) for (let s = -37; s <= 37; s += 15) { const [e, n] = at(s, -0.2); lists.fender.push([e, q.y, n, ang]); }
      for (let s = -36; s <= 36; s += 24) { const [e, n] = at(s, 8); lists.pole.push([e, q.y, n, ang, q.gx, q.gy]); }
      if (!q.crane) {
        for (let s = -30; s <= 30; s += 20) { const [e, n] = at(s + 10, 11); lists.bench.push([e, q.y, n, ang]); if (rnd() < 0.3) people.push({ kind: 'sit', e: e + q.gx * 0.15, n: n + q.gy * 0.15, y: q.y + 0.02, face: [-q.gx, -q.gy] }); }
        if (!C || C.ice < 0.5) for (let s = -35; s <= 35; s += 14) { const [e, n] = at(s, 16 + rnd() * 2); lists.tree.push([e, q.y, n, rnd() * 6]); }
      }
      // boats moored alongside
      if (wet) {
        const kinds = ind ? ['fish', 'fish', 'motor', 'sail'] : ['sail', 'sail', 'motor', 'motor', 'fish'];
        for (let s = -34; s <= 34; s += 14 + rnd() * 6) {
          if (rnd() < (ind ? 0.35 : 0.2)) continue;
          const k = pick(kinds), B = k === 'fish' ? 4.6 : 3.6;
          const [e, n] = at(s, -(B / 2 + 1.2));
          if (!isWater(e, n) || !isWater(e - q.gx * 4, n - q.gy * 4)) continue;
          boats.push({ kind: k, e, n, ang: Math.atan2(-tx, ty) + (rnd() < 0.5 ? 0 : Math.PI), ph: rnd() * 6 });
        }
      }
      // people
      const nWalk = 1 + Math.floor(rnd() * (ind ? 2.2 : 3.2));
      for (let i = 0; i < nWalk; i++) people.push({ kind: 'walk', ax: ex + q.gx * (5 + rnd() * 9), an: en + q.gy * (5 + rnd() * 9), tx, ty, len: 80, s: (rnd() - 0.5) * 70, dir: rnd() < 0.5 ? 1 : -1, y: q.y, role: q.crane ? 'hivis' : pick(['local', 'local', 'tourist', 'casual', 'casual']), speed: 1.15 + rnd() * 0.35 });
      if (wet && rnd() < 0.4) { const [e, n] = at((rnd() - 0.5) * 60, 1.6); people.push({ kind: 'angler', e, n, y: q.y, face: [-q.gx, -q.gy] }); }
      if (q.crane && rnd() < 0.7) { const [e, n] = at((rnd() - 0.5) * 30, 6 + rnd() * 10); people.push({ kind: 'stand', role: 'hivis', e, n, y: q.y, face: [rnd() - 0.5, rnd() - 0.5] }); }
    }
    const col = new THREE.Color(), m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const inst = (geo, mat, list, scale = 1) => {
      if (!list.length) return null;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach(([e, y, n, a], i) => { qq.setFromAxisAngle(up, a); m4.compose(new THREE.Vector3(e, y, -n), qq, new THREE.Vector3(scale, scale, scale)); im.setMatrixAt(i, m4); });
      im.castShadow = true; im.receiveShadow = true; this.objs.add(im); return im;
    };
    const Q = quayGeos();
    inst(Q.bollard, Q.mat, lists.bollard);
    inst(Q.fender, Q.mat, lists.fender);
    inst(Q.kerb, Q.mat, lists.kerb);
    inst(Q.bench, Q.mat, lists.bench);
    // street lights: arm reaches toward the water
    const poles = lists.pole.map(([e, y, n, a]) => [e, y, n, a]);
    inst(Q.pole, Q.mat, poles);
    const glow = inst(Q.glow, Q.glowMat, poles); if (glow) { glow.castShadow = false; this.lamps.push(glow); }
    if (lists.tree.length) {
      const im = new THREE.InstancedMesh(this.treeGeo.broad, this.treeMat, lists.tree.length);
      lists.tree.forEach(([e, y, n, a], i) => { qq.setFromAxisAngle(up, a); const sc = 0.55 + rnd() * 0.25; m4.compose(new THREE.Vector3(e, y, -n), qq, new THREE.Vector3(sc, sc, sc)); im.setMatrixAt(i, m4); im.setColorAt(i, col.set(pick(['#3d5f27', '#4a6b2e', '#33502a'])).offsetHSL(0, 0, (rnd() - 0.5) * 0.05)); });
      im.castShadow = true; this.objs.add(im);
    }
    // moored boats bob on the waves (animated in update)
    for (const k of ['sail', 'motor', 'fish']) {
      const list = boats.filter(b => b.kind === k); if (!list.length) continue;
      const im = new THREE.InstancedMesh(Q[k], Q.boatMat, list.length);
      im.castShadow = true; im.receiveShadow = true; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.objs.add(im); this.moored.push({ im, list });
    }
    // people
    const T = crowdTemplates();
    for (const pp of people) {
      let obj;
      if (pp.kind === 'walk') {
        const tpl = pick(pp.role === 'hivis' ? T.hivis : T.walk);
        obj = new THREE.Group(); obj.userData.frames = tpl.map(f => { const c = f.clone(); c.visible = false; obj.add(c); return c; });
        pp.obj = obj; pp.t = rnd() * 4; this.walkers.push(pp);
      } else {
        obj = pick(pp.kind === 'sit' ? T.sit : pp.kind === 'angler' ? T.angler : pp.role === 'hivis' ? T.hivisStand : T.stand).clone();
        obj.position.set(pp.e, pp.y, -pp.n);
        obj.rotation.y = Math.atan2(-pp.face[0], pp.face[1]);
      }
      this.crowd.add(obj);
    }
  }
  lighthouse(e, n, S) {
    const r = S.h(e, n); if (!r) return;
    const g = new THREE.Group();
    const white = new THREE.MeshStandardMaterial({ color: '#f2f2ee', roughness: .6 }), red = new THREE.MeshStandardMaterial({ color: '#b8262a', roughness: .6 });
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(2.6 - i * 0.22, 2.8 - i * 0.22, 4.5, 16), i % 2 ? red : white); m.position.y = 2.25 + i * 4.5; m.castShadow = true; g.add(m); }
    const gal = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 0.4, 16), new THREE.MeshStandardMaterial({ color: '#222', roughness: .5 })); gal.position.y = 27.2; g.add(gal);
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 2.4, 12), new THREE.MeshStandardMaterial({ color: '#cfe8ff', roughness: .1, metalness: .2, transparent: true, opacity: .7 })); lantern.position.y = 28.6; g.add(lantern);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1.6, 12), red); cap.position.y = 30.6; g.add(cap);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.0, 10, 8), new THREE.MeshBasicMaterial({ color: '#fff4c8' })); lamp.position.y = 28.6; g.add(lamp); this.lamps.push(lamp);
    const keeper = new THREE.Mesh(new THREE.BoxGeometry(8, 4, 6), white); keeper.position.set(5, 2, 0); g.add(keeper);
    g.position.set(e, r.hgt - 0.5, -n); this.objs.add(g);
  }
}
