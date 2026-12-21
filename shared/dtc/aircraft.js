/**
 * DTC aircraft registry and map layers.
 *
 * Every structure, limit and default below is taken from the DTC pages that ship
 * with DCS (CoreMods/aircraft/<type>/DTC/*.lua, DCS 2.9.34). New map objects are
 * built exactly like the Mission Editor builds them when you click on its map,
 * so a cartridge edited here loads in DCS like one edited in the game.
 *
 * A layer describes one kind of map object:
 *   kind        point | polyline | polygon | threat | orbit
 *   collections(data)  -> [{ key, label, items, parent }] the live arrays it edits
 *   vertices(item)     -> [{x, y}] for shapes (polyline/polygon)
 *   create(ctx)        -> new item; ctx = { x, y, alt, lat, lon, items, data, options }
 *   createVertex(ctx)  -> new vertex for shapes
 *   renumber(items)    -> fixes ids/numbers after an insert or delete
 *   maxItems / maxVertices / minVertices
 *   allowFields  protected field names this layer lets updateMapItem set
 *   uploadFlag  path of the page's "Do not upload tab data" box (mirror_*): DCS
 *               saves it false on every page that holds data, so edits clear it
 *   onRemove(item, data) extra cleanup when an item is deleted
 *
 * Distances are metres and DCS x/y are metres (x = north, y = east) unless noted.
 */

import catalogs from './defaults/catalogs.json' with { type: 'json' };

export const F16_THREAT_PRESETS = Object.freeze(catalogs.f16ThreatPoints);
export const F18_MEZ_PRESETS = Object.freeze(catalogs.f18MezThreats);

const FT_PER_M = 3.280839895;
const NM = 1852;

const isPresent = (item) => item !== null && item !== undefined;

/** Lowest integer in [lo, hi] not used by `key` in items (null holes ignored). */
function firstFreeNumber(items, key, lo, hi) {
  const used = new Set(items.filter(isPresent).map((item) => Number(item[key])));
  for (let n = lo; n <= hi; n += 1) {
    if (!used.has(n)) return n;
  }
  return null;
}

/** First empty slot (null hole or end) of a sparse 1-based collection. */
function firstFreeSlot(items, max) {
  for (let i = 0; i < max; i += 1) {
    if (!isPresent(items[i])) return i;
  }
  return null;
}

const one = (key, label, items, parent) => [{ key, label, items, parent }];

// ---------------------------------------------------------------- F-16C ---

const f16Layers = [
  {
    id: 'NAV_PTS',
    label: 'Steerpoints (STPT 1-25)',
    kind: 'point',
    maxItems: 25,
    collections: (d) => one('MPD', 'Steerpoints', d.MPD.NAV_PTS, d.MPD),
    uploadFlag: ['MPD', 'mirror_NAV_PTS'],
    create({ x, y, alt = 0, items, options = {} }) {
      const n = items.length + 1;
      return {
        number: n,
        id: `STPT${n}`,
        idOA1: `OA1${n}`,
        idOA2: `OA2${n}`,
        idOA1_Line: `OA1${n}Line`,
        idOA2_Line: `OA2${n}Line`,
        x,
        y,
        alt,
        routeAltitude: 2000,
        speed: 790,
        note: '',
        R1: false,
        R2: false,
        R3: false,
        TOS: -1,
        isTOSEnabled: false,
        FIX_Time: false,
        altitudeType: 1,
        velocityType: 3,
        type: ['STPT', 'IP', 'TGT'].includes(options.type) ? options.type : 'STPT',
        isOAP_1: false,
        isOAP_2: false,
        OAP_1_Range: 0,
        OAP_2_Range: 0,
        OAP_1_Bearing: 0,
        OAP_2_Bearing: 0,
        OAP_1_X: 0,
        OAP_2_X: 0,
        OAP_1_Y: 0,
        OAP_2_Y: 0,
        OAP_1_Alt: 0,
        OAP_2_Alt: 0,
        OAP_1_DeltaX: 0,
        OAP_2_DeltaX: 0,
        OAP_1_DeltaY: 0,
        OAP_2_DeltaY: 0,
      };
    },
    renumber(items) {
      items.forEach((p, i) => {
        const n = i + 1;
        Object.assign(p, {
          number: n,
          id: `STPT${n}`,
          idOA1: `OA1${n}`,
          idOA2: `OA2${n}`,
          idOA1_Line: `OA1${n}Line`,
          idOA2_Line: `OA2${n}Line`,
        });
      });
    },
    itemLabel: (p) => `${p.number} ${p.type || 'STPT'}`,
  },
  {
    id: 'DEST',
    label: 'Destinations (81-99)',
    kind: 'point',
    maxItems: 19,
    collections: (d) => one('MPD', 'Destinations', d.MPD.DEST, d.MPD),
    uploadFlag: ['MPD', 'mirror_DEST'],
    create({ x, y, alt = 0, items }) {
      const n = items.length + 1;
      return { number: n, id: `DEST${n + 80}`, x, y, alt, text: `D${n + 80}`, note: '' };
    },
    renumber(items) {
      items.forEach((p, i) => {
        const n = i + 1;
        const defaultText = /^D\d+$/.test(p.text || '');
        Object.assign(p, { number: n, id: `DEST${n + 80}` });
        if (defaultText) p.text = `D${n + 80}`;
      });
    },
    itemLabel: (p) => p.text || `D${p.number + 80}`,
  },
  {
    id: 'GEO_LINES',
    label: 'Geo lines (31-55, lines L1-L4)',
    kind: 'point',
    maxItems: 25,
    collections: (d) => one('MPD', 'Geo line points', d.MPD.GEO_LINES, d.MPD),
    uploadFlag: ['MPD', 'mirror_GEO_LINES'],
    create({ x, y, alt = 0, items, options = {} }) {
      const n = items.length + 1;
      const line = Number(options.line) || 1;
      return {
        number: n,
        id: `GEO_LINES${n + 30}`,
        x,
        y,
        alt,
        L1: line === 1,
        L2: line === 2,
        L3: line === 3,
        L4: line === 4,
        note: '',
      };
    },
    renumber(items) {
      items.forEach((p, i) => Object.assign(p, { number: i + 1, id: `GEO_LINES${i + 31}` }));
    },
    itemLabel: (p) => String(p.number + 30),
    // The cockpit joins, in table order, the points flagged for each line.
    derivedLines(items) {
      return [1, 2, 3, 4].map((line) => ({
        key: `L${line}`,
        label: `Line ${line}`,
        points: items.filter((p) => isPresent(p) && p[`L${line}`] === true),
      }));
    },
  },
  {
    id: 'THREAT_PTS',
    label: 'Threat points (56-70)',
    kind: 'threat',
    maxItems: 15,
    collections: (d) => one('MPD', 'Threat points', d.MPD.THREAT_PTS, d.MPD),
    uploadFlag: ['MPD', 'mirror_THREAT_PTS'],
    create({ x, y, alt = 0, items, options = {} }) {
      const n = items.length + 1;
      const defNum = Math.min(Math.max(Number(options.def_num) || 1, 1), F16_THREAT_PRESETS.length);
      const preset = F16_THREAT_PRESETS[defNum - 1];
      const custom = defNum === 1;
      return {
        number: n,
        id: `THREAT_PTS${n + 55}`,
        x,
        y,
        threatName: custom && options.threatName ? String(options.threatName) : preset.name,
        radius: custom && Number(options.radius) > 0 ? Number(options.radius) : preset.detectionRange,
        alt: preset.altitude,
        elev: alt,
        text: options.text !== undefined ? String(options.text) : preset.default_text,
        ring: options.ring !== false,
        def_num: defNum,
      };
    },
    renumber(items) {
      items.forEach((p, i) => Object.assign(p, { number: i + 1, id: `THREAT_PTS${i + 56}` }));
    },
    radiusMeters: (p) => (p.ring === false ? 0 : Number(p.radius) || 0),
    itemLabel: (p) => p.text || p.threatName,
  },
];

// -------------------------------------------------------------- F/A-18C ---

const F18_MAX_WYPT = 59;
const F18_MAX_CORRIDORS = 7;
const F18_MAX_CORRIDOR_POINTS = 14;
const F18_MAX_FAOR_FLOT = 3;
const F18_MAX_FAOR_FLOT_POINTS = 7;

function f18ShapeLayer({ id, label, prefix, max, maxVertices, get }) {
  return {
    id,
    label,
    kind: 'polyline',
    maxItems: max,
    maxVertices,
    minVertices: 1,
    sparse: true,
    collections: (d) => one('SA', label, get(d), d.SA),
    vertices: (item) => item.points,
    create({ x, y, items }) {
      const slot = firstFreeSlot(items, max);
      if (slot === null) return null;
      const num = slot + 1;
      return {
        slot,
        item: { id: `${prefix}_${num}`, num, note: '', points: [{ id: `${prefix}_${num}_PT_1`, x, y }] },
      };
    },
    createVertex: ({ x, y }) => ({ id: '', x, y }),
    renumberVertices(item) {
      item.points.forEach((pt, i) => {
        pt.id = `${prefix}_${item.num}_PT_${i + 1}`;
      });
    },
    itemLabel: (item) => `${prefix}${item.num}`,
  };
}

const f18Layers = [
  {
    id: 'NAV_PTS',
    label: 'Waypoints (WYPT 1-59)',
    kind: 'point',
    maxItems: F18_MAX_WYPT,
    collections: (d) => one('WYPT', 'Waypoints', d.WYPT.NAV_PTS, d.WYPT),
    uploadFlag: ['WYPT', 'mirror_NAV_PTS'],
    // A deleted waypoint also leaves the three routes (ROUTE SEQ page).
    onRemove(item, data) {
      (data.WYPT.NAV_ROUTE || []).forEach((route) => {
        if (route && !Array.isArray(route)) delete route[item.id];
      });
    },
    create({ x, y, alt = 0, items, options = {} }) {
      const num = options.wypt_num && !items.some((p) => p.wypt_num === Number(options.wypt_num))
        ? Number(options.wypt_num)
        : firstFreeNumber(items, 'wypt_num', 1, F18_MAX_WYPT);
      if (num === null) return null;
      return {
        id: `STPT${num}`,
        idOA: `OA${num}`,
        idOA_Line: `OA${num}Line`,
        wypt_num: num,
        x,
        y,
        alt,
        note: '',
        R1: false,
        R2: false,
        R3: false,
        altitudeType: 1,
        velocityType: 3,
        text_note: '',
        isOA: false,
        OA_Range: 0,
        OA_Bearing: 0,
        OA_X: 0,
        OA_Y: 0,
        OA_Alt: 0,
        OA_DeltaX: 0,
        OA_DeltaY: 0,
        OA_Bearing_Units: 1,
        OA_Range_Units: 1,
        OA_Elevation_Units: 1,
      };
    },
    sortKey: 'wypt_num',
    itemLabel: (p) => `WP${p.wypt_num}`,
  },
  {
    id: 'GPS_WYPT',
    label: 'GPS waypoints (1-200)',
    kind: 'point',
    maxItems: 200,
    collections: (d) => one('GPS_WYPT', 'GPS waypoints', d.GPS_WYPT, d),
    create({ x, y, alt = 0, items, options = {} }) {
      const table = Number(options.table) === 2 ? 2 : 1;
      const num = table === 2
        ? firstFreeNumber(items, 'wypt_num', 101, 200)
        : firstFreeNumber(items, 'wypt_num', 1, 100);
      if (num === null) return null;
      return { id: `GPS_WYPT${num}`, wypt_num: num, x, y, alt, text: `GW${num}`, note: '' };
    },
    sortKey: 'wypt_num',
    itemLabel: (p) => p.text || `GW${p.wypt_num}`,
  },
  {
    id: 'CAP_PTS',
    label: 'CAP points',
    kind: 'orbit',
    maxItems: 9,
    collections: (d) => one('SA', 'CAP points', d.SA.CAP_PTS, d.SA),
    create({ x, y, items, options = {} }) {
      const maxId = items.reduce((max, p) => {
        const m = /^CAP_PTS_(\d+)$/.exec(p?.id || '');
        return m ? Math.max(max, Number(m[1])) : max;
      }, 0);
      return {
        id: `CAP_PTS_${maxId + 1}`,
        num: items.length + 1,
        x,
        y,
        course: Number(options.course) || 0,
        length: Number(options.length) || 10 * NM,
        diameter: Number(options.diameter) || 5 * NM,
        turn_direction: options.turn_direction === 'Right' ? 'Right' : 'Left',
        note: '',
      };
    },
    renumber(items) {
      items.forEach((p, i) => {
        p.num = i + 1;
      });
    },
    itemLabel: (p) => `CAP${p.num}`,
  },
  f18ShapeLayer({
    id: 'CORRIDORS',
    label: 'Corridors',
    prefix: 'CORR',
    max: F18_MAX_CORRIDORS,
    maxVertices: F18_MAX_CORRIDOR_POINTS,
    get: (d) => d.SA.CORRIDORS,
  }),
  f18ShapeLayer({
    id: 'FAOR',
    label: 'FAOR',
    prefix: 'FAOR',
    max: F18_MAX_FAOR_FLOT,
    maxVertices: F18_MAX_FAOR_FLOT_POINTS,
    get: (d) => {
      d.SA.FAOR_FLOT.FAOR ??= [];
      return d.SA.FAOR_FLOT.FAOR;
    },
  }),
  f18ShapeLayer({
    id: 'FLOT',
    label: 'FLOT',
    prefix: 'FLOT',
    max: F18_MAX_FAOR_FLOT,
    maxVertices: F18_MAX_FAOR_FLOT_POINTS,
    get: (d) => {
      d.SA.FAOR_FLOT.FLOT ??= [];
      return d.SA.FAOR_FLOT.FLOT;
    },
  }),
  {
    id: 'MEZ_THRTS',
    label: 'MEZ threats',
    kind: 'threat',
    maxItems: 40,
    collections: (d) => one('SA', 'MEZ threats', d.SA.MEZ_THRTS, d.SA),
    uploadFlag: ['SA', 'mirror_MEZ_THRTS'],
    create({ x, y, items, options = {} }) {
      const n = items.length + 1;
      // Index 0 is the editor's "Custom" entry (20 NM, level 1); 1.. are the presets.
      const preset = Number(options.preset) > 0 ? F18_MEZ_PRESETS[Number(options.preset) - 1] : null;
      return {
        id: `MEZ_THRTS_${n}`,
        num: n,
        x,
        y,
        text: options.text !== undefined ? String(options.text) : (preset ? preset.default_text : ''),
        threat_type: preset ? preset.name : 'Custom',
        threat_ring_radius: Number(options.radiusNm) > 0
          ? Number(options.radiusNm)
          : (preset ? preset.detectionRange / NM : 20),
        threat_level: preset ? preset.lvl : (Number(options.level) || 1),
      };
    },
    renumber(items) {
      items.forEach((p, i) => Object.assign(p, { num: i + 1, id: `MEZ_THRTS_${i + 1}` }));
    },
    radiusMeters: (p) => (Number(p.threat_ring_radius) || 0) * NM,
    itemLabel: (p) => p.text || p.threat_type,
  },
];

// --------------------------------------------------------------- AH-64D ---

const AH64_MISSIONS = [['Mission_1', 'Mission 1'], ['Mission_2', 'Mission 2']];
const AH64_POINT_CLASSES = {
  WPTHZ: { label: 'Waypoints / hazards', min: 1, max: 50, letter: 'W', defaultId: 6 },
  CTRLM: { label: 'Control measures', min: 51, max: 49, letter: 'C', defaultId: 54 },
  TGT: { label: 'Targets / threats', min: 1, max: 50, letter: 'T', defaultId: 1 },
};
export const AH64_POINT_TYPES = Object.freeze(catalogs.ah64PointTypes);
export const AH64_LINE_TYPES = Object.freeze(['BL', 'FEBA', 'FLET', 'FLOT', 'FSCL', 'LD', 'PL']);

function ah64Missions(d, pick) {
  return AH64_MISSIONS.map(([key, label]) => {
    const mission = d.NAV[key];
    const { items, parent } = pick(mission);
    return { key, label, items, parent };
  });
}

function ah64PointLayer(cls) {
  const def = AH64_POINT_CLASSES[cls];
  return {
    id: cls,
    label: def.label,
    kind: 'point',
    maxItems: def.max,
    collections: (d) => ah64Missions(d, (m) => ({ items: m.Points[cls].POINTS, parent: m.Points[cls] })),
    create({ x, y, alt = 0, items, parent, options = {} }) {
      const num = firstFreeNumber(items, 'num', def.min, def.min + def.max - 1);
      if (num === null) return null;
      const typeId = Number(options.id) || def.defaultId;
      // GetTypeLitera(): waypoint ids above 6 (towers, wires) are hazards.
      const letter = cls === 'WPTHZ' && typeId > 6 ? 'H' : def.letter;
      // Partitions only load into the aircraft when enabled.
      parent.isEnabled = true;
      return {
        num,
        id: typeId,
        note: '',
        text: `${letter}${num < 10 ? '0' : ''}${num}`,
        x,
        y,
        alt,
      };
    },
    sortKey: 'num',
    // `id` is the point type (LZ, tower, SA-8...), not an identifier: editable.
    allowFields: ['id'],
    itemLabel: (p) => p.text,
  };
}

function ah64RectLayer({ id, label, max, pick }) {
  return {
    id,
    label,
    kind: 'polygon',
    maxItems: max,
    minVertices: 4,
    maxVertices: 4,
    rectangle: true,
    collections: (d) => ah64Missions(d, pick),
    vertices: (item) => item.vertices,
    // Built from two opposite corners like the Mission Editor (min side 250 m).
    create({ x, y, options = {} }) {
      const x2 = Number.isFinite(options.x2) ? options.x2 : x + 2000;
      const y2 = Number.isFinite(options.y2) ? options.y2 : y + 2000;
      const M = 250;
      const signX = x2 >= x ? 1 : -1;
      const signY = y2 >= y ? 1 : -1;
      const w = Math.max(Math.abs(x2 - x), M) * signX;
      const h = Math.max(Math.abs(y2 - y), M) * signY;
      return {
        note: '',
        vertices: [
          { x, y },
          { x: x + w, y },
          { x: x + w, y: y + h },
          { x, y: y + h },
        ],
        caption_pos: [],
        center_pos: { x: 0, y: 0 },
      };
    },
    itemLabel: (item, i) => `${id} ${i + 1}`,
  };
}

const ah64Layers = [
  ah64PointLayer('WPTHZ'),
  ah64PointLayer('CTRLM'),
  ah64PointLayer('TGT'),
  {
    id: 'Lines',
    label: 'Lines (FLOT, FEBA, PL...)',
    kind: 'polyline',
    maxItems: 15,
    minVertices: 2,
    maxVertices: 4,
    collections: (d) => ah64Missions(d, (m) => ({ items: m.Lines, parent: m })),
    vertices: (item) => item.vertices,
    create({ x, y, options = {} }) {
      const typeNum = Math.min(Math.max(Number(options.type_num) || 4, 1), AH64_LINE_TYPES.length);
      const second = Number.isFinite(options.x2) ? { x: options.x2, y: options.y2 } : { x: x + 2000, y };
      return {
        type_num: typeNum,
        text: typeNum === 7 ? String(options.text || '').slice(0, 3) : '',
        note: '',
        vertices: [{ x, y }, second],
      };
    },
    createVertex: ({ x, y }) => ({ x, y }),
    itemLabel: (item) => AH64_LINE_TYPES[(item.type_num || 1) - 1] + (item.text ? ` ${item.text}` : ''),
  },
  ah64RectLayer({ id: 'Areas', label: 'Areas', max: 12, pick: (m) => ({ items: m.Areas, parent: m }) }),
  ah64RectLayer({ id: 'PFZ', label: 'Priority fire zones', max: 8, pick: (m) => ({ items: m.Zones.PFZ, parent: m.Zones }) }),
  ah64RectLayer({ id: 'NFZ', label: 'No fire zones', max: 8, pick: (m) => ({ items: m.Zones.NFZ, parent: m.Zones }) }),
];

// --------------------------------------------------------------- F-14BU ---

const F14_MAX_PLANS = 12;
const F14_MAX_WAYPOINTS = 50;
const F14_MAX_LINES = 4;
const F14_MAX_LINE_PTS = 9;
const F14_MAX_CLOSED_LINE_PTS = 8;
const F14_NAME_MAXLEN = 8;

// Plan 1 is the mission route: the DTC page does not let you place points in it.
function f14Plans(d, pick) {
  const out = [];
  for (let i = 1; i < Math.min(d.NAV.length, F14_MAX_PLANS); i += 1) {
    const plan = d.NAV[i];
    const { items, parent } = pick(plan);
    out.push({ key: `plan${i + 1}`, label: plan.name || `Plan ${i + 1}`, items, parent });
  }
  return out;
}

const f14Point = (base, { x, y, alt = 0, lat, lon }) => ({
  ...base,
  x,
  y,
  lat: Math.round(lat * 1e6) / 1e6,
  lon: Math.round(lon * 1e6) / 1e6,
  elev: Math.round(alt * FT_PER_M),
});

const f14Layers = [
  {
    id: 'waypoints',
    label: 'Waypoints',
    kind: 'point',
    maxItems: F14_MAX_WAYPOINTS,
    collections: (d) => f14Plans(d, (p) => ({ items: p.waypoints, parent: p })),
    create: (ctx) => Object.assign(
      f14Point({ name: String(ctx.options?.name || `WP${ctx.items.length + 1}`).slice(0, F14_NAME_MAXLEN) }, ctx),
      { spd: 0, tot: '' },
    ),
    storesLatLon: true,
    elevationFeet: true,
    itemLabel: (p) => p.name,
  },
  {
    id: 'additional_points',
    label: 'Additional points',
    kind: 'point',
    maxItems: 20,
    collections: (d) => f14Plans(d, (p) => ({ items: p.additional_points, parent: p })),
    create: (ctx) => f14Point({ name: String(ctx.options?.name || `AP${ctx.items.length + 1}`).slice(0, F14_NAME_MAXLEN) }, ctx),
    storesLatLon: true,
    elevationFeet: true,
    itemLabel: (p) => p.name,
  },
  {
    id: 'lines',
    label: 'Lines',
    kind: 'polyline',
    maxItems: F14_MAX_LINES,
    minVertices: 1,
    maxVertices: F14_MAX_LINE_PTS,
    collections: (d) => f14Plans(d, (p) => ({ items: p.lines, parent: p })),
    vertices: (item) => item.points,
    closed: (item) => item.closed === true,
    maxVerticesFor: (item) => (item.closed ? F14_MAX_CLOSED_LINE_PTS : F14_MAX_LINE_PTS),
    create: (ctx) => ({ points: [f14Point({}, ctx)], closed: ctx.options?.closed === true }),
    createVertex: (ctx) => f14Point({}, ctx),
    storesLatLon: true,
    elevationFeet: true,
    itemLabel: (item, i) => `Line ${i + 1}`,
  },
];

// -------------------------------------------------------------- registry --

export const AIRCRAFT = Object.freeze({
  'fa-18c': Object.freeze({
    id: 'fa-18c',
    label: 'F/A-18C Hornet',
    dcsType: 'FA-18C_hornet',
    terrainPaths: [['terrain'], ['WYPT', 'terrain']],
    namePaths: [['name']],
    layers: f18Layers,
  }),
  'f-16c': Object.freeze({
    id: 'f-16c',
    label: 'F-16C Viper',
    dcsType: 'F-16C_50',
    terrainPaths: [['terrain'], ['MPD', 'terrain']],
    namePaths: [['name']],
    layers: f16Layers,
  }),
  'ah-64d': Object.freeze({
    id: 'ah-64d',
    label: 'AH-64D Apache',
    dcsType: 'AH-64D_BLK_II',
    terrainPaths: [['terrain']],
    namePaths: [['name']],
    layers: ah64Layers,
  }),
  'f-14bu': Object.freeze({
    id: 'f-14bu',
    label: 'F-14B(U) Tomcat',
    dcsType: 'F-14BU',
    terrainPaths: [],
    // The F-14 page shows its own cartridge name in the cockpit (data.cartridge_name).
    namePaths: [['name'], ['cartridge_name']],
    layers: f14Layers,
  }),
});

export const AIRCRAFT_IDS = Object.freeze(Object.keys(AIRCRAFT));

export function getAircraft(aircraftId) {
  const aircraft = AIRCRAFT[aircraftId];
  if (!aircraft) throw new Error(`Unknown DTC aircraft "${aircraftId}"`);
  return aircraft;
}

export function aircraftByDcsType(dcsType) {
  return Object.values(AIRCRAFT).find((a) => a.dcsType === dcsType) || null;
}

export function getLayer(aircraftId, layerId) {
  const layer = getAircraft(aircraftId).layers.find((l) => l.id === layerId);
  if (!layer) throw new Error(`Unknown layer "${layerId}" for ${aircraftId}`);
  return layer;
}
