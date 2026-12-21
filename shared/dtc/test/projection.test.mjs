import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { test } from 'node:test';
import { dcsToLatLon, latLonToDcs, getTheater } from '../projection.js';

const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);
// Syria beacons from Mods/terrains/Syria/beacons.lua: position {x, alt, y} + positionGeo.
const beacons = JSON.parse(fs.readFileSync(fixture('syria-beacons.json'), 'utf8'));

test('Syria: DCS metres -> WGS84 matches the game beacons', () => {
  assert.ok(beacons.length > 40);
  for (const b of beacons) {
    const { lat, lon } = dcsToLatLon(b.x, b.y, 'Syria');
    // positionGeo has 6 decimals (~0.1 m), so allow one unit of rounding.
    assert.ok(Math.abs(lat - b.lat) < 1e-6, `${b.name} lat ${lat} vs ${b.lat}`);
    assert.ok(Math.abs(lon - b.lon) < 1e-6, `${b.name} lon ${lon} vs ${b.lon}`);
  }
});

test('Syria: WGS84 -> DCS metres within 0.1 m', () => {
  for (const b of beacons) {
    const { x, y } = latLonToDcs(b.lat, b.lon, 'Syria');
    assert.ok(Math.hypot(x - b.x, y - b.y) < 0.1, `${b.name} off by ${Math.hypot(x - b.x, y - b.y)} m`);
  }
});

test('round trip is lossless', () => {
  for (const b of beacons) {
    const g = dcsToLatLon(b.x, b.y);
    const p = latLonToDcs(g.lat, g.lon);
    assert.ok(Math.hypot(p.x - b.x, p.y - b.y) < 1e-6);
  }
});

test('matches lat/lon written by DCS in an F-14 cartridge', () => {
  const dtc = JSON.parse(zlib.gunzipSync(fs.readFileSync(fixture('schema_f14bu.dtc.gz'))).toString('utf8'));
  const points = [...dtc.data.NAV[1].waypoints, ...dtc.data.NAV[1].additional_points];
  for (const p of points) {
    const g = dcsToLatLon(p.x, p.y);
    assert.ok(Math.abs(g.lat - p.lat) < 1e-6 && Math.abs(g.lon - p.lon) < 1e-6, p.name);
  }
});

test('unknown terrain is rejected', () => {
  assert.throws(() => getTheater('Narnia'), /Unsupported DCS terrain/);
});
