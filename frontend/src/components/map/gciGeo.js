// Geometry and formatting for the GCI view (aircraft tracks + BRAA tool).

const KTS_TO_MS = 0.514444;
const M_PER_DEG_LAT = 111320;
const EARTH_RADIUS_M = 6371008.8;
export const M_PER_NM = 1852;

const toRad = (deg) => (deg * Math.PI) / 180;
const toDeg = (rad) => (rad * 180) / Math.PI;

/** [lon, lat] after flying `dtSec` seconds along heading at ground speed (flat-earth, short distances). */
export function projectTrack(track, dtSec) {
  if (!track.air || track.kts < 5 || dtSec <= 0) return [track.lon, track.lat];
  return offsetLonLat([track.lon, track.lat], track.hdg, track.kts * KTS_TO_MS * dtSec);
}

/** [lon, lat] moved `distM` meters toward `bearingDeg`. */
export function offsetLonLat([lon, lat], bearingDeg, distM) {
  const rad = toRad(bearingDeg);
  const cosLat = Math.max(0.01, Math.cos(toRad(lat)));
  return [
    lon + (distM * Math.sin(rad)) / (M_PER_DEG_LAT * cosLat),
    lat + (distM * Math.cos(rad)) / M_PER_DEG_LAT,
  ];
}

/** Great-circle initial bearing in degrees true (0 = north). */
export function bearingTrue([lon1, lat1], [lon2, lat2]) {
  const p1 = toRad(lat1);
  const p2 = toRad(lat2);
  const dl = toRad(lon2 - lon1);
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/** Haversine distance in meters. */
export function distanceM([lon1, lat1], [lon2, lat2]) {
  const dp = toRad(lat2 - lat1);
  const dl = toRad(lon2 - lon1);
  const a = Math.sin(dp / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dl / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Approximate magnetic variation (degrees east) for the DCS theatres the site uses.
 * GCI calls are magnetic; one value per theatre is within a degree of the in-game value.
 */
export function magneticVariation([lon, lat]) {
  if (lat >= 29 && lat <= 39 && lon >= 60 && lon <= 75) return 3;   // Afghanistan
  if (lat >= 40 && lat <= 47 && lon >= 36 && lon <= 48) return 6;   // Caucasus
  if (lat >= 29 && lat <= 39.9 && lon >= 30 && lon <= 45) return 5; // Syria / Levant
  if (lat >= 22 && lat < 31 && lon >= 46 && lon <= 60) return 2;    // Persian Gulf
  if (lat >= 46 && lat <= 56 && lon >= 4 && lon <= 17) return 2;    // Germany
  return 0;
}

export function bearingMagnetic(from, to) {
  return (bearingTrue(from, to) - magneticVariation(from) + 360) % 360;
}

/**
 * Target aspect seen from the origin: angle between the target heading and the line target -> origin.
 * 0 = flying at the origin (HOT), 180 = flying away (DRAG).
 */
export function aspectLabel(targetHdg, targetPos, originPos) {
  const toOrigin = bearingTrue(targetPos, originPos);
  let off = Math.abs(((targetHdg - toOrigin) % 360 + 540) % 360 - 180);
  off = Math.min(off, 360 - off);
  if (off <= 30) return 'HOT';
  if (off <= 70) return 'FLANK';
  if (off <= 110) return 'BEAM';
  return 'DRAG';
}

export const pad3 = (deg) => String(Math.round(deg) % 360).padStart(3, '0');

/** GCI style altitude: FL above 18 000 ft, thousands below ("12k"), feet near the ground. */
export function formatAltitude(altFt) {
  const alt = Number(altFt);
  if (!Number.isFinite(alt)) return '---';
  if (alt >= 18000) return `FL${String(Math.round(alt / 1000) * 10).padStart(3, '0')}`;
  if (alt >= 1000) return `${Math.round(alt / 1000)}k`;
  return `${Math.max(0, Math.round(alt / 100) * 100)}ft`;
}

export function formatAngels(altFt) {
  const alt = Number(altFt);
  if (!Number.isFinite(alt)) return '';
  return alt >= 1000 ? `${Math.round(alt / 1000)}k` : `${Math.max(0, Math.round(alt / 100) * 100)}ft`;
}

export function formatType(type) {
  return String(type || '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
}
