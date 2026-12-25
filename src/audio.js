// Procedural sound, modelled on how the real machinery and surroundings sound.
//
// Engines
//   Every combustion engine is synthesised from its firing frequency, the rate of power strokes:
//     f = rpm / 60 × cylinders / (4-stroke ? 2 : 1)
//   A pressure-pulse wave at that rate (sharp for diesels, rounder for petrol engines) is shaped by
//   a low-pass "muffler" whose cut-off opens with load, plus a resonant hull/engine-room body, a
//   once-per-revolution component (the uneven "lope" of a V8 or an outboard), combustion clatter
//   (noise amplitude-modulated by the firing pulse), turbo/gear whine and intake/exhaust hiss.
//   Reference figures used for the profiles:
//     outboard 4-stroke     650–6000 rpm, 3–6 cyl      → 16–300 Hz, gearcase whine, hub-exhaust hiss
//     personal water craft  1600–7800 rpm, 3 cyl       → 40–195 Hz, impeller whine, jet roar
//     petrol V8 sterndrive  650–5200 rpm, cross-plane  → 43–350 Hz with the typical burble
//     yacht/workboat diesel 600–2300 rpm, V8–V16       → 40–300 Hz, turbo whistle, clatter
//     sailboat aux diesel   850–3200 rpm, 3 cyl        → 21–80 Hz, wet-exhaust chug
//     medium-speed diesel   400–1000 rpm (ferries, freighters, gensets 720/900 rpm)
//     slow-speed 2-stroke   25–105 rpm, 5–8 cyl        → 2–14 Hz thumps (container ships, tankers)
//     steam reciprocating   15–90 rpm, double acting   → rhythmic swish-thump with steam hiss
//     steam/nuclear turbine smooth roar, reduction-gear tone, boiler/ventilation fans
//     gas turbine           compressor whine 2.5–6.5 kHz, gearbox tone, broadband exhaust roar
//     electric/pod motors   tone at rpm/60 × pole pairs plus inverter whine; diesel-electric ships
//                           run gensets at constant speed, only their load changes
//   Large ships also run their generators all the time, even alongside.
//   Propeller: blade-rate amplitude modulation of cavitation noise (shaft rpm × blades).
// Water: bow-wave hiss with speed, hull slap and slamming in waves, paddle-wheel splashes, oars.
// Rig: wind whistling in the rigging and creaking lines on sailing boats.
// Harbours: gulls (herring-gull long call), halyards tinkling on masts in marinas, buoy bells on the
//   approach, cranes, reversing alarms and traffic in big ports, a fog signal in fog. A short
//   synthetic reverb gives the echo off quays and warehouses.
// Horn (hold N): pitch by length per COLREGs Annex III — ≥200 m 70–200 Hz, 75–200 m 130–350 Hz,
//   <75 m 250–700 Hz; small craft use a dual-tone electric horn, big ships a chord.

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const rnd = (a, b) => a + Math.random() * (b - a);

// engine profile from propulsion type, length (m) and top speed (kn)
export function engineProfile(op, len = 10, maxKn = 10) {
  const P = (o) => Object.assign({ kind: 'diesel', idle: 700, max: 2300, cyl: 6, stroke: 4, twin: false, tone: [200, 1200], body: 110, bodyQ: 1.2, sharp: 0.7, rot: 0.15, comb: 0.3, combHz: 1100, whine: 0, whineHz: [1500, 4000], whine2: 0, whine2Mul: 0, hiss: 0, hissHz: 2500, gain: 1, spool: 0.8, blades: 4, gear: 2.5, prop: 0.2, genset: len > 60 }, o);
  switch (op) {
    case 'outboard': return len < 7
      ? P({ idle: 800, max: 6000, cyl: 3, tone: [350, 2400], body: 260, sharp: 0.45, rot: 0.32, comb: 0.25, combHz: 1900, whine: 0.04, whineHz: [700, 1500], hiss: 0.08, hissHz: 3200, spool: 0.3, blades: 3, gear: 2.1, prop: 0.12, gain: 0.85 })
      : P({ idle: 650, max: 6000, cyl: 6, tone: [300, 2200], body: 210, sharp: 0.5, rot: 0.22, comb: 0.22, combHz: 1700, whine: 0.04, whineHz: [600, 1400], hiss: 0.1, hissHz: 3000, spool: 0.35, blades: 3, gear: 1.85, prop: 0.14, twin: len > 10 });
    case 'jet': return len < 6
      ? P({ idle: 1600, max: 7800, cyl: 3, tone: [450, 2800], body: 320, sharp: 0.45, rot: 0.3, comb: 0.3, combHz: 2200, whine: 0.07, whineHz: [600, 1450], hiss: 0.25, hissHz: 1600, spool: 0.25, prop: 0, gain: 0.8 })
      : P({ idle: 650, max: 2300, cyl: 12, tone: [250, 1500], body: 120, sharp: 0.75, comb: 0.32, combHz: 1200, whine: 0.03, whineHz: [2500, 6500], whine2: 0.025, whine2Mul: 0.55, hiss: 0.3, hissHz: 1200, spool: 0.8, twin: true, prop: 0 });
    case 'inboard':
      if (maxKn > 25) return P({ kind: 'petrol', idle: 650, max: 5200, cyl: 8, tone: [260, 1900], body: 150, sharp: 0.4, rot: 0.45, comb: 0.18, combHz: 1500, hiss: 0.06, spool: 0.4, blades: 3, gear: 1.5, prop: 0.16 });
      if (len < 60) return P({ idle: 600, max: 1800, cyl: 6, tone: [170, 720], body: 90, sharp: 0.8, rot: 0.2, comb: 0.42, combHz: 900, whine: 0.02, whineHz: [1800, 5500], spool: 1.2, blades: 4, gear: 4, prop: 0.22 });
      return P({ idle: 400, max: 750, cyl: 8, tone: [110, 380], body: 60, sharp: 0.8, rot: 0.12, comb: 0.3, combHz: 600, whine: 0.015, whineHz: [2000, 4500], spool: 2.5, blades: 4, gear: 4, prop: 0.28, gain: 1.1 });
    case 'twin': return len < 40
      ? P({ idle: 600, max: 2350, cyl: 8, tone: [220, 1300], body: 110, sharp: 0.75, comb: 0.3, combHz: 1100, whine: 0.03, whineHz: [2000, 6000], spool: 0.9, twin: true, blades: 4, gear: 2.5, prop: 0.18 })
      : P({ idle: 500, max: 1000, cyl: 8, tone: [140, 520], body: 70, sharp: 0.8, comb: 0.3, combHz: 700, whine: 0.02, whineHz: [2000, 5000], spool: 2, twin: true, blades: 4, gear: 3.5, prop: 0.25, gain: 1.1 });
    case 'sailaux': return P({ idle: 850, max: 3200, cyl: 3, tone: [200, 900], body: 100, bodyQ: 2, sharp: 0.85, rot: 0.3, comb: 0.5, combHz: 1100, hiss: 0.05, hissHz: 1400, spool: 0.6, blades: 2, gear: 2.6, prop: 0.12, gain: 0.85, genset: false });
    case 'electric': return P({ kind: 'electric', idle: 0, max: 2400, cyl: 0, whine: 0.06, whineHz: [0, 960], whine2: 0.05, whine2Mul: 1 / 6, tone: [400, 400], spool: 0.2, blades: 3, gear: 2, prop: 0.12, gain: 0.6, genset: false });
    case 'telegraph': return P({ idle: 24, max: len > 200 ? 95 : 120, cyl: len > 250 ? 8 : 6, stroke: 2, tone: [90, 240], body: 45, bodyQ: 1.5, sharp: 0.9, rot: 0.1, comb: 0.25, combHz: 320, whine: 0.015, whineHz: [1800, 3600], spool: 4, blades: 5, gear: 1, prop: 0.35, gain: 1.3 });
    case 'lng': case 'nuclear': return P({ kind: 'steamTurbine', idle: 15, max: op === 'lng' ? 90 : 140, tone: [90, 260], body: 55, comb: 0, whine: 0.03, whineHz: [260, 760], whine2: 0.02, whine2Mul: 0.06, hiss: 0.18, hissHz: 620, spool: 6, blades: op === 'lng' ? 5 : 4, gear: 1, prop: 0.3, gain: 1.1 });
    case 'steam': return len > 150
      ? P({ kind: 'steamTurbine', idle: 20, max: 180, tone: [90, 280], body: 55, comb: 0, whine: 0.035, whineHz: [300, 900], whine2: 0.02, whine2Mul: 0.06, hiss: 0.2, hissHz: 650, spool: 6, blades: 4, gear: 1, prop: 0.32, gain: 1.1 })
      : P({ kind: 'steamRecip', idle: 15, max: 85, cyl: 6, stroke: 2, tone: [120, 420], body: 70, sharp: 0.35, rot: 0.35, comb: 0.45, combHz: 2600, hiss: 0.08, hissHz: 3500, spool: 3, blades: 4, gear: 1, prop: 0.25 });
    case 'paddle': return P({ kind: 'steamRecip', idle: 12, max: 45, cyl: 4, stroke: 2, tone: [110, 380], body: 65, sharp: 0.35, rot: 0.4, comb: 0.4, combHz: 2400, hiss: 0.07, hissHz: 3400, spool: 3, blades: 9, gear: 1, prop: 0.55, gain: 1 });
    case 'pod': case 'hybrid': return P({ kind: 'dieselElectric', idle: op === 'pod' ? 600 : 720, max: op === 'pod' ? 600 : 720, cyl: op === 'pod' ? 12 : 9, tone: [130, 420], body: 65, sharp: 0.8, comb: 0.25, combHz: 650, whine: 0.025, whineHz: [80, 320], whine2: 0.012, whine2Mul: 9, spool: 3, blades: 4, gear: 1, prop: 0.22, gain: op === 'pod' ? 1 : 0.8, genset: false });
    case 'asd': return P({ idle: 750, max: 1800, cyl: 16, tone: [200, 1100], body: 95, sharp: 0.8, comb: 0.4, combHz: 1000, whine: 0.03, whineHz: [2200, 6000], spool: 1.2, twin: true, blades: 4, gear: 5, prop: 0.3, gain: 1.15 });
    case 'hydrofoil': return P({ idle: 900, max: 2300, cyl: 12, tone: [300, 1800], body: 140, sharp: 0.75, comb: 0.3, combHz: 1300, whine: 0.04, whineHz: [2500, 7000], hiss: 0.15, hissHz: 2200, spool: 0.8, twin: true, blades: 3, gear: 2, prop: 0.15 });
    case 'turbine': return P({ kind: 'turbine', idle: 0.3, max: 1, cyl: 0, tone: [400, 1600], body: 120, comb: 0, whine: 0.05, whineHz: [2500, 6500], whine2: 0.04, whine2Mul: 0.24, hiss: 0.5, hissHz: 900, spool: 2.5, twin: true, prop: 0, gain: 0.55 });
    default: return null; // oar, sail
  }
}

// one sharp-ish pressure pulse per period, as harmonic coefficients for a PeriodicWave
function pulseWave(c, sharp, n = 64) {
  const re = new Float32Array(n + 1), im = new Float32Array(n + 1);
  const N = 1024, tau = 0.02 + (1 - sharp) * 0.12, w = [];
  for (let i = 0; i < N; i++) { const t = i / N; w.push(Math.exp(-t / tau) * Math.sin(Math.min(1, t / (tau * 0.5)) * Math.PI * 0.5) - 0.15 * Math.exp(-((t - 0.5) ** 2) / 0.02)); }
  for (let k = 1; k <= n; k++) { let a = 0, b = 0; for (let i = 0; i < N; i++) { const ph = 2 * Math.PI * k * i / N; a += w[i] * Math.cos(ph); b += w[i] * Math.sin(ph); } re[k] = a / N; im[k] = b / N; }
  return c.createPeriodicWave(re, im, { disableNormalization: false });
}

class EngineVoice {
  constructor(A, pan) {
    const c = A.ctx; this.A = A; this.c = c;
    this.out = c.createGain(); this.out.gain.value = 0;
    const panner = c.createStereoPanner ? c.createStereoPanner() : null;
    if (panner) { panner.pan.value = pan; this.out.connect(panner).connect(A.engBus); } else this.out.connect(A.engBus);
    this.tone = c.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.Q.value = 0.7;
    this.body = c.createBiquadFilter(); this.body.type = 'peaking'; this.body.gain.value = 8;
    this.tone.connect(this.body).connect(this.out);
    this.fire = c.createOscillator(); this.fireG = c.createGain(); this.fire.connect(this.fireG).connect(this.tone);
    this.rot = c.createOscillator(); this.rotG = c.createGain(); this.rot.connect(this.rotG).connect(this.tone);
    // combustion clatter: band-passed noise whose level follows the firing pulse
    this.combBP = c.createBiquadFilter(); this.combBP.type = 'bandpass'; this.combBP.Q.value = 1.1;
    this.combG = c.createGain(); this.combG.gain.value = 0;
    this.am = c.createGain(); this.am.gain.value = 0; this.fire.connect(this.am).connect(this.combG.gain);
    A.white.connect(this.combBP).connect(this.combG).connect(this.out);
    this.wh = c.createOscillator(); this.wh.type = 'sine'; this.whG = c.createGain(); this.whG.gain.value = 0; this.wh.connect(this.whG).connect(this.out);
    this.wh2 = c.createOscillator(); this.wh2.type = 'triangle'; this.wh2G = c.createGain(); this.wh2G.gain.value = 0; this.wh2.connect(this.wh2G).connect(this.out);
    this.hissF = c.createBiquadFilter(); this.hissF.type = 'bandpass'; this.hissF.Q.value = 0.6; this.hissG = c.createGain(); this.hissG.gain.value = 0;
    A.pink.connect(this.hissF).connect(this.hissG).connect(this.out);
    for (const o of [this.fire, this.rot, this.wh, this.wh2]) o.start();
    this.prof = null;
  }
  setProfile(p, detune = 1) {
    this.prof = p; this.detune = detune;
    if (!p) return;
    if (p.cyl) { this.fire.setPeriodicWave(pulseWave(this.c, p.sharp)); this.rot.setPeriodicWave(pulseWave(this.c, p.sharp * 0.6, 24)); }
    this.body.frequency.value = p.body; this.body.Q.value = p.bodyQ;
    this.combBP.frequency.value = p.combHz;
    this.hissF.frequency.value = p.hissHz;
  }
  // rpmN: 0..1 spool position, load 0..1, level 0..1 (0 = off)
  set(rpmN, load, level, muffle, t, k) {
    const p = this.prof; if (!p) { this.out.gain.setTargetAtTime(0, t, 0.3); return; }
    const d = this.detune;
    if (p.kind === 'turbine') {
      const sp = p.idle + (1 - p.idle) * rpmN; // spool fraction
      this.fire.frequency.setTargetAtTime(35 + sp * 50, t, k); this.fireG.gain.setTargetAtTime(0.25 * level, t, k);
      this.rotG.gain.setTargetAtTime(0, t, k);
      this.wh.frequency.setTargetAtTime((p.whineHz[0] + (p.whineHz[1] - p.whineHz[0]) * sp) * d, t, k);
      this.wh2.frequency.setTargetAtTime((p.whineHz[0] + (p.whineHz[1] - p.whineHz[0]) * sp) * p.whine2Mul * d, t, k);
      this.whG.gain.setTargetAtTime(p.whine * level * (0.5 + sp * 0.5) * muffle, t, k);
      this.wh2G.gain.setTargetAtTime(p.whine2 * level * sp, t, k);
      this.hissF.frequency.setTargetAtTime(400 + sp * 1200, t, k);
      this.hissG.gain.setTargetAtTime(p.hiss * level * (0.3 + sp * 0.7), t, k);
      this.tone.frequency.setTargetAtTime((p.tone[0] + (p.tone[1] - p.tone[0]) * sp) * muffle, t, k);
      this.am.gain.setTargetAtTime(0, t, k); this.combG.gain.setTargetAtTime(0, t, k);
    } else if (p.kind === 'electric') {
      const rpm = p.max * rpmN, e = rpm / 60;
      this.fireG.gain.setTargetAtTime(0, t, k); this.rotG.gain.setTargetAtTime(0, t, k);
      this.wh.frequency.setTargetAtTime(Math.max(20, e * 24) * d, t, k); this.wh2.frequency.setTargetAtTime(Math.max(20, e * 4) * d, t, k);
      this.whG.gain.setTargetAtTime(p.whine * level * clamp(rpmN * 3, 0, 1) * (0.4 + load * 0.6), t, k);
      this.wh2G.gain.setTargetAtTime(p.whine2 * level * clamp(rpmN * 3, 0, 1), t, k);
      this.hissG.gain.setTargetAtTime(0, t, k); this.combG.gain.setTargetAtTime(0, t, k); this.am.gain.setTargetAtTime(0, t, k);
    } else if (p.kind === 'steamTurbine') {
      const sp = rpmN;
      this.fire.frequency.setTargetAtTime(30 * d, t, k); this.fireG.gain.setTargetAtTime(0.12 * level, t, k); // turbo-generator hum
      this.rotG.gain.setTargetAtTime(0, t, k);
      this.wh.frequency.setTargetAtTime((p.whineHz[0] + (p.whineHz[1] - p.whineHz[0]) * sp) * d, t, k);
      this.whG.gain.setTargetAtTime(p.whine * level * (0.3 + sp * 0.7) * muffle, t, k);
      const shaft = (p.idle + (p.max - p.idle) * sp) / 60;
      this.wh2.frequency.setTargetAtTime(Math.max(20, shaft * 18), t, k); this.wh2G.gain.setTargetAtTime(p.whine2 * level * sp, t, k);
      this.hissG.gain.setTargetAtTime(p.hiss * level * (0.6 + sp * 0.4), t, k);
      this.tone.frequency.setTargetAtTime(p.tone[0] + (p.tone[1] - p.tone[0]) * sp * muffle, t, k);
      this.am.gain.setTargetAtTime(0, t, k); this.combG.gain.setTargetAtTime(0, t, k);
    } else {
      const rpm = p.idle + (p.max - p.idle) * rpmN;
      const fire = rpm / 60 * p.cyl / (p.stroke === 4 ? 2 : 1) * d;
      this.fire.frequency.setTargetAtTime(Math.max(1, fire), t, k);
      this.rot.frequency.setTargetAtTime(Math.max(0.5, rpm / 60 * d), t, k);
      const L = p.kind === 'dieselElectric' ? load : Math.max(load, rpmN * 0.6);
      this.fireG.gain.setTargetAtTime(0.5 * level, t, k);
      this.rotG.gain.setTargetAtTime(p.rot * level, t, k);
      this.tone.frequency.setTargetAtTime((p.tone[0] + (p.tone[1] - p.tone[0]) * L) * muffle, t, k);
      this.am.gain.setTargetAtTime(p.comb * level * (0.5 + L * 0.8) * muffle, t, k);
      this.combG.gain.setTargetAtTime(p.comb * level * 0.15, t, k);
      const wf = p.kind === 'dieselElectric' ? (p.whineHz[0] + (p.whineHz[1] - p.whineHz[0]) * load) : (p.whineHz[0] + (p.whineHz[1] - p.whineHz[0]) * L);
      this.wh.frequency.setTargetAtTime(Math.max(20, wf) * d, t, k);
      this.whG.gain.setTargetAtTime(p.whine * level * (p.kind === 'dieselElectric' ? load : L) * muffle, t, k);
      if (p.whine2) { this.wh2.frequency.setTargetAtTime(Math.max(20, p.kind === 'dieselElectric' ? fire * p.whine2Mul : wf * p.whine2Mul), t, k); this.wh2G.gain.setTargetAtTime(p.whine2 * level * L, t, k); }
      else this.wh2G.gain.setTargetAtTime(0, t, k);
      this.hissG.gain.setTargetAtTime(p.hiss * level * L * muffle, t, k);
    }
    this.out.gain.setTargetAtTime(level > 0 ? p.gain * (0.55 + 0.45 * load) * level : 0, t, level > 0 ? k : 0.4);
  }
}

export class Audio {
  constructor() { this.ctx = null; this.vol = 0.6; this.key = ''; this.spool = 0; this.oarT = 0; this.bellT = 5; this.fogT = 10; this.beepT = 20; this.horn = null; }
  init() {
    if (this.ctx) return;
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = this.vol;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp).connect(c.destination);
    // noise buffers: white and pink (Paul Kellet's filter), looped
    const len = c.sampleRate * 4;
    this.whiteBuf = c.createBuffer(1, len, c.sampleRate); this.pinkBuf = c.createBuffer(1, len, c.sampleRate);
    { const w = this.whiteBuf.getChannelData(0), p = this.pinkBuf.getChannelData(0); let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) { const x = Math.random() * 2 - 1; w[i] = x * 0.5; b0 = 0.99886 * b0 + x * 0.0555179; b1 = 0.99332 * b1 + x * 0.0750759; b2 = 0.969 * b2 + x * 0.153852; b3 = 0.8665 * b3 + x * 0.3104856; b4 = 0.55 * b4 + x * 0.5329522; b5 = -0.7616 * b5 - x * 0.016898; p[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + x * 0.5362) * 0.11; b6 = x * 0.115926; } }
    const loop = (buf) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = 0; s.start(0, Math.random() * 3); return s; };
    this.white = loop(this.whiteBuf); this.pink = loop(this.pinkBuf);
    // harbour reverb (echo off quays and sheds)
    this.verb = c.createConvolver();
    { const L = Math.floor(c.sampleRate * 2.2), ir = c.createBuffer(2, L, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < L; i++) { const t = i / c.sampleRate; d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 2.6) * (t < 0.03 ? t / 0.03 : 1) * (Math.random() < 0.002 ? 3 : 1); } }
      this.verb.buffer = ir; }
    this.verbIn = c.createGain(); this.verbIn.gain.value = 0.35; this.verbIn.connect(this.verb).connect(this.master);
    this.amb = c.createGain(); this.amb.gain.value = 1; this.amb.connect(this.master); this.amb.connect(this.verbIn);
    // ocean wash, slowly swelling
    this.sea = c.createGain(); this.sea.gain.value = 0.25; const seaF = c.createBiquadFilter(); seaF.type = 'lowpass'; seaF.frequency.value = 520;
    loop(this.pinkBuf).connect(seaF).connect(this.sea).connect(this.master);
    const lfo = c.createOscillator(); lfo.frequency.value = 0.11; const lg = c.createGain(); lg.gain.value = 0.12; lfo.connect(lg).connect(this.sea.gain); lfo.start();
    // bow wave / hull rush
    this.bow = c.createGain(); this.bow.gain.value = 0; this.bowF = c.createBiquadFilter(); this.bowF.type = 'bandpass'; this.bowF.Q.value = 0.5; this.bowF.frequency.value = 900;
    this.white.connect(this.bowF).connect(this.bow).connect(this.master);
    // wake rumble under the stern
    this.wake = c.createGain(); this.wake.gain.value = 0; const wf = c.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 180;
    this.pink.connect(wf).connect(this.wake).connect(this.master);
    // wind, with gusts
    this.wind = c.createGain(); this.wind.gain.value = 0; this.windF = c.createBiquadFilter(); this.windF.type = 'bandpass'; this.windF.frequency.value = 800; this.windF.Q.value = 0.6;
    loop(this.pinkBuf).connect(this.windF).connect(this.wind).connect(this.master);
    const gust = c.createOscillator(); gust.frequency.value = 0.07; this.gustG = c.createGain(); this.gustG.gain.value = 0; gust.connect(this.gustG).connect(this.wind.gain); gust.start();
    // whistle in the rigging (sailing boats)
    this.rig = c.createGain(); this.rig.gain.value = 0; this.rigF = c.createBiquadFilter(); this.rigF.type = 'bandpass'; this.rigF.Q.value = 9; this.rigF.frequency.value = 1100;
    this.white.connect(this.rigF).connect(this.rig).connect(this.master);
    // rain
    this.rain = c.createGain(); this.rain.gain.value = 0; const rf = c.createBiquadFilter(); rf.type = 'highpass'; rf.frequency.value = 2500;
    this.white.connect(rf).connect(this.rain).connect(this.master);
    // engines
    this.engBus = c.createGain(); this.engBus.gain.value = 1; this.engBus.connect(this.master);
    this.voices = [new EngineVoice(this, -0.25), new EngineVoice(this, 0.25)];
    this.gen = new EngineVoice(this, 0); // ship's generators
    this.gen.setProfile(Object.assign(engineProfile('inboard', 80, 10), { idle: 900, max: 900, cyl: 6, tone: [120, 220], body: 70, comb: 0.12, combHz: 500, whine: 0, hiss: 0, gain: 0.35, kind: 'diesel' }));
    // propeller: blade-rate modulated cavitation
    this.propF = c.createBiquadFilter(); this.propF.type = 'bandpass'; this.propF.Q.value = 0.9; this.propF.frequency.value = 300;
    this.propG = c.createGain(); this.propG.gain.value = 0; this.propLvl = c.createGain(); this.propLvl.gain.value = 0;
    this.blade = c.createOscillator(); this.blade.frequency.value = 5; this.bladeDepth = c.createGain(); this.bladeDepth.gain.value = 0;
    this.blade.connect(this.bladeDepth).connect(this.propG.gain); this.blade.start();
    this.pink.connect(this.propF).connect(this.propG).connect(this.propLvl).connect(this.engBus);
    // port noise: distant traffic and machinery hum
    this.town = c.createGain(); this.town.gain.value = 0; const tf = c.createBiquadFilter(); tf.type = 'lowpass'; tf.frequency.value = 320;
    loop(this.pinkBuf).connect(tf).connect(this.town).connect(this.amb);
  }
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.value = v; }

  // ---- one-shots ----
  burst(dur, f, q, gain, type = 'bandpass', dest = this.master, at = 0, pink = false) {
    const c = this.ctx, t = c.currentTime + at;
    const s = c.createBufferSource(); s.buffer = pink ? this.pinkBuf : this.whiteBuf;
    const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + Math.min(0.03, dur * 0.2)); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(fl).connect(g).connect(dest); s.start(t, Math.random() * 3, dur + 0.05);
  }
  tone(f, dur, gain, type = 'sine', dest = this.master, at = 0, f2 = null, pan = 0) {
    const c = this.ctx, t = c.currentTime + at;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0003, t + dur);
    let n = o.connect(g); if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; n = n.connect(p); }
    n.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  hullSlap(big, hs) { // water hitting the hull: low thud plus splash
    const g = clamp(0.05 + hs * 0.05, 0.05, 0.3);
    this.burst(rnd(0.18, 0.4), big ? rnd(140, 220) : rnd(250, 480), 0.8, g, 'lowpass', this.master, 0, true);
    this.tone(big ? rnd(45, 65) : rnd(70, 110), 0.25, g * 0.6, 'sine', this.master, 0.01, big ? 35 : 55);
    if (Math.random() < 0.5) this.burst(rnd(0.3, 0.6), rnd(1500, 3000), 0.6, g * 0.3, 'bandpass', this.master, 0.06);
  }
  slam(big) { this.tone(big ? 40 : 70, 0.45, 0.35, 'sine', this.master, 0, big ? 28 : 45); this.burst(0.7, 900, 0.5, 0.25, 'bandpass', this.master, 0.03); this.burst(1.0, 2600, 0.5, 0.12, 'highpass', this.master, 0.12); }
  creak() { // a line or block creaking under load
    const c = this.ctx, t = c.currentTime, dur = rnd(0.25, 0.6), f = rnd(260, 520);
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * rnd(0.85, 1.2), t + dur);
    const vib = c.createOscillator(); vib.frequency.value = rnd(18, 40); const vg = c.createGain(); vg.gain.value = f * 0.06; vib.connect(vg).connect(o.frequency);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 3; bp.Q.value = 4;
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.03, t + dur * 0.3); g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(bp).connect(g).connect(this.master); o.start(t); vib.start(t); o.stop(t + dur + 0.05); vib.stop(t + dur + 0.05);
  }
  oarStroke(kayak, pan) {
    if (!kayak) { this.tone(rnd(180, 230), 0.08, 0.06, 'triangle', this.master, 0); this.burst(0.05, 1400, 3, 0.04, 'bandpass'); } // oarlock clunk
    this.burst(rnd(0.25, 0.4), rnd(700, 1100), 0.9, 0.12, 'bandpass', this.master, 0.05);
    this.burst(0.6, 400, 0.7, 0.07, 'lowpass', this.master, 0.15, true); // the drip and swirl as the blade comes out
  }
  gull(pan) { // herring-gull long call: a few falling, rough "kyow" notes
    const c = this.ctx, n = 2 + Math.floor(Math.random() * 5), base = rnd(1300, 1800);
    for (let i = 0; i < n; i++) {
      const t = c.currentTime + i * rnd(0.22, 0.34), dur = i === 0 ? 0.34 : rnd(0.16, 0.26);
      const o = c.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(base * 0.85, t); o.frequency.linearRampToValueAtTime(base * 1.35, t + dur * 0.25); o.frequency.exponentialRampToValueAtTime(base * 0.75, t + dur);
      const vib = c.createOscillator(); vib.frequency.value = rnd(25, 45); const vg = c.createGain(); vg.gain.value = base * 0.03; vib.connect(vg).connect(o.frequency);
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = base * 1.7; bp.Q.value = 1.6;
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
      const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      let node = o.connect(bp).connect(hp).connect(g);
      if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; node = node.connect(p); }
      node.connect(this.amb); o.start(t); vib.start(t); o.stop(t + dur + 0.05); vib.stop(t + dur + 0.05);
    }
  }
  halyards(n = 3) { for (let i = 0; i < n; i++) { const at = i * rnd(0.08, 0.5); this.tone(rnd(2200, 3800), 0.25, 0.018, 'sine', this.amb, at, null, rnd(-0.8, 0.8)); this.tone(rnd(5000, 7000), 0.08, 0.006, 'sine', this.amb, at); } }
  bell(f = 520, gain = 0.06, pan = 0) { // struck bell: inharmonic partials (hum, prime, tierce, quint, nominal…)
    const parts = [[0.5, 1, 4], [1, 0.8, 3], [1.19, 0.5, 2.5], [1.5, 0.35, 2], [2, 0.45, 1.6], [2.5, 0.2, 1.1], [3.01, 0.15, 0.8], [4.2, 0.08, 0.5]];
    for (const [r, a, d] of parts) this.tone(f * r * rnd(0.998, 1.002), d, gain * a, 'sine', this.amb, 0, null, pan);
    this.burst(0.03, 3000, 1, gain * 0.5, 'bandpass', this.amb);
  }
  clank() { const f = rnd(300, 700); this.burst(0.08, f * 2, 2, 0.05, 'bandpass', this.amb); this.tone(f, 0.6, 0.02, 'triangle', this.amb, 0); this.tone(f * 2.7, 0.35, 0.012, 'sine', this.amb, 0); }
  reversing() { const n = 4 + Math.floor(Math.random() * 5), pan = rnd(-0.7, 0.7); for (let i = 0; i < n; i++) this.tone(1030, 0.45, 0.01, 'square', this.amb, i * 1.0, null, pan); }
  fogSignal() { // diaphone: a strong tone with the characteristic falling grunt
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(180, t); o.frequency.setValueAtTime(180, t + 1.8); o.frequency.exponentialRampToValueAtTime(110, t + 2.6);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600;
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.06, t + 0.15); g.gain.setValueAtTime(0.06, t + 2.2); g.gain.linearRampToValueAtTime(0, t + 2.7);
    o.connect(lp).connect(g).connect(this.amb); o.start(t); o.stop(t + 2.8);
  }

  // ---- ship's horn (held) ----
  hornStart(len = 20) {
    if (!this.ctx || this.horn) return;
    const c = this.ctx, t = c.currentTime;
    // COLREGs Annex III frequency ranges by length
    const freqs = len >= 200 ? [rnd(80, 110)] : len >= 75 ? [rnd(150, 200), 0] : len >= 20 ? [rnd(300, 380)] : [rnd(400, 430), 0];
    if (freqs[1] === 0) freqs[1] = freqs[0] * (len < 20 ? 1.19 : 1.26); // dual-tone electric horn / major-third chord
    const out = c.createGain(); out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(len >= 75 ? 0.3 : 0.2, t + (len >= 75 ? 0.15 : 0.04));
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(5000, freqs[0] * (len >= 75 ? 10 : 7)); lp.Q.value = 0.8;
    const pk = c.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = freqs[0] * 3; pk.Q.value = 1.5; pk.gain.value = 6;
    lp.connect(pk).connect(out); out.connect(this.master); out.connect(this.verbIn);
    const oscs = [];
    for (const f of freqs) for (const [type, det, a] of [['sawtooth', 1, 0.5], ['square', 1.003, 0.25]]) {
      const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f * det * (len >= 75 ? 0.92 : 0.98), t); o.frequency.linearRampToValueAtTime(f * det, t + 0.25);
      const g = c.createGain(); g.gain.value = a / freqs.length; o.connect(g).connect(lp); o.start(t); oscs.push(o);
    }
    this.horn = { out, oscs };
  }
  hornStop() {
    if (!this.horn) return; const c = this.ctx, t = c.currentTime, { out, oscs } = this.horn; this.horn = null;
    out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(out.gain.value, t); out.gain.linearRampToValueAtTime(0, t + 0.35);
    for (const o of oscs) { o.frequency.linearRampToValueAtTime(o.frequency.value * 0.94, t + 0.35); o.stop(t + 0.4); }
  }

  // p: {hs, speed (m/s), wind, rain, op, n, aux, running, view3d, len, maxKn, model, sail, camMode, portKm, portSize, day, fog, dt}
  update(p) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, k = 0.25, dt = clamp(p.dt ?? 0.12, 0, 0.5);
    const len = p.len || 10, big = len > 60, kn = p.speed / 0.5144, v3 = p.view3d ? 1 : 0.4;
    this.sea.gain.setTargetAtTime((0.16 + Math.min(0.45, p.hs * 0.08)) * (p.view3d ? 1 : 0.7), t, k);
    this.wind.gain.setTargetAtTime(Math.min(0.45, (p.wind / 25) ** 2 * 0.45), t, k);
    this.gustG.gain.setTargetAtTime(Math.min(0.2, (p.wind / 25) ** 2 * 0.2), t, k);
    this.windF.frequency.setTargetAtTime(400 + p.wind * 40, t, k);
    this.rain.gain.setTargetAtTime(p.rain * 0.25, t, k);
    // water along the hull
    const hullV = Math.sqrt(9.81 * Math.max(2, len)) / 0.5144 * 0.4; // ~ hull speed in kn
    const rush = clamp(kn / Math.max(4, hullV), 0, 2.5);
    this.bow.gain.setTargetAtTime(Math.min(0.35, rush * 0.12) * v3 * (big && p.camMode === 'bridge' ? 0.35 : 1), t, 0.4);
    this.bowF.frequency.setTargetAtTime(700 + Math.min(2500, kn * 60), t, 0.4);
    this.wake.gain.setTargetAtTime(Math.min(0.25, rush * 0.08 * (big ? 1.5 : 1)) * v3, t, 0.5);
    if (p.view3d && p.hs > 0.15) {
      const rate = (big ? 0.25 : 0.6) * (0.4 + Math.min(2, p.hs));
      if (Math.random() < rate * dt) this.hullSlap(big, p.hs);
      if (kn > (big ? 18 : 12) && p.hs > (big ? 3 : 0.9) && Math.random() < dt * 0.4 * (p.hs - 0.5)) this.slam(big);
    }
    // sailing rig
    const sail = p.sail || p.op === 'sail' || p.op === 'sailaux';
    this.rig.gain.setTargetAtTime(sail && p.view3d ? Math.min(0.12, (p.wind / 20) ** 2 * 0.1) : 0, t, k);
    this.rigF.frequency.setTargetAtTime(900 + p.wind * 30, t, 1);
    if (sail && p.view3d && p.wind > 6 && Math.random() < dt * 0.15 * (p.wind / 10 + p.hs * 0.3)) this.creak();
    // oars and paddles
    if (p.op === 'oar' && p.view3d && Math.abs(p.n) > 0.05) {
      this.oarT -= dt;
      if (this.oarT <= 0) { const kayak = p.model === 'kayak'; this.oarStroke(kayak); this.oarT = (kayak ? 1.1 : 2.6) - Math.abs(p.n) * (kayak ? 0.4 : 1.1); }
    }
    // engines
    const key = `${p.op}|${Math.round(len)}|${p.maxKn > 25}`;
    if (key !== this.key) {
      this.key = key; this.prof = engineProfile(p.op, len, p.maxKn || 10);
      this.voices[0].setProfile(this.prof, 1); this.voices[1].setProfile(this.prof && this.prof.twin ? this.prof : null, 1.006);
      this.spool = 0;
    }
    const pr = this.prof;
    const on = !!pr && p.running && (p.op !== 'sailaux' || p.aux);
    const target = on ? Math.pow(Math.abs(p.n), 0.85) : 0;
    if (pr) this.spool += (target - this.spool) * (1 - Math.exp(-dt / pr.spool));
    const load = clamp(Math.abs(p.n) * 0.7 + this.spool * 0.3, 0, 1);
    const inside = p.camMode === 'bridge' && len > 12;
    const muffle = inside ? 0.55 : 1, lvl = on ? (inside ? 0.6 : 1) * v3 : 0;
    this.voices[0].set(this.spool, load, lvl, muffle, t, k); this.voices[1].set(this.spool, load, lvl, muffle, t, k);
    // generators run on big ships even alongside
    const genOn = !!pr && pr.genset;
    this.gen.set(0, 0.4, genOn ? (inside ? 0.8 : 0.5) * v3 : 0, 1, t, 0.5);
    // propeller blade-rate swish
    if (pr && pr.prop > 0 && on) {
      const shaft = pr.kind === 'turbine' || pr.kind === 'electric' ? (pr.max * this.spool) / Math.max(1, pr.gear) : (pr.idle + (pr.max - pr.idle) * this.spool) / pr.gear;
      const bladeHz = Math.max(0.3, (pr.kind === 'dieselElectric' ? 20 + 130 * this.spool : shaft) / 60 * pr.blades);
      this.blade.frequency.setTargetAtTime(bladeHz, t, k);
      const pl = pr.prop * load * v3 * (inside ? 0.6 : 1);
      this.propG.gain.setTargetAtTime(0.5, t, k); this.bladeDepth.gain.setTargetAtTime(0.45, t, k);
      this.propLvl.gain.setTargetAtTime(pl, t, k);
      this.propF.frequency.setTargetAtTime(p.op === 'paddle' ? 700 : big ? 160 + load * 200 : 300 + load * 600, t, k);
    } else this.propLvl.gain.setTargetAtTime(0, t, 0.5);
    // harbour ambience
    const near = p.view3d ? clamp(1 - (p.portKm ?? 99) / 3, 0, 1) : 0;
    const daylight = clamp((p.day ?? 1) * 1.5, 0.1, 1);
    this.town.gain.setTargetAtTime(near * (0.04 + (p.portSize || 1) * 0.03) * (0.4 + daylight * 0.6), t, 1);
    if (near > 0) {
      if (Math.random() < dt * near * 0.22 * daylight) this.gull(rnd(-0.9, 0.9));
      if (Math.random() < dt * near * clamp(p.wind / 8, 0.15, 1.5) * 0.35) this.halyards(1 + Math.floor(Math.random() * 4));
      if ((p.portSize || 1) >= 2) {
        if (Math.random() < dt * near * 0.12) this.clank();
        this.beepT -= dt * near; if (this.beepT <= 0) { this.reversing(); this.beepT = rnd(15, 40); }
      }
    }
    const pk = p.portKm ?? 99;
    if (p.view3d && pk > 0.6 && pk < 6) { // buoy bell on the approach, rung by the waves
      this.bellT -= dt * (0.5 + Math.min(2, p.hs));
      if (this.bellT <= 0) { const g = 0.05 * clamp(1 - Math.abs(pk - 2.5) / 3, 0.1, 1); this.bell(rnd(470, 530), g, rnd(-0.6, 0.6)); if (Math.random() < 0.4) setTimeout(() => this.ctx && this.bell(rnd(470, 530), g * 0.6), 400 + Math.random() * 600); this.bellT = rnd(3, 9); }
    }
    if (p.view3d && (p.fog || 0) > 0.45 && pk < 8) { this.fogT -= dt; if (this.fogT <= 0) { this.fogSignal(); this.fogT = 30; } }
  }
  beep(freq = 880, dur = 0.15, times = 3) {
    if (!this.ctx) return;
    for (let i = 0; i < times; i++) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.frequency.value = freq; o.type = 'square'; g.gain.value = 0;
      o.connect(g).connect(this.master);
      const st = this.ctx.currentTime + i * dur * 2;
      g.gain.setValueAtTime(0.12, st); g.gain.setValueAtTime(0, st + dur);
      o.start(st); o.stop(st + dur + 0.05);
    }
  }
  chime() { this.beep(660, 0.12, 1); setTimeout(() => this.beep(990, 0.18, 1), 140); }
}
