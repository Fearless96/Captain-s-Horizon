// Human figures for crews, skippers and passengers.
// Anatomically shaped bodies: a torso with elliptical, front/back-asymmetric sections, muscle-
// profiled limbs, a sculpted head (nose, brow, eye sockets, cheekbones, lips, chin) with painted
// brows and lips, real eyeballs with irises, hands with fingers, and role-specific clothing.
// Everything is merged per material so each figure costs only a handful of draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const SKIN = ['#f3cfb3', '#e8bb98', '#d6a07a', '#b97c55', '#8d5a3b', '#5f3b27'];
const HAIR = ['#17110d', '#2a1d15', '#3f2a1c', '#5e3d24', '#8a5f36', '#b8925a', '#d9c08a', '#7d7a76', '#c4c1bb'];
const IRIS = ['#5a3a22', '#3b2616', '#4f6f8f', '#3d6b8a', '#5d7a4a', '#7a6a3a'];
const matCache = new Map();
function mat(col, rough = 0.8, metal = 0, extra) {
  const k = col + '|' + rough + '|' + metal + '|' + (extra ? JSON.stringify(extra) : '');
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial(Object.assign({ color: col, roughness: rough, metalness: metal }, extra || {})));
  return matCache.get(k);
}
let LOW = false; // low-detail crowd figures (harbour pedestrians): fewer segments, no fingers/eyes
const SG = (r, w = 32, h = 16, ...rest) => new THREE.SphereGeometry(r, LOW ? Math.max(6, w >> 1) : w, LOW ? Math.max(4, h >> 1) : h, ...rest);
const LOW_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
const UP = new THREE.Vector3(0, 1, 0);
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const gauss = (dx, dy, sx, sy) => Math.exp(-(dx * dx) / (sx * sx) - (dy * dy) / (sy * sy));

// roles → clothing
const OUTFITS = {
  skipper:  { top: '#1f3550', bottom: '#2a2f38', shoes: '#3a2a20', sleeves: 'long', collar: true },
  sailor:   { top: '#f2f2ee', bottom: '#2b3a55', shoes: '#e8e4da', sleeves: 'short', collar: true },
  deckhand: { top: '#e8641c', bottom: '#2c3440', shoes: '#1d1d1d', sleeves: 'long', hardhat: '#f2f2ee', boots: true },
  hivis:    { top: '#2c3440', bottom: '#2c3440', shoes: '#1d1d1d', sleeves: 'long', hardhat: '#f4c21a', vest: '#d8f02a', stripes: true, boots: true },
  fisher:   { top: '#3b4a5a', bottom: '#f0a020', shoes: '#2a2a2a', sleeves: 'long', cap: '#2a3b4f', bib: true, boots: true },
  officer:  { top: '#f4f4f2', bottom: '#1c2433', shoes: '#111', sleeves: 'short', cap: '#1c2433', collar: true, buttons: true, epaulettes: true },
  casual:   { top: '#3d6fb0', bottom: '#c9b48a', shoes: '#f0f0f0', sleeves: 'short' },
  local:    { top: '#2b3440', bottom: '#33435c', shoes: '#2a2622', sleeves: 'long' },
  tourist:  { top: '#e9e4d8', bottom: '#c9b48a', shoes: '#f0f0f0', sleeves: 'short', backpack: '#3d5a7a' },
  kayaker:  { top: '#c43b2b', bottom: '#2a2a2a', shoes: '#2a2a2a', sleeves: 'long', vest: '#f2b21a', lifejacket: true },
};
const CASUAL_TOPS = ['#3d6fb0', '#c43b2b', '#2f6b4a', '#e9e4d8', '#7a4a8a', '#d98c2a', '#334455', '#b0b8c0'];
const CASUAL_BOTTOMS = ['#c9b48a', '#2b3a55', '#3a3a3a', '#6b7b5a', '#e8e2d2'];
const JACKETS = ['#2b3440', '#4a3a2a', '#1f3550', '#5a2a2a', '#3a4a3a', '#6b6f73', '#c9a24a', '#20262e'];
const JEANS = ['#33435c', '#2b3a55', '#3a3a3a', '#4a4a52', '#5a4a3a'];

// ---- geometry helpers ----------------------------------------------------------------------
// Body of elliptical sections: keys [y, halfWidth, front (−z), back (+z)]; superellipse corners.
function sectionAt(keys, y) {
  if (y <= keys[0][0]) return keys[0];
  for (let i = 1; i < keys.length; i++) if (y <= keys[i][0]) {
    const a = keys[i - 1], b = keys[i], t = sstep(a[0], b[0], y) * 0.6 + ((y - a[0]) / (b[0] - a[0])) * 0.4;
    return [y, lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)];
  }
  return keys[keys.length - 1];
}
function shellGeo(keys, y0, y1, inflate = 0, rows = 22, cols = 28, capBottom = true, capTop = true) {
  if (LOW) { rows = Math.max(1, Math.round(rows / 3)); cols = 14; }
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= rows; i++) {
    const y = lerp(y0, y1, i / rows), [, hw, fr, bk] = sectionAt(keys, y);
    for (let j = 0; j <= cols; j++) {
      const a = j / cols * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const x = (hw + inflate) * Math.sign(c) * Math.abs(c) ** 0.82;
      const z = s < 0 ? -(fr + inflate) * Math.abs(s) ** 0.9 : (bk + inflate) * s ** 0.9;
      pos.push(x, y, z); uv.push(j / cols, i / rows);
    }
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const a = i * (cols + 1) + j, b = a + cols + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const cap = (row, y, top) => {
    const c = pos.length / 3; pos.push(0, y, 0); uv.push(0.5, top ? 1 : 0);
    for (let j = 0; j < cols; j++) { const a = row * (cols + 1) + j; if (top) idx.push(c, a + 1, a); else idx.push(c, a, a + 1); }
  };
  if (capBottom) cap(0, y0 - 0.004, false);
  if (capTop) cap(rows, y1 + 0.004, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// limb with a radius profile along its length (lathe along +y from the joint)
function limbGeo(len, prof, seg = 12) {
  if (LOW) seg = 6;
  const pts = [new THREE.Vector2(0.0005, 0)];
  prof.forEach(([t, r]) => pts.push(new THREE.Vector2(r, t * len)));
  pts.push(new THREE.Vector2(0.0005, len));
  return new THREE.LatheGeometry(pts, seg);
}

// Sculpted head. Local frame: x right, y up, face toward −z. Vertex colours paint lips, brows,
// cheeks and (optionally) stubble. faceZ(x, y) finds the face surface for placing the eyes.
function headGeo(f) {
  const g = LOW ? new THREE.SphereGeometry(1, 16, 12) : new THREE.SphereGeometry(1, 48, 36);
  const p = g.attributes.position, n = p.count;
  const col = new Float32Array(n * 3);
  const skin = new THREE.Color(f.skin), lip = new THREE.Color(f.lip), brow = new THREE.Color(f.brow), blush = new THREE.Color('#d0706a');
  const tmp = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const ux = p.getX(i), uy = p.getY(i), uz = p.getZ(i);
    let X = ux * 0.079 * f.w, Y = uy * 0.103, Z = uz * 0.098;
    const front = clamp(-uz, 0, 1), fr2 = front * front;
    if (uy < 0.1) { const k = (0.1 - uy) / 1.1; X *= 1 - (0.2 * f.jaw) * k * k; Z *= 1 - 0.18 * k * k * (1 - front); } // jaw & chin
    if (uz > 0) Z *= 1.04; // fuller back of the skull
    Z *= 1 - 0.08 * fr2;   // flatter face plane
    let dz = 0;
    dz += 0.019 * f.nose * gauss(X, Y + 0.008, 0.0095, 0.028) * fr2;      // nose bridge & ridge
    dz += 0.011 * f.nose * gauss(X, Y + 0.034, 0.014, 0.010) * fr2;       // nose tip
    dz += 0.004 * (gauss(X - 0.012, Y + 0.04, 0.007, 0.006) + gauss(X + 0.012, Y + 0.04, 0.007, 0.006)) * fr2; // nostrils
    dz += 0.0065 * f.browRidge * gauss(X, Y - 0.036, 0.05, 0.0085) * front;    // brow ridge
    dz -= 0.0095 * (gauss(X - 0.032, Y - 0.019, 0.015, 0.0105) + gauss(X + 0.032, Y - 0.019, 0.015, 0.0105)) * front; // eye sockets
    dz += 0.0055 * (gauss(X - 0.047, Y + 0.008, 0.017, 0.016) + gauss(X + 0.047, Y + 0.008, 0.017, 0.016)) * front; // cheekbones
    dz += 0.0058 * gauss(X, Y + 0.056, 0.019, 0.0062) * fr2;              // upper lip
    dz += 0.0052 * gauss(X, Y + 0.067, 0.016, 0.0058) * fr2;              // lower lip
    dz -= 0.0025 * gauss(X, Y + 0.0615, 0.02, 0.0018) * fr2;              // mouth line
    dz += 0.0085 * f.chin * gauss(X, Y + 0.091, 0.021, 0.014) * front;    // chin
    dz -= 0.004 * gauss(X, Y + 0.079, 0.02, 0.005) * front;               // chin crease
    Z -= dz;
    p.setXYZ(i, X, Y, Z);
    tmp.copy(skin);
    const lipW = gauss(X, Y + 0.0615, 0.017, 0.0085) * fr2;
    tmp.lerp(lip, clamp(lipW * 1.4, 0, 0.85));
    const browW = (gauss(X - 0.031, Y - 0.04, 0.017, 0.0034) + gauss(X + 0.031, Y - 0.04, 0.017, 0.0034)) * front;
    tmp.lerp(brow, clamp(browW * 1.5, 0, 0.9));
    const ch = (gauss(X - 0.045, Y + 0.025, 0.02, 0.018) + gauss(X + 0.045, Y + 0.025, 0.02, 0.018)) * front;
    tmp.lerp(blush, clamp(ch * 0.12, 0, 0.12));
    const sock = (gauss(X - 0.032, Y - 0.017, 0.016, 0.01) + gauss(X + 0.032, Y - 0.017, 0.016, 0.01)) * front;
    tmp.multiplyScalar(1 - 0.12 * clamp(sock, 0, 1));
    if (f.stubble) { const st = sstep(-0.02, -0.06, Y) * sstep(0.2, 0.6, front + 0.3) * (1 - lipW); tmp.lerp(brow, clamp(st * 0.28, 0, 0.28)); }
    col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  const faceZ = (x, y) => { let best = 1e9, bz = 0; for (let i = 0; i < n; i++) { const z = p.getZ(i); if (z > 0) continue; const d = (p.getX(i) - x) ** 2 + (p.getY(i) - y) ** 2; if (d < best) { best = d; bz = z; } } return bz; };
  return { g, faceZ };
}
// Hair / beard shell: the head shape pushed outwards; vertices outside the region sink into the
// skull so the hairline is a clean edge.
function shellFromHead(headG, keep, out = 0.008, outBack = 0.012) {
  const g = headG.clone(); g.deleteAttribute('color');
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const len = Math.hypot(x, y, z) || 1, a = Math.abs(Math.atan2(x, -z)); // 0 = face, π = back
    const k = keep(x, y, z, a);
    const o = k > 0 ? lerp(out, outBack, sstep(0.5, 2.5, a)) * k : -0.014;
    p.setXYZ(i, x + x / len * o, y + y / len * o * (y > 0 ? 1.1 : 1), z + z / len * o);
  }
  g.computeVertexNormals();
  return g;
}

export function makeHuman(opts = {}) {
  const r = opts.rng || Math.random;
  const pick = a => a[Math.floor(r() * a.length) % a.length];
  const role = opts.role || 'casual';
  const o = Object.assign({}, OUTFITS[role] || OUTFITS.casual, opts.outfit || {});
  if (role === 'casual' && !opts.top) { o.top = pick(CASUAL_TOPS); o.bottom = pick(CASUAL_BOTTOMS); }
  if (role === 'local' && !opts.top) { o.top = pick(JACKETS); o.bottom = pick(JEANS); }
  if (role === 'tourist' && !opts.top) { o.top = pick(CASUAL_TOPS); o.bottom = pick(CASUAL_BOTTOMS); o.backpack = r() < 0.6 ? pick(['#3d5a7a', '#c43b2b', '#2f6b4a', '#222']) : null; if (r() < 0.4) o.cap = pick(['#e8e2d2', '#2b3a55', '#c43b2b']); }
  LOW = opts.lod === 'low';
  if (opts.top) o.top = opts.top;
  const female = opts.female ?? r() < 0.35;
  const skin = opts.skin || pick(SKIN);
  const age = r();
  let hair = opts.hair || pick(HAIR);
  if (age > 0.8 && !opts.hair) hair = pick(['#8a8782', '#b9b6b0', '#d8d5cf']);
  const S = (opts.height || (female ? 1.65 : 1.78) + (r() - 0.5) * 0.1) / 1.78; // overall scale
  const bw = 0.92 + r() * 0.2; // build: slim … stocky
  const pose = opts.pose || 'stand';
  const parts = new Map(); // material → geometries
  const put = (m, g, matrix) => { if (matrix) g.applyMatrix4(matrix); if (!parts.has(m)) parts.set(m, []); parts.get(m).push(g); };
  const M = (pos, quat, scl) => new THREE.Matrix4().compose(pos || v3(0, 0, 0), quat || new THREE.Quaternion(), scl || v3(1, 1, 1));

  const shiny = o.bib || o.lifejacket;
  const mSkin = mat(skin, 0.58), mTop = mat(o.top, 0.88), mBot = mat(o.bottom, shiny ? 0.4 : 0.9);
  const mShoe = mat(o.boots ? '#1e1e1e' : o.shoes, o.boots ? 0.45 : 0.6), mHair = mat(hair, 0.85);
  const mFace = mat('#ffffff', 0.55, 0, { vertexColors: true });
  const mEyeW = mat('#f2efe8', 0.25), mIris = mat(pick(IRIS), 0.3), mPupil = mat('#0a0908', 0.2), mNail = mat('#e8c8b8', 0.4);
  const mBelt = mat('#2a2420', 0.5), mBuckle = mat('#b8b0a0', 0.3, 0.8), mGold = mat('#d4af37', 0.3, 0.8);

  // ---- pose: hip height and joint directions (figure faces −z) ----
  const P = {
    stand: { hipY: 0.94, thigh: v3(0.02, -1, 0.02), shin: v3(0, -1, 0.03), upper: v3(0.16, -1, 0.04), fore: v3(0.03, -1, -0.16), lean: 0, grip: 0.25 },
    helm:  { hipY: 0.94, thigh: v3(0.03, -1, 0.02), shin: v3(0, -1, 0.02), upper: v3(0.12, -0.75, -0.62), fore: v3(-0.12, -0.05, -1), lean: 0.06, grip: 0.8 },
    sit:   { hipY: 0.46, thigh: v3(0.08, -0.05, -1), shin: v3(0, -1, -0.12), upper: v3(0.15, -1, -0.2), fore: v3(-0.05, -0.35, -1), lean: 0.04, grip: 0.4 },
    row:   { hipY: 0.40, thigh: v3(0.1, 0.25, -1), shin: v3(0, -1, -0.35), upper: v3(0.32, -0.25, -1), fore: v3(0.05, -0.05, -1), lean: 0.18, grip: 0.95 },
    paddle:{ hipY: 0.12, thigh: v3(0.06, 0.08, -1), shin: v3(0, -0.15, -1), upper: v3(0.45, -0.5, -0.75), fore: v3(0.2, 0.4, -1), lean: 0.1, grip: 0.95 },
    walk:  { hipY: 0.93, thigh: v3(0.02, -1, 0), shin: v3(0, -1, 0.02), upper: v3(0.12, -1, 0.04), fore: v3(0.03, -1, -0.14), lean: 0.03, grip: 0.3 },
    wave:  { hipY: 0.94, thigh: v3(0.02, -1, 0.02), shin: v3(0, -1, 0.03), upper: v3(0.5, 0.85, 0), fore: v3(0.1, 1, -0.15), lean: 0, grip: 0.05 },
  }[pose] || {};
  const ph = pose === 'walk' ? (opts.phase ?? 0) : 0; // stride: −1 … 1
  const hipY = P.hipY - 0.025 * Math.abs(ph), lean = P.lean || 0;
  const torsoQ = new THREE.Quaternion().setFromAxisAngle(v3(1, 0, 0), -lean);
  const T = (x, y, z) => v3(x, y, z).applyQuaternion(torsoQ).add(v3(0, hipY, 0)); // point relative to the hips, on the upper body

  // ---- torso ----
  const keys = female ? [
    [-0.11, 0.085, 0.06, 0.06], [-0.07, 0.15, 0.085, 0.1], [-0.02, 0.172, 0.09, 0.118], [0.05, 0.168, 0.088, 0.108],
    [0.13, 0.128 * bw, 0.082 * bw, 0.078], [0.21, 0.133 * bw, 0.086, 0.078], [0.3, 0.148, 0.106, 0.084], [0.36, 0.152, 0.112, 0.086],
    [0.42, 0.155, 0.096, 0.086], [0.48, 0.166, 0.08, 0.08], [0.53, 0.142, 0.064, 0.07], [0.565, 0.085, 0.05, 0.055], [0.585, 0.05, 0.042, 0.046],
  ] : [
    [-0.11, 0.09, 0.065, 0.065], [-0.07, 0.15, 0.088, 0.1], [-0.02, 0.163, 0.09, 0.11], [0.05, 0.162 * bw, 0.09 * bw, 0.1],
    [0.13, 0.15 * bw, 0.094 * bw * bw, 0.086], [0.22, 0.156 * bw, 0.104 * bw, 0.086], [0.31, 0.172, 0.114, 0.09], [0.39, 0.18, 0.112, 0.096],
    [0.45, 0.192, 0.098, 0.094], [0.51, 0.18, 0.078, 0.084], [0.555, 0.11, 0.058, 0.062], [0.585, 0.058, 0.046, 0.05],
  ];
  const torsoM = () => M(v3(0, hipY, 0), torsoQ);
  const waist = o.bib ? 0.43 : 0.1;
  put(mBot, shellGeo(keys, -0.11, waist, 0.004, 12, 28, true, false), torsoM());
  put(mTop, shellGeo(keys, waist - 0.005, 0.585, 0.004, 20, 28, false, true), torsoM());
  if (o.bib) { // oilskin bib braces over the shirt
    for (const s of [-1, 1]) put(mBot, new THREE.BoxGeometry(0.035, 0.2, 0.012), M(T(s * 0.07, 0.5, -0.1), torsoQ.clone().multiply(new THREE.Quaternion().setFromAxisAngle(v3(1, 0, 0), -0.35))));
  } else {
    const bk = keys.map(k => [k[0], k[1], k[2], k[3]]);
    put(mBelt, shellGeo(bk, 0.075, 0.11, 0.009, 2, 28, false, false), torsoM());
    put(mBuckle, new THREE.BoxGeometry(0.04, 0.03, 0.008), M(T(0, 0.093, -sectionAt(keys, 0.093)[2] - 0.015), torsoQ));
  }
  if (o.vest) { // life jacket / hi-vis vest over the chest
    const thick = o.lifejacket ? 0.026 : 0.01;
    const vm = mat(o.vest, o.lifejacket ? 0.5 : 0.65);
    put(vm, shellGeo(keys, 0.14, 0.53, thick, 12, 28, false, false), torsoM());
    if (o.stripes) for (const y of [0.22, 0.36]) put(mat('#d8dde0', 0.2, 0.6), shellGeo(keys, y, y + 0.025, thick + 0.003, 1, 28, false, false), torsoM());
  }
  if (o.collar) for (const s of [-1, 1])
    put(mTop, new THREE.BoxGeometry(0.06, 0.008, 0.045), M(T(s * 0.04, 0.575, -0.035), torsoQ.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, s * 0.5, s * 0.35)))));
  if (o.buttons) for (let k = 0; k < 4; k++) { const y = 0.16 + k * 0.1; put(mGold, SG(0.007, 6, 4), M(T(0, y, -sectionAt(keys, y)[2] - 0.006))); }
  if (o.epaulettes) for (const s of [-1, 1]) {
    const q = torsoQ.clone().multiply(new THREE.Quaternion().setFromAxisAngle(v3(0, 0, 1), s * -0.45));
    put(mat('#111827', 0.6), new THREE.BoxGeometry(0.05, 0.012, 0.11), M(T(s * 0.12, 0.535, 0), q));
    put(mGold, new THREE.BoxGeometry(0.052, 0.014, 0.012), M(T(s * 0.12, 0.535, -0.02), q));
  }

  // ---- neck & head ----
  put(mSkin, limbGeo(0.1, [[0, female ? 0.046 : 0.056], [0.5, female ? 0.04 : 0.05], [1, female ? 0.042 : 0.05]], 14), M(T(0, 0.55, 0.008), torsoQ));
  const headQ = torsoQ.clone().multiply(new THREE.Quaternion().setFromAxisAngle(v3(1, 0, 0), pose === 'row' ? 0.15 : 0.02));
  const headC = T(0, 0.705, -0.006);
  const browCol = new THREE.Color(hair).multiplyScalar(age > 0.8 ? 0.7 : 0.85).getStyle();
  const face = {
    w: female ? 0.95 : 1.0 + (r() - 0.5) * 0.06, jaw: female ? 1.15 : 0.8 + r() * 0.3, nose: (female ? 0.85 : 1) * (0.9 + r() * 0.3),
    browRidge: female ? 0.6 : 1 + r() * 0.3, chin: female ? 0.8 : 1 + r() * 0.3, skin,
    lip: new THREE.Color(skin).lerp(new THREE.Color(female ? '#b5545a' : '#a0605a'), female ? 0.5 : 0.35).getStyle(), brow: browCol, stubble: !female && r() < 0.35,
  };
  const head = headGeo(face);
  const HM = () => M(headC, headQ);
  const H = (x, y, z) => v3(x, y, z).applyQuaternion(headQ).add(headC);
  put(mFace, head.g.clone(), HM());
  if (!LOW) for (const s of [-1, 1]) {
    const ex = s * 0.031 * face.w, ey = 0.019, ez = head.faceZ(ex, ey) + 0.0098;
    put(mEyeW, SG(0.0118, 14, 10), M(H(ex, ey, ez)));
    const iq = headQ.clone().multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.PI));
    put(mIris, new THREE.CircleGeometry(0.0058, 14), M(H(ex, ey, ez - 0.0114), iq));
    put(mPupil, new THREE.CircleGeometry(0.0026, 10), M(H(ex, ey, ez - 0.0117), iq));
    put(mSkin, SG(0.0128, 14, 6, 0, Math.PI * 2, 0, Math.PI * 0.36), M(H(ex, ey + 0.0005, ez), headQ.clone().multiply(new THREE.Quaternion().setFromAxisAngle(v3(1, 0, 0), -0.55)))); // upper eyelid
    put(mSkin, SG(0.03, 12, 8), M(H(s * 0.074 * face.w, 0.005, 0.012), headQ.clone().multiply(new THREE.Quaternion().setFromAxisAngle(UP, s * 0.35)), v3(0.28, 0.95, 0.62))); // ear
  }
  // hair
  const style = opts.hairStyle || (female ? pick(['long', 'long', 'bob', 'bun', 'pony']) : (age > 0.75 && r() < 0.5 ? 'receding' : r() < 0.12 ? 'buzz' : 'short'));
  const hairFront = style === 'receding' ? 0.082 : female ? 0.06 : 0.066;
  const hairline = (y, a) => {
    if (a < 0.75) return y > hairFront ? 1 : 0;                                   // forehead
    if (a < 1.75) return y > lerp(hairFront, 0.022, sstep(0.75, 1.3, a)) ? 1 : 0; // temples → above the ears
    return y > lerp(0.022, style === 'long' || style === 'bob' ? -0.075 : -0.058, sstep(1.75, 2.6, a)) ? 1 : 0; // nape
  };
  if (!o.hardhat || style !== 'buzz') {
    const thick = style === 'buzz' ? 0.003 : female ? 0.011 : 0.008;
    put(mHair, shellFromHead(head.g, (x, y, z, a) => hairline(y, a), thick, thick * 1.6), HM());
    if (style === 'long') put(mHair, new THREE.CylinderGeometry(0.083, 0.1, 0.2, 18, 1, true, Math.PI * 0.62, Math.PI * 0.76), M(H(0, -0.1, 0.018), headQ, v3(1, 1, 0.85)));
    if (style === 'bob') put(mHair, new THREE.CylinderGeometry(0.09, 0.094, 0.085, 18, 1, true, Math.PI * 0.58, Math.PI * 0.84), M(H(0, -0.045, 0.01), headQ, v3(0.98, 1, 0.98)));
    if (style === 'bun') put(mHair, SG(0.036, 12, 10), M(H(0, 0.05, 0.1)));
    if (style === 'pony') put(mHair, limbGeo(0.17, [[0, 0.022], [0.3, 0.026], [1, 0.008]], 10), M(H(0, 0.02, 0.105), headQ.clone().multiply(new THREE.Quaternion().setFromAxisAngle(v3(1, 0, 0), Math.PI * 0.9))));
  }
  if (!female && r() < 0.22) // beard
    put(mHair, shellFromHead(head.g, (x, y, z, a) => {
      if (a > 1.75) return 0;
      const jawline = y < -0.03 + (a > 1.2 ? 0.035 : 0);              // sideburns run up to the ears
      const belowLip = y < -0.074 || Math.abs(x) > 0.03;              // chin & jaw, mouth stays clear
      const moustache = Math.abs(x) < 0.026 && y < -0.046 && y > -0.054;
      return (jawline && belowLip) || moustache ? 1 : 0;
    }, 0.0045, 0.003), HM());
  if (o.hardhat) {
    const hm = mat(o.hardhat, 0.35);
    put(hm, SG(0.112, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), M(H(0, 0.03, 0.006), headQ, v3(0.92, 0.95, 1.06)));
    put(hm, new THREE.CylinderGeometry(0.122, 0.128, 0.012, 22), M(H(0, 0.03, -0.004), headQ, v3(0.9, 1, 1.1)));
    put(hm, new THREE.BoxGeometry(0.012, 0.02, 0.2), M(H(0, 0.138, 0.005), headQ));
  } else if (o.cap) {
    const cm = mat(o.cap, 0.85);
    put(cm, SG(0.107, 20, 8, 0, Math.PI * 2, 0, Math.PI * 0.46), M(H(0, 0.03, 0.006), headQ, v3(0.92, 0.92, 1.04)));
    put(cm, new THREE.CylinderGeometry(0.068, 0.068, 0.008, 16, 1, false, Math.PI * 0.5, Math.PI), M(H(0, 0.04, -0.095), headQ.clone().multiply(new THREE.Quaternion().setFromAxisAngle(v3(1, 0, 0), 0.12)), v3(1.15, 1, 0.95)));
    if (role === 'officer') put(mGold, new THREE.BoxGeometry(0.035, 0.022, 0.004), M(H(0, 0.065, -0.1), headQ));
  }

  // ---- arms & hands ----
  const shY = female ? 0.49 : 0.5;
  for (const s of [-1, 1]) {
    const shW = sectionAt(keys, 0.45)[1];
    const sh = T(s * (shW - 0.035), shY, 0.004);
    const wave = pose === 'wave' && s < 0; // only the right hand waves
    const upD = (pose === 'wave' && !wave ? v3(s * 0.16, -1, 0.04) : (() => { const u = P.upper.clone(); u.x *= s; u.z += s * ph * 0.5; return u; })()).normalize();
    const foD = (pose === 'wave' && !wave ? v3(s * 0.03, -1, -0.16) : (() => { const f = P.fore.clone(); f.x *= s; f.z += s * ph * 0.3 - Math.abs(ph) * 0.15; return f; })()).normalize();
    const L1 = 0.29, L2 = 0.255;
    const el = sh.clone().addScaledVector(upD, L1), wr = el.clone().addScaledVector(foD, L2);
    const qU = new THREE.Quaternion().setFromUnitVectors(UP, upD), qF = new THREE.Quaternion().setFromUnitVectors(UP, foD);
    const k = female ? 0.86 : bw;
    put(mTop, SG(0.058 * k, 14, 10), M(sh, qU, v3(1, 1.05, 0.95))); // deltoid
    const upperArm = [[0, 0.054 * k], [0.25, 0.052 * k], [0.55, 0.047 * k], [0.85, 0.041 * k], [1, 0.039 * k]];
    const foreArm = [[0, 0.04 * k], [0.22, 0.044 * k], [0.6, 0.035 * k], [1, 0.028 * k]];
    if (o.sleeves === 'short') {
      put(mTop, limbGeo(L1 * 0.5, [[0, 0.062 * k], [0.6, 0.058 * k], [1, 0.055 * k]]), M(sh, qU));
      put(mSkin, limbGeo(L1, upperArm), M(sh, qU));
      put(mSkin, limbGeo(L2, foreArm), M(el, qF));
      put(mSkin, SG(0.039 * k, 10, 8), M(el));
    } else {
      put(mTop, limbGeo(L1, upperArm.map(([t, rr]) => [t, rr + 0.007])), M(sh, qU));
      put(mTop, SG(0.046 * k, 10, 8), M(el));
      put(mTop, limbGeo(L2 - 0.03, foreArm.map(([t, rr]) => [t, rr + 0.008])), M(el, qF));
      put(mSkin, limbGeo(L2, foreArm), M(el, qF));
    }
    // hand: palm, four fingers curling toward the palm, thumb toward the front
    const grip = wave ? 0.05 : P.grip ?? 0.3;
    let side = v3(-s, 0, 0).applyQuaternion(torsoQ).projectOnPlane(foD);
    if (side.lengthSq() < 1e-4) side = v3(0, 0, 1).projectOnPlane(foD);
    side.normalize();
    const right = new THREE.Vector3().crossVectors(foD, side).normalize();
    const hq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, foD, side));
    const HL = (x, y, z) => v3(x, y, z).applyQuaternion(hq).add(wr);
    const hk = female ? 0.9 : 1;
    put(mSkin, SG(0.03 * hk, 12, 8), M(HL(0, 0.045 * hk, 0), hq, v3(1.25, 1.5, 0.55)));
    if (LOW) continue; // crowd figures: the palm alone reads as a hand at a distance
    for (let f = 0; f < 4; f++) {
      const fx = s * (0.021 - f * 0.014) * hk, fl = [0.042, 0.048, 0.045, 0.036][f] * hk;
      const base = HL(fx, 0.085 * hk, 0);
      const fd = v3(0, Math.cos(grip * 1.4), Math.sin(grip * 1.4) * 0.9).applyQuaternion(hq).normalize();
      put(mSkin, new THREE.CapsuleGeometry(0.0082 * hk, fl, 3, 6), M(base.clone().addScaledVector(fd, fl * 0.55), new THREE.Quaternion().setFromUnitVectors(UP, fd)));
      if (grip > 0.6) { const fd2 = v3(0, -0.3, 1).applyQuaternion(hq).normalize(); put(mSkin, new THREE.CapsuleGeometry(0.0078 * hk, fl * 0.5, 3, 6), M(base.clone().addScaledVector(fd, fl).addScaledVector(fd2, fl * 0.3), new THREE.Quaternion().setFromUnitVectors(UP, fd2))); }
      else put(mNail, SG(0.0055 * hk, 6, 4), M(base.clone().addScaledVector(fd, fl * 1.05).addScaledVector(side, -0.004), null, v3(1, 1, 0.5)));
    }
    const td = v3(s * 0.5, 0.6, 0.45 + grip * 0.3).applyQuaternion(hq).normalize();
    put(mSkin, new THREE.CapsuleGeometry(0.0095 * hk, 0.038 * hk, 3, 6), M(HL(s * 0.028 * hk, 0.03 * hk, 0.008).addScaledVector(td, 0.024), new THREE.Quaternion().setFromUnitVectors(UP, td)));
  }

  // ---- legs & shoes ----
  for (const s of [-1, 1]) {
    const hp = v3(s * 0.085, hipY - 0.03, 0.004);
    const th = P.thigh.clone(); th.x *= s;
    const sn = P.shin.clone(); sn.x *= s;
    if (ph) { th.z = -s * ph * 0.44; sn.z = th.z > 0 ? th.z + 0.5 * Math.abs(ph) : th.z * 0.35; }
    th.normalize(); sn.normalize();
    const L1 = 0.44, L2 = 0.42;
    const kn = hp.clone().addScaledVector(th, L1), an = kn.clone().addScaledVector(sn, L2);
    const qT = new THREE.Quaternion().setFromUnitVectors(UP, th), qS = new THREE.Quaternion().setFromUnitVectors(UP, sn);
    const k = female ? 0.95 : bw;
    put(mBot, limbGeo(L1, [[0, 0.088 * k], [0.3, 0.08 * k], [0.7, 0.066 * k], [1, 0.058 * k]], 14), M(hp, qT));
    put(mBot, SG(0.058 * k, 12, 8), M(kn));
    const bootTop = o.boots ? 0.45 : 1;
    put(mBot, limbGeo(L2 * bootTop, [[0, 0.058 * k], [0.3, 0.06 * k], [0.8, 0.054 * k], [1, 0.053 * k]], 14), M(kn, qS));
    if (o.boots) put(mShoe, limbGeo(L2 * 0.58, [[0, 0.061 * k], [0.5, 0.059 * k], [1, 0.061 * k]], 14), M(kn.clone().addScaledVector(sn, L2 * 0.42), qS));
    // shoe: shaped upper + sole, pointing forward (−z)
    const fwd = v3(0, 0, -1).projectOnPlane(sn);
    if (fwd.lengthSq() < 0.05) fwd.set(0, 1, 0).projectOnPlane(sn);
    fwd.normalize();
    const fq = new THREE.Quaternion().setFromUnitVectors(v3(0, 0, -1), fwd);
    const footC = an.clone().addScaledVector(sn, 0.035).addScaledVector(fwd, 0.055);
    const fs = female ? 0.9 : 1;
    put(mShoe, SG(0.05, 14, 10), M(footC.clone().addScaledVector(fwd, 0.01), fq, v3(0.85 * fs, 0.62, 2.0 * fs)));
    put(mat('#222222', 0.7), new THREE.BoxGeometry(0.084, 0.018, 0.255), M(footC.clone().addScaledVector(sn, 0.026).addScaledVector(fwd, 0.005), fq, v3(fs, 1, fs)));
  }

  if (o.backpack) { // day pack on the back with straps
    const bm = mat(o.backpack, 0.8);
    put(bm, new THREE.BoxGeometry(0.26, 0.36, 0.13), M(T(0, 0.33, sectionAt(keys, 0.33)[3] + 0.055), torsoQ));
    for (const sx of [-1, 1]) put(bm, new THREE.BoxGeometry(0.035, 0.34, 0.012), M(T(sx * 0.085, 0.36, -sectionAt(keys, 0.36)[2] - 0.004), torsoQ));
  }

  // ---- merge per material ----
  const grp = new THREE.Group();
  if (LOW) { // one vertex-coloured mesh: a single draw call per figure
    const list = [];
    for (const [m, geos] of parts) for (const g0 of geos) {
      const g = g0.index ? g0.toNonIndexed() : g0;
      for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(a)) g.deleteAttribute(a);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.color) { const cc = m.color, n = g.attributes.position.count, arr = new Float32Array(n * 3); for (let i = 0; i < n; i++) { arr[i * 3] = cc.r; arr[i * 3 + 1] = cc.g; arr[i * 3 + 2] = cc.b; } g.setAttribute('color', new THREE.BufferAttribute(arr, 3)); }
      list.push(g);
    }
    const g = mergeGeometries(list, false);
    const mesh = new THREE.Mesh(g, LOW_MAT); mesh.castShadow = true; grp.add(mesh);
    LOW = false;
    grp.scale.setScalar(S); grp.userData.noMerge = true; grp.userData.isHuman = true;
    return grp;
  }
  for (const [m, geos] of parts) {
    const list = geos.map(g => {
      if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
      for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(a)) g.deleteAttribute(a);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (!g.attributes.normal) g.computeVertexNormals();
      return g;
    });
    let g = null; try { g = mergeGeometries(list, false); } catch (e) { g = null; }
    if (g) { const mesh = new THREE.Mesh(g, m); mesh.castShadow = true; grp.add(mesh); }
    else for (const x of list) { const mesh = new THREE.Mesh(x, m); mesh.castShadow = true; grp.add(mesh); }
  }
  grp.scale.setScalar(S);
  grp.userData.noMerge = true;
  grp.userData.isHuman = true;
  return grp;
}
