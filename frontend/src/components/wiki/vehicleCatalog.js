/**
 * Wiki guide "Mezzi": every BLUE asset a player can request, grouped as in the map menus.
 *
 * cost: BLUE faction points (null = shown in game / on the map menu, it follows the campaign balance).
 * level: pilot level that unlocks it (null = no level needed).
 * where: how to request it (map right-click menu path, airport panel, F10 marker code).
 * nato: MIL-STD-2525 function ID of its map symbol (same table as config/natoSymbols.js), null = no ground symbol.
 * Costs and levels mirror config/mapContextMenuConfig.js, backend WEB_* options and pilotUnlocks.config.js.
 */
import avengerImg from '../../assets/img/wiki/veh/AVENGER.png';
import blueBombImg from '../../assets/img/wiki/veh/BLUE_BOMB.png';
import blueCasImg from '../../assets/img/wiki/veh/BLUE_CAS.png';
import blueCruiseImg from '../../assets/img/wiki/veh/BLUE_CRUISE.png';
import blueDroneImg from '../../assets/img/wiki/veh/BLUE_DRONE.png';
import blueEwarImg from '../../assets/img/wiki/veh/BLUE_EWAR.png';
import bluePatrolImg from '../../assets/img/wiki/veh/BLUE_PATROL.png';
import firtinaImg from '../../assets/img/wiki/veh/FIRTINA.png';
import fmtvImg from '../../assets/img/wiki/veh/FMTV.png';
import gepardImg from '../../assets/img/wiki/veh/GEPARD.png';
import gmlrsAtacmsImg from '../../assets/img/wiki/veh/GMLRS-ATACMS.png';
import heliSupplyImg from '../../assets/img/wiki/veh/HELISUPPLY.png';
import hmmwvMgImg from '../../assets/img/wiki/veh/HMMWE MG.png';
import hmmwvImg from '../../assets/img/wiki/veh/HMMWV.png';
import iristImg from '../../assets/img/wiki/veh/IRIST.png';
import l118Img from '../../assets/img/wiki/veh/L118.png';
import lavImg from '../../assets/img/wiki/veh/LAV.png';
import manpadImg from '../../assets/img/wiki/veh/MANPAD.png';
import mbtImg from '../../assets/img/wiki/veh/MBT.png';
import nasamsImg from '../../assets/img/wiki/veh/NASAMS.png';
import patriotImg from '../../assets/img/wiki/veh/PATRIOT.png';
import rolandImg from '../../assets/img/wiki/veh/ROLAND.png';
import scimitarImg from '../../assets/img/wiki/veh/SCIMITAR.png';
import scorpionImg from '../../assets/img/wiki/veh/SCORPION.png';
import scoutImg from '../../assets/img/wiki/veh/SCOUT.png';
import shipImg from '../../assets/img/wiki/veh/SHIP.png';
import tankerImg from '../../assets/img/wiki/veh/TANKER.png';
import towImg from '../../assets/img/wiki/veh/TOW.png';
import c130Img from '../../assets/img/aircrafts/c130j.png';
import ch47Img from '../../assets/img/aircrafts/ch47f.png';
import fa18Img from '../../assets/img/aircrafts/fa18c.png';
import ammoCrateImg from '../../assets/img/crates/ammo_crate.webp';
import buildCrateImg from '../../assets/img/crates/build_crate.webp';
import fuelCrateImg from '../../assets/img/crates/fuel_crate.png';
import trunksCrateImg from '../../assets/img/crates/trunks_crate.webp';
import milCrateImg from '../../assets/img/crates/prop_mil_crate_01.png';
// Wikimedia Commons, public domain (U.S. Army / UK MoD photos).
import mortarImg from '../../assets/img/wiki/ext/mortar.jpg';
import rapierImg from '../../assets/img/wiki/ext/rapier.jpg';

const MENU_GROUND = { it: 'Tasto destro sulla mappa → GROUND', en: 'Map right-click → GROUND' };
const MENU_AIR = { it: 'Tasto destro sulla mappa → AIR ASSET', en: 'Map right-click → AIR ASSET' };
const MENU_MARK = { it: 'Tasto destro sulla mappa → MARK ATTACK', en: 'Map right-click → MARK ATTACK' };
const MENU_DBUILD = { it: 'Tasto destro sulla mappa → DBUILD', en: 'Map right-click → DBUILD' };
const MENU_LOGI = { it: 'Tasto destro sulla mappa → LOGISTICS', en: 'Map right-click → LOGISTICS' };
const AIRPORT_PANEL = { it: 'Pannello aeroporto BLUE → Spawn', en: 'BLUE airport panel → Spawn' };

export const VEHICLE_GROUPS = [
  {
    id: 'air-defence',
    label: { it: 'Difesa aerea', en: 'Air defence' },
    blurb: {
      it: 'Proteggono le tue truppe da elicotteri, droni e aerei a bassa quota.',
      en: 'Keep helicopters, drones and low flyers off your troops.',
    },
  },
  {
    id: 'armor',
    label: { it: 'Corazzati', en: 'Armour' },
    blurb: {
      it: 'Il pugno pesante: attaccano zone e convogli nemici.',
      en: 'The heavy punch: they push into enemy zones and convoys.',
    },
  },
  {
    id: 'wheeled',
    label: { it: 'Ruotati e ricognizione', en: 'Wheeled & recon' },
    blurb: {
      it: 'Veloci e leggeri: esplorano, scortano e cacciano carri.',
      en: 'Fast and light: they scout, escort and hunt tanks.',
    },
  },
  {
    id: 'artillery',
    label: { it: 'Artiglieria', en: 'Artillery' },
    blurb: {
      it: 'Colpiscono da lontano, senza vedere il bersaglio.',
      en: 'They hit from far away, without seeing the target.',
    },
  },
  {
    id: 'infantry',
    label: { it: 'Fanteria', en: 'Infantry' },
    blurb: {
      it: 'Si spawna in aeroporto e si carica su elicotteri o veicoli.',
      en: 'Spawned at an airport, loaded on helicopters or vehicles.',
    },
  },
  {
    id: 'crates',
    label: { it: 'Casse', en: 'Crates' },
    blurb: {
      it: 'Materiale da trasportare: costruisce strutture o diventa un mezzo.',
      en: 'Cargo to carry: it builds structures or unpacks into a vehicle.',
    },
  },
  {
    id: 'dbuild',
    label: { it: 'Strutture DBUILD', en: 'DBUILD structures' },
    blurb: {
      it: 'Costruzioni fisse fatte con le casse AMMO, FUEL e BUILD.',
      en: 'Fixed structures built from AMMO, FUEL and BUILD crates.',
    },
  },
  {
    id: 'air',
    label: { it: 'Supporto aereo', en: 'Air support' },
    blurb: {
      it: 'Aerei IA che volano sul punto scelto e ci restano a lavorare.',
      en: 'AI aircraft that fly to the chosen spot and work there.',
    },
  },
  {
    id: 'mark-attack',
    label: { it: 'Mark Attack', en: 'Mark Attack' },
    blurb: {
      it: 'Attacchi a distanza sul punto che segni. Vedi la guida Mark Attack.',
      en: 'Stand-off strikes on the spot you mark. See the Mark Attack guide.',
    },
  },
  {
    id: 'logistics',
    label: { it: 'Logistica', en: 'Logistics' },
    blurb: {
      it: 'Convogli e voli che riforniscono le basi.',
      en: 'Convoys and flights that resupply the bases.',
    },
  },
  {
    id: 'sam-site',
    label: { it: 'Siti SAM di base', en: 'Base SAM sites' },
    blurb: {
      it: 'Batterie fisse che difendono gli aeroporti BLUE.',
      en: 'Fixed batteries defending BLUE airports.',
    },
  },
];

export const VEHICLES = [
  // Air defence (GROUND → AIR DEF)
  {
    id: 'gepard', name: 'Gepard', group: 'air-defence', cost: 30, image: gepardImg, nato: 'UCDG--', where: MENU_GROUND,
    stats: { it: 'Raggio 5 km · fino a 11.500 ft', en: 'Range 5 km · up to 11,500 ft' },
    text: {
      it: 'Carro contraereo con due cannoni da 35 mm e radar. Il più economico: ottimo contro elicotteri e droni.',
      en: 'Anti-air tank with twin 35 mm guns and radar. The cheapest one: great against helicopters and drones.',
    },
  },
  {
    id: 'avenger', name: 'Avenger', group: 'air-defence', cost: 50, image: avengerImg, nato: 'UCDML-', where: MENU_GROUND,
    stats: { it: 'Raggio 4,8 km · fino a 12.500 ft', en: 'Range 4.8 km · up to 12,500 ft' },
    text: {
      it: 'Humvee con missili Stinger a guida infrarossa. Spara e dimentica: non serve radar.',
      en: 'Humvee carrying heat-seeking Stinger missiles. Fire and forget: no radar needed.',
    },
  },
  {
    id: 'roland', name: 'Roland', group: 'air-defence', cost: 50, image: rolandImg, nato: 'UCDML-', where: MENU_GROUND,
    stats: { it: 'Raggio 8 km · fino a 18.000 ft', en: 'Range 8 km · up to 18,000 ft' },
    text: {
      it: 'Missile terra-aria a corto raggio. Arriva più lontano e più in alto di Gepard e Avenger.',
      en: 'Short-range surface-to-air missile. Reaches further and higher than Gepard and Avenger.',
    },
  },
  // Armour (GROUND → ARMOR)
  {
    id: 'mbt', name: 'MBT', group: 'armor', cost: 90, image: mbtImg, nato: 'UCATH-', where: MENU_GROUND,
    stats: { it: 'Tiro utile 4 km', en: 'Effective fire 4 km' },
    text: {
      it: 'Carro armato da battaglia: il mezzo più corazzato e potente. Usalo per sfondare.',
      en: 'Main battle tank: the toughest, hardest-hitting vehicle. Use it to break through.',
    },
  },
  {
    id: 'lav25', name: 'LAV-25', group: 'armor', cost: 90, image: lavImg, nato: 'UCRVA-', where: MENU_GROUND,
    stats: { it: 'Cannone 25 mm · anfibio', en: '25 mm gun · amphibious' },
    text: {
      it: 'Blindato 8x8 veloce con cannone automatico. Buono contro fanteria e mezzi leggeri, attraversa l\'acqua.',
      en: 'Fast 8x8 armoured car with an autocannon. Good against infantry and light vehicles, it can swim.',
    },
  },
  {
    id: 'scorpion', name: 'Scorpion', group: 'armor', cost: 50, image: scorpionImg, nato: 'UCATL-', where: MENU_GROUND,
    stats: { it: 'Cannone 76 mm', en: '76 mm gun' },
    text: {
      it: 'Carro leggero da ricognizione. Costa poco e colpisce forte i bersagli leggeri.',
      en: 'Light recon tank. Cheap, and it hits light targets hard.',
    },
  },
  // Wheeled (GROUND → WHEELED)
  {
    id: 'tow', name: 'TOW', group: 'wheeled', cost: 50, image: towImg, nato: 'UCAAM-', where: MENU_GROUND,
    stats: { it: 'Missile anticarro · 3,7 km', en: 'Anti-tank missile · 3.7 km' },
    text: {
      it: 'Humvee con missile anticarro filoguidato. La risposta economica ai carri nemici.',
      en: 'Humvee with a wire-guided anti-tank missile. The cheap answer to enemy tanks.',
    },
  },
  {
    id: 'hmmwv', name: 'HMMWV', group: 'wheeled', cost: 50, image: hmmwvMgImg, nato: 'UCRVM-', where: MENU_GROUND,
    stats: { it: 'Mitragliatrice · vede fino a 5 km', en: 'Machine gun · spots up to 5 km' },
    text: {
      it: 'Fuoristrada armato. Pattuglia, scorta e soprattutto scopre i nemici intorno a sé.',
      en: 'Armed jeep. It patrols, escorts and above all reveals enemies around it.',
    },
  },
  {
    id: 'scimitar', name: 'Scimitar', group: 'wheeled', cost: 50, image: scimitarImg, nato: 'UCRVA-', where: MENU_GROUND,
    stats: { it: 'Cannone 30 mm', en: '30 mm gun' },
    text: {
      it: 'Cingolato leggero da ricognizione con cannone rapido. Gemello dello Scorpion, più adatto contro fanteria.',
      en: 'Light tracked scout with a rapid-fire gun. Scorpion\'s twin, better against infantry.',
    },
  },
  // Artillery (GROUND → ARTILLERY)
  {
    id: 'firtina', name: 'Firtina', group: 'artillery', cost: 50, image: firtinaImg, nato: 'UCFHE-', where: MENU_GROUND,
    stats: { it: 'Obice 155 mm · 40 km', en: '155 mm howitzer · 40 km' },
    text: {
      it: 'Cannone semovente: martella fanteria, postazioni e depositi da molto lontano.',
      en: 'Self-propelled gun: it pounds infantry, positions and depots from far away.',
    },
  },
  {
    id: 'gmlrs', name: 'GMLRS', group: 'artillery', cost: 50, image: gmlrsAtacmsImg, nato: 'UCFRMS', where: MENU_GROUND,
    stats: { it: 'Razzi guidati GPS · 100 km', en: 'GPS-guided rockets · 100 km' },
    text: {
      it: 'Lanciarazzi HIMARS con razzi guidati. Preciso su artiglieria, depositi e comandi.',
      en: 'HIMARS launcher with guided rockets. Accurate on artillery, depots and command posts.',
    },
  },
  {
    id: 'atacms', name: 'ATACMS', group: 'artillery', cost: 50, image: gmlrsAtacmsImg, nato: 'UCMT--', where: MENU_GROUND,
    stats: { it: 'Missile balistico · 300 km', en: 'Ballistic missile · 300 km' },
    text: {
      it: 'HIMARS con missile a lunghissimo raggio. Per bersagli in profondità: SAM, radar, aeroporti.',
      en: 'HIMARS with a very long-range missile. For deep targets: SAMs, radars, airfields.',
    },
  },
  // Infantry (airport panel)
  {
    id: 'manpad', name: 'MANPAD', group: 'infantry', cost: 30, image: manpadImg, nato: 'UCDS--', where: AIRPORT_PANEL,
    stats: { it: 'Stinger a spalla · 4,8 km', en: 'Shoulder Stinger · 4.8 km' },
    text: {
      it: 'Soldato con missile antiaereo portatile. Si porta in elicottero dove serve difesa leggera.',
      en: 'Soldier with a portable anti-air missile. Fly him in by helicopter where you need light cover.',
    },
  },
  {
    id: 'scout', name: 'SCOUT', group: 'infantry', cost: 20, image: scoutImg, nato: 'UCR---', where: AIRPORT_PANEL,
    stats: { it: 'Vede fino a 2 km', en: 'Spots up to 2 km' },
    text: {
      it: 'Osservatore: sbarcato vicino al fronte, fa comparire sulla mappa i nemici che vede.',
      en: 'Observer: dropped near the front, he reveals the enemies he sees on the map.',
    },
  },
  {
    id: 'assaulter', name: 'ASSAULTER', group: 'infantry', cost: 0, image: scoutImg, nato: 'UCI---', where: AIRPORT_PANEL,
    stats: { it: 'Gratis', en: 'Free' },
    text: {
      it: 'Squadra d\'assalto. Serve per conquistare zone, piattaforme petrolifere e abbordare navi.',
      en: 'Assault team. Used to capture zones and oil rigs and to board ships.',
    },
  },
  // Crates (airport panel)
  {
    id: 'crate-ammo', name: 'AMMO', group: 'crates', cost: 5, image: ammoCrateImg, nato: null, where: AIRPORT_PANEL,
    stats: { it: 'Cassa da costruzione', en: 'Build crate' },
    text: {
      it: 'Munizioni. Serve per costruire DBUILD e Production Point.',
      en: 'Ammunition. Needed to build DBUILD sites and Production Points.',
    },
  },
  {
    id: 'crate-fuel', name: 'FUEL', group: 'crates', cost: 5, image: fuelCrateImg, nato: null, where: AIRPORT_PANEL,
    stats: { it: 'Cassa da costruzione', en: 'Build crate' },
    text: {
      it: 'Carburante. Serve per FARP, EWR e NASAMS.',
      en: 'Fuel. Needed for FARPs, EWRs and NASAMS.',
    },
  },
  {
    id: 'crate-build', name: 'BUILD', group: 'crates', cost: 5, image: buildCrateImg, nato: null, where: AIRPORT_PANEL,
    stats: { it: 'Cassa da costruzione', en: 'Build crate' },
    text: {
      it: 'Materiale da costruzione. Serve per DBUILD e per costruire i Production Point.',
      en: 'Building material. Needed for DBUILD sites and to build Production Points.',
    },
  },
  {
    id: 'crate-trunks', name: 'TRUNKS', group: 'crates', cost: 20, image: trunksCrateImg, nato: null, where: AIRPORT_PANEL,
    stats: { it: 'Cassa per le basi', en: 'Base crate' },
    text: {
      it: 'Bauli logistici: servono per creare l\'Advanced Base (1) e il LOGI HUB (5).',
      en: 'Logistics trunks: needed to create the Advanced Base (1) and the LOGI HUB (5).',
    },
  },
  {
    id: 'crate-hmmwv', name: 'HMMWV (cassa)', group: 'crates', cost: 40, image: hmmwvImg, nato: 'UCRVM-', where: AIRPORT_PANEL,
    stats: { it: 'Si attiva con ACTIVATE', en: 'Unpack with ACTIVATE' },
    text: {
      it: 'Humvee imballato: lo porti in slingload, lo appoggi e scrivi ACTIVATE per farlo partire.',
      en: 'Packed Humvee: sling it, drop it and write ACTIVATE to unpack it.',
    },
  },
  {
    id: 'crate-tow', name: 'TOW (cassa)', group: 'crates', cost: 45, image: towImg, nato: 'UCAAM-', where: AIRPORT_PANEL,
    stats: { it: 'Si attiva con ACTIVATE', en: 'Unpack with ACTIVATE' },
    text: {
      it: 'TOW imballato da portare in elicottero dove serve una difesa anticarro.',
      en: 'Packed TOW to fly where you need anti-tank cover.',
    },
  },
  {
    id: 'crate-tacan', name: 'TACAN', group: 'crates', cost: 50, image: milCrateImg, nato: null, where: AIRPORT_PANEL,
    stats: { it: 'Radiofaro portatile', en: 'Portable beacon' },
    text: {
      it: 'Radiofaro da campo: lo piazzi e con ACTIVATE diventa un riferimento di navigazione.',
      en: 'Field beacon: drop it, write ACTIVATE and it becomes a navigation aid.',
    },
  },
  // DBUILD
  {
    id: 'farp', name: 'FARP', group: 'dbuild', cost: 40, image: null, nato: null, where: MENU_DBUILD, glyph: 'farp',
    stats: { it: '3 AMMO · 2 FUEL · 3 BUILD', en: '3 AMMO · 2 FUEL · 3 BUILD' },
    text: {
      it: 'Piazzola avanzata per elicotteri: rifornimento e riarmo vicino al fronte. Almeno 5 NM dagli aeroporti.',
      en: 'Forward helicopter pad: refuel and rearm near the front. At least 5 NM from airfields.',
    },
  },
  {
    id: 'ewr', name: 'EWR', group: 'dbuild', cost: 50, image: null, nato: 'UUMR--', where: MENU_DBUILD, glyph: 'ewr',
    stats: { it: '3 AMMO · 2 FUEL · 5 BUILD', en: '3 AMMO · 2 FUEL · 5 BUILD' },
    text: {
      it: 'Radar di scoperta: vede gli aerei nemici da lontano e allerta le difese.',
      en: 'Early-warning radar: sees enemy aircraft from far away and alerts the defences.',
    },
  },
  {
    id: 'nasams-dbuild', name: 'NASAMS', group: 'dbuild', cost: 40, image: nasamsImg, nato: 'UCDMM-', where: MENU_DBUILD,
    stats: { it: '3 AMMO · 3 BUILD · 2 FUEL', en: '3 AMMO · 3 BUILD · 2 FUEL' },
    text: {
      it: 'Batteria missilistica a medio raggio (AMRAAM). Protegge una zona intera.',
      en: 'Medium-range missile battery (AMRAAM). It covers a whole area.',
    },
  },
  {
    id: 'rapier', name: 'Rapier', group: 'dbuild', cost: 15, image: rapierImg, nato: 'UCDML-', where: MENU_DBUILD,
    stats: { it: '2 AMMO · 1 BUILD', en: '2 AMMO · 1 BUILD' },
    text: {
      it: 'Missile antiaereo a corto raggio. Il modo più economico per difendere un FARP.',
      en: 'Short-range anti-air missile. The cheapest way to defend a FARP.',
    },
  },
  {
    id: 'l118', name: 'L118', group: 'dbuild', cost: 25, image: l118Img, nato: 'UCFHE-', where: MENU_DBUILD,
    stats: { it: '5 AMMO · obice 105 mm', en: '5 AMMO · 105 mm howitzer' },
    text: {
      it: 'Obice leggero trainabile. Per comandarlo serve Combined Arms (slot Tactical Commander).',
      en: 'Light towed howitzer. You need Combined Arms (Tactical Commander slot) to fire it.',
    },
  },
  {
    id: 'mortar', name: 'Mortar', group: 'dbuild', cost: 10, image: mortarImg, nato: null, where: MENU_DBUILD,
    stats: { it: '2 AMMO', en: '2 AMMO' },
    text: {
      it: 'Mortaio: fuoco indiretto a corta distanza, costa pochissimo.',
      en: 'Mortar: short-range indirect fire, very cheap.',
    },
  },
  // Air support (AIR ASSET)
  {
    id: 'cap', name: 'CAP', subtitle: 'F-15C', group: 'air', cost: null, level: 8, image: bluePatrolImg, nato: null, where: MENU_AIR,
    stats: { it: 'Caccia aria-aria', en: 'Air-to-air fighter' },
    text: {
      it: 'Pattuglia aerea: intercetta aerei, elicotteri e droni nemici nell\'area.',
      en: 'Combat air patrol: intercepts enemy aircraft, helicopters and drones in the area.',
    },
  },
  {
    id: 'tanker', name: 'TANKER', subtitle: 'KC-135 BOOM / BASKET', group: 'air', cost: null, level: 16, image: tankerImg, nato: null, where: MENU_AIR,
    stats: { it: 'BOOM: TACAN 16Y · BASKET: TACAN 18Y', en: 'BOOM: TACAN 16Y · BASKET: TACAN 18Y' },
    text: {
      it: 'Aerocisterna. BOOM per F-16, F-15E, A-10; BASKET (sonda) per F/A-18, AV-8B, F-14. Almeno 45 NM dal nemico.',
      en: 'Tanker. BOOM for F-16, F-15E, A-10; BASKET (probe) for F/A-18, AV-8B, F-14. At least 45 NM from the enemy.',
    },
  },
  {
    id: 'cas', name: 'CAS', subtitle: 'A-10C II', group: 'air', cost: null, level: 20, image: blueCasImg, nato: null, where: MENU_AIR,
    stats: { it: 'Supporto ravvicinato', en: 'Close air support' },
    text: {
      it: 'Attacca le forze di terra nemiche intorno al punto scelto.',
      en: 'Attacks enemy ground forces around the chosen spot.',
    },
  },
  {
    id: 'drone', name: 'DRONE', subtitle: 'MQ-9', group: 'air', cost: null, level: 30, image: blueDroneImg, nato: null, where: MENU_AIR,
    stats: { it: 'Vede fino a 10 km', en: 'Spots up to 10 km' },
    text: {
      it: 'Drone da sorveglianza: gira sopra l\'area e fa comparire i nemici sulla mappa.',
      en: 'Surveillance drone: orbits the area and reveals enemies on the map.',
    },
  },
  {
    id: 'elint', name: 'ELINT', subtitle: 'C-130', group: 'air', cost: null, level: 40, image: c130Img, nato: null, where: MENU_AIR,
    stats: { it: 'Trova i SAM', en: 'Finds SAMs' },
    text: {
      it: 'Aereo spia elettronico: ascolta i radar e segna sulla mappa i SAM nemici con i loro cerchi di tiro.',
      en: 'Electronic spy plane: listens to radars and marks enemy SAMs and their range rings on the map.',
    },
  },
  {
    id: 'jstar', name: 'JSTAR', subtitle: 'C-130 GMTI', group: 'air', cost: null, level: 60, image: c130Img, nato: null, where: MENU_AIR,
    stats: { it: 'Radar terra', en: 'Ground radar' },
    text: {
      it: 'Radar che vede i mezzi a terra in movimento su un\'area molto ampia.',
      en: 'Radar that tracks moving ground vehicles over a very wide area.',
    },
  },
  {
    id: 'ewar', name: 'EWAR', subtitle: 'F/A-18C', group: 'air', cost: null, level: 70, image: blueEwarImg, nato: null, where: MENU_AIR,
    stats: { it: 'Disturbo radar', en: 'Radar jamming' },
    text: {
      it: 'Guerra elettronica: acceca i radar e i SAM nemici per aprire la strada agli attacchi.',
      en: 'Electronic warfare: blinds enemy radars and SAMs to open the way for strikes.',
    },
  },
  {
    id: 'asw', name: 'ASW', subtitle: 'Anti-sub', group: 'air', cost: null, level: 100, image: null, nato: null, where: MENU_AIR, glyph: 'asw',
    stats: { it: 'Caccia ai sottomarini', en: 'Submarine hunter' },
    text: {
      it: 'Pattugliatore antisommergibile: cerca e attacca i sottomarini nemici.',
      en: 'Anti-submarine patrol: finds and attacks enemy submarines.',
    },
  },
  // Mark Attack
  {
    id: 'bomb', name: 'BOMB', subtitle: 'F-117', group: 'mark-attack', cost: null, level: 14, image: blueBombImg, nato: null, where: MENU_MARK,
    stats: { it: 'Un colpo, precisione massima', en: 'One hit, pinpoint' },
    text: {
      it: 'Bombardiere stealth: sgancia una bomba guidata esattamente sul punto. Per bunker, radar, hangar.',
      en: 'Stealth bomber: drops a guided bomb exactly on the spot. For bunkers, radars, hangars.',
    },
  },
  {
    id: 'strike', name: 'STRIKE', subtitle: 'F/A-18', group: 'mark-attack', cost: null, level: 50, image: fa18Img, nato: null, where: MENU_MARK,
    stats: { it: 'Missili da crociera', en: 'Cruise missiles' },
    text: {
      it: 'Caccia che lancia missili da crociera da lontano, fuori dalla portata delle difese.',
      en: 'Fighter launching cruise missiles from far away, outside the defences.',
    },
  },
  {
    id: 'cruise', name: 'CRUISE', subtitle: 'B-52', group: 'mark-attack', cost: null, level: 90, image: blueCruiseImg, nato: null, where: MENU_MARK,
    stats: { it: 'Più impatti ravvicinati', en: 'Several close impacts' },
    text: {
      it: 'Bombardiere strategico: una salva di missili cruise che colpisce più punti vicini.',
      en: 'Strategic bomber: a salvo of cruise missiles hitting several nearby points.',
    },
  },
  {
    id: 'ship', name: 'SHIP', subtitle: 'Tomahawk', group: 'mark-attack', cost: null, level: 110, image: shipImg, nato: null, where: MENU_MARK,
    stats: { it: 'Area ampia', en: 'Wide area' },
    text: {
      it: 'Attacco dal mare con missili Tomahawk: copre l\'area più grande.',
      en: 'Strike from the sea with Tomahawk missiles: it covers the biggest area.',
    },
  },
  // Logistics
  {
    id: 'fmtv', name: 'FMTV', group: 'logistics', cost: null, image: fmtvImg, nato: 'UST---', where: MENU_LOGI,
    stats: { it: 'Camion', en: 'Truck' },
    text: {
      it: 'Camion militare per munizioni e materiali lungo il fronte.',
      en: 'Military truck carrying ammo and materiel along the front.',
    },
  },
  {
    id: 'adv', name: 'ADV', group: 'logistics', cost: null, image: hmmwvMgImg, nato: 'UCRVM-', where: MENU_LOGI,
    stats: { it: 'Scorta', en: 'Escort' },
    text: {
      it: 'Mezzo armato di scorta che protegge i convogli nei settori contesi.',
      en: 'Armed escort vehicle protecting convoys in contested sectors.',
    },
  },
  {
    id: 'supply', name: 'SUPPLY', group: 'logistics', cost: null, image: fmtvImg, nato: 'USS---', where: MENU_LOGI,
    stats: { it: 'Convoglio rifornimenti', en: 'Supply convoy' },
    text: {
      it: 'Convoglio che porta carburante e materiali a una base: il segno va dentro l\'aeroporto.',
      en: 'Convoy bringing fuel and materiel to a base: put the mark inside the airfield.',
    },
  },
  {
    id: 'helisupply', name: 'HELI SUPPLY', group: 'logistics', cost: null, image: heliSupplyImg, nato: null, where: MENU_LOGI,
    stats: { it: 'Rifornimento in elicottero', en: 'Helicopter resupply' },
    text: {
      it: 'Come SUPPLY ma via aria, un pacchetto alla volta: H AIR, H AGM, H BOMB o H HELI.',
      en: 'Like SUPPLY but by air, one package at a time: H AIR, H AGM, H BOMB or H HELI.',
    },
  },
  {
    id: 'airlift-ch47', name: 'CH-47F', subtitle: 'AI airlift', group: 'logistics', cost: 50, costNote: { it: '+0,5 per munizione', en: '+0.5 per munition' }, level: 12, image: ch47Img, nato: null,
    where: { it: 'Pannello destro → Logistica → Logistica IA', en: 'Right panel → Logistics → AI logistics' },
    stats: { it: 'Anche eliporti e FARP', en: 'Also heliports and FARPs' },
    text: {
      it: 'Un Chinook IA sposta munizioni dal magazzino di una base BLUE a un\'altra.',
      en: 'An AI Chinook moves munitions from one BLUE base\'s warehouse to another.',
    },
  },
  {
    id: 'airlift-c130', name: 'C-130J', subtitle: 'AI airlift', group: 'logistics', cost: 120, costNote: { it: '+0,5 per munizione', en: '+0.5 per munition' }, level: 80, image: c130Img, nato: null,
    where: { it: 'Pannello destro → Logistica → Logistica IA', en: 'Right panel → Logistics → AI logistics' },
    stats: { it: 'Solo aeroporti con pista', en: 'Runway airports only' },
    text: {
      it: 'Un Hercules IA per i carichi grandi. Se viene abbattuto, il carico resta a terra in 15 casse da recuperare.',
      en: 'An AI Hercules for big loads. If shot down, the cargo waits on the ground in 15 crates to recover.',
    },
  },
  // Base SAM sites
  {
    id: 'patriot', name: 'Patriot', group: 'sam-site', cost: null, image: patriotImg, nato: 'UCDMH-',
    where: { it: 'Segno F10 dentro un aeroporto BLUE', en: 'F10 mark inside a BLUE airport' },
    stats: { it: 'Raggio 70 km · fino a 65.000 ft', en: 'Range 70 km · up to 65,000 ft' },
    text: {
      it: 'Lo scudo a lungo raggio. Si crea o si ripara con un volo cargo che deve atterrare nella base.',
      en: 'The long-range shield. Created or repaired by a cargo flight that must land at the base.',
    },
  },
  {
    id: 'iris-t', name: 'IRIS-T SLM', group: 'sam-site', cost: null, image: iristImg, nato: 'UCDMM-',
    where: { it: 'Segno F10 dentro un aeroporto BLUE', en: 'F10 mark inside a BLUE airport' },
    stats: { it: 'Raggio 40 km · copertura 360°', en: 'Range 40 km · 360° cover' },
    text: {
      it: 'Sistema moderno a medio raggio, ottimo anche contro missili cruise e droni.',
      en: 'Modern medium-range system, good against cruise missiles and drones too.',
    },
  },
  {
    id: 'nasams-base', name: 'NASAMS', group: 'sam-site', cost: null, image: nasamsImg, nato: 'UCDMM-',
    where: { it: 'Segno F10 dentro un aeroporto BLUE', en: 'F10 mark inside a BLUE airport' },
    stats: { it: 'Raggio 40 km · fino a 50.000 ft', en: 'Range 40 km · up to 50,000 ft' },
    text: {
      it: 'Difesa di punto con missili AMRAAM. La versione di base è più completa di quella DBUILD.',
      en: 'Point defence with AMRAAM missiles. The base version is fuller than the DBUILD one.',
    },
  },
];
