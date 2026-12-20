// Game state & simulation: voyage physics, consumption, wear, incidents, coastguard, missions,
// fishing, economy and save games.
import { PORTS, PORT_BY_ID } from './data/ports.js';
import { LANDMARKS, SPECIES, OPEN_OCEAN_SPECIES } from './data/geo.js';
import { BOATS, BOAT_BY_ID } from './data/boats.js';
import { SUPPLIES, UPGRADE_BY_ID } from './data/items.js';
import { world, weatherAt, currentAt, isHardLand, isLand, maskAt, updateWeather, seedStorms, canalAt, piracyZoneAt, fishingGroundAt, sunPosition, planRoute, planRouteFull, nearestWater, distToLandKm, lineClear } from './world.js';
import { fine, updateNavTile, sdfAt, fineLegClear } from './fineland.js';
import { createShip, createNav, shipStats, shipType, stepShip, integrateMotion, runAutopilot, cargoLoadFrac, paxCount, fishKg, cargoTons, shipValue, TELE_STOP, usesTelegraph } from './ship.js';
import { INCIDENTS, incidentContext, combinedEffects, sevName } from './incidents.js';
import { generateMissions, missionBlocker, catchRates, GEAR, crewWagePerDay, dockFee, fishPrice, supplyPrice, fuelPrice, fmtKg } from './economy.js';
import { KN, DEG, clamp, distKm, bearing, money, wrap360, angDiff, fmtNum } from './util.js';

export const SAVE_VERSION = 1;
export let G = null;
const listeners = {};
export function on(ev, fn) { (listeners[ev] ||= []).push(fn); }
export function emit(ev, ...a) { (listeners[ev] || []).forEach(f => f(...a)); }
export const toast = (msg, kind = 'info', pic) => { emit('toast', msg, kind, pic); if (G) { G.log.unshift({ t: G.time, msg, kind }); if (G.log.length > 200) G.log.length = 200; } };

export const COMPRESSION = [1, 2, 5, 10, 25, 100, 250, 1000, 2500, 5000];

export function newGame({ captain, homePort, typeId, shipName, paint, flag, difficulty = 'normal' }) {
  const port = PORT_BY_ID[homePort];
  const s = createShip(typeId, shipName, { paint, flag, homePort, starter: true, fuelFrac: 1 });
  s.port = homePort;
  G = {
    version: SAVE_VERSION,
    captain: { name: captain || 'Captain', rep: 0 },
    difficulty,
    money: difficulty === 'easy' ? 60000 : difficulty === 'hard' ? 6000 : 20000,
    time: 151 * 86400 + ((((10 - port.lon / 15 - 8) % 24) + 24) % 24) * 3600,
    ships: [s], active: s.uid,
    nav: createNav(s, port.alat, port.alon, 0),
    docked: homePort,
    missions: [], incidents: [], cg: [],
    discovered: [], log: [],
    stats: { nm: 0, earned: 0, missions: 0, fishKg: 0, incidents: 0, rescues: 0 },
    loan: 0,
    compression: 1, paused: false,
    lastDay: 151, warned: {}, portMissions: {}, fishing: null,
    created: Date.now(),
  };
  seedStorms(G.time);
  toast(`Welcome aboard, Captain ${G.captain.name}! Your ${shipType(s).clsName.toLowerCase()} "${s.name}" is moored in ${port.name}.`, 'good');
  return G;
}
export function setG(g) { G = g; }
export const ship = () => G.ships.find(s => s.uid === G.active);
export const stats = () => shipStats(ship());
export function netWorth() { return G.money - G.loan + G.ships.reduce((a, s) => a + shipValue(s), 0); }

// ---------------- environment sampling ----------------
export function sampleEnv() {
  const nav = G.nav;
  const w = weatherAt(nav.lat, nav.lon, G.time);
  const [cu, cv] = currentAt(nav.lat, nav.lon);
  const sun = sunPosition(G.time, nav.lat, nav.lon);
  // sheltered water near land reduces waves
  const nearLand = G.envCache && G.envCache.landKm != null && G.time - G.envCache.landT < 600 ? G.envCache.landKm : distToLandKm(nav.lat, nav.lon, 25);
  const shelter = clamp(0.35 + nearLand / 25 * 0.65, 0.35, 1);
  const env = { windSpeed: w.speed, windFrom: w.from, windU: w.u, windV: w.v, hs: Math.max(0.15, w.hs * shelter), waveFrom: w.from, curU: cu, curV: cv, rain: w.rain, fog: w.fog, cloud: w.cloud, storm: w.storm, sunEl: sun.el, sunAz: sun.az, landKm: nearLand };
  if (G.debugSea) { env.hs = G.debugSea.hs; if (G.debugSea.from != null) env.waveFrom = G.debugSea.from; } // testing hook
  G.envCache = Object.assign(G.envCache || {}, { landKm: nearLand, landT: G.envCache && G.time - G.envCache.landT < 600 ? G.envCache.landT : G.time });
  return env;
}

// ---------------- main tick ----------------
let slowRequest = null;
export function requestSlow(maxComp, reason) { if (G.compression > maxComp) { G.compression = maxComp; if (reason) toast(reason, 'warn'); } slowRequest = maxComp; }
export function maxCompression() {
  if (G.docked) return 5000;
  const crit = G.incidents.some(i => i.sev >= 3 || INCIDENTS[i.id].cg === 'mayday');
  if (crit) return 10;
  if (G.incidents.length) return 100;
  return 5000;
}

export function tick(dt, env) {
  G.time += dt;
  const hours = dt / 3600;
  updateWeather(G.time, hours);
  daily();
  processCoastguard();
  if (G.sinking) return;
  if (G.docked) { dockedTick(hours); return; }
  const s = ship(), st = shipStats(s), t = st.t, nav = G.nav;
  const fx = combinedEffects(G.incidents);
  const electricDrive = ['electric', 'pod', 'hybrid', 'nuclear'].includes(t.op);
  const ctx = {
    powerCap: fx.powerCap * (fx.elecOff && electricDrive ? 0.15 : 1),
    sailCap: fx.sailCap, steerLock: fx.steerLock, scram: fx.scram, loadFrac: cargoLoadFrac(s),
  };
  if (fx.noFoil) nav.foiling = false;
  if (nav.holdKn) speedHold(nav, st, dt);
  const prop = stepShip(s, nav, env, dt, ctx);
  if (fx.noFoil) nav.foiling = false;
  G._prop = prop;
  if (prop.status && G.warned.status !== prop.status) { G.warned.status = prop.status; emit('status', prop.status); }
  if (!prop.status) G.warned.status = null;

  // autopilot
  if (nav.autopilot && fx.elecOff && t.len > 6) { nav.autopilot = false; toast('Autopilot tripped offline — electrical failure!', 'bad'); }
  if (nav.route && fx.navOff && nav.autopilot) { nav.route = null; toast('Route autopilot lost GPS — reverting to heading hold.', 'warn'); }
  const arrived = runAutopilot(s, nav, dt, bearing, distKm);
  if (arrived) {
    const dest = nav.route.dest;
    nav.route = null; nav.autopilot = false;
    if (usesTelegraph(t.op)) nav.tele = Math.min(nav.tele, TELE_STOP + 1); else { nav.nCmd = Math.min(nav.nCmd, 0.15); nav.twinL = nav.twinR = Math.min(nav.twinL, 0.15); }
    requestSlow(1, dest ? `Arrived off ${PORT_BY_ID[dest]?.name || 'destination'}. Slow down and press F to dock.` : 'Destination reached.');
    emit('arrived');
  }

  // motion
  if (fx.aground) { nav.u = 0; nav.v = 0; nav.r = 0; nav.sog = 0; nav._de = nav._dn = 0; }
  else {
    const prev = integrateMotion(s, nav, prop, env, dt, ctx);
    if (landHit(prev, nav, t)) {
      nav.lat = prev[0]; nav.lon = prev[1];
      const kn = Math.abs(nav.u) / KN;
      nav._de = nav._dn = 0;
      if (kn > 1.2) grounding(kn);
      nav.u = -Math.sign(nav.u) * 0.2; nav.v = 0; nav.r = 0;
    }
  }
  if (nav.u > 0.5 && dt < 30) landAheadCheck(nav, t);

  // canal transit
  const canal = canalAt(nav.lat, nav.lon);
  if (canal && nav.canal !== canal.id) {
    const toll = Math.round(Math.max(canal.minToll, t.gt * canal.tollPerGT));
    G.money -= toll; nav.canal = canal.id;
    toast(`Entered the ${canal.name}. Transit toll ${money(toll)} charged. Speed limit ${canal.speedKn} kn.`, 'info');
    requestSlow(10);
  } else if (!canal && nav.canal) nav.canal = null;
  if (canal && nav.u > canal.speedKn * KN * 1.3) { nav.u = canal.speedKn * KN * 1.3; if (!G.warned.canal || G.time - G.warned.canal > 1800) { G.warned.canal = G.time; toast(`Canal pilot: reduce speed to ${canal.speedKn} kn!`, 'warn'); } }

  // consumption
  const absN = Math.abs(nav.n);
  if (prop.fuelPerH > 0 && t.fuelType !== 'none') {
    s.fuel = Math.max(0, s.fuel - prop.fuelPerH * hours);
    if (s.fuel <= 0 && !G.warned.fuel) { G.warned.fuel = true; toast('OUT OF FUEL! The engine has stopped. Call for a tow or sail/drift.', 'bad'); requestSlow(1); emit('alarm'); }
    if (s.fuel > 0) G.warned.fuel = false;
    if (s.fuel < st.fuelCap * 0.15 && !G.warned.lowfuel) { G.warned.lowfuel = true; toast('Fuel below 15%.', 'warn'); }
    if (s.fuel > st.fuelCap * 0.2) G.warned.lowfuel = false;
  }
  if (absN > 0.02 && st.lubeCap > 0) {
    s.lube = Math.max(0, s.lube - st.lubeCap * 0.0012 * hours * (0.3 + absN));
    s.engineHours += hours; s.sinceService += hours;
    if (s.lube < st.lubeCap * 0.12 && !G.incidents.some(i => i.id === 'lowoil')) spawnIncident('lowoil', 2);
  }
  if (st.solar && env.sunEl > 5 && st.battery > 0) s.battery = Math.min(st.battery, s.battery + st.battery * 0.01 * st.solarMul * hours * Math.sin(env.sunEl * DEG));
  if (t.op === 'oar' || absN > 0.02 || nav.sailSet > 0) s.crewSkill = Math.min(0.95, s.crewSkill + hours * 0.0004);
  const people = s.crew + paxCount(s) + 1;
  s.inv.provisions = Math.max(0, s.inv.provisions - people * hours / 24);
  if (s.inv.provisions <= 0 && !G.warned.prov) { G.warned.prov = true; toast('Provisions exhausted! Crew morale and passenger satisfaction are collapsing.', 'bad'); }
  if (s.inv.provisions > 0) G.warned.prov = false;

  // wear & tear
  const w = t.wear * hours;
  s.cond.propulsion = Math.max(0, s.cond.propulsion - w * 0.01 * (0.3 + absN + nav.sailSet * 0.5));
  s.cond.steering = Math.max(0, s.cond.steering - w * 0.004 * (0.3 + Math.abs(nav.rudder)));
  s.cond.electrical = Math.max(0, s.cond.electrical - w * 0.003);
  s.cond.pumps = Math.max(0, s.cond.pumps - w * 0.002);
  s.cond.navigation = Math.max(0, s.cond.navigation - w * 0.0015);
  s.fouling = Math.min(1, s.fouling + hours / (24 * 330) * st.foulRate * (Math.abs(nav.lat) < 30 ? 1.5 : 1));

  // sea-state damage
  const over = env.hs / st.hs;
  if (over > 0.95) {
    const spF = 0.4 + Math.abs(nav.u) / (st.maxKn * KN + 0.1);
    const rate = (over - 0.95) ** 2 * 12 * st.armor * spF * hours;
    s.cond.hull = Math.max(0, s.cond.hull - rate * 0.55);
    s.cond.superstructure = Math.max(0, s.cond.superstructure - rate * 0.6);
    s.cond.steering = Math.max(0, s.cond.steering - rate * 0.1);
    if (over > 1.05 && (!G.warned.seas || G.time - G.warned.seas > 3 * 3600)) { G.warned.seas = G.time; toast(`Seas of ${env.hs.toFixed(1)} m exceed what this vessel can handle (${st.hs} m)! Damage is accumulating — seek shelter or heave to.`, 'bad'); requestSlow(5); }
  }
  let swamp = over > 1.2 ? st.reserve * 0.25 * (over - 1.2) * hours : 0;
  if (env.hs > 5 && Math.random() < 1 - Math.exp(-((env.hs / 12) ** 3) / 150 * hours)) { const sev = env.hs > 10 ? 3 : 2; spawnIncident('rogue', sev); dmg('superstructure', 8 * sev * st.armor); dmg('hull', 4 * sev * st.armor); }
  if (env.rain > 0.6 && env.storm && Math.random() < 1 - Math.exp(-hours / 300)) { dmg('electrical', 15 + Math.random() * 20); dmg('navigation', 10 + Math.random() * 20); toast('⚡ LIGHTNING STRIKE! Electronics damaged.', 'bad'); spawnIncident('blackout', 2); }
  if (Math.abs(nav.lat) > 62 && !st.ice && Math.random() < 1 - Math.exp(-hours / 30 * (nav.sog / 5))) { spawnIncident('ice', Math.abs(nav.lat) > 70 ? 3 : 2); dmg('hull', 6 * st.armor); }
  if (prop.foilRisk && Math.random() < 1 - Math.exp(-prop.foilRisk * hours * 6)) { spawnIncident('foilstrike', 2); nav.u *= 0.3; dmg('propulsion', 10); dmg('hull', 4); toast('The hydrofoil slammed into a wave at speed!', 'bad'); }
  if (nav.foiling && Math.random() < 1 - Math.exp(-hours / 500)) spawnIncident('foilstrike', 2);

  // random incidents
  const pz = piracyZoneAt(nav.lat, nav.lon);
  const c = incidentContext(s, nav, env, { nearCoast: env.landKm < 15, piracy: !!pz, overcanvas: prop.overcanvas || 0, overpressure: prop.overpressure, load: ctx.loadFrac, fishing: G.fishing?.gear, value: shipValue(s) });
  for (const i of G.incidents) c.active[i.id] = true;
  const diff = G.difficulty === 'easy' ? 0.5 : G.difficulty === 'hard' ? 1.6 : 1;
  if (G.incidents.length < 3) for (const id in INCIDENTS) {
    const d = INCIDENTS[id];
    if (d.trigger || c.active[id]) continue;
    const rate = d.rate(c) * diff * t.fail;
    if (rate > 0 && Math.random() < 1 - Math.exp(-rate * hours)) {
      let sev = 1 + (Math.random() < 0.35 ? 1 : 0) + (Math.random() < 0.1 ? 1 : 0);
      if (d.comp && s.cond[d.comp] < 35) sev++;
      spawnIncident(id, Math.min(4, sev));
      break;
    }
  }
  // escalate & apply effects
  for (const inc of [...G.incidents]) {
    const d = INCIDENTS[inc.id];
    inc.age = (inc.age || 0) + hours;
    if (d.esc && !inc.task && inc.sev < 4 && Math.random() < 1 - Math.exp(-d.esc * hours)) {
      inc.sev++; toast(`${d.icon} ${d.name} is getting worse: ${sevName(inc.sev)}!`, 'bad'); emit('alarm'); requestSlow(5);
    }
    if (inc.sev >= 4 && inc.age > 1.5 && d.onFail) { failIncident(inc); continue; }
    if (inc.task && G.time >= inc.task.end) finishTask(inc);
  }
  const fx2 = combinedEffects(G.incidents);
  for (const k in fx2.dmg) dmg(k, fx2.dmg[k] * hours * (k === 'hull' ? st.armor : 1));
  // flooding
  const tempPumps = s.tempPumps && G.time < s.tempPumpsUntil ? s.tempPumps : 0;
  const pumpsWork = !(fx2.pumpsOff || (fx2.elecOff && t.len > 12));
  const pumping = (st.pumpRate * (pumpsWork ? s.cond.pumps / 100 : 0.12) + tempPumps) * hours;
  const inflow = fx2.flood * st.reserve * hours + swamp + Math.max(0, (25 - s.cond.hull) / 25) * st.reserve * 0.05 * hours;
  s.flooding = Math.max(0, s.flooding + inflow - pumping);
  const fl = s.flooding / st.reserve;
  if (fl > 0.5 && !G.warned.flood50) { G.warned.flood50 = true; toast('Flooding above 50% of reserve buoyancy! Pumps are losing the battle.', 'bad'); emit('alarm'); requestSlow(2); }
  if (fl < 0.3) G.warned.flood50 = false;
  if (fl >= 1) { sinkShip(); return; }

  // passengers & cargo
  for (const p of s.pax) {
    const motion = Math.max(0, over - 0.25) * 6 * st.roll;
    p.sat = clamp(p.sat - (fx2.paxDrain + motion + (s.inv.provisions <= 0 ? 6 : 0)) * hours + (st.luxury ? 0.6 : 0.2) * hours, 0, 100);
  }
  if (fx2.cargoDmg) for (const cg of s.cargo) cg.damage = Math.min(100, (cg.damage || 0) + fx2.cargoDmg * hours);

  fishingTick(hours, env, st, s, nav);
  landmarks(nav);
  missionDeadlines();
  if (env.storm && (!G.warned.storm || G.warned.storm.id !== env.storm.id || G.time - G.warned.storm.t > 12 * 3600)) {
    G.warned.storm = { id: env.storm.id, t: G.time };
    toast(`📻 SÉCURITÉ: Coastguard warns all ships — ${env.storm.type === 'tropical' ? 'tropical cyclone' : 'gale'} ${env.storm.name} in your area, winds to ${Math.round(env.storm.wind * 1.944)} knots.`, 'warn');
    requestSlow(10);
  }
  G.stats.nm += nav.sog * dt / 1852;
}

// Grounding: close inshore the 1:10m coastline decides (with ~one ship-width of tolerance);
// on route autopilot both the fine and the coarse coastline must agree (routes are planned coarse).
export function coarseLandNear(lat, lon, deg = 0.4) {
  const cosl = Math.max(.15, Math.cos(lat * DEG));
  for (let a = -deg; a <= deg; a += 0.05) for (let b = -deg; b <= deg; b += 0.05) if (maskAt(lat + a, lon + b / cosl)) return true;
  return false;
}
export function ensureNavTile() { const n = G.nav; return updateNavTile(n.lat, n.lon, () => coarseLandNear(n.lat, n.lon)); }
function landHit(prev, nav, t) {
  const tile = ensureNavTile();
  const sNew = sdfAt(tile, nav.lat, nav.lon);
  const coarse = isHardLand(nav.lat, nav.lon);
  if (sNew === null) return coarse;
  const tol = Math.max(15, t.beam * 0.5);
  if (nav.route && nav.autopilot) return coarse && sNew > tol;
  if (sNew <= tol) return false;
  const sOld = sdfAt(tile, prev[0], prev[1]);
  return sOld === null || sNew > sOld - 0.01; // always allow moving back toward open water
}
function landAheadCheck(nav, t) {
  if (G.compression <= 5) return;
  const look = Math.max(2000, nav.sog * Math.min(900, 60 * G.compression / 25));
  const h = nav.cog * DEG;
  for (const f of [0.33, 0.66, 1]) {
    const la = nav.lat + Math.cos(h) * look * f / 111320, lo = nav.lon + Math.sin(h) * look * f / (111320 * Math.cos(nav.lat * DEG));
    if (isHardLand(la, lo) && !(G.nav.route && G.nav.autopilot)) { requestSlow(2, '⚠ Land ahead! Time compression reduced.'); emit('alarm'); return; }
  }
}

function grounding(kn) {
  const s = ship(), st = shipStats(s);
  const d = Math.min(60, Math.pow(kn, 1.3) * 1.6 * st.armor * (st.t.len > 50 ? 1.5 : 1));
  dmg('hull', d); dmg('propulsion', d * 0.4); dmg('steering', d * 0.3);
  toast(`💥 GROUNDED at ${kn.toFixed(1)} knots! Hull damage ${Math.round(d)}%.`, 'bad');
  emit('alarm'); requestSlow(1);
  if (kn > 3 && !G.incidents.some(i => i.id === 'aground')) spawnIncident('aground', kn > 10 ? 3 : 2);
  if (d > 8 && Math.random() < d / 40 && !G.incidents.some(i => i.id === 'leak')) spawnIncident('leak', d > 25 ? 3 : 2);
}

export function dmg(comp, amount) { const s = ship(); s.cond[comp] = clamp(s.cond[comp] - amount, 0, 100); }

let incSeq = 1;
export function spawnIncident(id, sev = 1) {
  const d = INCIDENTS[id];
  if (G.incidents.some(i => i.id === id)) { const e = G.incidents.find(i => i.id === id); e.sev = Math.max(e.sev, sev); return e; }
  const inc = { uid: 'i' + (incSeq++) + '_' + Math.floor(Math.random() * 1e4), id, sev, t0: G.time, age: 0, task: null };
  d.init?.(inc);
  const st = stats();
  // fixed fire suppression
  if ((id === 'fire') && st.firesys && Math.random() < st.fireKnock) { toast('🔥 Engine-room fire detected — the fixed suppression system knocked it down automatically.', 'good'); dmg('propulsion', 3); return null; }
  G.incidents.push(inc);
  G.stats.incidents++;
  toast(`${d.icon} ${d.name} (${sevName(sev)})`, sev >= 3 ? 'bad' : 'warn');
  emit('incident', inc); emit('alarm');
  requestSlow(sev >= 3 ? 1 : 2);
  return inc;
}

function resolveIncident(inc, msg) {
  G.incidents = G.incidents.filter(i => i !== inc);
  const d = INCIDENTS[inc.id];
  if (d.comp && d.comp !== 'hull') { const s = ship(); s.cond[d.comp] = Math.max(s.cond[d.comp], Math.min(60, s.cond[d.comp] + 5)); }
  if (inc.id === 'aground') { G.nav.u = -0.5; }
  toast(msg || `✅ ${d.name} resolved.`, 'good');
  G.captain.rep += 1;
  emit('incidentsChanged');
}

function failIncident(inc) {
  const d = INCIDENTS[inc.id];
  G.incidents = G.incidents.filter(i => i !== inc);
  const s = ship();
  if (d.onFail === 'mobLost') { s.crew = Math.max(0, s.crew - 1); G.captain.rep -= 25; toast('The crew member could not be recovered. Maritime authorities have opened an investigation. (-25 reputation)', 'bad'); }
  else if (d.onFail === 'death') { G.captain.rep -= 15; toast('Despite all efforts the patient died on board. (-15 reputation)', 'bad'); }
  else if (d.onFail === 'robbed') { const loss = Math.round(Math.min(G.money * 0.25, 20000 + shipValue(s) * 0.02)); G.money -= loss; s.cargo.forEach(c => c.damage = Math.max(c.damage || 0, 50)); toast(`🏴‍☠️ Pirates boarded and robbed the ship: ${money(loss)} in cash and valuables taken, cargo ransacked.`, 'bad'); }
  emit('incidentsChanged');
}

function finishTask(inc) {
  const d = INCIDENTS[inc.id];
  const opt = d.options.find(o => o.id === inc.task.opt);
  inc.task = null;
  const s = ship();
  const chance = clamp((opt.chance ?? 0.8) + (s.crewSkill - 0.5) * 0.3 - (inc.sev - 1) * 0.08, 0.05, 0.98);
  if (Math.random() < chance) resolveIncident(inc, `✅ Crew report: ${d.name.toLowerCase()} fixed.`);
  else { toast(`❌ The crew's attempt to deal with the ${d.name.toLowerCase()} failed. Try again or choose another option.`, 'bad'); if (Math.random() < .3 && inc.sev < 4) inc.sev++; }
}

// player chooses an option
export function incidentAction(uid, optId) {
  const inc = G.incidents.find(i => i.uid === uid); if (!inc) return;
  const d = INCIDENTS[inc.id]; const opt = d.options.find(o => o.id === optId);
  const s = ship(), nav = G.nav, st = stats();
  const have = (needs) => Object.entries(needs || {}).every(([k, v]) => (s.inv[k] || 0) >= v);
  const consume = (needs) => Object.entries(needs || {}).forEach(([k, v]) => s.inv[k] -= v);
  const condOK = (c) => {
    if (!c) return true;
    const kn = Math.abs(nav.u) / KN;
    if (c === 'stopped') return kn < 1 || [`Stop the ship first (currently ${kn.toFixed(1)} kn).`];
    if (c === 'slow') return kn < 3 || [`Slow below 3 knots first (currently ${kn.toFixed(1)} kn).`];
    if (c === 'halfspeed') return Math.abs(nav.u) < st.maxKn * KN * 0.5 || ['Reduce speed below half of your top speed first.'];
    if (c === 'fast15') return kn > 15 || [`You need more than 15 knots to outrun them (currently ${kn.toFixed(1)} kn).`];
    if (c === 'lowstoke') return nav.stoke < 0.3 || ['Reduce stoking below 30% first (manual stoking).'];
    return true;
  };
  const cr = condOK(opt.cond);
  if (cr !== true) { toast(cr[0], 'warn'); return; }
  if (opt.needs && !have(opt.needs)) { toast(`Not enough supplies: needs ${Object.entries(opt.needs).map(([k, v]) => `${v} × ${SUPPLIES.find(x => x.id === k)?.name || k}`).join(', ')}.`, 'warn'); return; }
  if (opt.minCrew && s.crew < opt.minCrew) { toast(`Needs at least ${opt.minCrew} crew.`, 'warn'); return; }
  if (opt.minSev && inc.sev < opt.minSev) { toast('Situation not serious enough for that.', 'warn'); return; }
  switch (opt.kind) {
    case 'crew': {
      if (inc.task) { toast('The crew is already working on it.', 'info'); return; }
      consume(opt.needs);
      const hours = opt.hours * (1.3 - s.crewSkill * 0.6) * (s.crew < 2 ? 1.5 : 1);
      inc.task = { opt: opt.id, end: G.time + hours * 3600, start: G.time };
      toast(`Crew assigned: ${opt.label} (~${Math.round(hours * 60)} min).`, 'info');
      break;
    }
    case 'item': {
      if (opt.special === 'topup') {
        const need = st.lubeCap - s.lube; const use = Math.min(need, s.inv.lube);
        if (use <= 0) { toast('No lube oil in stores! Buy some at a marketplace.', 'warn'); return; }
        s.inv.lube -= use; s.lube += use;
        if (s.lube > st.lubeCap * 0.2) resolveIncident(inc, `Topped up ${Math.round(use)} L of oil. Oil pressure normal.`); else toast('Not enough oil to restore pressure.', 'warn');
        return;
      }
      consume(opt.needs);
      const ch = Array.isArray(opt.chance) ? opt.chance[inc.sev] : opt.chance;
      if (Math.random() < ch) resolveIncident(inc); else { toast(`Used ${Object.keys(opt.needs).join(', ')}, but it was not enough.`, 'bad'); }
      break;
    }
    case 'cond': {
      if (Math.random() < (opt.chance ?? .8)) resolveIncident(inc); else toast('It did not work this time — keep trying.', 'warn');
      break;
    }
    case 'cg': emit('openRadio', opt.cg); break;
    case 'pay': {
      const cost = Math.round(opt.pay({ value: shipValue(s) }));
      G.money -= cost; resolveIncident(inc, `Paid ${money(cost)}. ${d.name} dealt with.`);
      break;
    }
    case 'port': inc.portResolve = true; toast('Noted. It will be dealt with in the next port.', 'info'); break;
    case 'self': {
      consume(opt.needs);
      emit('minigame', { game: opt.game, sev: inc.sev, title: d.name, onDone: ok => { if (!G.incidents.includes(inc)) return; if (ok) resolveIncident(inc, `✅ You fixed the ${d.name.toLowerCase()} yourself, Captain!`); else { toast(`❌ Your repair attempt failed.`, 'bad'); if (Math.random() < .4 && inc.sev < 4) inc.sev++; } } });
      break;
    }
  }
  emit('incidentsChanged');
}

// ---------------- sinking ----------------
function sinkShip() {
  const s = ship(), st = shipStats(s), nav = G.nav;
  const people = s.crew + paxCount(s) + 1;
  const raftCap = s.inv.liferaft * 12 + (st.t.len < 15 ? 99 : 0) + (st.t.cat === 'Passenger' && st.t.len > 40 ? 9999 : 0);
  const lost = Math.max(0, people - raftCap - 2);
  const pend = G.cg.find(c => c.type === 'rescue');
  const station = nearestStation(nav.lat, nav.lon);
  const eta = pend ? pend.eta : G.time + (station.d / 230 + 1.2) * 3600 * (s.inv.flares ? 0.7 : 1);
  if (!pend) G.cg.push({ type: 'rescue', eta, station: station.p.id, auto: true });
  G.sinking = { t: G.time, eta, shipName: s.name, lost };
  toast(`🚨 "${s.name}" is SINKING! ${pend ? 'Rescue is on the way.' : 'The EPIRB has automatically alerted the Coastguard.'} All hands into the life rafts!`, 'bad');
  emit('alarm'); emit('sinking');
  G.compression = 25;
}
function loseActiveShip() {
  const s = ship();
  G.ships = G.ships.filter(x => x !== s);
  G.missions = G.missions.filter(m => !(m.shipUid === s.uid && (m.type !== 'fish')));
  G.incidents = []; G.fishing = null;
  if (s.insured) { const pay = Math.round(shipValue(s) * 0.8); G.money += pay; toast(`🛡️ Insurance paid out ${money(pay)} for the loss of "${s.name}".`, 'good'); }
  else toast(`"${s.name}" was not insured. The total loss is yours.`, 'bad');
}

// ---------------- coastguard ----------------
export function nearestStation(lat, lon) {
  let best = null, bd = 1e9;
  for (const p of PORTS) { const d = distKm(lat, lon, p.lat, p.lon); if (d < bd) { bd = d; best = p; } }
  return { p: best, d: bd };
}
export function radioStatus() {
  const s = ship(), st = stats();
  const fx = combinedEffects(G.incidents);
  if (G.docked) return { ok: true, inRange: true, note: 'In port' };
  if (fx.radioOff) return { ok: false, note: 'Radio broken' };
  if (fx.elecOff && st.t.len > 12) return { ok: false, note: 'No power (blackout) — use handheld VHF: range 10 nm', handheld: true, inRange: nearestStation(G.nav.lat, G.nav.lon).d < 19 };
  const ns = nearestStation(G.nav.lat, G.nav.lon);
  return { ok: true, inRange: st.satcom || ns.d < 74, satcom: st.satcom, station: ns, note: st.satcom ? 'Satellite + VHF' : ns.d < 74 ? `VHF — ${ns.p.name} Coastguard in range` : 'Out of VHF range (40 nm)' };
}
const CG_GENUINE = {
  tow: ['overheat', 'fuelfilter', 'waterfuel', 'propfoul', 'steering', 'aground', 'foilstrike', 'scram', 'boiler', 'lowoil', 'rigging'],
  pumps: ['leak', 'ice', 'rogue'], firefight: ['fire', 'galleyfire', 'battery'],
  medevac: ['medical', 'injury', 'foodpoison'], sar: ['mob'], naval: ['piracy'], transfer: ['stowaway'],
  rescue: ['leak', 'fire', 'ice', 'rogue'],
};
export const CG_TYPES = {
  weather: { label: 'Request weather forecast', ch: 'Ch 16 → 67', prio: '' },
  tow: { label: 'Request a tow', ch: 'PAN-PAN', prio: 'panpan' },
  pumps: { label: 'Request emergency pumps (helicopter drop)', ch: 'MAYDAY', prio: 'mayday' },
  firefight: { label: 'Request fire-fighting assistance', ch: 'MAYDAY', prio: 'mayday' },
  medevac: { label: 'Request MEDEVAC', ch: 'PAN-PAN MEDICO', prio: 'panpan' },
  sar: { label: 'Man overboard — search & rescue', ch: 'MAYDAY', prio: 'mayday' },
  naval: { label: 'Piracy attack — request naval assistance', ch: 'MAYDAY', prio: 'mayday' },
  transfer: { label: 'Arrange stowaway transfer', ch: 'Ch 16', prio: '' },
  rescue: { label: 'ABANDON SHIP — request rescue of all persons', ch: 'MAYDAY', prio: 'mayday' },
  securite: { label: 'Broadcast SÉCURITÉ navigation warning', ch: 'SÉCURITÉ', prio: '' },
};
export function coastguardRequest(type) {
  const rs = radioStatus();
  const s = ship(), st = stats(), nav = G.nav;
  const lines = [];
  const me = `${s.name}`;
  if (G.docked) return [`${PORT_BY_ID[G.docked].name} Coastguard: "${me}, you are alongside in port. Contact the harbour master."`];
  if (!rs.ok && !rs.handheld) return ['📻 … static … The radio is dead. Repair it first (or use a satellite phone upgrade).'];
  const emergency = ['rescue', 'sar'].includes(type);
  if (!rs.inRange && !emergency) return [`📻 "${CG_TYPES[type].ch}, ${CG_TYPES[type].ch}, this is ${me}…" — no reply. You are out of VHF range (~40 nm from the coast). Satellite communications would reach them.`];
  const ns = nearestStation(nav.lat, nav.lon);
  const pos = `${nav.lat.toFixed(2)}°${nav.lat >= 0 ? 'N' : 'S'} ${Math.abs(nav.lon).toFixed(2)}°${nav.lon >= 0 ? 'E' : 'W'}`;
  const cgName = `${ns.p.name} Coastguard`;
  if (type === 'weather') {
    const w = weatherAt(nav.lat, nav.lon, G.time), w12 = weatherAt(nav.lat, nav.lon, G.time + 12 * 3600), w24 = weatherAt(nav.lat, nav.lon, G.time + 24 * 3600);
    const bf = v => beaufort(v);
    const storms = world.storms.map(x => ({ x, d: distKm(nav.lat, nav.lon, x.lat, x.lon) })).filter(o => o.d < 1500).sort((a, b) => a.d - b.d);
    lines.push(`You: "${cgName}, this is ${me}, request weather for my position, over."`);
    lines.push(`${cgName}: "${me}, weather: now wind ${Math.round(w.from)}° force ${bf(w.speed)}, sea ${w.hs.toFixed(1)} m. Next 12 h: force ${bf(w12.speed)}, ${w12.hs.toFixed(1)} m. Next 24 h: force ${bf(w24.speed)}, ${w24.hs.toFixed(1)} m.${storms.length ? ` Warning: ${storms[0].x.name} ${Math.round(storms[0].d / 1.852)} nm from you, winds ${Math.round(storms[0].x.wind * 1.944)} kn.` : ' No storm warnings.'} Out."`);
    return lines;
  }
  if (type === 'securite') { lines.push(`You: "SÉCURITÉ ×3, all stations, this is ${me}…" — Your navigation warning is broadcast.`); return lines; }
  const genuine = (CG_GENUINE[type] || []).some(id => G.incidents.some(i => i.id === id)) || (type === 'tow' && (s.fuel <= 0 && st.t.fuelType !== 'none' || (st.battery > 0 && s.battery <= 0))) || (type === 'rescue' && s.flooding / st.reserve > 0.5) || (type === 'pumps' && s.flooding > st.reserve * 0.2);
  lines.push(`You: "${CG_TYPES[type].ch} ×3, ${cgName}, this is ${me}, position ${pos}. ${CG_TYPES[type].label}. ${G.incidents.map(i => INCIDENTS[i.id].name).join(', ') || ''}. ${s.crew + paxCount(s) + 1} persons on board. Over."`);
  if (!genuine) {
    const fine = type === 'tow' ? 0 : Math.round(2500 + st.t.gt * 0.2);
    if (type === 'tow') {
      lines.push(`${cgName}: "${me}, you are not in distress. We will pass your request to a commercial towing service."`);
    } else {
      G.money -= fine; G.captain.rep -= 8;
      lines.push(`${cgName}: "${me}, our assets found no emergency. False alerts endanger lives. A fine of ${money(fine)} has been issued." (-8 reputation)`);
      return lines;
    }
  }
  if (G.cg.some(c => c.type === type)) { lines.push(`${cgName}: "${me}, assistance is already on the way. Stand by on channel 16."`); return lines; }
  const heli = ['pumps', 'medevac', 'sar', 'rescue'].includes(type) && ns.d < 550;
  let eta = heli ? ns.d / 230 + 0.4 : type === 'naval' ? ns.d / 55 + 1 : ns.d / 30 + 0.6;
  if (['sar', 'rescue'].includes(type) && s.inv.flares > 0) eta *= 0.7;
  const c = { type, eta: G.time + eta * 3600, station: ns.p.id, d: ns.d, genuine };
  if (type === 'tow' && !genuine) c.commercial = true;
  G.cg.push(c);
  const asset = heli ? 'a rescue helicopter' : type === 'naval' ? 'a naval patrol vessel' : c.commercial ? 'a commercial tug' : 'a lifeboat / cutter';
  lines.push(`${cgName}: "${me}, ${CG_TYPES[type].ch === 'MAYDAY' ? 'MAYDAY received' : 'received'}. We are sending ${asset}, ETA ${fmtDur(eta)}. ${type === 'rescue' ? 'Put on lifejackets and prepare the life rafts.' : type === 'naval' ? 'Muster all crew in the citadel and keep reporting.' : 'Keep a watch on channel 16.'}"`);
  if (type === 'naval') { const p = G.incidents.find(i => i.id === 'piracy'); if (p) p.task = { opt: 'naval', end: G.time + eta * 3600, start: G.time, cg: true }; }
  G.captain.rep += genuine ? 0 : 0;
  return lines;
}
export function beaufort(ms) { const t = [0.3, 1.6, 3.4, 5.5, 8, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7]; let b = 0; while (b < 12 && ms >= t[b]) b++; return b; }
export function fmtDur(h) { if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`; if (h < 48) return `${Math.floor(h)} h ${Math.round((h % 1) * 60)} min`; return `${(h / 24).toFixed(1)} days`; }

function processCoastguard() {
  for (const c of [...G.cg]) {
    if (G.time < c.eta) continue;
    G.cg = G.cg.filter(x => x !== c);
    const s = ship(), st = s && stats();
    const pName = PORT_BY_ID[c.station].name;
    const remove = ids => { G.incidents = G.incidents.filter(i => !ids.includes(i.id)); emit('incidentsChanged'); };
    switch (c.type) {
      case 'tow': {
        if (G.sinking || G.docked) break;
        const port = nearestStation(G.nav.lat, G.nav.lon).p;
        const d = distKm(G.nav.lat, G.nav.lon, port.alat, port.alon);
        const cost = Math.round((c.commercial ? 1800 + d * 45 + st.t.gt * 4 : 400 + d * 10) * (st.t.len > 60 ? 3 : 1));
        G.money -= cost;
        const hours = d * 1.2 / (7 * 1.852);
        G.time += hours * 3600;
        G.nav.lat = port.alat; G.nav.lon = port.alon; G.nav.u = 0;
        remove(['overheat', 'fuelfilter', 'waterfuel', 'propfoul', 'steering', 'aground', 'foilstrike', 'scram', 'boiler', 'lowoil', 'rigging', 'gearsnag']);
        toast(`⚓ ${c.commercial ? 'Commercial tug' : 'Coastguard'} towed "${s.name}" to ${port.name} (${fmtDur(hours)}). Towage bill: ${money(cost)}.`, 'info');
        dock(port.id, true);
        break;
      }
      case 'pumps': {
        if (!s) break;
        s.tempPumps = st.reserve * 0.6; s.tempPumpsUntil = G.time + 24 * 3600;
        for (const i of G.incidents.filter(i => ['leak', 'ice', 'rogue'].includes(i.id))) { i.sev -= 2; }
        G.incidents = G.incidents.filter(i => i.sev > 0);
        toast(`🚁 ${pName} Coastguard helicopter lowered two salvage pumps and a damage-control specialist onto your deck.`, 'good');
        emit('incidentsChanged');
        break;
      }
      case 'firefight': remove(['fire', 'galleyfire', 'battery']); toast(`🚒 ${pName} fire-fighting vessel arrived and extinguished the fire.`, 'good'); break;
      case 'medevac': remove(['medical', 'injury', 'foodpoison']); toast(`🚁 MEDEVAC: the patient(s) were winched up and flown to hospital in ${pName}.`, 'good'); G.stats.rescues++; break;
      case 'sar': {
        const inc = G.incidents.find(i => i.id === 'mob');
        if (inc) { if (Math.random() < 0.85 + (s.inv.flares ? .1 : 0)) { remove(['mob']); toast('🚁 The Coastguard helicopter found your crew member in the water — alive! They are being flown to hospital.', 'good'); } else failIncident(inc); }
        break;
      }
      case 'naval': {
        const inc = G.incidents.find(i => i.id === 'piracy');
        if (inc) { if (Math.random() < 0.9) { remove(['piracy']); toast('⚓ A naval frigate arrived; the pirates fled. Crew released from the citadel.', 'good'); } else failIncident(inc); }
        break;
      }
      case 'transfer': remove(['stowaway']); toast('Stowaway transferred to the Coastguard cutter.', 'good'); break;
      case 'rescue': {
        const sinking = G.sinking;
        if (!sinking) loseActiveShip();
        else loseActiveShip();
        const lost = sinking ? sinking.lost : 0;
        G.sinking = null;
        const port = PORT_BY_ID[c.station];
        G.docked = port.id;
        G.nav = createNav(G.ships[0] || createShip('kayak_1', 'Lifeline'), port.alat, port.alon, 0);
        G.stats.rescues++;
        if (lost > 0) { G.captain.rep -= 30; toast(`Rescue complete — but ${lost} people did not survive. (-30 reputation)`, 'bad'); }
        else toast(`🚁 All persons were rescued and brought to ${port.name}. You survived, Captain.`, 'good');
        const here = G.ships.find(x => x.port === port.id);
        if (here) G.active = here.uid;
        else if (G.ships.length) { G.active = G.ships[0].uid; toast(`Your other vessel "${G.ships[0].name}" is in ${PORT_BY_ID[G.ships[0].port]?.name}. You can buy a boat here or travel (the shipyard offers a crew transfer).`, 'info'); }
        else if (G.money < 1000) {
          const k = createShip('rowboat_1', 'Second Chance', { homePort: port.id, starter: true });
          k.port = port.id; G.ships.push(k); G.active = k.uid; G.money = Math.max(G.money, 500);
          toast('A local charity donated a little rowboat, "Second Chance", to get you back on the water.', 'info');
        }
        if (G.ships.length && !G.ships.find(x => x.uid === G.active)) G.active = G.ships[0].uid;
        G.incidents = []; G.cg = [];
        emit('docked');
        break;
      }
    }
  }
}

// ---------------- docking ----------------
export function dockingCandidate() {
  if (G.docked) return null;
  const nav = G.nav;
  let best = null;
  for (const p of PORTS) {
    const d = distKm(nav.lat, nav.lon, p.alat, p.alon);
    const lim = Math.max(4, shipType(ship()).len / 1000 * 30);
    if (d < lim && (!best || d < best.d)) best = { p, d };
  }
  return best;
}
export function dock(portId, forced = false) {
  const s = ship(), st = stats(), t = st.t;
  const p = PORT_BY_ID[portId];
  if (!forced && Math.abs(G.nav.u) > 2.5 * KN) { toast('Too fast to come alongside — slow below 2.5 knots.', 'warn'); return false; }
  // every harbour can resupply you: ships too big for the quay anchor off and are served by tenders and a bunker barge
  const offshore = p.size === 1 && t.len > 160;
  G.docked = portId; s.port = portId;
  G.nav.u = 0; G.nav.v = 0; G.nav.r = 0; G.nav.n = 0; G.nav.nCmd = 0; G.nav.tele = TELE_STOP; G.nav.twinL = G.nav.twinR = 0; G.nav.holdKn = 0; G.nav.holdCmd = null; G.nav.autopilot = false; G.nav.route = null; G.nav.sailSet = 0; G.nav.lateral = 0;
  G.nav.lat = p.alat; G.nav.lon = p.alon;
  G.fishing = null;
  const fee = dockFee(t);
  G.money -= fee;
  toast(offshore ? `⚓ Anchored off ${p.name} — too big for the quay, so tenders and a bunker barge bring fuel and supplies out to you. Harbour dues ${money(fee)}.` : `⚓ Docked at ${p.name}, ${p.country}. Harbour dues ${money(fee)}.`, 'info');
  G.compression = 1;
  // port-resolved incidents
  G.incidents = G.incidents.filter(i => { if (i.portResolve || ['stowaway', 'foilstrike', 'aground', 'mob', 'medical', 'injury', 'foodpoison', 'seasick', 'piracy'].includes(i.id)) { if (i.id === 'stowaway') toast('Stowaway handed over to the immigration authorities.', 'info'); if (['medical', 'injury', 'foodpoison'].includes(i.id)) toast('Patients transferred to the port hospital.', 'info'); return false; } return true; });
  completeMissionsAt(portId);
  emit('docked');
  return true;
}
export function undock() {
  const s = ship(), st = stats(), t = st.t;
  if (s.crew < t.crewMin - 1) { toast(`Not enough crew: this vessel needs at least ${t.crewMin - 1} hired crew besides you.`, 'warn'); return false; }
  if (t.fuelType !== 'none' && t.fuelType !== 'nuclear' && t.op !== 'electric' && s.fuel <= 0) toast('Warning: departing with empty fuel tanks!', 'warn');
  if (s.inv.provisions <= 0) toast('Warning: no provisions on board!', 'warn');
  const p = PORT_BY_ID[G.docked];
  G.docked = null;
  // head toward open water (along the harbour approach channel when known)
  let bestH = 0, bestD = -1;
  if (p.approach && p.approach.length > 1) {
    const a = p.approach[p.approach.length - 1], b = p.approach[p.approach.length - 2];
    bestH = (Math.atan2((b[1] - a[1]) * Math.cos(a[0] * DEG), b[0] - a[0]) / DEG + 360) % 360;
  } else for (let h = 0; h < 360; h += 15) {
    let d = 0;
    for (let k = 1; k <= 8; k++) { const r = k * 2.5; if (isLand(p.alat + Math.cos(h * DEG) * r / 111, p.alon + Math.sin(h * DEG) * r / (111 * Math.cos(p.alat * DEG)))) break; d = k; }
    if (d > bestD) { bestD = d; bestH = h; }
  }
  G.nav.heading = bestH; G.nav.apHeading = bestH;
  G.nav.lat = p.alat; G.nav.lon = p.alon;
  toast(`Cast off from ${p.name}. Fair winds, Captain!`, 'good');
  emit('undocked');
  return true;
}

// ---------------- missions ----------------
export function portMissions(portId) {
  const day = Math.floor(G.time / 86400);
  const c = G.portMissions[portId];
  if (c && c.day === day) return c.list;
  const taken = new Set(G.missions.map(m => m.id).concat(G.doneMissions || []));
  const list = generateMissions(portId, G.time, G.captain.rep).filter(m => !taken.has(m.id));
  G.portMissions[portId] = { day, list };
  return list;
}
export function usedCapacity(s) { return { pax: paxCount(s), tons: cargoTons(s) }; }
export function acceptMission(m) {
  const s = ship(), st = stats();
  const why = missionBlocker(m, s, st, usedCapacity(s));
  if (why) { toast(why, 'warn'); return false; }
  const mm = Object.assign({}, m, { shipUid: s.uid, accepted: G.time });
  G.missions.push(mm);
  if (m.type === 'pax' || m.type === 'charter') s.pax.push({ missionId: m.id, count: m.pax, sat: 100 });
  if (m.type === 'cargo') s.cargo.push({ missionId: m.id, tons: m.tons, type: m.cargoType, damage: 0 });
  const list = G.portMissions[G.docked]?.list; if (list) G.portMissions[G.docked].list = list.filter(x => x.id !== m.id);
  toast(`Contract accepted: ${m.title}. Reward ${money(m.reward)}. Deadline ${fmtDate(m.deadline)}.`, 'good');
  return true;
}
export function payout(m, s) {
  let mult = 1;
  const late = Math.max(0, (G.time - m.deadline) / 3600);
  if (late > 0) mult *= Math.max(0.3, 1 - late / 72);
  if (m.type === 'pax' || m.type === 'charter') { const g = s.pax.find(p => p.missionId === m.id); const sat = g ? g.sat : 50; mult *= 0.45 + 0.55 * sat / 100; mult *= shipStats(s).luxuryMul; }
  if (m.type === 'cargo') { const c = s.cargo.find(c => c.missionId === m.id); mult *= 1 - (c?.damage || 0) / 100; }
  mult *= 1 + clamp(G.captain.rep, -100, 500) / 1000;
  return { amount: Math.round(m.reward * mult), late };
}
function completeMissionsAt(portId) {
  const s = ship();
  for (const m of [...G.missions]) {
    if (m.shipUid !== s.uid && m.type !== 'fish') continue;
    if (m.to !== portId) continue;
    if (m.type === 'charter' && !m.visited) continue;
    if (m.type === 'fish') { if ((s.fish[m.species] || 0) < m.kg) continue; s.fish[m.species] -= m.kg; }
    const { amount, late } = payout(m, s);
    G.money += amount; G.stats.earned += amount; G.stats.missions++;
    G.captain.rep += m.type === 'cargo' && m.tons > 1000 ? 4 : 2;
    s.pax = s.pax.filter(p => p.missionId !== m.id); s.cargo = s.cargo.filter(c => c.missionId !== m.id);
    G.missions = G.missions.filter(x => x !== m);
    (G.doneMissions ||= []).push(m.id);
    toast(`💰 Contract complete: ${m.title} — paid ${money(amount)}${late > 0 ? ` (${Math.round(late)} h late)` : ''}.`, 'good');
    emit('chime');
  }
}
export function cancelMission(m) {
  const s = G.ships.find(x => x.uid === m.shipUid) || ship();
  const pen = Math.round(m.reward * 0.2);
  G.money -= pen; G.captain.rep -= 4;
  s.pax = s.pax.filter(p => p.missionId !== m.id); s.cargo = s.cargo.filter(c => c.missionId !== m.id);
  G.missions = G.missions.filter(x => x !== m);
  toast(`Contract cancelled. Penalty ${money(pen)}.`, 'warn');
}
function missionDeadlines() {
  for (const m of [...G.missions]) {
    if (G.time > m.deadline + 3 * 86400) {
      const pen = Math.round(m.reward * 0.15);
      G.money -= pen; G.captain.rep -= 5;
      for (const s of G.ships) { s.pax = s.pax.filter(p => p.missionId !== m.id); s.cargo = s.cargo.filter(c => c.missionId !== m.id); }
      G.missions = G.missions.filter(x => x !== m);
      toast(`Contract failed (deadline long passed): ${m.title}. Penalty ${money(pen)}.`, 'bad');
    }
  }
}
function landmarks(nav) {
  for (const l of LANDMARKS) {
    const d = distKm(nav.lat, nav.lon, l.lat, l.lon);
    if (d < 25) {
      for (const m of G.missions) if (m.type === 'charter' && m.landmark === l.name && !m.visited) { m.visited = true; toast(`📸 Your guests are thrilled by ${l.name}! Now return to ${PORT_BY_ID[m.to].name}.`, 'good'); }
      if (!G.discovered.includes(l.name)) {
        G.discovered.push(l.name); G.money += l.reward; G.captain.rep += 3;
        toast(`★ Landmark discovered: ${l.name}! Pleasure-cruising bonus ${money(l.reward)}.`, 'good'); emit('chime');
      }
    }
  }
}

// ---------------- daily costs ----------------
function daily() {
  const day = Math.floor(G.time / 86400);
  if (day === G.lastDay) return;
  const days = day - G.lastDay; G.lastDay = day;
  let wages = 0, prem = 0;
  for (const s of G.ships) {
    wages += crewWagePerDay(s.crew) * days;
    if (s.insured) prem += Math.round(shipValue(s) * 0.00012) * days;
  }
  const interest = Math.round(G.loan * 0.09 / 365 * days);
  G.money -= wages + prem + interest; G.loan += 0;
  G.lastWages = { wages, prem, interest };
  if (G.money < 0) { const odi = Math.round(-G.money * 0.2 / 365 * days); G.money -= odi; if (!G.warned.debt || day - G.warned.debt > 3) { G.warned.debt = day; toast(`Your account is overdrawn (${money(G.money)}). Overdraft interest is accruing — earn money or take a loan.`, 'bad'); } }
}
function dockedTick(hours) {
  const s = ship();
  s.fouling = Math.min(1, s.fouling + hours / (24 * 330) * shipStats(s).foulRate);
  if (shipStats(s).battery > 0) s.battery = Math.min(shipStats(s).battery, s.battery + shipStats(s).battery * 0.25 * hours); // shore power
  fishSpoil(hours, s, shipStats(s));
  missionDeadlines();
}

// ---------------- speed hold (fishing cruise control) ----------------
// Holds speed through the water by trimming the throttle/levers/telegraph rpm.
export function setSpeedHold(kn) {
  const nav = G.nav, st = stats(), op = st.t.op;
  if (!kn) { if (nav.holdKn) toast('Speed hold off.', 'info'); nav.holdKn = 0; nav.holdCmd = null; return; }
  if (G.docked) { toast('Cast off first.', 'warn'); return; }
  if (op === 'sail') { toast('Speed hold needs an engine — trim the sails instead.', 'warn'); return; }
  if (kn > st.maxKn * 0.98) { toast(`This vessel can't make ${kn} kn (max ${Math.round(st.maxKn)} kn).`, 'warn'); return; }
  nav.holdKn = kn; nav.holdI = 0; nav.holdShort = 0; nav.holdWarned = false;
  if (usesTelegraph(op) && nav.tele < TELE_STOP) nav.tele = TELE_STOP;
  toast(`Speed hold: ${String(kn).replace('.', ',')} kn${G.fishing ? ' — gear stays fishing' : ''}. Any throttle input cancels it.`, 'good');
}
export function cancelSpeedHold() { const nav = G.nav; if (nav.holdKn) { nav.holdKn = 0; nav.holdCmd = null; toast('Speed hold off — manual throttle.', 'info'); } }
function speedHold(nav, st, dt) {
  const op = st.t.op, Vmax = Math.max(0.5, st.maxKn * KN);
  const tgt = nav.holdKn * KN, err = tgt - nav.u;
  let ff = tgt / Vmax;
  if (op === 'oar') ff = ff * ff; else if (op === 'sailaux') ff /= 0.75; else if (op === 'hydrofoil') ff /= 0.62;
  // gains scale with the hull's speed time constant so big ships don't hunt around the set point
  const tau = Math.max(2, st.t.tau || 10);
  nav.holdI = clamp((nav.holdI || 0) + err / Vmax * dt * 0.6 / (tau + 15), -0.5, 0.8);
  const cmd = clamp(ff + nav.holdI + err / Vmax * 0.6 / (1 + tau / 8), 0, 1);
  // tell the skipper once if the engine can't reach the set speed
  if (cmd >= 0.999 && err > 0.3 * KN) { nav.holdShort = (nav.holdShort || 0) + dt; if (nav.holdShort > 180 && !nav.holdWarned) { nav.holdWarned = true; toast(`Engine flat out — this vessel only makes ${(nav.u / KN).toFixed(1).replace('.', ',')} kn under power.`, 'warn'); } }
  else nav.holdShort = 0;
  if (usesTelegraph(op)) nav.holdCmd = cmd;
  else if (op === 'twin') nav.twinL = nav.twinR = cmd;
  else { nav.nCmd = cmd; if (op === 'sailaux') nav.auxOn = true; }
}

// ---------------- fishing ----------------
export function fishingAllowed(gear) {
  const s = ship(), st = stats(), nav = G.nav;
  if (G.docked) return 'Cast off first.';
  if (!st.gear.includes(gear)) return 'This vessel lacks that gear.';
  const g = GEAR[gear];
  const minCrew = g.minCrew ? (st.t.len < 18 ? 2 : g.minCrew) : 0;
  if (minCrew && s.crew < minCrew) return `Needs at least ${minCrew} crew.`;
  if (g.bait && s.inv.bait <= 0) return 'No bait on board.';
  return null;
}
export function startFishing(gear) {
  const why = fishingAllowed(gear);
  if (why) { toast(why, 'warn'); return; }
  G.fishing = { gear, t0: G.time, caught: 0, lastBite: G.time };
  const g = GEAR[gear];
  toast(`${g.name} deployed.${g.minKn ? ` Tow at ${g.minKn}–${g.maxKn} knots.` : ` Keep below ${g.maxKn} knots${g.troll ? ` (or troll up to ${g.troll} kn for pelagic fish)` : ''}.`}`, 'info');
}
export function stopFishing() { if (G.fishing) toast(`Gear recovered. Catch this set: ${fmtKg(G.fishing.caught)}.`, 'info'); G.fishing = null; }
function fishingTick(hours, env, st, s, nav) {
  fishSpoil(hours, s, st);
  if (!G.fishing) return;
  const fx = combinedEffects(G.incidents);
  if (fx.noFish) return;
  const gear = G.fishing.gear, g = GEAR[gear];
  const kn = Math.abs(nav.u) / KN;
  const tol = 0.35; // speed-hold hovers around its set point
  let speedOK = gear === 'trawl' ? (kn >= g.minKn - tol && kn <= g.maxKn + tol) : kn <= (g.troll || g.maxKn) + tol;
  if (!speedOK) { if (!G.warned.fishspeed || G.time - G.warned.fishspeed > 900) { G.warned.fishspeed = G.time; toast(gear === 'trawl' ? `Trawl speed must be ${g.minKn}–${g.maxKn} kn (now ${kn.toFixed(1)}).` : `Too fast for ${g.name.toLowerCase()} (max ${g.troll || g.maxKn} kn).`, 'warn'); } return; }
  if (gear === 'rod' && G.compression <= 10) return; // interactive bites handled by the UI
  const ground = fishingGroundAt(nav.lat, nav.lon);
  const { species, kgPerHour } = catchRates(gear, ground, OPEN_OCEAN_SPECIES, st);
  const day = clamp((env.sunEl + 10) / 20, 0.5, 1.15);
  const silent = st.t.op === 'electric' || st.t.op === 'oar' || st.t.sail ? 1.15 : 1;
  const trolling = gear === 'rod' && kn > g.maxKn + tol ? 0.7 : 1;
  let kg = kgPerHour * hours * day * silent * trolling * (0.6 + s.crewSkill * 0.8) * (0.6 + Math.random() * 0.8);
  const room = st.t.fishHold - fishKg(s);
  if (room <= 0) { if (!G.warned.hold) { G.warned.hold = true; toast('Fish hold is full! Head to port to sell your catch.', 'warn'); requestSlow(1); } return; }
  G.warned.hold = false;
  kg = Math.min(kg, room);
  if (g.bait) { const need = g.bait * hours * Math.max(1, st.t.len / 20); s.inv.bait = Math.max(0, s.inv.bait - need); if (s.inv.bait <= 0) { toast('Out of bait!', 'warn'); stopFishing(); return; } }
  const tot = Object.values(species).reduce((a, b) => a + b, 0);
  if (!tot) { if (!G.warned.nofish || G.time - G.warned.nofish > 7200) { G.warned.nofish = G.time; toast(`Nothing biting for ${g.name.toLowerCase()} here. Try a fishing ground (green circles on the chart) or other gear.`, 'warn'); } return; }
  for (const sp in species) addFish(s, sp, kg * species[sp] / tot);
  G.fishing.caught += kg; G.stats.fishKg += kg;
}
export function addFish(s, sp, kg) {
  const before = fishKg(s);
  s.fish[sp] = (s.fish[sp] || 0) + kg;
  // mixing fresh catch improves average freshness
  s.fishFresh = before + kg > 0 ? (s.fishFresh * before + kg) / (before + kg) : 1;
}
function fishSpoil(hours, s, st) {
  const kg = fishKg(s); if (kg <= 0) { s.fishFresh = 1; return; }
  if (st.reefer) return;
  if (s.inv.ice > 0) { s.inv.ice = Math.max(0, s.inv.ice - kg / 1000 * 0.03 * hours); s.fishFresh = Math.max(0, s.fishFresh - 0.0025 * hours); }
  else { s.fishFresh = Math.max(0, s.fishFresh - 0.03 * hours); if (s.fishFresh < 0.4 && !G.warned.spoil) { G.warned.spoil = true; toast('Your catch is spoiling! Buy ice or install refrigerated holds.', 'warn'); } }
  if (s.fishFresh > 0.5) G.warned.spoil = false;
}
export function sellFish(portId) {
  const s = ship();
  let total = 0;
  for (const sp in s.fish) {
    const kg = s.fish[sp]; if (kg <= 0) continue;
    // keep fish needed for accepted fish contracts here
    const reserved = G.missions.filter(m => m.type === 'fish' && m.species === sp && m.to === portId).reduce((a, m) => a + m.kg, 0);
    const sell = Math.max(0, kg - reserved);
    total += sell * fishPrice(portId, G.time, sp) * (0.15 + 0.85 * s.fishFresh);
    s.fish[sp] = kg - sell;
  }
  total = Math.round(total);
  G.money += total; G.stats.earned += total;
  completeMissionsAt(portId);
  toast(`🐟 Catch sold at the fish market for ${money(total)}.`, 'good');
  return total;
}

// ---------------- route planning ----------------
export function plotRoute(lat, lon, portId) {
  const nav = G.nav;
  let from = null;
  for (const p of PORTS) if (p.approach && distKm(nav.lat, nav.lon, p.alat, p.alon) < 1.5) { from = p; break; }
  const to = portId ? PORT_BY_ID[portId] : null;
  const r = (from || to) && from !== to ? planRouteFull(nav.lat, nav.lon, lat, lon, from, to) : planRoute(nav.lat, nav.lon, lat, lon);
  if (!r) { toast('No sea route found to that destination.', 'warn'); return null; }
  r.dest = portId || null;
  nav.route = r; nav.routeIdx = 0;
  const st = stats();
  const hours = r.distanceKm / (st.maxKn * 0.8 * 1.852);
  toast(`Route plotted: ${fmtNum(r.distanceKm / 1.852)} nm (~${fmtDur(hours)} at ${Math.round(st.maxKn * 0.8)} kn).${st.routeAP ? ' Press Z to engage the route autopilot.' : ' (Your boat has no route autopilot — steer along the yellow line, or buy a GPS chartplotter.)'}`, 'info');
  return r;
}

// ---------------- hand-plotted routes (waypoints placed on the chart) ----------------
// A leg is safe when it is clear of the coarse land mask and stays off the detailed 1:10m coastline.
export function legClear(a, b) { return lineClear(a, b) && fineLegClear(a, b, 0.15); }
export function planInfo(plan = G.plan) {
  if (!plan || !plan.pts.length) return null;
  const nav = G.nav, all = [[nav.lat, nav.lon], ...plan.pts];
  const legs = [];
  let km = 0;
  for (let i = 1; i < all.length; i++) { const d = distKm(all[i - 1][0], all[i - 1][1], all[i][0], all[i][1]); km += d; legs.push({ km: d, brg: bearing(all[i - 1][0], all[i - 1][1], all[i][0], all[i][1]), ok: i === 1 && G.docked ? true : legClear(all[i - 1], all[i]) }); }
  return { legs, km };
}
export function followPlan() {
  const nav = G.nav, plan = G.plan;
  if (!plan || !plan.pts.length) { toast('Click on the chart to place waypoints first.', 'info'); return null; }
  if (G.docked) { toast('Cast off first (U) — your plotted route is kept and you can follow it once under way.', 'warn'); return null; }
  let from = null;
  for (const p of PORTS) if (p.approach && distKm(nav.lat, nav.lon, p.alat, p.alon) < 1.5) { from = p; break; }
  const to = plan.dest ? PORT_BY_ID[plan.dest] : null;
  const wps = plan.pts.slice();
  if (to) wps[wps.length - 1] = [to.alat, to.alon];
  const pts = [[nav.lat, nav.lon]];
  let fixed = 0;
  for (let i = 0; i < wps.length; i++) {
    const a = pts[pts.length - 1], b = wps[i];
    const first = i === 0, last = i === wps.length - 1;
    if ((first && from) || (last && to) || !legClear(a, b)) {
      // harbour approaches, or a leg that would cross land: let the pathfinder find the sea way between these two waypoints
      const r = (first && from) || (last && to) ? planRouteFull(a[0], a[1], b[0], b[1], first ? from : null, last ? to : null) : planRoute(a[0], a[1], b[0], b[1]);
      if (r && r.pts.length > 1) { if (!((first && from) || (last && to)) ) fixed++; for (let k = 1; k < r.pts.length; k++) pts.push(r.pts[k]); continue; }
    }
    pts.push(b);
  }
  const distanceKm = pts.reduce((acc, p, i) => i ? acc + distKm(pts[i - 1][0], pts[i - 1][1], p[0], p[1]) : 0, 0);
  const r = { pts, distanceKm, dest: plan.dest || null, plotted: true };
  nav.route = r; nav.routeIdx = 0;
  const st = stats();
  if (!st.routeAP) { toast(`Route set: ${fmtNum(distanceKm / 1.852)} nm. Your boat has no route autopilot — steer along the line, or buy a GPS chartplotter.`, 'warn'); return r; }
  if (G.incidents.some(i => i.id === 'blackout') && st.t.len > 6) { toast('Route set, but the autopilot has no electrical power.', 'warn'); return r; }
  nav.autopilot = true; nav.apHeading = nav.heading;
  if (usesTelegraph(st.t.op)) { if (nav.tele <= TELE_STOP) nav.tele = TELE_STOP + 3; }
  else if (st.t.op === 'twin') { if (nav.twinL <= 0.05 && nav.twinR <= 0.05) nav.twinL = nav.twinR = 0.6; }
  else if (!['sail', 'oar'].includes(st.t.op) && nav.nCmd <= 0.05) nav.nCmd = 0.6;
  const hours = distanceKm / (st.maxKn * 0.8 * 1.852);
  toast(`Autopilot following your route: ${wps.length} waypoint${wps.length > 1 ? 's' : ''}, ${fmtNum(distanceKm / 1.852)} nm (~${fmtDur(hours)}).${fixed ? ` ${fixed} leg${fixed > 1 ? 's' : ''} crossed land and ${fixed > 1 ? 'were' : 'was'} routed around it.` : ''}`, 'good');
  return r;
}

// ---------------- saves ----------------
const KEY = 'seacaptain_save_';
export function saveGame(slot, label) {
  const data = { G: Object.assign({}, G, { portMissions: {} }), storms: world.storms, stormSeq: world.stormSeq, label: label || `${G.captain.name} — ${fmtDate(G.time)}`, saved: Date.now() };
  try { localStorage.setItem(KEY + slot, JSON.stringify(data)); toast(`Game saved (${slot}).`, 'good'); return true; }
  catch (e) { toast('Save failed: ' + e.message, 'bad'); return false; }
}
export function loadGame(slot) {
  const raw = localStorage.getItem(KEY + slot); if (!raw) return false;
  return loadFromData(JSON.parse(raw));
}
export function loadFromData(data) {
  G = data.G; world.storms = data.storms || []; world.stormSeq = data.stormSeq || 1;
  G.portMissions = {}; G.paused = false; G.compression = 1; G.envCache = null;
  for (const s of G.ships) { s.inv = Object.assign({ provisions: 0, spares: 0, lube: 0, dckit: 0, extinguisher: 0, firstaid: 0, flares: 0, liferaft: 0, sailkit: 0, bait: 0, ice: 0 }, s.inv); }
  toast(`Game loaded. Welcome back, Captain ${G.captain.name}.`, 'good');
  emit('loaded');
  return true;
}
export function listSaves() {
  const out = [];
  for (const slot of ['autosave', 'slot1', 'slot2', 'slot3', 'slot4', 'slot5']) {
    const raw = localStorage.getItem(KEY + slot);
    if (raw) { try { const d = JSON.parse(raw); out.push({ slot, label: d.label, saved: d.saved, money: d.G.money }); } catch { } } else out.push({ slot, empty: true });
  }
  return out;
}
export function exportSave() { return JSON.stringify({ G: Object.assign({}, G, { portMissions: {} }), storms: world.storms, stormSeq: world.stormSeq, label: G.captain.name, saved: Date.now() }); }

export function fmtDate(t) {
  const d = new Date(Date.UTC(2027, 0, 1, 8) + t * 1000);
  return d.toLocaleString('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' UTC';
}
export { BOATS, BOAT_BY_ID, UPGRADE_BY_ID, SPECIES, supplyPrice, fuelPrice, fishPrice };
