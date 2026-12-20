// Procedurally painted illustrations of every catchable species (no image files needed).
// fishImg(id) returns a data-URL PNG (cached), fishTag(id, size) an <img> tag for HTML.

const W = 200, H = 100;
const cache = {};

// Body: len/height as a fraction of the canvas, colours top → belly, fins, pattern.
const FISH = {
  cod:        { h: .30, top: '#6f6a45', mid: '#a59a68', belly: '#ece6cf', fin: '#7d7450', pat: 'spots', spot: '#4f4a2e', line: '#f2ecd5', barbel: true, dorsal: 3, tail: 'square' },
  haddock:    { h: .27, top: '#4a4f57', mid: '#8b9097', belly: '#e9ebee', fin: '#4b5058', line: '#1d1f24', blotch: true, dorsal: 3, tail: 'fork' },
  halibut:    { h: .46, top: '#5b5145', mid: '#6f6455', belly: '#7b7060', fin: '#51483d', pat: 'mottle', spot: '#3f382f', flat: true, tail: 'moon' },
  herring:    { h: .22, top: '#2f5f86', mid: '#9db8c9', belly: '#f1f5f8', fin: '#90a7b6', shine: true, tail: 'fork' },
  mackerel:   { h: .21, top: '#1f6b62', mid: '#5f9a8e', belly: '#eef3f0', fin: '#3f6f66', pat: 'tiger', spot: '#0d2f2b', tail: 'fork', finlets: true },
  plaice:     { h: .48, top: '#7a6a4a', mid: '#8a7a58', belly: '#93835f', fin: '#6d5e41', pat: 'orange', spot: '#e0701f', flat: true, tail: 'round' },
  pollock:    { h: .25, top: '#3c4d4a', mid: '#87958b', belly: '#e6ece6', fin: '#55645e', line: '#cfd8d1', dorsal: 3, tail: 'square' },
  capelin:    { h: .18, top: '#4e7a6b', mid: '#a8c3b8', belly: '#f1f5f3', fin: '#9fb7ad', shine: true, tail: 'fork' },
  salmon:     { h: .27, top: '#4b6273', mid: '#b5c1c8', belly: '#f6f3ef', fin: '#73828c', pat: 'xspots', spot: '#1f2a33', adipose: true, tail: 'square' },
  anchovy:    { h: .17, top: '#3d6a7e', mid: '#c4d3da', belly: '#f4f7f8', fin: '#a5b6be', stripe: '#d9e3e8', tail: 'fork' },
  sardine:    { h: .20, top: '#2d5c7a', mid: '#a9c0cf', belly: '#f4f7f9', fin: '#98acb9', pat: 'dots', spot: '#203f55', shine: true, tail: 'fork' },
  snapper:    { h: .36, top: '#c8323a', mid: '#e86a60', belly: '#f7c7bd', fin: '#d4434a', tail: 'fork', spiny: true },
  mahimahi:   { h: .32, top: '#1d8a5a', mid: '#7fc94a', belly: '#f2dc4a', fin: '#2a7fb8', pat: 'dots', spot: '#1e5fa0', blunt: true, longDorsal: true, tail: 'fork' },
  marlin:     { h: .25, top: '#1d3b6e', mid: '#5f86b8', belly: '#eef2f6', fin: '#203a66', pat: 'bars', spot: '#9fd0ff', bill: .28, sail: true, tail: 'moon' },
  tuna:       { h: .30, top: '#1d2d55', mid: '#7f93a8', belly: '#eef0f2', fin: '#e8c21a', stripe: '#e8c21a', finlets: true, tail: 'moon', longFins: true },
  bluefin:    { h: .32, top: '#142443', mid: '#6c7f95', belly: '#eceff2', fin: '#2a3a55', pat: 'dots', spot: '#d9dee5', finlets: true, tail: 'moon' },
  swordfish:  { h: .23, top: '#3c3a4a', mid: '#7d7a88', belly: '#d9d6dc', fin: '#3a3846', bill: .34, tail: 'moon' },
  hake:       { h: .22, top: '#7d8086', mid: '#b4b8bd', belly: '#eceef0', fin: '#8f9399', dorsal: 2, tail: 'square', bigMouth: true },
  barramundi: { h: .30, top: '#5c6a63', mid: '#b5bfb6', belly: '#eff1ec', fin: '#6d6f5b', tail: 'round', spiny: true, bigEye: true },
  hoki:       { h: .20, top: '#3a5e73', mid: '#a2b6c2', belly: '#eef2f4', fin: '#7f97a5', taper: true, tail: 'point' },
  toothfish:  { h: .28, top: '#3f3b38', mid: '#6b6560', belly: '#a69f97', fin: '#3a3633', tail: 'square', bigMouth: true },
};

function grad(g, y0, y1, c) {
  const gr = g.createLinearGradient(0, y0, 0, y1);
  gr.addColorStop(0, c.top); gr.addColorStop(0.5, c.mid); gr.addColorStop(1, c.belly);
  return gr;
}

function drawFish(g, c) {
  const flat = c.flat;
  const bill = c.bill ? c.bill * W : 0;
  const x0 = 12 + bill, x1 = W - 40, cy = H * 0.52, h = c.h * H;
  const top = cy - h * 0.55, bot = cy + h * 0.45;
  // body outline: blunt head at x0, tail peduncle at x1
  const body = new Path2D();
  const ped = flat ? h * 0.18 : h * 0.1;
  body.moveTo(x0, cy + (c.blunt ? -h * 0.15 : 0));
  if (c.blunt) body.bezierCurveTo(x0, top - h * 0.1, x0 + 18, top, x0 + 40, top + 2);
  else body.bezierCurveTo(x0 + 8, top + h * 0.05, x0 + 30, top, x0 + 55, top);
  body.bezierCurveTo(x0 + 95, top, x1 - 30, cy - ped * 1.6, x1, cy - ped);
  body.lineTo(x1, cy + ped);
  body.bezierCurveTo(x1 - 30, cy + ped * 1.6, x0 + 85, bot, x0 + 45, bot);
  body.bezierCurveTo(x0 + 20, bot, x0 + 2, cy + h * 0.2, x0, cy + (c.blunt ? -h * 0.15 : 0));
  body.closePath();
  g.lineJoin = 'round';
  const fin = (pts, col = c.fin, a = 0.92) => { g.globalAlpha = a; g.fillStyle = col; g.beginPath(); g.moveTo(...pts[0]); for (let i = 1; i < pts.length; i++) g.lineTo(...pts[i]); g.closePath(); g.fill(); g.globalAlpha = 1; };
  // tail
  const tx = x1, tl = flat ? 26 : 30;
  if (c.tail === 'fork' || c.tail === 'moon') {
    const s = c.tail === 'moon' ? 1.25 : 1;
    g.fillStyle = c.fin; g.beginPath(); g.moveTo(tx - 4, cy - ped);
    g.quadraticCurveTo(tx + tl * 0.6, cy - h * 0.3 * s, tx + tl, cy - h * 0.62 * s);
    g.quadraticCurveTo(tx + tl * 0.55, cy, tx + tl, cy + h * 0.62 * s);
    g.quadraticCurveTo(tx + tl * 0.6, cy + h * 0.3 * s, tx - 4, cy + ped); g.closePath(); g.fill();
  } else if (c.tail === 'point') {
    fin([[tx - 4, cy - ped], [tx + tl * 1.2, cy], [tx - 4, cy + ped]]);
  } else {
    const r = c.tail === 'round';
    g.fillStyle = c.fin; g.beginPath(); g.moveTo(tx - 4, cy - ped); g.lineTo(tx + tl * 0.75, cy - h * 0.38);
    if (r) g.quadraticCurveTo(tx + tl * 1.1, cy, tx + tl * 0.75, cy + h * 0.38); else g.lineTo(tx + tl * 0.8, cy + h * 0.38);
    g.lineTo(tx - 4, cy + ped); g.closePath(); g.fill();
  }
  // fins behind body
  if (flat) {
    // flatfish: continuous fringe fins top and bottom
    fin([[x0 + 22, top + 6], [x0 + 60, top - 9], [x1 - 20, top + h * 0.3], [x1 - 6, cy - ped], [x0 + 60, top + 4]]);
    fin([[x0 + 40, bot - 4], [x0 + 80, bot + 8], [x1 - 22, bot - h * 0.3], [x1 - 6, cy + ped], [x0 + 70, bot - 4]]);
  } else if (c.sail) {
    fin([[x0 + 30, top + 3], [x0 + 45, top - h * 0.75], [x0 + 95, top - h * 0.35], [x1 - 30, top + h * 0.35], [x0 + 60, top + 3]]);
  } else if (c.longDorsal) {
    fin([[x0 + 6, top + 4], [x0 + 20, top - h * 0.28], [x1 - 15, cy - ped - 8], [x1 - 6, cy - ped], [x0 + 30, top + 4]]);
    fin([[x0 + 75, bot - 3], [x0 + 85, bot + 10], [x1 - 15, cy + ped + 8], [x1 - 6, cy + ped], [x0 + 90, bot - 3]]);
  } else if (c.dorsal === 3) {
    const L = x1 - x0 - 40;
    for (let k = 0; k < 3; k++) { const a = x0 + 40 + L * k / 3; fin([[a, top + 4], [a + L * 0.08, top - h * 0.32], [a + L * 0.3, top + h * 0.05]]); }
    for (let k = 0; k < 2; k++) { const a = x0 + 70 + (L - 30) * k / 2; fin([[a, bot - 4], [a + 10, bot + h * 0.22], [a + (L - 30) * 0.42, bot - h * 0.1]]); }
  } else {
    const spiny = c.spiny;
    fin([[x0 + 42, top + 3], [x0 + 55, top - h * (spiny ? 0.42 : 0.4)], [x0 + (spiny ? 110 : 80), top - h * (spiny ? 0.3 : 0.05)], [x0 + (spiny ? 118 : 88), top + 6]]);
    if (c.dorsal === 2) fin([[x0 + 95, top + 6], [x0 + 105, top - h * 0.2], [x1 - 14, cy - ped - 4], [x1 - 8, cy - ped]]);
    if (c.adipose) fin([[x1 - 30, top + h * 0.55], [x1 - 22, top + h * 0.3], [x1 - 16, top + h * 0.6]]);
    fin([[x0 + 90, bot - 4], [x0 + 100, bot + h * 0.28], [x0 + 125, bot - h * 0.05]]);
    if (c.longFins) { fin([[x0 + 70, top + 3], [x0 + 85, top - h * 0.75], [x0 + 95, top + 4]]); fin([[x0 + 80, bot - 3], [x0 + 92, bot + h * 0.75], [x0 + 100, bot - 3]]); }
  }
  if (c.finlets) for (let k = 0; k < 6; k++) { const x = x1 - 36 + k * 6; fin([[x, cy - ped - 3 - (6 - k) * 0.6], [x + 3, cy - ped - 9 - (6 - k)], [x + 5, cy - ped - 2]], c.stripe || c.fin); fin([[x, cy + ped + 3 + (6 - k) * 0.6], [x + 3, cy + ped + 9 + (6 - k)], [x + 5, cy + ped + 2]], c.stripe || c.fin); }
  // bill
  if (bill) { g.fillStyle = c.top; g.beginPath(); g.moveTo(x0 + 6, cy - 4); g.lineTo(x0 - bill, cy - 1); g.lineTo(x0 + 6, cy + 3); g.closePath(); g.fill(); }
  // body fill
  g.fillStyle = grad(g, top, bot, c); g.fill(body);
  g.save(); g.clip(body);
  // patterns
  const rnd = mulberry(c.h * 1e4 + c.top.charCodeAt(2));
  if (c.pat === 'spots' || c.pat === 'xspots' || c.pat === 'dots' || c.pat === 'mottle' || c.pat === 'orange') {
    const n = c.pat === 'mottle' ? 70 : c.pat === 'dots' ? 45 : 40;
    g.fillStyle = c.spot;
    for (let i = 0; i < n; i++) {
      const x = x0 + 10 + rnd() * (x1 - x0 - 10), y = top + rnd() * (c.pat === 'orange' || c.pat === 'mottle' ? h : h * 0.6);
      const r = c.pat === 'mottle' ? 2 + rnd() * 5 : c.pat === 'orange' ? 3 + rnd() * 2.5 : 1.2 + rnd() * 1.6;
      g.globalAlpha = c.pat === 'mottle' ? 0.35 : 0.85;
      if (c.pat === 'xspots') { g.strokeStyle = c.spot; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); g.stroke(); }
      else { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
    }
    g.globalAlpha = 1;
  }
  if (c.pat === 'tiger') { g.strokeStyle = c.spot; g.lineWidth = 2.2; for (let x = x0 + 40; x < x1; x += 9) { g.beginPath(); g.moveTo(x, top - 2); g.quadraticCurveTo(x + 6, top + h * 0.22, x - 2, top + h * 0.42); g.stroke(); } }
  if (c.pat === 'bars') { g.strokeStyle = c.spot; g.globalAlpha = 0.7; g.lineWidth = 2; for (let x = x0 + 30; x < x1 - 10; x += 12) { g.beginPath(); g.moveTo(x, top); g.lineTo(x + 3, cy + h * 0.1); g.stroke(); } g.globalAlpha = 1; }
  if (c.stripe) { g.fillStyle = c.stripe; g.globalAlpha = 0.85; g.fillRect(x0 + 30, cy - h * 0.08, x1 - x0 - 30, h * 0.09); g.globalAlpha = 1; }
  if (c.shine) { const sg = g.createLinearGradient(0, cy - h * 0.15, 0, cy + h * 0.15); sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,0.45)'); sg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = sg; g.fillRect(x0, cy - h * 0.15, x1 - x0, h * 0.3); }
  if (c.blotch) { g.fillStyle = '#1d1f24'; g.beginPath(); g.ellipse(x0 + 52, cy - h * 0.08, 5, 4, 0, 0, Math.PI * 2); g.fill(); }
  // belly shading & highlight
  const sh = g.createLinearGradient(0, top, 0, bot); sh.addColorStop(0, 'rgba(255,255,255,0.18)'); sh.addColorStop(0.35, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.18)');
  g.fillStyle = sh; g.fillRect(0, 0, W, H);
  // lateral line
  if (!flat) { g.strokeStyle = c.line || 'rgba(0,0,0,0.25)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x0 + 32, cy - h * 0.18); g.quadraticCurveTo((x0 + x1) / 2, cy - h * 0.25, x1, cy - ped * 0.2); g.stroke(); }
  // gill cover
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x0 + 34, top + h * 0.15); g.quadraticCurveTo(x0 + 44, cy, x0 + 32, bot - h * 0.12); g.stroke();
  g.restore();
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1; g.stroke(body);
  // pectoral fin over body
  if (!flat) fin([[x0 + 44, cy + h * 0.05], [x0 + 64, cy + h * (c.longFins ? 0.1 : 0.22)], [x0 + (c.longFins ? 100 : 68), cy + h * 0.02]], c.fin, 0.85);
  // eye
  const er = c.bigEye ? 5.2 : 4;
  const ex = x0 + (flat ? 20 : 18), ey = cy - h * (flat ? 0.28 : 0.14);
  g.fillStyle = '#f4f1e8'; g.beginPath(); g.arc(ex, ey, er, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#111'; g.beginPath(); g.arc(ex - 0.5, ey, er * 0.62, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(ex - 1.6, ey - 1.4, er * 0.22, 0, Math.PI * 2); g.fill();
  if (flat) { g.fillStyle = '#f4f1e8'; g.beginPath(); g.arc(ex + 9, ey + 6, er * 0.9, 0, Math.PI * 2); g.fill(); g.fillStyle = '#111'; g.beginPath(); g.arc(ex + 8.6, ey + 6, er * 0.55, 0, Math.PI * 2); g.fill(); }
  // mouth
  g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(x0 + 1, cy + (c.blunt ? -h * 0.05 : h * 0.06)); g.lineTo(x0 + (c.bigMouth ? 16 : 9), cy + h * 0.1); g.stroke();
  if (c.barbel) { g.beginPath(); g.moveTo(x0 + 8, cy + h * 0.22); g.lineTo(x0 + 6, cy + h * 0.36); g.stroke(); }
}

function drawShrimp(g, col = '#f09a7a', small = false) {
  const s = small ? 0.75 : 1; g.save(); g.translate(W / 2, H / 2 + 4); g.scale(s, s);
  g.strokeStyle = col; g.lineWidth = 1.2;
  for (let k = 0; k < 2; k++) { g.beginPath(); g.moveTo(-55, -8); g.bezierCurveTo(-80, -40, -30, -45, 40 + k * 10, -42 + k * 6); g.stroke(); }
  for (let i = 0; i < 6; i++) { const a = -45 + i * 12; g.beginPath(); g.moveTo(a, 8); g.lineTo(a - 4, 24); g.stroke(); }
  const segs = 7;
  for (let i = segs - 1; i >= 0; i--) {
    const t = i / (segs - 1), ang = -0.2 + t * 2.3, r = 34;
    const x = -40 + Math.sin(ang) * r + t * 40, y = -Math.cos(ang) * r * 0.55 + 6;
    const w = 15 - t * 7;
    const gr = g.createRadialGradient(x - 3, y - 4, 1, x, y, w); gr.addColorStop(0, '#ffd2bd'); gr.addColorStop(1, col);
    g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, w, w * 0.85, ang, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(120,40,20,0.35)'; g.stroke();
  }
  g.fillStyle = col; g.beginPath(); g.moveTo(45, 18); g.lineTo(62, 4); g.lineTo(62, 32); g.closePath(); g.fill();
  g.fillStyle = '#111'; g.beginPath(); g.arc(-52, -6, 3, 0, Math.PI * 2); g.fill();
  g.restore();
}
function drawCrab(g) {
  g.save(); g.translate(W / 2, H / 2 + 6);
  g.strokeStyle = '#9b2a1e'; g.lineCap = 'round';
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    g.lineWidth = 6 - i; g.beginPath(); const a = 14 + i * 10;
    g.moveTo(s * 20, a - 10); g.lineTo(s * (50 + i * 6), a - 22 - i * 4); g.lineTo(s * (72 + i * 8), a + 8); g.stroke();
  }
  for (const s of [-1, 1]) { g.lineWidth = 7; g.beginPath(); g.moveTo(s * 22, -10); g.lineTo(s * 40, -30); g.stroke(); g.fillStyle = '#b8332a'; g.beginPath(); g.ellipse(s * 46, -36, 11, 7, s * 0.6, 0, Math.PI * 2); g.fill(); }
  const gr = g.createRadialGradient(-8, -12, 4, 0, 0, 40); gr.addColorStop(0, '#e0604a'); gr.addColorStop(1, '#8f2418');
  g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, 36, 26, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,220,200,0.5)'; for (let i = 0; i < 14; i++) { g.beginPath(); g.arc(-26 + (i % 7) * 9, -8 + Math.floor(i / 7) * 12, 2, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#111'; for (const s of [-1, 1]) { g.beginPath(); g.arc(s * 7, -25, 3, 0, Math.PI * 2); g.fill(); }
  g.restore();
}
function drawLobster(g) {
  g.save(); g.translate(W / 2 + 6, H / 2);
  const col = '#2e3d63', hi = '#5a6fa5';
  g.strokeStyle = '#a33'; g.lineWidth = 1.2; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(-50, s * 4); g.quadraticCurveTo(-85, s * 30, -95, s * 44); g.stroke(); }
  for (const s of [-1, 1]) { g.fillStyle = col; g.beginPath(); g.ellipse(-62, s * 22, 20, 10, s * 0.4, 0, Math.PI * 2); g.fill(); g.strokeStyle = col; g.lineWidth = 5; g.beginPath(); g.moveTo(-30, s * 6); g.lineTo(-48, s * 16); g.stroke(); }
  const gr = g.createLinearGradient(0, -14, 0, 14); gr.addColorStop(0, hi); gr.addColorStop(1, col);
  g.fillStyle = gr; g.beginPath(); g.ellipse(-20, 0, 26, 13, 0, 0, Math.PI * 2); g.fill();
  for (let i = 0; i < 5; i++) { g.beginPath(); g.ellipse(12 + i * 11, 0, 8, 12 - i * 1.3, 0, 0, Math.PI * 2); g.fill(); }
  g.beginPath(); g.moveTo(66, 0); g.lineTo(84, -14); g.lineTo(88, 0); g.lineTo(84, 14); g.closePath(); g.fill();
  g.fillStyle = '#111'; g.beginPath(); g.arc(-42, -6, 2.4, 0, Math.PI * 2); g.fill(); g.beginPath(); g.arc(-42, 6, 2.4, 0, Math.PI * 2); g.fill();
  g.restore();
}
function drawOctopus(g, squid = false) {
  g.save(); g.translate(W / 2, H / 2);
  const col = squid ? '#e9c7c0' : '#b5523b', dark = squid ? '#b06a62' : '#7c2f20';
  if (squid) {
    g.rotate(-Math.PI / 2 + Math.PI / 2); // horizontal: mantle right, arms left
    g.strokeStyle = col; g.lineWidth = 4; g.lineCap = 'round';
    for (let i = 0; i < 8; i++) { const y = -10 + i * 3; g.beginPath(); g.moveTo(-20, y * 0.6); g.quadraticCurveTo(-55, y + Math.sin(i) * 8, -78, y * 1.2); g.stroke(); }
    const gr = g.createLinearGradient(0, -16, 0, 16); gr.addColorStop(0, col); gr.addColorStop(1, dark);
    g.fillStyle = gr; g.beginPath(); g.moveTo(-22, -13); g.quadraticCurveTo(40, -18, 72, 0); g.quadraticCurveTo(40, 18, -22, 13); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(50, -8); g.lineTo(80, -20); g.lineTo(72, 0); g.lineTo(80, 20); g.lineTo(50, 8); g.closePath(); g.fill();
    g.fillStyle = dark; for (let i = 0; i < 40; i++) { g.globalAlpha = 0.5; g.beginPath(); g.arc(-15 + Math.random() * 70, -10 + Math.random() * 20, 1, 0, Math.PI * 2); g.fill(); } g.globalAlpha = 1;
    g.fillStyle = '#111'; g.beginPath(); g.arc(-18, -4, 3.5, 0, Math.PI * 2); g.fill();
  } else {
    g.strokeStyle = col; g.lineCap = 'round';
    for (let i = 0; i < 8; i++) { const a = Math.PI * (0.15 + 0.7 * i / 7); g.lineWidth = 6; g.beginPath(); g.moveTo(Math.cos(a) * 14, 4); g.bezierCurveTo(Math.cos(a) * 40, 30, Math.cos(a) * 70, 10 + (i % 2) * 20, Math.cos(a) * 85, 34 - (i % 3) * 8); g.stroke(); }
    const gr = g.createRadialGradient(-6, -26, 4, 0, -16, 34); gr.addColorStop(0, '#d9785e'); gr.addColorStop(1, dark);
    g.fillStyle = gr; g.beginPath(); g.ellipse(0, -18, 26, 28, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f2e6c8'; for (const s of [-1, 1]) { g.beginPath(); g.arc(s * 12, 0, 4, 0, Math.PI * 2); g.fill(); } g.fillStyle = '#111'; for (const s of [-1, 1]) { g.fillRect(s * 12 - 3, -1, 6, 2); }
  }
  g.restore();
}

function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

export function fishImg(id) {
  if (cache[id]) return cache[id];
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  if (id === 'shrimp') drawShrimp(g);
  else if (id === 'krill') drawShrimp(g, '#f27b5f', true);
  else if (id === 'kingcrab') drawCrab(g);
  else if (id === 'lobster') drawLobster(g);
  else if (id === 'octopus') drawOctopus(g);
  else if (id === 'squid') drawOctopus(g, true);
  else drawFish(g, FISH[id] || FISH.cod);
  return (cache[id] = cv.toDataURL('image/png'));
}
export function fishTag(id, h = 34) { return `<img class="fishpic" src="${fishImg(id)}" style="height:${h}px" alt="">`; }
