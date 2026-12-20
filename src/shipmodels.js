// Procedural 3D ship models for all 40 hull classes, each modelled after a real-world archetype
// (e.g. twin-island ULCV container ship, VLCC tanker, Moss LNG carrier, PCTC car carrier, modern
// balcony cruise ship, classic ocean liner, ASD harbour tug, barque, polar icebreaker…).
// Ship forward = -Z, starboard = +X, waterline y = 0.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, clamp } from './util.js';
import { makeHuman } from './humans.js';

export const nightMats = [];
const matCache = new Map();
function std(color, rough = 0.6, metal = 0.1, extra = {}) {
  const key = color + '|' + rough + '|' + metal + '|' + Object.keys(extra).map(k => k + ':' + (extra[k]?.uuid || extra[k])).join(',');
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial(Object.assign({ color, roughness: rough, metalness: metal }, extra));
  matCache.set(key, m);
  return m;
}
const DARK = '#1b1f24', STEEL = '#8a9197', RUBBER = '#1e1e1e', WOOD = '#8a6239', TEAK = '#a07a4f', ORANGE = '#f06a1a', GLASS = '#1d2a36';
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const texCache = new Map();
function canvasTex(key, w, h, draw, opts = {}) {
  if (texCache.has(key)) return texCache.get(key);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  if (!opts.linear) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  texCache.set(key, t);
  return t;
}

// ---------------- textures ----------------
function hullTexture(p, H, D, L, o) {
  const W = 2048, Hh = 512;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = Hh;
  const g = cv.getContext('2d');
  const Y = y => (1 - (y + D) / H) * Hh;              // metres above waterline → px
  g.fillStyle = p.hull; g.fillRect(0, 0, W, Hh);
  if (o.upper) { g.fillStyle = o.upper; g.fillRect(0, 0, W, Y(o.upperY)); }
  if (o.windows) { // rows of cabin windows / portholes on passenger hulls
    for (const row of o.windows) {
      const n = Math.round(L / row.sp); const y = Y(row.y);
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n; if (u < row.u0 || u > row.u1) continue;
        const x = u * W;
        g.fillStyle = '#1a2530';
        if (row.round) { g.beginPath(); g.arc(x, y, row.s * Hh / H, 0, 7); g.fill(); }
        else g.fillRect(x - row.w * W / L / 2, y - row.s * Hh / H, row.w * W / L, row.s * 2 * Hh / H);
      }
    }
  }
  // boot-top & antifouling
  g.fillStyle = p.bottom; g.fillRect(0, Y(0.0), W, Hh);
  const bt = Math.max(0.06, Math.min(0.9, H * 0.03));
  g.fillStyle = o.bootCol || p.stripe; g.fillRect(0, Y(bt), W, Y(0) - Y(bt) + 1);
  if (o.sheerStripe) { g.fillStyle = o.sheerStripe; g.fillRect(0, Y(o.sheerY) - 3, W, 6); }
  if (o.steel) {
    // plating seams
    g.globalAlpha = 0.07; g.fillStyle = '#000';
    const plates = Math.max(4, Math.round(L / 9));
    for (let i = 1; i < plates; i++) g.fillRect(i / plates * W, 0, 2, Hh);
    for (let y = 2.4; y < H - D; y += 2.4) g.fillRect(0, Y(y), W, 1.5);
    g.globalAlpha = 1;
    // draft marks bow & stern
    g.fillStyle = '#f4f4f4';
    for (const u of [0.035, 0.5, 0.975]) for (let m = 0; m < D + 2; m += Math.max(0.2, D / 10)) g.fillRect(u * W, Y(-m + 1) - 1.5, 10, 3);
    // hawse pipe & rust streaks
    if (L > 30) { g.fillStyle = '#20242a'; g.beginPath(); g.ellipse(0.955 * W, Y(H - D - Math.min(3, H * 0.15)), 9, 8, 0, 0, 7); g.fill(); }
    if (o.rust) {
      const r = mulberry32(Math.round(L * 7));
      for (let i = 0; i < L / 3; i++) { const x = r() * W, l = (0.1 + r() * 0.5) * Hh * 0.6; const gr = g.createLinearGradient(0, 0, 0, l); gr.addColorStop(0, 'rgba(120,60,25,0.35)'); gr.addColorStop(1, 'rgba(120,60,25,0)'); g.fillStyle = gr; g.fillRect(x, 0, 2 + r() * 4, l); }
      g.fillStyle = 'rgba(110,55,25,0.25)'; g.fillRect(0, Y(0.5), W, Y(0) - Y(0.5));
    }
  }
  // two halves: starboard (left, as is) and port (right); the port half needs mirrored lettering
  const cv2 = document.createElement('canvas'); cv2.width = W * 2; cv2.height = Hh;
  const g2 = cv2.getContext('2d');
  g2.drawImage(cv, 0, 0); g2.drawImage(cv, W, 0);
  if (o.name && L >= 3.5 && o.topAt) {
    const txt = o.name.toUpperCase().slice(0, 24);
    const sx = W / L, sy = Hh / H;                  // px per metre along / up the hull
    const fb = o.topAt(0.85);                         // freeboard to the sheer near the bow
    let ch = clamp(Math.min(fb * 0.3, 0.16 + L * 0.012), 0.09, 4.2);
    g2.font = `bold 100px Georgia, "Times New Roman", serif`;
    const wPer100 = g2.measureText(txt).width / 100; // width in letter-heights
    let nw = ch * wPer100 * 1.08;
    if (nw > L * 0.24) { ch *= L * 0.24 / nw; nw = L * 0.24; }
    const uEnd = L > 30 ? 0.935 : 0.9, uC = uEnd - nw / 2 / L;
    const top = Math.min(o.topAt(uC - nw / 2 / L), o.topAt(uC + nw / 2 / L));
    const bt = Math.max(0.06, Math.min(0.9, H * 0.03));
    let yC = clamp(top * 0.6, bt + ch * 0.75, top - ch * 0.75);
    if (o.windows && L > 60) yC = clamp(top - ch * 1.1, bt + ch, top - ch * 0.7);
    const upper = o.upper && yC > o.upperY;
    const col = lum(upper ? o.upper : p.hull) > 0.5 ? '#16191d' : '#f3f3f0';
    const drawName = (half) => {
      g2.save();
      const px = half * W + uC * W, py = Y(yC);
      g2.translate(px, py);
      g2.scale((half ? -1 : 1) * sx * ch / 100, sy * ch / 100); // draw in letter-height units, undo the texture stretch
      g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillStyle = col;
      g2.fillText(txt, 0, 4);
      g2.restore();
    };
    drawName(0); drawName(1);
  }
  const t = new THREE.CanvasTexture(cv2); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
// facade textures: 8 bays wide × 1 deck high, with an emissive twin for night lighting
function facade(kind, base) {
  const key = 'fac' + kind + base;
  if (texCache.has(key)) return texCache.get(key);
  const W = 1024, H = 128;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const em = document.createElement('canvas'); em.width = W; em.height = H;
  const g = cv.getContext('2d'), ge = em.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, W, H); ge.fillStyle = '#000'; ge.fillRect(0, 0, W, H);
  const r = mulberry32(kind.length * 977 + base.charCodeAt(2));
  const glass = (x, y, w, h) => { const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, '#3b4f62'); gr.addColorStop(0.5, '#1c2834'); gr.addColorStop(1, '#121a22'); g.fillStyle = gr; g.fillRect(x, y, w, h); };
  const lit = (x, y, w, h) => { if (r() < 0.55) { ge.fillStyle = r() < 0.5 ? '#ffd9a0' : '#fff1c8'; ge.fillRect(x, y, w, h); } };
  for (let i = 0; i < 8; i++) {
    const x = i * 128;
    if (kind === 'cabin') { glass(x + 30, 34, 68, 50); lit(x + 30, 34, 68, 50); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x + 28, 84, 72, 3); }
    else if (kind === 'porthole') { g.fillStyle = '#1b2631'; g.beginPath(); g.arc(x + 64, 62, 17, 0, 7); g.fill(); g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 3; g.stroke(); if (r() < 0.5) { ge.fillStyle = '#ffd9a0'; ge.beginPath(); ge.arc(x + 64, 62, 15, 0, 7); ge.fill(); } }
    else if (kind === 'band') { glass(x, 26, 128, 70); lit(x, 26, 128, 70); g.fillStyle = 'rgba(200,210,220,0.35)'; g.fillRect(x, 26, 3, 70); }
    else if (kind === 'bridge') { glass(x, 22, 128, 68); lit(x, 22, 128, 68); g.fillStyle = base; g.fillRect(x, 22, 5, 68); }
    else if (kind === 'balcony') {
      glass(x + 10, 18, 108, 92); lit(x + 10, 18, 108, 92);
      g.fillStyle = base; g.fillRect(x, 0, 10, H); g.fillRect(x + 118, 0, 10, H); g.fillRect(x, 0, 128, 14);
      g.fillStyle = 'rgba(160,190,210,0.55)'; g.fillRect(x + 10, 76, 108, 34); g.fillStyle = '#d9dde0'; g.fillRect(x + 10, 74, 108, 4);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, 110, 128, 18);
    } else if (kind === 'promenade') { glass(x + 6, 20, 116, 76); lit(x + 6, 20, 116, 76); g.fillStyle = '#e8e8e8'; g.fillRect(x, 92, 128, 6); }
    else if (kind === 'yacht') { const gr = g.createLinearGradient(0, 24, 0, 100); gr.addColorStop(0, '#24323e'); gr.addColorStop(1, '#0d1318'); g.fillStyle = gr; g.fillRect(x, 24, 128, 76); lit(x, 24, 128, 76); }
    else if (kind === 'blank') { g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(x, 0, 2, H); if (i % 3 === 0) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x + 50, 70, 28, 50); } }
  }
  g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, H - 4, W, 4);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  const e = new THREE.CanvasTexture(em); e.colorSpace = THREE.SRGBColorSpace; e.wrapS = e.wrapT = THREE.RepeatWrapping;
  const res = { t, e };
  texCache.set(key, res);
  return res;
}
const facMats = new Map();
function facadeMat(kind, base) {
  const key = kind + base;
  let m = facMats.get(key);
  if (!m) {
    const { t, e } = facade(kind, base);
    m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: kind === 'blank' ? null : e, emissive: kind === 'blank' ? '#000' : '#ffffff', emissiveIntensity: 0, roughness: 0.35, metalness: 0.15 });
    facMats.set(key, m);
  }
  if (kind !== 'blank' && !nightMats.includes(m)) nightMats.push(m);
  return m;
}
const railTex = () => canvasTex('rail', 64, 64, (g) => { g.clearRect(0, 0, 64, 64); g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, 64, 5); g.fillRect(0, 30, 64, 3); g.fillRect(0, 0, 5, 64); });
const containerTex = () => canvasTex('cont', 256, 64, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 6) { g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x, 0, 2, h); g.fillStyle = 'rgba(255,255,255,0.4)'; g.fillRect(x + 3, 0, 1, h); } g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3); g.fillRect(0, 0, 3, h); g.fillRect(w - 3, 0, 3, h); });
const plankTex = () => canvasTex('plank', 256, 256, (g, w, h) => { const r = mulberry32(3); for (let i = 0; i < 16; i++) { const c = 150 + r() * 40; g.fillStyle = `rgb(${c},${c * 0.75},${c * 0.5})`; g.fillRect(0, i * 16, w, 16); g.fillStyle = 'rgba(30,20,10,0.6)'; g.fillRect(0, i * 16, w, 1.5); for (let k = 0; k < 2; k++) g.fillRect(r() * w, i * 16, 1.5, 16); } });
const steelDeckTex = () => canvasTex('sdeck', 128, 128, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); const r = mulberry32(9); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.06})`; g.fillRect(r() * w, r() * h, 2, 2); } g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, 0, w, 1); g.fillRect(0, 0, 1, h); });
function nameTexture(name, color) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 160;
  const g = cv.getContext('2d');
  g.font = 'bold 110px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = color; g.fillText(name.toUpperCase().slice(0, 22), 512, 84);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const lum = hex => { const c = new THREE.Color(hex); return 0.3 * c.r + 0.59 * c.g + 0.11 * c.b; };

// scale a BoxGeometry's UVs so textures tile in metres (tile = tw × th metres)
function boxUV(geo, w, h, d, tw, th) {
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0] / tw, uv.getY(i) * dims[f][1] / th); }
  uv.needsUpdate = true; return geo;
}

// ---------------- hull ----------------
// Lofted hull: stations from stern (u=0) to bow (u=1), each a resampled section polyline from the
// keel centreline to the deck edge. Supports parallel midbody, transom, raked stem, flare,
// flat-bottom/bilge-radius, round-bilge, deep-V planing and yacht canoe-body sections.
function hullGeometry(o) {
  const { L, B, D, F, sec } = o;
  const NU = 96, NV = 30;
  const run = o.run ?? 0.2, ent = o.ent ?? 0.6, T = o.transom ?? 0.7, bowP = o.bowP ?? 2;
  const wl = u => {
    if (u < run) return T + (1 - T) * Math.sin(Math.PI / 2 * u / run);
    if (u > ent) { const k = (u - ent) / (1 - ent); return Math.max(0, 1 - Math.pow(k, bowP)) ** (o.bowFull ?? 0.6); }
    return 1;
  };
  const deckY = u => F + (o.sheerF || 0) * sstep(0.55, 1, u) ** 1.6 + (o.sheerA || 0) * (1 - sstep(0, 0.3, u)) ** 2;
  const keelY = u => {
    let k = -D;
    const fore = o.forefoot ?? 0.88;
    if (u > fore) k = -D + (D * (o.bulb ? 0.25 : 0.95)) * ((u - fore) / (1 - fore)) ** (o.bulb ? 3 : 1.6);
    if (u < (o.cut ?? 0.0)) k = -D * (0.35 + 0.65 * u / o.cut);
    return k;
  };
  const halfDeck = u => { const w = wl(u); return B / 2 * Math.min(1, w + ((o.flare ?? 0.1) * (1 - w) * sstep(0.5, 1, u)) * clamp((1 - u) / 0.07, 0, 1) ** 0.7 + (o.sternFlare ?? 0) * (1 - sstep(0, run, u))); };
  const rakeZ = (u, y) => {
    const up = clamp(y / Math.max(0.3, deckY(u)), 0, 1.2);
    let dz = 0;
    if (u > ent) dz -= (o.rake || 0) * L * up * sstep(ent, 1, u) ** 2;
    if (u < run) dz += (o.overhang || 0) * L * up * (1 - u / run) ** 2;
    return dz;
  };
  const section = (u) => {
    const hb = B / 2 * wl(u), hd = halfDeck(u), ky = keelY(u), dy = deckY(u) + (o.bulwark || 0);
    const pts = [[0, ky]];
    const depth = -ky;
    if (sec === 'ship') {
      const r = Math.min(hb, depth, (o.bilge ?? 0.12) * B + 0.3 * (1 - wl(u)) * B * 0.3);
      for (let k = 0; k <= 6; k++) { const a = -Math.PI / 2 + k / 6 * Math.PI / 2; pts.push([Math.max(0, hb - r) + Math.cos(a) * r, ky + r + Math.sin(a) * r]); }
    } else if (sec === 'round' || sec === 'yacht') {
      const dd = sec === 'yacht' ? Math.min(depth, Math.max(0.15, B * 0.11)) : depth;
      const yb = -dd; pts[0][1] = yb;
      for (let k = 1; k <= 8; k++) { const a = k / 8 * Math.PI / 2; pts.push([hb * Math.sin(a) ** (sec === 'yacht' ? 0.8 : 0.9), yb + dd * (1 - Math.cos(a))]); }
    } else if (sec === 'v') {
      const dr = (o.deadrise ?? 18) * Math.PI / 180 * (1 + sstep(0.5, 1, u) * 0.9);
      const chineH = Math.min(depth * 0.9, hb * Math.tan(dr));
      pts.push([hb * 0.5, ky + chineH * 0.45], [hb * 0.92, ky + chineH * 0.95], [hb * 1.02, ky + chineH * 1.02], [hb, ky + chineH + 0.02]);
    } else if (sec === 'kayak') {
      for (let k = 1; k <= 8; k++) { const a = k / 8 * Math.PI * 0.6; pts.push([hb * Math.sin(a) / Math.sin(Math.PI * 0.6), ky + depth * (1 - Math.cos(a)) / (1 - Math.cos(Math.PI * 0.6)) * 0.9]); }
    }
    const last = pts[pts.length - 1];
    if (last[1] < 0) pts.push([hb, 0]);
    // topsides with flare to the deck edge
    const y0 = Math.max(0, last[1]), x0 = pts[pts.length - 1][0];
    for (let k = 1; k <= 5; k++) { const t = k / 5; pts.push([x0 + (hd - x0) * (t * t * 0.5 + t * 0.5), y0 + (dy - y0) * t]); }
    return pts;
  };
  const resample = (pts, n) => {
    const acc = [0]; for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const tot = acc[acc.length - 1] || 1, out = []; let j = 0;
    for (let k = 0; k <= n; k++) { const s = tot * k / n; while (j < acc.length - 2 && acc[j + 1] < s) j++; const t = (s - acc[j]) / ((acc[j + 1] - acc[j]) || 1); out.push([pts[j][0] + (pts[j + 1][0] - pts[j][0]) * t, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * t]); }
    return out;
  };
  const H = D + F + (o.sheerF || 0) + (o.bulwark || 0) + 0.01;
  const pos = [], uv = [], idx = [];
  const secs = [];
  for (let i = 0; i <= NU; i++) { const u = i / NU; secs.push(resample(section(u), NV)); }
  for (const side of [-1, 1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= NU; i++) {
      const u = i / NU;
      for (let j = 0; j <= NV; j++) {
        const [x, y] = secs[i][j];
        pos.push(side * x, y, L / 2 - u * L + rakeZ(u, y));
        uv.push(side > 0 ? u * 0.5 : 0.5 + u * 0.5, (y + D) / H); // starboard → left half, port → right half of the hull texture
      }
    }
    for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
      const a = base + i * (NV + 1) + j, b = a + NV + 1;
      if (side > 0) idx.push(a, b, a + 1, b, b + 1, a + 1); else idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  // transom: horizontal strips between matching port/starboard section points, so the stern
  // plate is closed from keel to deck edge. An outward (aft-facing) and an inward face are built
  // from separate vertices so both light correctly (the inside shows in open cockpits).
  const s0 = secs[0];
  for (const face of [1, -1]) {
    const tb = pos.length / 3;
    for (let j = 0; j <= NV; j++) {
      const [x, y] = s0[j], z = L / 2 + rakeZ(0, y) + face * 0.002;
      pos.push(-x, y, z, x, y, z); uv.push(0.002, (y + D) / H, 0.002, (y + D) / H);
    }
    for (let j = 0; j < NV; j++) {
      const a = tb + j * 2, b = a + 2; // a: port j, a+1: stbd j, b: port j+1, b+1: stbd j+1
      if (face > 0) idx.push(a, a + 1, b, a + 1, b + 1, b); else idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  // deck surface (below bulwark top), UV in metres — its edge is taken from the hull section itself so it meets the plating exactly
  const xAtY = (pts, y) => {
    for (let k = 1; k < pts.length; k++) {
      const [x0, y0] = pts[k - 1], [x1, y1] = pts[k];
      if ((y0 <= y && y1 >= y) || (y0 >= y && y1 <= y)) { const t = Math.abs(y1 - y0) < 1e-6 ? 1 : (y - y0) / (y1 - y0); return x0 + (x1 - x0) * t; }
    }
    return pts[pts.length - 1][0];
  };
  const dpos = [], duv = [], didx = [];
  const drop = (o.bulwark || 0) + (o.deckDrop || 0);
  for (let i = 0; i <= NU; i++) {
    const u = i / NU, y = deckY(u) - (o.deckDrop || 0);
    const hdk = Math.max(0, xAtY(secs[i], y) - 0.004), z = L / 2 - u * L + rakeZ(u, y);
    dpos.push(-hdk, y, z, hdk, y, z); duv.push(-hdk / 4, z / 4, hdk / 4, z / 4);
  }
  for (let i = 0; i < NU; i++) { const a = i * 2; didx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dpos, 3)); dg.setAttribute('uv', new THREE.Float32BufferAttribute(duv, 2)); dg.setIndex(didx); dg.computeVertexNormals();
  // gunwale / bulwark capping rail closing the open top edge of the plating
  const cpos = [], cidx = [];
  const capW = clamp(B * 0.025, 0.035, 0.35), capH = clamp(B * 0.008, 0.02, 0.12);
  for (const side of [-1, 1]) {
    const base = cpos.length / 3;
    for (let i = 0; i <= NU; i++) {
      const u = i / NU, top = secs[i][NV], x = top[0], y = top[1], z = L / 2 - u * L + rakeZ(u, y);
      const xi = Math.max(0, x - capW), xo = x + capW * 0.15;
      cpos.push(side * xo, y - capH, z, side * xo, y + capH, z, side * xi, y + capH, z, side * xi, y - capH * 2, z);
    }
    for (let i = 0; i < NU; i++) for (let k = 0; k < 3; k++) {
      const a = base + i * 4 + k, b = a + 4;
      if (side > 0) cidx.push(a, b, a + 1, b, b + 1, a + 1); else cidx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cpos, 3)); cg.setIndex(cidx); cg.computeVertexNormals();
  const topAt = u => { const i = Math.round(clamp(u, 0, 1) * NU); return secs[i][NV][1]; };
  return { hull: g, deck: dg, cap: cg, halfDeck, deckY: u => deckY(u) - (o.deckDrop || 0), topAt, wl, H, rakeZ, drop, xAt: (u, y) => xAtY(secs[Math.round(clamp(u, 0, 1) * NU)], y) };
}

// ---------------- presets (section, proportions, look) ----------------
const P = {
  rowboat:   { sec: 'round', fb: .55, sheerF: .18, sheerA: .14, transom: .5, run: .25, ent: .5, bowP: 1.6, open: true, cut: .1, wood: true },
  kayak:     { sec: 'kayak', fb: .22, sheerF: .1, sheerA: .06, transom: 0, run: .4, ent: .55, bowP: 1.8 },
  dinghy:    { sec: 'round', fb: .45, sheerF: .08, transom: .75, run: .12, ent: .55, bowP: 1.8, open: true },
  skiff:     { sec: 'v', fb: .62, sheerF: .35, transom: .85, run: .08, ent: .5, bowP: 1.5, open: true, deadrise: 12, rake: .06 },
  console:   { sec: 'v', fb: .95, sheerF: .3, transom: .88, run: .08, ent: .45, bowP: 1.5, open: true, deadrise: 22, rake: .05, flare: .3 },
  rib:       { sec: 'v', fb: .45, sheerF: .1, transom: .88, run: .08, ent: .55, bowP: 1.8, open: true, deadrise: 22 },
  jetski:    { sec: 'v', fb: .5, sheerF: .1, transom: .75, run: .1, ent: .5, bowP: 1.6, deadrise: 20 },
  speedboat: { sec: 'v', fb: .75, sheerF: .18, transom: .88, run: .08, ent: .48, bowP: 1.6, open: true, deadrise: 20, rake: .05, flare: .25 },
  launch:    { sec: 'round', fb: .6, sheerF: .15, sheerA: .05, transom: .2, run: .25, ent: .55, bowP: 1.7, open: true, overhang: .04, wood: true },
  sailboat:  { sec: 'yacht', fb: .085, sheerF: .015, transom: .8, run: .18, ent: .52, bowP: 1.6, rake: .02, overhang: .02, keel: 'fin' },
  catamaran: { sec: 'round', fb: .085, sheerF: .01, transom: .75, run: .08, ent: .55, bowP: 1.9, cat: true, rake: -.01 },
  cruiser:   { sec: 'v', fb: .1, sheerF: .03, transom: .88, run: .06, ent: .5, bowP: 1.6, rake: .05, flare: .25, deadrise: 18 },
  yacht:     { sec: 'v', fb: .1, sheerF: .025, transom: .88, run: .06, ent: .5, bowP: 1.7, rake: .06, flare: .2, deadrise: 16 },
  superyacht:{ sec: 'round', fb: .07, sheerF: .015, transom: .8, run: .1, ent: .55, bowP: 1.8, rake: .04, flare: .15 },
  trawler:   { sec: 'round', fb: .09, sheerF: .05, sheerA: .01, transom: .85, run: .15, ent: .6, bowP: 1.6, rake: .03, flare: .2, bulwark: 1.0, steel: true, rust: true },
  longliner: { sec: 'round', fb: .08, sheerF: .04, transom: .8, run: .15, ent: .62, bowP: 1.7, rake: .03, flare: .2, bulwark: 1.0, steel: true, rust: true },
  crabber:   { sec: 'round', fb: .08, sheerF: .06, transom: .9, run: .1, ent: .62, bowP: 1.6, rake: .04, flare: .25, bulwark: 1.0, steel: true, rust: true },
  seiner:    { sec: 'round', fb: .07, sheerF: .04, transom: .9, run: .12, ent: .62, bowP: 1.7, rake: .03, flare: .2, bulwark: 1.0, steel: true, rust: true },
  factory:   { sec: 'ship', fb: .075, sheerF: .03, transom: .9, run: .15, ent: .7, bowP: 1.8, rake: .03, flare: .2, bulwark: 1.2, steel: true, rust: true, bulb: true },
  tug:       { sec: 'round', fb: .11, sheerF: .07, sheerA: .0, transom: .9, run: .2, ent: .55, bowP: 1.3, flare: .45, bulwark: .9, steel: true, bowFull: .45 },
  pilot:     { sec: 'v', fb: .11, sheerF: .05, transom: .9, run: .05, ent: .5, bowP: 1.7, rake: .04, flare: .3, deadrise: 22, steel: true },
  patrol:    { sec: 'v', fb: .09, sheerF: .04, transom: .92, run: .05, ent: .5, bowP: 1.8, rake: .05, flare: .25, deadrise: 18, steel: true },
  ferry:     { sec: 'ship', fb: .06, sheerF: .015, transom: .9, run: .18, ent: .7, bowP: 1.6, rake: .03, flare: .2, steel: true, bulb: true },
  hydrofoil: { sec: 'v', fb: .07, sheerF: .015, transom: .8, run: .08, ent: .55, bowP: 1.8, rake: .03, deadrise: 15 },
  fastcat:   { sec: 'v', fb: .055, sheerF: .01, transom: .95, run: .04, ent: .65, bowP: 2.4, cat: true, rake: .02, deadrise: 25 },
  paddle:    { sec: 'ship', fb: .05, sheerF: .015, sheerA: .01, transom: .65, run: .2, ent: .7, bowP: 1.7, rake: .02, wood: true },
  freighter: { sec: 'ship', fb: .07, sheerF: .02, transom: .85, run: .2, ent: .75, bowP: 1.7, rake: .03, flare: .2, bulwark: 1.2, steel: true, rust: true, bulb: true },
  container: { sec: 'ship', fb: .07, sheerF: .012, transom: .9, run: .2, ent: .74, bowP: 1.8, rake: .03, flare: .3, steel: true, bulb: true },
  bulk:      { sec: 'ship', fb: .065, sheerF: .012, transom: .9, run: .15, ent: .82, bowP: 1.5, rake: .02, flare: .15, steel: true, rust: true, bulb: true, bilge: .08 },
  tanker:    { sec: 'ship', fb: .06, sheerF: .01, transom: .92, run: .14, ent: .84, bowP: 1.4, rake: .02, flare: .15, steel: true, bulb: true, bilge: .08 },
  lng:       { sec: 'ship', fb: .085, sheerF: .012, transom: .9, run: .18, ent: .78, bowP: 1.6, rake: .03, flare: .2, steel: true, bulb: true },
  roro:      { sec: 'ship', fb: .075, sheerF: .0, transom: .95, run: .15, ent: .78, bowP: 1.7, rake: .02, flare: .1, steel: true, bulb: true },
  cruise:    { sec: 'ship', fb: .05, sheerF: .012, transom: .92, run: .15, ent: .75, bowP: 1.7, rake: .04, flare: .3, steel: true, bulb: true },
  expedition:{ sec: 'ship', fb: .075, sheerF: .02, transom: .85, run: .15, ent: .65, bowP: 1.5, rake: .03, flare: .3, steel: true },
  liner:     { sec: 'round', fb: .06, sheerF: .02, sheerA: .01, transom: .35, run: .2, ent: .7, bowP: 1.8, rake: .025, overhang: .03, steel: true },
  tramp:     { sec: 'ship', fb: .06, sheerF: .03, sheerA: .015, transom: .5, run: .2, ent: .72, bowP: 1.6, rake: .02, overhang: .025, bulwark: 1.1, steel: true, rust: true },
  tallship:  { sec: 'round', fb: .065, sheerF: .04, sheerA: .03, transom: .6, run: .2, ent: .65, bowP: 1.8, rake: .03, bulwark: 1.2, wood: true },
  icebreaker:{ sec: 'round', fb: .075, sheerF: .03, transom: .88, run: .15, ent: .6, bowP: 1.3, rake: .06, flare: .3, bulwark: 1.3, steel: true, forefoot: .7 },
  research:  { sec: 'round', fb: .075, sheerF: .03, transom: .9, run: .15, ent: .65, bowP: 1.6, rake: .03, flare: .25, bulwark: 1.1, steel: true },
};

const SMALL = new Set(['rowboat', 'kayak', 'dinghy', 'skiff', 'console', 'rib', 'jetski', 'speedboat', 'launch']);
// ======================================================================================
export function buildShipModel(type, paint, name) {
  const m = type.model;
  const pr = P[m] || P.trawler;
  const L = type.len, B = type.beam, D = Math.max(0.12, type.draft);
  const small = SMALL.has(m);
  const F = small ? pr.fb * (L / 5) ** 0.35 : Math.max(0.45, L * pr.fb);
  const sheerF = small ? (pr.sheerF || 0) * (L / 5) ** 0.35 : L * (pr.sheerF || 0);
  const sheerA = small ? (pr.sheerA || 0) * (L / 5) ** 0.35 : L * (pr.sheerA || 0);
  const bulwark = (pr.bulwark || 0) * clamp(L / 40, 0.5, 1.4);
  const root = new THREE.Group();
  const r = mulberry32(Math.round(type.len * 100) + type.id.length * 7);
  const ud = { boom: null, jib: null, sails: [], paddles: [], props: [], lights: [], foils: null, oars: [], radars: [], bridgeY: F + 2, bridgeZ: -L * 0.1, L, F, D, B };
  const superCol = paint.super || '#f4f4f2';
  const superMat = std(superCol, 0.45, 0.15);
  const steel = std(STEEL, 0.45, 0.65), dark = std(DARK, 0.55, 0.3), white = std('#f2f2f0', 0.45, 0.1), black = std('#16181a', 0.6, 0.2);
  const deckMat = pr.wood || ['sailboat', 'yacht', 'superyacht', 'cruiser', 'launch', 'liner', 'tallship', 'paddle', 'catamaran'].includes(m)
    ? std('#ffffff', 0.8, 0, { map: plankTex() })
    : std(paint.deck === '#a9845a' ? (pr.steel ? '#6f7a5e' : '#d8d4c8') : paint.deck, 0.85, 0.15, { map: steelDeckTex() });

  // ---------- hull ----------
  const hullOpts = {
    steel: pr.steel, rust: pr.rust && !paint._clean,
    sheerStripe: pr.sheerStripe || (m === 'liner' ? '#e9e5d8' : null), sheerY: F * 0.9,
  };
  if (m === 'liner') { hullOpts.upper = '#f2f0ea'; hullOpts.upperY = F + sheerF * 0.3 - 2.6; hullOpts.windows = [{ y: F * 0.62, sp: 3.2, s: 0.35, round: true, u0: .08, u1: .9 }, { y: F * 0.4, sp: 3.2, s: 0.35, round: true, u0: .1, u1: .88 }]; }
  if (m === 'cruise') hullOpts.windows = [{ y: F * 0.55, sp: 3.4, s: 0.6, w: 1.6, u0: .12, u1: .86 }, { y: F * 0.3, sp: 3.4, s: 0.35, round: true, u0: .15, u1: .82 }];
  if (m === 'ferry' || m === 'expedition') hullOpts.windows = [{ y: F * 0.55, sp: 3.0, s: 0.45, w: 1.4, u0: .15, u1: .82 }];
  if (m === 'tramp' || m === 'tallship') hullOpts.windows = m === 'tallship' ? [{ y: F * 0.55, sp: 3.5, s: 0.32, w: 0.7, u0: .15, u1: .85 }] : null;
  if (m === 'tallship') { hullOpts.sheerStripe = '#e8e2cf'; hullOpts.sheerY = F * 0.55; }
  if (m === 'patrol') hullOpts.bootCol = '#111';
  const hparams = { L, B, D, F, sec: pr.sec, run: pr.run, ent: pr.ent, transom: pr.transom, bowP: pr.bowP, sheerF, sheerA, rake: pr.rake, overhang: pr.overhang, flare: pr.flare, bulb: pr.bulb && L > 90, deadrise: pr.deadrise, bulwark, cut: pr.cut, forefoot: pr.forefoot, bowFull: pr.bowFull, bilge: pr.bilge, deckDrop: pr.open ? F * 0.62 : 0 };
  const makeHull = (Bh, xOff, opts = {}) => {
    const geo = hullGeometry(Object.assign({}, hparams, { B: Bh }, opts));
    const tex = hullTexture(paint, geo.H, D, L, Object.assign({}, hullOpts, { name: opts.noName ? null : name, topAt: geo.topAt }));
    const hm = new THREE.MeshStandardMaterial({ map: tex, roughness: pr.steel ? 0.55 : 0.32, metalness: pr.steel ? 0.25 : 0.05, side: THREE.DoubleSide });
    const h = new THREE.Mesh(geo.hull, hm); h.position.x = xOff; root.add(h);
    const cap = new THREE.Mesh(geo.cap, std(pr.wood || small ? '#8a5a32' : (pr.steel ? paint.hull : '#ecebe6'), pr.wood || small ? 0.45 : 0.5, 0.1)); cap.position.x = xOff; root.add(cap);
    const dk = new THREE.Mesh(geo.deck, pr.open ? std(paint.deck === '#a9845a' ? '#e4e0d6' : paint.deck, .8, 0, { side: THREE.DoubleSide }) : deckMat); dk.position.x = xOff; root.add(dk);
    return geo;
  };
  let geo;
  if (pr.cat) {
    const hb = m === 'fastcat' ? B * 0.18 : B * 0.22;
    geo = makeHull(hb * 2, -B / 2 + hb); makeHull(hb * 2, B / 2 - hb);
    const bdH = m === 'fastcat' ? F * 0.6 : F * 0.45;
    const bd = new THREE.Mesh(new THREE.BoxGeometry(B - hb, bdH, L * (m === 'fastcat' ? 0.86 : 0.7)), std(paint.hull, .35, .1));
    bd.position.set(0, F + 0.02 - bdH / 2 + 0.01, L * (m === 'fastcat' ? 0.05 : 0.1)); root.add(bd);
    if (m === 'fastcat') { const cb = new THREE.Mesh(new THREE.ConeGeometry(B * 0.12, L * 0.18, 4), std(paint.hull, .35, .1)); cb.rotation.x = -Math.PI / 2; cb.rotation.y = Math.PI / 4; cb.scale.set(1, 1, 0.6); cb.position.set(0, F * 0.6, -L * 0.42); root.add(cb); }
  } else geo = makeHull(B, 0);
  // waterline footprint (for masking the ocean inside the hull) and green-water sheet on the foredeck
  {
    const NF = 48, foot = new Float32Array(NF);
    for (let i = 0; i < NF; i++) { const u = i / (NF - 1), yy = Math.min(0.35, geo.deckY(u) * 0.4); foot[i] = Math.max(0, geo.xAt(u, yy) - Math.max(0.01, B * 0.004)); }
    ud.foot = foot; ud.footCx = pr.cat ? B / 2 - (m === 'fastcat' ? B * 0.18 : B * 0.22) : 0;
    ud.bowTop = geo.topAt(0.95);
  }
  if (pr.bulb && L > 90) { const bulb = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), std(paint.bottom, .6, .1)); bulb.scale.set(B * 0.13, D * 0.3, L * 0.05); bulb.position.set(0, -D * 0.62, -L / 2 + L * 0.005); root.add(bulb); }
  // keel / rudder / props
  if (pr.keel === 'fin') {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12 + L * 0.005, D * 0.75, L * 0.13), std(paint.bottom, .5, .2)); fin.position.set(0, -D * 0.55, -L * 0.02); root.add(fin);
    const bulbK = new THREE.Mesh(new THREE.CapsuleGeometry(L * 0.017, L * 0.1, 6, 10), std('#2b2b2b', .5, .6)); bulbK.rotation.x = Math.PI / 2; bulbK.position.set(0, -D * 0.95, -L * 0.0); root.add(bulbK);
    const rud = new THREE.Mesh(new THREE.BoxGeometry(0.06 + L * 0.003, D * 0.6, L * 0.06), std(paint.bottom, .5, .2)); rud.position.set(0, -D * 0.45, L * 0.36); root.add(rud);
  } else if (L > 8 && !pr.cat && m !== 'hydrofoil' && !['rib', 'console', 'skiff', 'jetski', 'speedboat', 'kayak', 'rowboat', 'dinghy'].includes(m)) {
    const rud = new THREE.Mesh(new THREE.BoxGeometry(0.1 + L * 0.002, D * 0.7, L * 0.035), std(paint.bottom, .6, .2)); rud.position.set(0, -D * 0.55, L * 0.47); root.add(rud);
    const prop = new THREE.Mesh(new THREE.CylinderGeometry(D * 0.32, D * 0.32, L * 0.006 + 0.1, 5), std('#b08d57', .3, .9)); prop.rotation.x = Math.PI / 2; prop.position.set(0, -D * 0.55, L * 0.44); root.add(prop); ud.props.push(prop);
  }

  const deckAt = z => geo.deckY(clamp(0.5 - z / L, 0, 1));
  const halfAt = z => { const u = clamp(0.5 - z / L, 0, 1); return geo.xAt(u, geo.deckY(u)); };
  const add = (mesh, x, y, z) => { mesh.position.set(x, y, z); root.add(mesh); return mesh; };
  const box = (w, h, d, mat, x, y, z) => add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat), x, y + h / 2, z);
  const cyl = (rt, rb, h, mat, x, y, z, seg = 16) => add(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat), x, y + h / 2, z);
  const D0 = deckAt(0);
  const mainDeckY = D0 + 0; // top of deck plating at midships

  // ---------- generic parts ----------
  // facade block: multi-material box with metre-scaled UVs. kind: cabin|porthole|band|bridge|balcony|promenade|yacht|blank
  const block = (w, h, d, x, y, z, kind = 'cabin', opts = {}) => {
    const geoB = new THREE.BoxGeometry(w, h, d);
    const bay = opts.bay ?? 2.4;
    boxUV(geoB, w, h, d, bay * 8, h);
    const side = facadeMat(opts.sideKind || kind, opts.col || superCol), front = opts.frontKind ? facadeMat(opts.frontKind, opts.col || superCol) : side;
    const top = std(opts.topCol || '#c9c9c4', 0.8, 0.1, { map: steelDeckTex() });
    const mesh = new THREE.Mesh(geoB, [side, side, top, std(opts.col || superCol, .5, .1), front, front]);
    return add(mesh, x, y + h / 2, z);
  };
  const slab = (w, d, x, y, z, col = superCol, t = 0.25) => box(w, t, d, std(col, .5, .1), x, y - t, z);
  const railMat = new THREE.MeshStandardMaterial({ map: railTex(), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.4, metalness: 0.5 });
  const rail = (pts, y0, h = 1.1) => { // pts: [[x,z],...] polyline at height y0
    const P = [], U = [], I = []; let acc = 0;
    pts.forEach(([x, z], i) => { if (i) acc += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]); const yy = typeof y0 === 'function' ? y0(z) : y0; P.push(x, yy, z, x, yy + h, z); U.push(acc / 1.6, 0, acc / 1.6, 1); if (i) { const a = (i - 1) * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
    const mm = new THREE.Mesh(g, railMat); mm.userData.noMerge = true; root.add(mm); return mm;
  };
  const rectRail = (w, d, x, y, z, h = 1.1) => rail([[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2], [x - w / 2, z - d / 2]], y, h);
  const deckEdgeRail = (z0, z1, h = 1.0, inset = 0.05) => { for (const s of [-1, 1]) { const pts = []; for (let k = 0; k <= 30; k++) { const z = z0 + (z1 - z0) * k / 30; pts.push([s * (halfAt(z) - inset), z]); } rail(pts, z => deckAt(z) + bulwark, h); } };
  // superstructure stack: levels of facade blocks with deck overhangs and railings
  const house = (zF, zA, levels, lh, wFrac, o = {}) => {
    let y = (o.y0 ?? deckAt((zF + zA) / 2));
    let zf = zF, za = zA, w = o.w0 ?? B * wFrac;
    let topY = y;
    for (let i = 0; i < levels; i++) {
      const isBridge = i === levels - 1 && o.bridge !== false;
      const len = Math.max(1, za - zf);
      const kind = isBridge ? (o.bridgeKind || 'bridge') : (typeof o.kind === 'function' ? o.kind(i) : (o.kind || 'cabin'));
      block(w, lh, len, 0, y, (zf + za) / 2, kind, { frontKind: isBridge ? 'bridge' : (o.frontKind || null), bay: o.bay, col: o.col });
      if (o.decks !== false) slab(w + (o.overhang ?? 0.5), len + (o.overhang ?? 0.5), 0, y + lh + 0.25, (zf + za) / 2, o.col || superCol, 0.25);
      if (isBridge) { ud.bridgeY = y + lh * 0.55; ud.bridgeZ = zf + 0.6; if (o.wings) { slab(o.wings, Math.min(4, len * 0.4), 0, y + 0.2, zf + Math.min(2, len * 0.2), o.col || superCol, 0.35); block(o.wings, lh * 0.9, Math.min(3, len * 0.3), 0, y + 0.1, zf + Math.min(1.5, len * 0.15), 'bridge', { col: o.col }).scale.x = 1; } }
      y += lh + (o.decks !== false ? 0.25 : 0);
      topY = y;
      const sb = o.setback ?? 0.08;
      zf += len * sb * (o.fwdSet ?? 1); za -= len * sb * (o.aftSet ?? 0.5);
      w *= o.narrow ?? 0.98;
    }
    if (o.topRail !== false && L > 12) rectRail(w + 0.3, Math.max(1, za - zf), 0, topY, (zf + za) / 2, 1.0);
    return { top: topY, zf, za, w };
  };
  const funnel = (z, h, rr, o = {}) => {
    const y0 = o.y0 ?? deckAt(z);
    const g = new THREE.Group(); g.position.set(o.x || 0, y0, z); root.add(g);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.85, rr, h, 24), std(o.col || paint.funnel, .45, .2)); body.scale.z = o.oval ?? 1.6; body.position.y = h / 2; g.add(body);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.87, rr * 0.87, h * 0.14, 24), std(o.capCol || '#111111', .7, .2)); top.scale.z = o.oval ?? 1.6; top.position.y = h * 0.93; g.add(top);
    if (o.band) { const b = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.9, rr * 0.92, h * 0.18, 24), std(o.band, .45, .2)); b.scale.z = o.oval ?? 1.6; b.position.y = h * 0.62; g.add(b); }
    for (const px of [-rr * 0.35, rr * 0.35]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.12, rr * 0.12, h * 0.25, 10), dark); p.position.set(px, h * 1.05, 0); g.add(p); }
    g.rotation.x = o.rake ?? 0.12;
    return g;
  };
  const mast = (z, h, rad = 0.04 * Math.sqrt(L), y0 = null, col = '#e0e0e0') => cyl(rad * 0.6, rad, h, std(col, .4, .5), 0, y0 ?? deckAt(z), z, 10);
  const radarMast = (z, y0, h, o = {}) => {
    const w = Math.min(B * 0.5, 2 + L * 0.02);
    for (const s of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18 + L * 0.0015, h, 0.18 + L * 0.0015), std(o.col || '#e8e8e8', .45, .4)); leg.rotation.z = s * 0.18; add(leg, s * w * 0.35, y0 + h / 2, z); }
    box(w * 0.95, 0.25, 0.8, std(o.col || '#e8e8e8', .45, .4), 0, y0 + h * 0.75, z);
    box(w * 0.5, 0.2, 0.7, std(o.col || '#e8e8e8', .45, .4), 0, y0 + h, z);
    const nR = L > 60 ? 2 : 1;
    for (let k = 0; k < nR; k++) {
      const rg = new THREE.Group(); rg.position.set((k - (nR - 1) / 2) * w * 0.5, y0 + h * 0.75 + 0.35 + k * 0.5, z); root.add(rg);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(Math.min(6, 1 + L * 0.02), 0.25, 0.3), std('#f0f0f0', .4, .2)); bar.position.y = 0.3; rg.add(bar);
      cylG(rg, 0.2, 0.25, 0.35, dark, 0, 0, 0);
      ud.radars.push(rg);
    }
    if (o.dome) { const dm = new THREE.Mesh(new THREE.SphereGeometry(Math.min(1.5, 0.4 + L * 0.006), 14, 10), white); add(dm, 0, y0 + h + 0.8, z); }
    const top = mast(z, Math.min(8, 1 + L * 0.03), 0.08, y0 + h);
    ud.lights.push(lightBall('#ffffff', 0, y0 + h + Math.min(8, 1 + L * 0.03), z));
    return y0 + h;
  };
  const cylG = (grp, rt, rb, h, mat, x, y, z) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 12), mat); c.position.set(x, y + h / 2, z); grp.add(c); return c; };
  const lightBall = (c, x, y, z) => { const mm = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.06, L * 0.0025), 8, 6), new THREE.MeshBasicMaterial({ color: c })); mm.userData.noMerge = true; add(mm, x, y, z); return mm; };
  const navLights = (y, z) => { ud.lights.push(lightBall('#ff2020', -halfAt(z) * 0.95, y, z), lightBall('#20ff40', halfAt(z) * 0.95, y, z), lightBall('#ffffff', 0, deckAt(L / 2) + 1, L / 2)); };
  const lifeboat = (x, y, z, len, col = ORANGE, side = 1) => {
    const g = new THREE.Group(); g.position.set(x, y, z); root.add(g);
    const hullLB = new THREE.Mesh(new THREE.CapsuleGeometry(len * 0.17, len * 0.66, 6, 12), std('#f2f2f0', .45, .1)); hullLB.rotation.x = Math.PI / 2; hullLB.scale.set(1, 1, 0.75); g.add(hullLB);
    const canopy = new THREE.Mesh(new THREE.CapsuleGeometry(len * 0.15, len * 0.6, 6, 12), std(col, .5, .1)); canopy.rotation.x = Math.PI / 2; canopy.position.y = len * 0.08; canopy.scale.set(0.95, 1, 0.8); g.add(canopy);
    for (const dz of [-len * 0.35, len * 0.35]) { const dv = new THREE.Mesh(new THREE.BoxGeometry(0.2, len * 0.35, 0.2), steel); dv.position.set(-side * len * 0.15, len * 0.2, dz); dv.rotation.z = side * 0.4; g.add(dv); }
    return g;
  };
  const lifeboats = (z0, z1, y, n, len, col = ORANGE, inset = 0.1) => { for (let i = 0; i < n; i++) { const z = z0 + (z1 - z0) * (i + .5) / n; for (const s of [-1, 1]) lifeboat(s * (halfAt(z) - inset - len * 0.17), y, z, len, col, s); } };
  const raft = (x, y, z) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 1.2, 12), white); c.rotation.z = Math.PI / 2; add(c, x, y + 0.35, z); };
  const crane = (z, h, side = 0, col = '#d6b02a', yaw = 0) => {
    const y0 = deckAt(z);
    const g = new THREE.Group(); g.position.set(side * B * 0.28, y0, z); root.add(g);
    const cm = std(col, .5, .35);
    cylG(g, h * 0.07, h * 0.08, h * 0.35, cm, 0, 0, 0);
    const house = new THREE.Mesh(new THREE.BoxGeometry(h * 0.16, h * 0.12, h * 0.16), cm); house.position.set(0, h * 0.41, 0); g.add(house);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(h * 0.06, h * 0.06, h * 0.06), std(GLASS, .1, .5)); cab.position.set(h * 0.08, h * 0.44, -h * 0.07); g.add(cab);
    const jib = new THREE.Mesh(new THREE.BoxGeometry(h * 0.05, h * 0.05, h * 1.05), cm); jib.position.set(0, h * 0.62, -h * 0.42); jib.rotation.x = 0.45; g.add(jib);
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, h * 0.55, 4), dark); wire.position.set(0, h * 0.62, -h * 0.85); g.add(wire);
    g.rotation.y = yaw;
    return g;
  };
  const hatches = (z0, z1, n, wFrac = 0.78, h = 1.6, col = paint.stripe === '#c43b2b' ? '#8f2f23' : '#5d6670') => {
    const len = (z1 - z0) / n;
    for (let i = 0; i < n; i++) {
      const z = z0 + len * (i + 0.5);
      box(B * wFrac, h, len * 0.82, std(col, .6, .3), 0, deckAt(z), z);
      for (let k = -2; k <= 2; k++) box(B * wFrac * 1.002, 0.15, 0.25, std(col, .6, .3), 0, deckAt(z) + h, z + k * len * 0.18);
      box(B * 0.02, h * 0.3, len * 0.82, std(col, .6, .3), 0, deckAt(z) + h, z);
    }
  };
  const containerStacks = (z0, z1, tiers, hatchH = 1.4, lashing = true) => {
    const cl = 12.19, cw = 2.44, ch = 2.59, gap = 0.9;
    const bays = Math.floor((z1 - z0) / (cl + gap));
    if (bays < 1) return;
    const colors = ['#b5352b', '#2b5fa6', '#2f7d4a', '#d68a1f', '#6e6e6e', '#8a2f6e', '#0f7c84', '#c2b23a', '#e9e9e9', '#5b3d2a', '#1f3b70', '#a1a1a1', '#c25a1f'];
    const list = [];
    for (let b = 0; b < bays; b++) {
      const z = z0 + b * (cl + gap) + cl / 2;
      const hb = halfAt(z) * 0.96, rows = Math.max(1, Math.floor(hb * 2 / cw));
      const y0 = deckAt(z) + hatchH;
      box(rows * cw + 0.4, hatchH, cl + 0.3, std('#56606a', .6, .3), 0, deckAt(z), z);
      const tierBase = Math.max(1, tiers - (b === 0 ? 3 : b === 1 ? 1 : 0));
      for (let rr = 0; rr < rows; rr++) {
        const tt = Math.max(1, tierBase - (r() < 0.25 ? Math.floor(r() * 3) : 0) - (rr === 0 || rr === rows - 1 ? (r() < .5 ? 1 : 0) : 0));
        for (let t = 0; t < tt; t++) list.push([(rr - (rows - 1) / 2) * cw, y0 + ch / 2 + t * ch, z]);
      }
      if (lashing && b > 0) { // lashing bridge between bays
        const zl = z - cl / 2 - gap / 2;
        box(rows * cw + 0.4, ch * 2.2, 0.35, std('#9aa3a8', .5, .5), 0, deckAt(zl) + hatchH, zl);
        rail([[-rows * cw / 2, zl], [rows * cw / 2, zl]], deckAt(zl) + hatchH + ch * 2.2, 1.0);
      }
    }
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(cw * 0.98, ch * 0.98, cl * 0.99), std('#ffffff', .55, .35, { map: containerTex() }), list.length);
    const m4 = new THREE.Matrix4();
    list.forEach(([x, y, z], i) => { m4.makeTranslation(x, y, z); im.setMatrixAt(i, m4); im.setColorAt(i, new THREE.Color(colors[Math.floor(r() * colors.length)])); });
    im.userData.noMerge = true; root.add(im);
  };
  const forecastle = (len, h, col = paint.hull) => { // raised fo'c'sle deck following the hull outline, with mooring gear
    const zb = -L / 2 + geo.rakeZ(1, deckAt(-L / 2)) * 0, z1 = -L / 2 + len, N = 24, P = [], I = [];
    const pt = k => { const z = zb + (z1 - zb) * k / N; const u = clamp(0.5 - z / L, 0, 1); const y0 = deckAt(z) - 0.05; return { z: z + geo.rakeZ(u, y0 + h) * 0, hw: Math.max(0.02, halfAt(z) - 0.01), y0, y1: deckAt(z) + h }; };
    const S = []; for (let k = 0; k <= N; k++) S.push(pt(k));
    // top, two sides, aft bulkhead
    for (const q of S) P.push(-q.hw, q.y1, q.z, q.hw, q.y1, q.z, -q.hw, q.y0, q.z, q.hw, q.y0, q.z);
    for (let k = 0; k < N; k++) { const a = k * 4, b = a + 4; I.push(a, a + 1, b, a + 1, b + 1, b); I.push(a, b, a + 2, b, b + 2, a + 2); I.push(a + 1, a + 3, b + 1, a + 3, b + 3, b + 1); }
    const e = N * 4; I.push(e, e + 2, e + 1, e + 1, e + 2, e + 3);
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); fg.setIndex(I);
    const fgN = fg.toNonIndexed(); fgN.computeVertexNormals();
    const uvs = new Float32Array(fgN.attributes.position.count * 2); fgN.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    const fm = new THREE.Mesh(fgN, std(col, .5, .2)); fm.userData.noMerge = true; root.add(fm);
    const z = (zb + z1) / 2, w = halfAt(z) * 2;
    for (const s of [-1, 1]) { cyl(0.4 + L * 0.002, 0.4 + L * 0.002, 0.8, steel, s * w * 0.22, deckAt(z) + h, z); }
    box(Math.min(B * 0.5, halfAt(z1 - len * 0.15) * 1.6), 0.3, 1.2, std('#c5c08a', .7, .2), 0, deckAt(z1) + h, z1 - len * 0.15); // breakwater
    ud.fc = { z1, h };
    return deckAt(z) + h;
  };
  const bitts = (z) => { for (const s of [-1, 1]) { cyl(0.12 + L * 0.0015, 0.12 + L * 0.0015, 0.5 + L * 0.002, dark, s * halfAt(z) * 0.75, deckAt(z), z); } };
  const ensign = (z, y, col = '#c8102e') => { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.9 + L * 0.006, 0.6 + L * 0.004), std(col, .8, 0, { side: THREE.DoubleSide })); f.rotation.y = Math.PI / 2; add(f, 0, y, z + 0.5 + L * 0.003); mast(z, 1.5 + L * 0.01, 0.03, y - 1 - L * 0.006, '#cccccc'); };
  // a posed human standing/sitting on floor level y; opts: pose, role, face ('fwd' | 'aft' | angle)
  const person = (x, y, z, opts = {}) => {
    const h = makeHuman(Object.assign({ rng: r }, opts));
    h.position.set(x, y, z); h.rotation.y = opts.face === 'aft' ? Math.PI : typeof opts.face === 'number' ? opts.face : 0;
    root.add(h); return h;
  };
  const outboard = (x, z, size = 1, col = '#e9e9e9') => {
    const s = size * (0.75 + L * 0.03);
    const g = new THREE.Group(); g.position.set(x, F * 0.7, z); root.add(g);
    const cowl = new THREE.Mesh(new THREE.CapsuleGeometry(0.22 * s, 0.35 * s, 6, 10), std(col, .3, .4)); cowl.position.set(0, 0.25 * s, 0.15 * s); g.add(cowl);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.12 * s, 1.0 * s, 0.22 * s), std('#2a2a2a', .5, .4)); shaft.position.set(0, -0.45 * s, 0.12 * s); g.add(shaft);
    const lower = new THREE.Mesh(new THREE.CapsuleGeometry(0.08 * s, 0.35 * s, 4, 8), std('#2a2a2a', .5, .4)); lower.rotation.x = Math.PI / 2; lower.position.set(0, -0.95 * s, 0.1 * s); g.add(lower);
    const prop = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * s, 0.2 * s, 0.05, 3), std('#777', .3, .8)); prop.rotation.x = Math.PI / 2; prop.position.set(0, -0.95 * s, 0.32 * s); g.add(prop); ud.props.push(prop);
  };
  const windscreen = (w, h, x, y, z, tilt = 0.55) => { const ws = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.04), new THREE.MeshStandardMaterial({ color: '#25343f', roughness: .05, metalness: .6, transparent: true, opacity: .6 })); ws.rotation.x = -tilt; ws.userData.noMerge = true; return add(ws, x, y + h / 2, z); };
  const seat = (w, x, y, z, col = '#e9e4d8') => { box(w, 0.35, 0.55, std(col, .7, 0), x, y, z); box(w, 0.5, 0.12, std(col, .7, 0), x, y + 0.35, z + 0.25); };
  // sails
  const sailMat = std(paint.sail || '#f6f3ea', .9, 0, { side: THREE.DoubleSide });
  const triSail = (p1, p2, p3, camber = 0.08) => {
    const g = new THREE.BufferGeometry();
    const N = 10, pts = [], idx = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N - i; j++) {
      const a = i / N, b = j / N, c = 1 - a - b;
      const v = new THREE.Vector3().addScaledVector(p1, c).addScaledVector(p2, a).addScaledVector(p3, b);
      v.x += Math.sin(Math.PI * b * 0.9 + 0.1) * (1 - a) * camber * p1.distanceTo(p3);
      pts.push(v.x, v.y, v.z);
    }
    let k = 0; const row = [];
    for (let i = 0; i <= N; i++) { row.push(k); k += N - i + 1; }
    for (let i = 0; i < N; i++) for (let j = 0; j < N - i; j++) { const a = row[i] + j, b = row[i + 1] + j; idx.push(a, b, a + 1); if (j < N - i - 1) idx.push(a + 1, b, b + 1); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setIndex(idx); g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, sailMat); mesh.userData.noMerge = true; return mesh;
  };
  const wireMat = new THREE.LineBasicMaterial({ color: '#2a2a2a', transparent: true, opacity: 0.7 });
  const wires = (segs) => { const g = new THREE.BufferGeometry(); const P2 = []; for (const [a, b] of segs) P2.push(...a, ...b); g.setAttribute('position', new THREE.Float32BufferAttribute(P2, 3)); const l = new THREE.LineSegments(g, wireMat); l.userData.noMerge = true; root.add(l); return l; };
  const sloopRig = (zMast, h, boomLen, jib = true) => {
    const y0 = deckAt(zMast);
    mast(zMast, h, 0.05 + L * 0.005, null, '#c9c9c9');
    // spreaders + standing rigging
    const sw = halfAt(zMast) * 0.9;
    for (const f of [0.38, 0.68]) box(sw * 2 * (1 - f * 0.35), 0.05, 0.08, std('#c9c9c9', .4, .6), 0, y0 + h * f, zMast);
    const stem = -L / 2 - (pr.rake || 0) * L + 0.2, top = [0, y0 + h, zMast];
    wires([[top, [0, deckAt(-L / 2) + 0.2, stem]], [top, [0, deckAt(L / 2) + 0.2, L / 2]], [top, [-sw, deckAt(zMast + 0.5) + 0.1, zMast + 0.5]], [top, [sw, deckAt(zMast + 0.5) + 0.1, zMast + 0.5]], [[0, y0 + h * 0.68, zMast], [-sw, deckAt(zMast) + 0.1, zMast]], [[0, y0 + h * 0.68, zMast], [sw, deckAt(zMast) + 0.1, zMast]]]);
    const boom = new THREE.Group(); boom.position.set(0, y0 + h * 0.1, zMast); root.add(boom);
    const bm = new THREE.Mesh(new THREE.CylinderGeometry(0.04 + L * .003, 0.04 + L * .003, boomLen, 8), std('#c9c9c9', .4, .6)); bm.rotation.x = Math.PI / 2; bm.position.z = boomLen / 2; bm.userData.noMerge = true; boom.add(bm);
    const ms = triSail(new THREE.Vector3(0, 0.05, 0.08), new THREE.Vector3(0, h * 0.88, 0.08), new THREE.Vector3(0, 0.08, boomLen), 0.07);
    boom.add(ms); ud.sails.push(ms); ud.boom = boom;
    if (jib) {
      const js = new THREE.Group(); js.position.set(0, 0, 0); root.add(js);
      const jsail = triSail(new THREE.Vector3(0, deckAt(-L / 2) + 0.5, stem + 0.3), new THREE.Vector3(0, y0 + h * 0.82, zMast - 0.25), new THREE.Vector3(0, deckAt(zMast) + 0.6, zMast + (zMast - stem) * 0.15), 0.09);
      js.add(jsail); ud.sails.push(jsail); ud.jib = js;
    }
  };
  const squareRig = (zs, h) => {
    const yards = [];
    zs.forEach((z, mi) => {
      const isMizzen = mi === zs.length - 1 && zs.length === 3;
      const hh = h * (mi === 0 ? 0.94 : isMizzen ? 0.82 : 1);
      mast(z, hh, 0.22 + L * .003, null, '#6b4a2b');
      // tops & crosstrees
      for (const f of [0.42, 0.72]) box(B * 0.35, 0.25, B * 0.18, std(WOOD, .8, 0), 0, deckAt(z) + hh * f, z);
      const sw = halfAt(z);
      wires([[[0, deckAt(z) + hh, z], [-sw, deckAt(z) + 1, z + 1.5]], [[0, deckAt(z) + hh, z], [sw, deckAt(z) + 1, z + 1.5]], [[0, deckAt(z) + hh * 0.72, z], [-sw, deckAt(z) + 1, z + 3]], [[0, deckAt(z) + hh * 0.72, z], [sw, deckAt(z) + 1, z + 3]], [[0, deckAt(z) + hh, z], [0, deckAt(z) + 1, z - L * 0.18]]]);
      if (isMizzen) { // spanker (gaff sail)
        const sp = triSail(new THREE.Vector3(0, deckAt(z) + 2, z + 0.4), new THREE.Vector3(0, deckAt(z) + hh * 0.7, z + 0.4), new THREE.Vector3(0, deckAt(z) + 2.5, z + L * 0.18), 0.05);
        root.add(sp); ud.sails.push(sp); return;
      }
      for (let k = 0; k < 5; k++) {
        const y = deckAt(z) + hh * (0.28 + k * 0.15), w = B * (1.75 - k * 0.24), sh = hh * 0.135;
        const yard = new THREE.Group(); yard.position.set(0, y, z); root.add(yard);
        const sail = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.96, sh, 8, 3), sailMat);
        const pa = sail.geometry.attributes.position; for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), yy = pa.getY(i); pa.setZ(i, -(1 - (x / (w / 2)) ** 2) * sh * 0.22 * (0.6 + 0.4 * (0.5 - yy / sh))); pa.setX(i, x * (1 + (0.5 - (yy / sh + 0.5)) * 0.08)); }
        sail.geometry.computeVertexNormals(); sail.userData.noMerge = true;
        sail.position.y = -sh / 2 - 0.15; yard.add(sail); ud.sails.push(sail); yards.push(yard);
        const yb = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, w, 6), std('#3b2a1a', .8, 0)); yb.rotation.z = Math.PI / 2; yb.userData.noMerge = true; yard.add(yb);
      }
    });
    ud.yards = yards;
    const bsLen = L * 0.2;
    const bs = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.35, bsLen, 8), std('#6b4a2b', .8, 0)); bs.rotation.x = Math.PI / 2 - 0.22; add(bs, 0, deckAt(-L / 2) + 1.2 + bsLen * 0.1, -L / 2 - bsLen * 0.4);
    const tip = new THREE.Vector3(0, deckAt(-L / 2) + 1.2 + bsLen * 0.22, -L / 2 - bsLen * 0.85);
    for (let k = 0; k < 3; k++) {
      const js = triSail(tip.clone().add(new THREE.Vector3(0, -0.3, k * bsLen * 0.22)), new THREE.Vector3(0, deckAt(zs[0]) + h * (0.85 - k * 0.12), zs[0] - 0.5), new THREE.Vector3(0, deckAt(-L / 2) + 2 + k, -L / 2 + k * 2 + 2), 0.05);
      root.add(js); ud.sails.push(js);
    }
    wires([[[tip.x, tip.y, tip.z], [0, deckAt(zs[0]) + h * 0.94, zs[0]]]]);
  };

  // ======================================================================================
  // per-class assemblies
  const Fd = deckAt(0);
  const sternZ = L / 2, bowZ = -L / 2;
  switch (m) {
    case 'rowboat': {
      for (let i = 0; i < 3; i++) box(halfAt(-L * 0.25 + i * L * 0.25) * 1.9, 0.05, 0.25, std(WOOD, .8, 0), 0, Fd + 0.15, -L * 0.25 + i * L * 0.25);
      for (const s of [-1, 1]) { const o = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, L * 0.75, 6), std(WOOD, .8, 0)); o.rotation.z = Math.PI / 2 - s * 0.25; o.rotation.y = s * 0.2; o.userData.noMerge = true; add(o, s * B * 0.7, Fd + 0.35, 0); ud.oars.push(o); }
      person(0, Fd - 0.2, 0.1, { pose: 'row', role: 'casual', face: 'aft', top: '#2b5aa6' }); ud.bridgeY = Fd + 1.2; ud.bridgeZ = 0.2;
      break;
    }
    case 'kayak': {
      const ck = new THREE.Mesh(new THREE.CylinderGeometry(B * 0.3, B * 0.3, 0.05, 16), std('#111', .8, 0)); ck.scale.z = 2.2; add(ck, 0, F + 0.02, 0.1);
      const pdl = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.2, 6), std('#333', .5, .3)); pdl.rotation.z = Math.PI / 2; pdl.userData.noMerge = true; add(pdl, 0, F + 0.45, -0.2); ud.oars.push(pdl);
      for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.38, 0.18), std(paint.stripe, .5, .1)); b.userData.noMerge = true; pdl.add(b); b.position.y = s * 1.1; b.rotation.z = Math.PI / 2; }
      person(0, F - 0.17, 0.12, { pose: 'paddle', role: 'kayaker' }); box(0.4, 0.06, 0.3, std('#ffcf2e', .6, 0), 0, F + 0.45, 0.1);
      wires([[[-B * 0.3, F + 0.02, -L * 0.3], [B * 0.3, F + 0.02, -L * 0.15]], [[B * 0.3, F + 0.02, -L * 0.3], [-B * 0.3, F + 0.02, -L * 0.15]]]);
      ud.bridgeY = F + 0.9; ud.bridgeZ = 0.1;
      break;
    }
    case 'dinghy': {
      sloopRig(-L * 0.15, L * 1.25, L * 0.52, L > 4.5);
      const cb = new THREE.Mesh(new THREE.BoxGeometry(0.04, D * 2.2, L * 0.12), std('#e9e9e9', .4, .2)); add(cb, 0, -D * 1.2, -L * 0.05);
      const rud = new THREE.Mesh(new THREE.BoxGeometry(0.04, D * 2, L * 0.07), std('#e9e9e9', .4, .2)); add(rud, 0, -D * 0.8, L * 0.5);
      person(B * 0.3, Fd - 0.31, L * 0.18, { pose: 'sit', role: 'sailor', outfit: { vest: '#f0c020' }, face: -0.5 }); ud.bridgeY = Fd + 1.0; ud.bridgeZ = L * 0.2;
      break;
    }
    case 'skiff': case 'console': case 'rib': case 'speedboat': {
      if (m === 'rib') for (const s of [-1, 1]) {
        const pts = []; for (let k = 0; k <= 24; k++) { const u = k / 24, z = sternZ + 0.3 - u * (L + 0.3); pts.push(new THREE.Vector3(s * (halfAt(z) + F * 0.2), F * 0.85 + sstep(0.6, 1, u) * F * 0.5, z)); }
        const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, F * 0.42, 12, false), std('#3a3d42', .85, 0)); root.add(tube);
      }
      const cz = m === 'speedboat' ? -L * 0.06 : m === 'skiff' ? L * 0.2 : -L * 0.02;
      if (m === 'skiff') {
        for (let i = 0; i < 3; i++) { const z = -L * 0.25 + i * L * 0.22; box(halfAt(z) * 1.9, 0.06, 0.35, std('#e5e1d6', .7, 0), 0, Fd + 0.35, z); }
        person(0.2, Fd - 0.05, L * 0.36, { pose: 'sit', role: 'casual', top: '#3c6e3c', outfit: { cap: '#c9b48a' } });
        ud.bridgeY = Fd + 1.3; ud.bridgeZ = L * 0.3;
      } else {
        const cw = m === 'speedboat' ? B * 0.86 : B * 0.36;
        box(cw, F * 0.85, L * 0.12, std(m === 'speedboat' ? paint.hull : superCol, .35, .1), 0, Fd, cz);
        box(cw * 0.6, 0.05, L * 0.06, std('#1a1a1a', .4, .3), 0, Fd + F * 0.85, cz - L * 0.02);
        windscreen(cw * 1.02, F * 0.55, 0, Fd + F * 0.82, cz - L * 0.06, 0.6);
        if (m === 'speedboat') { seat(B * 0.32, -B * 0.2, Fd, cz + L * 0.12, '#f3efe6'); seat(B * 0.32, B * 0.2, Fd, cz + L * 0.12, '#f3efe6'); box(B * 0.75, 0.4, L * 0.1, std('#f3efe6', .7, 0), 0, Fd, L * 0.34); box(B * 0.6, 0.3, L * 0.12, std('#f3efe6', .7, 0), 0, Fd, -L * 0.3); }
        else { seat(B * 0.5, 0, Fd, cz + L * 0.13, '#f3efe6'); box(B * 0.55, 0.35, L * 0.1, std('#f3efe6', .7, 0), 0, Fd, -L * 0.33); }
        if (m === 'console' && L > 7.5) { // T-top
          for (const s of [-1, 1]) for (const dz of [-0.4, 0.6]) cyl(0.03, 0.03, 2.0, steel, s * B * 0.2, Fd, cz + dz);
          box(B * 0.52, 0.08, L * 0.2, std(superCol, .5, .1), 0, Fd + 2.0, cz + 0.1);
          if (L > 9) { const rd = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.2, 14), white); add(rd, 0, Fd + 2.2, cz); }
        }
        if (m === 'rib') { for (const s of [-1, 1]) { const arch = new THREE.Mesh(new THREE.TorusGeometry(B * 0.3, 0.04, 6, 16, Math.PI), steel); add(arch, 0, Fd + 0.4, L * 0.32); } }
        person(0, Fd + 0.02, cz + L * 0.1, { pose: 'helm', role: 'skipper' });
        ud.bridgeY = Fd + 1.5; ud.bridgeZ = cz + L * 0.1;
      }
      if (m !== 'speedboat') { const n = L > 9 ? (L > 11 ? 3 : 2) : 1; for (let i = 0; i < n; i++) outboard((i - (n - 1) / 2) * 0.6, sternZ + 0.15, 1, i % 2 ? '#1a1a1a' : '#efefef'); }
      else { box(B * 0.5, 0.3, 0.6, std('#2a2a2a', .5, .4), 0, F * 0.2, sternZ + 0.2); }
      navLights(Fd + 0.3, -L * 0.42);
      break;
    }
    case 'jetski': {
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(B * 0.32, L * 0.45, 8, 12), std(paint.hull, .3, .2)); body.rotation.x = Math.PI / 2; body.scale.set(1, 1, 0.55); add(body, 0, F + 0.05, 0.05);
      box(B * 0.32, 0.2, L * 0.38, std('#1a1a1a', .7, 0), 0, F + 0.15, L * 0.08);
      const hb = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.7, 6), std('#111', .5, .4)); hb.rotation.z = Math.PI / 2; add(hb, 0, F + 0.6, -L * 0.15);
      person(0, F - 0.21, L * 0.08, { pose: 'sit', role: 'kayaker', outfit: { vest: '#2a62c0' } });
      ud.bridgeY = F + 1.1; ud.bridgeZ = 0.2;
      break;
    }
    case 'launch': {
      for (const s of [-1, 1]) for (const z of [-L * .22, L * .3]) cyl(0.025, 0.025, 1.5, std('#c9b07a', .3, .8), s * B * 0.4, Fd, z);
      const can = new THREE.Mesh(new THREE.BoxGeometry(B * 0.92, 0.06, L * 0.62), std(paint.sail || '#f6f3ea', .9, 0)); add(can, 0, Fd + 1.5, L * 0.04);
      for (let i = 0; i < 3; i++) box(B * 0.8, 0.45, 0.35, std('#7a2f2f', .7, 0), 0, Fd, -L * 0.12 + i * L * 0.16);
      box(B * 0.3, 0.06, L * 0.18, std(TEAK, .5, 0), 0, deckAt(-L * 0.38) + F * 0.62, -L * 0.36);
      ud.bridgeY = Fd + 1.1; ud.bridgeZ = L * .3;
      break;
    }
    case 'sailboat': case 'catamaran': {
      const cat = m === 'catamaran';
      if (cat) {
        const t = house(-L * 0.12, L * 0.22, 1, Math.max(1.6, F * 0.95), 0.88, { kind: 'yacht', bay: 1.6, bridge: false, setback: 0.0, topRail: false, decks: false });
        box(B * 0.86, 0.1, L * 0.5, std(superCol, .4, .1), 0, t.top, L * 0.1);
        if (L > 13) { box(B * 0.45, 0.9, L * 0.12, std(superCol, .4, .1), 0, t.top, -L * 0.02); windscreen(B * 0.45, 0.5, 0, t.top + 0.8, -L * 0.09, 0.4); }
        ud.bridgeY = t.top + 1.1; ud.bridgeZ = -L * 0.02;
      } else {
        // coachroof with ports, cockpit, wheel
        const cr = house(-L * 0.18, L * 0.1, 1, Math.max(0.45, F * 0.5), 0.58, { kind: 'yacht', bay: 1.4, bridge: false, decks: false, topRail: false, setback: 0 });
        box(halfAt(L * 0.25) * 1.5, 0.45, L * 0.2, std('#f4f4f2', .4, .1), 0, Fd - 0.4, L * 0.25);
        const wh = new THREE.Mesh(new THREE.TorusGeometry(Math.min(0.55, L * 0.035), 0.03, 6, 20), steel); add(wh, 0, Fd + 0.55, L * 0.36);
        for (let i = 0; i < 2; i++) box(0.5, 0.06, 0.5, std('#30353a', .2, .5), 0, cr.top + 0.01, -L * 0.12 + i * L * 0.1);
        ud.bridgeY = Fd + 1.4; ud.bridgeZ = L * .38;
      }
      const zMast = cat ? -L * 0.06 : -L * 0.1;
      sloopRig(zMast, L * (cat ? 1.15 : 1.3), L * 0.42, true);
      if (!cat && type.len > 16 && r() < .4) { mast(L * 0.22, L * 0.6, 0.05 + L * 0.003, null, '#c9c9c9'); }
      // pulpit + lifelines
      deckEdgeRail(-L * 0.47, L * 0.45, 0.65, 0.08);
      navLights(Fd + 0.4, -L * 0.45);
      if (!cat) person(B * 0.15, Fd - 0.35, L * 0.4, { pose: 'helm', role: 'sailor' });
      break;
    }
    case 'cruiser': case 'yacht': case 'superyacht': {
      const sy = m === 'superyacht';
      const levels = sy ? (L > 90 ? 5 : L > 60 ? 4 : 3) : (m === 'yacht' ? (L > 25 ? 3 : 2) : 1);
      const lh = sy ? 3.1 : Math.max(1.7, Math.min(2.6, L * 0.08));
      const zF = -L * (sy ? 0.3 : 0.22), zA = L * (sy ? 0.38 : 0.3);
      const t = house(zF, zA, levels, lh, 0.92, { kind: 'yacht', bridgeKind: 'yacht', bay: 2.2, setback: sy ? 0.1 : 0.14, fwdSet: 1.5, aftSet: 0.75, narrow: 0.94, overhang: 0.8, col: superCol });
      // raked windscreen front & sun deck hardtop
      windscreen(B * 0.8, lh * 0.8, 0, deckAt(zF) + lh * (levels - 1) + 0.2, zF + L * 0.01 + (levels - 1) * L * 0.02, 0.9);
      if (sy || m === 'yacht') { for (const s of [-1, 1]) cyl(0.06, 0.06, 2.3, steel, s * t.w * 0.3, t.top, (t.zf + t.za) / 2 + L * 0.05); box(t.w * 0.85, 0.15, L * 0.16, std(superCol, .4, .1), 0, t.top + 2.3, (t.zf + t.za) / 2 + L * 0.05); }
      const mastY = radarMast((t.zf + t.za) / 2 - L * 0.04, t.top, Math.min(4, 1 + L * 0.04), { col: superCol, dome: sy });
      if (sy) { box(B * 0.55, 0.25, B * 0.55, std('#3c4a3c', .8, .1), 0, deckAt(-L * 0.38), -L * 0.36); const hp = new THREE.Mesh(new THREE.TorusGeometry(B * 0.18, 0.06, 6, 30), std('#f2c200', .5, .1)); hp.rotation.x = Math.PI / 2; add(hp, 0, deckAt(-L * 0.38) + 0.27, -L * 0.36); }
      box(B * 0.7, 0.2, L * 0.06, std(TEAK, .6, 0), 0, F * 0.15, sternZ + L * 0.02); // swim platform
      deckEdgeRail(-L * 0.47, zF, 0.9, 0.1);
      ensign(sternZ - 0.4, Fd + 1.2, '#1f3d8c');
      navLights(Fd + lh * 0.5, zF + 1);
      ud.bridgeY = deckAt(zF) + lh * (levels - 1) + lh * 0.7; ud.bridgeZ = zF + L * 0.06;
      break;
    }
    case 'trawler': case 'longliner': case 'crabber': case 'seiner': case 'factory': case 'research': {
      const fwd = m === 'factory' ? -L * 0.4 : m === 'research' ? -L * 0.33 : -L * 0.34;
      const aft = m === 'factory' ? -L * 0.1 : m === 'research' ? L * 0.05 : m === 'crabber' ? -L * 0.12 : -L * 0.08;
      const lv = m === 'factory' || m === 'research' ? 4 : L > 30 ? 3 : 2;
      const lh = Math.max(2.1, Math.min(2.8, L * 0.075));
      if (L > 20) forecastle(L * 0.14, Math.max(1.6, lh * 0.8), paint.hull);
      const t = house(fwd, aft, lv, lh, m === 'research' ? 0.85 : 0.72, { kind: m === 'research' ? 'cabin' : 'porthole', bay: 2, setback: 0.12, fwdSet: 0.25, aftSet: 1.2, narrow: 0.96, wings: L > 25 ? B * 0.95 : 0 });
      radarMast(fwd + 2, t.top, Math.max(2, L * 0.06), { dome: m === 'research' });
      if (m === 'research' || m === 'factory') funnel(aft - 1, Math.max(3, L * 0.07), Math.max(0.5, B * 0.08), { band: '#ffffff' });
      else { const ex = cyl(0.25 + L * 0.004, 0.25 + L * 0.004, t.top - deckAt(aft) + 2, dark, B * 0.25, deckAt(aft), aft - 0.6); }
      if (m === 'trawler' || m === 'factory' || m === 'research') {
        const gz = sternZ - L * 0.05, gh = Math.max(3.5, L * 0.16), col = std(m === 'research' ? '#f2a51a' : paint.stripe === '#ffffff' ? ORANGE : paint.stripe, .5, .4);
        for (const s of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.3 + L * .006, gh, 0.35 + L * .006), col); leg.rotation.x = -0.18; add(leg, s * B * 0.38, deckAt(gz) + gh / 2, gz); }
        box(B * 0.82, 0.35 + L * .005, 0.4 + L * .006, col, 0, deckAt(gz) + gh * 0.97, gz - gh * 0.17);
        if (m !== 'research') { const drum = new THREE.Mesh(new THREE.CylinderGeometry(B * 0.14, B * 0.14, B * 0.55, 18), std('#2f5c3f', .8, .1)); drum.rotation.z = Math.PI / 2; add(drum, 0, deckAt(L * .22) + B * 0.15, L * 0.22); const net = new THREE.Mesh(new THREE.CylinderGeometry(B * 0.16, B * 0.16, B * 0.45, 12), std('#7a2e24', 1, 0)); net.rotation.z = Math.PI / 2; add(net, 0, deckAt(L * .22) + B * 0.15, L * 0.22); }
        else { crane(L * 0.15, L * 0.2, 1, '#f2a51a'); for (let i = 0; i < 2; i++) box(2.44, 2.6, 6, std(['#2b5fa6', '#e9e9e9'][i], .5, .3), -B * 0.25, deckAt(L * 0.25), L * 0.18 + i * 6.5); }
      }
      if (m === 'crabber') {
        const potM = new THREE.MeshStandardMaterial({ color: '#7a8288', wireframe: true });
        const pots = []; for (let i = 0; i < 24; i++) { const pz = L * 0.0 + (i % 6) * 2.3, px = ((i / 6 | 0) % 2 - 0.5) * 2.3, py = Math.floor(i / 12); pots.push([px * Math.min(1, B / 8), py, pz]); }
        for (const [px, py, pz] of pots) { const pt = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.85, 2.1), potM); pt.userData.noMerge = true; add(pt, px, deckAt(pz) + 0.45 + py * 0.9, pz); }
        crane(-L * 0.05, L * 0.3, 1, '#d6b02a', Math.PI * 0.8);
      }
      if (m === 'seiner') {
        mast(L * 0.0, L * 0.32, 0.12 + L * .003);
        const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, L * 0.45, 8), std('#d6b02a', .5, .4)); boom.rotation.x = 0.9; add(boom, 0, deckAt(0) + L * 0.18, L * 0.17);
        const pb = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.18, 8, 16), std('#d6b02a', .5, .4)); add(pb, 0, deckAt(0) + L * 0.32, L * 0.345);
        box(B * 0.7, 1.6, L * 0.22, std('#1d2b2b', 1, 0), 0, deckAt(L * .3), L * 0.3);
        const sk = new THREE.Mesh(new THREE.BoxGeometry(B * 0.45, B * 0.3, B * 0.6), std(ORANGE, .6, .2)); sk.rotation.x = 0.35; add(sk, 0, deckAt(L * .45) + B * 0.25, L * 0.46);
      }
      if (m === 'longliner') { for (let i = 0; i < 6; i++) box(0.4, 1, 0.4, std('#c9c9c9', .5, .5), B * 0.3, deckAt(L * (.1 + i * .06)), L * (.1 + i * .06)); box(0.6, 0.8, 0.8, std('#2f5c3f', .7, .2), B * 0.38, deckAt(-L * 0.1), -L * 0.1); }
      lifeboats(aft - 2, aft, t.top - lh * 1.2, 1, Math.min(5, L * 0.08));
      raft(-B * 0.3, t.top - lh, aft - 1);
      bitts(sternZ - L * 0.05); bitts(-L * 0.3);
      navLights(t.top - lh * 0.6, fwd + 1);
      ensign(sternZ - 0.3, deckAt(sternZ) + bulwark + 1.2);
      break;
    }
    case 'tug': {
      const lh = Math.max(2.3, L * 0.075);
      const t = house(-L * 0.22, L * 0.1, 2, lh, 0.68, { kind: 'porthole', bay: 1.6, setback: 0.25, fwdSet: 0.7, aftSet: 0.7, bridge: false });
      // 360° wheelhouse
      const wh = block(B * 0.55, 2.4, L * 0.14, 0, t.top, -L * 0.07, 'bridge', { frontKind: 'bridge', bay: 1.4 });
      slab(B * 0.62, L * 0.17, 0, t.top + 2.65, -L * 0.07, superCol, 0.25);
      radarMast(-L * 0.04, t.top + 2.65, 2.5);
      for (const s of [-1, 1]) funnel(L * 0.12, Math.max(3, L * 0.12), B * 0.06, { x: s * B * 0.2, oval: 1.2, band: '#ffffff' });
      // fendering
      const fpts = []; for (let k = 0; k <= 64; k++) { const u = k / 64; const z = L / 2 - u * L; fpts.push(new THREE.Vector3(halfAt(z) + 0.15, deckAt(z) - 0.25, z)); }
      const fpts2 = fpts.map(p => new THREE.Vector3(-p.x, p.y, p.z)).reverse();
      const ring = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([...fpts, ...fpts2], true), 160, 0.2 + L * 0.004, 8, true), std(RUBBER, .9, 0)); root.add(ring);
      for (let i = -3; i <= 3; i++) { const fz = new THREE.Mesh(new THREE.CylinderGeometry(0.45 + L * 0.005, 0.45 + L * 0.005, 1.0, 14), std(RUBBER, .9, 0)); fz.rotation.z = Math.PI / 2; add(fz, i * B * 0.1, deckAt(-L / 2) - 0.3, -L / 2 - (pr.rake || 0) * L - 0.3); }
      const winch = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, B * 0.35, 16), std('#3d6b3d', .6, .3)); winch.rotation.z = Math.PI / 2; add(winch, 0, deckAt(L * 0.25) + 0.7, L * 0.25);
      cyl(0.35, 0.4, 1.2, std('#d6b02a', .5, .4), 0, deckAt(L * 0.38), L * 0.38);
      navLights(t.top + 1.5, -L * 0.14);
      ud.bridgeY = t.top + 1.8; ud.bridgeZ = -L * 0.12;
      break;
    }
    case 'pilot': case 'patrol': {
      const lv = m === 'patrol' && L > 25 ? 2 : 1, lh = Math.max(2.1, L * .085);
      const t = house(-L * 0.18, L * 0.12, lv, lh, 0.78, { kind: 'cabin', bay: 1.8, setback: 0.2, wings: m === 'patrol' && L > 25 ? B * 0.9 : 0 });
      radarMast(-L * 0.02, t.top, Math.max(2, L * .07), { dome: m === 'patrol' });
      if (m === 'pilot') {
        const nt = new THREE.MeshBasicMaterial({ map: nameTexture('PILOT', '#111'), transparent: true, depthWrite: false });
        for (const s of [-1, 1]) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(L * 0.35, L * 0.055), nt); pl.rotation.y = s * Math.PI / 2; pl.userData.noMerge = true; add(pl, s * (halfAt(0) + 0.03), F * 0.6, 0); }
        const fpts = []; for (let k = 0; k <= 48; k++) { const z = L / 2 - k / 48 * L; fpts.push(new THREE.Vector3(halfAt(z) + 0.12, deckAt(z) - 0.2, z)); }
        const fr = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([...fpts, ...fpts.map(p => new THREE.Vector3(-p.x, p.y, p.z)).reverse()], true), 120, 0.22, 8, true), std('#ff7a1a', .8, 0)); root.add(fr);
      } else {
        for (const s of [-1, 1]) { const st = new THREE.Mesh(new THREE.PlaneGeometry(L * 0.04, F * 1.6), std('#d4202a', .5, .1, { side: THREE.DoubleSide })); st.rotation.y = s * Math.PI / 2; st.rotation.x = 0.45; st.userData.noMerge = true; add(st, s * (halfAt(-L * 0.22) + 0.03), F * 0.45, -L * 0.22); const st2 = st.clone(); st2.material = std('#1f4aa0', .5, .1, { side: THREE.DoubleSide }); add(st2, s * (halfAt(-L * 0.17) + 0.03), F * 0.45, -L * 0.17); }
        const rib = new THREE.Mesh(new THREE.CapsuleGeometry(0.5, 3, 4, 8), std('#ff7a1a', .7, 0)); rib.rotation.x = Math.PI / 2; add(rib, B * 0.25, deckAt(L * 0.32) + 0.6, L * 0.32);
      }
      deckEdgeRail(-L * 0.46, L * 0.45, 1.0, 0.1);
      navLights(t.top - 0.6, -L * 0.12);
      ud.bridgeY = t.top - 0.8; ud.bridgeZ = -L * 0.14;
      break;
    }
    case 'ferry': case 'expedition': {
      const exp = m === 'expedition';
      const lv = exp ? 6 : Math.max(3, Math.min(8, Math.round(L / 24)));
      const fwd = exp ? -L * 0.3 : -L * 0.34, aft = exp ? L * 0.3 : L * 0.2;
      const t = house(fwd, aft, lv, 2.85, 0.96, { kind: i => (i === 0 && !exp ? 'promenade' : 'cabin'), bay: 2.0, setback: 0.025, fwdSet: 1.4, aftSet: 0.6, narrow: 0.995, wings: B * 1.04 });
      if (exp) { const pl = block(B * 0.75, 3, L * 0.06, 0, t.top, t.zf + L * 0.03, 'band', { bay: 2 }); }
      radarMast(t.zf + 4, t.top, 3.5, { dome: true });
      if (exp) funnel(L * 0.2, Math.max(4, L * 0.05), B * 0.1, { y0: t.top - 2.85 * 2, band: paint.stripe });
      else for (const s of [-1, 1]) funnel(L * 0.12, Math.max(4, L * 0.06), B * 0.08, { x: s * B * 0.25, y0: t.top - 2.85, band: '#ffffff' });
      lifeboats(fwd + L * 0.12, aft - L * 0.05, deckAt(0) + 2.85 * 1.4, exp ? 3 : 4, Math.min(9, 4 + L * 0.025), ORANGE, 0.8);
      if (!exp) { box(B * 0.9, F * 0.9, 0.3, std(paint.hull, .5, .2), 0, Fd - F * 0.85, sternZ + 0.1); /* stern door */ }
      else { crane(L * 0.32, L * 0.12, 1, '#e9e9e9'); for (let i = 0; i < 4; i++) { const z = L * 0.36 + (i % 2) * 2; const zz = new THREE.Mesh(new THREE.CapsuleGeometry(0.5, 3, 4, 8), std('#1d1d1d', .8, 0)); zz.rotation.x = Math.PI / 2; add(zz, -B * 0.3 + (i >> 1) * 1.2, deckAt(z) + 0.5, z); } }
      deckEdgeRail(-L * 0.47, fwd, 1.1);
      ensign(sternZ - 0.5, Fd + 1.5);
      navLights(t.top - 2, fwd);
      break;
    }
    case 'cruise': {
      // modern balcony cruise ship: stepped bow terraces, full-length balcony decks, lido & pools
      const lv = Math.max(8, Math.min(14, Math.round(6 + (L - 180) / 22)));
      const lh = 2.95, fwd = -L * 0.37, aft = L * 0.44;
      // lifeboat/promenade deck recess
      const promY = deckAt(0);
      block(B * 0.9, lh * 1.6, aft - fwd - L * 0.02, 0, promY, (fwd + aft) / 2 + L * 0.01, 'promenade', { bay: 2.2 });
      lifeboats(fwd + L * 0.15, aft - L * 0.12, promY + lh * 0.9, Math.round(L / 30), Math.min(12, 6 + L * 0.015), ORANGE, 1.4);
      const t = house(fwd, aft, lv, lh, 0.99, { y0: promY + lh * 1.6, kind: 'balcony', bay: 3.4, setback: 0.012, fwdSet: 1.3, aftSet: 0.25, narrow: 0.999, overhang: 0.3, wings: B * 1.06 });
      // bridge front glass dome / observation lounge
      block(B * 0.7, lh * 1.6, L * 0.05, 0, t.top, t.zf + L * 0.05, 'band', { bay: 2 });
      radarMast(t.zf + L * 0.03, t.top + lh * 1.6, 4, { dome: true });
      // funnel complex
      funnel(L * 0.28, Math.max(10, L * 0.05), B * 0.14, { y0: t.top, band: paint.stripe, rake: 0.18, oval: 1.9 });
      // lido: pools, slides, sun deck
      for (const dz of [-L * 0.05, L * 0.08]) { box(B * 0.28, 0.35, L * 0.05, std('#2fb6d8', .05, .3), 0, t.top, dz); box(B * 0.34, 0.15, L * 0.065, std('#e9e3d6', .7, 0), 0, t.top - 0.05, dz); }
      for (let k = 0; k < 2; k++) { const pts = []; for (let i = 0; i <= 30; i++) { const a = i / 30 * Math.PI * 3; pts.push(new THREE.Vector3(B * 0.28 * (k ? -1 : 1) + Math.cos(a) * 3, t.top + 9 - i * 0.28, L * 0.15 + Math.sin(a) * 3)); } const sl = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 0.55, 8), std(k ? '#e8432f' : '#f2c200', .3, .1)); root.add(sl); }
      rectRail(B * 0.96, aft - fwd - L * 0.1, 0, t.top, (fwd + aft) / 2, 1.2);
      deckEdgeRail(-L * 0.47, fwd, 1.1);
      ensign(sternZ - 0.5, Fd + 1.5);
      navLights(t.top - 4, t.zf);
      break;
    }
    case 'liner': {
      // classic ocean liner: long sweeping hull, tiered white superstructure, raked funnels, boat deck
      const fwd = -L * 0.27, aft = L * 0.3, lh = 2.8;
      const t = house(fwd, aft, 4, lh, 0.8, { kind: i => (i === 0 ? 'promenade' : 'porthole'), bay: 2.4, setback: 0.03, fwdSet: 1.3, aftSet: 1.4, narrow: 0.98, wings: B * 1.0 });
      const nF = L > 260 ? 4 : 3;
      for (let i = 0; i < nF; i++) funnel(-L * 0.14 + i * L * 0.105, Math.max(8, L * 0.065), B * 0.085, { y0: t.top, col: paint.funnel, capCol: '#111', rake: 0.2, oval: 1.25 });
      lifeboats(-L * 0.18, L * 0.2, t.top + 0.8, Math.round(L / 35), Math.min(9, 5 + L * 0.012), '#f2f2f0', 1.2);
      for (const z of [-L * 0.38, L * 0.4]) mast(z, L * 0.14, 0.35, null, '#c9b48a');
      wires([[[0, deckAt(-L * 0.38) + L * 0.14, -L * 0.38], [0, deckAt(L * 0.4) + L * 0.14, L * 0.4]]]);
      for (const z of [-L * 0.33, L * 0.36]) crane(z, L * 0.06, 0, '#e8e8e8');
      deckEdgeRail(-L * 0.48, L * 0.48, 1.1);
      ensign(sternZ + L * 0.02, Fd + 2);
      navLights(t.top - 1, fwd);
      break;
    }
    case 'paddle': {
      const t = house(-L * 0.3, L * 0.34, 3, 2.7, 0.92, { kind: 'promenade', bay: 2.2, setback: 0.05, fwdSet: 1.2, aftSet: 1.0, narrow: 0.95, overhang: 1.2, wings: B * 0.9 });
      for (let i = 0; i < 3; i++) rectRail(B * 0.92 * Math.pow(0.95, i) + 1.2, L * 0.64 * (1 - i * 0.07), 0, deckAt(0) + (i + 1) * 2.95, L * 0.02, 1.0);
      for (const s of [-1, 1]) funnel(-L * 0.12, L * 0.16, B * 0.045, { x: s * B * 0.14, y0: t.top, col: '#111', capCol: '#111', oval: 1, rake: 0 });
      for (const s of [-1, 1]) {
        const pbx = new THREE.Mesh(new THREE.CylinderGeometry(F * 1.9, F * 1.9, B * 0.16, 28, 1, false, 0, Math.PI), std(superCol, .6, .1)); pbx.rotation.z = Math.PI / 2; pbx.rotation.y = Math.PI / 2; add(pbx, s * (B / 2 + B * 0.08), F * 0.4, 0);
        const wheel = new THREE.Group(); wheel.position.set(s * (B / 2 + B * 0.08), F * 0.3, 0); root.add(wheel);
        for (let k = 0; k < 10; k++) { const pdl = new THREE.Mesh(new THREE.BoxGeometry(B * 0.13, 0.12, F * 0.6), std('#7a1d1d', .7, .2)); const a = k / 10 * Math.PI * 2; pdl.position.set(0, Math.sin(a) * F * 1.4, Math.cos(a) * F * 1.4); pdl.rotation.x = -a; pdl.userData.noMerge = true; wheel.add(pdl); }
        const hub = new THREE.Mesh(new THREE.TorusGeometry(F * 1.4, 0.08, 6, 24), std('#7a1d1d', .7, .2)); hub.rotation.y = Math.PI / 2; hub.userData.noMerge = true; wheel.add(hub);
        ud.paddles.push(wheel);
      }
      ensign(sternZ, Fd + 2, '#bb2233');
      navLights(t.top - 1, -L * 0.28);
      break;
    }
    case 'hydrofoil': {
      const cabin = block(B * 0.9, 2.3, L * 0.72, 0, Fd, L * 0.04, 'band', { bay: 1.6 });
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(B * 0.45, B * 0.45, L * 0.72, 18, 1, false, -Math.PI / 2, Math.PI), superMat); roof.rotation.x = Math.PI / 2; roof.scale.set(1, 1, 0.3); add(roof, 0, Fd + 2.3, L * 0.04);
      block(B * 0.45, 1.2, L * 0.1, 0, Fd + 2.3 + B * 0.1, -L * 0.24, 'bridge', { bay: 1.2 });
      const foils = new THREE.Group(); root.add(foils); ud.foils = foils;
      for (const z of [-L * 0.3, L * 0.32]) {
        const plane = new THREE.Mesh(new THREE.BoxGeometry(B * 1.45, 0.12, 1.3), steel); plane.position.set(0, -D - 1.6, z); plane.rotation.z = 0; foils.add(plane);
        for (const s of [-1, 1]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.4, 0.6), steel); st.position.set(s * B * 0.5, -D - 0.6, z); st.rotation.z = s * 0.15; foils.add(st); }
      }
      ud.bridgeY = Fd + 3.2; ud.bridgeZ = -L * 0.27;
      break;
    }
    case 'fastcat': {
      const t = house(-L * 0.3, L * 0.32, 2, 2.6, 0.92, { kind: 'band', bay: 1.8, setback: 0.06, fwdSet: 1.5, aftSet: 0.4, y0: F + 0.02 });
      radarMast(-L * 0.12, t.top, 3);
      for (const s of [-1, 1]) box(0.9, 1.2, 1.6, dark, s * (B / 2 - B * 0.18), F * 0.1, sternZ - 0.4);
      for (const s of [-1, 1]) funnel(L * 0.2, 2.5, 0.7, { x: s * B * 0.3, y0: t.top - 2.6, oval: 1.3 });
      ensign(sternZ, F + 1.5);
      break;
    }
    case 'freighter': case 'tramp': {
      if (m === 'tramp') {
        // 1930s tramp steamer: raised fo'c'sle and poop, midships bridge island, tall funnel, derricks
        forecastle(L * 0.12, 2.4, paint.hull);
        box(halfAt(L * 0.42) * 2 * 0.98, 2.4, L * 0.12, std(paint.hull, .55, .2), 0, deckAt(L * 0.42), L * 0.42);
        const t = house(-L * 0.06, L * 0.08, 3, 2.5, 0.85, { kind: 'porthole', bay: 1.8, setback: .12, wings: B * 1.0, col: '#e9e1cf' });
        funnel(L * 0.06, L * 0.13, B * 0.08, { y0: t.top - 2.5, col: paint.funnel, band: '#ffffff', oval: 1.1, rake: 0.08 });
        for (const z of [-L * 0.26, L * 0.25]) {
          mast(z, L * 0.22, 0.35, null, '#8b6a3a');
          for (const s of [-1, 1]) { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, L * 0.16, 6), std('#8b6a3a', .8, 0)); d.rotation.x = (z < 0 ? 0.75 : -0.75); d.rotation.z = s * 0.15; add(d, s * 0.6, deckAt(z) + L * 0.06, z + (z < 0 ? -1 : 1) * L * 0.055); }
          wires([[[0, deckAt(z) + L * 0.22, z], [0, deckAt(0) + 8, 0]], [[0, deckAt(z) + L * 0.22, z], [-halfAt(z), deckAt(z) + 1, z + 2]], [[0, deckAt(z) + L * 0.22, z], [halfAt(z), deckAt(z) + 1, z + 2]]]);
        }
        hatches(-L * 0.36, -L * 0.12, 2, 0.6, 1.3, '#4a3e2c'); hatches(L * 0.14, L * 0.34, 2, 0.6, 1.3, '#4a3e2c');
        lifeboats(L * 0.0, L * 0.08, t.top - 1, 1, 6, '#f2f2f0', 0.8);
        ensign(sternZ + L * 0.02, deckAt(sternZ) + 3);
        navLights(t.top - 1, -L * 0.06);
      } else {
        // multipurpose general cargo ship: aft accommodation, heavy cranes, box holds
        forecastle(L * 0.1, 2.4, paint.hull);
        const t = house(L * 0.3, L * 0.45, 5, 2.8, 0.78, { kind: 'cabin', bay: 2.2, setback: 0.04, wings: B * 1.02 });
        radarMast(L * 0.32, t.top, 4);
        funnel(L * 0.43, L * 0.05, B * 0.09, { y0: t.top - 2.8, band: paint.stripe });
        const nH = Math.max(2, Math.round(L / 30));
        hatches(-L * 0.38, L * 0.26, nH, 0.8, 1.8);
        for (let i = 0; i < Math.min(3, nH - 1); i++) crane(-L * 0.38 + (i + 1) * (L * 0.64 / nH), L * 0.2, i % 2 ? 1 : -1, '#d6b02a', i % 2 ? Math.PI * 0.85 : -Math.PI * 0.15);
        lifeboat(0, t.top - 2.8 * 3, sternZ - L * 0.01, Math.min(8, 4 + L * 0.02), ORANGE, 1).rotation.x = -0.55;
        navLights(t.top - 2, L * 0.3);
        ensign(sternZ, deckAt(sternZ) + 2);
      }
      break;
    }
    case 'container': {
      const ulcv = L >= 300, lh = 2.8;
      forecastle(L * 0.06, 3, paint.hull);
      const tiers = Math.round(Math.min(10, 4 + L / 60));
      if (ulcv) {
        // twin-island layout (as on modern ULCVs): deckhouse forward of midships, engine casing & funnel aft
        const zb = -L * 0.12;
        const t = house(zb - L * 0.025, zb + L * 0.025, Math.round(7 + L / 100), lh, 0.92, { kind: 'cabin', bay: 2.2, setback: 0.0, wings: B * 1.02, narrow: 1 });
        radarMast(zb, t.top, 5);
        containerStacks(-L * 0.42, zb - L * 0.03, tiers);
        containerStacks(zb + L * 0.03, L * 0.3, tiers);
        const fz = L * 0.33;
        block(B * 0.85, lh * 7, L * 0.04, 0, deckAt(fz), fz, 'blank', { col: superCol });
        funnel(fz, lh * 2.5, B * 0.12, { y0: deckAt(fz) + lh * 7, band: paint.stripe, rake: 0.05, oval: 2.2 });
        containerStacks(L * 0.36, L * 0.47, tiers - 2);
        lifeboat(0, deckAt(fz) + lh * 5, fz + L * 0.025, 8, ORANGE, 1).rotation.x = -0.55;
        navLights(t.top - 2, zb);
        ud.bridgeY = t.top - 1.5; ud.bridgeZ = zb - L * 0.025;
      } else {
        const zb = L > 220 ? L * 0.22 : L * 0.33;
        const t = house(zb, zb + L * 0.07, Math.round(5 + L / 80), lh, 0.9, { kind: 'cabin', bay: 2.2, setback: 0.02, wings: B * 1.02, narrow: 1 });
        radarMast(zb + 1, t.top, 4);
        containerStacks(-L * 0.43, zb - 1.5, tiers);
        if (L > 220) containerStacks(zb + L * 0.08, L * 0.45, tiers - 1); else containerStacks(zb + L * 0.075, L * 0.46, 2);
        funnel(zb + L * 0.06, lh * 2.2, B * 0.1, { y0: t.top - lh, band: paint.stripe, oval: 1.8 });
        if (L < 160) { crane(-L * 0.15, L * 0.18, 1, '#d6b02a', Math.PI * 0.85); crane(L * 0.05, L * 0.18, -1, '#d6b02a', -Math.PI * 0.15); }
        lifeboat(0, t.top - lh * 3, zb + L * 0.075, Math.min(8, 5 + L * 0.01), ORANGE, 1).rotation.x = -0.55;
        navLights(t.top - 2, zb);
        ud.bridgeY = t.top - 1.5; ud.bridgeZ = zb;
      }
      ensign(sternZ, deckAt(sternZ) + 2);
      break;
    }
    case 'bulk': case 'tanker': case 'lng': {
      const lh = 2.8;
      forecastle(L * 0.07, 3, paint.hull);
      const zH = L * 0.37;
      const t = house(zH, L * 0.46, Math.round(5 + L / 100), lh, m === 'lng' ? 0.8 : 0.72, { kind: 'cabin', bay: 2.2, setback: 0.03, wings: B * 1.02, narrow: 1 });
      radarMast(zH + 1, t.top, 4);
      funnel(L * 0.445, lh * 2.2, B * 0.08, { y0: t.top - lh * 1.5, band: paint.stripe, oval: 1.9 });
      lifeboat(0, t.top - lh * 3, L * 0.47, Math.min(8, 5 + L * 0.01), ORANGE, 1).rotation.x = -0.55;
      if (m === 'bulk') {
        const n = Math.round(L / 33);
        hatches(-L * 0.4, L * 0.33, n, 0.62, 2.2, paint.stripe === '#c43b2b' ? '#8f2f23' : '#606a74');
        if (L < 230) for (let i = 1; i < Math.min(5, n); i++) crane(-L * 0.4 + i * (L * 0.73 / n), L * 0.13, 0, '#d6b02a', i % 2 ? Math.PI * 0.75 : -Math.PI * 0.25);
      }
      if (m === 'tanker') {
        const pipeM = std('#58704e', .6, .4);
        for (const x of [-0.8, 0, 0.8]) { const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, L * 0.72, 8), pipeM); pipe.rotation.x = Math.PI / 2; add(pipe, x, deckAt(0) + 1.0, -L * 0.04); }
        const cw = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, L * 0.72), std('#8a8a80', .6, .4)); add(cw, 0, deckAt(0) + 2.6, -L * 0.04);
        for (let i = 0; i < 12; i++) box(0.12, 2.6, 0.12, std('#8a8a80', .6, .4), 0, deckAt(0), -L * 0.38 + i * L * 0.065);
        box(B * 0.75, 2.4, 3, pipeM, 0, deckAt(0), -L * 0.04); // manifold
        crane(-L * 0.04 - 4, L * 0.08, 1, '#d6d6d0'); crane(-L * 0.04 + 4, L * 0.08, -1, '#d6d6d0', Math.PI);
        for (let i = 0; i < 9; i++) for (const s of [-1, 1]) cyl(0.3, 0.3, 1.1, std('#58704e', .6, .4), s * B * 0.3, deckAt(-L * 0.36 + i * L * 0.08), -L * 0.36 + i * L * 0.08);
      }
      if (m === 'lng') {
        const moss = (L * 13 | 0) % 2 === 0;
        if (moss) {
          const n = Math.max(4, Math.min(5, Math.round(L / 60)));
          for (let i = 0; i < n; i++) {
            const z = -L * 0.34 + i * (L * 0.62 / (n - 1));
            const sph = new THREE.Mesh(new THREE.SphereGeometry(B * 0.43, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.55), std('#ece7da', .45, .2)); add(sph, 0, deckAt(z) + B * 0.02, z);
            const skirt = new THREE.Mesh(new THREE.CylinderGeometry(B * 0.43, B * 0.45, B * 0.1, 32), std('#ece7da', .45, .2)); add(skirt, 0, deckAt(z) + B * 0.0, z);
            const band = new THREE.Mesh(new THREE.TorusGeometry(B * 0.43, 0.25, 6, 40), std(paint.stripe, .5, .2)); band.rotation.x = Math.PI / 2; add(band, 0, deckAt(z) + B * 0.05, z);
            cyl(0.8, 0.8, 1.5, std('#c9c4b6', .5, .3), 0, deckAt(z) + B * 0.43, z);
          }
          const tr = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.4, L * 0.66), std('#c9c4b6', .5, .3)); add(tr, 0, deckAt(0) + B * 0.43, -L * 0.03);
        } else {
          box(B * 0.72, 4.5, L * 0.72, std('#e9e4d6', .5, .2), 0, deckAt(0), -L * 0.04);
          for (let i = 0; i < 4; i++) cyl(0.9, 0.9, 2, std('#c9c4b6', .5, .3), 0, deckAt(0) + 4.5, -L * 0.34 + i * L * 0.2);
          const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, L * 0.72, 8), std('#9aa38a', .6, .4)); pipe.rotation.x = Math.PI / 2; add(pipe, B * 0.3, deckAt(0) + 1, -L * 0.04);
        }
      }
      navLights(t.top - 2, zH);
      ensign(sternZ, deckAt(sternZ) + 2);
      ud.bridgeY = t.top - 1.5; ud.bridgeZ = zH;
      break;
    }
    case 'roro': {
      // pure car & truck carrier: slab-sided box hull to the top deck, rounded bow, bridge at the very front
      const H2 = Math.max(12, L * 0.11);
      const body = block(B * 0.99, H2, L * 0.9, 0, deckAt(0) - 0.02, L * 0.035, 'blank', { col: paint.hull, bay: 3 });
      const nose = new THREE.Mesh(new THREE.CylinderGeometry(B * 0.495, B * 0.495, H2, 32, 1, false, Math.PI / 2, Math.PI), std(paint.hull, .5, .2)); nose.scale.z = 0.45; add(nose, 0, deckAt(0) + H2 / 2, -L * 0.415);
      box(B, 0.35, L * 0.92, std('#9aa1a6', .7, .3), 0, deckAt(0) + H2, L * 0.0);
      const top = deckAt(0) + H2;
      block(B * 0.95, 2.6, L * 0.035, 0, top, -L * 0.39, 'bridge', { bay: 1.6 });
      radarMast(-L * 0.38, top + 2.6, 3);
      funnel(L * 0.38, 6, B * 0.08, { y0: top, band: paint.stripe, oval: 1.7 });
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(B * 0.3, 0.4, L * 0.12), std('#6f777c', .7, .4)); ramp.rotation.x = -1.2; ramp.rotation.y = -0.6; add(ramp, B * 0.25, deckAt(0) + H2 * 0.45, sternZ + 2);
      lifeboat(0, top - 3, sternZ + 1, 8, ORANGE, 1).rotation.x = -0.55;
      // ventilation stripe
      for (const s of [-1, 1]) { const st = new THREE.Mesh(new THREE.PlaneGeometry(L * 0.8, 1.5), std(paint.stripe, .5, .1, { side: THREE.DoubleSide })); st.rotation.y = s * Math.PI / 2; st.userData.noMerge = true; add(st, s * (B * 0.496 + 0.05), deckAt(0) + H2 * 0.85, L * 0.04); }
      navLights(top + 1, -L * 0.39);
      ud.bridgeY = top + 1.8; ud.bridgeZ = -L * 0.4;
      break;
    }
    case 'tallship': {
      const nm = L > 60 ? 3 : 2;
      const zs = nm === 3 ? [-L * 0.25, -L * 0.02, L * 0.22] : [-L * 0.18, L * 0.12];
      squareRig(zs, L * 0.62);
      box(B * 0.7, 2.0, L * 0.14, std(WOOD, .8, 0), 0, deckAt(L * 0.38), L * 0.38);
      rectRail(B * 0.7, L * 0.14, 0, deckAt(L * 0.38) + 2.0, L * 0.38, 0.9);
      const wh = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.06, 6, 16), std(WOOD, .6, 0)); add(wh, 0, deckAt(L * 0.33) + 1.0, L * 0.33);
      for (const s of [-1, 1]) { const ab = new THREE.Mesh(new THREE.CapsuleGeometry(0.6, 3.5, 4, 8), std('#f2f2f0', .5, .1)); ab.rotation.x = Math.PI / 2; add(ab, s * (halfAt(L * 0.15) + 0.4), deckAt(L * 0.15) + 1.5, L * 0.15); }
      ensign(sternZ + L * 0.02, deckAt(sternZ) + bulwark + 2);
      ud.bridgeY = deckAt(L * 0.4) + 3.2; ud.bridgeZ = L * 0.4;
      break;
    }
    case 'icebreaker': {
      const lh = 2.8;
      forecastle(L * 0.12, 2.8, paint.hull);
      const t = house(-L * 0.22, L * 0.12, 6, lh, 0.86, { kind: 'cabin', bay: 2, setback: 0.04, fwdSet: 0.6, aftSet: 0.4, wings: B * 1.0 });
      radarMast(-L * 0.18, t.top, 6, { dome: true });
      funnel(L * 0.05, Math.max(5, L * 0.05), B * 0.1, { y0: t.top - lh * 2, band: paint.stripe, oval: 1.6 });
      box(B * 0.75, 0.35, B * 0.75, std('#3c4a3c', .8, .1), 0, deckAt(L * 0.33) + 1.5, L * 0.33);
      for (const s of [-1, 1]) cyl(0.15, 0.15, 1.5, steel, s * B * 0.3, deckAt(L * 0.33), L * 0.33);
      const hp = new THREE.Mesh(new THREE.TorusGeometry(B * 0.25, 0.1, 6, 30), std('#f2f2f2', .5, .1)); hp.rotation.x = Math.PI / 2; add(hp, 0, deckAt(L * 0.33) + 1.9, L * 0.33);
      crane(L * 0.2, L * 0.15, 1, '#e8e8e8');
      lifeboats(-L * 0.05, L * 0.1, t.top - lh * 3, 1, 8, ORANGE, 0.6);
      ensign(sternZ, deckAt(sternZ) + bulwark + 1.5);
      navLights(t.top - 2, -L * 0.22);
      break;
    }
    default: {
      const t = house(-L * 0.2, L * 0.15, 2, 2.6, 0.7, { kind: 'cabin' });
      radarMast(-L * 0.1, t.top, 3);
    }
  }

  // deck crew on bigger vessels
  if (!small && L >= 12) {
    const fishing = ['trawler', 'longliner', 'crabber', 'seiner', 'factory'].includes(m);
    if (ud.fc && L >= 30) person(halfAt(ud.fc.z1 - 2) * 0.35, deckAt(ud.fc.z1 - 2) + ud.fc.h, ud.fc.z1 - 2.2, { pose: 'stand', role: 'hivis', face: 0.6 });
    if (fishing) { person(B * 0.18, deckAt(L * 0.3), L * 0.3, { pose: 'stand', role: 'fisher', face: 'aft' }); person(-B * 0.22, deckAt(L * 0.22), L * 0.22, { pose: 'stand', role: 'fisher', face: 2.4 }); }
    if (['tug', 'pilot', 'patrol'].includes(m)) person(B * 0.3, deckAt(L * 0.33), L * 0.33, { pose: 'stand', role: 'deckhand', face: 'aft' });
  }

  // name on the transom (the bow names are painted into the hull texture itself)
  if (L >= 4 && name && !pr.cat) {
    const col = lum(paint.hull) > 0.5 ? '#1a1a1a' : '#f4f4f4';
    const nmat = new THREE.MeshBasicMaterial({ map: nameTexture(name, col), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    const y0 = Math.max(0.12, geo.topAt(0) * 0.25), y1 = geo.topAt(0) - Math.max(0.05, bulwark * 0.3);
    const yS = (y0 + y1) / 2, hS = (y1 - y0) * 0.8;
    const half = geo.xAt(0, yS);
    const tw = Math.min(half * 1.6, hS * 1024 / 160 * 0.9, name.length * hS * 0.85 + 0.4);
    if (tw > 0.45 && hS > 0.08) {
      const th = tw * 160 / 1024;
      const zA = geo.rakeZ(0, yS - th / 2), zB = geo.rakeZ(0, yS + th / 2);
      const st = new THREE.Mesh(new THREE.PlaneGeometry(tw, th), nmat); st.userData.noMerge = true;
      st.rotation.x = Math.atan2(zB - zA, th);
      st.position.set(0, yS, L / 2 + (zA + zB) / 2 + 0.015); root.add(st);
    }
  }

  // green-water sheet over the foredeck (shown only when a sea comes over the bow)
    if (!pr.cat) {
      const NR = 24, gp = [], guv = [], gi = [];
      for (let k = 0; k <= NR; k++) {
        const u = 0.985 - k / NR * 0.42, zz = L / 2 - u * L, y = geo.deckY(u) + 0.03 + L * 0.0004 + (ud.fc && zz < ud.fc.z1 ? ud.fc.h : 0), hw = Math.max(0.01, geo.xAt(u, geo.deckY(u)) - 0.01), z = L / 2 - u * L + geo.rakeZ(u, y);
        gp.push(-hw, y, z, hw, y, z); guv.push(0, k / NR, 1, k / NR);
      }
      for (let k = 0; k < NR; k++) { const a = k * 2; gi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); gg.setAttribute('uv', new THREE.Float32BufferAttribute(guv, 2)); gg.setIndex(gi);
      const gm = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: { uProg: { value: 0 }, uAmt: { value: 0 }, uTime: { value: 0 }, uLight: { value: 1 } },
        vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
#include <logdepthbuf_vertex>
}`,
        fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uProg, uAmt, uTime, uLight; varying vec2 vUv; varying vec3 vP;
          float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
          float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
          void main(){
            #include <logdepthbuf_fragment>
            float front = uProg * 1.25;
            float body = smoothstep(front, front - 0.18, vUv.y) * smoothstep(0.0, 0.12, front - vUv.y + 0.12);
            float edge = 1.0 - abs(vUv.x - 0.5) * 2.0;
            float fn = n(vec2(vP.x * 1.7, vP.z * 1.2 - uTime * 3.0)) * 0.6 + n(vec2(vP.x * 5.0, vP.z * 4.0 + uTime * 2.0)) * 0.4;
            float a = body * uAmt * (0.55 + 0.45 * fn) * smoothstep(0.0, 0.25, edge + 0.15) * (1.0 - uProg * 0.6);
            if (a < 0.01) discard;
            vec3 water = mix(vec3(0.10, 0.28, 0.33), vec3(0.92, 0.96, 0.97), smoothstep(0.45, 0.9, fn + (1.0 - smoothstep(front - 0.1, front, vUv.y)) * 0.6));
            gl_FragColor = vec4(water * uLight, a * 0.85);
          }`,
      });
      const gw = new THREE.Mesh(gg, gm); gw.userData.noMerge = true; gw.visible = false; gw.renderOrder = 5; gw.castShadow = false; root.add(gw);
      ud.greenWater = gw;
    }
  mergeStatic(root);
  root.traverse(o => { if (o.isMesh && o !== ud.greenWater) { o.castShadow = true; o.receiveShadow = true; } });
  root.userData = ud;
  return root;
}

// Merge static single-material meshes that sit directly under the root (big draw-call saving)
function mergeStatic(root) {
  const buckets = new Map(), remove = [];
  root.updateMatrixWorld(true);
  for (const o of root.children) {
    if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || o.userData.noMerge || o.children.length) continue;
    const g = o.geometry; if (!g.index || !g.attributes.normal || !g.attributes.uv) continue;
    const key = o.material.uuid;
    if (!buckets.has(key)) buckets.set(key, { mat: o.material, geos: [] });
    const gg = g.clone(); gg.applyMatrix4(o.matrix);
    for (const k of Object.keys(gg.attributes)) if (!['position', 'normal', 'uv'].includes(k)) gg.deleteAttribute(k);
    buckets.get(key).geos.push(gg); remove.push(o);
  }
  const done = new Set();
  for (const [key, { mat, geos }] of buckets) {
    if (geos.length < 2) continue;
    let merged = null;
    try { merged = mergeGeometries(geos, false); } catch (e) { merged = null; }
    if (!merged) continue;
    root.add(new THREE.Mesh(merged, mat)); done.add(key);
  }
  for (const o of remove) if (done.has(o.material.uuid)) root.remove(o);
}
