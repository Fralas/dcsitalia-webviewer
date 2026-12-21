/**
 * DCS map coordinates <-> WGS84.
 *
 * DCS stores positions as metres on a per-theater Transverse Mercator grid:
 * x = northing, y = easting (the DTC uses the same x/y as the Mission Editor).
 * The maths is Karney's 6th-order Krüger series, accurate to well under a
 * millimetre this far (<10 deg) from the central meridian.
 *
 * Shared by the backend (Node ESM) and the frontend (Vite): no dependencies.
 */

const WGS84_A = 6378137;
const WGS84_F = 1 / 298.257223563;

/**
 * Theater grids, keyed by DCS terrain id (Terrain.GetTerrainConfig('id')).
 * Parameters match the projections used by pydcs.
 */
export const THEATERS = Object.freeze({
  Syria: Object.freeze({
    id: 'Syria',
    label: 'Syria',
    centralMeridian: 39,
    scaleFactor: 0.9996,
    falseEasting: 282801.00000003993,
    falseNorthing: -3879865.9999999935,
    // Rough WGS84 extent of the playable map, for map framing and sanity checks.
    bounds: Object.freeze({ west: 29.5, south: 29.5, east: 42.5, north: 38.5 }),
  }),
});

export const DEFAULT_THEATER = 'Syria';

const DEG = Math.PI / 180;

const n = WGS84_F / (2 - WGS84_F);
const e2 = WGS84_F * (2 - WGS84_F);
const e = Math.sqrt(e2);
const n2 = n * n;
const n3 = n2 * n;
const n4 = n3 * n;
const n5 = n4 * n;
const n6 = n5 * n;

const A = (WGS84_A / (1 + n)) * (1 + n2 / 4 + n4 / 64 + n6 / 256);

const ALPHA = [
  n / 2 - (2 * n2) / 3 + (5 * n3) / 16 + (41 * n4) / 180 - (127 * n5) / 288 + (7891 * n6) / 37800,
  (13 * n2) / 48 - (3 * n3) / 5 + (557 * n4) / 1440 + (281 * n5) / 630 - (1983433 * n6) / 1935360,
  (61 * n3) / 240 - (103 * n4) / 140 + (15061 * n5) / 26880 + (167603 * n6) / 181440,
  (49561 * n4) / 161280 - (179 * n5) / 168 + (6601661 * n6) / 7257600,
  (34729 * n5) / 80640 - (3418889 * n6) / 1995840,
  (212378941 * n6) / 319334400,
];

const BETA = [
  n / 2 - (2 * n2) / 3 + (37 * n3) / 96 - n4 / 360 - (81 * n5) / 512 + (96199 * n6) / 604800,
  n2 / 48 + n3 / 15 - (437 * n4) / 1440 + (46 * n5) / 105 - (1118711 * n6) / 3870720,
  (17 * n3) / 480 - (37 * n4) / 840 - (209 * n5) / 4480 + (5569 * n6) / 90720,
  (4397 * n4) / 161280 - (11 * n5) / 504 - (830251 * n6) / 7257600,
  (4583 * n5) / 161280 - (108847 * n6) / 3991680,
  (20648693 * n6) / 638668800,
];

export function getTheater(terrainId = DEFAULT_THEATER) {
  const theater = THEATERS[terrainId];
  if (!theater) {
    throw new Error(`Unsupported DCS terrain "${terrainId}". Supported: ${Object.keys(THEATERS).join(', ')}`);
  }
  return theater;
}

export function isSupportedTheater(terrainId) {
  return Object.prototype.hasOwnProperty.call(THEATERS, terrainId);
}

/**
 * WGS84 -> DCS metres.
 * @returns {{x: number, y: number}} x = northing, y = easting
 */
export function latLonToDcs(lat, lon, terrainId = DEFAULT_THEATER) {
  const t = getTheater(terrainId);
  const phi = lat * DEG;
  const lambda = (lon - t.centralMeridian) * DEG;

  const sinPhi = Math.sin(phi);
  const tau = Math.sinh(Math.atanh(sinPhi) - e * Math.atanh(e * sinPhi));
  const xiP = Math.atan2(tau, Math.cos(lambda));
  const etaP = Math.atanh(Math.sin(lambda) / Math.sqrt(1 + tau * tau));

  let xi = xiP;
  let eta = etaP;
  for (let j = 1; j <= 6; j += 1) {
    const a = ALPHA[j - 1];
    xi += a * Math.sin(2 * j * xiP) * Math.cosh(2 * j * etaP);
    eta += a * Math.cos(2 * j * xiP) * Math.sinh(2 * j * etaP);
  }

  return {
    x: t.falseNorthing + t.scaleFactor * A * xi,
    y: t.falseEasting + t.scaleFactor * A * eta,
  };
}

/**
 * DCS metres -> WGS84.
 * @param {number} x northing
 * @param {number} y easting
 * @returns {{lat: number, lon: number}}
 */
export function dcsToLatLon(x, y, terrainId = DEFAULT_THEATER) {
  const t = getTheater(terrainId);
  const xi = (x - t.falseNorthing) / (t.scaleFactor * A);
  const eta = (y - t.falseEasting) / (t.scaleFactor * A);

  let xiP = xi;
  let etaP = eta;
  for (let j = 1; j <= 6; j += 1) {
    const b = BETA[j - 1];
    xiP -= b * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
    etaP -= b * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
  }

  const sinhEtaP = Math.sinh(etaP);
  const cosXiP = Math.cos(xiP);
  const tauP = Math.sin(xiP) / Math.sqrt(sinhEtaP * sinhEtaP + cosXiP * cosXiP);

  // Conformal -> geodetic latitude (Newton on tau = tan(phi)).
  let tau = tauP;
  for (let i = 0; i < 8; i += 1) {
    const sqrt1tau2 = Math.sqrt(1 + tau * tau);
    const sigma = Math.sinh(e * Math.atanh((e * tau) / sqrt1tau2));
    const tauI = tau * Math.sqrt(1 + sigma * sigma) - sigma * sqrt1tau2;
    const delta = ((tauP - tauI) / Math.sqrt(1 + tauI * tauI))
      * ((1 + (1 - e2) * tau * tau) / ((1 - e2) * sqrt1tau2));
    tau += delta;
    if (Math.abs(delta) < 1e-14) break;
  }

  return {
    lat: Math.atan(tau) / DEG,
    lon: t.centralMeridian + Math.atan2(sinhEtaP, cosXiP) / DEG,
  };
}

/** True when a WGS84 point is inside the theater's rough extent. */
export function isInsideTheater(lat, lon, terrainId = DEFAULT_THEATER) {
  const { bounds } = getTheater(terrainId);
  return lat >= bounds.south && lat <= bounds.north && lon >= bounds.west && lon <= bounds.east;
}
