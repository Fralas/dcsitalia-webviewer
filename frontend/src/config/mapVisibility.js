/**
 * Zoom from which each tactical-map layer appears (MapLibre zoom: 6 = theater, 14 = airfield).
 * Every layer fades in over FADE_ZOOM below its threshold instead of popping. Tune here only.
 *
 * Always visible, by design: airports / bases and their build rings, RED convoys, GCI aircraft.
 * Shown below their threshold anyway: zones under attack / with an accepted mission / selected,
 * the selected production point and the ones being upgraded, the selected BLUE group.
 */
export const MAP_VISIBILITY = {
  roads: {
    motorway: 8,
    motorwayCasing: 10,
    primary: 9,
    secondary: 10,
    rail: 10,
    railTies: 11,
    link: 11.5,
    track: 11.5,
  },
  zones: 7,
  // Before the zones: production points are a theater-level objective.
  productionPoints: 6.5,
  groundUnits: 8,
  groundUnitLabels: 10,
};

export const FADE_ZOOM = 0.5;

/** 0..1 opacity factor for canvas-drawn layers at this zoom. */
export function fadeFactor(zoom, minZoom) {
  return Math.max(0, Math.min(1, (Number(zoom) - (minZoom - FADE_ZOOM)) / FADE_ZOOM));
}

/**
 * MapLibre paint value that fades `value` in from minZoom - FADE_ZOOM to minZoom.
 * `keep` (optional data expression): features matching it stay at `value` below the threshold.
 * `value` must not depend on zoom (zoom has to be the outermost expression).
 */
export function fadeInPaint(minZoom, value, keep = null) {
  const hidden = keep ? ['case', keep, value, 0] : 0;
  return ['interpolate', ['linear'], ['zoom'], minZoom - FADE_ZOOM, hidden, minZoom, value];
}
