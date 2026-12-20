// 2D nautical chart of the real world with ports, currents, weather, fishing grounds, landmarks & routes.
import { world, currentAt, weatherAt } from './world.js';
import { PORTS } from './data/ports.js';
import { FISHING_GROUNDS, LANDMARKS, PIRACY_ZONES } from './data/geo.js';
import { DEG, clamp, wrapLon } from './util.js';
import { fine } from './fineland.js';

export class ChartView {
  constructor(canvas) {
    this.cv = canvas; this.g = canvas.getContext('2d');
    this.zoom = 4; this.cLat = 50; this.cLon = 0; // zoom = px per degree
    this.layers = { currents: true, wind: false, storms: true, fishing: true, landmarks: true, piracy: true, ports: true };
    this.hover = null; this.follow = true;
    this.mini = false;
    this.resize();
  }
  resize() { const r = this.cv.getBoundingClientRect(); this.cv.width = Math.max(10, r.width * devicePixelRatio); this.cv.height = Math.max(10, r.height * devicePixelRatio); }
  toXY(lat, lon) {
    let dl = lon - this.cLon; if (dl > 180) dl -= 360; if (dl < -180) dl += 360;
    return [this.cv.width / 2 + dl * this.zoom, this.cv.height / 2 - (lat - this.cLat) * this.zoom];
  }
  toLatLon(x, y) { return [this.cLat - (y - this.cv.height / 2) / this.zoom, wrapLon(this.cLon + (x - this.cv.width / 2) / this.zoom)]; }
  draw(G, extra = {}) {
    { const r = this.cv.getBoundingClientRect(); if (r.width > 0 && Math.abs(r.width * devicePixelRatio - this.cv.width) > 2) this.resize(); }
    const { g, cv } = this; const W = cv.width, H = cv.height;
    const nav = G.nav;
    if (this.follow && nav) { this.cLat = nav.lat; this.cLon = nav.lon; }
    this.cLat = clamp(this.cLat, -85 + H / 2 / this.zoom, 85 - H / 2 / this.zoom);
    g.fillStyle = '#123d58'; g.fillRect(0, 0, W, H);
    // base chart (draw up to 3 copies for wrap)
    const mc = world.mapCanvas, sx = mc.width / 360, sy = mc.height / 180;
    const x0 = W / 2 - (this.cLon + 180) * this.zoom, y0 = H / 2 - (90 - this.cLat) * this.zoom;
    g.imageSmoothingEnabled = this.zoom < sx * 1.5;
    for (const k of [-1, 0, 1]) {
      const xo = x0 + k * 360 * this.zoom;
      if (xo > W || xo + 360 * this.zoom < 0) continue;
      g.drawImage(mc, xo, y0, 360 * this.zoom, 180 * this.zoom);
    }
    // detailed 1:10m coastline around the ship when zoomed in
    const ft = fine.nav;
    if (ft && this.zoom > 25) {
      if (this._ftId !== ft.id) {
        this._ftId = ft.id; const N = ft.N; const c = document.createElement('canvas'); c.width = N; c.height = N;
        const cg = c.getContext('2d'); const im = cg.createImageData(N, N);
        for (let i = 0; i < N * N; i++) { const s = ft.sdf[i]; const k = i * 4;
          if (s > 0) { im.data[k] = 196; im.data[k + 1] = 186; im.data[k + 2] = 150; im.data[k + 3] = 255; }
          else if (s > -250) { im.data[k] = 70; im.data[k + 1] = 140; im.data[k + 2] = 170; im.data[k + 3] = 255; }
          else if (s > -1500) { im.data[k] = 40; im.data[k + 1] = 112; im.data[k + 2] = 150; im.data[k + 3] = 255; }
          else { im.data[k] = 24; im.data[k + 1] = 96; im.data[k + 2] = 135; im.data[k + 3] = 255; } }
        cg.putImageData(im, 0, 0); this._ftCanvas = c;
      }
      const wDeg = ft.size / (111320 * ft.cosl), hDeg = ft.size / 111320;
      const [x, y] = this.toXY(ft.lat0 + hDeg / 2, ft.lon0 - wDeg / 2);
      g.imageSmoothingEnabled = true;
      g.drawImage(this._ftCanvas, x, y, wDeg * this.zoom, hDeg * this.zoom);
    }
    const dpr = devicePixelRatio, fs = (this.mini ? 9 : 11) * dpr;
    const vis = (x, y, m = 40) => x > -m && x < W + m && y > -m && y < H + m;
    const t = G.time;
    // fishing grounds
    if (this.layers.fishing && !this.mini) {
      g.setLineDash([4 * dpr, 4 * dpr]); g.lineWidth = 1 * dpr;
      for (const f of FISHING_GROUNDS) {
        const [x, y] = this.toXY(f.lat, f.lon); const r = f.r / 111 * this.zoom;
        if (!vis(x, y, r)) continue;
        g.strokeStyle = 'rgba(120,255,170,0.55)'; g.fillStyle = 'rgba(120,255,170,0.06)';
        g.beginPath(); g.ellipse(x, y, r / Math.max(.2, Math.cos(f.lat * DEG)), r, 0, 0, Math.PI * 2); g.fill(); g.stroke();
        if (this.zoom > 3) { g.fillStyle = 'rgba(170,255,200,0.9)'; g.font = `${fs}px sans-serif`; g.textAlign = 'center'; g.fillText('🐟 ' + f.name, x, y); }
      }
      g.setLineDash([]);
    }
    if (this.layers.piracy && !this.mini) {
      for (const z of PIRACY_ZONES) {
        const [x, y] = this.toXY(z.lat, z.lon); const r = z.r / 111 * this.zoom;
        if (!vis(x, y, r)) continue;
        g.fillStyle = 'rgba(255,40,40,0.08)'; g.strokeStyle = 'rgba(255,80,80,0.5)'; g.lineWidth = dpr;
        g.beginPath(); g.ellipse(x, y, r / Math.cos(z.lat * DEG), r, 0, 0, Math.PI * 2); g.fill(); g.stroke();
        if (this.zoom > 3) { g.fillStyle = '#ff9a9a'; g.font = `${fs}px sans-serif`; g.textAlign = 'center'; g.fillText('⚠ Piracy risk: ' + z.name, x, y - r - 4); }
      }
    }
    // currents
    if (this.layers.currents) {
      const step = this.zoom < 3 ? 6 : this.zoom < 8 ? 3 : this.zoom < 20 ? 1 : 0.5;
      const [la0, lo0] = this.toLatLon(0, 0), [la1] = this.toLatLon(W, H);
      const lonSpan = W / this.zoom;
      g.lineWidth = 1.3 * dpr;
      for (let la = Math.floor(la1 / step) * step; la <= la0; la += step) {
        for (let lo = Math.floor(lo0 / step) * step; lo <= lo0 + lonSpan; lo += step) {
          const [u, v] = currentAt(la, lo);
          const sp = Math.hypot(u, v); if (sp < 0.12) continue;
          const [x, y] = this.toXY(la, lo);
          const len = clamp(sp * 9, 4, 20) * dpr * (this.mini ? .6 : 1);
          const ang = Math.atan2(-v, u);
          const a = clamp(sp / 1.2, 0.25, 1);
          g.strokeStyle = `rgba(${sp > 1 ? '255,170,90' : '150,220,255'},${a})`;
          arrow(g, x, y, ang, len, 3 * dpr);
        }
      }
    }
    // wind
    if (this.layers.wind && !this.mini) {
      const step = this.zoom < 3 ? 10 : this.zoom < 8 ? 5 : 2;
      const [la0, lo0] = this.toLatLon(0, 0), [la1] = this.toLatLon(W, H);
      g.lineWidth = 1 * dpr;
      for (let la = Math.floor(la1 / step) * step; la <= la0; la += step) for (let lo = Math.floor(lo0 / step) * step; lo <= lo0 + W / this.zoom; lo += step) {
        const w = weatherAt(la, lo, t);
        const [x, y] = this.toXY(la, lo);
        g.strokeStyle = `rgba(255,255,255,${clamp(w.speed / 20, 0.2, 0.8)})`;
        arrow(g, x, y, Math.atan2(-w.v, w.u), clamp(w.speed * 1.4, 5, 26) * dpr, 4 * dpr);
      }
    }
    // storms
    if (this.layers.storms) {
      for (const s of world.storms) {
        const [x, y] = this.toXY(s.lat, s.lon); const r = s.radius / 111 * this.zoom;
        if (!vis(x, y, r * 2)) continue;
        const cat = s.wind > 33 ? Math.min(5, Math.floor((s.wind - 33) / 9) + 1) : 0;
        const grd = g.createRadialGradient(x, y, 0, x, y, r * 1.4);
        grd.addColorStop(0, `rgba(255,${cat ? 60 : 160},${cat ? 60 : 200},0.45)`); grd.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grd; g.beginPath(); g.arc(x, y, r * 1.4, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 1.5 * dpr;
        const rot = (t / 4000) % (Math.PI * 2) * (s.lat > 0 ? -1 : 1);
        for (let k = 0; k < 3; k++) { g.beginPath(); for (let a = 0; a < 3.5; a += 0.15) { const rr = (a / 3.5) * r * 0.9; const aa = a * (s.lat > 0 ? -1 : 1) + k * 2.09 + rot; g.lineTo(x + Math.cos(aa) * rr, y + Math.sin(aa) * rr); } g.stroke(); }
        if (!this.mini) { g.fillStyle = '#fff'; g.font = `bold ${fs}px sans-serif`; g.textAlign = 'center'; g.fillText(`${s.type === 'tropical' ? (cat ? 'Hurricane/Typhoon Cat ' + cat : 'Tropical Storm') : 'Storm'} ${s.name}  ${Math.round(s.wind * 1.944)} kn`, x, y - r - 6 * dpr); }
      }
    }
    // landmarks
    if (this.layers.landmarks && !this.mini && this.zoom > 2) {
      g.font = `${fs}px sans-serif`; g.textAlign = 'left';
      for (const l of LANDMARKS) {
        const [x, y] = this.toXY(l.lat, l.lon); if (!vis(x, y)) continue;
        const done = G.discovered.includes(l.name);
        g.fillStyle = done ? '#ffe680' : '#ffffff';
        g.fillText(done ? '★' : '☆', x - 5 * dpr, y + 4 * dpr);
        if (this.zoom > 6) { g.fillStyle = 'rgba(255,240,180,0.85)'; g.fillText(l.name, x + 8 * dpr, y + 4 * dpr); }
      }
    }
    // route
    if (nav && nav.route) {
      g.strokeStyle = '#ffdf4a'; g.lineWidth = 2 * dpr; g.setLineDash([8 * dpr, 6 * dpr]);
      g.beginPath();
      let prev = null;
      const pts = [[nav.lat, nav.lon], ...nav.route.pts.slice(nav.routeIdx)];
      for (const [la, lo] of pts) { const [x, y] = this.toXY(la, lo); if (!prev || Math.abs(x - prev[0]) > W * 0.6) g.moveTo(x, y); else g.lineTo(x, y); prev = [x, y]; }
      g.stroke(); g.setLineDash([]);
    }
    // mission destinations
    const destIds = new Set(G.missions.map(m => m.to));
    // ports
    if (this.layers.ports) {
      for (const p of PORTS) {
        const [x, y] = this.toXY(p.lat, p.lon); if (!vis(x, y)) continue;
        const isDest = destIds.has(p.id);
        const r = (p.size + 1.5) * dpr * (this.mini ? 0.8 : 1);
        g.fillStyle = isDest ? '#ffd24a' : G.docked === p.id ? '#5fdc8b' : '#ffffff';
        g.strokeStyle = '#0b2233'; g.lineWidth = 1.5 * dpr;
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
        if ((this.zoom > 3.5 || p.size === 3 || isDest) && !(this.mini && !isDest && p.size < 3)) {
          g.font = `${p.size === 3 ? 'bold ' : ''}${fs}px sans-serif`; g.textAlign = 'left';
          g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillText(p.name, x + 5 * dpr + 1, y - 3 * dpr + 1);
          g.fillStyle = isDest ? '#ffe680' : '#f2f6f8'; g.fillText(p.name, x + 5 * dpr, y - 3 * dpr);
        }
      }
    }
    // own ship
    if (nav && !extra.hideShip) {
      const [x, y] = this.toXY(nav.lat, nav.lon);
      g.save(); g.translate(x, y); g.rotate(nav.heading * DEG);
      g.fillStyle = extra.navOff ? '#ff9a3a' : '#ff4a4a'; g.strokeStyle = '#fff'; g.lineWidth = 1.5 * dpr;
      const s = (this.mini ? 6 : 8) * dpr;
      g.beginPath(); g.moveTo(0, -s * 1.6); g.lineTo(s * 0.8, s); g.lineTo(0, s * 0.5); g.lineTo(-s * 0.8, s); g.closePath(); g.fill(); g.stroke();
      g.restore();
      // course vector (6 minutes)
      if (nav.sog > 0.3) {
        const d = nav.sog * 3600 / 111320 * this.zoom * (this.zoom > 50 ? 0.1 : 1);
        g.strokeStyle = 'rgba(255,120,120,0.8)'; g.lineWidth = 1.5 * dpr;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.sin(nav.cog * DEG) * d, y - Math.cos(nav.cog * DEG) * d); g.stroke();
      }
      if (extra.navOff) { g.strokeStyle = 'rgba(255,154,58,0.6)'; g.beginPath(); g.arc(x, y, 18 * dpr, 0, Math.PI * 2); g.stroke(); }
    }
    // hover info
    if (this.hover && !this.mini) {
      const [la, lo] = this.toLatLon(this.hover[0], this.hover[1]);
      const c = currentAt(la, lo), w = weatherAt(la, lo, t);
      const txt = `${la.toFixed(2)}°, ${lo.toFixed(2)}°  |  Wind ${Math.round(w.speed * 1.944)} kn from ${Math.round(w.from)}°  |  Waves ${w.hs.toFixed(1)} m  |  Current ${(Math.hypot(c[0], c[1]) * 1.944).toFixed(1)} kn`;
      g.font = `${12 * dpr}px sans-serif`; g.textAlign = 'left';
      const tw = g.measureText(txt).width;
      g.fillStyle = 'rgba(5,20,30,0.8)'; g.fillRect(10 * dpr, H - 30 * dpr, tw + 16 * dpr, 22 * dpr);
      g.fillStyle = '#dfefff'; g.fillText(txt, 18 * dpr, H - 14 * dpr);
    }
    // scale bar
    if (!this.mini) {
      const kmPerPx = 111 / this.zoom * devicePixelRatio * Math.cos(this.cLat * DEG);
      const nice = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
      const target = 150 * kmPerPx / 1.852; const nm = nice.find(n => n > target * 0.5) || 5000;
      const px = nm * 1.852 / kmPerPx;
      g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(W - 30 * dpr - px * dpr, H - 20 * dpr); g.lineTo(W - 30 * dpr, H - 20 * dpr); g.stroke();
      g.fillStyle = '#fff'; g.font = `${11 * dpr}px sans-serif`; g.textAlign = 'right'; g.fillText(`${nm} nm`, W - 30 * dpr, H - 26 * dpr);
    }
  }
  portAt(x, y) {
    let best = null, bd = 14 * devicePixelRatio;
    for (const p of PORTS) { const [px, py] = this.toXY(p.lat, p.lon); const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = p; } }
    return best;
  }
}
function arrow(g, x, y, ang, len, head) {
  const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len;
  g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey);
  g.moveTo(ex, ey); g.lineTo(ex - Math.cos(ang - 0.5) * head, ey - Math.sin(ang - 0.5) * head);
  g.moveTo(ex, ey); g.lineTo(ex - Math.cos(ang + 0.5) * head, ey - Math.sin(ang + 0.5) * head);
  g.stroke();
}
