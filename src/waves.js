// Shared ocean wave spectrum (Gerstner waves). The same parameters drive the GPU ocean surface
// and the CPU buoyancy model, so boats ride the waves you actually see.
import { clamp } from './util.js';

export const NW = 12;
export const WL = [300, 210, 150, 105, 74, 52, 37, 26, 18, 12.5, 8.5, 5.5];
const SPREAD = [0, .32, -.28, .55, -.5, .18, -.8, .95, -.65, .42, -1.2, 1.4];
const G = 9.81;

export const waves = {
  amp: new Float32Array(NW), ampT: new Float32Array(NW),
  k: new Float32Array(NW), w: new Float32Array(NW),
  dx: new Float32Array(NW), dy: new Float32Array(NW), // direction (east, north)
  Q: new Float32Array(NW),
  phase: new Float64Array(NW),
  hs: 0.5, dirTo: 0, time: 0,
};
for (let i = 0; i < NW; i++) {
  waves.k[i] = 2 * Math.PI / WL[i];
  waves.w[i] = Math.sqrt(G * waves.k[i]);
  waves.phase[i] = i * 1.7;
}

// hs: significant wave height (m); dirTo: direction waves travel toward (radians, 0 = north, clockwise)
export function setSea(hs, dirTo, instant = false) {
  waves.hs = hs;
  const Tp = 3.2 * Math.sqrt(Math.max(0.1, hs)) + 2.2;
  const Lp = 1.56 * Tp * Tp;
  let sum = 0;
  const raw = [];
  for (let i = 0; i < NW; i++) {
    const r = Math.log(WL[i] / Lp);
    const wgt = Math.exp(-(r * r) / (2 * 0.55 * 0.55)) * Math.sqrt(WL[i]);
    raw.push(wgt); sum += wgt * wgt;
  }
  const target = hs * hs / 8; // sum a^2 = Hs^2/8
  const scale = Math.sqrt(target / (sum || 1));
  for (let i = 0; i < NW; i++) {
    let a = raw[i] * scale;
    a = Math.min(a, 0.13 / waves.k[i]);           // steepness limit
    a = Math.max(a, (i >= NW - 3 ? 0.035 : 0.004)); // background ripple
    waves.ampT[i] = a;
    if (instant) waves.amp[i] = a;
  }
  // direction changes smoothly
  let d = dirTo - waves.dirTo; d = Math.atan2(Math.sin(d), Math.cos(d));
  waves.dirTo += instant ? d : clamp(d, -0.002, 0.002);
}

// advance: dt real seconds for animation; de/dn = metres the floating origin moved
export function advanceWaves(dt, de, dn) {
  waves.time += dt;
  const ka = 1 - Math.exp(-dt / 6);
  for (let i = 0; i < NW; i++) {
    waves.amp[i] += (waves.ampT[i] - waves.amp[i]) * ka;
    const ang = waves.dirTo + SPREAD[i];
    waves.dx[i] = Math.sin(ang); waves.dy[i] = Math.cos(ang);
    waves.phase[i] = (waves.phase[i] + waves.k[i] * (waves.dx[i] * de + waves.dy[i] * dn)) % (Math.PI * 2);
    waves.Q[i] = clamp(0.75 / (waves.k[i] * waves.amp[i] * NW + 1e-6), 0, 1);
  }
}

// height at local (east, north) metres relative to the floating origin
export function waveHeight(e, n) {
  let h = 0;
  const t = waves.time;
  for (let i = 0; i < NW; i++) {
    const th = waves.k[i] * (waves.dx[i] * e + waves.dy[i] * n) - waves.w[i] * t + waves.phase[i];
    h += waves.amp[i] * Math.sin(th);
  }
  return h;
}
