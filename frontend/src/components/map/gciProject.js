import maplibregl from 'maplibre-gl';

/**
 * Screen projection at a real altitude, for the GCI overlays (tracks, BRAA, Christmas sleigh).
 *
 * map.project() puts a point on the ground (on the 3D terrain when it is on): with the map tilted an
 * aircraft at FL300 would look glued to the hills. These helpers use the same 3D pixel matrix MapLibre uses
 * for the terrain (transform.pixelMatrix3D, z in meters above sea level), so a track at 30000 ft floats
 * 9 km over the sea-level plane, above the terrain, and lines up with it at any pitch and bearing.
 */

const FT_TO_M = 0.3048;

/** Terrain height (m, exaggeration included) under [lon, lat]; 0 without 3D terrain or before the DEM tile loads. */
export function groundElevation(map, lon, lat) {
  const terrain = map?.terrain;
  if (!terrain) return 0;
  try {
    const value = terrain.getElevationForLngLatZoom(new maplibregl.LngLat(lon, lat), map.transform.tileZoom);
    return Number.isFinite(value) ? value : 0;
  } catch {
    return 0;
  }
}

/** Elevation (m) to draw an aircraft at: its altitude (MSL), never under the terrain; ground tracks on the terrain. */
export function aircraftElevation(map, lon, lat, altFt, air = true) {
  const ground = groundElevation(map, lon, lat);
  if (!air) return ground;
  const exaggeration = Number(map?.terrain?.exaggeration) || 1;
  const alt = (Number(altFt) || 0) * FT_TO_M * exaggeration;
  return Math.max(ground, alt);
}

/** Screen point of [lon, lat] at `elevationM` meters, or null when it is behind the camera. */
export function projectAt(map, lon, lat, elevationM) {
  const t = map.transform;
  const m = t.pixelMatrix3D || t.pixelMatrix;
  const merc = maplibregl.MercatorCoordinate.fromLngLat([lon, lat]);
  const x = merc.x * t.worldSize;
  const y = merc.y * t.worldSize;
  const z = elevationM;
  const w = m[3] * x + m[7] * y + m[11] * z + m[15];
  if (!(w > 0)) return null;
  return {
    x: (m[0] * x + m[4] * y + m[8] * z + m[12]) / w,
    y: (m[1] * x + m[5] * y + m[9] * z + m[13]) / w,
  };
}

/** Screen point of an aircraft (track-like: lon, lat, alt_ft, air) at its altitude. */
export function projectAircraft(map, track, lon = track.lon, lat = track.lat) {
  return projectAt(map, lon, lat, aircraftElevation(map, lon, lat, track.alt_ft, track.air));
}
