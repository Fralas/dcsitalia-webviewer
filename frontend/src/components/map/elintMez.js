import { offsetLonLat } from './gciGeo';

/**
 * Missile engagement zones of the SAM systems DCORE reports by ELINT (DMAS_Module_Elint.lua SAM_TYPES labels).
 * Radius in NM: approximate maximum engagement range of the system's missile in DCS, for situational awareness
 * on the GCI map (not a weapons-planning value). Tune them here; a label not in the table gets no ring.
 */
export const MEZ_NM = {
  'SA-2': 23,
  'SA-3': 13,
  'SA-5': 130,
  'SA-6': 13,
  'SA-8': 5.5,
  'SA-9': 2.3,
  'SA-10': 40,
  'SA-11': 19,
  'SA-12': 40,
  'SA-13': 2.7,
  'SA-15': 6.5,
  'SA-17': 24,
  'SA-19': 4.3,
  'SA-20': 80,
  'SA-22': 11,
  'HQ-7': 6.5,
};

const M_PER_NM = 1852;
const RING_POINTS = 96;

export function mezRadiusNm(label) {
  const nm = MEZ_NM[String(label || '').trim().toUpperCase()];
  return Number.isFinite(nm) ? nm : null;
}

/** Closed ring [[lon, lat], ...] of radius `nm` around [lon, lat]. */
export function mezRing(lon, lat, nm) {
  const ring = [];
  for (let i = 0; i <= RING_POINTS; i += 1) {
    ring.push(offsetLonLat([lon, lat], (360 * i) / RING_POINTS, nm * M_PER_NM));
  }
  return ring;
}
