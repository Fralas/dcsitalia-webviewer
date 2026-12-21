import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { test } from 'node:test';
import {
  AH64_POINT_TYPES,
  AIRCRAFT_IDS,
  addMapItem,
  addVertex,
  createCartridge,
  describeLayers,
  fillMissingDefaults,
  moveMapItem,
  parseCartridge,
  removeMapItem,
  removeVertex,
  serializeCartridge,
  setCartridgeName,
  toFeatureCollection,
  updateMapItem,
  validateCartridgeName,
} from '../index.js';

const read = (url) => fs.readFileSync(url, 'utf8');
const defaults = Object.fromEntries(
  AIRCRAFT_IDS.map((id) => [id, JSON.parse(read(new URL(`../defaults/${id}.json`, import.meta.url)))]),
);
// Cartridges saved by DCS 2.9.34 from its own DTC manager (Syria), one per aircraft.
const sample = (id) => zlib.gunzipSync(fs.readFileSync(new URL(`./fixtures/schema_${id}.dtc.gz`, import.meta.url))).toString('utf8');
const SAMPLES = { 'f-16c': sample('f16'), 'fa-18c': sample('f18'), 'ah-64d': sample('ah64'), 'f-14bu': sample('f14bu') };
const f14Sample = SAMPLES['f-14bu'];

// Somewhere over Syria (near Bassel Al-Assad) and a second point to the east.
const A = { lat: 35.4, lon: 35.95, alt: 50 };
const B = { lat: 35.5, lon: 36.3 };
const C = { lat: 35.2, lon: 36.4 };

const near = (feature, pos) => {
  const [lon, lat] = feature.geometry.coordinates;
  return Math.abs(lat - pos.lat) < 1e-7 && Math.abs(lon - pos.lon) < 1e-7;
};

// ---------------------------------------------------------- envelope ----

test('a new cartridge equals the DCS defaults plus name and terrain', () => {
  for (const id of AIRCRAFT_IDS) {
    const c = createCartridge(id, defaults[id], { name: 'TEST 1' });
    assert.equal(c.type, defaults[id].type);
    assert.equal(c.name, 'TEST 1');
    assert.deepEqual(Object.keys(c.data).sort(), Object.keys(defaults[id].data).sort());
  }
  const f16 = createCartridge('f-16c', defaults['f-16c']);
  assert.equal(f16.data.terrain, 'Syria');
  assert.equal(f16.data.MPD.terrain, 'Syria');
  const f14 = createCartridge('f-14bu', defaults['f-14bu'], { name: 'VF-31' });
  assert.equal(f14.data.cartridge_name, 'VF-31');
  assert.equal(f14.data.name, 'VF-31');
  // DCS stores the cartridge name in data.name too.
  assert.equal(f16.data.name, 'F-16C_50 DTC');
});

test('defaults are not mutated by edits', () => {
  const before = JSON.stringify(defaults['fa-18c']);
  const c = createCartridge('fa-18c', defaults['fa-18c']);
  addMapItem('fa-18c', c, { layer: 'NAV_PTS', collection: 'WYPT' }, A);
  assert.equal(JSON.stringify(defaults['fa-18c']), before);
});

test('an F-14 cartridge saved by DCS survives parse + serialize unchanged', () => {
  const { aircraftId, cartridge } = parseCartridge(f14Sample);
  assert.equal(aircraftId, 'f-14bu');
  assert.deepEqual(JSON.parse(serializeCartridge(cartridge)), JSON.parse(f14Sample));
});

test('cartridges saved by DCS survive parse + serialize unchanged (all aircraft)', () => {
  for (const [id, text] of Object.entries(SAMPLES)) {
    const { aircraftId, cartridge } = parseCartridge(text);
    assert.equal(aircraftId, id);
    assert.deepEqual(JSON.parse(serializeCartridge(cartridge)), JSON.parse(text), id);
  }
});

test('defaults have exactly the structure of DCS-saved cartridges', () => {
  // Same keys at every object level (map collections excluded: they hold the samples' content).
  const shape = (o, depth = 0) => (o && typeof o === 'object' && !Array.isArray(o) && depth < 3
    ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, shape(o[k], depth + 1)]))
    : typeof o);
  for (const [id, text] of Object.entries(SAMPLES)) {
    if (id === 'f-14bu') continue; // NAV is an array of plans
    const saved = JSON.parse(text).data;
    assert.deepEqual(Object.keys(shape(saved)), Object.keys(shape(defaults[id].data)), id);
  }
});

test('every object of the DCS samples is read back as a feature over Syria', () => {
  for (const [id, text] of Object.entries(SAMPLES)) {
    const { cartridge } = parseCartridge(text);
    const fc = toFeatureCollection(id, cartridge);
    assert.ok(fc.features.length > 0, id);
    for (const f of fc.features.filter((x) => x.geometry.type === 'Point')) {
      const [lon, lat] = f.geometry.coordinates;
      assert.ok(lat > 29 && lat < 39 && lon > 29 && lon < 43, `${id}/${f.properties.layer} at ${lat},${lon}`);
    }
  }
});

test('editing a page clears its "Do not upload tab data" flag like DCS', () => {
  const c = createCartridge('f-16c', defaults['f-16c']);
  assert.equal(c.data.MPD.mirror_DEST, true);
  const res = addMapItem('f-16c', c, { layer: 'DEST', collection: 'MPD' }, A);
  assert.equal(res.cartridge.data.MPD.mirror_DEST, false);
  assert.equal(res.cartridge.data.MPD.mirror_NAV_PTS, true);
});

test('deleting an F/A-18 waypoint removes it from the routes', () => {
  const { cartridge } = parseCartridge(SAMPLES['fa-18c']);
  const idx = cartridge.data.WYPT.NAV_PTS.findIndex((p) => p.id === 'STPT1');
  assert.ok(cartridge.data.WYPT.NAV_ROUTE[0].STPT1);
  const next = removeMapItem('fa-18c', cartridge, { layer: 'NAV_PTS', collection: 'WYPT', index: idx });
  assert.equal(next.data.WYPT.NAV_ROUTE[0].STPT1, undefined);
  assert.ok(next.data.WYPT.NAV_ROUTE[0].STPT2);
});

test('unknown fields survive edits', () => {
  const { cartridge } = parseCartridge(f14Sample);
  cartridge.data.FUTURE_PAGE = { keep: [1, null, 3] };
  cartridge.data.NAV[1].waypoints[0].future_field = 'x';
  const { cartridge: edited } = addMapItem('f-14bu', cartridge, { layer: 'waypoints', collection: 'plan2' }, A);
  const out = JSON.parse(serializeCartridge(edited));
  assert.deepEqual(out.data.FUTURE_PAGE, { keep: [1, null, 3] });
  assert.equal(out.data.NAV[1].waypoints[0].future_field, 'x');
});

test('parse rejects junk and unsupported aircraft', () => {
  assert.throws(() => parseCartridge('not json'), { code: 'DTC_BAD_JSON' });
  assert.throws(() => parseCartridge('{"a":1}'), { code: 'DTC_BAD_SHAPE' });
  assert.throws(() => parseCartridge({ name: 'x', type: 'MiG-29', data: {} }), { code: 'DTC_UNSUPPORTED_AIRCRAFT' });
});

test('cartridge names follow the DCS file name rules', () => {
  assert.equal(validateCartridgeName('VFA-113 CAP'), null);
  assert.ok(validateCartridgeName('a/b'));
  assert.ok(validateCartridgeName('  '));
  const c = createCartridge('f-16c', defaults['f-16c']);
  assert.throws(() => setCartridgeName(c, 'bad:name'), { code: 'DTC_BAD_NAME' });
});

test('missing default keys are filled without touching existing values', () => {
  const c = createCartridge('f-16c', defaults['f-16c']);
  delete c.data.COLR;
  c.data.MPD.mirror_DEST = false;
  const filled = fillMissingDefaults(c, defaults['f-16c']);
  assert.deepEqual(filled.data.COLR, defaults['f-16c'].data.COLR);
  assert.equal(filled.data.MPD.mirror_DEST, false);
});

// ---------------------------------------------------------- map edits ---

test('every layer of every aircraft can add an object that maps back to its position', () => {
  for (const id of AIRCRAFT_IDS) {
    let c = createCartridge(id, defaults[id]);
    for (const layer of describeLayers(id, c)) {
      const collection = layer.collections[0].key;
      const res = addMapItem(id, c, { layer: layer.id, collection }, A, { corner: B });
      c = res.cartridge;
      const feature = toFeatureCollection(id, c).features.find((f) => f.properties.layer === layer.id
        && f.properties.collection === collection
        && f.properties.index === res.index
        && (f.properties.role === 'point' || f.properties.vertex === 0));
      assert.ok(feature, `${id}/${layer.id}: feature missing`);
      assert.ok(near(feature, A), `${id}/${layer.id}: wrong position`);
    }
  }
});

test('F-16 steerpoints renumber after a delete like the DTC page', () => {
  let c = createCartridge('f-16c', defaults['f-16c']);
  const ref = { layer: 'NAV_PTS', collection: 'MPD' };
  for (const p of [A, B, C]) c = addMapItem('f-16c', c, ref, p).cartridge;
  c = removeMapItem('f-16c', c, { ...ref, index: 0 });
  assert.deepEqual(c.data.MPD.NAV_PTS.map((p) => [p.number, p.id]), [[1, 'STPT1'], [2, 'STPT2']]);
});

test('F-16 limits are enforced (25 steerpoints)', () => {
  let c = createCartridge('f-16c', defaults['f-16c']);
  const ref = { layer: 'NAV_PTS', collection: 'MPD' };
  for (let i = 0; i < 25; i += 1) c = addMapItem('f-16c', c, ref, { lat: 35 + i * 0.01, lon: 36 }).cartridge;
  assert.throws(() => addMapItem('f-16c', c, ref, A), { code: 'DTC_LIMIT' });
});

test('F-16 geo lines and threat presets', () => {
  let c = createCartridge('f-16c', defaults['f-16c']);
  const geo = { layer: 'GEO_LINES', collection: 'MPD' };
  c = addMapItem('f-16c', c, geo, A, { line: 2 }).cartridge;
  c = addMapItem('f-16c', c, geo, B, { line: 2 }).cartridge;
  assert.equal(c.data.MPD.GEO_LINES[1].id, 'GEO_LINES32');
  const derived = toFeatureCollection('f-16c', c).features.filter((f) => f.properties.role === 'derived');
  assert.equal(derived.length, 1);
  assert.equal(derived[0].properties.line, 'L2');

  const sa6 = 16; // "SAM SA-6 'Gainful'" in THREAT_PTS_defs
  c = addMapItem('f-16c', c, { layer: 'THREAT_PTS', collection: 'MPD' }, C, { def_num: sa6 }).cartridge;
  const threat = c.data.MPD.THREAT_PTS[0];
  assert.equal(threat.threatName, "SAM SA-6 'Gainful'");
  assert.equal(threat.radius, 25000);
  assert.equal(threat.id, 'THREAT_PTS56');
});

test('F/A-18 corridors are sparse slots, written as arrays with nulls like DCS', () => {
  let c = createCartridge('fa-18c', defaults['fa-18c']);
  const ref = { layer: 'CORRIDORS', collection: 'SA' };
  c = addMapItem('fa-18c', c, ref, A).cartridge;
  c = addMapItem('fa-18c', c, ref, B).cartridge;
  c = addVertex('fa-18c', c, { ...ref, index: 1 }, C).cartridge;
  c = removeMapItem('fa-18c', c, { ...ref, index: 0 });
  const out = JSON.parse(serializeCartridge(c));
  assert.equal(out.data.SA.CORRIDORS[0], null);
  assert.equal(out.data.SA.CORRIDORS[1].id, 'CORR_2');
  assert.deepEqual(out.data.SA.CORRIDORS[1].points.map((p) => p.id), ['CORR_2_PT_1', 'CORR_2_PT_2']);
  // The free slot is reused first.
  c = addMapItem('fa-18c', c, ref, C).cartridge;
  assert.equal(c.data.SA.CORRIDORS[0].num, 1);
});

test('F/A-18 waypoints take the first free number and stay sorted', () => {
  let c = createCartridge('fa-18c', defaults['fa-18c']);
  const ref = { layer: 'NAV_PTS', collection: 'WYPT' };
  for (const p of [A, B, C]) c = addMapItem('fa-18c', c, ref, p).cartridge;
  c = removeMapItem('fa-18c', c, { ...ref, index: 1 });
  const res = addMapItem('fa-18c', c, ref, B);
  assert.equal(res.index, 1);
  assert.deepEqual(res.cartridge.data.WYPT.NAV_PTS.map((p) => p.wypt_num), [1, 2, 3]);
});

test('F/A-18 MEZ threat from preset uses NM radius', () => {
  const c = createCartridge('fa-18c', defaults['fa-18c']);
  const res = addMapItem('fa-18c', c, { layer: 'MEZ_THRTS', collection: 'SA' }, A, { preset: 1 });
  const mez = res.cartridge.data.SA.MEZ_THRTS[0];
  assert.equal(mez.threat_type, 'AAA SON-9 - Fire Can');
  assert.ok(Math.abs(mez.threat_ring_radius - 20000 / 1852) < 1e-9);
});

test('AH-64 points enable their partition and use DCS numbering/text', () => {
  let c = createCartridge('ah-64d', defaults['ah-64d']);
  c = addMapItem('ah-64d', c, { layer: 'CTRLM', collection: 'Mission_2' }, A).cartridge;
  const cm = c.data.NAV.Mission_2.Points.CTRLM;
  assert.equal(cm.isEnabled, true);
  assert.equal(cm.POINTS[0].num, 51);
  assert.equal(cm.POINTS[0].text, 'C51');
  c = addMapItem('ah-64d', c, { layer: 'WPTHZ', collection: 'Mission_1' }, A, { id: 7 }).cartridge;
  assert.equal(c.data.NAV.Mission_1.Points.WPTHZ.POINTS[0].text, 'H01');
});

test('AH-64 rectangles stay axis-aligned when a corner moves', () => {
  let c = createCartridge('ah-64d', defaults['ah-64d']);
  const ref = { layer: 'NFZ', collection: 'Mission_1' };
  c = addMapItem('ah-64d', c, ref, A, { corner: B }).cartridge;
  c = moveMapItem('ah-64d', c, { ...ref, index: 0, vertex: 2 }, C);
  const v = c.data.NAV.Mission_1.Zones.NFZ[0].vertices;
  assert.equal(v[0].x, v[3].x);
  assert.equal(v[1].x, v[2].x);
  assert.equal(v[0].y, v[1].y);
  assert.equal(v[2].y, v[3].y);
});

test('AH-64 lines need two points: removing one of two deletes the line', () => {
  let c = createCartridge('ah-64d', defaults['ah-64d']);
  const ref = { layer: 'Lines', collection: 'Mission_1' };
  c = addMapItem('ah-64d', c, ref, A, { corner: B, type_num: 4 }).cartridge;
  assert.equal(c.data.NAV.Mission_1.Lines[0].vertices.length, 2);
  c = removeVertex('ah-64d', c, { ...ref, index: 0, vertex: 1 });
  assert.equal(c.data.NAV.Mission_1.Lines.length, 0);
});

test('F-14 points store lat/lon and elevation in feet; plan 1 is not editable', () => {
  let c = createCartridge('f-14bu', defaults['f-14bu']);
  const layers = describeLayers('f-14bu', c);
  assert.ok(!layers[0].collections.some((col) => col.key === 'plan1'));
  c = addMapItem('f-14bu', c, { layer: 'waypoints', collection: 'plan2' }, A, { name: 'IP-NORTH-LONG' }).cartridge;
  const wp = c.data.NAV[1].waypoints[0];
  assert.equal(wp.name, 'IP-NORTH');
  assert.equal(wp.lat, A.lat);
  assert.equal(wp.lon, A.lon);
  assert.equal(wp.elev, Math.round(50 * 3.280839895));
  c = moveMapItem('f-14bu', c, { layer: 'waypoints', collection: 'plan2', index: 0 }, B);
  assert.equal(c.data.NAV[1].waypoints[0].lat, B.lat);
});

test('protected fields cannot be overwritten through updateMapItem', () => {
  let c = createCartridge('f-16c', defaults['f-16c']);
  const ref = { layer: 'DEST', collection: 'MPD' };
  c = addMapItem('f-16c', c, ref, A).cartridge;
  c = updateMapItem('f-16c', c, { ...ref, index: 0 }, { note: 'TANKER' });
  assert.equal(c.data.MPD.DEST[0].note, 'TANKER');
  assert.throws(() => updateMapItem('f-16c', c, { ...ref, index: 0 }, { x: 1 }), { code: 'DTC_BAD_FIELD' });
});

test('AH-64 point type is editable (its `id` is the type, not an identifier)', () => {
  let c = createCartridge('ah-64d', defaults['ah-64d']);
  const ref = { layer: 'WPTHZ', collection: 'Mission_1' };
  c = addMapItem('ah-64d', c, ref, A).cartridge;
  c = updateMapItem('ah-64d', c, { ...ref, index: 0 }, { id: 8, text: 'H01' });
  const point = c.data.NAV.Mission_1.Points.WPTHZ.POINTS[0];
  assert.equal(point.id, 8);
  assert.equal(point.text, 'H01');
  assert.throws(() => updateMapItem('ah-64d', c, { ...ref, index: 0 }, { num: 3 }), { code: 'DTC_BAD_FIELD' });
  // Every type the DCS page offers is in the catalog.
  assert.ok(AH64_POINT_TYPES.WPTHZ.some((t) => t.id === 6));
  assert.ok(AH64_POINT_TYPES.CTRLM.some((t) => t.id === 54));
  assert.ok(AH64_POINT_TYPES.TGT.some((t) => t.id === 1));
});
