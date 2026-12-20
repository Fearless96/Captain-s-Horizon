// 2D nautical chart of the real world with ports, currents, weather, fishing grounds, landmarks & routes.
import { world, currentAt, weatherAt } from './world.js';
import { PORTS } from './data/ports.js';
import { FISHING_GROUNDS, LANDMARKS, PIRACY_ZONES } from './data/geo.js';
import { DEG, clamp, wrapLon } from './util.js';
import { fine } from './fineland.js';
import { CARVE } from './data/ports.js';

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
  // horizontal scale: plain lat/lon grid when zoomed out, true local shapes (cos-lat) when zoomed in
  get kx() { const c = Math.max(0.15, Math.cos(this.cLat * DEG)); return 1 + (c - 1) * clamp((this.zoom - 6) / 24, 0, 1); }
  toXY(lat, lon) {
    let dl = lon - this.cLon; if (dl > 180) dl -= 360; if (dl < -180) dl += 360;
    return [this.cv.width / 2 + dl * this.zoom * this.kx, this.cv.height / 2 - (lat - this.cLat) * this.zoom];
  }
  toLatLon(x, y) { return [this.cLat - (y - this.cv.height / 2) / this.zoom, wrapLon(this.cLon + (x - this.cv.width / 2) / (this.zoom * this.kx))]; }
  draw(G, extra = {}) {
    { const r = this.cv.getBoundingClientRect(); if (r.width > 0 && Math.abs(r.width * devicePixelRatio - this.cv.width) > 2) this.resize(); }
    const { g, cv } = this; const W = cv.width, H = cv.height;
    const nav = G.nav;
    if (this.follow && nav) { this.cLat = nav.lat; this.cLon = nav.lon; }
    this.cLat = clamp(this.cLat, -85 + H / 2 / this.zoom, 85 - H / 2 / this.zoom);
    g.fillStyle = '#123d58'; g.fillRect(0, 0, W, H);
    const VZ = this.mini ? 40 : 16; // zoom (px/deg) above which the vector chart is drawn
    if (this.zoom < VZ * 1.25 || !fine.ready) {
      // base chart raster (draw up to 3 copies for wrap)
      const mc = world.mapCanvas, sx = mc.width / 360;
      const kx = this.kx, x0 = W / 2 - (this.cLon + 180) * this.zoom * kx, y0 = H / 2 - (90 - this.cLat) * this.zoom;
      g.imageSmoothingEnabled = this.zoom < sx * 1.5;
      for (const k of [-1, 0, 1]) {
        const xo = x0 + k * 360 * this.zoom * kx;
        if (xo > W || xo + 360 * this.zoom * kx < 0) continue;
        g.drawImage(mc, xo, y0, 360 * this.zoom * kx, 180 * this.zoom);
      }
    }
    if (this.zoom >= VZ && fine.ready) {
      const a = clamp((this.zoom - VZ) / (VZ * 0.25), 0, 1);
      g.globalAlpha = a; g.drawImage(this.vectorChart(W, H), 0, 0); g.globalAlpha = 1;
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
      const lonSpan = W / (this.zoom * this.kx);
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
      for (let la = Math.floor(la1 / step) * step; la <= la0; la += step) for (let lo = Math.floor(lo0 / step) * step; lo <= lo0 + W / (this.zoom * this.kx); lo += step) {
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
    // hand-plotted route (waypoints)
    if (G.plan && G.plan.pts.length && !this.mini && extra.planInfo) {
      const info = extra.planInfo();
      if (info) {
        const all = [[nav.lat, nav.lon], ...G.plan.pts];
        for (let i = 1; i < all.length; i++) {
          const [x0, y0] = this.toXY(all[i - 1][0], all[i - 1][1]), [x1, y1] = this.toXY(all[i][0], all[i][1]);
          if (Math.abs(x1 - x0) > W * 0.6) continue;
          const leg = info.legs[i - 1];
          g.strokeStyle = leg.ok ? 'rgba(90,230,255,0.95)' : 'rgba(255,80,80,0.95)'; g.lineWidth = 2.5 * dpr; g.setLineDash(leg.ok ? [] : [6 * dpr, 5 * dpr]);
          g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.setLineDash([]);
          if (Math.hypot(x1 - x0, y1 - y0) > 90 * dpr) {
            const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, lab = `${(leg.km / 1.852).toFixed(leg.km < 20 ? 1 : 0)} nm · ${Math.round(leg.brg)}°${leg.ok ? '' : ' ⚠ land'}`;
            g.font = `${10 * dpr}px sans-serif`; g.textAlign = 'center'; const tw = g.measureText(lab).width;
            g.fillStyle = 'rgba(5,25,38,0.75)'; g.fillRect(mx - tw / 2 - 4 * dpr, my - 16 * dpr, tw + 8 * dpr, 14 * dpr);
            g.fillStyle = leg.ok ? '#bff3ff' : '#ffb0b0'; g.fillText(lab, mx, my - 5 * dpr);
          }
        }
        G.plan.pts.forEach(([la, lo], i) => {
          const [x, y] = this.toXY(la, lo); const last = i === G.plan.pts.length - 1;
          g.fillStyle = last && G.plan.dest ? '#ffd24a' : '#5ae6ff'; g.strokeStyle = '#06202e'; g.lineWidth = 2 * dpr;
          g.beginPath(); g.arc(x, y, 7 * dpr, 0, Math.PI * 2); g.fill(); g.stroke();
          g.fillStyle = '#06202e'; g.font = `bold ${9 * dpr}px sans-serif`; g.textAlign = 'center'; g.fillText(String(i + 1), x, y + 3 * dpr);
        });
        // summary box
        const st = extra.planSpeedKn || 10;
        const txt = `Plotted route: ${G.plan.pts.length} waypoint${G.plan.pts.length > 1 ? 's' : ''} · ${(info.km / 1.852).toFixed(0)} nm · ~${(info.km / 1.852 / st).toFixed(1)} h at ${Math.round(st)} kn${info.legs.some(l => !l.ok) ? ' · ⚠ red legs cross land (they will be routed around it)' : ''}`;
        g.font = `${12 * dpr}px sans-serif`; g.textAlign = 'left'; const tw = g.measureText(txt).width;
        g.fillStyle = 'rgba(5,20,30,0.85)'; g.fillRect(10 * dpr, H - 58 * dpr, tw + 16 * dpr, 22 * dpr);
        g.fillStyle = '#bff3ff'; g.fillText(txt, 18 * dpr, H - 42 * dpr);
      }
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
      const kmPerPx = 111 / (this.zoom * this.kx) * devicePixelRatio * Math.cos(this.cLat * DEG);
      const nice = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
      const target = 150 * kmPerPx / 1.852; const nm = nice.find(n => n > target * 0.5) || 5000;
      const px = nm * 1.852 / kmPerPx;
      g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(W - 30 * dpr - px * dpr, H - 20 * dpr); g.lineTo(W - 30 * dpr, H - 20 * dpr); g.stroke();
      g.fillStyle = '#fff'; g.font = `${11 * dpr}px sans-serif`; g.textAlign = 'right'; g.fillText(`${nm} nm`, W - 30 * dpr, H - 26 * dpr);
    }
  }
  // ---- cached vector nautical chart (Natural Earth 1:10m coastline) ----
  vectorChart(W, H) {
    const key = [W, H, this.zoom.toFixed(3), this.cLat.toFixed(4), this.cLon.toFixed(4), this.mini].join('|');
    if (this._vc && this._vcKey === key) return this._vc;
    const c = this._vc || document.createElement('canvas');
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const g = c.getContext('2d'); this._vc = c; this._vcKey = key;
    const dpr = devicePixelRatio, z = this.zoom, kx = this.kx;
    const lonHalf = W / 2 / (z * kx) + 0.2, latHalf = H / 2 / z + 0.2;
    const la0 = this.cLat - latHalf, la1 = this.cLat + latHalf;
    const SEA = '#1d5f86';
    g.fillStyle = SEA; g.fillRect(0, 0, W, H);
    const tol = 0.8 * dpr; // px decimation
    g.beginPath();
    for (const r of fine.rings) {
      if (r.y1 < la0 || r.y0 > la1) continue;
      for (const sh of [0, -360, 360]) {
        const dmin = r.x0 + sh - this.cLon, dmax = r.x1 + sh - this.cLon;
        if (dmax < -lonHalf || dmin > lonHalf) continue;
        const p = r.p; let lx = 1e9, ly = 1e9, first = true;
        for (let i = 0; i < p.length; i += 2) {
          const x = W / 2 + (p[i] + sh - this.cLon) * z * kx, y = H / 2 - (p[i + 1] - this.cLat) * z;
          if (first) { g.moveTo(x, y); first = false; lx = x; ly = y; continue; }
          if (Math.abs(x - lx) + Math.abs(y - ly) < tol) continue;
          g.lineTo(x, y); lx = x; ly = y;
        }
        g.closePath();
      }
    }
    g.lineJoin = 'round'; g.lineCap = 'round';
    // shallow-water bands: distance from the coast stands in for depth contours (no bathymetry data)
    const nmPx = z / 60; // px per nautical mile
    const bands = this.mini ? [[3, '#2b7aa0']] : [[10, '#25709a'], [5, '#2f82ab'], [2, '#3d95bb'], [0.6, '#59acc9']];
    for (const [nm, col] of bands) {
      const w = nm * 2 * nmPx; if (w < 1.5 || w > 6000) continue;
      if (!this.mini && w > 10) { g.strokeStyle = 'rgba(205,238,250,0.5)'; g.lineWidth = w + 1.4 * dpr; g.stroke(); } // contour rim
      g.strokeStyle = col; g.lineWidth = w; g.stroke();
    }
    // land
    g.fillStyle = this.mini ? '#cbbd8e' : '#e2d6a8'; g.fill('evenodd');
    // subtle inland shading just inside the coast
    if (!this.mini && nmPx > 1.5) {
      g.save(); g.clip('evenodd');
      g.strokeStyle = 'rgba(150,130,80,0.16)'; g.lineWidth = Math.min(300, nmPx * 6); g.stroke();
      g.strokeStyle = 'rgba(120,100,60,0.10)'; g.lineWidth = Math.min(600, nmPx * 18); g.stroke();
      g.restore();
    }
    // coastline
    g.strokeStyle = this.mini ? '#5a4f33' : '#4a3f28'; g.lineWidth = (this.mini ? 0.8 : 1.2) * dpr; g.stroke();
    // canals, straits and dredged fairways (magenta, as on real charts)
    if (!this.mini && z > 12) {
      g.strokeStyle = 'rgba(214,60,170,0.8)'; g.lineWidth = 1.4 * dpr; g.setLineDash([7 * dpr, 4 * dpr]);
      for (const line of CARVE) { g.beginPath(); line.forEach(([la, lo], i) => { const [x, y] = this.toXY(la, lo); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); }
      g.setLineDash([]);
    }
    // harbour leading lines, fairway buoys and anchorages when zoomed in close
    if (!this.mini && z > 60) {
      for (const p of PORTS) {
        if (!p.approach || Math.abs(p.lat - this.cLat) > latHalf + 0.3) continue;
        const [px, py] = this.toXY(p.lat, p.lon); if (px < -300 || px > W + 300 || py < -300 || py > H + 300) continue;
        g.strokeStyle = 'rgba(214,60,170,0.85)'; g.lineWidth = 1.3 * dpr; g.setLineDash([5 * dpr, 4 * dpr]);
        g.beginPath(); p.approach.forEach(([la, lo], i) => { const [x, y] = this.toXY(la, lo); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); g.setLineDash([]);
        const [ax, ay] = this.toXY(p.approach[0][0], p.approach[0][1]);
        g.fillStyle = '#d33'; g.beginPath(); g.arc(ax, ay, 4.5 * dpr, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fff'; g.fillRect(ax - 1 * dpr, ay - 4.5 * dpr, 2 * dpr, 9 * dpr);
        const [bx, by] = this.toXY(p.alat, p.alon); anchorIcon(g, bx, by, 7 * dpr);
      }
    }
    // graticule with degree/minute labels and a compass rose
    if (!this.mini) {
      const stepDeg = [30, 10, 5, 2, 1, 0.5, 0.25, 1 / 6, 1 / 12, 1 / 30, 1 / 60].find(st => st * z <= 260 * dpr && st * z >= 90 * dpr) || (z > 60 * 260 ? 1 / 60 : 1);
      g.strokeStyle = 'rgba(255,255,255,0.13)'; g.lineWidth = 1; g.font = `${10 * dpr}px sans-serif`; g.fillStyle = 'rgba(235,245,255,0.65)';
      const fmt = (v, pos, neg) => { const a = Math.abs(v), d = Math.floor(a + 1e-9), m = Math.round((a - d) * 60); return m === 60 ? `${d + 1}°${v >= 0 ? pos : neg}` : `${d}°${m ? String(m).padStart(2, '0') + "'" : ''}${v >= 0 ? pos : neg}`; };
      for (let la = Math.ceil(la0 / stepDeg) * stepDeg; la <= la1; la += stepDeg) { const y = H / 2 - (la - this.cLat) * z; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); g.textAlign = 'left'; g.fillText(fmt(la, 'N', 'S'), 4 * dpr, y - 3 * dpr); }
      const lo0 = this.cLon - lonHalf, lo1 = this.cLon + lonHalf;
      for (let lo = Math.ceil(lo0 / stepDeg) * stepDeg; lo <= lo1; lo += stepDeg) { const x = W / 2 + (lo - this.cLon) * z * kx; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); g.textAlign = 'center'; g.fillText(fmt(wrapLon(lo), 'E', 'W'), x, H - 4 * dpr); }
      compassRose(g, W - 90 * dpr, H - 150 * dpr, 52 * dpr);
    }
    return c;
  }
  waypointAt(G, x, y) {
    if (!G.plan) return -1;
    let best = -1, bd = 12 * devicePixelRatio;
    G.plan.pts.forEach(([la, lo], i) => { const [px, py] = this.toXY(la, lo); const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  portAt(x, y, rad = 14) {
    let best = null, bd = rad * devicePixelRatio;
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

function anchorIcon(g, x, y, s) {
  g.save(); g.strokeStyle = '#7a1f6a'; g.lineWidth = Math.max(1.2, s * 0.2); g.lineCap = 'round';
  g.beginPath(); g.arc(x, y - s * 0.75, s * 0.22, 0, Math.PI * 2);
  g.moveTo(x, y - s * 0.52); g.lineTo(x, y + s * 0.6);
  g.moveTo(x - s * 0.45, y - s * 0.2); g.lineTo(x + s * 0.45, y - s * 0.2);
  g.moveTo(x - s * 0.65, y + s * 0.1); g.quadraticCurveTo(x - s * 0.5, y + s * 0.7, x, y + s * 0.6); g.quadraticCurveTo(x + s * 0.5, y + s * 0.7, x + s * 0.65, y + s * 0.1);
  g.stroke(); g.restore();
}
function compassRose(g, x, y, R) {
  g.save(); g.translate(x, y);
  g.strokeStyle = 'rgba(214,60,170,0.55)'; g.fillStyle = 'rgba(214,60,170,0.55)'; g.lineWidth = 1;
  g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(0, 0, R * 0.78, 0, Math.PI * 2); g.stroke();
  for (let d = 0; d < 360; d += 10) { const a = d * DEG, l = d % 30 ? 0.08 : 0.15; g.beginPath(); g.moveTo(Math.sin(a) * R, -Math.cos(a) * R); g.lineTo(Math.sin(a) * R * (1 - l), -Math.cos(a) * R * (1 - l)); g.stroke(); }
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4, L = k % 2 ? R * 0.45 : R * 0.75, w = R * 0.1;
    g.save(); g.rotate(a);
    g.beginPath(); g.moveTo(0, -L); g.lineTo(w, 0); g.lineTo(0, 0); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(0, -L); g.lineTo(-w, 0); g.lineTo(0, 0); g.closePath(); g.stroke();
    g.restore();
  }
  g.fillStyle = 'rgba(255,240,250,0.85)'; g.font = `bold ${Math.round(R * 0.26)}px serif`; g.textAlign = 'center'; g.fillText('N', 0, -R - 4);
  g.restore();
}
