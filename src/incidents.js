// Real-life shipboard problems. Each definition provides a spawn rate (per hour), the effect on
// the ship per severity (1 minor … 4 critical) and the ways the captain or crew can deal with it.
import { shipStats, paxCount, fishKg } from './ship.js';

const SEV = ['', 'Minor', 'Moderate', 'Severe', 'CRITICAL'];
export const sevName = s => SEV[s];
const powered = t => !['oar', 'sail'].includes(t.op) || false;
const hasProp = t => !['oar', 'sail', 'jet', 'turbine'].includes(t.op);
const fuelled = t => ['diesel', 'petrol', 'lng'].includes(t.fuelType);
const wearF = (s, c) => 1 + (100 - s.cond[c]) / 22;
const svcF = s => 1 + Math.max(0, s.sinceService - 250) / 200;

// option kinds: crew (timed job), self (captain mini-game), item (use supply), cg (coastguard), cond (requires a manoeuvre)
export const INCIDENTS = {
  overheat: {
    name: 'Engine overheating', comp: 'propulsion', icon: '🌡️', cg: 'panpan',
    desc: 'The raw-water impeller has failed and coolant temperature is climbing. Keep running hard and the engine will seize.',
    rate: (c) => powered(c.t) && fuelled(c.t) && Math.abs(c.nav.n) > 0.2 ? (1 / 260) * wearF(c.s, 'propulsion') * svcF(c.s) * (c.s.lube < c.st.lubeCap * 0.2 ? 5 : 1) * Math.abs(c.nav.n) : 0,
    effects: sev => ({ powerCap: [1, .6, .35, 0, 0][sev], dmg: { propulsion: [0, 0, .5, 3, 8][sev] } }),
    esc: .25,
    options: [
      { id: 'crew', kind: 'crew', label: 'Engineer: replace the impeller', needs: { spares: 1 }, hours: .75, chance: .85 },
      { id: 'self', kind: 'self', label: 'Do it yourself (mini-game)', needs: { spares: 1 }, game: 'sequence' },
      { id: 'tow', kind: 'cg', label: 'Request a tow', cg: 'tow' },
    ],
  },
  fuelfilter: {
    name: 'Clogged fuel filter', comp: 'propulsion', icon: '⛽', cg: null,
    desc: 'Sediment stirred up from the tank has clogged the primary fuel filter. The engine is starving and surging.',
    rate: c => fuelled(c.t) && Math.abs(c.nav.n) > 0.05 ? (1 / 320) * svcF(c.s) * (1 + c.env.hs / 3) : 0,
    effects: sev => ({ powerCap: [1, .55, .25, 0, 0][sev] }),
    esc: .15,
    options: [
      { id: 'crew', kind: 'crew', label: 'Change filter & bleed the fuel system', needs: { spares: 1 }, hours: .5, chance: .9 },
      { id: 'self', kind: 'self', label: 'Do it yourself (mini-game)', needs: { spares: 1 }, game: 'timing' },
    ],
  },
  waterfuel: {
    name: 'Water in fuel', comp: 'propulsion', icon: '💧', cg: null,
    desc: 'Contaminated fuel from the last bunkering — the water separator bowl is full.',
    rate: c => fuelled(c.t) && Math.abs(c.nav.n) > 0.05 ? 1 / 1100 : 0,
    effects: sev => ({ powerCap: [1, .6, .3, 0, 0][sev] }),
    esc: .1,
    options: [
      { id: 'crew', kind: 'crew', label: 'Drain separators & polish fuel', hours: 1.2, chance: .8 },
      { id: 'self', kind: 'self', label: 'Drain it yourself (mini-game)', game: 'timing' },
    ],
  },
  propfoul: {
    name: 'Fouled propeller', comp: 'propulsion', icon: '🪢', cg: 'panpan',
    desc: 'A drifting fishing net / mooring line has wrapped around the propeller shaft. Heavy vibration!',
    rate: c => hasProp(c.t) && Math.abs(c.nav.n) > 0.05 ? (1 / 650) * (c.nearCoast ? 3 : 1) : 0,
    effects: sev => ({ powerCap: [1, .35, .12, 0, 0][sev], dmg: { propulsion: [0, .2, .6, 1.5, 3][sev] } }),
    esc: .08,
    options: [
      { id: 'crew', kind: 'crew', label: 'Send a diver to cut it free (stop the ship first)', hours: 1, chance: .75, cond: 'stopped' },
      { id: 'self', kind: 'self', label: 'Dive yourself (mini-game, stop first)', game: 'hold', cond: 'stopped' },
      { id: 'tow', kind: 'cg', label: 'Request a tow', cg: 'tow' },
    ],
  },
  leak: {
    name: 'Hull leak', comp: 'hull', icon: '🌊', cg: 'mayday',
    desc: 'Water is entering the hull — a failed stern gland / sprung plank / cracked weld. Bilge pumps are running.',
    rate: c => (1 / 1600) * Math.pow(wearF(c.s, 'hull'), 1.6) * (1 + c.env.hs / c.st.hs),
    effects: sev => ({ flood: [0, .04, .14, .45, 1.3][sev] }),
    esc: .12,
    options: [
      { id: 'crew', kind: 'crew', label: 'Damage control party: patch & shore the leak', needs: { dckit: 1 }, hours: 1, chance: .8 },
      { id: 'self', kind: 'self', label: 'Patch it yourself (mini-game)', needs: { dckit: 1 }, game: 'sequence' },
      { id: 'pumps', kind: 'cg', label: 'Request emergency pumps (Coastguard)', cg: 'pumps' },
      { id: 'rescue', kind: 'cg', label: 'MAYDAY — request rescue', cg: 'rescue', minSev: 3 },
    ],
  },
  fire: {
    name: 'Engine-room fire', comp: 'propulsion', icon: '🔥', cg: 'mayday',
    desc: 'Fuel spray on a hot exhaust manifold has ignited. Smoke is pouring out of the engine room!',
    rate: c => powered(c.t) && c.t.op !== 'nuclear' ? (1 / 2600) * wearF(c.s, 'electrical') * (c.active.overheat ? 8 : 1) : 0,
    effects: sev => ({ powerCap: [1, .7, .2, 0, 0][sev], dmg: { propulsion: [0, 2, 6, 14, 28][sev], electrical: [0, 1, 4, 10, 22][sev], superstructure: [0, .5, 3, 8, 20][sev], hull: [0, 0, .5, 3, 9][sev] } }),
    esc: .9,
    options: [
      { id: 'ext', kind: 'item', label: 'Use a fire extinguisher', needs: { extinguisher: 1 }, chance: [0, .8, .5, .2, .05] },
      { id: 'crew', kind: 'crew', label: 'Fire party: close vents, fight with hoses', hours: .25, chance: .7, minCrew: 2 },
      { id: 'cg', kind: 'cg', label: 'MAYDAY — fire-fighting assistance', cg: 'firefight' },
      { id: 'abandon', kind: 'cg', label: 'ABANDON SHIP — request rescue', cg: 'rescue', minSev: 3 },
    ],
  },
  galleyfire: {
    name: 'Galley fire', comp: 'superstructure', icon: '🍳', cg: 'panpan',
    desc: 'A deep-fat fryer in the galley caught fire and the flames are spreading into the ducting.',
    rate: c => (c.pax + c.s.crew) > 20 ? 1 / 3500 : 0,
    effects: sev => ({ dmg: { superstructure: [0, 1, 4, 10, 20][sev], electrical: [0, 0, 1, 4, 10][sev] }, paxDrain: [0, 3, 8, 15, 30][sev] }),
    esc: .7,
    options: [
      { id: 'ext', kind: 'item', label: 'Use a fire extinguisher', needs: { extinguisher: 1 }, chance: [0, .9, .6, .25, .05] },
      { id: 'crew', kind: 'crew', label: 'Fire party with hoses', hours: .25, chance: .8, minCrew: 2 },
      { id: 'cg', kind: 'cg', label: 'Request fire-fighting assistance', cg: 'firefight' },
    ],
  },
  blackout: {
    name: 'Electrical blackout', comp: 'electrical', icon: '⚡', cg: null,
    desc: 'The main switchboard tripped. Autopilot, navigation lights, electric bilge pumps and radio are dead.',
    rate: c => c.t.len > 4 && c.t.op !== 'oar' ? (1 / 800) * wearF(c.s, 'electrical') * (1 + (c.env.rain > .5 ? 1 : 0)) : 0,
    effects: () => ({ elecOff: true }),
    esc: .05,
    options: [
      { id: 'crew', kind: 'crew', label: 'Reset breakers & repair the alternator', needs: { spares: 1 }, hours: .6, chance: .85 },
      { id: 'self', kind: 'self', label: 'Trace the fault yourself (mini-game)', game: 'sequence' },
    ],
  },
  steering: {
    name: 'Steering failure', comp: 'steering', icon: '🛞', cg: 'panpan',
    desc: 'A hydraulic hose burst — the rudder is jammed off-centre and the helm does nothing!',
    rate: c => (1 / 1300) * wearF(c.s, 'steering'),
    effects: (sev, inc) => ({ steerLock: inc.lock ?? 0.3 }),
    init: inc => { inc.lock = (Math.random() < .5 ? -1 : 1) * (0.2 + Math.random() * 0.5); },
    esc: 0,
    options: [
      { id: 'crew', kind: 'crew', label: 'Rig the emergency tiller & bleed the hydraulics', needs: { spares: 1 }, hours: .7, chance: .85 },
      { id: 'self', kind: 'self', label: 'Fix it yourself (mini-game)', needs: { spares: 1 }, game: 'sequence' },
      { id: 'tow', kind: 'cg', label: 'Request a tow', cg: 'tow' },
    ],
  },
  navfail: {
    name: 'GPS / chartplotter failure', comp: 'navigation', icon: '🛰️', cg: null,
    desc: 'The GPS antenna lost its fix. Your position on the chart is now a dead-reckoning estimate and the route autopilot is offline.',
    rate: c => c.t.len > 5 ? (1 / 1100) * wearF(c.s, 'navigation') : 0,
    effects: () => ({ navOff: true }),
    esc: 0,
    options: [
      { id: 'crew', kind: 'crew', label: 'Replace the antenna cable & reboot', needs: { spares: 1 }, hours: 1, chance: .85 },
      { id: 'self', kind: 'self', label: 'Reboot & re-seat connectors (mini-game)', game: 'timing' },
    ],
  },
  mob: {
    name: 'Man overboard!', comp: null, icon: '🛟', cg: 'mayday',
    desc: 'A crew member has gone over the side! Stop the ship, turn back (Williamson turn) and recover them before hypothermia sets in.',
    rate: c => (c.s.crew + c.pax) >= 2 ? (1 / 5000) * (1 + c.env.hs * 1.5) : 0,
    effects: () => ({}),
    esc: .6, escLabel: 'Hypothermia worsening',
    options: [
      { id: 'recover', kind: 'crew', label: 'Execute recovery (slow below 3 kn first)', hours: .3, chance: .85, cond: 'slow' },
      { id: 'self', kind: 'self', label: 'Throw the life ring yourself (mini-game, slow first)', game: 'timing', cond: 'slow' },
      { id: 'sar', kind: 'cg', label: 'MAYDAY — Coastguard search & rescue', cg: 'sar' },
    ],
    onFail: 'mobLost',
  },
  medical: {
    name: 'Medical emergency', comp: null, icon: '🩺', cg: 'panpan',
    desc: 'A passenger/crew member has collapsed with chest pain.',
    rate: c => (1 / 3200) * Math.pow((c.s.crew + c.pax) / 6, 0.6),
    effects: () => ({ paxDrain: 1 }),
    esc: .2,
    options: [
      { id: 'aid', kind: 'item', label: 'Treat with first aid kit', needs: { firstaid: 1 }, chance: [0, .85, .55, .2, .05] },
      { id: 'medevac', kind: 'cg', label: 'Request helicopter MEDEVAC', cg: 'medevac' },
    ],
    onFail: 'death',
  },
  sailtear: {
    name: 'Torn sail', comp: 'propulsion', icon: '⛵', cg: null,
    desc: 'A gust split the mainsail along a seam. Reef or lower it before it shreds completely.',
    rate: c => c.t.sail ? (1 / 700) * Math.pow(c.env.windSpeed / 10, 2) * (1 + (c.overcanvas || 0) * 15) * (c.nav.sailSet > .1 ? 1 : .1) : 0,
    effects: sev => ({ sailCap: [1, .65, .35, .1, 0][sev] }),
    esc: .2,
    options: [
      { id: 'kit', kind: 'item', label: 'Repair with a sail repair kit', needs: { sailkit: 1 }, chance: [0, .9, .7, .4, .1] },
      { id: 'crew', kind: 'crew', label: 'Crew: lower, patch and re-hoist', needs: { sailkit: 1 }, hours: 1.2, chance: .9 },
    ],
  },
  rigging: {
    name: 'Rigging failure', comp: 'propulsion', icon: '🪝', cg: 'panpan',
    desc: 'A shroud chainplate has parted — the mast is unsupported and could come down!',
    rate: c => c.t.sail ? (1 / 1800) * Math.pow(c.env.windSpeed / 10, 2) * wearF(c.s, 'propulsion') * (1 + (c.overcanvas || 0) * 10) : 0,
    effects: sev => ({ sailCap: [1, .5, .2, 0, 0][sev], dmg: { propulsion: [0, 0, 1, 4, 12][sev] } }),
    esc: .15,
    options: [
      { id: 'crew', kind: 'crew', label: 'Jury-rig a replacement shroud', needs: { spares: 1 }, hours: 1.5, chance: .75 },
      { id: 'self', kind: 'self', label: 'Climb & rig it yourself (mini-game)', game: 'hold', needs: { spares: 1 } },
    ],
  },
  boiler: {
    name: 'Boiler overpressure', comp: 'propulsion', icon: '♨️', cg: 'mayday',
    desc: 'A stuck safety valve — boiler pressure is above the red line! Reduce stoking and vent steam NOW.',
    rate: c => (c.t.op === 'steam' || c.t.op === 'paddle') ? (1 / 2200) * wearF(c.s, 'pumps') + (c.overpressure ? (c.overpressure - 1.15) * 1.5 : 0) : 0,
    effects: sev => ({ powerCap: [1, .6, .3, 0, 0][sev], dmg: { propulsion: [0, 0, 1, 5, 20][sev], hull: [0, 0, 0, 1, 8][sev] } }),
    esc: .3,
    options: [
      { id: 'vent', kind: 'cond', label: 'Bank the fires & vent (stoke below 30%)', cond: 'lowstoke', chance: .9 },
      { id: 'crew', kind: 'crew', label: 'Engineers: free & reseat the safety valve', needs: { spares: 2 }, hours: 2, chance: .75 },
    ],
  },
  battery: {
    name: 'Battery thermal alarm', comp: 'electrical', icon: '🔋', cg: 'panpan',
    desc: 'A battery module is overheating — risk of thermal runaway.',
    rate: c => c.st.battery > 0 ? (1 / 3000) * wearF(c.s, 'electrical') : 0,
    effects: sev => ({ powerCap: [1, .5, .3, .1, 0][sev], dmg: { electrical: [0, 0, 1, 4, 12][sev] } }),
    esc: .2,
    options: [
      { id: 'crew', kind: 'crew', label: 'Isolate the module & cool it', hours: .5, chance: .85 },
      { id: 'ext', kind: 'item', label: 'Discharge an extinguisher into the battery bay', needs: { extinguisher: 1 }, chance: [0, .7, .5, .3, .1] },
    ],
  },
  cargoshift: {
    name: 'Cargo shift', comp: 'hull', icon: '📦', cg: 'panpan',
    desc: 'Heavy seas broke the lashings — cargo has shifted and the ship has taken a list.',
    rate: c => c.load > .1 ? (1 / 120) * Math.pow(c.env.hs / c.st.hs, 3) : 0,
    effects: sev => ({ list: [0, 4, 9, 16, 26][sev], cargoDmg: [0, .5, 1.5, 4, 8][sev] }),
    esc: .1,
    options: [
      { id: 'crew', kind: 'crew', label: 'Re-secure the cargo (reduce speed first)', hours: 1.5, chance: .75, cond: 'halfspeed' },
      { id: 'self', kind: 'self', label: 'Supervise the re-lashing (mini-game)', game: 'sequence' },
    ],
  },
  piracy: {
    name: 'Suspicious skiffs approaching', comp: null, icon: '🏴‍☠️', cg: 'mayday',
    desc: 'Two high-speed skiffs with armed men are closing in fast on an intercept course!',
    rate: c => c.piracy && c.t.len >= 10 ? 1 / 90 : 0,
    effects: () => ({ paxDrain: 2 }),
    esc: .8, escLabel: 'Pirates closing in',
    options: [
      { id: 'evade', kind: 'cond', label: 'Evasive manoeuvres at full speed (need > 15 kn)', cond: 'fast15', chance: .85 },
      { id: 'naval', kind: 'cg', label: 'MAYDAY — call naval forces, crew to citadel', cg: 'naval' },
      { id: 'ransom', kind: 'pay', label: 'Pay them off', pay: c => Math.max(5000, c.value * 0.04) },
    ],
    onFail: 'robbed',
  },
  foodpoison: {
    name: 'Food poisoning outbreak', comp: null, icon: '🤢', cg: 'panpan',
    desc: 'Norovirus is spreading among the passengers.',
    rate: c => c.pax >= 20 ? (1 / 1800) * (c.s.inv.provisions <= 0 ? 4 : 1) : 0,
    effects: sev => ({ paxDrain: [0, 2, 5, 9, 14][sev] }),
    esc: .1,
    options: [
      { id: 'aid', kind: 'item', label: 'Isolate patients & treat (uses 3 first aid kits)', needs: { firstaid: 3 }, chance: [0, .85, .7, .45, .2] },
      { id: 'medevac', kind: 'cg', label: 'Request medical evacuation', cg: 'medevac' },
    ],
  },
  stowaway: {
    name: 'Stowaway discovered', comp: null, icon: '🫣', cg: null,
    desc: 'A stowaway was found hiding in the hold. They must be handed over to the authorities.',
    rate: c => (c.t.cat === 'Cargo' || c.t.cat === 'Passenger') && c.t.len > 40 ? 1 / 5000 : 0,
    effects: () => ({}),
    esc: 0,
    options: [
      { id: 'port', kind: 'port', label: 'Keep them safe & hand over at the next port' },
      { id: 'cg', kind: 'cg', label: 'Report to the Coastguard for pickup', cg: 'transfer' },
    ],
  },
  gearsnag: {
    name: 'Fishing gear snagged', comp: null, icon: '🎣', cg: null,
    desc: 'The gear has caught on a wreck on the seabed and the winch is straining.',
    rate: c => c.fishing && c.fishing !== 'rod' ? 1 / 70 : 0,
    effects: () => ({ powerCap: .3, noFish: true }),
    esc: .05,
    options: [
      { id: 'crew', kind: 'crew', label: 'Back down slowly & work it free', hours: 1, chance: .7 },
      { id: 'self', kind: 'self', label: 'Work the winch yourself (mini-game)', game: 'hold' },
      { id: 'cut', kind: 'pay', label: 'Cut the gear loose (replacement cost)', pay: c => Math.max(800, c.value * 0.01) },
    ],
  },
  aground: {
    name: 'Aground!', comp: 'hull', icon: '🪨', cg: 'panpan', trigger: true,
    desc: 'You have run aground on a shoal. The ship is stuck fast.',
    effects: () => ({ aground: true, flood: .02 }),
    esc: .05,
    options: [
      { id: 'self', kind: 'self', label: 'Back off on full astern (mini-game)', game: 'timing' },
      { id: 'tide', kind: 'crew', label: 'Lighten ship & wait for the tide', hours: 6, chance: .75 },
      { id: 'tow', kind: 'cg', label: 'Request a tow off', cg: 'tow' },
    ],
  },
  ice: {
    name: 'Ice impact', comp: 'hull', icon: '🧊', cg: 'mayday', trigger: true,
    desc: 'A growler (small iceberg) struck the bow. The hull is damaged.',
    effects: sev => ({ flood: [0, .03, .1, .35, 1][sev] }),
    esc: .1,
    options: [
      { id: 'crew', kind: 'crew', label: 'Damage control: shore the bow', needs: { dckit: 1 }, hours: 1, chance: .75 },
      { id: 'pumps', kind: 'cg', label: 'Request emergency pumps', cg: 'pumps' },
      { id: 'rescue', kind: 'cg', label: 'MAYDAY — request rescue', cg: 'rescue', minSev: 3 },
    ],
  },
  lowoil: {
    name: 'Low oil pressure alarm', comp: 'propulsion', icon: '🛢️', cg: null, trigger: true,
    desc: 'Lubricating oil is critically low. Running the engine now will destroy the bearings.',
    effects: sev => ({ powerCap: .4, dmg: { propulsion: [0, .5, 1, 2, 4][sev] } }),
    esc: .1,
    options: [
      { id: 'top', kind: 'item', label: 'Top up from lube oil stores', needs: { lube: 1 }, chance: [0, 1, 1, 1, 1], special: 'topup' },
    ],
  },
  pumpfail: {
    name: 'Bilge pump failure', comp: 'pumps', icon: '🚱', cg: null,
    desc: 'The main bilge pump motor burnt out. Any water coming in stays in.',
    rate: c => (1 / 1500) * wearF(c.s, 'pumps'),
    effects: () => ({ pumpsOff: true }),
    esc: 0,
    options: [
      { id: 'crew', kind: 'crew', label: 'Fit a spare pump motor', needs: { spares: 1 }, hours: .8, chance: .9 },
      { id: 'self', kind: 'self', label: 'Rewire it yourself (mini-game)', game: 'sequence' },
    ],
  },
  radio: {
    name: 'Radio failure', comp: 'navigation', icon: '📻', cg: null,
    desc: 'The VHF set is dead. You cannot contact the Coastguard by radio until it is fixed.',
    rate: c => c.t.len > 3 ? (1 / 2600) * wearF(c.s, 'navigation') : 0,
    effects: () => ({ radioOff: true }),
    esc: 0,
    options: [
      { id: 'crew', kind: 'crew', label: 'Replace the fuse & antenna connector', needs: { spares: 1 }, hours: .5, chance: .9 },
      { id: 'self', kind: 'self', label: 'Repair it yourself (mini-game)', game: 'timing' },
    ],
  },
  injury: {
    name: 'Crew injury', comp: null, icon: '🤕', cg: 'panpan',
    desc: 'A deckhand was thrown against a winch by a wave — suspected broken arm.',
    rate: c => c.s.crew >= 2 ? (1 / 2000) * (1 + c.env.hs) : 0,
    effects: () => ({}),
    esc: .1,
    options: [
      { id: 'aid', kind: 'item', label: 'Splint & treat with first aid kit', needs: { firstaid: 1 }, chance: [0, .95, .7, .3, .1] },
      { id: 'medevac', kind: 'cg', label: 'Request MEDEVAC', cg: 'medevac' },
    ],
  },
  foilstrike: {
    name: 'Foil strike', comp: 'propulsion', icon: '🪽', cg: 'panpan', trigger: true,
    desc: 'The forward foil hit floating debris and is bent. The boat can no longer foil.',
    effects: () => ({ noFoil: true, powerCap: .6 }),
    esc: 0,
    options: [
      { id: 'port', kind: 'port', label: 'Proceed hull-borne to a shipyard for repair' },
      { id: 'tow', kind: 'cg', label: 'Request a tow', cg: 'tow' },
    ],
  },
  scram: {
    name: 'Reactor SCRAM', comp: 'electrical', icon: '☢️', cg: 'panpan',
    desc: 'A coolant pump tripped and the reactor shut itself down. Restart procedure required.',
    rate: c => c.t.op === 'nuclear' ? (1 / 2500) * wearF(c.s, 'electrical') : 0,
    effects: () => ({ scram: true, powerCap: 0 }),
    esc: 0,
    options: [
      { id: 'crew', kind: 'crew', label: 'Reactor restart procedure', hours: 3, chance: .85 },
    ],
  },
  turbinetrip: {
    name: 'Gas turbine trip', comp: 'propulsion', icon: '🌀', cg: null,
    desc: 'A turbine tripped on high exhaust temperature.',
    rate: c => c.t.op === 'turbine' ? (1 / 500) * wearF(c.s, 'propulsion') : 0,
    effects: () => ({ powerCap: .5 }),
    esc: 0,
    options: [
      { id: 'crew', kind: 'crew', label: 'Restart the turbine', hours: .25, chance: .9 },
    ],
  },
  seasick: {
    name: 'Seasick passengers', comp: null, icon: '🥴', cg: null,
    desc: 'The motion is making passengers miserable. Satisfaction is dropping fast.',
    rate: c => c.pax > 0 && c.env.hs > c.st.hs * 0.3 ? (1 / 25) * (c.env.hs / c.st.hs) * c.st.roll : 0,
    effects: sev => ({ paxDrain: [0, 2, 4, 7, 10][sev] }),
    esc: .05,
    options: [
      { id: 'slow', kind: 'cond', label: 'Slow down & ease the motion (below 50% speed)', cond: 'halfspeed', chance: .85 },
      { id: 'aid', kind: 'item', label: 'Hand out seasickness tablets (first aid kit)', needs: { firstaid: 1 }, chance: [0, .85, .65, .4, .2] },
    ],
  },
  rogue: {
    name: 'Rogue wave strike', comp: 'superstructure', icon: '🌊', cg: 'panpan', trigger: true,
    desc: 'A massive rogue wave broke over the bow, smashing windows and flooding compartments.',
    effects: sev => ({ flood: [0, .03, .1, .25, .7][sev] }),
    esc: .05,
    options: [
      { id: 'crew', kind: 'crew', label: 'Board up windows & pump out', needs: { dckit: 1 }, hours: 1.5, chance: .8 },
      { id: 'pumps', kind: 'cg', label: 'Request emergency pumps', cg: 'pumps' },
    ],
  },
};

// context builder
export function incidentContext(s, nav, env, extra) {
  const st = shipStats(s);
  return Object.assign({ s, nav, env, st, t: st.t, pax: paxCount(s), fishKg: fishKg(s), active: {} }, extra);
}

// combined effects of all active incidents
export function combinedEffects(active) {
  const fx = { powerCap: 1, sailCap: 1, flood: 0, dmg: {}, steerLock: null, elecOff: false, navOff: false, radioOff: false, pumpsOff: false, paxDrain: 0, list: 0, cargoDmg: 0, aground: false, scram: false, noFoil: false, noFish: false };
  for (const inc of active) {
    const d = INCIDENTS[inc.id];
    const e = d.effects(inc.sev, inc);
    if (e.powerCap != null) fx.powerCap = Math.min(fx.powerCap, e.powerCap);
    if (e.sailCap != null) fx.sailCap = Math.min(fx.sailCap, e.sailCap);
    if (e.flood) fx.flood += e.flood;
    if (e.dmg) for (const k in e.dmg) fx.dmg[k] = (fx.dmg[k] || 0) + e.dmg[k];
    if (e.steerLock != null) fx.steerLock = e.steerLock;
    for (const k of ['elecOff', 'navOff', 'radioOff', 'pumpsOff', 'aground', 'scram', 'noFoil', 'noFish']) if (e[k]) fx[k] = true;
    if (e.paxDrain) fx.paxDrain += e.paxDrain;
    if (e.list) fx.list = Math.max(fx.list, e.list);
    if (e.cargoDmg) fx.cargoDmg += e.cargoDmg;
  }
  if (fx.elecOff) { fx.navOff = true; fx.pumpsOff = fx.pumpsOff || false; }
  return fx;
}
