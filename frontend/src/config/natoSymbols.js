import ms from 'milsymbol';

/**
 * NATO symbols (MIL-STD-2525C / APP-6, letter SIDC) for ground units, by DCS unit type.
 *
 * BLUE (friendly, blue rectangle): every vehicle DCORE DMAS can spawn (DMAS_Config.lua spawn_blue_ground /
 * spawn_blue_inf / SAM batteries; DCS types read from the templates of the mission) plus the fixed BLUE defences.
 * RED (hostile, red diamond): every RED vehicle type of the mission (DFOW spotted units, DRED convoys, SAM sites).
 * Unknown types get the generic ground unit symbol.
 * Function ID (SIDC characters 5-10) -> what it means: see SYMBOL_LEGEND.
 *
 * Shown from NATO_MIN_ZOOM (smaller plain symbols below it), growing from NATO_MIN_SIZE to NATO_MAX_SIZE.
 */
export const NATO_MIN_ZOOM = 10;
export const NATO_MIN_SIZE = 14;
export const NATO_MAX_SIZE = 26;
const NATO_GROW_ZOOMS = 4;

/** milsymbol size at a map zoom, or 0 below NATO_MIN_ZOOM. */
export function natoSizeAt(zoom) {
  if (zoom < NATO_MIN_ZOOM) return 0;
  const grow = Math.min(1, (zoom - NATO_MIN_ZOOM) / NATO_GROW_ZOOMS);
  return NATO_MIN_SIZE + (NATO_MAX_SIZE - NATO_MIN_SIZE) * grow;
}

export const SYMBOL_LEGEND = {
  'UCATH-': 'Corazzati, cingolati, pesanti',
  'UCATL-': 'Corazzati, cingolati, leggeri',
  'UCATM-': 'Corazzati, cingolati, medi',
  'UCAT--': 'Corazzati, cingolati',
  'UCAW--': 'Corazzati, ruotati',
  'UCIZ--': 'Fanteria meccanizzata',
  'UCIM--': 'Fanteria motorizzata',
  'UCIN--': 'Fanteria anfibia (marines)',
  'UCI---': 'Fanteria',
  'UCR---': 'Ricognizione',
  'UCRVA-': 'Ricognizione corazzata',
  'UCRVM-': 'Ricognizione motorizzata',
  'UCAAA-': 'Anticarro corazzato',
  'UCAAM-': 'Anticarro motorizzato',
  'UCD---': 'Difesa aerea',
  'UCDG--': 'Difesa aerea, cannoni',
  'UCDS--': 'Difesa aerea, corto raggio (MANPADS)',
  'UCDML-': 'Difesa aerea, missili leggeri',
  'UCDMM-': 'Difesa aerea, missili medi',
  'UCDMH-': 'Difesa aerea, missili pesanti',
  'UCFHE-': 'Artiglieria, obice semovente',
  'UCFRMS': 'Artiglieria, lanciarazzi semovente',
  'UCMT--': 'Missili superficie-superficie tattici',
  'UCEC--': 'Genio, costruzioni',
  'UUMR--': 'Radar',
  'USS---': 'Rifornimenti',
  'USS3--': 'Rifornimenti, carburante',
  'UST---': 'Trasporti',
  'USX---': 'Supporto / manutenzione',
  'U-----': 'Unita\' terrestre generica',
};

// DCS unit type -> [function ID, DMAS keyword or role]. Keywords from DMAS_Config.lua.
export const TYPE_SYMBOLS = {
  // Logistics
  CHAP_M1130: ['USS---', 'SUPPLY'],
  CHAP_M1083: ['UST---', 'FMTV / SUPPLY'],
  'M978 HEMTT Tanker': ['USS3--', 'HEMTT'],
  P20_drivable: ['USX---', 'P20'],
  Land_Rover_109_S3: ['UCEC--', 'ADVC'],
  Land_Rover_101_FC: ['UCEC--', 'ADVC'],
  'M 818': ['UST---', 'camion'],
  Hummer: ['UST---', 'HMMWV disarmato'],
  // Combat vehicles
  'M1043 HMMWV Armament': ['UCRVM-', 'HMMWV'],
  AAV7: ['UCIN--', 'AAV'],
  MaxxPro_MRAP: ['UCIM--', 'MRAP'],
  CHAP_MATV: ['UCIM--', 'M-ATV'],
  VAB_Mephisto: ['UCAAA-', 'VAB'],
  'M1128 Stryker MGS': ['UCAW--', 'MGS'],
  'LAV-25': ['UCRVA-', 'LAV25'],
  CHAP_FV107: ['UCRVA-', 'SCIMITAR'],
  'M1045 HMMWV TOW': ['UCAAM-', 'TOW'],
  CHAP_FV101: ['UCATL-', 'SCORPION'],
  CHAP_M1296: ['UCIZ--', 'DRAGOON'],
  M1A2C_SEP_V3: ['UCATH-', 'MBT'],
  M1A2: ['UCATH-', 'MBT'],
  // Air defence
  Gepard: ['UCDG--', 'GEPARD'],
  Vulcan: ['UCDG--', 'VULCAN'],
  'HEMTT_C-RAM_Phalanx': ['UCDG--', 'C-RAM'],
  'M1097 Avenger': ['UCDML-', 'AVENGER'],
  'Roland ADS': ['UCDML-', 'ROLAND'],
  'Soldier stinger': ['UCDS--', 'MANPAD'],
  CHAP_IRISTSLM_STR: ['UCDMM-', 'IRIS-T SLM'],
  CHAP_IRISTSLM_LN: ['UCDMM-', 'IRIS-T SLM'],
  CHAP_IRISTSLM_CP: ['UCDMM-', 'IRIS-T SLM'],
  NASAMS_Radar_MPQ64F1: ['UCDMM-', 'NASAMS'],
  NASAMS_LN_C: ['UCDMM-', 'NASAMS'],
  NASAMS_Command_Post: ['UCDMM-', 'NASAMS'],
  'Patriot str': ['UCDMH-', 'PATRIOT'],
  'Patriot ln': ['UCDMH-', 'PATRIOT'],
  'Patriot cp': ['UCDMH-', 'PATRIOT'],
  'Patriot ECS': ['UCDMH-', 'PATRIOT'],
  'Patriot EPP': ['UCDMH-', 'PATRIOT'],
  'Patriot AMG': ['UCDMH-', 'PATRIOT'],
  'FPS-117': ['UUMR--', 'EWR'],
  'FPS-117 ECS': ['UUMR--', 'EWR'],
  // Fires
  CHAP_M142_ATACMS_M48: ['UCMT--', 'ATACMS'],
  CHAP_M142_GMLRS_M31: ['UCFRMS', 'GMLRS'],
  T155_Firtina: ['UCFHE-', 'FIRTINA'],
  // Infantry
  'Paratrooper AKS-74': ['UCR---', 'SCOUT'],
  'Soldier M4 GRG': ['UCI---', 'ASSAULTER'],
  'Soldier M4': ['UCI---', 'ASSAULTER'],
  'Soldier M249': ['UCI---', 'ASSAULTER'],
};

// RED: DCS unit type -> [function ID, system]. Every RED vehicle type of the mission (HIDC_Syria_441).
export const RED_TYPE_SYMBOLS = {
  // Tanks
  'T-72B3': ['UCATH-', 'T-72'],
  'T-80B': ['UCATH-', 'T-80'],
  'T-90': ['UCATH-', 'T-90'],
  CHAP_T90M: ['UCATH-', 'T-90M'],
  CHAP_T64BV: ['UCATH-', 'T-64'],
  ZTZ96B: ['UCATH-', 'ZTZ-96'],
  T62M: ['UCATM-', 'T-62'],
  CHAP_BMPT: ['UCAT--', 'BMPT'],
  // Infantry fighting vehicles / APC
  'BMP-2': ['UCIZ--', 'BMP-2'],
  'BMP-3': ['UCIZ--', 'BMP-3'],
  CHAP_BMP3_ERA: ['UCIZ--', 'BMP-3'],
  'BMD-1': ['UCIZ--', 'BMD-1'],
  ZBD04A: ['UCIZ--', 'ZBD-04'],
  'BTR-82A': ['UCIZ--', 'BTR-82'],
  'BTR-80': ['UCIZ--', 'BTR-80'],
  'BTR-70': ['UCIZ--', 'BTR-70'],
  // Recon / anti-tank
  'BRDM-2': ['UCRVA-', 'BRDM-2'],
  'BRDM-2_malyutka': ['UCAAA-', 'BRDM-2 Malyutka'],
  // Air defence: guns
  '2S6 Tunguska': ['UCDG--', 'Tunguska'],
  'ZSU-23-4 Shilka': ['UCDG--', 'Shilka'],
  ZSU_57_2: ['UCDG--', 'ZSU-57'],
  'HL_ZU-23': ['UCDG--', 'ZU-23'],
  tt_KORD: ['UCDG--', 'KORD'],
  // Air defence: short range missiles
  CHAP_PantsirS1: ['UCDML-', 'Pantsir'],
  CHAP_TorM2: ['UCDML-', 'Tor'],
  'Tor 9A331': ['UCDML-', 'Tor'],
  'Osa 9A33 ln': ['UCDML-', 'Osa'],
  'Strela-1 9P31': ['UCDML-', 'Strela-1'],
  'HQ-7_LN_SP': ['UCDML-', 'HQ-7'],
  'SA-18 Igla manpad': ['UCDS--', 'Igla'],
  // Air defence: SAM sites
  'SA-11 Buk LN 9A310M1': ['UCDMM-', 'SA-11'],
  'SA-11 Buk SR 9S18M1': ['UCDMM-', 'SA-11'],
  'SA-11 Buk CC 9S470M1': ['UCDMM-', 'SA-11'],
  'S-300PS 5P85C ln': ['UCDMH-', 'SA-10'],
  'S-300PS 5P85D ln': ['UCDMH-', 'SA-10'],
  'S-300PS 40B6M tr': ['UCDMH-', 'SA-10'],
  'S-300PS 40B6MD sr': ['UCDMH-', 'SA-10'],
  'S-300PS 64H6E sr': ['UCDMH-', 'SA-10'],
  'S-300PS 54K6 cp': ['UCDMH-', 'SA-10'],
  'S-300PS 5H63C 30H6_tr': ['UCDMH-', 'SA-10'],
  'S-200_Launcher': ['UCDMH-', 'SA-5'],
  RPC_5N62V: ['UCDMH-', 'SA-5'],
  // Radars
  'p-19 s-125 sr': ['UUMR--', 'P-19'],
  RLS_19J6: ['UUMR--', '19J6'],
  // Fires
  'SAU Akatsia': ['UCFHE-', 'Akatsia'],
  CHAP_9K720_HE: ['UCMT--', 'Iskander'],
  // Logistics
  'KAMAZ Truck': ['UST---', 'KAMAZ'],
  'Ural-375': ['UST---', 'Ural'],
  ural_4230_civil_b: ['UST---', 'Ural'],
  ural_4230_civil_t: ['UST---', 'Ural'],
  'ATZ-10': ['USS3--', 'ATZ-10'],
  // Infantry
  'Infantry AK Ins': ['UCI---', 'Fanteria'],
};

const GENERIC = 'U-----';

/** Ground SIDC (15 characters) for a DCS unit type: friendly (BLUE) or hostile (RED). */
export function sidcForType(type, side = 'blue') {
  const table = side === 'red' ? RED_TYPE_SYMBOLS : TYPE_SYMBOLS;
  const fn = table[type]?.[0] || GENERIC;
  return `S${side === 'red' ? 'H' : 'F'}GP${fn}-----`;
}

// Below this size the transport wheel is drawn as a plain rim (see symbolImage).
const WHEEL_MIN_SIZE = 24;

const cache = new Map();

/**
 * Pre-rendered symbol (canvas + anchor in CSS px), cached per type, size and state.
 * @param {string} type DCS unit type
 * @param {number} size symbol size (milsymbol `size`, ~ frame height x 1.3)
 * @param {{ selected?: boolean, side?: 'blue'|'red' }} [state]
 */
export function symbolImage(type, size, { selected = false, side = 'blue' } = {}) {
  const sidc = sidcForType(type, side);
  const px = Math.max(8, Math.round(size));
  const key = `${sidc}|${px}|${selected ? 1 : 0}`;
  let entry = cache.get(key);
  if (!entry) {
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    // Transport wheel (circle + three spokes) below WHEEL_MIN_SIZE: the spokes merge into a blot, so the frame is
    // drawn empty and only the wheel rim is added on top.
    const simpleWheel = sidc.slice(4, 10) === 'UST---' && px < WHEEL_MIN_SIZE;
    const stroke = Math.max(3, 130 / px);
    // Small symbols: lines thickened to ~1.3 screen px (milsymbol draws them on a 200-unit grid scaled by size/100),
    // otherwise they come out as faint half-pixel lines.
    const symbol = new ms.Symbol(simpleWheel ? `${sidc.slice(0, 4)}U----------` : sidc, {
      size: px,
      strokeWidth: stroke,
      outlineWidth: selected ? 2.5 : 1,
      outlineColor: selected ? '#fde68a' : 'rgba(11,18,32,0.9)',
    });
    const canvas = symbol.asCanvas(dpr);
    const anchor = symbol.getAnchor();
    if (simpleWheel) {
      // Same rim as the milsymbol icon: radius 18.5 units at the centre of the 200-unit icon grid (the anchor).
      const ctx = canvas.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0); // milsymbol leaves its icon-grid transform on the context
      const k = (px / 100) * dpr;
      ctx.beginPath();
      ctx.arc(anchor.x * dpr, anchor.y * dpr, 18.5 * k, 0, Math.PI * 2);
      ctx.strokeStyle = 'black';
      ctx.lineWidth = stroke * k;
      ctx.stroke();
    }
    // Drawn at the canvas' own size (whole device pixels): any rescaling blurs it.
    entry = { canvas, ax: anchor.x, ay: anchor.y, w: canvas.width / dpr, h: canvas.height / dpr, dpr };
    cache.set(key, entry);
  }
  return entry;
}

// SAM systems located by ELINT (DMAS_Module_Elint.lua SAM_TYPES labels, see components/map/elintMez.js) -> air
// defence function: long range heavy, medium, short range light. Unknown labels: generic air defence.
export const ELINT_SAM_SYMBOLS = {
  'SA-5': 'UCDMH-',
  'SA-10': 'UCDMH-',
  'SA-12': 'UCDMH-',
  'SA-20': 'UCDMH-',
  'SA-2': 'UCDMM-',
  'SA-3': 'UCDMM-',
  'SA-6': 'UCDMM-',
  'SA-11': 'UCDMM-',
  'SA-17': 'UCDMM-',
  'SA-8': 'UCDML-',
  'SA-9': 'UCDML-',
  'SA-13': 'UCDML-',
  'SA-15': 'UCDML-',
  'SA-19': 'UCDML-',
  'SA-22': 'UCDML-',
  'HQ-7': 'UCDML-',
};

const svgCache = new Map();

/**
 * NATO hostile symbol of an ELINT SAM site as SVG markup (vector: sharp at any size), with its size in CSS px.
 * The SVG is generated by milsymbol from a fixed code table, never from contact data.
 */
export function elintSamSvg(label, size) {
  const fn = ELINT_SAM_SYMBOLS[String(label || '').trim().toUpperCase()] || 'UCD---';
  const px = Math.max(8, Math.round(size));
  const key = `${fn}|${px}`;
  let entry = svgCache.get(key);
  if (!entry) {
    const symbol = new ms.Symbol(`SHGP${fn}-----`, {
      size: px,
      strokeWidth: Math.max(3, 130 / px),
      outlineWidth: 1,
      outlineColor: 'rgba(11,18,32,0.9)',
    });
    const dims = symbol.getSize();
    entry = { svg: symbol.asSVG(), w: dims.width, h: dims.height };
    svgCache.set(key, entry);
  }
  return entry;
}
