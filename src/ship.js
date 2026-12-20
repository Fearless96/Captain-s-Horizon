// Ship instances, derived stats and per-propulsion operating physics.
import { BOAT_BY_ID, TRAITS } from './data/boats.js';
import { FUEL_PRICES } from './data/items.js';
import { KN, DEG, clamp, wrap360, angDiff, wrapLon } from './util.js';

export const COMPONENTS = {
  hull: 'Hull & watertight integrity',
  propulsion: 'Propulsion (engine / sails / oars)',
  steering: 'Steering gear',
  electrical: 'Electrical system',
  navigation: 'Navigation & radio',
  pumps: 'Bilge pumps',
  superstructure: 'Superstructure & fittings',
};
export function condLabel(c) {
  if (c <= 0) return ['Destroyed', '#ff2d2d'];
  if (c < 15) return ['Critical', '#ff4b3a'];
  if (c < 35) return ['Severe', '#ff8a3a'];
  if (c < 60) return ['Damaged', '#ffc53a'];
  if (c < 80) return ['Worn', '#c8e06a'];
  return ['Good', '#5fdc8b'];
}

export const TELE = [
  { n: 'FULL ASTERN', v: -0.75 }, { n: 'HALF ASTERN', v: -0.5 }, { n: 'SLOW ASTERN', v: -0.3 }, { n: 'DEAD SLOW ASTERN', v: -0.15 },
  { n: 'STOP', v: 0 },
  { n: 'DEAD SLOW AHEAD', v: 0.15 }, { n: 'SLOW AHEAD', v: 0.33 }, { n: 'HALF AHEAD', v: 0.55 }, { n: 'FULL AHEAD', v: 0.8 }, { n: 'NAV. FULL AHEAD', v: 1 },
];
export const TELE_STOP = 4;
export const usesTelegraph = op => ['telegraph', 'steam', 'paddle', 'lng', 'nuclear'].includes(op);

// Class-typical liveries modelled on real-world practice; one is picked at purchase.
const LIVERIES = {
  tug: [{ hull: '#b3261e', super: '#f2f2ee', funnel: '#1a1a1a', stripe: '#f2f2ee', bottom: '#1a1a1a' }, { hull: '#1f2a44', super: '#f2f2ee', funnel: '#e8a11a', stripe: '#e8a11a' }, { hull: '#2b5a3a', super: '#f2f2ee', funnel: '#2b5a3a', stripe: '#f2f2ee' }],
  icebreaker: [{ hull: '#b8231c', super: '#f2f2ee', funnel: '#f2c018', stripe: '#f2f2ee', bottom: '#7d1a14' }],
  pilot: [{ hull: '#151515', super: '#e86a14', funnel: '#151515', stripe: '#f2f2ee', bottom: '#151515' }, { hull: '#1d3d6b', super: '#f2f2ee', funnel: '#1d3d6b', stripe: '#e86a14' }],
  liner: [{ hull: '#141414', super: '#f4f1e8', funnel: '#c4441c', stripe: '#f4f1e8', bottom: '#8b1e1e' }, { hull: '#141414', super: '#f4f1e8', funnel: '#d7a42c', stripe: '#d7a42c', bottom: '#8b1e1e' }],
  tramp: [{ hull: '#1b1b1b', super: '#ece3cc', funnel: '#1b1b1b', stripe: '#ece3cc' }, { hull: '#5a2420', super: '#ece3cc', funnel: '#e3a128', stripe: '#ece3cc' }],
  freighter: [{ hull: '#1c2b45', super: '#f2f2ee', funnel: '#c43b2b' }, { hull: '#5d1f1f', super: '#f2f2ee', funnel: '#1c1c1c' }, { hull: '#2a4a2e', super: '#f2f2ee', funnel: '#e8a11a' }],
  bulk: [{ hull: '#7a2420', super: '#f2f2ee', funnel: '#1c1c1c' }, { hull: '#1c2b45', super: '#f2f2ee', funnel: '#c43b2b' }, { hull: '#26323a', super: '#f2f2ee', funnel: '#2f6fb0' }],
  container: [{ hull: '#1c2b45', super: '#f2f2ee', funnel: '#1c2b45' }, { hull: '#2f6fb0', super: '#f2f2ee', funnel: '#2f6fb0' }, { hull: '#4a1f1f', super: '#f2f2ee', funnel: '#f2f2ee' }, { hull: '#d06a1e', super: '#f2f2ee', funnel: '#d06a1e' }],
  tanker: [{ hull: '#3b1d1b', super: '#f2f2ee', funnel: '#c43b2b' }, { hull: '#1c2b45', super: '#f2f2ee', funnel: '#1c2b45' }, { hull: '#2b4033', super: '#f2f2ee', funnel: '#e8a11a' }],
  lng: [{ hull: '#1c2b45', super: '#f2f2ee', funnel: '#1c2b45' }, { hull: '#7a2420', super: '#f2f2ee', funnel: '#f2f2ee' }],
  roro: [{ hull: '#1d3d6b', super: '#1d3d6b', funnel: '#1d3d6b' }, { hull: '#f2f2ee', super: '#f2f2ee', funnel: '#2f6fb0' }],
  trawler: [{ hull: '#1e4f8a', super: '#f2f2ee', funnel: '#1e4f8a', stripe: '#f2f2ee' }, { hull: '#b3261e', super: '#f2f2ee', funnel: '#1a1a1a', stripe: '#f2f2ee' }, { hull: '#2b5a3a', super: '#f2f2ee', funnel: '#2b5a3a', stripe: '#f2f2ee' }],
  seiner: [{ hull: '#1e4f8a', super: '#f2f2ee', funnel: '#1e4f8a' }, { hull: '#2b5a3a', super: '#f2f2ee', funnel: '#f2f2ee' }],
  longliner: [{ hull: '#b3261e', super: '#f2f2ee', funnel: '#1a1a1a' }, { hull: '#1e4f8a', super: '#f2f2ee', funnel: '#f2c018' }],
  crabber: [{ hull: '#1e4f8a', super: '#f2f2ee', funnel: '#1a1a1a' }, { hull: '#b3261e', super: '#f2f2ee', funnel: '#1a1a1a' }, { hull: '#2b5a3a', super: '#f2f2ee', funnel: '#1a1a1a' }],
  factory: [{ hull: '#3a4a5c', super: '#f2f2ee', funnel: '#3a4a5c' }, { hull: '#7a2420', super: '#f2f2ee', funnel: '#1a1a1a' }],
  research: [{ hull: '#1d4f91', super: '#f2f2ee', funnel: '#1d4f91', stripe: '#f2f2ee' }, { hull: '#f2f2ee', super: '#f2f2ee', funnel: '#1d4f91', stripe: '#1d4f91' }],
  expedition: [{ hull: '#202a33', super: '#f2f2ee', funnel: '#202a33', stripe: '#d7a42c' }, { hull: '#f2f2ee', super: '#f2f2ee', funnel: '#b8231c', stripe: '#b8231c' }],
  patrol: [{ hull: '#f2f2ee', super: '#f2f2ee', funnel: '#f2f2ee', stripe: '#c43b2b', bottom: '#2a2a2a' }, { hull: '#5d6770', super: '#5d6770', funnel: '#5d6770', stripe: '#5d6770', bottom: '#2a2a2a' }],
  tallship: [{ hull: '#151515', super: '#f2f2ee', stripe: '#f2f2ee', bottom: '#8b1e1e' }, { hull: '#f2f2ee', super: '#f2f2ee', stripe: '#151515' }],
  paddle: [{ hull: '#141414', super: '#f4f1e8', funnel: '#c4441c', stripe: '#f4f1e8' }, { hull: '#f4f1e8', super: '#f4f1e8', funnel: '#141414', stripe: '#c4441c' }],
  superyacht: [{ hull: '#f4f4f2' }, { hull: '#1c2433', stripe: '#c9b17a' }, { hull: '#7d8790', stripe: '#f4f4f2' }],
  yacht: [{ hull: '#f4f4f2' }, { hull: '#1c2433' }],
  sailboat: [{ hull: '#f4f4f2', stripe: '#1d3d6b' }, { hull: '#1d3d6b', stripe: '#f4f4f2' }, { hull: '#f4f4f2', stripe: '#c43b2b' }],
  rowboat: [{ hull: '#2f6b4e', stripe: '#f2f2ee' }, { hull: '#1e4f8a', stripe: '#f2f2ee' }, { hull: '#b3261e', stripe: '#f2f2ee' }],
  rib: [{ hull: '#ee6a1a', stripe: '#1a1a1a' }, { hull: '#3a3a3a', stripe: '#1a1a1a' }],
  kayak: [{ hull: '#e8a11a' }, { hull: '#c43b2b' }, { hull: '#2f8ab0' }],
};
function defaultLivery(model) {
  const l = LIVERIES[model];
  return l ? l[Math.floor(Math.random() * l.length)] : {};
}

let uidSeq = Date.now() % 100000;
export function createShip(typeId, name, opts = {}) {
  const t = BOAT_BY_ID[typeId];
  const s = {
    uid: 's' + (uidSeq++) + Math.floor(Math.random() * 1000),
    typeId, name: name || 'Unnamed', flag: opts.flag || '🇳🇱', homePort: opts.homePort || '',
    paint: Object.assign({ hull: t.cat === 'Cargo' ? '#1c2b45' : '#f4f4f2', stripe: '#c43b2b', super: '#f4f4f2', deck: '#a9845a', bottom: '#8b1e1e', funnel: '#c43b2b', sail: '#f6f3ea' }, defaultLivery(t.model), opts.paint || {}),
    upgrades: [], upLv: {},
    cond: { hull: 100, propulsion: 100, steering: 100, electrical: 100, navigation: 100, pumps: 100, superstructure: 100 },
    fouling: 0, engineHours: 0, sinceService: 0,
    fuel: 0, battery: 0, lube: 0,
    inv: { provisions: 0, spares: 0, lube: 0, dckit: 0, extinguisher: 0, firstaid: 0, flares: 0, liferaft: 0, sailkit: 0, bait: 0, ice: 0 },
    cargo: [], pax: [], fish: {}, fishFresh: 1,
    crew: t.crewMin, crewSkill: 0.45,
    insured: false,
    flooding: 0,
    purchasePrice: t.price,
  };
  const st = shipStats(s);
  s.fuel = st.fuelCap * (opts.fuelFrac ?? 0.6);
  s.battery = st.battery;
  s.lube = st.lubeCap;
  if (opts.starter) {
    s.inv.provisions = Math.ceil((t.crewMin + 1) * 10); s.inv.spares = t.len < 10 ? 1 : 2; s.inv.extinguisher = 1; s.inv.firstaid = 1; s.inv.dckit = 1; s.inv.bait = t.fishHold > 0 ? 10 : 0;
    s.inv.flares = 1; if (t.sail) s.inv.sailkit = 1;
  }
  return s;
}

export function shipType(s) { return BOAT_BY_ID[s.typeId]; }
export function hasUp(s, id) { return s.upgrades.includes(id); }
// installed level of an upgrade (0 = none). Gear the boat was built with counts as level 1.
const BUILT_IN = { rods: 'rod', gear_trawl: 'trawl', gear_longline: 'longline', gear_pots: 'pots', gear_seine: 'seine' };
export function upLevel(s, id) {
  const l = (s.upLv && s.upLv[id]) || (s.upgrades.includes(id) ? 1 : 0);
  if (!l && BUILT_IN[id] && BOAT_BY_ID[s.typeId].gear.includes(BUILT_IN[id])) return 1;
  return l;
}

export function shipStats(s) {
  const t = BOAT_BY_ID[s.typeId];
  const up = id => s.upgrades.includes(id);
  const lv = id => upLevel(s, id);
  const pick = (id, arr) => arr[Math.min(arr.length - 1, lv(id))]; // arr[0] = not installed
  const gear = new Set(t.gear);
  if (up('rods')) gear.add('rod');
  for (const g of ['trawl', 'longline', 'pots', 'seine']) if (up('gear_' + g)) gear.add(g);
  return {
    t,
    maxKn: t.maxKn * pick('tune', [1, 1.07, 1.12, 1.16]),
    burn: t.burn * pick('tune', [1, 1.1, 1.16, 1.22]) * pick('eco', [1, 0.82, 0.74, 0.68]),
    fuelCap: t.fuelCap * pick('bigtanks', [1, 1.4, 1.75, 2.1]),
    battery: t.battery * pick('bigbattery', [1, 1.6, 2.1, 2.6]),
    lubeCap: t.fuelType === 'none' ? 0 : Math.max(2, Math.round(t.burn * (t.fuelType === 'coal' ? 400 : 0.6))),
    roll: t.roll * pick('stabilizers', [1, 0.6, 0.45, 0.35]),
    armor: t.armor * pick('hull', [1, 0.75, 0.6, 0.5]),
    hs: t.hs * pick('hull', [1, 1.05, 1.1, 1.15]),
    thruster: t.thruster || up('thruster'),
    ice: t.ice || up('iceclass'),
    pumpRate: Math.max(0.3, t.disp * 0.025) * pick('pumps', [1, 2.5, 4, 6]), // t/h
    reserve: Math.max(0.15, t.disp * 0.35), // t of water before sinking
    sailPower: t.sail * pick('newsails', [1, 1.12, 1.2, 1.28]),
    autoTrim: up('autotrim'),
    routeAP: t.len > 20 || up('chartplotter'),
    radar: up('radar') || t.len > 40,
    satcom: up('satcom') || t.len > 120,
    sonar: up('sonar'),
    sonarMul: pick('sonar', [1, 1.4, 1.7, 2.0]),
    radarLv: Math.max(t.len > 40 ? 1 : 0, lv('radar')),
    gearMul: g => pick('gearq', [1, 1.2, 1.4, 1.65]) * pick(g === 'rod' ? 'rods' : 'gear_' + g, [1, 1, 1.35, 1.7]),
    fireKnock: pick('firesys', [0, 0.85, 0.93, 0.98]),
    solarMul: pick('solar', [0, 1, 1.8, 2.6]),
    gear: [...gear],
    reefer: up('reefer'),
    hazmat: up('hazmat'),
    luxury: up('luxury'),
    luxuryMul: pick('luxury', [1, 1.15, 1.25, 1.35]),
    firesys: up('firesys'),
    solar: up('solar'),
    foulRate: pick('antifoul', [1, 0.4, 0.25, 0.15]),
  };
}

export function fuelPriceFor(t) { return FUEL_PRICES[t.fuelType] || 0; }

// -------- runtime control/physics state (per voyage) --------
export function createNav(s, lat, lon, heading = 0) {
  return {
    lat, lon, heading, u: 0, v: 0, r: 0,
    rudder: 0, rudderCmd: 0,
    n: 0,             // actual shaft rpm fraction (-1..1)
    nCmd: 0,          // commanded rpm fraction (continuous levers)
    tele: TELE_STOP,  // telegraph index
    twinL: 0, twinR: 0,
    lateral: 0,       // bow thruster / pod lateral command (-1..1)
    startDelay: 0,
    gearShift: 0,
    sailSet: 0, sheet: 0.5,
    stroke: 0, stamina: 1,
    pressure: 0.9, stoke: 0.5, autoStoke: true, ventTimer: 0,
    reactor: 0.6,
    hybridMode: 'E',
    foiling: false,
    auxOn: false,      // sail+aux engine
    autopilot: false, apHeading: 0,
    route: null, routeIdx: 0,
    sog: 0, cog: 0,
    lastWarn: {},
    canal: null,
  };
}

// Compute per-step propulsion: returns { uTarget (m/s), thrustFrac, fuelPerH, yawExtra (deg/s), latSpeed (m/s) }
export function stepShip(s, nav, env, dt, ctx) {
  const st = shipStats(s), t = st.t, op = t.op;
  const Vmax = st.maxKn * KN;
  const kE = 1 - Math.exp(-dt / Math.max(0.5, engineTau(t)));
  const powerCap = ctx.powerCap ?? 1;
  const propCond = clamp(Math.sqrt(s.cond.propulsion / 100), 0, 1);
  let nAvail = powerCap * (s.cond.propulsion <= 0 ? 0 : (0.35 + 0.65 * propCond));
  const out = { uTarget: 0, fuelPerH: 0, yawThrust: 0, lat: 0, status: '' };
  const hasFuel = t.fuelType === 'none' || t.fuelType === 'nuclear' || s.fuel > 0;

  // wind relative
  const twa = Math.abs(angDiff(nav.heading, env.windFrom)); // 0 = head to wind
  let uEngine = 0, uSail = 0;

  const lever = (cmd) => { nav.n += (cmd - nav.n) * kE; };

  switch (op) {
    case 'oar': {
      const rate = clamp(nav.nCmd, -0.6, 1);
      const rowers = Math.max(1, s.crew);
      nav.stamina = clamp(nav.stamina - (rate * rate * 0.0022 / Math.sqrt(rowers)) * dt + (1 - Math.abs(rate)) * 0.0016 * dt, 0, 1);
      const eff = rate * (0.3 + 0.7 * nav.stamina);
      lever(eff);
      uEngine = Vmax * Math.sign(nav.n) * Math.sqrt(Math.abs(nav.n)) * (nav.n < 0 ? .6 : 1);
      if (nav.stamina < 0.15) out.status = 'Rowers exhausted — ease the pace';
      break;
    }
    case 'sail': case 'sailaux': {
      if (op === 'sailaux' && nav.auxOn && hasFuel) {
        lever(clamp(nav.nCmd, -0.5, 1) * nAvail);
        uEngine = Vmax * 0.75 * nav.n; // aux engine is smaller than hull speed
        out.fuelPerH = st.burn * (0.05 + 0.95 * Math.abs(nav.n) ** 3);
      } else { lever(0); }
      break;
    }
    case 'electric': {
      const cmd = s.battery > 0 ? clamp(nav.nCmd, -1, 1) * nAvail : 0;
      lever(cmd);
      uEngine = Vmax * nav.n;
      const kw = st.burn * (0.02 + 0.98 * Math.abs(nav.n) ** 3);
      s.battery = Math.max(0, s.battery - kw * dt / 3600);
      if (s.battery <= 0) out.status = 'Battery depleted!';
      break;
    }
    case 'hybrid': {
      let cmd = clamp(nav.nCmd, -1, 1) * nAvail;
      if (nav.hybridMode === 'E') {
        if (s.battery <= 0) cmd = 0;
        cmd = clamp(cmd, -0.45, 0.45);
        lever(cmd);
        const kw = st.burn * 9 * (0.02 + 0.98 * Math.abs(nav.n) ** 3); // battery kWh vs L/h ~ 9.7 kWh per L
        s.battery = Math.max(0, s.battery - kw * dt / 3600 * 0.1);
      } else {
        if (!hasFuel) cmd = 0;
        lever(cmd);
        out.fuelPerH = st.burn * (0.06 + 0.94 * Math.abs(nav.n) ** 3);
        s.battery = Math.min(st.battery, s.battery + st.battery * 0.08 * dt / 3600);
      }
      uEngine = Vmax * nav.n;
      break;
    }
    case 'twin': {
      const L = hasFuel ? clamp(nav.twinL, -1, 1) * nAvail : 0, R = hasFuel ? clamp(nav.twinR, -1, 1) * nAvail : 0;
      nav._nL = (nav._nL || 0) + (L - (nav._nL || 0)) * kE;
      nav._nR = (nav._nR || 0) + (R - (nav._nR || 0)) * kE;
      nav.n = (nav._nL + nav._nR) / 2;
      uEngine = Vmax * nav.n * (nav.n < 0 ? .55 : 1);
      out.yawThrust = (nav._nL - nav._nR) * 0.45 * t.turn;
      out.fuelPerH = st.burn * 0.5 * (0.1 + 0.9 * Math.abs(nav._nL) ** 3) + st.burn * 0.5 * (0.1 + 0.9 * Math.abs(nav._nR) ** 3);
      break;
    }
    case 'inboard': {
      let cmd = hasFuel ? clamp(nav.nCmd, -1, 1) * nAvail : 0;
      // gearbox: must pass through neutral
      if (Math.sign(cmd) !== Math.sign(nav.n) && Math.abs(nav.n) > 0.12 && cmd !== 0) {
        nav.gearShift += dt;
        if (nav.gearShift > 0.5 && Math.abs(nav.n) > 0.35) { s.cond.propulsion = Math.max(0, s.cond.propulsion - 0.4 * dt); out.status = 'Gearbox grinding! Throttle back to neutral before shifting.'; }
        cmd = 0;
      } else nav.gearShift = 0;
      lever(cmd);
      uEngine = Vmax * nav.n * (nav.n < 0 ? .5 : 1);
      if (nav.n < -0.05 && Math.abs(nav.u) < 1.5) out.yawThrust = -0.12 * t.turn; // prop walk to port
      out.fuelPerH = st.burn * (0.06 + 0.94 * Math.abs(nav.n) ** 3);
      break;
    }
    case 'outboard': case 'jet': case 'turbine': {
      const cmd = hasFuel ? clamp(nav.nCmd, op === 'outboard' ? -0.6 : -0.4, 1) * nAvail : 0;
      lever(cmd);
      uEngine = Vmax * nav.n * (nav.n < 0 ? .5 : 1);
      out.fuelPerH = st.burn * (0.05 + 0.95 * Math.abs(nav.n) ** 3) * (op === 'turbine' ? 1.1 : 1);
      break;
    }
    case 'hydrofoil': {
      const cmd = hasFuel ? clamp(nav.nCmd, -0.4, 1) * nAvail : 0;
      lever(cmd);
      if (!nav.foiling && nav.u > t.foilKn * KN && nav.n > 0.55) nav.foiling = true;
      if (nav.foiling && nav.u < t.foilKn * KN * 0.82) nav.foiling = false;
      uEngine = Vmax * nav.n * (nav.foiling ? 1 : 0.62);
      out.fuelPerH = st.burn * (0.05 + 0.95 * Math.abs(nav.n) ** 3) * (nav.foiling ? 0.85 : 1.1);
      if (nav.foiling && env.hs > st.hs * 0.8) out.foilRisk = (env.hs / st.hs - 0.8) * 2;
      break;
    }
    case 'pod': case 'asd': {
      const cmd = hasFuel ? clamp(nav.nCmd, -0.8, 1) * nAvail : 0;
      lever(cmd);
      uEngine = Vmax * nav.n * (nav.n < 0 ? .7 : 1);
      out.fuelPerH = st.burn * (0.08 + 0.92 * Math.abs(nav.n) ** 3);
      out.yawThrust = nav.rudder * t.turn * (op === 'asd' ? 0.9 : 0.5) * Math.min(1, 0.25 + Math.abs(nav.n) * 1.5);
      break;
    }
    case 'telegraph': case 'lng': case 'nuclear': case 'steam': case 'paddle': {
      let cmd = nav.holdKn && nav.holdCmd != null ? nav.holdCmd : TELE[nav.tele].v;
      // engine must stop & restart to reverse (air start)
      if (cmd !== 0 && Math.sign(cmd) !== Math.sign(nav.n) && Math.abs(nav.n) > 0.04) { nav.startDelay = op === 'telegraph' || op === 'lng' ? 25 : 12; cmd = 0; out.status = 'Engine stopping before reversal…'; }
      else if (nav.startDelay > 0) { nav.startDelay -= dt; cmd = 0; out.status = 'Starting engine (compressed air)…'; }
      if (!hasFuel) cmd = 0;
      if (op === 'nuclear') {
        const want = Math.max(0.15, Math.abs(cmd));
        if (!ctx.scram) nav.reactor += clamp(want - nav.reactor, -0.004 * dt, 0.0015 * dt); else nav.reactor = Math.max(0, nav.reactor - 0.05 * dt);
        cmd = clamp(cmd, -nav.reactor, nav.reactor);
        if (ctx.scram) { cmd = 0; out.status = 'REACTOR SCRAM — no propulsion'; }
      }
      if (op === 'steam' || op === 'paddle') {
        if (nav.autoStoke) {
          const demand = 0.05 + Math.abs(cmd) ** 1.5;
          nav.stoke += clamp(demand * 1.05 + (0.95 - nav.pressure) * 2 - nav.stoke, -0.02 * dt, 0.02 * dt);
          nav.stoke = clamp(nav.stoke, 0, 1);
        }
        const steamUse = 0.05 + Math.abs(nav.n) ** 1.5;
        nav.pressure += (nav.stoke * 1.0 - steamUse) * dt / 240;
        if (nav.pressure > 1.18) { nav.ventTimer += dt; nav.pressure = 1.18 + (nav.pressure - 1.18) * (s.cond.pumps > 30 ? .2 : .9); out.status = 'Safety valves lifting — reduce stoking!'; out.overpressure = nav.pressure; }
        nav.pressure = clamp(nav.pressure, 0, 1.45);
        const avail = clamp(nav.pressure / 0.85, 0, 1);
        cmd = clamp(cmd, -avail, avail);
        out.fuelPerH = st.burn * (0.04 + nav.stoke) * (nav.autoStoke ? 1.12 : 1);
        if (nav.pressure < 0.5) out.status = 'Low steam pressure — stoke the boilers!';
      } else if (op !== 'nuclear') {
        out.fuelPerH = st.burn * (0.03 + 0.97 * Math.abs(nav.n) ** 3);
      }
      lever(cmd * nAvail);
      uEngine = Vmax * nav.n * (nav.n < 0 ? .55 : 1);
      if (op === 'paddle') uEngine *= 1 - Math.min(0.5, env.hs / 4);
      break;
    }
  }

  // Sails (pure and auxiliary)
  if (t.sail > 0) {
    const polar = twa < 38 ? 0 : twa < 50 ? (twa - 38) / 12 * 0.55 : twa < 95 ? 0.55 + (twa - 50) / 45 * 0.4 : twa < 140 ? 0.95 - (twa - 95) / 45 * 0.1 : 0.85 - (twa - 140) / 40 * 0.22;
    const ideal = clamp((twa - 30) / 150, 0.05, 1);
    if (st.autoTrim) nav.sheet += (ideal - nav.sheet) * Math.min(1, dt * 0.5);
    const trimEff = clamp(1 - 3 * (nav.sheet - ideal) ** 2, 0, 1);
    const windF = clamp(Math.pow(env.windSpeed / 8, 0.75), 0, 1.35);
    const rig = clamp(Math.sqrt(s.cond.propulsion / 100), 0, 1) * (ctx.sailCap ?? 1);
    uSail = Vmax * polar * trimEff * windF * nav.sailSet * st.sailPower * rig;
    // overpowered: too much sail for wind
    const safeSet = clamp(1.4 - env.windSpeed / 16, 0.15, 1);
    if (nav.sailSet > safeSet + 0.05 && env.windSpeed > 10) { out.overcanvas = (nav.sailSet - safeSet); out.status = out.status || 'Overpowered! Reef the sails.'; }
    out.heel = clamp(nav.sailSet * windF * Math.sin(Math.min(twa, 100) * DEG) * 22 / st.t.roll * (t.cls === 'catamaran' ? 0.2 : 1), 0, 45);
    nav.trimEff = trimEff; nav.idealSheet = ideal; nav.polar = polar;
  }

  // combine propulsion
  let uT = Math.sign(uEngine + uSail) * Math.sqrt(uEngine * uEngine + uSail * uSail * Math.sign(uSail));
  if (uEngine < 0 && uSail > 0) uT = uEngine + uSail;
  // resistances
  const hullDrag = 1 - s.fouling * 0.22 - Math.max(0, (60 - s.cond.hull) / 60) * 0.2;
  const floodDrag = 1 - clamp(s.flooding / st.reserve, 0, 1) * 0.5;
  const waveDrag = 1 - clamp(env.hs / Math.max(0.3, st.hs), 0, 1.5) * 0.22 * (0.5 + 0.5 * Math.cos(angDiff(nav.heading, env.waveFrom) * DEG));
  const load = 1 - (ctx.loadFrac || 0) * 0.06;
  uT *= hullDrag * floodDrag * Math.max(0.3, waveDrag) * load;
  out.uTarget = uT;
  return out;
}

export function engineTau(t) {
  switch (t.op) {
    case 'outboard': case 'jet': return 1.2;
    case 'turbine': return 4;
    case 'electric': return 0.8;
    case 'oar': return 2;
    case 'inboard': case 'twin': return t.len > 40 ? 12 : 2.5;
    case 'pod': case 'asd': return t.len > 100 ? 25 : 6;
    case 'hybrid': return 15;
    case 'hydrofoil': return 4;
    case 'telegraph': case 'lng': return 45 + t.len * 0.1;
    case 'steam': case 'paddle': return 30;
    case 'nuclear': return 40;
    default: return 5;
  }
}

// Integrate motion. Returns the previous position so caller can revert on grounding.
export function integrateMotion(s, nav, prop, env, dt, ctx) {
  const st = shipStats(s), t = st.t;
  const Vmax = st.maxKn * KN;
  // speed through water
  const tauU = t.tau * (1 + (ctx.loadFrac || 0) * 0.5);
  nav.u += (prop.uTarget - nav.u) * (1 - Math.exp(-dt / tauU));
  // rudder servo
  const steerOK = !ctx.steerLock && s.cond.steering > 0;
  const rRate = (t.len > 100 ? 0.08 : t.len > 30 ? 0.25 : 1.2) * t.rudderRate * (s.cond.steering < 40 ? 0.5 : 1);
  if (steerOK) nav.rudder += clamp(nav.rudderCmd - nav.rudder, -rRate * dt, rRate * dt);
  const speedF = clamp(Math.abs(nav.u) / (Vmax * 0.45), 0, 1);
  let turnMax = t.turn * (0.5 + 0.5 * Math.sqrt(s.cond.steering / 100));
  let rT;
  if (t.op === 'jet' || t.op === 'turbine') {
    rT = nav.rudder * turnMax * clamp(Math.abs(nav.n) * 1.6, 0, 1) * (0.3 + 0.7 * speedF) * Math.sign(nav.u || 1);
  } else {
    // rudder effectiveness: flow from speed plus prop-wash
    const wash = t.op === 'oar' ? 0.5 : Math.abs(nav.n) * 0.45;
    rT = nav.rudder * turnMax * Math.max(speedF ** 0.8, wash) * Math.sign(nav.u >= -0.1 ? 1 : -1);
  }
  rT += prop.yawThrust || 0;
  if (ctx.steerLock != null && ctx.steerLock !== false) rT = ctx.steerLock * turnMax * speedF;
  // wind weathervaning for sailboats when sails luffing
  const tauR = Math.max(0.6, t.tau * 0.18);
  nav.r += (rT - nav.r) * (1 - Math.exp(-dt / tauR));

  // lateral (thrusters + leeway)
  let latT = 0;
  if (st.thruster && Math.abs(nav.u) < Vmax * 0.35) latT = nav.lateral * (t.op === 'asd' ? 1.2 : 0.6) * Math.min(1.5, 0.4 + 6 / Math.sqrt(t.len));
  const windRelX = Math.sin(angDiff(nav.heading, env.windFrom + 180) * DEG); // wind pushing to starboard = +
  latT += windRelX * env.windSpeed * 0.012 * (t.sail ? nav.sailSet * 2 : 1) * (t.cat === 'Passenger' && t.len > 150 ? 2 : 1);
  nav.v += (latT - nav.v) * (1 - Math.exp(-dt / Math.max(1, t.tau * 0.5)));

  // heading
  nav.heading = wrap360(nav.heading + nav.r * dt);

  // ground velocity = water velocity + current
  const h = nav.heading * DEG;
  const ve = Math.sin(h) * nav.u + Math.cos(h) * nav.v + env.curU;
  const vn = Math.cos(h) * nav.u - Math.sin(h) * nav.v + env.curV;
  nav.sog = Math.hypot(ve, vn);
  nav.cog = wrap360(Math.atan2(ve, vn) / DEG);
  const prev = [nav.lat, nav.lon];
  nav.lat += vn * dt / 111320;
  nav.lon = wrapLon(nav.lon + ve * dt / (111320 * Math.max(0.05, Math.cos(nav.lat * DEG))));
  nav.lat = clamp(nav.lat, -79, 85);
  nav._de = ve * dt; nav._dn = vn * dt; // meters moved (for wave phase origin)
  return prev;
}

// Autopilot: hold heading or follow route waypoints. Returns true if arrived at route end.
export function runAutopilot(s, nav, dt, bearingTo, distTo) {
  if (!nav.autopilot) return false;
  const st = shipStats(s), t = st.t;
  let target = nav.apHeading;
  if (nav.route && nav.route.pts) {
    const pts = nav.route.pts;
    while (nav.routeIdx < pts.length - 1) {
      const p = pts[nav.routeIdx];
      const d = distTo(nav.lat, nav.lon, p[0], p[1]);
      const lim = Math.max(0.4, t.len / 1000 * 8, nav.sog * Math.min(dt, 600) / 1000 * 1.2);
      if (d < lim) nav.routeIdx++; else break;
    }
    const p = pts[nav.routeIdx];
    target = bearingTo(nav.lat, nav.lon, p[0], p[1]);
    nav.apHeading = target;
    if (nav.routeIdx >= pts.length - 1 && distTo(nav.lat, nav.lon, p[0], p[1]) < Math.max(0.6, t.len / 1000 * 10, nav.sog * Math.min(dt, 600) / 1000)) return true;
  }
  const err = angDiff(nav.heading, target);
  if (dt > 1.5) {
    // kinematic heading change at high time compression (stable)
    const maxTurn = t.turn * 0.6 * dt;
    nav.heading = wrap360(nav.heading + clamp(err, -maxTurn, maxTurn));
    nav.rudderCmd = clamp(err / 20, -1, 1); nav.r = 0;
  } else {
    // PD controller
    nav.rudderCmd = clamp(err / 25 - nav.r * (t.tau * 0.12) / Math.max(1, t.turn) * 2, -1, 1);
  }
  return false;
}

export function cargoLoadFrac(s) {
  const t = shipType(s);
  const tons = s.cargo.reduce((a, c) => a + c.tons, 0);
  return t.cargo > 0 ? clamp(tons / t.cargo, 0, 1) : 0;
}
export function paxCount(s) { return s.pax.reduce((a, p) => a + p.count, 0); }
export function fishKg(s) { return Object.values(s.fish).reduce((a, b) => a + b, 0); }
export function cargoTons(s) { return s.cargo.reduce((a, c) => a + c.tons, 0); }

export function shipValue(s) {
  const t = shipType(s);
  const avgCond = Object.values(s.cond).reduce((a, b) => a + b, 0) / 7;
  const upVal = s.upgrades.reduce((a, id) => a + 0.03 * upLevel(s, id), 0);
  return Math.round(t.price * (0.55 + 0.35 * avgCond / 100 - s.fouling * 0.05 + upVal) / 10) * 10;
}
export { TRAITS };
