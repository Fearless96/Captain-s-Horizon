// Procedural sound: ocean wash, wind, rain, engine note per propulsion type, alarms.
export class Audio {
  constructor() { this.ctx = null; this.vol = 0.6; }
  init() {
    if (this.ctx) return;
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = this.vol; this.master.connect(c.destination);
    const noise = () => { const b = c.createBuffer(1, c.sampleRate * 4, c.sampleRate); const d = b.getChannelData(0); let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5 * 0.6 + w * 0.4 * 0.15; } const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.start(); return s; };
    // ocean
    this.sea = c.createGain(); this.sea.gain.value = 0.3; const seaF = c.createBiquadFilter(); seaF.type = 'lowpass'; seaF.frequency.value = 500;
    noise().connect(seaF).connect(this.sea).connect(this.master);
    const lfo = c.createOscillator(); lfo.frequency.value = 0.12; const lg = c.createGain(); lg.gain.value = 0.15; lfo.connect(lg).connect(this.sea.gain); lfo.start();
    // wind
    this.wind = c.createGain(); this.wind.gain.value = 0; this.windF = c.createBiquadFilter(); this.windF.type = 'bandpass'; this.windF.frequency.value = 800; this.windF.Q.value = 0.6;
    noise().connect(this.windF).connect(this.wind).connect(this.master);
    // rain
    this.rain = c.createGain(); this.rain.gain.value = 0; const rf = c.createBiquadFilter(); rf.type = 'highpass'; rf.frequency.value = 2500;
    noise().connect(rf).connect(this.rain).connect(this.master);
    // engine
    this.eng = c.createGain(); this.eng.gain.value = 0; this.engF = c.createBiquadFilter(); this.engF.type = 'lowpass'; this.engF.frequency.value = 400;
    this.o1 = c.createOscillator(); this.o1.type = 'sawtooth'; this.o2 = c.createOscillator(); this.o2.type = 'square';
    this.o1.connect(this.engF); this.o2.connect(this.engF); this.engF.connect(this.eng).connect(this.master); this.o1.start(); this.o2.start();
  }
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.value = v; }
  update(p) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, k = 0.25;
    this.sea.gain.setTargetAtTime(0.18 + Math.min(0.5, p.hs * 0.08) + Math.min(0.3, p.speed * 0.02), t, k);
    this.wind.gain.setTargetAtTime(Math.min(0.5, (p.wind / 25) ** 2 * 0.5), t, k);
    this.windF.frequency.setTargetAtTime(400 + p.wind * 40, t, k);
    this.rain.gain.setTargetAtTime(p.rain * 0.25, t, k);
    const base = { outboard: 70, jet: 90, turbine: 140, inboard: 45, twin: 40, electric: 0, oar: 0, sail: 0, sailaux: 30, telegraph: 9, lng: 10, steam: 6, paddle: 5, pod: 22, asd: 30, hydrofoil: 60, hybrid: 25, nuclear: 18 }[p.op] ?? 30;
    const rpm = Math.abs(p.n);
    const on = base > 0 && (p.op !== 'sailaux' || p.aux) && p.running;
    this.o1.frequency.setTargetAtTime(base * (0.6 + rpm * 1.4), t, k);
    this.o2.frequency.setTargetAtTime(base * 0.5 * (0.6 + rpm * 1.4), t, k);
    this.engF.frequency.setTargetAtTime(base * 4 + rpm * base * 10, t, k);
    this.eng.gain.setTargetAtTime(on ? (0.04 + rpm * 0.1) * (p.view3d ? 1 : 0.4) : 0, t, k);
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
