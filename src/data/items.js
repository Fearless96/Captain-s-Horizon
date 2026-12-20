// Supplies, upgrades and customization options.
export const FUEL_PRICES = { diesel: 1.1, petrol: 1.6, coal: 190, lng: 0.75, electric: 0.32 };
export const FUEL_UNITS = { diesel: 'L', petrol: 'L', coal: 't', lng: 'L(eq)', electric: 'kWh', none: '', nuclear: '' };

export const SUPPLIES = [
  { id: 'provisions', name: 'Provisions & fresh water', unit: 'person-days', price: 14, desc: 'Food and water for crew and passengers. Running out destroys morale and passenger satisfaction.' },
  { id: 'spares', name: 'Spare parts kit', unit: 'kits', price: 420, desc: 'Filters, impellers, belts, gaskets, hoses, fuses. Needed by your crew for most at-sea repairs.' },
  { id: 'lube', name: 'Lubricating oil', unit: 'L', price: 6, desc: 'Engines consume oil. Low oil causes overheating and engine damage.' },
  { id: 'dckit', name: 'Damage control kit', unit: 'kits', price: 380, desc: 'Plugs, patches, shoring timber and epoxy to stop leaks and hull breaches.' },
  { id: 'extinguisher', name: 'Fire extinguisher', unit: 'units', price: 130, desc: 'Fights fires before they spread. Essential.' },
  { id: 'firstaid', name: 'First aid kit', unit: 'kits', price: 85, desc: 'Treat injuries, seasickness and minor medical emergencies on board.' },
  { id: 'flares', name: 'Distress flares', unit: 'packs', price: 65, desc: 'Help rescuers find you: halves Coastguard search time.' },
  { id: 'liferaft', name: 'Life raft', unit: 'rafts', price: 1900, desc: 'If the ship must be abandoned, each raft carries ~12 people to safety.' },
  { id: 'sailkit', name: 'Sail repair kit', unit: 'kits', price: 290, desc: 'Sailcloth, thread and tape to repair torn sails and chafed rigging.' },
  { id: 'bait', name: 'Bait', unit: 'kg', price: 4, desc: 'Needed for rod, longline and pot fishing. More bait, more bites.' },
  { id: 'ice', name: 'Flake ice', unit: 't', price: 95, desc: 'Keeps your catch fresh. Without ice (or reefer holds) fish spoil within a day or two.' },
];

// compat(boat) -> bool ; price(boat) -> $
const pct = (p, min, max = Infinity) => b => Math.round(Math.min(max, Math.max(min, b.price * p)) / 10) * 10;
const powered = b => !['oar', 'sail'].includes(b.op);
export const UPGRADES = [
  { id: 'chartplotter', name: 'GPS chartplotter & route autopilot', cat: 'Navigation', desc: 'Follow planned routes automatically. Required for long time-skips on small boats. (Standard on vessels over 20 m.)', compat: b => b.len <= 20, price: pct(.06, 900, 18000) },
  { id: 'radar', name: 'Marine radar', cat: 'Navigation', desc: 'See coastlines, storms and traffic at night and in fog. -60% grounding risk in poor visibility, storms shown at longer range.', compat: b => b.len >= 5, price: pct(.03, 1800, 120000) },
  { id: 'satcom', name: 'Satellite communications', cat: 'Navigation', desc: 'Reach the Coastguard from anywhere (VHF range is ~40 nm otherwise) and receive weather routing.', compat: () => true, price: pct(.015, 1200, 250000) },
  { id: 'sonar', lv: ['Fish-finder: +40% catch', 'Side-scan sonar: +70% catch', 'Omni-directional sonar: +100% catch'], name: 'Fish-finder sonar', cat: 'Fishing', desc: '+40% catch rate. Shows fish density under the hull.', compat: b => b.fishHold > 0, price: pct(.025, 600, 400000) },
  { id: 'rods', lv: ['Sport rods', 'Electric reels & outriggers: +35% rod catch', 'Big-game fighting chair & downriggers: +70% rod catch'], name: 'Sport fishing rods', cat: 'Fishing', desc: 'Adds rod & reel fishing.', compat: b => b.len < 60 && b.cat !== 'Cargo' && (b.fishHold > 0 || !b.gear.includes('rod')), price: () => 650 },
  { id: 'gear_trawl', lv: ['Small beam trawl', 'Otter trawl & net drum: +35% catch', 'Twin-rig trawl & net monitor: +70% catch'], name: 'Trawl net & winches', cat: 'Fishing', desc: 'Trawl for cod, pollock, shrimp, hake… Tow at 2-5 knots.', compat: b => !b.gear.includes('trawl') && b.len >= 6 && b.fishHold >= 150 && powered(b), price: pct(.08, 2500) },
  { id: 'gear_longline', lv: ['Hand longline tub', 'Hydraulic line hauler: +35% catch', 'Automatic baiting system: +70% catch'], name: 'Longline system', cat: 'Fishing', desc: 'Kilometres of baited hooks for tuna, swordfish, halibut, toothfish.', compat: b => !b.gear.includes('longline') && b.len >= 4 && b.fishHold >= 60, price: pct(.06, 900) },
  { id: 'gear_pots', lv: ['A string of pots', 'Pot hauler & more pots: +35% catch', 'Full pot fleet with hydraulic block: +70% catch'], name: 'Crab & lobster pots', cat: 'Fishing', desc: 'Set pots for crab, lobster and octopus.', compat: b => !b.gear.includes('pots') && b.len >= 3.5 && b.fishHold >= 40, price: pct(.05, 600) },
  { id: 'gear_seine', lv: ['Ring net', 'Power block purse seine: +35% catch', 'Deep purse seine & skiff: +70% catch'], name: 'Purse seine net', cat: 'Fishing', desc: 'Encircle whole schools of herring, sardine, anchovy and tuna.', compat: b => !b.gear.includes('seine') && b.len >= 8 && b.fishHold >= 500 && powered(b), price: pct(.08, 6000) },
  { id: 'gearq', name: 'Fishing gear quality', cat: 'Fishing', desc: 'Better nets, lines, hooks and handling gear for every fishing method on board.', lv: ['Quality gear: +20% catch', 'Professional gear: +40% catch', 'Top-of-the-line gear: +65% catch'], compat: b => b.fishHold > 0 && b.gear.length > 0, price: pct(.03, 500) },
  { id: 'tune', lv: ['Stage 1: +7% top speed, +10% fuel burn', 'Stage 2: +12% top speed, +16% fuel burn', 'Stage 3: +16% top speed, +22% fuel burn'], name: 'Performance engine tune', cat: 'Propulsion', desc: '+7% top speed, +10% fuel burn.', compat: b => powered(b) && b.op !== 'nuclear', price: pct(.04, 1500) },
  { id: 'eco', lv: ['-18% fuel burn', 'Polished props & common-rail injection: -26% fuel burn', 'Hull air lubrication & energy-saving duct: -32% fuel burn'], name: 'Efficiency refit (props & injectors)', cat: 'Propulsion', desc: '-18% fuel burn.', compat: b => powered(b) && !['nuclear', 'electric'].includes(b.op), price: pct(.06, 2500) },
  { id: 'autotrim', name: 'Self-trimming sail controls', cat: 'Propulsion', desc: 'Sheets are trimmed automatically to the apparent wind.', compat: b => b.sail > 0, price: pct(.04, 1200) },
  { id: 'newsails', lv: ['+12% sail power', 'Laminate sails: +20% sail power', 'Carbon membrane sails: +28% sail power'], name: 'Racing sail wardrobe', cat: 'Propulsion', desc: '+12% sail power.', compat: b => b.sail > 0, price: pct(.07, 1800) },
  { id: 'bigtanks', lv: ['+40% fuel capacity', '+75% fuel capacity', '+110% fuel capacity'], name: 'Extended fuel tanks', cat: 'Propulsion', desc: '+40% fuel capacity.', compat: b => b.fuelCap > 0 && b.op !== 'electric', price: pct(.03, 900) },
  { id: 'bigbattery', lv: ['+60% battery capacity', '+110% battery capacity', '+160% battery capacity'], name: 'Extended battery bank', cat: 'Propulsion', desc: '+60% battery capacity.', compat: b => b.battery > 0, price: pct(.08, 6000) },
  { id: 'solar', lv: ['Solar panels', 'Large solar array (×1.8 charging)', 'Solar roof + wind generator (×2.6 charging)'], name: 'Solar panels', cat: 'Propulsion', desc: 'Trickle-charges batteries in daylight.', compat: b => b.battery > 0 || b.len < 30, price: pct(.02, 1500, 90000) },
  { id: 'thruster', name: 'Bow thruster', cat: 'Handling', desc: 'Push the bow sideways at low speed for easy docking.', compat: b => !b.thruster && b.len >= 10 && b.op !== 'oar', price: pct(.03, 4000) },
  { id: 'stabilizers', lv: ['-40% roll', 'Zero-speed fins: -55% roll', 'Fins + gyro stabiliser: -65% roll'], name: 'Active fin stabilizers', cat: 'Handling', desc: '-40% roll. Passengers love it.', compat: b => !b.traits.includes('stabilizers') && b.len >= 12, price: pct(.05, 9000) },
  { id: 'pumps', lv: ['2.5× bilge pumping', '4× bilge pumping', '6× bilge pumping + automatic bilge alarm'], name: 'High-capacity bilge pumps', cat: 'Safety', desc: '2.5× bilge pumping capacity.', compat: () => true, price: pct(.012, 400) },
  { id: 'firesys', lv: ['Engine-room suppression (85% knock-down)', 'Water-mist system (93% knock-down)', 'Full-ship detection & mist (98% knock-down)'], name: 'Fixed fire suppression system', cat: 'Safety', desc: 'Automatic engine-room suppression: most fires are knocked down instantly.', compat: b => powered(b), price: pct(.02, 1500) },
  { id: 'hull', lv: ['-25% hull damage, +5% seaworthiness', '-40% hull damage, +10% seaworthiness', '-50% hull damage, +15% seaworthiness'], name: 'Hull reinforcement', cat: 'Safety', desc: '-25% hull damage from groundings, waves and ice.', compat: () => true, price: pct(.06, 1200) },
  { id: 'iceclass', name: 'Ice belt (ice-class refit)', cat: 'Safety', desc: 'Strengthened bow and waterline for polar waters.', compat: b => !b.ice && b.len >= 15, price: pct(.12, 40000) },
  { id: 'antifoul', lv: ['Growth 60% slower', 'Silicone foul-release: growth 75% slower', 'Ultrasonic + foul-release: growth 85% slower'], name: 'Premium antifouling coating', cat: 'Hull', desc: 'Marine growth builds up 60% slower.', compat: () => true, price: pct(.01, 300) },
  { id: 'luxury', lv: ['+15% fares', 'Suites & spa: +25% fares', 'Owner’s-grade interiors: +35% fares'], name: 'Luxury cabins & lounge', cat: 'Comfort', desc: '+15% passenger fares and happier passengers.', compat: b => b.pax >= 4, price: pct(.08, 6000) },
  { id: 'reefer', name: 'Refrigerated holds', cat: 'Cargo', desc: 'Carry perishable cargo, and fish never spoil.', compat: b => b.cargo >= 1 || b.fishHold > 0, price: pct(.05, 2500) },
  { id: 'hazmat', name: 'Dangerous goods certification', cat: 'Cargo', desc: 'Licensed to carry hazardous cargo (high-paying contracts).', compat: b => b.cargo >= 50, price: pct(.03, 30000) },
];
// price of the next level: level 1 costs the base price, later levels more
export const LEVEL_COST = [1, 1.6, 2.5];
export function upgradeCost(u, b, toLevel) { return Math.round(u.price(b) * (LEVEL_COST[toLevel - 1] || 3) / 10) * 10; }
export const UPGRADE_BY_ID = Object.fromEntries(UPGRADES.map(u => [u.id, u]));

export const PAINT = {
  hull: ['#f4f4f2', '#1c2b45', '#0d0d0d', '#8b1e1e', '#244d2b', '#2a5f9e', '#d9c9a3', '#5a5f66', '#e8a33d', '#7c3a8f', '#0f6b6b', '#c43b2b'],
  stripe: ['#c43b2b', '#1c2b45', '#e8a33d', '#ffffff', '#2a5f9e', '#0d0d0d', '#3fa34d', '#d4af37'],
  super: ['#f4f4f2', '#d9d9d6', '#e8e1cf', '#2b2b2b', '#1c2b45', '#c9a86a', '#8fa3ad'],
  deck: ['#a9845a', '#8a8a86', '#5e6b4f', '#7a2f2a', '#3d6b7a', '#c8b58c'],
  bottom: ['#8b1e1e', '#1c2b45', '#0d0d0d', '#2f4f2f', '#5a3b2e'],
  funnel: ['#c43b2b', '#0d0d0d', '#e8a33d', '#2a5f9e', '#f4f4f2', '#3fa34d'],
  sail: ['#f6f3ea', '#e9dcc0', '#c43b2b', '#2a3446', '#d6b46a'],
};
export const FLAGS = ['🇳🇱','🇬🇧','🇺🇸','🇳🇴','🇩🇪','🇫🇷','🇪🇸','🇮🇹','🇬🇷','🇵🇦','🇱🇷','🇲🇭','🇯🇵','🇦🇺','🇧🇷','🇨🇦','🇸🇬','🇧🇸','🇲🇹','🇩🇰'];
