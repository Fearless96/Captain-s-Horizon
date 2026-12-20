// Generates the 250 boat types from 40 hull classes. Every class has its own propulsion
// system ("op") with its own controls & physics, and every individual type gets its own
// dimensions, performance and handling traits.
import { mulberry32 } from '../util.js';

// op values: oar, sail, outboard, inboard, twin, jet, electric, telegraph, steam, paddle,
//            pod, asd, hydrofoil, turbine, hybrid, lng, nuclear, sailaux
export const OPS = {
  oar:       { name: 'Oars / paddle', desc: 'Human powered. Set the stroke rate; rowers tire at high pace and recover when resting.' },
  sail:      { name: 'Sail only', desc: 'Wind powered. Set sail area (reef) and trim the sheets to the apparent wind. Cannot sail closer than ~40° to the wind — tack!' },
  sailaux:   { name: 'Sail + auxiliary engine', desc: 'Sail like a sailboat, or start the small diesel to motor through calms and harbours.' },
  outboard:  { name: 'Outboard motor', desc: 'Petrol outboard with tiller/wheel steering. Instant response, thirsty at full throttle.' },
  inboard:   { name: 'Inboard diesel', desc: 'Single diesel with gearbox. Shift through neutral before reversing; prop walk at low speed.' },
  twin:      { name: 'Twin diesels', desc: 'Two engines with independent throttles. Split the throttles to spin the boat in tight harbours.' },
  jet:       { name: 'Water-jet', desc: 'Jet drive: huge acceleration, but you can only steer while there is thrust.' },
  electric:  { name: 'Electric drive', desc: 'Silent battery drive (fish are not scared away). Watch your state of charge — recharge in port.' },
  telegraph: { name: 'Slow-speed diesel (engine telegraph)', desc: 'Big two-stroke diesel driven by engine orders from the telegraph. Very slow response; must stop the engine before going astern.' },
  steam:     { name: 'Steam reciprocating', desc: 'Telegraph orders plus boiler management: stoke the furnaces to keep steam pressure in the green, without lifting the safety valves.' },
  paddle:    { name: 'Steam paddle wheels', desc: 'Side paddle wheels driven by steam. Manage boiler pressure; paddles lose grip when the ship rolls in waves.' },
  pod:       { name: 'Azimuth pods + bow thrusters', desc: 'Diesel-electric pods that rotate 360°. Excellent low-speed control; use bow thrusters to move sideways.' },
  asd:       { name: 'Azimuth stern drive (tug)', desc: 'Two rotating thrusters with enormous bollard pull. Can spin on the spot and walk sideways.' },
  hydrofoil: { name: 'Hydrofoil', desc: 'Accelerate past take-off speed and the hull lifts on foils, halving drag. Large waves while foiling can cause a crash.' },
  turbine:   { name: 'Gas turbines + water-jets', desc: 'Very fast spool-up and top speed, but enormous fuel burn. Steering only with thrust.' },
  hybrid:    { name: 'Diesel-electric hybrid', desc: 'Switch between silent battery mode (limited power) and diesel mode (charges the battery).' },
  lng:       { name: 'Dual-fuel LNG', desc: 'Telegraph controlled. Burns LNG (including cargo boil-off) with diesel as backup.' },
  nuclear:   { name: 'Nuclear turbo-electric', desc: 'Practically unlimited range. Raise reactor output slowly; electrical faults can SCRAM the reactor.' },
};

const C = (o) => o;
export const CLASSES = [
  C({ id:'rowboat', name:'Rowboat', cat:'Leisure', op:'oar', model:'rowboat', n:6, len:[3,5.5], br:.38, kn:[3,4.5], tau:4, turn:22, crew:[1,1], pax:[0,3], cargo:[.1,.4], fish:[40,150], gear:['rod'], fuel:'none', burn:[0,0], endur:[0,0], price:[800,3200], hs:[.6,1.0], words:['Dory','Pram','Wherry','Peapod','Gig','Jon']}),
  C({ id:'kayak', name:'Sea Kayak / Canoe', cat:'Leisure', op:'oar', model:'kayak', n:6, len:[3.5,6.5], br:.12, kn:[3.5,6], tau:3, turn:28, crew:[1,1], pax:[0,1], cargo:[.02,.06], fish:[10,40], gear:['rod'], fuel:'none', burn:[0,0], endur:[0,0], price:[450,2600], hs:[.6,1.2], words:['Voyager','Tourer','Canadian','Expedition','Surfski','Outrigger']}),
  C({ id:'dinghy', name:'Sailing Dinghy', cat:'Leisure', op:'sail', model:'dinghy', n:8, len:[3.5,6], br:.36, kn:[5,8], tau:5, turn:20, crew:[1,2], pax:[0,2], cargo:[.05,.15], fish:[20,60], gear:['rod'], fuel:'none', burn:[0,0], endur:[0,0], price:[2500,16000], hs:[.8,1.4], sail:1.0, words:['Laser','Wayfarer','Cadet','Scow','Skimmer','Sprite','Feather','Zephyr']}),
  C({ id:'skiff', name:'Fishing Skiff', cat:'Fishing', op:'outboard', model:'skiff', n:8, len:[4.5,7], br:.38, kn:[18,30], tau:4, turn:22, crew:[1,1], pax:[0,3], cargo:[.2,.6], fish:[150,500], gear:['rod'], fuel:'petrol', burn:[8,30], endur:[5,8], price:[6000,28000], hs:[1.0,1.5], words:['Flats','Bay','Utility','Panga','Tiller','Jon','Sport','Pro']}),
  C({ id:'console', name:'Center Console', cat:'Leisure', op:'outboard', model:'console', n:8, len:[6,13], br:.33, kn:[30,52], tau:5, turn:18, crew:[1,2], pax:[2,10], cargo:[.3,1.5], fish:[200,900], gear:['rod'], fuel:'petrol', burn:[40,260], endur:[4,7], price:[30000,450000], hs:[1.6,2.6], words:['Offshore','Reef','Express','Bluewater','Strike','Sportfish','Bay','Open']}),
  C({ id:'rib', name:'Rigid Inflatable (RIB)', cat:'Leisure', op:'outboard', model:'rib', n:6, len:[4,11], br:.40, kn:[30,48], tau:4, turn:22, crew:[1,2], pax:[2,12], cargo:[.2,1.0], fish:[50,200], gear:['rod'], fuel:'petrol', burn:[25,180], endur:[4,6], price:[14000,220000], hs:[2.0,3.0], words:['Tender','Raider','Patrol','Coastal','Interceptor','Explorer']}),
  C({ id:'jetski', name:'Personal Watercraft', cat:'Leisure', op:'jet', model:'jetski', n:6, len:[2.8,3.8], br:.36, kn:[45,67], tau:3, turn:30, crew:[1,1], pax:[0,2], cargo:[.02,.05], fish:[0,0], gear:[], fuel:'petrol', burn:[25,55], endur:[1.5,3], price:[8500,22000], hs:[.8,1.2], words:['Wave','Spark','Rush','Blitz','Surge','Hydra']}),
  C({ id:'speedboat', name:'Speedboat / Runabout', cat:'Leisure', op:'inboard', model:'speedboat', n:7, len:[5.5,14], br:.30, kn:[38,72], tau:5, turn:18, crew:[1,1], pax:[2,10], cargo:[.2,.8], fish:[0,100], gear:['rod'], fuel:'petrol', burn:[50,420], endur:[3,5], price:[32000,650000], hs:[1.2,2.2], words:['Bowrider','Cigarette','Riva','Express','Arrow','Comet','Bullet','Phantom']}),
  C({ id:'launch', name:'Electric Launch', cat:'Leisure', op:'electric', model:'launch', n:6, len:[5,11], br:.30, kn:[6,12], tau:6, turn:16, crew:[1,1], pax:[3,12], cargo:[.2,.8], fish:[50,200], gear:['rod'], fuel:'electric', burn:[6,60], endur:[5,9], price:[35000,240000], hs:[.9,1.6], words:['Silent','Lagoon','Classic','Breeze','Volt','Whisper']}),
  C({ id:'sailboat', name:'Cruising Sailboat', cat:'Leisure', op:'sailaux', model:'sailboat', n:12, len:[7,24], br:.30, kn:[6,11], tau:12, turn:12, crew:[1,4], pax:[2,8], cargo:[.5,4], fish:[50,300], gear:['rod'], fuel:'diesel', burn:[2,22], endur:[40,80], price:[35000,2400000], hs:[2.8,6.5], sail:1.0, words:['Cruiser','Bluewater','Sloop','Cutter','Ketch','Yawl','Offshore','Voyager','Passage','Racer-Cruiser','Classic','Deck Saloon','Expedition','Grand']}),
  C({ id:'catamaran', name:'Sailing Catamaran', cat:'Leisure', op:'sailaux', model:'catamaran', n:8, len:[10,24], br:.52, kn:[9,16], tau:12, turn:10, crew:[2,4], pax:[4,14], cargo:[1,5], fish:[80,300], gear:['rod'], fuel:'diesel', burn:[6,30], endur:[40,70], price:[260000,3500000], hs:[2.8,5.0], sail:1.3, words:['Lagoon','Island','Bluewater','Trade Wind','Atoll','Reef','Ocean','Passage']}),
  C({ id:'cruiser', name:'Cabin Cruiser', cat:'Leisure', op:'twin', model:'cruiser', n:8, len:[8,16], br:.32, kn:[22,36], tau:10, turn:12, crew:[1,2], pax:[2,10], cargo:[.5,2], fish:[100,400], gear:['rod'], fuel:'diesel', burn:[60,360], endur:[6,10], price:[85000,1100000], hs:[1.8,3.0], words:['Sedan','Flybridge','Sport','Coupé','Weekender','Express','Hardtop','Open']}),
  C({ id:'yacht', name:'Motor Yacht', cat:'Leisure', op:'twin', model:'yacht', n:9, len:[16,35], br:.24, kn:[18,32], tau:18, turn:7, crew:[2,6], pax:[6,14], cargo:[2,10], fish:[200,800], gear:['rod'], fuel:'diesel', burn:[180,1100], endur:[10,18], price:[850000,14000000], hs:[3.0,5.0], words:['Flybridge','Raised Pilothouse','Sport','Explorer','Tri-deck','Sky Lounge','Coupé','Long Range','Fast Displacement','Grand']}),
  C({ id:'superyacht', name:'Superyacht', cat:'Leisure', op:'pod', model:'superyacht', n:7, len:[40,140], br:.17, kn:[15,24], tau:60, turn:3, crew:[8,60], pax:[10,36], cargo:[10,80], fish:[300,1500], gear:['rod'], fuel:'diesel', burn:[500,5000], endur:[150,300], price:[16000000,420000000], hs:[5,8.5], words:['Gigayacht','Explorer','Displacement','Full-Custom','Trideck','Expedition','Megayacht','Flagship']}),
  C({ id:'trawler', name:'Fishing Trawler', cat:'Fishing', op:'inboard', model:'trawler', n:9, len:[12,40], br:.30, kn:[9,13], tau:30, turn:6, crew:[2,12], pax:[0,0], cargo:[3,30], fish:[4000,90000], gear:['trawl','rod'], fuel:'diesel', burn:[40,600], endur:[200,500], price:[350000,7000000], hs:[4.5,8.5], words:['Stern Trawler','Side Trawler','Beam Trawler','Twin-rig','Inshore','Offshore','Pair Trawler','Shrimper','Arctic','Freezer']}),
  C({ id:'longliner', name:'Longliner', cat:'Fishing', op:'inboard', model:'longliner', n:6, len:[15,55], br:.24, kn:[10,13], tau:35, turn:5, crew:[3,24], pax:[0,0], cargo:[4,40], fish:[5000,150000], gear:['longline','rod'], fuel:'diesel', burn:[60,800], endur:[300,700], price:[600000,12000000], hs:[5.5,9.5], words:['Tuna Liner','Autoliner','Demersal','Pelagic','Freezer Liner','Swordfish']}),
  C({ id:'crabber', name:'Crab Boat', cat:'Fishing', op:'inboard', model:'crabber', n:6, len:[25,50], br:.30, kn:[10,12.5], tau:40, turn:5, crew:[4,8], pax:[0,0], cargo:[10,50], fish:[25000,120000], gear:['pots'], fuel:'diesel', burn:[150,700], endur:[300,600], price:[1100000,6500000], hs:[7,10.5], words:['Crabber','Pot Boat','Bering','Arctic','Tanner','Opilio']}),
  C({ id:'seiner', name:'Purse Seiner', cat:'Fishing', op:'inboard', model:'seiner', n:6, len:[20,90], br:.25, kn:[12,16.5], tau:45, turn:5, crew:[6,30], pax:[0,0], cargo:[10,100], fish:[60000,2000000], gear:['seine'], fuel:'diesel', burn:[200,2500], endur:[400,900], price:[1500000,40000000], hs:[6,9.5], words:['Seiner','Tuna Seiner','Pelagic','Herring','Purse','Super Seiner']}),
  C({ id:'factory', name:'Factory Trawler', cat:'Fishing', op:'telegraph', model:'factory', n:5, len:[70,140], br:.18, kn:[14,16.5], tau:200, turn:2, crew:[40,120], pax:[0,0], cargo:[100,1000], fish:[1500000,8000000], gear:['trawl'], fuel:'diesel', burn:[1500,6000], endur:[1200,2200], price:[25000000,120000000], hs:[9,12.5], words:['Factory','Processor','Pelagic Factory','Krill Factory','Supertrawler']}),
  C({ id:'tug', name:'Tugboat', cat:'Service', op:'asd', model:'tug', n:6, len:[18,45], br:.36, kn:[11,15], tau:15, turn:14, crew:[3,10], pax:[0,0], cargo:[2,30], fish:[0,0], gear:[], fuel:'diesel', burn:[300,2400], endur:[150,600], price:[2800000,22000000], hs:[5,9], words:['Harbour Tug','ASD Tug','Rotor Tug','Ocean Tug','Escort Tug','Anchor Handler']}),
  C({ id:'pilot', name:'Pilot Boat', cat:'Service', op:'twin', model:'pilot', n:4, len:[12,22], br:.30, kn:[24,32], tau:9, turn:10, crew:[2,3], pax:[2,6], cargo:[.5,2], fish:[0,0], gear:[], fuel:'diesel', burn:[200,700], endur:[8,14], price:[600000,2600000], hs:[4,6], words:['Pilot','Pilot Cutter','All-weather Pilot','Harbour Pilot']}),
  C({ id:'patrol', name:'Patrol / SAR Boat', cat:'Service', op:'jet', model:'patrol', n:4, len:[12,40], br:.24, kn:[30,42], tau:7, turn:9, crew:[3,16], pax:[4,20], cargo:[.5,5], fish:[0,0], gear:[], fuel:'diesel', burn:[300,2600], endur:[10,30], price:[1200000,9000000], hs:[4,7], words:['Interceptor','SAR Cutter','Fast Patrol','All-weather Lifeboat']}),
  C({ id:'ferry', name:'Passenger Ferry', cat:'Passenger', op:'twin', model:'ferry', n:7, len:[20,200], br:.19, kn:[14,23], tau:60, turn:3, crew:[3,120], pax:[80,2800], cargo:[5,4000], fish:[0,0], gear:[], fuel:'diesel', burn:[150,6500], endur:[30,240], price:[2000000,240000000], hs:[3.5,9], words:['Harbour Ferry','Commuter','Island Ferry','Ro-Pax','Cruiseferry','Double-ender','Night Ferry','Grand Ro-Pax']}),
  C({ id:'hydrofoil', name:'Hydrofoil Ferry', cat:'Passenger', op:'hydrofoil', model:'hydrofoil', n:6, len:[20,40], br:.18, kn:[32,42], tau:15, turn:5, crew:[3,8], pax:[60,300], cargo:[1,8], fish:[0,0], gear:[], fuel:'diesel', burn:[350,1800], endur:[8,14], price:[2800000,18000000], hs:[2.2,3.6], words:['Meteor','Comet','Foil','Raketa','Flying','Jetfoil']}),
  C({ id:'fastcat', name:'High-speed Catamaran Ferry', cat:'Passenger', op:'turbine', model:'fastcat', n:5, len:[35,112], br:.27, kn:[34,42], tau:25, turn:4, crew:[6,30], pax:[300,1600], cargo:[20,500], fish:[0,0], gear:[], fuel:'diesel', burn:[1200,9000], endur:[10,20], price:[12000000,90000000], hs:[3.2,5.0], words:['WaveRider','Express','Jet Cat','SeaStreak','Wavepiercer']}),
  C({ id:'paddle', name:'Paddle Steamer', cat:'Passenger', op:'paddle', model:'paddle', n:5, len:[35,95], br:.22, kn:[8,13], tau:60, turn:3, crew:[8,40], pax:[150,1200], cargo:[10,100], fish:[0,0], gear:[], fuel:'coal', burn:[0.25,2.4], endur:[40,90], price:[1800000,16000000], hs:[1.5,2.8], words:['Sidewheeler','Belle','Excursion','Royal','Queen']}),
  C({ id:'freighter', name:'Coastal Freighter', cat:'Cargo', op:'inboard', model:'freighter', n:8, len:[45,110], br:.16, kn:[10,14.5], tau:120, turn:2.2, crew:[5,14], pax:[0,4], cargo:[600,8000], fish:[0,0], gear:[], fuel:'diesel', burn:[200,1400], endur:[300,700], price:[2800000,22000000], hs:[5.5,8.5], words:['Coaster','Short-sea','General Cargo','Multipurpose','Mini-bulker','Heavy-lift','Tween-decker','Reefer']}),
  C({ id:'feeder', name:'Container Feeder', cat:'Cargo', op:'telegraph', model:'container', n:6, len:[100,180], br:.16, kn:[16,20], tau:250, turn:1.4, crew:[12,20], pax:[0,0], cargo:[7000,24000], fish:[0,0], gear:[], fuel:'diesel', burn:[1200,4200], endur:[500,900], price:[14000000,42000000], hs:[8,10.5], words:['Feeder 700','Feeder 1000','Feeder 1400','Feeder 1700','Feeder 2200','Feeder 2700']}),
  C({ id:'container', name:'Container Ship', cat:'Cargo', op:'telegraph', model:'container', n:7, len:[200,400], br:.14, kn:[20,24.5], tau:450, turn:.7, crew:[18,26], pax:[0,0], cargo:[40000,200000], fish:[0,0], gear:[], fuel:'diesel', burn:[4500,14000], endur:[700,1300], price:[45000000,220000000], hs:[10,14], words:['Panamax 4500','Panamax 5000','Post-Panamax 8000','Neo-Panamax 10000','Neo-Panamax 13000','ULCV 18000','ULCV 21000','ULCV 24000']}),
  C({ id:'bulk', name:'Bulk Carrier', cat:'Cargo', op:'telegraph', model:'bulk', n:6, len:[150,330], br:.16, kn:[13,15.5], tau:500, turn:.6, crew:[18,24], pax:[0,0], cargo:[28000,350000], fish:[0,0], gear:[], fuel:'diesel', burn:[1800,6000], endur:[800,1400], price:[22000000,85000000], hs:[10,13], words:['Handysize','Handymax','Supramax','Panamax','Capesize','Valemax']}),
  C({ id:'tanker', name:'Oil Tanker', cat:'Cargo', op:'telegraph', model:'tanker', n:6, len:[150,380], br:.17, kn:[13.5,16], tau:550, turn:.5, crew:[20,30], pax:[0,0], cargo:[30000,440000], fish:[0,0], gear:[], fuel:'diesel', burn:[2000,8000], endur:[800,1500], price:[35000000,160000000], hs:[10.5,14], words:['Product Tanker','Handysize Tanker','Aframax','Suezmax','VLCC','ULCC']}),
  C({ id:'lng', name:'LNG Carrier', cat:'Cargo', op:'lng', model:'lng', n:4, len:[250,345], br:.15, kn:[18.5,20.5], tau:480, turn:.6, crew:[24,32], pax:[0,0], cargo:[70000,120000], fish:[0,0], gear:[], fuel:'lng', burn:[5000,9000], endur:[700,1200], price:[180000000,260000000], hs:[11,14], words:['Moss-type','Membrane','Q-Flex','Q-Max']}),
  C({ id:'roro', name:'Ro-Ro Car Carrier', cat:'Cargo', op:'telegraph', model:'roro', n:4, len:[150,240], br:.16, kn:[18,21], tau:380, turn:.9, crew:[18,26], pax:[0,12], cargo:[10000,30000], fish:[0,0], gear:[], fuel:'diesel', burn:[3000,7000], endur:[600,1000], price:[38000000,110000000], hs:[8,11], words:['PCC 4000','PCTC 6500','PCTC 8000','Hercules Ro-Ro']}),
  C({ id:'cruise', name:'Cruise Ship', cat:'Passenger', op:'pod', model:'cruise', n:8, len:[180,365], br:.13, kn:[20,23.5], tau:420, turn:1.0, crew:[600,2400], pax:[1200,7000], cargo:[500,3000], fish:[0,0], gear:[], fuel:'diesel', burn:[6000,22000], endur:[300,600], price:[320000000,1600000000], hs:[9,13], words:['Classic','Spirit','Vista','Dream','Quantum','Breakaway','Oasis','Icon']}),
  C({ id:'expedition', name:'Expedition Cruise Ship', cat:'Passenger', op:'hybrid', model:'expedition', n:5, len:[90,150], br:.17, kn:[13.5,16.5], tau:200, turn:1.6, crew:[60,180], pax:[100,500], cargo:[100,800], fish:[0,0], gear:[], fuel:'diesel', burn:[900,3500], endur:[500,900], price:[80000000,330000000], hs:[9,12.5], words:['Polar Explorer','Ice-class Expedition','Hybrid Expedition','Discovery','Navigator']}),
  C({ id:'liner', name:'Ocean Liner', cat:'Passenger', op:'steam', model:'liner', n:4, len:[200,345], br:.11, kn:[24,30], tau:500, turn:.8, crew:[700,1300], pax:[1500,3000], cargo:[2000,8000], fish:[0,0], gear:[], fuel:'coal', burn:[18,40], endur:[150,260], price:[120000000,480000000], hs:[12,15], words:['Atlantic Liner','Blue Riband','Grand Liner','Transatlantic Queen']}),
  C({ id:'tramp', name:'Steam Tramp Freighter', cat:'Cargo', op:'steam', model:'tramp', n:4, len:[60,130], br:.14, kn:[8,11.5], tau:220, turn:1.5, crew:[18,40], pax:[0,6], cargo:[1500,9000], fish:[0,0], gear:[], fuel:'coal', burn:[1.5,5], endur:[300,600], price:[1500000,7000000], hs:[7,9.5], words:['Tramp','Collier','Three-island','Liberty-type']}),
  C({ id:'tallship', name:'Tall Ship', cat:'Passenger', op:'sail', model:'tallship', n:6, len:[30,115], br:.20, kn:[10,15], tau:120, turn:2.5, crew:[12,80], pax:[10,140], cargo:[20,1000], fish:[0,0], gear:[], fuel:'none', burn:[0,0], endur:[0,0], price:[2000000,32000000], hs:[7,10.5], sail:1.0, words:['Brigantine','Schooner','Barquentine','Brig','Barque','Full-rigged Ship']}),
  C({ id:'icebreaker', name:'Icebreaker', cat:'Special', op:'nuclear', model:'icebreaker', n:3, len:[130,175], br:.21, kn:[18,22], tau:300, turn:1.3, crew:[80,140], pax:[20,120], cargo:[500,3000], fish:[0,0], gear:[], fuel:'nuclear', burn:[0,0], endur:[0,0], price:[180000000,700000000], hs:[12,15], words:['Arktika','Polar','Taymyr']}),
  C({ id:'research', name:'Research Vessel', cat:'Special', op:'hybrid', model:'research', n:5, len:[40,110], br:.20, kn:[12,15.5], tau:160, turn:2.2, crew:[12,60], pax:[10,50], cargo:[100,1500], fish:[500,5000], gear:['trawl','rod'], fuel:'diesel', burn:[300,2600], endur:[600,1200], price:[18000000,140000000], hs:[8,12], words:['Oceanographic','Fisheries Research','Polar Research','Survey','Global Class']}),
];

const MAKERS = ['Vestmar','Harlow Marine','Kestrel','Bluewater Works','Aurora Yards','Tidewright','Morrow & Pike','Seaborne Forge','Nordkapp','Halcyon','Brightwater','Corran','Meridian','Saltmarsh','Ironbay','Albatross','Northstar','Cormorant','Okeanos','Pelagia','Driftwood','Calder','Solent Craft','Ravenna Navale','Kaiyo Heavy','Tasman Boatworks','Austral','Coralline','Seacrest','Windward'];

export const TRAITS = {
  efficient:   { name: 'Fuel efficient', desc: '-20% fuel burn', burn: 0.8 },
  thirsty:     { name: 'Thirsty engine', desc: '+25% fuel burn', burn: 1.25 },
  quickhelm:   { name: 'Quick helm', desc: '+25% turn rate', turn: 1.25 },
  heavyhelm:   { name: 'Heavy helm', desc: '-20% turn rate, rudder moves slowly', turn: 0.8, rudderRate: 0.6 },
  stabilizers: { name: 'Fin stabilizers', desc: '-40% rolling, happier passengers', roll: 0.6 },
  tender:      { name: 'Tender hull', desc: 'Rolls heavily in beam seas', roll: 1.4 },
  stiff:       { name: 'Stiff hull', desc: 'Resists heeling and rolling', roll: 0.8 },
  bowthruster: { name: 'Bow thruster', desc: 'Lateral control at low speed', thruster: true },
  iceclass:    { name: 'Ice class', desc: 'Strengthened against ice damage', ice: true },
  wet:         { name: 'Wet ride', desc: 'Takes spray and green water in waves (-10% seaworthiness)', hs: 0.9 },
  softride:    { name: 'Soft ride', desc: 'Deep-V / fine entry: +10% seaworthiness', hs: 1.1 },
  reinforced:  { name: 'Reinforced hull', desc: 'Takes 30% less hull damage', armor: 0.7 },
  spacious:    { name: 'Spacious', desc: '+15% passenger & cargo capacity', cap: 1.15 },
  light:       { name: 'Lightweight', desc: 'Accelerates faster, more affected by waves', tau: 0.75, hs: 0.95 },
  overpowered: { name: 'Overpowered', desc: '+8% top speed', speed: 1.08 },
  sluggish:    { name: 'Slow to respond', desc: 'Engine response 40% slower', tau: 1.4 },
  lowmaint:    { name: 'Low maintenance', desc: 'Components wear 30% slower', wear: 0.7 },
  temperamental:{ name: 'Temperamental', desc: 'Breakdowns 50% more likely', fail: 1.5 },
};
const TRAIT_KEYS = Object.keys(TRAITS);
const EXCLUSIVE = [['efficient','thirsty'],['quickhelm','heavyhelm'],['stabilizers','tender'],['tender','stiff'],['wet','softride'],['light','sluggish'],['lowmaint','temperamental']];

const lerp = (a, b, t) => a + (b - a) * t;
const round = (v, d = 0) => { const m = 10 ** d; return Math.round(v * m) / m; };

function build() {
  const out = [];
  const rng = mulberry32(424242);
  for (const c of CLASSES) {
    for (let i = 0; i < c.n; i++) {
      const t = c.n === 1 ? 0.5 : i / (c.n - 1);
      const tp = t * t * 0.4 + t * 0.6; // more small variants than giant ones
      const jitter = () => 0.94 + rng() * 0.12;
      const len = round(lerp(c.len[0], c.len[1], tp) * jitter(), 1);
      const beam = round(len * c.br * (0.92 + rng() * 0.16), 1);
      const maker = MAKERS[Math.floor(rng() * MAKERS.length)];
      const word = c.words[i % c.words.length];
      const isShip = len > 60;
      const name = `${maker} ${word}${isShip || /\d/.test(word) ? '' : ' ' + Math.round(len * 3.28)}`;

      // traits
      const traits = [];
      const nTraits = 1 + Math.floor(rng() * 2.6);
      let guard = 0;
      while (traits.length < nTraits && guard++ < 30) {
        const k = TRAIT_KEYS[Math.floor(rng() * TRAIT_KEYS.length)];
        if (traits.includes(k)) continue;
        if (k === 'bowthruster' && (len < 12 || c.op === 'pod' || c.op === 'asd' || c.op === 'oar')) continue;
        if (k === 'iceclass' && len < 15) continue;
        if (EXCLUSIVE.some(([a, b]) => (k === a && traits.includes(b)) || (k === b && traits.includes(a)))) continue;
        if (['efficient','thirsty'].includes(k) && (c.fuel === 'none' || c.fuel === 'nuclear')) continue;
        traits.push(k);
      }
      if (c.id === 'icebreaker' && !traits.includes('iceclass')) traits.push('iceclass');
      if (c.op === 'pod' && !traits.includes('stabilizers') && rng() < .6) traits.push('stabilizers');
      const tm = (key, def = 1) => traits.reduce((m, k) => m * (TRAITS[k][key] ?? 1), def);

      const maxKn = round(lerp(c.kn[0], c.kn[1], t) * jitter() * tm('speed'), 1);
      const capMul = tm('cap');
      const burn = round(lerp(c.burn[0], c.burn[1], tp) * jitter() * tm('burn'), c.fuel === 'coal' ? 2 : 0);
      const endur = lerp(c.endur[0], c.endur[1], rng());
      const crewMin = Math.max(1, Math.round(lerp(c.crew[0], c.crew[1], tp)));
      const price = Math.round(lerp(c.price[0], c.price[1], Math.pow(tp, 1.3)) * jitter() / 100) * 100;
      const disp = round(Math.max(0.05, len * beam * Math.max(.15, len * 0.045) * 0.5 * 1.025 * (c.model === 'kayak' ? .15 : c.cat === 'Cargo' ? 1.6 : 1)), 1);
      out.push({
        id: `${c.id}_${i + 1}`,
        cls: c.id, clsName: c.name, cat: c.cat, op: c.op, model: c.model,
        name, len, beam,
        draft: round(Math.max(0.15, len * (c.cat === 'Cargo' ? 0.055 : 0.07) * (c.model === 'kayak' ? .3 : 1)), 1),
        disp, // tonnes (approx displacement)
        gt: Math.max(1, Math.round(disp * 0.6)),
        maxKn,
        tau: round(c.tau * (0.8 + tp * 0.5) * tm('tau'), 1),
        turn: round(c.turn * (1.15 - tp * 0.3) * tm('turn'), 2),
        rudderRate: tm('rudderRate'),
        crewMin, crewMax: Math.max(crewMin, Math.round(crewMin * 1.6 + 1)),
        pax: Math.round(lerp(c.pax[0], c.pax[1], tp) * capMul),
        cargo: round(lerp(c.cargo[0], c.cargo[1], tp) * capMul, 1), // tonnes
        fishHold: Math.round(lerp(c.fish[0], c.fish[1], tp) * capMul), // kg
        gear: [...c.gear],
        fuelType: c.fuel,
        burn, // L/h (coal: tonnes/h, electric: kW draw) at full power
        fuelCap: c.fuel === 'none' || c.fuel === 'nuclear' ? 0 : round(burn * endur, c.fuel === 'coal' ? 1 : 0),
        price,
        hs: round(lerp(c.hs[0], c.hs[1], t) * tm('hs'), 1),
        hullHP: Math.round(60 + Math.sqrt(disp) * 30),
        sail: c.sail || 0,
        traits,
        roll: tm('roll'), armor: tm('armor'), wear: tm('wear'), fail: tm('fail'),
        thruster: traits.includes('bowthruster') || c.op === 'pod' || c.op === 'asd',
        ice: traits.includes('iceclass'),
        foilKn: c.op === 'hydrofoil' ? round(maxKn * 0.55, 0) : 0,
        battery: c.op === 'electric' ? round(burn * endur, 0) : c.op === 'hybrid' ? round(burn * 0.25 * 6, 0) : 0,
      });
    }
  }
  return out;
}

export const BOATS = build();
export const BOAT_BY_ID = Object.fromEntries(BOATS.map(b => [b.id, b]));
