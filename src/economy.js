// Missions, market prices, fish markets, crew wages.
import { PORTS, PORT_BY_ID } from './data/ports.js';
import { LANDMARKS, SPECIES, FISHING_GROUNDS } from './data/geo.js';
import { SUPPLIES, FUEL_PRICES } from './data/items.js';
import { BOATS } from './data/boats.js';
import { distKm, mulberry32, pick, clamp } from './util.js';

const dayIndex = t => Math.floor(t / 86400);
function portRng(portId, t, salt = 0) {
  let h = 2166136261; for (const ch of portId) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return mulberry32((h ^ (dayIndex(t) * 7919) ^ salt) >>> 0);
}
export function portPriceMult(portId, t, salt = 1) { const p = PORT_BY_ID[portId]; const r = portRng(portId, t, salt); return (p.size === 3 ? 0.9 : p.size === 2 ? 1.0 : 1.15) * (0.9 + r() * 0.22); }
export function supplyPrice(portId, t, id) { const it = SUPPLIES.find(s => s.id === id); return Math.round(it.price * portPriceMult(portId, t, 11) * 100) / 100; }
export function fuelPrice(portId, t, type) { return Math.round((FUEL_PRICES[type] || 0) * portPriceMult(portId, t, 23) * 1000) / 1000; }
export function fishPrice(portId, t, sp) {
  const r = portRng(portId, t, sp.length * 31);
  return Math.round(SPECIES[sp].price * (0.75 + r() * 0.6) * 100) / 100;
}
export function crewWagePerDay(n) { return Math.round(160 * Math.pow(n, 0.88)); }
export function dockFee(t) { return Math.round(15 + t.gt * 0.04 + t.len * 2); }

const CARGO_TYPES = [
  { id: 'general', name: 'General cargo', mult: 1.0 },
  { id: 'containers', name: 'Containers', mult: 1.05 },
  { id: 'bulk', name: 'Bulk grain', mult: 0.6 },
  { id: 'ore', name: 'Iron ore', mult: 0.5 },
  { id: 'coal', name: 'Coal', mult: 0.55 },
  { id: 'crude', name: 'Crude oil', mult: 0.7, tanker: true },
  { id: 'lngc', name: 'Liquefied natural gas', mult: 1.1, lng: true },
  { id: 'cars', name: 'New cars', mult: 1.3, roro: true },
  { id: 'fruit', name: 'Fresh fruit', mult: 1.4, perishable: true },
  { id: 'seafood', name: 'Frozen seafood', mult: 1.5, perishable: true },
  { id: 'chemicals', name: 'Industrial chemicals', mult: 1.9, hazardous: true },
  { id: 'medical', name: 'Medical supplies', mult: 2.5 },
  { id: 'mail', name: 'Mail & parcels', mult: 2.2 },
  { id: 'machinery', name: 'Machinery', mult: 1.2 },
  { id: 'timber', name: 'Timber', mult: 0.8 },
];
export const CARGO_BY_ID = Object.fromEntries(CARGO_TYPES.map(c => [c.id, c]));

// size tiers to make sure every class of ship has work
const TIERS = [
  { id: 'tiny', pax: [1, 6], tons: [0.05, 0.4], km: [15, 300], w: 3 },
  { id: 'small', pax: [6, 40], tons: [0.5, 8], km: [40, 900], w: 3 },
  { id: 'medium', pax: [40, 600], tons: [10, 3000], km: [100, 3000], w: 3 },
  { id: 'large', pax: [600, 3000], tons: [3000, 40000], km: [400, 12000], w: 2 },
  { id: 'huge', pax: [2000, 6500], tons: [40000, 300000], km: [1500, 20000], w: 2 },
];

let missionSeq = 1;
export function generateMissions(portId, t, rep = 0) {
  const port = PORT_BY_ID[portId];
  const rng = portRng(portId, t, 99);
  const out = [];
  const n = 6 + port.size * 4;
  const others = PORTS.filter(p => p.id !== portId).map(p => ({ p, d: distKm(port.lat, port.lon, p.lat, p.lon) }));
  for (let i = 0; i < n; i++) {
    const tier = weighted(TIERS, rng);
    const typeRoll = rng();
    const seedId = `${portId}-${dayIndex(t)}-${i}`;
    if (typeRoll < 0.12 && (tier.id === 'tiny' || tier.id === 'small')) {
      // sightseeing / pleasure charter to a nearby landmark & back
      const lms = LANDMARKS.map(l => ({ l, d: distKm(port.lat, port.lon, l.lat, l.lon) })).filter(x => x.d < 600).sort((a, b) => a.d - b.d);
      if (lms.length) {
        const { l, d } = lms[Math.floor(rng() * Math.min(3, lms.length))];
        const pax = Math.round(tier.pax[0] + rng() * (tier.pax[1] - tier.pax[0]));
        out.push({ id: seedId, type: 'charter', title: `Sightseeing charter: ${l.name}`, from: portId, to: portId, landmark: l.name, lmLat: l.lat, lmLon: l.lon, pax, reward: Math.round(250 + pax * 90 + d * 6), deadline: t + 86400 * (1 + d / 250), visited: false, desc: `Take ${pax} guest${pax > 1 ? 's' : ''} out to see ${l.name} and bring them back to ${port.name}.` });
        continue;
      }
    }
    if (typeRoll < 0.22) {
      // fishing contract
      const g = FISHING_GROUNDS.map(g => ({ g, d: distKm(port.lat, port.lon, g.lat, g.lon) })).sort((a, b) => a.d - b.d)[Math.floor(rng() * 3)];
      const sp = pick(Object.keys(g.g.species), rng);
      const kgBase = { tiny: 80, small: 600, medium: 8000, large: 80000, huge: 600000 }[tier.id];
      const kg = Math.round(kgBase * (0.5 + rng()));
      out.push({ id: seedId, type: 'fish', title: `Fish order: ${SPECIES[sp].name}`, from: portId, to: portId, species: sp, kg, reward: Math.round(kg * SPECIES[sp].price * 1.6 + 300), deadline: t + 86400 * (4 + g.d / 300), desc: `A local processor needs ${fmtKg(kg)} of ${SPECIES[sp].name}. Nearest ground: ${g.g.name}. Deliver here.` });
      continue;
    }
    // transport destination within tier distance band
    const band = others.filter(o => o.d >= tier.km[0] && o.d <= tier.km[1]);
    const pool = band.length ? band : others.sort((a, b) => a.d - b.d).slice(0, 5);
    const { p: dest, d } = pool[Math.floor(rng() * pool.length)];
    const seaKm = d * 1.3;
    const isPax = rng() < 0.42;
    if (isPax) {
      const pax = Math.round(tier.pax[0] + rng() * (tier.pax[1] - tier.pax[0]));
      const cruise = pax >= 400 && rng() < 0.6;
      const perPax = cruise ? 30 + seaKm * 0.22 : 14 + seaKm * 0.07;
      const reward = Math.round(pax * perPax + 150 + seaKm * (pax < 20 ? 3 : 0.5));
      out.push({ id: seedId, type: 'pax', cruise, title: `${cruise ? 'Cruise' : 'Passengers'} to ${dest.name}`, from: portId, to: dest.id, pax, reward, deadline: t + estHours(seaKm, tier) * 3600 * 1.9 + 43200, desc: `${cruise ? 'Cruise holiday' : 'Transport'} for ${fmtNum(pax)} passenger${pax > 1 ? 's' : ''} to ${dest.name}, ${dest.country} (~${fmtNum(seaKm / 1.852)} nm). Comfort matters: rough rides and incidents reduce the fare.` });
    } else {
      let ct = pick(CARGO_TYPES, rng);
      if (tier.id === 'tiny' && !['medical', 'mail', 'machinery', 'fruit'].includes(ct.id)) ct = CARGO_BY_ID[pick(['medical', 'mail', 'machinery', 'fruit'], rng)];
      if ((ct.tanker || ct.lng || ct.roro) && !['large', 'huge'].includes(tier.id)) ct = CARGO_BY_ID.general;
      const tons = Math.round((tier.tons[0] + rng() * (tier.tons[1] - tier.tons[0])) * 10) / 10;
      const urgent = rng() < 0.15;
      const reward = Math.round((tons * (3.5 + seaKm * 0.011) * ct.mult + 300 + seaKm * 1.1) * (urgent ? 1.5 : 1));
      out.push({ id: seedId, type: 'cargo', title: `${urgent ? 'URGENT: ' : ''}${ct.name} to ${dest.name}`, from: portId, to: dest.id, cargoType: ct.id, tons, reward, urgent,
        perishable: !!ct.perishable, hazardous: !!ct.hazardous, tanker: !!ct.tanker, lng: !!ct.lng, roro: !!ct.roro,
        deadline: t + estHours(seaKm, tier) * 3600 * (urgent ? 1.35 : 2) + 43200, desc: `${fmtNum(tons, tons < 10 ? 1 : 0)} t of ${ct.name.toLowerCase()} to ${dest.name}, ${dest.country} (~${fmtNum(seaKm / 1.852)} nm).${ct.perishable ? ' Requires refrigerated holds.' : ''}${ct.hazardous ? ' Requires dangerous-goods certification.' : ''}` });
    }
  }
  return out;
}
function estHours(km, tier) { const kn = { tiny: 18, small: 14, medium: 13, large: 16, huge: 18 }[tier.id]; return km / (kn * 1.852); }
function weighted(arr, r) { const tot = arr.reduce((a, b) => a + b.w, 0); let x = r() * tot; for (const a of arr) { if ((x -= a.w) <= 0) return a; } return arr[0]; }
export function fmtNum(v, d = 0) { return Number(v).toLocaleString('en-US', { maximumFractionDigits: d }); }
export function fmtKg(kg) { return kg >= 1000 ? fmtNum(kg / 1000, 1) + ' t' : fmtNum(kg) + ' kg'; }

// can ship accept mission? returns null or reason
export function missionBlocker(m, s, st, used) {
  const t = st.t;
  if (m.type === 'pax' || m.type === 'charter') {
    if (t.pax <= 0) return 'No passenger accommodation';
    if (used.pax + m.pax > t.pax) return `Needs ${m.pax} berths (${t.pax - used.pax} free)`;
  }
  if (m.type === 'cargo') {
    if (t.cargo <= 0) return 'No cargo capacity';
    if (used.tons + m.tons > t.cargo) return `Needs ${fmtNum(m.tons, 1)} t (${fmtNum(Math.max(0, t.cargo - used.tons), 1)} t free)`;
    if (m.perishable && !st.reefer) return 'Needs refrigerated holds';
    if (m.hazardous && !st.hazmat) return 'Needs dangerous-goods certification';
    if (m.tanker && t.cls !== 'tanker') return 'Requires an oil tanker';
    if (m.lng && t.cls !== 'lng') return 'Requires an LNG carrier';
    if (m.roro && t.cls !== 'roro' && t.cls !== 'ferry') return 'Requires a ro-ro vessel';
    if (!m.tanker && !m.lng && (t.cls === 'tanker' || t.cls === 'lng')) return 'Tankers carry only liquid cargo';
  }
  if (m.type === 'fish') {
    const sp = SPECIES[m.species];
    if (!st.gear.some(g => sp.gear.includes(g))) return `Needs fishing gear: ${sp.gear.join(' / ')}`;
  }
  return null;
}

// Fishing: expected kg/hour for a gear at a location
export const GEAR = {
  rod: { name: 'Rod & reel', maxKn: 2.5, troll: 7, base: 6, bait: 0.5 },
  trawl: { name: 'Trawl net', minKn: 1.8, maxKn: 5.5, base: 450, bait: 0 },
  longline: { name: 'Longline', maxKn: 8, base: 140, bait: 6 },
  pots: { name: 'Pots', maxKn: 3, base: 70, bait: 3 },
  seine: { name: 'Purse seine', maxKn: 3, base: 2600, bait: 0, minCrew: 5 },
};
export function catchRates(gear, ground, openOcean, st) {
  const species = {};
  const src = ground ? ground.ground.species : openOcean;
  const w = ground ? ground.w : 0.35;
  for (const sp in src) { if (SPECIES[sp].gear.includes(gear)) species[sp] = src[sp] * w; }
  const scale = gear === 'rod' ? 1 : clamp(st.t.fishHold / 20000, 0.04, 30);
  const total = Object.values(species).reduce((a, b) => a + b, 0);
  return { species, kgPerHour: GEAR[gear].base * scale * total * st.sonarMul * (st.gearMul ? st.gearMul(gear) : 1) };
}

export function shipsForSale(portId, t) {
  const p = PORT_BY_ID[portId];
  const r = portRng(portId, t - (t % (86400 * 3)), 7);
  const maxLen = p.size === 3 ? 1000 : p.size === 2 ? 160 : 45;
  const pool = BOATS.filter(b => b.len <= maxLen);
  const n = p.size === 3 ? 60 : p.size === 2 ? 40 : 22;
  const pickd = new Set();
  // always offer a few cheap boats
  const cheap = pool.filter(b => b.price < 30000);
  for (let i = 0; i < 6; i++) pickd.add(cheap[Math.floor(r() * cheap.length)].id);
  while (pickd.size < Math.min(n, pool.length)) pickd.add(pool[Math.floor(r() * pool.length)].id);
  return [...pickd].map(id => {
    const b = BOATS.find(x => x.id === id);
    const used = r() < 0.45;
    const age = used ? Math.round(2 + r() * 25) : 0;
    const condition = used ? Math.round(55 + r() * 40) : 100;
    const price = Math.round(b.price * (used ? (0.35 + condition / 100 * 0.45) : 1) * (0.95 + r() * 0.1) / 10) * 10;
    return { offerId: portId + '_' + id + '_' + age, typeId: id, used, age, condition, price };
  });
}
