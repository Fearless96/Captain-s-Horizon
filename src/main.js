import { BOATS } from './data/boats.js';
import * as FL from './fineland.js';
import { makeHuman } from './humans.js';
import { initWorld, world } from './world.js';
import * as Game from './game.js';
import { G, on, emit, toast, ship, stats } from './game.js';
import { Renderer3D } from './render3d.js';
import { ChartView } from './mapview.js';
import { setSea, advanceWaves, waves } from './waves.js';
import { Audio } from './audio.js';
import * as UIm from './ui.js';
import { UI, updateHUD, openPort, openShipPanel, openRadio, openPause, openHelp, openLog, openFishing, closeModal, modalOpen, openMainMenu, hideMainMenu, minigameKey, SETTINGS, portPopup, startMinigame } from './ui.js';
import { TELE, TELE_STOP, usesTelegraph, createNav, createShip } from './ship.js';
import { fishingGroundAt } from './world.js';
import { catchRates, GEAR } from './economy.js';
import { SPECIES, OPEN_OCEAN_SPECIES } from './data/geo.js';
import { KN, DEG, clamp, distKm } from './util.js';
import { PORT_BY_ID, PORTS } from './data/ports.js';

const $ = s => document.querySelector(s);
let r3d, chart, mini, audio = new Audio();
let running = false, view = '3d', lastT = performance.now(), hudT = 0, autosaveT = 0, envT = 0, env = null;
const keys = {};

async function boot() {
  const lp = $('#loadText');
  const step = msg => new Promise(r => { lp.textContent = msg; setTimeout(r, 20); });
  await step('Loading the world…');
  initWorld(m => { lp.textContent = m; });
  await step('Preparing ocean renderer…');
  r3d = new Renderer3D($('#c3d'));
  r3d.setQuality(SETTINGS.quality);
  chart = new ChartView($('#chart')); chart.zoom = 14;
  mini = new ChartView($('#minimap')); mini.mini = true; mini.zoom = 9; mini.layers.fishing = false;
  audio.setVolume(SETTINGS.volume);
  $('#loading').classList.add('hidden');
  // menu background: a calm sea with a demo sailboat
  demoScene();
  openMainMenu(!!localStorage.getItem('seacaptain_save_autosave'));
  requestAnimationFrame(frame);
}

function demoScene() {
  Game.newGame({ captain: 'Demo', homePort: 'lisbon', typeId: 'sailboat_6', shipName: 'Horizon', paint: { hull: '#1c2b45', stripe: '#d4af37' } });
  G.docked = null; G.nav.lat = 38.2; G.nav.lon = -10.5; G.nav.heading = 200; G.nav.sailSet = 0.9; G.nav.sheet = 0.55; G.time = 151 * 86400 + 9 * 3600; G.lastDay = 151; G.demo = true;
  r3d.cam.yaw = Math.PI * 0.7; r3d.cam.pitch = 0.12;
}

on('started', () => {
  hideMainMenu(); running = true; G.demo = false;
  $('#hud').classList.remove('hidden');
  UI.controlsKey = '';
  r3d.shipKey = ''; r3d.terrainCenter = null;
  setView('3d');
  audio.init();
  env = Game.sampleEnv();
  setSea(env.hs, (env.waveFrom + 180) * DEG, true);
  if (G.time < 60) setTimeout(() => toast('Tip: press F to open port services, accept a contract, then press U to cast off. Press H for help.', 'info'), 1500);
});
on('mainmenu', () => { running = false; $('#hud').classList.add('hidden'); setView('3d'); demoScene(); openMainMenu(!!localStorage.getItem('seacaptain_save_autosave')); });
on('alarm', () => audio.beep(880, 0.12, 3));
on('chime', () => audio.chime());
on('skipTime', secs => { const steps = Math.ceil(secs / 600); for (let i = 0; i < steps; i++) Game.tick(secs / steps, env || Game.sampleEnv()); });
on('settings', () => { r3d.setQuality(SETTINGS.quality); audio.setVolume(SETTINGS.volume); });
on('shipChanged', () => { r3d.shipKey = ''; });
on('docked', () => { r3d.terrainCenter = null; });
on('loaded', () => { r3d.shipKey = ''; r3d.terrainCenter = null; UI.controlsKey = ''; });
on('incident', () => { if (view === 'chart') { } });

function setView(v) {
  view = v;
  $('#chart').classList.toggle('hidden', v !== 'chart');
  $('#chartBar').classList.toggle('hidden', v !== 'chart');
  $('#minimap').classList.toggle('hidden', v === 'chart');
  if (v === 'chart') { chart.resize(); chart.follow = true; }
}

// ---------- main loop ----------
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
  if (!G) return;
  const paused = G.paused || (!running && !G.demo);
  if (running && !paused) handleHeldKeys(dt);
  // simulation
  if (!paused) {
    const comp = G.demo ? 1 : Math.min(G.compression, Game.maxCompression());
    if (G.compression > comp) G.compression = comp;
    let simDt = dt * comp;
    if (!env || (envT -= simDt) <= 0) { env = Game.sampleEnv(); envT = comp > 100 ? 60 : 5; }
    const maxStep = comp <= 10 ? 0.1 : comp <= 100 ? 2 : 15;
    const n = Math.min(400, Math.ceil(simDt / maxStep));
    let de = 0, dn = 0;
    for (let i = 0; i < n; i++) {
      G.nav._de = G.nav._dn = 0;
      Game.tick(simDt / n, env);
      de += G.nav._de || 0; dn += G.nav._dn || 0;
      if (G.compression < comp && i < n - 1) { // slowed down by an event: stop consuming the rest of the frame
        break;
      }
    }
    G.nav._deFrame = de; G.nav._dnFrame = dn;
    // big jumps (time compression): don't let waves/terrain drift weirdly
    if (Math.hypot(de, dn) > 2000) { r3d.wakePts = []; de = 0; dn = 0; r3d.terrainCenter = r3d.terrainCenter; }
    r3d.shiftOrigin(de, dn);
    setSea(env.hs, (env.waveFrom + 180) * DEG);
    advanceWaves(dt, de, dn);
    if (running) {
      autosaveT += dt;
      if (autosaveT > 900 && !G.sinking) { autosaveT = 0; Game.saveGame('autosave', `Autosave — ${G.captain.name}, ${Game.fmtDate(G.time)}`); }
      rodFishing(dt);
    }
  }
  // render
  const s = ship(); if (!s) return;
  const st = stats();
  if (view === '3d') {
    r3d.setShip(s, st.t);
    Game.ensureNavTile();
    r3d.maybeRebuildTerrain(G.nav.lat, G.nav.lon);
    r3d.updateEnvironment({ sunEl: env.sunEl, sunAz: env.sunAz, weather: { cloud: env.cloud, rain: env.rain, fog: env.fog, hs: env.hs }, lat: G.nav.lat });
    r3d.updateEnvMap(false);
    const p = G._prop || {};
    const twaSigned = ((env.windFrom - G.nav.heading + 540) % 360) - 180;
    const boom = st.t.sail ? -Math.sign(twaSigned || 1) * (0.15 + G.nav.sheet * 1.2) : 0;
    r3d.updateShip(paused ? 0 : dt, G.nav, st.t, { foiling: G.nav.foiling, flood: s.flooding / st.reserve, rollMul: st.roll, heel: (p.heel || 0) * -Math.sign(twaSigned || 1), list: G.incidents.find(i => i.id === 'cargoshift') ? 8 : 0, hs: env.hs, boomAngle: boom, yardAngle: -Math.sign(twaSigned || 1) * G.nav.sheet * 0.7, sailSet: st.t.sail ? G.nav.sailSet : 1 });
    r3d.updateWaveUniforms();
    r3d.updateCamera(dt);
    r3d.render();
  } else {
    chart.draw(G, { navOff: false, planInfo: cachedPlanInfo, planSpeedKn: stats().maxKn * 0.8 });
  }
  if (running) {
    hudT -= dt;
    if (hudT <= 0) {
      hudT = 0.12; updateHUD(env);
      if (view === '3d') { mini.follow = true; mini.draw(G, {}); }
      const np = nearestPort();
      audio.update({ hs: env.hs, speed: Math.abs(G.nav.u), wind: env.windSpeed, rain: env.rain, op: st.t.op, n: G.nav.n, aux: G.nav.auxOn, running: !G.docked, view3d: view === '3d', len: st.t.len, maxKn: st.maxKn, model: st.t.model, sail: !!st.t.sail, camMode: r3d.cam.mode, portKm: np.d, portSize: np.p?.size || 1, day: clamp(env.sunEl / 12 + 0.5, 0, 1), fog: env.fog, dt: 0.12 });
    }
  }
}

// ---------- rod fishing bites ----------
let biteTimer = 0, bitePending = null, fishOn = false;
function rodFishing(dt) {
  if (!G.fishing || G.fishing.gear !== 'rod' || G.compression > 10 || G.docked) { bitePending = null; $('#bite').classList.add('hidden'); return; }
  if (Math.abs(G.nav.u) / KN > GEAR.rod.troll + 0.35) return;
  if (UI.mg || fishOn) return; // one fish at a time: nothing else bites while you're reeling
  if (bitePending) { bitePending.t -= dt; if (bitePending.t <= 0) { bitePending = null; $('#bite').classList.add('hidden'); toast('The fish spat the hook…', 'info'); } return; }
  const st = stats();
  const g = fishingGroundAt(G.nav.lat, G.nav.lon);
  const { species } = catchRates('rod', g, OPEN_OCEAN_SPECIES, st);
  const tot = Object.values(species).reduce((a, b) => a + b, 0);
  if (!tot) return;
  biteTimer += dt * G.compression * st.sonarMul * st.gearMul('rod') * Math.min(2, tot);
  if (biteTimer > 25 + Math.random() * 60) {
    biteTimer = 0;
    let x = Math.random() * tot, sp = Object.keys(species)[0];
    for (const k in species) { if ((x -= species[k]) <= 0) { sp = k; break; } }
    const w = SPECIES[sp].w * (0.4 + Math.random() * Math.random() * 1.8);
    bitePending = { sp, w, t: 4 };
    $('#bite').classList.remove('hidden');
    $('#bite').innerHTML = `🎣 <b>FISH ON!</b> Press <kbd>Space</kbd> to strike!`;
    audio.beep(1200, 0.06, 2);
    G.compression = 1;
  }
}
function strike() {
  if (!bitePending) return;
  const b = bitePending; bitePending = null; $('#bite').classList.add('hidden'); fishOn = true; biteTimer = 0;
  const strength = clamp(Math.log10(b.w + 1) / 2.4, 0.1, 1.1);
  startMinigame({ game: 'reel', sev: 1, title: `Something big is pulling! (${SPECIES[b.sp].name}?)`, fish: { name: SPECIES[b.sp].name, strength }, onDone: ok => {
    fishOn = false; biteTimer = 0;
    if (ok) { const s = ship(), st = stats(); const room = st.t.fishHold - Object.values(s.fish).reduce((a, c) => a + c, 0); if (room < b.w) { toast('No room left in the fish hold — released.', 'warn'); return; } Game.addFish(s, b.sp, b.w); G.fishing.caught += b.w; G.stats.fishKg += b.w; s.inv.bait = Math.max(0, s.inv.bait - 0.3); toast(`Landed a ${b.w.toFixed(1)} kg ${SPECIES[b.sp].name}!`, 'good', b.sp); audio.chime(); }
    else toast('It got away!', 'info');
  } });
}

// ---------- input ----------
function handleHeldKeys(dt) {
  if (modalOpen() || UI.mg || G.docked) return;
  const nav = G.nav, st = stats(), op = st.t.op;
  const rate = dt * 0.6;
  if (!usesTelegraph(op)) {
    const k = op === 'twin' ? null : 'nCmd';
    const lo = op === 'oar' ? -0.6 : op === 'sailaux' ? -0.5 : -1;
    if ((keys.KeyW || keys.KeyS) && G.nav.holdKn) Game.cancelSpeedHold();
    if (keys.KeyW) { if (op === 'twin') { nav.twinL = clamp(nav.twinL + rate, -1, 1); nav.twinR = clamp(nav.twinR + rate, -1, 1); } else { nav.nCmd = clamp(nav.nCmd + rate, lo, 1); if (op === 'sailaux') nav.auxOn = true; } }
    if (keys.KeyS) { if (op === 'twin') { nav.twinL = clamp(nav.twinL - rate, -1, 1); nav.twinR = clamp(nav.twinR - rate, -1, 1); } else nav.nCmd = clamp(nav.nCmd - rate, lo, 1); }
    if (Math.abs(nav.nCmd) < 0.02 && !keys.KeyW && !keys.KeyS) nav.nCmd = 0;
  }
  const rr = dt * (st.t.len > 100 ? 0.5 : 1.2);
  if (keys.KeyA) { nav.rudderCmd = clamp(nav.rudderCmd - rr, -1, 1); if (nav.autopilot && !nav.route) nav.autopilot = false; }
  if (keys.KeyD) { nav.rudderCmd = clamp(nav.rudderCmd + rr, -1, 1); if (nav.autopilot && !nav.route) nav.autopilot = false; }
  if ((keys.Digit1 || keys.Digit2 || keys.Digit3 || keys.Digit4) && op === 'twin' && G.nav.holdKn) Game.cancelSpeedHold();
  if (keys.Digit1) { if (op === 'twin') nav.twinL = clamp(nav.twinL - rate, -1, 1); else if (st.t.sail) nav.sailSet = clamp(nav.sailSet - rate * 0.6, 0, 1); else if (op === 'steam' || op === 'paddle') { nav.autoStoke = false; nav.stoke = clamp(nav.stoke - rate * 0.5, 0, 1); } }
  if (keys.Digit2) { if (op === 'twin') nav.twinL = clamp(nav.twinL + rate, -1, 1); else if (st.t.sail) nav.sailSet = clamp(nav.sailSet + rate * 0.6, 0, 1); else if (op === 'steam' || op === 'paddle') { nav.autoStoke = false; nav.stoke = clamp(nav.stoke + rate * 0.5, 0, 1); } }
  if (keys.Digit3) { if (op === 'twin') nav.twinR = clamp(nav.twinR - rate, -1, 1); else if (st.t.sail) nav.sheet = clamp(nav.sheet - rate * 0.5, 0, 1); }
  if (keys.Digit4) { if (op === 'twin') nav.twinR = clamp(nav.twinR + rate, -1, 1); else if (st.t.sail) nav.sheet = clamp(nav.sheet + rate * 0.5, 0, 1); }
  if (st.thruster) { if (keys.KeyQ) nav.lateral = clamp(nav.lateral - dt, -1, 1); else if (keys.KeyE) nav.lateral = clamp(nav.lateral + dt, -1, 1); else nav.lateral *= Math.exp(-dt * 3); }
}
on('key', k => keyAction(k));
function keyAction(k) {
  const nav = G.nav, st = stats(), op = st.t.op;
  switch (k) {
    case 'autopilot': {
      if (G.docked) return;
      if (nav.autopilot) { nav.autopilot = false; toast('Autopilot disengaged.', 'info'); return; }
      const fx = G.incidents.some(i => i.id === 'blackout') && st.t.len > 6;
      if (fx) { toast('Autopilot unavailable — no electrical power.', 'warn'); return; }
      if (st.t.len < 4) { toast('This small boat has no autopilot — steer by hand.', 'warn'); return; }
      if (nav.route && !st.routeAP) { toast('No route autopilot — buy a GPS chartplotter. Holding current heading instead.', 'warn'); nav.route = null; }
      nav.autopilot = true; nav.apHeading = nav.heading;
      toast(nav.route ? 'Route autopilot engaged. Use + / − for time compression.' : `Heading-hold autopilot engaged at ${Math.round(nav.heading)}°.`, 'good');
      return;
    }
    case 'zero': Game.cancelSpeedHold(); if (usesTelegraph(op)) nav.tele = TELE_STOP; else { nav.nCmd = 0; nav.twinL = nav.twinR = 0; } toast('Throttle 0%.', 'info'); return;
    case 'allstop': Game.cancelSpeedHold(); if (usesTelegraph(op)) nav.tele = TELE_STOP; else { nav.nCmd = 0; nav.twinL = nav.twinR = 0; } if (st.t.sail) nav.sailSet = 0; return;
    case 'toggle':
      if (op === 'sailaux') { nav.auxOn = !nav.auxOn; if (!nav.auxOn) nav.nCmd = 0; toast(`Auxiliary engine ${nav.auxOn ? 'started' : 'stopped'}.`, 'info'); }
      else if (op === 'hybrid') { nav.hybridMode = nav.hybridMode === 'E' ? 'D' : 'E'; toast(`Switched to ${nav.hybridMode === 'E' ? 'battery-electric' : 'diesel'} mode.`, 'info'); }
      else if (op === 'steam' || op === 'paddle') { nav.autoStoke = !nav.autoStoke; toast(`Auto-stoke ${nav.autoStoke ? 'on' : 'off'}.`, 'info'); }
      return;
  }
}
// nearest harbour (for harbour ambience); cached for a second
let npCache = { t: -1, d: 99, p: null };
function nearestPort() {
  const now = performance.now();
  if (now - npCache.t < 1000) return npCache;
  let best = null, bd = Infinity;
  for (const p of PORTS) { const d = distKm(G.nav.lat, G.nav.lon, p.alat, p.alon); if (d < bd) { bd = d; best = p; } }
  npCache = { t: now, d: bd, p: best };
  return npCache;
}
window.addEventListener('keydown', e => {
  if (UI.mg) { minigameKey(e, true); return; }
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  keys[e.code] = true;
  audio.init();
  if (!running) { if (e.code === 'Escape') closeModal(); return; }
  if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); if (modalOpen()) closeModal(); else openPause(); return; }
  if (view === 'chart' && chart.plotting && !modalOpen()) {
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); if (Game.followPlan()) setPlotMode(false); return; }
    if (e.code === 'Backspace') { e.preventDefault(); if (G.plan && G.plan.pts.length) { G.plan.pts.pop(); G.plan.dest = null; planVersion(); } return; }
  }
  if (modalOpen()) { if (e.code === 'KeyF' && UI.modal === 'port') closeModal(); if (e.code === 'KeyR' && UI.modal === 'radio') closeModal(); if (e.code === 'KeyI' && UI.modal === 'ship') closeModal(); return; }
  const nav = G.nav, st = stats(), op = st.t.op;
  switch (e.code) {
    case 'KeyW': if (usesTelegraph(op)) { Game.cancelSpeedHold(); } if (usesTelegraph(op)) nav.tele = Math.min(TELE.length - 1, nav.tele + 1); break;
    case 'KeyS': if (usesTelegraph(op)) { Game.cancelSpeedHold(); } if (usesTelegraph(op)) nav.tele = Math.max(0, nav.tele - 1); break;
    case 'KeyX': nav.rudderCmd = 0; break;
    case 'Space': e.preventDefault(); if (bitePending) { if (!e.repeat) strike(); break; } if (!e.repeat && performance.now() - (UI.mgEndedAt || 0) > 1500) keyAction('allstop'); break;
    case 'Digit0': case 'Numpad0': keyAction('zero'); break;
    case 'KeyJ': Game.setSpeedHold(G.nav.holdKn === 2.5 ? 0 : 2.5); break;
    case 'KeyK': Game.setSpeedHold(G.nav.holdKn === 7 ? 0 : 7); break;
    case 'KeyZ': keyAction('autopilot'); break;
    case 'KeyT': keyAction('toggle'); break;
    case 'KeyF': if (G.docked) openPort('office'); else { const c = Game.dockingCandidate(); if (c) Game.dock(c.p.id); else toast('No harbour nearby. Plot a route on the chart (M).', 'info'); } break;
    case 'KeyU': if (G.docked) { closeModal(); Game.undock(); } break;
    case 'KeyG': if (!G.docked) openFishing(); break;
    case 'KeyB': strike(); break;
    case 'KeyR': openRadio(); break;
    case 'KeyI': openShipPanel(); break;
    case 'KeyL': openLog(); break;
    case 'KeyH': openHelp(); break;
    case 'KeyN': if (!e.repeat) audio.hornStart(st.t.len); break;
    case 'KeyM': case 'Tab': e.preventDefault(); setView(view === 'chart' ? '3d' : 'chart'); break;
    case 'KeyC': r3d.cam.mode = { chase: 'orbit', orbit: 'bridge', bridge: 'chase' }[r3d.cam.mode]; r3d.cam.lookYaw = 0; r3d.cam.lookPitch = 0; toast(`Camera: ${r3d.cam.mode}`, 'info'); break;
    case 'Equal': case 'NumpadAdd': case 'Period': changeComp(1); break;
    case 'Minus': case 'NumpadSubtract': case 'Comma': changeComp(-1); break;
  }
});
window.addEventListener('keyup', e => { keys[e.code] = false; if (e.code === 'KeyN') audio.hornStop(); if (UI.mg) minigameKey(e, false); });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; audio.hornStop(); });
function changeComp(d) {
  const list = Game.COMPRESSION;
  let i = list.indexOf(G.compression); if (i < 0) i = 0;
  i = clamp(i + d, 0, list.length - 1);
  const max = Game.maxCompression();
  if (list[i] > max) { toast(`Time compression limited to ${max}× while an emergency is in progress.`, 'warn'); i = list.indexOf(max); }
  G.compression = list[i];
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-top]'); if (!b || !G) return;
  const a = b.dataset.top;
  if (a === 'slower') changeComp(-1); else if (a === 'faster') changeComp(1);
  else if (a === 'pause') { if (modalOpen()) closeModal(); else openPause(); }
  else if (a === 'chart') setView(view === 'chart' ? '3d' : 'chart');
  else if (a === 'ship') openShipPanel(); else if (a === 'radio') openRadio(); else if (a === 'log') openLog(); else if (a === 'help') openHelp();
  else if (a === 'port') { if (G.docked) openPort(); else { const c = Game.dockingCandidate(); if (c) Game.dock(c.p.id); } }
  else if (a === 'castoff') { if (G.docked) Game.undock(); }
  else if (a === 'skip') { if (!G.nav.route) { toast('Plot a route on the chart first.', 'info'); return; } if (!G.nav.autopilot) keyAction('autopilot'); G.compression = Game.maxCompression() >= 1000 ? 1000 : Game.maxCompression(); }
  else if (a.startsWith('layer:')) { const k = a.slice(6); chart.layers[k] = !chart.layers[k]; b.classList.toggle('on', chart.layers[k]); }
  else if (a === 'center') chart.follow = true;
  else if (a === 'plot') setPlotMode(!chart.plotting);
  else if (a === 'undo') { if (G.plan && G.plan.pts.length) { G.plan.pts.pop(); G.plan.dest = null; planVersion(); } }
  else if (a === 'follow') { if (Game.followPlan()) { setPlotMode(false); } }
  else if (a === 'clearplan') { G.plan = { pts: [], dest: null }; planVersion(); }
  else if (a === 'clearroute') { G.nav.route = null; if (G.nav.autopilot) G.nav.autopilot = false; }
});

// camera mouse
let drag = null;
$('#c3d').addEventListener('mousedown', e => { drag = { x: e.clientX, y: e.clientY }; audio.init(); });
window.addEventListener('mouseup', () => drag = null);
window.addEventListener('mousemove', e => {
  if (!drag || !r3d) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag = { x: e.clientX, y: e.clientY };
  if (r3d.cam.mode === 'bridge') { r3d.cam.lookYaw += dx * 0.004; r3d.cam.lookPitch = clamp(r3d.cam.lookPitch - dy * 0.004, -0.6, 0.6); }
  else { r3d.cam.yaw += dx * 0.005; r3d.cam.pitch = clamp(r3d.cam.pitch + dy * 0.004, 0.02, 1.4); }
});
$('#c3d').addEventListener('wheel', e => { r3d.cam.dist = clamp(r3d.cam.dist * (1 + Math.sign(e.deltaY) * 0.1), 3, 4000); }, { passive: true });
// chart mouse — panning, port popups and the route-plotting tool
const cc = $('#chart');
let cdrag = null;
const planVersion = () => { G.planV = (G.planV || 0) + 1; planCache = null; };
let planCache = null;
const cachedPlanInfo = () => {
  const key = G.planV + ':' + G.nav.lat.toFixed(2) + ',' + G.nav.lon.toFixed(2) + ':' + !!G.docked;
  if (!planCache || planCache.key !== key) planCache = { key, info: Game.planInfo() };
  return planCache.info;
};
function setPlotMode(on) {
  chart.plotting = on;
  $('#chart').classList.toggle('plotting', on);
  document.querySelectorAll('[data-top="plot"]').forEach(b => b.classList.toggle('on', on));
  if (on) { if (!G.plan) G.plan = { pts: [], dest: null }; toast('Route plotting: click the sea to add waypoints, drag a waypoint to move it, click a port to finish there. Then press ▶ Follow route (Enter).', 'info'); }
}
const cxy = e => [e.offsetX * devicePixelRatio, e.offsetY * devicePixelRatio];
cc.addEventListener('mousedown', e => {
  if (e.button !== 0) return;
  const [x, y] = cxy(e);
  const wi = chart.plotting ? chart.waypointAt(G, x, y) : -1;
  cdrag = { x: e.clientX, y: e.clientY, moved: false, wp: wi };
});
cc.addEventListener('mousemove', e => {
  chart.hover = cxy(e);
  if (!cdrag) return;
  const dx = e.clientX - cdrag.x, dy = e.clientY - cdrag.y;
  if (Math.abs(dx) + Math.abs(dy) > 3) cdrag.moved = true;
  if (!cdrag.moved) return;
  if (cdrag.wp >= 0) { const [la, lo] = chart.toLatLon(...cxy(e)); G.plan.pts[cdrag.wp] = [la, lo]; if (cdrag.wp === G.plan.pts.length - 1) G.plan.dest = null; planVersion(); return; }
  chart.follow = false; chart.cLon -= dx * devicePixelRatio / (chart.zoom * chart.kx); chart.cLat += dy * devicePixelRatio / chart.zoom; cdrag.x = e.clientX; cdrag.y = e.clientY;
});
cc.addEventListener('mouseup', e => {
  if (cdrag && !cdrag.moved) {
    const [x, y] = cxy(e);
    const p = chart.portAt(x, y, chart.plotting ? 8 : 14);
    if (chart.plotting) {
      if (cdrag.wp >= 0) { /* click on a waypoint: nothing */ }
      else if (p) { G.plan.pts.push([p.alat, p.alon]); G.plan.dest = p.id; planVersion(); toast(`Route ends at ${p.name}. Press ▶ Follow route (Enter) to engage the autopilot.`, 'info'); }
      else { if (G.plan.dest) { G.plan.dest = null; } G.plan.pts.push(chart.toLatLon(x, y)); planVersion(); }
    } else if (p) portPopup(p, e.clientX, e.clientY); else $('#chartPopup').classList.add('hidden');
  }
  cdrag = null;
});
cc.addEventListener('mouseleave', () => { chart.hover = null; cdrag = null; });
cc.addEventListener('contextmenu', e => {
  e.preventDefault();
  if (chart.plotting) { const wi = chart.waypointAt(G, ...cxy(e)); if (wi >= 0) { G.plan.pts.splice(wi, 1); if (wi === G.plan.pts.length) G.plan.dest = null; planVersion(); } return; }
  if (G.docked) { toast('Cast off first (U).', 'warn'); return; }
  const [la, lo] = chart.toLatLon(...cxy(e));
  Game.plotRoute(la, lo, null);
});
cc.addEventListener('wheel', e => {
  const before = chart.toLatLon(e.offsetX * devicePixelRatio, e.offsetY * devicePixelRatio);
  chart.zoom = clamp(chart.zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), 2, 3000);
  if (!chart.follow) { const after = chart.toLatLon(e.offsetX * devicePixelRatio, e.offsetY * devicePixelRatio); chart.cLat += before[0] - after[0]; chart.cLon += before[1] - after[1]; }
}, { passive: true });
$('#minimap').addEventListener('click', () => setView('chart'));
window.addEventListener('resize', () => { r3d?.resize(); chart?.resize(); mini?.resize(); });
$('#importFile').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try { const data = JSON.parse(await f.text()); Game.loadFromData(data); closeModal(); emit('started'); } catch (err) { toast('Could not read that save file.', 'bad'); }
});
document.querySelector('#modal .pclose').addEventListener('click', () => closeModal());

boot().catch(err => { console.error(err); $('#loadText').textContent = 'Error: ' + err.message; });
window.__game = { Game, get G() { return G; }, world, get r3d() { return r3d; }, createShip, UI: UIm, BOATS, FL, PORTS, makeHuman, get chart() { return chart; }, get audio() { return audio; } };
