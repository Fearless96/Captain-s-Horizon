// DOM user interface: HUD, port services, ship market, radio, saves, menus and mini-games.
import * as Game from './game.js';
import { G, ship, stats, toast, emit, on } from './game.js';
import { PORTS, PORT_BY_ID } from './data/ports.js';
import { BOATS, CLASSES, OPS, TRAITS, BOAT_BY_ID } from './data/boats.js';
import { SUPPLIES, UPGRADES, PAINT, FLAGS, FUEL_UNITS, upgradeCost } from './data/items.js';
import { SPECIES, LANDMARKS } from './data/geo.js';
import { fishTag } from './fishart.js';
import { COMPONENTS, condLabel, TELE, TELE_STOP, usesTelegraph, createShip, shipStats, paxCount, fishKg, cargoTons, shipValue, shipType, upLevel } from './ship.js';
import { INCIDENTS, sevName, combinedEffects } from './incidents.js';
import { shipsForSale, crewWagePerDay, fmtKg, GEAR, missionBlocker, CARGO_BY_ID } from './economy.js';
import { KN, DEG, money, fmtNum, fmtLat, fmtLon, esc, clamp, distKm, bearing } from './util.js';
import { localHour, gameDate, fishingGroundAt, piracyZoneAt } from './world.js';

const $ = s => document.querySelector(s);
const el = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); for (const k in attrs) e.setAttribute(k, attrs[k]); e.innerHTML = html; return e; };
export const UI = { modal: null, tab: null, view: '3d', controlsKey: '', mg: null, radioLog: [] };

// ---------- toasts ----------
on('toast', (msg, kind, pic) => {
  const box = $('#toasts');
  const t = el('div', { class: 'toast ' + kind + (pic ? ' withpic' : '') }, (pic && SPECIES[pic] ? fishTag(pic, 30) : '') + esc(msg));
  box.prepend(t);
  setTimeout(() => t.classList.add('fade'), 6500);
  setTimeout(() => t.remove(), 7600);
  while (box.children.length > 6) box.lastChild.remove();
});

// ---------- modal ----------
export function openModal(title, html, opts = {}) {
  UI.modal = opts.id || title;
  const m = $('#modal');
  m.classList.remove('hidden');
  m.querySelector('.panel').className = 'panel ' + (opts.wide ? 'wide' : '') + (opts.small ? ' small' : '');
  m.querySelector('.ptitle').innerHTML = title;
  m.querySelector('.pbody').innerHTML = html;
  m.querySelector('.pclose').style.display = opts.noClose ? 'none' : '';
  if (opts.pause !== false && G) G.paused = true;
  UI.onClose = opts.onClose;
}
export function closeModal() {
  if ($('#modal').classList.contains('hidden')) return;
  $('#modal').classList.add('hidden'); UI.modal = null;
  if (G) G.paused = false;
  UI.onClose?.(); UI.onClose = null;
}
export function modalOpen() { return !$('#modal').classList.contains('hidden'); }

// ---------- HUD ----------
const fmtClock = (t, lon) => { const h = localHour(t, lon); const hh = Math.floor(h), mm = Math.floor((h - hh) * 60); return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`; };
export function updateHUD(env) {
  if (!G) return;
  const s = ship(); if (!s) return;
  const st = stats(), t = st.t, nav = G.nav;
  const fx = combinedEffects(G.incidents);
  const d = gameDate(G.time);
  $('#t-date').textContent = d.toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  $('#t-time').textContent = `${fmtClock(G.time, nav.lon)} local · ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
  $('#t-money').textContent = money(G.money);
  $('#t-money').className = G.money < 0 ? 'neg' : '';
  $('#t-rep').textContent = `★ ${Math.round(G.captain.rep)}`;
  $('#t-comp').textContent = G.paused ? 'PAUSED' : `${G.compression}×`;
  $('#t-ship').textContent = `${s.flag} ${s.name}`;
  $('#t-loc').textContent = G.docked ? `⚓ ${PORT_BY_ID[G.docked].name}` : fx.navOff ? 'Position: DR estimate' : `${fmtLat(nav.lat)} ${fmtLon(nav.lon)}`;
  // instruments
  const kn = nav.sog / KN;
  $('#i-sog').textContent = kn.toFixed(1);
  $('#i-stw').textContent = (nav.u / KN).toFixed(1);
  $('#i-hdg').textContent = String(Math.round(nav.heading) % 360).padStart(3, '0') + '°';
  $('#i-cog').textContent = String(Math.round(nav.cog) % 360).padStart(3, '0') + '°';
  $('#i-wind').textContent = `${Math.round(env.windSpeed * 1.944)} kn · F${Game.beaufort(env.windSpeed)} · from ${Math.round(env.windFrom)}°`;
  $('#i-sea').textContent = `${env.hs.toFixed(1)} m (limit ${st.hs} m)${env.hs > st.hs ? ' ⚠' : ''}`;
  $('#i-sea').className = env.hs > st.hs ? 'bad' : env.hs > st.hs * 0.8 ? 'warn' : '';
  const cur = Math.hypot(env.curU, env.curV) / KN;
  $('#i-cur').textContent = `${cur.toFixed(1)} kn → ${Math.round((Math.atan2(env.curU, env.curV) / DEG + 360) % 360)}°`;
  const vis = env.fog > 0.3 ? 'Fog' : env.rain > 0.5 ? 'Heavy rain' : env.rain > 0.15 ? 'Rain' : env.cloud > 0.7 ? 'Overcast' : env.cloud > 0.4 ? 'Cloudy' : 'Clear';
  $('#i-wx').textContent = vis + (env.storm ? ` · ${env.storm.name}!` : '');
  drawCompass(env);
  // gauges
  const bars = [];
  if (t.fuelType !== 'none' && t.fuelType !== 'nuclear' && t.op !== 'electric') bars.push(['Fuel', s.fuel / st.fuelCap, `${fmtNum(s.fuel, t.fuelType === 'coal' ? 1 : 0)} ${FUEL_UNITS[t.fuelType]}`]);
  if (st.battery > 0) bars.push(['Battery', s.battery / st.battery, `${fmtNum(s.battery)} kWh`]);
  if (st.lubeCap > 0) bars.push(['Lube oil', s.lube / st.lubeCap, `${fmtNum(s.lube)} L`]);
  bars.push(['Provisions', Math.min(1, s.inv.provisions / ((s.crew + paxCount(s) + 1) * 7)), `${fmtNum(s.inv.provisions, 0)} p-days`]);
  if (s.flooding > 0.01) bars.push(['FLOODING', s.flooding / st.reserve, `${fmtNum(s.flooding, 1)} t`, true]);
  const avg = Object.values(s.cond).reduce((a, b) => a + b, 0) / 7;
  bars.push(['Condition', avg / 100, condLabel(avg)[0]]);
  $('#gauges').innerHTML = bars.map(([n, f, txt, inv]) => { f = clamp(f, 0, 1); const col = inv ? (f > .5 ? '#ff4b3a' : '#ffb03a') : f < .15 ? '#ff4b3a' : f < .35 ? '#ffb03a' : '#5fdc8b'; return `<div class="gauge"><span>${n}</span><div class="gbar"><i style="width:${f * 100}%;background:${col}"></i></div><b>${txt}</b></div>`; }).join('');
  // controls
  updateControls(env, st, s, nav);
  // incidents
  renderIncidents();
  // dock / status prompts
  const cand = Game.dockingCandidate();
  let prompt = '';
  if (G.docked) prompt = `<b>⚓ Moored at ${PORT_BY_ID[G.docked].name}</b> — <kbd>F</kbd> port services · <kbd>U</kbd> cast off`;
  else if (cand) prompt = `Near <b>${cand.p.name}</b> (${cand.d.toFixed(1)} km) — slow below 2.5 kn and press <kbd>F</kbd> to dock`;
  if (G.fishing) prompt += `${prompt ? '<br>' : ''}🎣 ${GEAR[G.fishing.gear].name} deployed — catch ${fmtKg(G.fishing.caught)} · hold ${fmtKg(fishKg(s))}/${fmtKg(t.fishHold)} · <kbd>G</kbd> to recover`;
  if (G.sinking) prompt = `<b class="bad">🚨 Abandoned ship — drifting in life rafts. Rescue ETA ${Game.fmtDur(Math.max(0, (G.sinking.eta - G.time) / 3600))}</b>`;
  const cgp = G.cg.map(c => `${Game.CG_TYPES[c.type].label.split('(')[0]}: ETA ${Game.fmtDur(Math.max(0, (c.eta - G.time) / 3600))}`).join(' · ');
  if (cgp) prompt += `${prompt ? '<br>' : ''}🛟 ${cgp}`;
  const sl = $('#prompt'); sl.innerHTML = prompt; sl.style.display = prompt ? '' : 'none';
  const status = G._prop?.status;
  $('#statusline').textContent = status || '';
  $('#statusline').style.display = status ? '' : 'none';
}

function drawCompass(env) {
  const cv = $('#compass'); const g = cv.getContext('2d'); const W = cv.width, H = cv.height, cx = W / 2, cy = H / 2, R = W / 2 - 8;
  const nav = G.nav;
  g.clearRect(0, 0, W, H);
  g.save(); g.translate(cx, cy);
  g.fillStyle = 'rgba(8,22,32,0.75)'; g.beginPath(); g.arc(0, 0, R + 6, 0, Math.PI * 2); g.fill();
  g.rotate(-nav.heading * DEG);
  g.strokeStyle = '#cfe3ee'; g.fillStyle = '#cfe3ee'; g.font = `bold ${W * 0.075}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let a = 0; a < 360; a += 10) {
    g.save(); g.rotate(a * DEG);
    g.lineWidth = a % 30 ? 1 : 2; g.beginPath(); g.moveTo(0, -R); g.lineTo(0, -R + (a % 30 ? 6 : 11)); g.stroke();
    if (a % 90 === 0) { g.fillStyle = a === 0 ? '#ff6a5a' : '#cfe3ee'; g.fillText('NESW'[a / 90], 0, -R + 22); }
    else if (a % 30 === 0) { g.font = `${W * 0.055}px sans-serif`; g.fillText(a / 10, 0, -R + 21); g.font = `bold ${W * 0.075}px sans-serif`; }
    g.restore();
  }
  // wind arrow (blowing from)
  g.save(); g.rotate(env.windFrom * DEG); g.fillStyle = '#7fd0ff'; g.beginPath(); g.moveTo(0, -R + 26); g.lineTo(-6, -R + 40); g.lineTo(6, -R + 40); g.fill(); g.restore();
  // current
  const cur = Math.hypot(env.curU, env.curV);
  if (cur > 0.05) { g.save(); g.rotate(Math.atan2(env.curU, env.curV)); g.strokeStyle = '#ffb36a'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 10); g.lineTo(0, -Math.min(R * 0.6, 20 + cur * 30)); g.stroke(); g.restore(); }
  // COG
  g.save(); g.rotate(nav.cog * DEG); g.strokeStyle = '#ffe25a'; g.setLineDash([4, 4]); g.lineWidth = 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -R + 12); g.stroke(); g.restore();
  // autopilot target
  if (nav.autopilot) { g.save(); g.rotate(nav.apHeading * DEG); g.fillStyle = '#5fdc8b'; g.beginPath(); g.moveTo(0, -R - 2); g.lineTo(-7, -R - 12); g.lineTo(7, -R - 12); g.fill(); g.restore(); }
  g.restore();
  // lubber line & boat
  g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(cx, cy - 16); g.lineTo(cx + 8, cy + 12); g.lineTo(cx - 8, cy + 12); g.closePath(); g.fill();
  g.fillStyle = '#ff6a5a'; g.fillRect(cx - 1.5, 4, 3, 14);
}

// ---------- vessel control panel ----------
function lever(id, label, val, min = -1, max = 1, opts = {}) {
  return `<div class="lever" data-id="${id}"><div class="lv-label">${label}</div><div class="lv-track" data-min="${min}" data-max="${max}"><div class="lv-zero" style="bottom:${(-min) / (max - min) * 100}%"></div><div class="lv-fill"></div><div class="lv-knob"></div></div><div class="lv-val">0</div>${opts.keys ? `<div class="lv-keys">${opts.keys}</div>` : ''}</div>`;
}
function setLever(id, val, actual, txt) {
  const L = document.querySelector(`.lever[data-id="${id}"]`); if (!L) return;
  const tr = L.querySelector('.lv-track'); const min = +tr.dataset.min, max = +tr.dataset.max;
  const f = (val - min) / (max - min);
  L.querySelector('.lv-knob').style.bottom = `calc(${f * 100}% - 7px)`;
  const z = (-min) / (max - min), a = actual != null ? (actual - min) / (max - min) : f;
  const fill = L.querySelector('.lv-fill'); fill.style.bottom = Math.min(z, a) * 100 + '%'; fill.style.height = Math.abs(a - z) * 100 + '%';
  L.querySelector('.lv-val').textContent = txt ?? `${Math.round(val * 100)}%`;
}
function buildControls(st, s) {
  const t = st.t, op = t.op;
  let h = `<div class="ctl-title">${esc(OPS[op].name)}</div><div class="ctl-row">`;
  if (usesTelegraph(op)) {
    h += `<div class="telegraph">${TELE.map((x, i) => `<div class="tele-step ${x.v === 0 ? 'stop' : x.v < 0 ? 'astern' : ''}" data-tele="${i}">${x.n}</div>`).slice().reverse().join('')}<div class="lv-keys">W / S</div></div>`;
    if (op === 'steam' || op === 'paddle') h += `<div class="boiler"><canvas id="boilerGauge" width="120" height="120"></canvas>${lever('stoke', 'Stoking', 0, 0, 1, { keys: '1 / 2' })}<button class="small" data-act="autostoke">Auto-stoke (T)</button></div>`;
    if (op === 'nuclear') h += lever('reactor', 'Reactor', 0, 0, 1);
  } else if (op === 'twin') {
    h += lever('twinL', 'Port', 0, -1, 1, { keys: '1 / 2' }) + lever('twinR', 'Stbd', 0, -1, 1, { keys: '3 / 4' });
  } else if (op === 'sail' || op === 'sailaux') {
    h += lever('sailSet', 'Sail set', 0, 0, 1, { keys: '1 / 2' }) + lever('sheet', 'Sheets', 0, 0, 1, { keys: '3 / 4' });
    if (op === 'sailaux') h += lever('n', 'Aux engine', 0, -0.5, 1, { keys: 'W / S' });
  } else {
    const lab = op === 'oar' ? 'Stroke rate' : op === 'hybrid' ? 'Power' : 'Throttle';
    h += lever('n', lab, 0, op === 'oar' ? -0.6 : -1, 1, { keys: 'W / S' });
  }
  h += `</div><div class="ctl-extra" id="ctlExtra"></div>`;
  h += `<div class="rudder"><div class="rd-label">Rudder <small>A / D · X centre</small></div><div class="rd-track"><div class="rd-zero"></div><div class="rd-cmd"></div><div class="rd-act"></div></div></div>`;
  h += `<div class="ctl-buttons">
    <button data-act="ap" title="Z">Autopilot</button>
    <button data-act="zero" title="0 — engines/throttle to 0% (sails stay set)">Throttle 0%</button>
    <button data-act="stop" title="Space">All stop</button>
    ${op === 'sailaux' ? '<button data-act="aux" title="T">Engine on/off</button>' : ''}
    ${op === 'hybrid' ? '<button data-act="hyb" title="T">Diesel/Electric</button>' : ''}
    ${st.thruster ? '<button data-act="thl" title="Q">◀ Thruster</button><button data-act="thr" title="E">Thruster ▶</button>' : ''}
    ${st.gear.length ? '<button data-act="fish" title="G">Fishing</button>' : ''}
    ${op !== 'sail' ? '<button data-act="hold25" title="J — hold 2,5 knots (rod fishing / trawling)">2,5 kn</button><button data-act="hold7" title="K — hold 7 knots (trolling)">7 kn</button>' : ''}
  </div>`;
  $('#controls').innerHTML = h;
}
function updateControls(env, st, s, nav) {
  const key = s.uid + st.t.op + st.thruster + st.gear.join();
  if (UI.controlsKey !== key) { UI.controlsKey = key; buildControls(st, s); }
  const op = st.t.op;
  if (usesTelegraph(op)) {
    document.querySelectorAll('.tele-step').forEach(e => { const i = +e.dataset.tele; e.classList.toggle('on', i === nav.tele); const rpm = TELE[i].v; e.classList.toggle('rpm', Math.abs(nav.n - rpm) < 0.08 && i !== nav.tele); });
    if (op === 'steam' || op === 'paddle') { setLever('stoke', nav.stoke, null, (nav.autoStoke ? 'AUTO ' : '') + Math.round(nav.stoke * 100) + '%'); drawBoiler(nav.pressure); }
    if (op === 'nuclear') setLever('reactor', nav.reactor, null, Math.round(nav.reactor * 100) + '%');
  } else if (op === 'twin') { setLever('twinL', nav.twinL, nav._nL || 0); setLever('twinR', nav.twinR, nav._nR || 0); }
  else if (op === 'sail' || op === 'sailaux') { setLever('sailSet', nav.sailSet, null, nav.sailSet < 0.03 ? 'Furled' : Math.round(nav.sailSet * 100) + '%'); setLever('sheet', nav.sheet, nav.idealSheet ?? null, nav.sheet < 0.2 ? 'Hard in' : nav.sheet > 0.8 ? 'Eased' : Math.round(nav.sheet * 100) + '%'); if (op === 'sailaux') setLever('n', nav.nCmd, nav.n, nav.auxOn ? Math.round(nav.nCmd * 100) + '%' : 'OFF'); }
  else setLever('n', nav.nCmd, nav.n, op === 'oar' ? `${Math.round(Math.abs(nav.nCmd) * 32)} spm` : null);
  // extra info line
  const ex = [];
  const rpm = Math.round(Math.abs(nav.n) * (st.t.len > 100 ? 90 : st.t.len > 30 ? 900 : 4500));
  if (!['oar', 'sail'].includes(op)) ex.push(`Engine: ${nav.n < -0.02 ? 'astern' : nav.n > 0.02 ? 'ahead' : 'idle'} ${rpm} rpm`);
  if (op === 'oar') ex.push(`Stamina ${Math.round(nav.stamina * 100)}%`);
  if (st.t.sail) { const twa = Math.abs(((nav.heading - env.windFrom + 540) % 360) - 180); ex.push(`Wind angle ${Math.round(twa)}° ${twa < 38 ? '(in irons — fall off!)' : twa < 60 ? 'close-hauled' : twa < 110 ? 'reach' : twa < 150 ? 'broad reach' : 'running'}`, `Trim ${Math.round((nav.trimEff ?? 0) * 100)}%${st.autoTrim ? ' (auto)' : ''}`); }
  if (op === 'sailaux') ex.push(`Aux ${nav.auxOn ? 'ON' : 'off'} (T)`);
  if (op === 'hybrid') ex.push(`Mode: ${nav.hybridMode === 'E' ? 'ELECTRIC (max 45%)' : 'DIESEL'} (T)`);
  if (op === 'hydrofoil') ex.push(nav.foiling ? '✈ FOILBORNE' : `Hull-borne (take-off ${st.t.foilKn} kn)`);
  if (op === 'jet' || op === 'turbine') ex.push('Steering needs thrust');
  if (st.thruster && Math.abs(nav.lateral) > 0.05) ex.push(`Thruster ${nav.lateral > 0 ? '▶' : '◀'} ${Math.round(Math.abs(nav.lateral) * 100)}%`);
  if (nav.autopilot) ex.push(nav.route ? `Route AP → ${nav.route.dest ? PORT_BY_ID[nav.route.dest].name : 'waypoint'} (${fmtNum(routeRemaining() / 1.852)} nm)` : `AP hold ${Math.round(nav.apHeading)}°`);
  $('#ctlExtra').innerHTML = ex.map(x => `<span>${x}</span>`).join('');
  const rd = $('.rd-cmd'), ra = $('.rd-act');
  if (rd) { rd.style.left = `${50 + nav.rudderCmd * 50}%`; ra.style.left = `${50 + nav.rudder * 50}%`; }
  const ap = document.querySelector('[data-act="ap"]'); if (ap) ap.classList.toggle('on', nav.autopilot);
  const h25 = document.querySelector('[data-act="hold25"]'); if (h25) h25.classList.toggle('on', nav.holdKn === 2.5);
  const h7 = document.querySelector('[data-act="hold7"]'); if (h7) h7.classList.toggle('on', nav.holdKn === 7);
}
function drawBoiler(p) {
  const cv = $('#boilerGauge'); if (!cv) return; const g = cv.getContext('2d');
  g.clearRect(0, 0, 120, 120); g.save(); g.translate(60, 64);
  g.lineWidth = 9;
  const seg = (a0, a1, c) => { g.strokeStyle = c; g.beginPath(); g.arc(0, 0, 46, Math.PI * (0.75 + a0 * 1.5), Math.PI * (0.75 + a1 * 1.5)); g.stroke(); };
  seg(0, 0.45, '#5a7a8a'); seg(0.45, 0.78, '#3fc06a'); seg(0.78, 0.85, '#e8b23a'); seg(0.85, 1, '#e8433a');
  const f = clamp(p / 1.4, 0, 1), a = Math.PI * (0.75 + f * 1.5);
  g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 40, Math.sin(a) * 40); g.stroke();
  g.fillStyle = '#fff'; g.font = '11px sans-serif'; g.textAlign = 'center'; g.fillText('STEAM', 0, 26); g.fillText(`${Math.round(p * 16)} bar`, 0, 40);
  g.restore();
}
export function routeRemaining() {
  const nav = G.nav; if (!nav.route) return 0;
  let d = 0, prev = [nav.lat, nav.lon];
  for (let i = nav.routeIdx; i < nav.route.pts.length; i++) { const p = nav.route.pts[i]; d += distKm(prev[0], prev[1], p[0], p[1]); prev = p; }
  return d;
}

// ---------- incidents panel ----------
let incKey = '';
function renderIncidents() {
  const box = $('#incidents');
  const key = G.incidents.map(i => i.uid + i.sev + (i.task ? 't' : '')).join('|');
  if (key !== incKey) {
    incKey = key;
    box.innerHTML = G.incidents.map(inc => {
      const d = INCIDENTS[inc.id];
      return `<div class="incident sev${inc.sev}" data-uid="${inc.uid}"><div class="inc-h">${d.icon} <b>${d.name}</b> <span class="sevtag">${sevName(inc.sev)}</span></div><div class="inc-d">${esc(d.desc)}</div><div class="inc-task"></div><div class="inc-opts">${d.options.filter(o => !o.minSev || inc.sev >= o.minSev).map(o => `<button data-inc="${inc.uid}" data-opt="${o.id}" class="${o.kind === 'cg' ? 'cg' : ''}">${esc(o.label)}${o.needs ? ` <small>(${Object.entries(o.needs).map(([k, v]) => `${v} ${k}`).join(', ')})</small>` : ''}</button>`).join('')}</div></div>`;
    }).join('');
  }
  for (const inc of G.incidents) {
    const e = box.querySelector(`[data-uid="${inc.uid}"] .inc-task`); if (!e) continue;
    if (inc.task) { const f = clamp((G.time - inc.task.start) / (inc.task.end - inc.task.start), 0, 1); e.innerHTML = `<div class="taskbar"><i style="width:${f * 100}%"></i></div><small>${inc.task.cg ? 'Waiting for assistance' : 'Crew working'}… ${Game.fmtDur(Math.max(0, (inc.task.end - G.time) / 3600))}</small>`; }
    else e.innerHTML = '';
  }
}

// ---------- port services ----------
export function openPort(tab = 'office') {
  if (!G.docked) return;
  UI.tab = tab;
  const p = PORT_BY_ID[G.docked];
  const tabs = [['office', '🏛️ Harbour Office'], ['market', '🛒 Marketplace'], ['fish', '🐟 Fish Market'], ['yard', '🔧 Shipyard'], ['ships', '🚢 Ship Market'], ['crew', '👥 Crew']];
  const html = `<div class="tabs">${tabs.map(([id, n]) => `<button class="tab ${id === tab ? 'on' : ''}" data-ptab="${id}">${n}</button>`).join('')}</div><div class="tabbody">${portTab(tab, p)}</div>`;
  openModal(`${p.name}, ${p.country} <small>${['', 'Small harbour', 'Regional port', 'Major port'][p.size]}</small>`, html, { wide: true, id: 'port' });
}
function refreshPort() { if (UI.modal === 'port') { const tb = $('.tabbody'); const sc = tb.scrollTop; tb.innerHTML = portTab(UI.tab, PORT_BY_ID[G.docked]); tb.scrollTop = sc; $('#t-money').textContent = money(G.money); } }
function portTab(tab, p) {
  const s = ship(), st = stats(), t = st.t;
  const head = `<div class="shipline">${s.flag} <b>${esc(s.name)}</b> — ${esc(t.name)} (${t.clsName}, ${t.len} m) · Cash <b>${money(G.money)}</b>${G.loan ? ` · Loan ${money(G.loan)}` : ''}</div>`;
  switch (tab) {
    case 'office': {
      const avail = Game.portMissions(p.id);
      const used = Game.usedCapacity(s);
      const active = G.missions;
      const row = m => { const why = missionBlocker(m, s, st, used); const dest = PORT_BY_ID[m.to]; const dkm = distKm(p.lat, p.lon, dest.lat, dest.lon);
        return `<tr class="${why ? 'dim' : ''}"><td><b>${esc(m.title)}</b><br><small>${esc(m.desc)}</small></td><td>${m.type === 'fish' ? fmtKg(m.kg) : m.type === 'cargo' ? fmtNum(m.tons, m.tons < 10 ? 1 : 0) + ' t' : fmtNum(m.pax) + ' pax'}</td><td>${m.to === p.id ? (m.type === 'charter' ? 'Round trip' : 'Here') : `${dest.name}<br><small>${fmtNum(dkm / 1.852)} nm direct</small>`}</td><td>${Game.fmtDate(m.deadline)}</td><td class="money">${money(m.reward)}</td><td>${why ? `<small class="bad">${why}</small>` : `<button data-accept="${m.id}">Accept</button>`}</td></tr>`; };
      return head + `<h3>Contracts available</h3><p class="hint">Missions refresh daily. Capacity: ${t.pax} berths (${used.pax} used) · ${fmtNum(t.cargo, 1)} t cargo (${fmtNum(used.tons, 1)} used) · fish hold ${fmtKg(t.fishHold)}.</p>
      <table class="tbl"><tr><th>Contract</th><th>Size</th><th>Destination</th><th>Deadline</th><th>Reward</th><th></th></tr>${avail.map(row).join('') || '<tr><td colspan=6>No contracts today.</td></tr>'}</table>
      <h3>Your active contracts</h3><table class="tbl"><tr><th>Contract</th><th>Destination</th><th>Deadline</th><th>Reward</th><th></th></tr>${active.map(m => `<tr><td>${esc(m.title)}${m.type === 'charter' ? (m.visited ? ' ✅ visited' : ` — visit ${esc(m.landmark)}`) : ''}${m.shipUid !== s.uid && m.type !== 'fish' ? ' <small>(other ship)</small>' : ''}</td><td>${PORT_BY_ID[m.to].name}</td><td class="${G.time > m.deadline ? 'bad' : ''}">${Game.fmtDate(m.deadline)}</td><td>${money(m.reward)}</td><td><button class="small danger" data-cancel="${m.id}">Cancel (−20%)</button></td></tr>`).join('') || '<tr><td colspan=5>None</td></tr>'}</table>
      <div class="cols"><div><h3>🛡️ Marine insurance</h3><p>Covers 80% of the vessel's value if it is lost. Premium: ${money(Math.round(shipValue(s) * 0.00012))}/day.</p><button data-act="insure">${s.insured ? 'Cancel insurance' : 'Insure this vessel'}</button> ${s.insured ? '<span class="good">Insured ✓</span>' : '<span class="warn">Not insured</span>'}</div>
      <div><h3>🏦 Maritime bank</h3><p>Loan: <b>${money(G.loan)}</b> at 9%/yr. Credit limit ${money(loanLimit())}.</p><button data-loan="25000">Borrow $25k</button> <button data-loan="250000">Borrow $250k</button> <button data-loan="2500000">Borrow $2.5M</button> <button data-loan="25000000">Borrow $25M</button><br><button data-repay="1">Repay as much as possible</button></div>
      <div><h3>⏳ Wait in port</h3><p>Skip time while moored (wages still run).</p><button data-wait="1">1 hour</button> <button data-wait="6">6 hours</button> <button data-wait="24">1 day</button> <button data-wait="morning">Until 07:00</button></div></div>`;
    }
    case 'market': {
      const fp = Game.fuelPrice(p.id, G.time, t.fuelType);
      const fuelRow = t.fuelType === 'none' ? '<p>This vessel uses no fuel.</p>' : t.fuelType === 'nuclear' ? '<p>Nuclear core: refuelling every few years — nothing to buy.</p>' : t.op === 'electric' ? `<p>Battery charged from shore power while moored: ${Math.round(s.battery / st.battery * 100)}%.</p>` :
        `<div class="buyrow"><div><b>${t.fuelType === 'coal' ? 'Bunker coal' : t.fuelType === 'lng' ? 'LNG' : t.fuelType === 'petrol' ? 'Petrol' : 'Marine diesel'}</b> — ${fmtNum(s.fuel, 1)} / ${fmtNum(st.fuelCap, 1)} ${FUEL_UNITS[t.fuelType]} · ${money(fp)}/${FUEL_UNITS[t.fuelType]}</div><button data-fuel="fill">Fill up (${money(Math.max(0, st.fuelCap - s.fuel) * fp)})</button> <button data-fuel="half">+25%</button></div>`;
      const sup = SUPPLIES.map(it => { const pr = Game.supplyPrice(p.id, G.time, it.id); const q = [1, 5, 25, 100]; return `<div class="buyrow"><div><b>${it.name}</b> <small>${esc(it.desc)}</small><br>On board: <b>${fmtNum(s.inv[it.id], it.id === 'provisions' || it.id === 'lube' ? 0 : 1)}</b> ${it.unit} · ${money(pr)} each</div><div>${q.map(n => `<button class="small" data-buy="${it.id}" data-q="${n}">+${n}</button>`).join('')}${it.id === 'provisions' ? ` <button class="small" data-buy="provisions" data-q="${Math.ceil((s.crew + t.pax + 1) * 14)}">+2 weeks full</button>` : ''}${it.id === 'lube' ? ` <button class="small" data-buy="lube" data-q="${Math.ceil(st.lubeCap)}">+1 tank</button>` : ''}</div></div>`; }).join('');
      const ups = UPGRADES.filter(u => u.compat(t) || upLevel(s, u.id) > 0).map(u => {
        const lvl = upLevel(s, u.id), max = u.lv ? u.lv.length : 1, maxed = lvl >= max, pr = upgradeCost(u, t, lvl + 1);
        const pips = u.lv ? `<span class="lvpips">${u.lv.map((_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('')}</span> <small>Level ${lvl}/${max}</small>` : '';
        const cur = u.lv && lvl > 0 ? `<br><small class="good">Now: ${esc(u.lv[lvl - 1])}</small>` : '';
        const next = u.lv && !maxed ? `<br><small>${lvl ? 'Next' : 'Level 1'}: ${esc(u.lv[lvl])}</small>` : '';
        const label = lvl === 0 ? 'Install' : `Upgrade to level ${lvl + 1}`;
        return `<div class="buyrow ${maxed ? 'owned' : ''}"><div><b>${u.name}</b> <span class="pill">${u.cat}</span> ${pips}<br><small>${esc(u.desc)}</small>${cur}${next}</div><div>${maxed ? `<span class="good">${max > 1 ? 'Max level ✓' : 'Installed ✓'}</span>` : `<button data-up="${u.id}">${label} ${money(pr)}</button>`}</div></div>`; }).join('');
      return head + `<div class="cols2"><div><h3>⛽ Fuel</h3>${fuelRow}<h3>📦 Supplies</h3>${sup}</div><div><h3>⚙️ Upgrades for this vessel</h3>${ups || '<p>No upgrades available for this vessel.</p>'}</div></div>`;
    }
    case 'fish': {
      const sp = Object.entries(s.fish).filter(([, kg]) => kg > 0.5);
      const total = sp.reduce((a, [k, kg]) => a + kg * Game.fishPrice(p.id, G.time, k) * (0.15 + 0.85 * s.fishFresh), 0);
      const prices = Object.keys(SPECIES).map(k => `<div class="fishcard">${fishTag(k, 46)}<div><b>${SPECIES[k].name}</b><br>${money(Game.fishPrice(p.id, G.time, k))}/kg<br><small>${SPECIES[k].gear.map(g => GEAR[g].name).join(' · ')}</small></div></div>`).join('');
      return head + `<h3>Your catch</h3>${sp.length ? `<table class="tbl"><tr><th>Species</th><th>Weight</th><th>Price here</th></tr>${sp.map(([k, kg]) => `<tr><td>${fishTag(k, 28)} ${SPECIES[k].name}</td><td>${fmtKg(kg)}</td><td>${money(Game.fishPrice(p.id, G.time, k))}/kg</td></tr>`).join('')}</table><p>Freshness: <b>${Math.round(s.fishFresh * 100)}%</b>${st.reefer ? ' (refrigerated)' : ''}</p><button data-act="sellfish">Sell catch (~${money(total)})</button>` : '<p>Your fish hold is empty.</p>'}
      <h3>Today's fish prices</h3><div class="fishgrid">${prices}</div>`;
    }
    case 'yard': {
      const unit = Math.max(20, t.price * 0.0011);
      const rows = Object.keys(COMPONENTS).map(k => { const c = s.cond[k]; const [lab, col] = condLabel(c); const cost = Math.round((100 - c) * unit * (k === 'hull' ? 1.6 : 1)); return `<tr><td>${COMPONENTS[k]}</td><td><div class="gbar wide"><i style="width:${c}%;background:${col}"></i></div></td><td style="color:${col}">${Math.round(c)}% ${lab}</td><td>${c < 99.5 ? `<button class="small" data-repair="${k}">Repair ${money(cost)}</button>` : '—'}</td></tr>`; }).join('');
      const total = Object.keys(COMPONENTS).reduce((a, k) => a + Math.round((100 - s.cond[k]) * unit * (k === 'hull' ? 1.6 : 1)), 0);
      const svc = Math.round(t.price * 0.004 + 150), clean = Math.round(t.len * t.beam * 5 + 80);
      if (p.size === 1 && t.len > 60) return head + '<p class="warn">This small harbour has no dry dock for a vessel your size. Basic repairs only.</p>' + `<table class="tbl">${rows}</table>`;
      return head + `<h3>Repairs</h3><table class="tbl">${rows}</table><button data-repair="all">Repair everything (${money(total)})</button>
      <h3>Maintenance</h3><div class="buyrow"><div><b>Engine service</b> — oil & filters, impellers, belts, injectors, tune-up. ${Math.round(s.sinceService)} h since last service (due every 250 h). Engine hours: ${fmtNum(s.engineHours)}.</div><button data-act="service">Service ${money(svc)}</button></div>
      <div class="buyrow"><div><b>Haul-out & hull cleaning</b> — removes marine growth. Fouling: <b>${Math.round(s.fouling * 100)}%</b> (−${Math.round(s.fouling * 22)}% speed).</div><button data-act="clean">Clean hull ${money(clean)}</button></div>
      <h3>🎨 Customisation</h3>${customizer(s, t)}`;
    }
    case 'ships': return head + shipMarket(p);
    case 'crew': {
      const wage = crewWagePerDay(s.crew);
      return head + `<h3>Crew of ${esc(s.name)}</h3><p>Hired crew: <b>${s.crew}</b> (minimum ${t.crewMin - 1} besides you, maximum ${t.crewMax}). Skill: <b>${Math.round(s.crewSkill * 100)}%</b> — skill grows with sea time and makes repairs faster and more reliable.</p>
      <p>Wage bill for this ship: ${money(wage)}/day.</p>
      <button data-crew="1">Hire 1 (${money(250)} signing fee)</button> <button data-crew="5">Hire 5</button> <button data-crew="min">Hire to minimum</button> <button data-crew="-1">Dismiss 1</button>
      <p class="hint">More crew than the minimum speeds up repairs, allows seine fishing and makes rowing easier.</p>
      <h3>Fleet</h3>${fleetTable()}`;
    }
  }
  return '';
}
function loanLimit() { return Math.max(50000, Math.round(Game.netWorth() * 1.2)); }
function fleetTable() {
  return `<table class="tbl"><tr><th>Ship</th><th>Type</th><th>Location</th><th>Value</th><th></th></tr>${G.ships.map(x => `<tr><td>${x.flag} <b>${esc(x.name)}</b>${x.uid === G.active ? ' <span class="pill">commanding</span>' : ''}</td><td>${esc(shipType(x).name)}</td><td>${x.uid === G.active ? (G.docked ? PORT_BY_ID[G.docked].name : 'At sea') : PORT_BY_ID[x.port]?.name || '?'}</td><td>${money(shipValue(x))}</td><td>${x.uid !== G.active && x.port === G.docked ? `<button class="small" data-switch="${x.uid}">Take command</button> <button class="small danger" data-sell="${x.uid}">Sell</button>` : x.uid !== G.active ? `<button class="small" data-ferry="${x.uid}">Travel there</button>` : ''}</td></tr>`).join('')}</table>`;
}
function customizer(s, t) {
  const sw = (part, cols) => `<div class="swrow"><span>${part}</span>${cols.map(c => `<i class="sw ${s.paint[part] === c ? 'on' : ''}" style="background:${c}" data-paint="${part}" data-col="${c}"></i>`).join('')}</div>`;
  const cost = Math.round(t.len * t.beam * 10 + 120);
  return `<p class="hint">Each colour change costs ${money(cost)} (paint & labour). Renaming costs ${money(500)} (registration).</p>
  ${sw('hull', PAINT.hull)}${sw('stripe', PAINT.stripe)}${sw('bottom', PAINT.bottom)}${sw('super', PAINT.super)}${sw('deck', PAINT.deck)}${sw('funnel', PAINT.funnel)}${t.sail ? sw('sail', PAINT.sail) : ''}
  <div class="swrow"><span>Flag</span>${FLAGS.map(f => `<i class="flag ${s.flag === f ? 'on' : ''}" data-flag="${f}">${f}</i>`).join('')}</div>
  <div class="swrow"><span>Name</span><input id="renameIn" value="${esc(s.name)}" maxlength="24"> <button data-act="rename">Rename</button></div>`;
}
const SM = { cat: 'all', sort: 'price', view: 'market' };
function shipMarket(p) {
  const s = ship();
  const offers = shipsForSale(p.id, G.time);
  const cats = ['all', 'Leisure', 'Fishing', 'Passenger', 'Cargo', 'Service', 'Special'];
  const list = SM.view === 'market' ? offers.map(o => ({ o, b: BOAT_BY_ID[o.typeId] })) : BOATS.map(b => ({ b, o: null }));
  const filt = list.filter(x => SM.cat === 'all' || x.b.cat === SM.cat).sort((a, b) => SM.sort === 'price' ? (a.o?.price ?? a.b.price) - (b.o?.price ?? b.b.price) : SM.sort === 'speed' ? b.b.maxKn - a.b.maxKn : SM.sort === 'len' ? a.b.len - b.b.len : a.b.clsName.localeCompare(b.b.clsName));
  return `<div class="tabs sub"><button class="tab ${SM.view === 'market' ? 'on' : ''}" data-smview="market">For sale here (${offers.length})</button><button class="tab ${SM.view === 'catalog' ? 'on' : ''}" data-smview="catalog">Catalogue — all ${BOATS.length} types</button><button class="tab ${SM.view === 'fleet' ? 'on' : ''}" data-smview="fleet">Your fleet / sell</button></div>
  ${SM.view === 'fleet' ? fleetTable() + `<p class="hint">To sell your current vessel, first take command of another ship moored here.</p>` : `
  <div class="filters">${cats.map(c => `<button class="small ${SM.cat === c ? 'on' : ''}" data-smcat="${c}">${c}</button>`).join('')} · Sort: ${['price', 'len', 'speed', 'class'].map(k => `<button class="small ${SM.sort === k ? 'on' : ''}" data-smsort="${k}">${k}</button>`).join('')}</div>
  <table class="tbl ships"><tr><th>Vessel</th><th>Class & propulsion</th><th>Length</th><th>Speed</th><th>Capacity</th><th>Seas</th><th>${SM.view === 'market' ? 'Price' : 'New price'}</th><th></th></tr>
  ${filt.map(({ o, b }) => `<tr><td><b>${esc(b.name)}</b>${o ? `<br><small>${o.used ? `Used · ${o.age} yrs · ${o.condition}% condition` : 'NEW'}</small>` : ''}<br><small class="traits">${b.traits.map(k => TRAITS[k].name).join(' · ')}</small></td><td>${b.clsName}<br><small>${OPS[b.op].name}</small></td><td>${b.len} m</td><td>${b.maxKn} kn</td><td><small>${b.pax ? fmtNum(b.pax) + ' pax ' : ''}${b.cargo >= 1 ? fmtNum(b.cargo) + ' t ' : ''}${b.fishHold ? '🐟' + fmtKg(b.fishHold) : ''}<br>crew ${b.crewMin}</small></td><td>${b.hs} m</td><td class="money">${money(o ? o.price : b.price)}</td><td>${o ? `<button class="small" data-buyship="${o.offerId}">Buy</button>` : `<button class="small" data-info="${b.id}">Info</button>`}</td></tr>`).join('')}
  </table>`}`;
}
function buyShipDialog(offer) {
  const b = BOAT_BY_ID[offer.typeId];
  const html = `<p>You are buying a ${offer.used ? `used (${offer.age} yrs, ${offer.condition}% condition)` : 'brand-new'} <b>${esc(b.name)}</b> — ${b.clsName}, ${b.len} m, ${OPS[b.op].name}.</p>
  <p>${esc(OPS[b.op].desc)}</p><p><small>${b.traits.map(k => `<b>${TRAITS[k].name}</b>: ${TRAITS[k].desc}`).join('<br>')}</small></p>
  <label>Name your ship: <input id="newShipName" maxlength="24" value="${esc(suggestName())}"></label>
  <p>Price <b>${money(offer.price)}</b> · Your cash ${money(G.money)}${G.money < offer.price ? ' <span class="bad">(insufficient — visit the bank)</span>' : ''}</p>
  <button id="confirmBuy" ${G.money < offer.price ? 'disabled' : ''}>Sign the bill of sale</button> <button id="cancelBuy" class="ghost">Back</button>`;
  openModal('🚢 Purchase vessel', html, { small: true, id: 'buy' });
  $('#confirmBuy').onclick = () => {
    const name = $('#newShipName').value.trim() || suggestName();
    const ns = createShip(b.id, name, { homePort: G.docked, flag: ship()?.flag, fuelFrac: 0.2 });
    if (offer.used) for (const k in ns.cond) ns.cond[k] = clamp(offer.condition + (Math.random() - .5) * 20, 25, 100);
    ns.inv.provisions = (b.crewMin + 1) * 3; ns.inv.extinguisher = 1; ns.inv.firstaid = 1; ns.port = G.docked; ns.fouling = offer.used ? Math.random() * 0.3 : 0; ns.sinceService = offer.used ? Math.random() * 300 : 0;
    G.money -= offer.price; G.ships.push(ns);
    toast(`Congratulations! "${name}" is yours. Take command from the Crew/Fleet tab.`, 'good'); emit('chime');
    openPort('ships'); SM.view = 'fleet'; refreshPort();
  };
  $('#cancelBuy').onclick = () => openPort('ships');
}
const NAMES = ['Sea Breeze', 'Northern Star', 'Wanderer', 'Albatross', 'Lady Grace', 'Horizon', 'Valkyrie', 'Tidewalker', 'Saltwind', 'Morning Glory', 'Odyssey', 'Kestrel', 'Blue Heron', 'Endeavour', 'Serenity', 'Stormchaser', 'Neptune\'s Pride', 'Silver Tide', 'Aurora', 'Maverick'];
function suggestName() { return NAMES[Math.floor(Math.random() * NAMES.length)]; }

// port click handling
document.addEventListener('click', e => {
  const b = e.target.closest('button, .sw, .flag, .tele-step'); if (!b || !G) return;
  const d = b.dataset;
  const s = ship(), st = s && stats(), t = st?.t;
  const pay = (amt, what) => { amt = Math.round(amt); if (G.money < amt) { toast(`Not enough money for ${what} (${money(amt)}).`, 'warn'); return false; } G.money -= amt; return true; };
  if (d.ptab) { UI.tab = d.ptab; document.querySelectorAll('.tab[data-ptab]').forEach(x => x.classList.toggle('on', x.dataset.ptab === d.ptab)); refreshPort(); return; }
  if (d.accept) { const m = Game.portMissions(G.docked).find(x => x.id === d.accept); if (m) Game.acceptMission(m); refreshPort(); return; }
  if (d.cancel) { const m = G.missions.find(x => x.id === d.cancel); if (m && confirm('Cancel this contract? You pay a 20% penalty.')) Game.cancelMission(m); refreshPort(); return; }
  if (d.loan) { const amt = +d.loan; if (G.loan + amt > loanLimit()) toast(`The bank declines: credit limit ${money(loanLimit())}.`, 'warn'); else { G.loan += amt; G.money += amt; toast(`Loan of ${money(amt)} granted.`, 'good'); } refreshPort(); return; }
  if (d.repay) { const amt = Math.min(G.loan, Math.max(0, G.money)); G.loan -= amt; G.money -= amt; toast(`Repaid ${money(amt)}.`, 'good'); refreshPort(); return; }
  if (d.wait) { const h = d.wait === 'morning' ? ((31 - localHour(G.time, G.nav.lon)) % 24) : +d.wait; emit('skipTime', h * 3600); refreshPort(); return; }
  if (d.fuel) { const fp = Game.fuelPrice(G.docked, G.time, t.fuelType); const amt = d.fuel === 'fill' ? st.fuelCap - s.fuel : Math.min(st.fuelCap * 0.25, st.fuelCap - s.fuel); if (amt > 0 && pay(amt * fp, 'fuel')) { s.fuel += amt; toast(`Bunkered ${fmtNum(amt, 1)} ${FUEL_UNITS[t.fuelType]}.`, 'good'); } refreshPort(); return; }
  if (d.buy) { const q = +d.q; const pr = Game.supplyPrice(G.docked, G.time, d.buy); if (pay(q * pr, 'supplies')) s.inv[d.buy] = (s.inv[d.buy] || 0) + q; refreshPort(); return; }
  if (d.up) {
    const u = UPGRADES.find(x => x.id === d.up), lvl = upLevel(s, u.id), max = u.lv ? u.lv.length : 1;
    if (lvl >= max) { refreshPort(); return; }
    if (pay(upgradeCost(u, t, lvl + 1), u.name)) {
      if (!s.upgrades.includes(u.id)) s.upgrades.push(u.id);
      s.upLv = s.upLv || {}; s.upLv[u.id] = lvl + 1;
      toast(lvl === 0 ? `${u.name} installed.` : `${u.name} upgraded to level ${lvl + 1}.`, 'good');
    }
    refreshPort(); return;
  }
  if (d.repair) { const unit = Math.max(20, t.price * 0.0011); const ks = d.repair === 'all' ? Object.keys(COMPONENTS) : [d.repair]; const cost = ks.reduce((a, k) => a + (100 - s.cond[k]) * unit * (k === 'hull' ? 1.6 : 1), 0); const maxC = PORT_BY_ID[G.docked].size === 1 && t.len > 60 ? 70 : 100; if (pay(cost, 'repairs')) { const hrs = ks.reduce((a, k) => a + (maxC - s.cond[k]) * 0.05 * (1 + t.len / 60), 0); ks.forEach(k => s.cond[k] = Math.max(s.cond[k], maxC)); s.flooding = 0; emit('skipTime', Math.max(0, hrs) * 3600); toast(`Repairs completed in ${Game.fmtDur(hrs)}.`, 'good'); } refreshPort(); return; }
  if (d.paint) { const cost = t.len * t.beam * 10 + 120; if (s.paint[d.paint] !== d.col && pay(cost, 'paint')) { s.paint[d.paint] = d.col; emit('shipChanged'); } refreshPort(); return; }
  if (d.flag) { s.flag = d.flag; refreshPort(); return; }
  if (d.crew) { const n = d.crew === 'min' ? Math.max(0, t.crewMin - 1 - s.crew) : +d.crew; if (n > 0) { const can = Math.min(n, t.crewMax - s.crew); if (can <= 0) toast('No more berths for crew.', 'warn'); else if (pay(250 * can, 'signing fees')) { s.crewSkill = (s.crewSkill * s.crew + 0.4 * can) / (s.crew + can); s.crew += can; } } else if (n < 0 && s.crew > 0) s.crew--; refreshPort(); return; }
  if (d.switch) { const ns = G.ships.find(x => x.uid === d.switch); if (ns) { s.port = G.docked; G.active = ns.uid; G.incidents = []; toast(`You take command of "${ns.name}".`, 'good'); emit('shipChanged'); UI.controlsKey = ''; } refreshPort(); return; }
  if (d.sell) { const x = G.ships.find(y => y.uid === d.sell); if (x && confirm(`Sell "${x.name}" for ${money(shipValue(x))}?`)) { G.money += shipValue(x); G.ships = G.ships.filter(y => y !== x); G.missions = G.missions.filter(m => m.shipUid !== x.uid); toast(`Sold "${x.name}".`, 'good'); } refreshPort(); return; }
  if (d.ferry) { const x = G.ships.find(y => y.uid === d.ferry); const from = PORT_BY_ID[G.docked], to = PORT_BY_ID[x.port]; const km = distKm(from.lat, from.lon, to.lat, to.lon); const cost = Math.round(150 + km * 0.25); if (confirm(`Fly to ${to.name} (${fmtNum(km)} km) for ${money(cost)} and take command of "${x.name}"? Your current vessel stays moored here.`) && pay(cost, 'travel')) { s.port = G.docked; G.active = x.uid; G.docked = x.port; G.nav.lat = to.alat; G.nav.lon = to.alon; G.incidents = []; emit('skipTime', (km / 750 + 4) * 3600); emit('shipChanged'); UI.controlsKey = ''; toast(`You arrive in ${to.name} and board "${x.name}".`, 'good'); openPort('crew'); } return; }
  if (d.smview) { SM.view = d.smview; refreshPort(); return; }
  if (d.smcat) { SM.cat = d.smcat; refreshPort(); return; }
  if (d.smsort) { SM.sort = d.smsort; refreshPort(); return; }
  if (d.buyship) { const o = shipsForSale(G.docked, G.time).find(x => x.offerId === d.buyship); if (o) buyShipDialog(o); return; }
  if (d.info) { boatInfo(d.info); return; }
  if (d.inc) { Game.incidentAction(d.inc, d.opt); incKey = ''; return; }
  if (d.cg) { radioCall(d.cg); return; }
  if (d.tele != null) { Game.cancelSpeedHold(); G.nav.tele = +d.tele; return; }
  if (d.slot) { slotAction(d.mode, d.slot); return; }
  if (d.gear) { closeModal(); Game.startFishing(d.gear); return; }
  if (d.act) actions[d.act]?.(b);
});
document.addEventListener('mousedown', e => {
  const tr = e.target.closest('.lv-track'); if (!tr || !G) return;
  const id = tr.parentElement.dataset.id;
  const move = ev => {
    const r = tr.getBoundingClientRect(); const min = +tr.dataset.min, max = +tr.dataset.max;
    let v = min + (1 - (ev.clientY - r.top) / r.height) * (max - min); v = clamp(v, min, max);
    if (Math.abs(v) < 0.04) v = 0;
    setControl(id, v);
  };
  move(e);
  const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
  window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
});
export function setControl(id, v) {
  const nav = G.nav;
  if ((id === 'n' || id === 'twinL' || id === 'twinR') && nav.holdKn) Game.cancelSpeedHold();
  if (id === 'n') { nav.nCmd = v; if (stats().t.op === 'sailaux' && v !== 0) nav.auxOn = true; }
  else if (id === 'twinL') nav.twinL = v; else if (id === 'twinR') nav.twinR = v;
  else if (id === 'sailSet') nav.sailSet = v; else if (id === 'sheet') nav.sheet = v;
  else if (id === 'stoke') { nav.stoke = v; nav.autoStoke = false; }
}
const actions = {
  ap: () => emit('key', 'autopilot'),
  stop: () => emit('key', 'allstop'),
  zero: () => emit('key', 'zero'),
  aux: () => emit('key', 'toggle'),
  hyb: () => emit('key', 'toggle'),
  autostoke: () => { G.nav.autoStoke = !G.nav.autoStoke; toast(`Automatic stoking ${G.nav.autoStoke ? 'ON (chief engineer, uses ~12% more coal)' : 'OFF — you control the stoking rate'}.`, 'info'); },
  thl: () => { G.nav.lateral = Math.max(-1, G.nav.lateral - 0.25); },
  thr: () => { G.nav.lateral = Math.min(1, G.nav.lateral + 0.25); },
  fish: () => openFishing(),
  hold25: () => { Game.setSpeedHold(G.nav.holdKn === 2.5 ? 0 : 2.5); if (UI.modal === 'fishing') closeModal(); },
  hold7: () => { Game.setSpeedHold(G.nav.holdKn === 7 ? 0 : 7); if (UI.modal === 'fishing') closeModal(); },
  insure: () => { const s = ship(); s.insured = !s.insured; toast(s.insured ? 'Vessel insured.' : 'Insurance cancelled.', 'info'); refreshPort(); },
  sellfish: () => { Game.sellFish(G.docked); refreshPort(); },
  service: () => { const s = ship(), t = stats().t, st = stats(); const c = Math.round(t.price * 0.004 + 150); if (G.money >= c) { G.money -= c; s.sinceService = 0; s.lube = st.lubeCap; s.cond.propulsion = Math.min(100, s.cond.propulsion + 6); s.cond.electrical = Math.min(100, s.cond.electrical + 3); emit('skipTime', (3 + t.len / 20) * 3600); toast('Engine serviced.', 'good'); } else toast('Not enough money.', 'warn'); refreshPort(); },
  clean: () => { const s = ship(), t = stats().t; const c = Math.round(t.len * t.beam * 5 + 80); if (G.money >= c) { G.money -= c; s.fouling = 0; emit('skipTime', (6 + t.len / 10) * 3600); toast('Hull cleaned and antifouling touched up.', 'good'); } else toast('Not enough money.', 'warn'); refreshPort(); },
  rename: () => { const s = ship(); const n = $('#renameIn').value.trim(); if (n && n !== s.name) { if (G.money >= 500) { G.money -= 500; s.name = n; emit('shipChanged'); toast(`Vessel renamed "${n}".`, 'good'); } else toast('Not enough money.', 'warn'); } refreshPort(); },
  resume: () => closeModal(),
  save: () => openSaveLoad('save'), load: () => openSaveLoad('load'),
  update: (b) => checkForUpdates(b),
  settings: () => openSettings(), help: () => openHelp(), quitmenu: () => { if (confirm('Return to the main menu? Unsaved progress is lost (autosave runs every 15 minutes).')) { closeModal(); emit('mainmenu'); } },
  quit: () => { if (confirm('Quit the game?')) window.close(); },
  exportsave: () => { const blob = new Blob([Game.exportSave()], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `captain-${G.captain.name}-${Math.floor(G.time / 86400)}.json`; a.click(); },
  importsave: () => $('#importFile').click(),
};
function boatInfo(id) {
  const b = BOAT_BY_ID[id];
  openModal(`${esc(b.name)}`, `<p><b>${b.clsName}</b> · ${b.cat} · ${OPS[b.op].name}</p><p>${esc(OPS[b.op].desc)}</p>
  <table class="tbl small"><tr><td>Length / beam / draft</td><td>${b.len} / ${b.beam} / ${b.draft} m</td></tr><tr><td>Displacement</td><td>${fmtNum(b.disp)} t (${fmtNum(b.gt)} GT)</td></tr><tr><td>Top speed</td><td>${b.maxKn} kn</td></tr><tr><td>Fuel</td><td>${b.fuelType} · ${fmtNum(b.fuelCap)} cap · ${b.burn} /h at full</td></tr><tr><td>Passengers / cargo / fish hold</td><td>${fmtNum(b.pax)} / ${fmtNum(b.cargo)} t / ${fmtKg(b.fishHold)}</td></tr><tr><td>Crew needed</td><td>${b.crewMin}</td></tr><tr><td>Max safe seas</td><td>${b.hs} m</td></tr><tr><td>Fishing gear</td><td>${b.gear.join(', ') || '—'}</td></tr><tr><td>Traits</td><td>${b.traits.map(k => `${TRAITS[k].name} (${TRAITS[k].desc})`).join('<br>')}</td></tr><tr><td>New price</td><td>${money(b.price)}</td></tr></table><button data-act="backports">Back</button>`, { small: true, id: 'info' });
  actions.backports = () => openPort('ships');
}

// ---------- ship status panel ----------
export function openShipPanel(tab = 'status') {
  const s = ship(), st = stats(), t = st.t;
  const fx = combinedEffects(G.incidents);
  const comps = Object.keys(COMPONENTS).map(k => { const c = s.cond[k]; const [lab, col] = condLabel(c); return `<tr><td>${COMPONENTS[k]}</td><td><div class="gbar wide"><i style="width:${c}%;background:${col}"></i></div></td><td style="color:${col}">${Math.round(c)}% — ${lab}</td></tr>`; }).join('');
  const inv = SUPPLIES.map(it => `<tr><td>${it.name}</td><td>${fmtNum(s.inv[it.id], 1)} ${it.unit}</td></tr>`).join('');
  const cargo = s.cargo.map(c => { const m = G.missions.find(x => x.id === c.missionId); return `<tr><td>${CARGO_BY_ID[c.type]?.name}</td><td>${fmtNum(c.tons, 1)} t</td><td>→ ${m ? PORT_BY_ID[m.to].name : '?'}</td><td>${c.damage ? `<span class="bad">${Math.round(c.damage)}% damaged</span>` : 'OK'}</td></tr>`; }).join('');
  const pax = s.pax.map(p => { const m = G.missions.find(x => x.id === p.missionId); return `<tr><td>${fmtNum(p.count)} passengers</td><td>→ ${m ? PORT_BY_ID[m.to].name : '?'}</td><td>Satisfaction <b style="color:${p.sat > 70 ? '#5fdc8b' : p.sat > 40 ? '#ffc53a' : '#ff6a4a'}">${Math.round(p.sat)}%</b></td></tr>`; }).join('');
  const fish = Object.entries(s.fish).filter(([, k]) => k > 0.5).map(([k, kg]) => `<span class="fishchip">${fishTag(k, 22)} ${SPECIES[k].name} ${fmtKg(kg)}</span>`).join(' ');
  const html = `<div class="cols2"><div>
    <h3>${s.flag} ${esc(s.name)}</h3><p>${esc(t.name)} — ${t.clsName}, ${t.len} m, ${fmtNum(t.gt)} GT. Home port ${PORT_BY_ID[s.homePort]?.name || '—'}.</p>
    <p><b>${OPS[t.op].name}</b>: ${esc(OPS[t.op].desc)}</p>
    <p><small>${t.traits.map(k => `<b>${TRAITS[k].name}</b> — ${TRAITS[k].desc}`).join('<br>')}</small></p>
    <p>Upgrades: ${s.upgrades.map(u => Game.UPGRADE_BY_ID[u].name + (Game.UPGRADE_BY_ID[u].lv ? ` (L${upLevel(s, u)})` : '')).join(', ') || 'none'}</p>
    <h3>Damage & condition</h3><table class="tbl">${comps}</table>
    <p>Flooding: <b class="${s.flooding > 0.01 ? 'bad' : ''}">${fmtNum(s.flooding, 1)} t</b> of ${fmtNum(st.reserve, 1)} t reserve buoyancy · Bilge pumps ${fmtNum(st.pumpRate, 1)} t/h${fx.pumpsOff ? ' <span class="bad">(OFF)</span>' : ''}</p>
    <p>Hull fouling: ${Math.round(s.fouling * 100)}% · Engine hours ${fmtNum(s.engineHours)} · ${Math.round(s.sinceService)} h since service ${s.sinceService > 250 ? '<span class="warn">(service overdue — breakdowns more likely)</span>' : ''}</p>
    <p>Max safe sea state: <b>${st.hs} m</b> · Top speed ${st.maxKn.toFixed(1)} kn · Value ${money(shipValue(s))} ${s.insured ? '· Insured' : ''}</p>
  </div><div>
    <h3>Stores</h3><table class="tbl small">${inv}</table>
    <h3>Cargo (${fmtNum(cargoTons(s), 1)} / ${fmtNum(t.cargo, 1)} t)</h3><table class="tbl small">${cargo || '<tr><td>Empty</td></tr>'}</table>
    <h3>Passengers (${paxCount(s)} / ${t.pax})</h3><table class="tbl small">${pax || '<tr><td>None</td></tr>'}</table>
    <h3>Fish hold (${fmtKg(fishKg(s))} / ${fmtKg(t.fishHold)})</h3><p>${fish || 'Empty'}${fish ? ` — freshness ${Math.round(s.fishFresh * 100)}%` : ''}</p>
    <h3>Crew</h3><p>${s.crew} hired + you · skill ${Math.round(s.crewSkill * 100)}%</p>
    <h3>Captain's record</h3><p>Reputation ${Math.round(G.captain.rep)} · ${fmtNum(G.stats.nm)} nm sailed · ${G.stats.missions} contracts · ${fmtKg(G.stats.fishKg)} fish · ${G.discovered.length}/${LANDMARKS.length} landmarks · net worth ${money(Game.netWorth())}</p>
  </div></div>`;
  openModal('📋 Vessel status', html, { wide: true, id: 'ship' });
}

// ---------- radio ----------
export function openRadio(prefill) {
  const rs = Game.radioStatus();
  const html = `<div class="radio"><div class="radio-status ${rs.ok ? (rs.inRange ? 'good' : 'warn') : 'bad'}">📻 ${esc(rs.note)}</div>
  <div class="radio-btns">${Object.entries(Game.CG_TYPES).map(([k, v]) => `<button data-cg="${k}" class="${v.prio} ${prefill === k ? 'pulse' : ''}">${v.ch ? `<small>${v.ch}</small><br>` : ''}${v.label}</button>`).join('')}</div>
  <div class="radio-log" id="radioLog">${UI.radioLog.slice(-30).map(l => `<p>${esc(l)}</p>`).join('') || '<p class="dim">Channel 16 — monitoring…</p>'}</div>
  <p class="hint">MAYDAY = grave & imminent danger to life or vessel. PAN-PAN = urgent but not life-threatening. False alerts are fined. VHF reaches ~40 nm; satellite communications reach anywhere. EPIRB distress beacons always work for abandon-ship.</p></div>`;
  openModal('Coastguard radio', html, { id: 'radio', pause: false });
}
function radioCall(type) {
  const lines = Game.coastguardRequest(type);
  UI.radioLog.push(...lines, '———');
  if (UI.modal === 'radio') { $('#radioLog').innerHTML = UI.radioLog.slice(-30).map(l => `<p>${esc(l)}</p>`).join(''); $('#radioLog').scrollTop = 1e6; }
}
on('openRadio', t => openRadio(t));

// ---------- fishing ----------
export function openFishing() {
  if (G.fishing) { Game.stopFishing(); return; }
  const st = stats();
  const g = fishingGroundAt(G.nav.lat, G.nav.lon);
  const html = `<p>${g ? `You are in <b>${g.ground.name}</b> (${Math.round(g.w * 100)}% abundance). Species:</p><div class="fishgrid small">${Object.keys(g.ground.species).map(k => `<div class="fishcard">${fishTag(k, 34)}<div><b>${SPECIES[k].name}</b><br><small>${SPECIES[k].gear.map(x => GEAR[x].name).join(' · ')}</small></div></div>`).join('')}</div>` : 'Open ocean: pelagic species only. Find better grounds on the chart (green circles).</p><div class="fishgrid small">' + ['tuna','mahimahi','swordfish','marlin','squid'].map(k => `<div class="fishcard">${fishTag(k, 34)}<div><b>${SPECIES[k].name}</b></div></div>`).join('') + '</div>'}
  <div class="radio-btns">${st.gear.map(k => `<button data-gear="${k}"><b>${GEAR[k].name}</b><br><small>${GEAR[k].minKn ? `tow ${GEAR[k].minKn}–${GEAR[k].maxKn} kn` : `below ${GEAR[k].maxKn} kn`}${GEAR[k].bait ? ' · uses bait' : ''}</small></button>`).join('')}</div>
  ${st.t.op !== 'sail' ? `<h3>Fishing speed</h3><div class="radio-btns"><button data-act="hold25"><b>2,5 kn</b><br><small>rod fishing · trawling (J)</small></button><button data-act="hold7"><b>7 kn</b><br><small>trolling for pelagics (K)</small></button></div>` : ''}
  <p class="hint">Rod fishing at low time compression is interactive: when a fish bites, press <kbd>Space</kbd> (or <kbd>B</kbd>) to strike, then hold <kbd>Space</kbd> to reel it in. Only one fish can be on the line at a time. Fish spoil without ice or refrigerated holds. Sell at any port's fish market.</p>`;
  openModal('🎣 Fishing', html, { small: true, id: 'fishing' });
}

// ---------- pause / saves / settings / help ----------
export function openPause() {
  openModal('⏸ Paused', `<div class="menu-col"><button data-act="resume">Resume</button><button data-act="save">Save game</button><button data-act="load">Load game</button><button data-act="exportsave">Export save to file</button><button data-act="settings">Settings</button><button data-act="help">Controls & help</button><button data-act="update">Check for updates</button><button data-act="quitmenu">Main menu</button><button data-act="quit" class="danger">Quit game</button></div>`, { small: true, id: 'pause' });
}
export function openSaveLoad(mode) {
  const saves = Game.listSaves();
  const html = `<table class="tbl">${saves.map(s => `<tr><td><b>${s.slot}</b></td><td>${s.empty ? '<span class="dim">— empty —</span>' : `${esc(s.label)}<br><small>${new Date(s.saved).toLocaleString()} · ${money(s.money)}</small>`}</td><td>${mode === 'save' ? (s.slot === 'autosave' ? '' : `<button data-slot="${s.slot}" data-mode="save">Save here</button>`) : s.empty ? '' : `<button data-slot="${s.slot}" data-mode="load">Load</button> <button class="small danger" data-slot="${s.slot}" data-mode="delete">Delete</button>`}</td></tr>`).join('')}</table>
  ${mode === 'load' ? '<button data-act="importsave">Import save file…</button>' : ''}`;
  openModal(mode === 'save' ? '💾 Save game' : '📂 Load game', html, { small: true, id: 'saves' });
}
function slotAction(mode, slot) {
  if (mode === 'save') { Game.saveGame(slot); openSaveLoad('save'); }
  else if (mode === 'load') { if (Game.loadGame(slot)) { closeModal(); emit('started'); } }
  else if (mode === 'delete') { if (confirm('Delete this save?')) { localStorage.removeItem('seacaptain_save_' + slot); openSaveLoad('load'); } }
}
export const SETTINGS = Object.assign({ quality: 'high', volume: 0.6, units: 'kn' }, JSON.parse(localStorage.getItem('seacaptain_settings') || '{}'));
function openSettings() {
  openModal('⚙️ Settings', `<p>Graphics quality: ${['low', 'medium', 'high'].map(q => `<button class="small ${SETTINGS.quality === q ? 'on' : ''}" data-q2="${q}">${q}</button>`).join(' ')}</p>
  <p>Volume: <input type="range" min="0" max="1" step="0.05" value="${SETTINGS.volume}" id="volIn"></p><button data-act="pauseBack">Back</button>`, { small: true, id: 'settings' });
  document.querySelectorAll('[data-q2]').forEach(b => b.onclick = () => { SETTINGS.quality = b.dataset.q2; saveSettings(); emit('settings'); openSettings(); });
  $('#volIn').oninput = e => { SETTINGS.volume = +e.target.value; saveSettings(); emit('settings'); };
  actions.pauseBack = () => G ? openPause() : closeModal();
}
function saveSettings() { localStorage.setItem('seacaptain_settings', JSON.stringify(SETTINGS)); }
export function openHelp() {
  openModal('🧭 Captain\'s handbook', `<div class="cols2"><div><h3>Helm</h3><table class="tbl small keys">
  <tr><td><kbd>W</kbd>/<kbd>S</kbd></td><td>Throttle / stroke rate / engine telegraph</td></tr>
  <tr><td><kbd>A</kbd>/<kbd>D</kbd></td><td>Rudder port / starboard (holds position) · <kbd>X</kbd> centre</td></tr>
  <tr><td><kbd>0</kbd></td><td>Throttle to 0% (engines idle, sails stay set)</td></tr><tr><td><kbd>Space</kbd></td><td>All stop (engines and sails)</td></tr>
  <tr><td><kbd>Q</kbd>/<kbd>E</kbd></td><td>Bow thrusters / pods sideways (if fitted)</td></tr>
  <tr><td><kbd>1</kbd>–<kbd>4</kbd></td><td>Vessel-specific: sail set & sheets, twin throttles, boiler stoking</td></tr>
  <tr><td><kbd>T</kbd></td><td>Toggle: auxiliary engine / hybrid mode / auto-stoke</td></tr>
  <tr><td><kbd>Z</kbd></td><td>Autopilot (route or heading hold)</td></tr>
  <tr><td><kbd>F</kbd></td><td>Dock / open port services · <kbd>U</kbd> cast off</td></tr>
  <tr><td><kbd>G</kbd></td><td>Fishing gear · <kbd>Space</kbd> or <kbd>B</kbd> strike when a fish bites</td></tr>
  <tr><td><kbd>J</kbd> / <kbd>K</kbd></td><td>Hold 2,5 kn / 7 kn fishing speed (any throttle input cancels)</td></tr>
  <tr><td><kbd>N</kbd></td><td>Sound the ship's horn (hold) — pitch depends on vessel length</td></tr>
  <tr><td><kbd>R</kbd></td><td>Coastguard radio</td></tr>
  <tr><td><kbd>M</kbd> / <kbd>Tab</kbd></td><td>Chart (click a port to plot a route; right-click the sea for a waypoint)</td></tr>
  <tr><td><kbd>+</kbd>/<kbd>-</kbd></td><td>Time compression 1× – 5000×</td></tr>
  <tr><td><kbd>C</kbd></td><td>Camera: chase / orbit / bridge · mouse drag to look, wheel to zoom</td></tr>
  <tr><td><kbd>I</kbd> · <kbd>L</kbd></td><td>Vessel status · Captain's log</td></tr>
  <tr><td><kbd>P</kbd> / <kbd>Esc</kbd></td><td>Pause menu (save / load)</td></tr>
  </table></div><div><h3>Seamanship</h3>
  <p><b>Every hull class operates differently.</b> Big ships answer the telegraph slowly and must stop their engine before going astern. Steam ships need their boilers stoked. Sailing vessels need sails set and sheets trimmed to the wind — they cannot point closer than ~40° to it. Jets only steer with thrust. Twin-engine boats can spin by splitting throttles. Rowers tire.</p>
  <p><b>The sea is real:</b> real coastlines, real ocean currents (Gulf Stream, Kuroshio, Agulhas…), trade winds and westerlies, moving storms and hurricanes. Sea state beyond your vessel's limit causes damage and flooding.</p>
  <p><b>Problems happen.</b> Engines overheat, filters clog, nets foul propellers, hulls leak, fires break out, people fall overboard. Assign your crew, fix it yourself (mini-game), use supplies — or call the Coastguard (<kbd>R</kbd>).</p>
  <p><b>Maintenance:</b> service engines every 250 h, clean the hull, repair damage at shipyards and carry spare parts.</p>
  <p><b>Earn money</b> with passenger, cruise, cargo, fishing and sightseeing contracts at the Harbour Office, by selling fish, and by discovering landmarks while cruising for pleasure.</p></div></div>`, { wide: true, id: 'help' });
}
export function openLog() {
  openModal('📜 Captain\'s log', `<div class="log">${G.log.slice(0, 120).map(l => `<p class="${l.kind}"><small>${Game.fmtDate(l.t)}</small> ${esc(l.msg)}</p>`).join('')}</div>`, { id: 'log' });
}

// ---------- mini-games ----------
on('minigame', mg => startMinigame(mg));
export function startMinigame({ game, sev, title, onDone, fish }) {
  const ov = $('#minigame'); ov.classList.remove('hidden');
  // reeling in a fish happens underway: the ship keeps its speed and course meanwhile
  const pausedHere = game !== 'reel' && !G.paused; if (pausedHere) G.paused = true;
  const st = { game, sev, onDone, fish, score: 0, fails: 0, t: 0, pos: 0, dir: 1, seq: [], idx: 0, hold: false, val: 0.5, needle: 0.5, timer: 0, done: false, line: 0, tension: 0.3 };
  const need = game === 'timing' ? 3 : game === 'sequence' ? 4 + sev : 1;
  st.need = need;
  if (game === 'sequence') { const k = ['↑', '↓', '←', '→']; for (let i = 0; i < 4 + sev; i++) st.seq.push(k[Math.floor(Math.random() * 4)]); st.timer = 3 + (4 + sev) * 1.1; }
  if (game === 'hold') st.timer = 0;
  st.zone = [0.4 - 0.03 * sev, 0.6 + 0.03 * (3 - sev)];
  const instr = { timing: 'Press <kbd>Space</kbd> when the marker is in the green zone (3 hits, max 2 misses).', sequence: 'Repeat the sequence with the arrow keys before time runs out!', hold: 'Hold <kbd>Space</kbd> to keep the needle in the green zone until the bar fills.', reel: 'Hold <kbd>Space</kbd> to reel in. Keep line tension out of the red, or the line snaps — too slack and the fish escapes!' }[game];
  ov.innerHTML = `<div class="mg"><h2>${esc(title)}</h2><p>${instr}</p><canvas id="mgc" width="560" height="160"></canvas><p id="mgStatus"></p><button id="mgGiveUp" class="ghost">Give up</button></div>`;
  $('#mgGiveUp').onclick = () => finish(false);
  UI.mg = st;
  let last = performance.now();
  const finish = ok => { if (st.done) return; st.done = true; ov.classList.add('hidden'); UI.mg = null; UI.mgEndedAt = performance.now(); if (pausedHere) G.paused = false; onDone(ok); };
  st.finish = finish;
  const loop = now => {
    if (st.done) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now; st.t += dt;
    const c = $('#mgc'); const g = c.getContext('2d'); g.clearRect(0, 0, 560, 160);
    g.fillStyle = '#0c2230'; g.fillRect(0, 0, 560, 160);
    if (game === 'timing') {
      st.pos += st.dir * dt * (0.7 + sev * 0.25); if (st.pos > 1 || st.pos < 0) { st.dir *= -1; st.pos = clamp(st.pos, 0, 1); }
      g.fillStyle = '#26404f'; g.fillRect(30, 60, 500, 40); g.fillStyle = '#2fbf62'; g.fillRect(30 + st.zone[0] * 500, 60, (st.zone[1] - st.zone[0]) * 500, 40);
      g.fillStyle = '#fff'; g.fillRect(30 + st.pos * 500 - 3, 50, 6, 60);
      $('#mgStatus').textContent = `Hits ${st.score}/${need} · Misses ${st.fails}/2`;
    } else if (game === 'sequence') {
      st.timer -= dt; if (st.timer <= 0) return finish(false);
      g.font = 'bold 40px sans-serif'; g.textAlign = 'center';
      st.seq.forEach((k, i) => { g.fillStyle = i < st.idx ? '#2fbf62' : i === st.idx ? '#ffe25a' : '#8fb4c8'; g.fillText(k, 280 + (i - (st.seq.length - 1) / 2) * 60, 95); });
      g.fillStyle = '#e8433a'; g.fillRect(30, 140, 500 * st.timer / (3 + st.seq.length * 1.1), 8);
      $('#mgStatus').textContent = `${st.idx}/${st.seq.length}`;
    } else if (game === 'hold') {
      st.needle += (st.hold ? 0.55 : -0.5) * dt + (Math.random() - .5) * dt * (0.6 + sev * 0.4);
      st.needle = clamp(st.needle, 0, 1);
      const inZ = st.needle > st.zone[0] && st.needle < st.zone[1];
      st.timer += inZ ? dt : -dt * 0.3; st.timer = Math.max(0, st.timer);
      if (st.needle <= 0 || st.needle >= 1) st.fails += dt;
      if (st.fails > 1.2) return finish(false);
      if (st.timer >= 4) return finish(true);
      g.fillStyle = '#26404f'; g.fillRect(30, 50, 500, 40); g.fillStyle = '#2fbf62'; g.fillRect(30 + st.zone[0] * 500, 50, (st.zone[1] - st.zone[0]) * 500, 40);
      g.fillStyle = '#fff'; g.fillRect(30 + st.needle * 500 - 3, 40, 6, 60);
      g.fillStyle = '#ffe25a'; g.fillRect(30, 120, 500 * st.timer / 4, 10);
    } else if (game === 'reel') {
      const pull = (Math.sin(st.t * 2.1) * 0.5 + 0.5) * (0.5 + fish.strength) + (Math.random() < 0.02 ? 0.8 : 0);
      st.tension += ((st.hold ? 0.9 : -0.6) + pull * 0.6 - 0.3) * dt;
      st.tension = clamp(st.tension, 0, 1.05);
      if (st.hold) st.line += dt * (0.18 - pull * 0.06) / (0.4 + fish.strength); else st.line -= dt * pull * 0.03;
      st.line = clamp(st.line, 0, 1);
      if (st.tension >= 1) { $('#mgStatus').textContent = 'SNAP! The line broke.'; return finish(false); }
      if (st.tension < 0.05) st.fails += dt; else st.fails = Math.max(0, st.fails - dt * 0.5);
      if (st.fails > 2.5) return finish(false);
      if (st.line >= 1) return finish(true);
      g.fillStyle = '#26404f'; g.fillRect(30, 40, 500, 30);
      const grd = g.createLinearGradient(30, 0, 530, 0); grd.addColorStop(0, '#5a7a8a'); grd.addColorStop(0.15, '#2fbf62'); grd.addColorStop(0.75, '#ffc53a'); grd.addColorStop(0.92, '#e8433a'); g.fillStyle = grd; g.fillRect(30, 40, 500 * st.tension, 30);
      g.fillStyle = '#fff'; g.font = '13px sans-serif'; g.fillText('Line tension', 34, 34);
      g.fillStyle = '#7fd0ff'; g.fillRect(30, 110, 500 * st.line, 16); g.fillStyle = '#fff'; g.fillText(`Reeled in ${Math.round(st.line * 100)}% — ${fish.name}`, 34, 104);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
export function minigameKey(e, down) {
  const st = UI.mg; if (!st) return false;
  if (e.code === 'Space') { e.preventDefault(); st.hold = down; if (down && st.game === 'timing' && !e.repeat) { if (st.pos > st.zone[0] && st.pos < st.zone[1]) { st.score++; if (st.score >= st.need) st.finish(true); } else { st.fails++; if (st.fails > 2) st.finish(false); } } return true; }
  if (down && st.game === 'sequence') { const map = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' }; if (map[e.code]) { e.preventDefault(); if (map[e.code] === st.seq[st.idx]) { st.idx++; if (st.idx >= st.seq.length) st.finish(true); } else st.finish(false); } return true; }
  if (e.code === 'Escape' && down) { st.finish(false); return true; }
  return true;
}

// ---------- updates ----------
const GAME_VERSION = typeof __GAME_VERSION__ !== 'undefined' ? __GAME_VERSION__ : 'dev';
const RELEASES = 'https://github.com/Fearless96/Captain-s-Horizon/releases/latest';
const verCmp = (a, b) => { const pa = String(a).replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0), pb = String(b).replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0); for (let i = 0; i < 3; i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return Math.sign(d); } return 0; };
export async function checkForUpdates(btn) {
  const say = (msg, kind = 'info') => { const st = document.getElementById('updStatus'); if (st) st.textContent = msg; toast(msg, kind); };
  const label = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = 'Checking…'; }
  try {
    if (window.chUpdater) { // desktop build: the launcher downloads the update itself
      const r = await window.chUpdater.check();
      if (r.status === 'uptodate') say(`You have the latest version (${GAME_VERSION}).`, 'good');
      else if (r.status === 'downloaded') say(`Version ${r.latest} is downloaded — restart the game to use it.`, 'good');
      else if (r.status === 'pending') say(`Version ${r.latest} is still being built on GitHub — try again in a few minutes.`, 'info');
      else say('Could not reach GitHub to check for updates. Check your internet connection.', 'warn');
      return;
    }
    const res = await fetch('https://api.github.com/repos/Fearless96/Captain-s-Horizon/releases/latest', { headers: { Accept: 'application/vnd.github+json' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const latest = ((await res.json()).tag_name || '').replace(/^v/, '');
    if (!latest || (GAME_VERSION !== 'dev' && verCmp(latest, GAME_VERSION) <= 0)) say(`You have the latest version (${GAME_VERSION}).`, 'good');
    else if (/Electron/i.test(navigator.userAgent)) say(`Version ${latest} is available. Close and restart the game — it installs the update automatically on start.`, 'good');
    else say(`Version ${latest} is available: ${RELEASES}`, 'good');
  } catch (e) {
    say('Could not reach GitHub to check for updates. Check your internet connection.', 'warn');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = label; }
  }
}

// ---------- main menu & new game ----------
export function openMainMenu(hasContinue) {
  const m = $('#menu'); m.classList.remove('hidden');
  m.innerHTML = `<div class="menu-inner"><h1>Captain's Horizon</h1><p class="sub">A seafaring life on the real world's oceans</p>
  <div class="menu-col">${hasContinue ? '<button id="mContinue">Continue</button>' : ''}<button id="mNew">New career</button><button id="mLoad">Load game</button><button id="mHelp">Captain's handbook</button><button id="mSettings">Settings</button><button id="mUpdate">Check for updates</button><button id="mQuit" class="ghost">Quit</button><p id="updStatus" class="foot"></p></div>
  <p class="foot">250 vessel types · real coastlines & currents · cruises, cargo, fishing & pleasure sailing</p><p class="foot ver">Version ${typeof __GAME_VERSION__ !== 'undefined' ? __GAME_VERSION__ : 'dev'}</p></div>`;
  $('#mNew').onclick = () => openNewGame();
  $('#mLoad').onclick = () => openSaveLoad('load');
  $('#mHelp').onclick = () => openHelp();
  $('#mSettings').onclick = () => openSettings();
  $('#mQuit').onclick = () => window.close();
  $('#mUpdate').onclick = e => checkForUpdates(e.currentTarget);
  if (hasContinue) $('#mContinue').onclick = () => { if (Game.loadGame('autosave')) emit('started'); };
}
export function hideMainMenu() { $('#menu').classList.add('hidden'); }
const STARTERS = ['rowboat_3', 'kayak_4', 'dinghy_3', 'skiff_2', 'skiff_5', 'launch_1', 'rib_1'];
export function openNewGame() {
  const ports = [...PORTS].sort((a, b) => a.name.localeCompare(b.name));
  const paint = { hull: '#f4f4f2', stripe: '#c43b2b', super: '#f4f4f2', deck: '#a9845a', bottom: '#8b1e1e', funnel: '#c43b2b', sail: '#f6f3ea' };
  const sw = (part, cols) => `<div class="swrow"><span>${part}</span>${cols.map(c => `<i class="sw ng ${paint[part] === c ? 'on' : ''}" style="background:${c}" data-ngp="${part}" data-col="${c}"></i>`).join('')}</div>`;
  const html = `<div class="cols2"><div>
    <label>Captain's name <input id="ngName" value="" placeholder="Your name" maxlength="20"></label>
    <label>Home port <select id="ngPort">${ports.map(p => `<option value="${p.id}" ${p.id === 'rotterdam' ? 'selected' : ''}>${p.name}, ${p.country}</option>`).join('')}</select></label>
    <label>Difficulty <select id="ngDiff"><option value="easy">Easy — $60,000, fewer breakdowns</option><option value="normal" selected>Normal — $20,000</option><option value="hard">Hard — $6,000, more breakdowns</option></select></label>
    <h3>Your first vessel</h3><div class="starters">${STARTERS.map((id, i) => { const b = BOAT_BY_ID[id]; return `<label class="starter"><input type="radio" name="ngBoat" value="${id}" ${i === 3 ? 'checked' : ''}><b>${b.clsName}</b><br><small>${esc(b.name)} · ${b.len} m · ${b.maxKn} kn · ${OPS[b.op].name}${b.fishHold ? ' · fish ' + fmtKg(b.fishHold) : ''}${b.pax ? ' · ' + b.pax + ' guests' : ''}</small></label>`; }).join('')}</div>
    <label>Ship name <input id="ngShip" value="${esc(suggestName())}" maxlength="24"></label>
  </div><div><h3>Livery</h3>${sw('hull', PAINT.hull)}${sw('stripe', PAINT.stripe)}${sw('bottom', PAINT.bottom)}${sw('deck', PAINT.deck)}${sw('sail', PAINT.sail)}
    <div class="swrow"><span>Flag</span>${FLAGS.map((f, i) => `<i class="flag ng ${i === 0 ? 'on' : ''}" data-ngflag="${f}">${f}</i>`).join('')}</div>
    <p class="hint">You start with a small, paid-off boat. Earn money with charters, courier jobs and fishing, then buy bigger vessels — up to container ships, cruise liners and icebreakers. All 250 vessel types are in the ship market catalogue.</p>
    <button id="ngStart" class="big">Set sail ⚓</button></div></div>`;
  openModal('New career', html, { wide: true, id: 'newgame', pause: false });
  let flag = FLAGS[0];
  document.querySelectorAll('[data-ngp]').forEach(e => e.onclick = () => { paint[e.dataset.ngp] = e.dataset.col; document.querySelectorAll(`[data-ngp="${e.dataset.ngp}"]`).forEach(x => x.classList.toggle('on', x === e)); });
  document.querySelectorAll('[data-ngflag]').forEach(e => e.onclick = () => { flag = e.dataset.ngflag; document.querySelectorAll('[data-ngflag]').forEach(x => x.classList.toggle('on', x === e)); });
  $('#ngStart').onclick = () => {
    const typeId = document.querySelector('input[name=ngBoat]:checked').value;
    Game.newGame({ captain: $('#ngName').value.trim() || 'Captain', homePort: $('#ngPort').value, typeId, shipName: $('#ngShip').value.trim() || suggestName(), paint, flag, difficulty: $('#ngDiff').value });
    closeModal(); emit('started');
  };
}

// chart side panel for clicked port
export function portPopup(p, x, y) {
  const box = $('#chartPopup');
  const nav = G.nav;
  const d = distKm(nav.lat, nav.lon, p.lat, p.lon);
  const missions = G.missions.filter(m => m.to === p.id);
  box.innerHTML = `<b>${p.name}</b>, ${p.country}<br><small>${['', 'Small harbour', 'Regional port', 'Major port'][p.size]} · ${fmtNum(d / 1.852)} nm direct · bearing ${Math.round(bearing(nav.lat, nav.lon, p.lat, p.lon))}°</small>${missions.length ? `<br><small class="good">${missions.length} contract(s) deliver here</small>` : ''}<br><button id="ppRoute">Plot route here</button> <button id="ppClose" class="ghost small">✕</button>`;
  box.style.left = Math.min(window.innerWidth - 260, x + 12) + 'px'; box.style.top = Math.min(window.innerHeight - 120, y + 12) + 'px';
  box.classList.remove('hidden');
  $('#ppRoute').onclick = () => { if (G.docked) { toast('Cast off first (U), then plot your route.', 'warn'); } else Game.plotRoute(p.alat, p.alon, p.id); box.classList.add('hidden'); };
  $('#ppClose').onclick = () => box.classList.add('hidden');
}
