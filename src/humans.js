// Articulated human figures for crews, skippers and passengers.
// Built from smooth primitives posed with simple forward kinematics, then merged per material
// (skin, top, trousers, shoes, hair, gear) so each figure costs only a handful of draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const SKIN = ['#f1c7a5', '#e3b08c', '#c98e66', '#a86f4c', '#7d4f35', '#5a3825'];
const HAIR = ['#1b1512', '#2e2119', '#4a3020', '#7a5230', '#b58a52', '#d6c08c', '#8a8a86', '#c9c6c0'];
const matCache = new Map();
function mat(col, rough = 0.75, metal = 0) {
  const k = col + rough + metal;
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color: col, roughness: rough, metalness: metal }));
  return matCache.get(k);
}
const UP = new THREE.Vector3(0, 1, 0);
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

// roles → clothing
const OUTFITS = {
  skipper:   { top: '#1f3550', bottom: '#2a2f38', shoes: '#3a2a20', sleeves: 'long' },
  sailor:    { top: '#f2f2ee', bottom: '#2b3a55', shoes: '#e8e4da', sleeves: 'short' },
  deckhand:  { top: '#e8641c', bottom: '#2c3440', shoes: '#1d1d1d', sleeves: 'long', hardhat: '#f2f2ee', vest: null },
  hivis:     { top: '#2c3440', bottom: '#2c3440', shoes: '#1d1d1d', sleeves: 'long', hardhat: '#f4c21a', vest: '#d8f02a' },
  fisher:    { top: '#f0a020', bottom: '#f0a020', shoes: '#2a2a2a', sleeves: 'long', cap: '#2a3b4f', oilskin: true },
  officer:   { top: '#f4f4f2', bottom: '#1c2433', shoes: '#111', sleeves: 'short', cap: '#1c2433' },
  casual:    { top: '#3d6fb0', bottom: '#c9b48a', shoes: '#f0f0f0', sleeves: 'short' },
  kayaker:   { top: '#c43b2b', bottom: '#2a2a2a', shoes: '#2a2a2a', sleeves: 'long', vest: '#f2b21a' },
};

export function makeHuman(opts = {}) {
  const r = opts.rng || Math.random;
  const pick = a => a[Math.floor(r() * a.length) % a.length];
  const o = Object.assign({}, OUTFITS[opts.role || 'casual'] || OUTFITS.casual, opts.outfit || {});
  if (opts.top) o.top = opts.top;
  const skin = opts.skin || pick(SKIN), hair = opts.hair || pick(HAIR);
  const female = opts.female ?? r() < 0.35;
  const S = (opts.height || (female ? 1.66 : 1.78) + (r() - 0.5) * 0.08) / 1.78; // overall scale
  const pose = opts.pose || 'stand';
  const parts = new Map(); // material → geometries
  const put = (m, g, matrix) => { g.applyMatrix4(matrix); if (!parts.has(m)) parts.set(m, []); parts.get(m).push(g); };
  const M = (pos, quat, scl) => new THREE.Matrix4().compose(pos || v3(0, 0, 0), quat || new THREE.Quaternion(), scl || v3(1, 1, 1));

  const mSkin = mat(skin, 0.6), mTop = mat(o.top, o.oilskin ? 0.35 : 0.85), mBot = mat(o.bottom, o.oilskin ? 0.35 : 0.85);
  const mShoe = mat(o.shoes, 0.5), mHair = mat(hair, 0.9), mDark = mat('#1a1410', 0.4), mWhite = mat('#f4f1ea', 0.4), mLip = mat('#a8605a', 0.6);

  // limb between two points (tapered), with a ball at the far joint
  const limb = (m, a, b, r0, r1, seg = 10) => {
    const d = b.clone().sub(a), len = d.length();
    const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, true);
    const q = new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize());
    put(m, g, M(a.clone().add(b).multiplyScalar(0.5), q));
    put(m, new THREE.SphereGeometry(r1, seg, 6), M(b));
    return b;
  };
  const ball = (m, p, rad, sx = 1, sy = 1, sz = 1, seg = 12) => put(m, new THREE.SphereGeometry(rad, seg, Math.max(6, seg * 0.75 | 0)), M(p, null, v3(sx, sy, sz)));

  // ---- pose: hip height and joint directions (figure faces −z) ----
  const P = {
    stand: { hipY: 0.93, thigh: v3(0, -1, 0.03), shin: v3(0, -1, 0.02), upper: v3(0.18, -1, 0.06), fore: v3(0.06, -1, -0.18), lean: 0 },
    helm:  { hipY: 0.93, thigh: v3(0, -1, 0.02), shin: v3(0, -1, 0.02), upper: v3(0.12, -0.75, -0.62), fore: v3(-0.12, -0.05, -1), lean: 0.06 },
    sit:   { hipY: 0.46, thigh: v3(0.08, -0.05, -1), shin: v3(0, -1, -0.12), upper: v3(0.15, -1, -0.2), fore: v3(-0.05, -0.35, -1), lean: 0.04 },
    row:   { hipY: 0.40, thigh: v3(0.1, 0.25, -1), shin: v3(0, -1, -0.35), upper: v3(0.32, -0.25, -1), fore: v3(0.05, -0.05, -1), lean: 0.18 },
    paddle:{ hipY: 0.12, thigh: v3(0.06, 0.08, -1), shin: v3(0, -0.15, -1), upper: v3(0.45, -0.5, -0.75), fore: v3(0.2, 0.4, -1), lean: 0.1 },
    wave:  { hipY: 0.93, thigh: v3(0, -1, 0.03), shin: v3(0, -1, 0.02), upper: v3(0.5, 0.85, 0), fore: v3(0.1, 1, -0.15), lean: 0 },
  }[pose] || {};
  const hipY = P.hipY;
  const lean = P.lean || 0; // torso leans forward (radians)
  const torsoQ = new THREE.Quaternion().setFromAxisAngle(v3(1, 0, 0), -lean);
  const T = (x, y, z) => v3(x, y - hipY, z).applyQuaternion(torsoQ).add(v3(0, hipY, 0)); // point on the upper body (rotates about the hips)

  // ---- torso (lathe: hips → chest → shoulders), flattened front-to-back ----
  const prof = female
    ? [[0.001, -0.08], [0.15, -0.07], [0.172, 0.0], [0.15, 0.1], [0.128, 0.18], [0.15, 0.3], [0.158, 0.4], [0.15, 0.48], [0.1, 0.56], [0.045, 0.6]]
    : [[0.001, -0.08], [0.145, -0.07], [0.158, 0.0], [0.148, 0.1], [0.14, 0.2], [0.162, 0.32], [0.175, 0.43], [0.168, 0.5], [0.11, 0.57], [0.05, 0.61]];
  const split = 4; // indices below → trousers, above → top
  const lower = prof.slice(0, split + 1).map(([x, y]) => new THREE.Vector2(x, y));
  const upper = prof.slice(split).map(([x, y]) => new THREE.Vector2(x, y));
  const torsoM = M(v3(0, hipY, 0), torsoQ, v3(1, 1, 0.64));
  put(mBot, new THREE.LatheGeometry(lower, 16), torsoM.clone());
  put(mTop, new THREE.LatheGeometry(upper, 16), torsoM.clone());
  if (female) for (const s of [-1, 1]) ball(mTop, T(s * 0.07, hipY + 0.4, -0.075), 0.065, 1, 0.85, 0.8);
  if (o.vest) { // life jacket / hi-vis vest over the chest
    const vp = prof.slice(3, 9).map(([x, y]) => new THREE.Vector2(x + 0.022, y));
    put(mat(o.vest, 0.55), new THREE.LatheGeometry(vp, 16), M(v3(0, hipY, 0), torsoQ, v3(1, 1, 0.7)));
  }
  // belt
  put(mat('#2a2420', 0.5), new THREE.CylinderGeometry(0.152, 0.152, 0.04, 16, 1, true), M(T(0, hipY + 0.07, 0), torsoQ, v3(1, 1, 0.66)));

  // ---- neck & head ----
  const neckB = T(0, hipY + 0.58, 0.005), neckT = T(0, hipY + 0.68, 0.0);
  limb(mSkin, neckB, neckT, 0.052, 0.047);
  const headC = T(0, hipY + 0.775, -0.005);
  const headQ = torsoQ.clone();
  const H = (x, y, z) => v3(x, y, z).applyQuaternion(headQ).add(headC);
  ball(mSkin, headC, 0.1, 0.86, 1.08, 0.98, 20);
  ball(mSkin, H(0, -0.055, -0.022), 0.072, 0.9, 0.72, 0.9, 14); // jaw
  put(mSkin, new THREE.ConeGeometry(0.017, 0.045, 8), M(H(0, -0.005, -0.1), new THREE.Quaternion().setFromAxisAngle(v3(1, 0, 0), -Math.PI / 2 + 0.25))); // nose
  for (const s of [-1, 1]) {
    ball(mSkin, H(s * 0.086, 0.0, 0.005), 0.024, 0.45, 1, 0.75, 8);             // ears
    ball(mWhite, H(s * 0.034, 0.022, -0.083), 0.012, 1, 0.8, 0.6, 8);           // eyes
    ball(mDark, H(s * 0.034, 0.022, -0.091), 0.006, 1, 1, 0.5, 6);              // pupils
    put(mHair, new THREE.BoxGeometry(0.03, 0.007, 0.008), M(H(s * 0.035, 0.042, -0.089), new THREE.Quaternion().setFromAxisAngle(v3(0, 0, 1), s * -0.12)));
  }
  put(mLip, new THREE.BoxGeometry(0.032, 0.008, 0.01), M(H(0, -0.058, -0.083)));
  // hair
  const hairLen = female ? (r() < 0.6 ? 'long' : 'bob') : (r() < 0.15 ? 'bald' : 'short');
  if (hairLen !== 'bald') {
    put(mHair, new THREE.SphereGeometry(0.106, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), M(H(0, 0.012, 0.004), headQ, v3(0.9, 1.08, 1.02)));
    put(mHair, new THREE.SphereGeometry(0.104, 16, 10, Math.PI * 0.15, Math.PI * 0.7, Math.PI * 0.45, Math.PI * 0.25), M(H(0, 0.006, 0.006), headQ, v3(0.9, 1.08, 1.02)));
    if (hairLen === 'long') put(mHair, new THREE.CylinderGeometry(0.085, 0.1, 0.2, 14, 1, true, Math.PI * 0.6, Math.PI * 0.8), M(H(0, -0.09, 0.02), headQ, v3(1, 1, 0.9)));
    if (hairLen === 'bob') put(mHair, new THREE.CylinderGeometry(0.098, 0.102, 0.09, 14, 1, true, Math.PI * 0.55, Math.PI * 0.9), M(H(0, -0.035, 0.01), headQ, v3(0.92, 1, 1)));
  } else if (r() < 0.5) put(mHair, new THREE.SphereGeometry(0.103, 16, 8, 0, Math.PI * 2, Math.PI * 0.32, Math.PI * 0.2), M(H(0, 0, 0.004), headQ, v3(0.9, 1.08, 1.02)));
  if (!female && r() < 0.3) ball(mHair, H(0, -0.07, -0.03), 0.07, 0.95, 0.75, 0.95, 12); // beard
  // headgear
  if (o.hardhat) {
    const hm = mat(o.hardhat, 0.35);
    put(hm, new THREE.SphereGeometry(0.115, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), M(H(0, 0.03, 0.003), headQ, v3(0.95, 0.95, 1.05)));
    put(hm, new THREE.CylinderGeometry(0.135, 0.135, 0.012, 20), M(H(0, 0.03, -0.005), headQ, v3(0.92, 1, 1.08)));
  } else if (o.cap) {
    const cm = mat(o.cap, 0.8);
    put(cm, new THREE.SphereGeometry(0.11, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.45), M(H(0, 0.03, 0.004), headQ, v3(0.92, 0.9, 1.02)));
    put(cm, new THREE.CylinderGeometry(0.07, 0.07, 0.01, 16, 1, false, Math.PI * 0.5, Math.PI), M(H(0, 0.045, -0.1), headQ.clone().multiply(new THREE.Quaternion().setFromAxisAngle(v3(1, 0, 0), 0.15)), v3(1.1, 1, 0.9)));
  }

  // ---- arms ----
  for (const s of [-1, 1]) {
    const sh = T(s * 0.175, hipY + 0.5, 0.0);
    ball(mTop, sh.clone().add(v3(-s * 0.008, -0.012, 0)), 0.056, 1, 0.92, 0.85);
    const up = P.upper.clone(); up.x *= s; up.normalize().applyQuaternion(pose === 'stand' || pose === 'wave' ? new THREE.Quaternion() : new THREE.Quaternion());
    const fo = P.fore.clone(); fo.x *= s; fo.normalize();
    const wave = pose === 'wave' && s < 0; // only the right hand waves
    const upD = pose === 'wave' && !wave ? v3(s * 0.18, -1, 0.06).normalize() : up;
    const foD = pose === 'wave' && !wave ? v3(s * 0.06, -1, -0.18).normalize() : fo;
    const el = sh.clone().addScaledVector(upD, 0.29 * 1);
    limb(mTop, sh, el, 0.058, 0.047);
    const wr = el.clone().addScaledVector(foD, 0.25);
    const sleeveEnd = o.sleeves === 'short' ? el.clone().addScaledVector(foD, 0.02) : wr.clone().addScaledVector(foD, -0.03);
    if (o.sleeves === 'short') { limb(mSkin, el, wr, 0.043, 0.034); put(mTop, new THREE.CylinderGeometry(0.052, 0.056, 0.09, 10, 1, true), M(sh.clone().addScaledVector(upD, 0.2), new THREE.Quaternion().setFromUnitVectors(UP, upD))); }
    else { limb(mTop, el, sleeveEnd, 0.045, 0.038); limb(mSkin, sleeveEnd, wr, 0.034, 0.033); }
    // hand: palm + fingers block + thumb
    const hq = new THREE.Quaternion().setFromUnitVectors(UP, foD);
    put(mSkin, new THREE.CapsuleGeometry(0.03, 0.06, 4, 8), M(wr.clone().addScaledVector(foD, 0.055), hq, v3(1, 1, 0.55)));
    put(mSkin, new THREE.CapsuleGeometry(0.012, 0.035, 3, 6), M(wr.clone().addScaledVector(foD, 0.035).add(v3(-s * 0.025, 0, -0.012)), hq));
  }

  // ---- legs ----
  for (const s of [-1, 1]) {
    const hp = v3(s * 0.088, hipY - 0.02, 0);
    const th = P.thigh.clone(); th.x *= s; th.normalize();
    const sn = P.shin.clone(); sn.x *= s; sn.normalize();
    const kn = hp.clone().addScaledVector(th, 0.44);
    limb(mBot, hp, kn, 0.082, 0.058);
    const an = kn.clone().addScaledVector(sn, 0.42);
    limb(mBot, kn, an, 0.057, 0.045);
    // shoe pointing forward (−z)
    const foot = an.clone().add(v3(0, -0.04, -0.06));
    put(mShoe, new THREE.CapsuleGeometry(0.045, 0.16, 4, 10), M(foot, new THREE.Quaternion().setFromAxisAngle(v3(1, 0, 0), Math.PI / 2), v3(1, 1, 0.62)));
  }

  // ---- merge per material ----
  const grp = new THREE.Group();
  for (const [m, geos] of parts) {
    let g = null; try { g = mergeGeometries(geos.map(x => x.index ? x : x), false); } catch (e) { g = null; }
    if (g) { const mesh = new THREE.Mesh(g, m); mesh.castShadow = true; grp.add(mesh); }
    else for (const x of geos) { const mesh = new THREE.Mesh(x, m); mesh.castShadow = true; grp.add(mesh); }
  }
  grp.scale.setScalar(S);
  grp.userData.noMerge = true;
  grp.userData.isHuman = true;
  return grp;
}
