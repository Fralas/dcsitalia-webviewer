import { useEffect, useRef } from 'react';
import { FADE_ZOOM, MAP_VISIBILITY, fadeInPaint } from '../../config/mapVisibility';

/**
 * In-game road network of the theater, under every operational layer.
 *
 * - `/geo/<terrain>-roads.json`: motorway, secondary, primary, link, rail; `/geo/<terrain>-tracks.json`: dirt tracks.
 *   Format {"v":1,"c":{class:[line,...]}}, a line being a flat integer array in 1e-5 degrees: lon0, lat0, then
 *   deltas (dlon, dlat). Decoded once into a GeoJSON source per file;
 * - nothing is downloaded until the layer is shown; tracks (the heaviest file) only from TRACKS_MIN_ZOOM;
 * - each class appears from its own zoom (config/mapVisibility.js, main roads first), fading in, with a zoom-scaled width.
 */

const ROADS_SOURCE = 'game-roads';
const TRACKS_SOURCE = 'game-tracks';
const ZOOM = MAP_VISIBILITY.roads;
const TRACKS_MIN_ZOOM = ZOOM.track;
// Layers exist from half a zoom level before their threshold, the opacity fades them in up to it.
const from = (zoom) => zoom - FADE_ZOOM;
// Right above the basemap: under the region borders, else under the grid (the lowest FrontlineMap layer).
const BEFORE_CANDIDATES = ['hidc-region-borders-fill', 'grid-layer'];

const width = (z1, w1, z2, w2) => ['interpolate', ['exponential', 1.6], ['zoom'], z1, w1, z2, w2];

// Colour and peak opacity of each layer per basemap. Satellite: bright, saturated lines that read over imagery.
// Dark (Carto Dark Matter): muted, desaturated tones a few steps above the basemap, so the network stays in the
// background under the operational layers; amber is kept off the secondary roads (it is the ground-unit selection).
const PALETTES = {
  satellite: {
    'game-roads-track': ['#d6b98c', 0.55],
    'game-roads-rail-base': ['#1f2937', 0.75],
    'game-roads-rail-ties': ['#e5e7eb', 0.8],
    'game-roads-primary': ['#f1f5f9', 0.7],
    'game-roads-link': ['#fde68a', 0.8],
    'game-roads-secondary': ['#fde68a', 0.75],
    'game-roads-motorway-casing': ['#7c2d12', 0.6],
    'game-roads-motorway': ['#fb923c', 0.85],
  },
  dark: {
    'game-roads-track': ['#857660', 0.95],
    'game-roads-rail-base': ['#4b5563', 1],
    'game-roads-rail-ties': ['#9ca3af', 0.95],
    'game-roads-primary': ['#64748b', 1],
    'game-roads-link': ['#a3a08f', 1],
    'game-roads-secondary': ['#a3a08f', 1],
    'game-roads-motorway-casing': ['#0b0f17', 0.8],
    'game-roads-motorway': ['#c08552', 0.8],
  },
};
const paletteFor = (theme) => PALETTES[theme] || PALETTES.dark;

// Bottom to top. `opacity(max)` builds the fade-in for the palette's peak opacity.
const LAYERS = [
  {
    id: 'game-roads-track', source: TRACKS_SOURCE, cls: 'track', minzoom: from(ZOOM.track),
    opacity: (max) => fadeInPaint(ZOOM.track, max),
    paint: { 'line-width': width(11, 0.6, 18, 3), 'line-dasharray': [3, 2] },
  },
  {
    id: 'game-roads-rail-base', source: ROADS_SOURCE, cls: 'rail', minzoom: from(ZOOM.rail),
    opacity: (max) => fadeInPaint(ZOOM.rail, max),
    paint: { 'line-width': width(8, 1.2, 18, 5) },
  },
  {
    id: 'game-roads-rail-ties', source: ROADS_SOURCE, cls: 'rail', minzoom: from(ZOOM.railTies),
    opacity: (max) => fadeInPaint(ZOOM.railTies, max),
    paint: { 'line-width': width(10, 0.6, 18, 2.5), 'line-dasharray': [2, 3] },
  },
  {
    id: 'game-roads-primary', source: ROADS_SOURCE, cls: 'primary', minzoom: from(ZOOM.primary),
    // Half strength at its threshold, full three zoom levels later.
    opacity: (max) => ['interpolate', ['linear'], ['zoom'], from(ZOOM.primary), 0, ZOOM.primary, max / 2, ZOOM.primary + 3, max],
    paint: { 'line-width': width(9, 0.5, 18, 6) },
  },
  {
    id: 'game-roads-link', source: ROADS_SOURCE, cls: 'link', minzoom: from(ZOOM.link),
    opacity: (max) => fadeInPaint(ZOOM.link, max),
    paint: { 'line-width': width(10, 0.8, 18, 6) },
  },
  {
    id: 'game-roads-secondary', source: ROADS_SOURCE, cls: 'secondary', minzoom: from(ZOOM.secondary),
    opacity: (max) => fadeInPaint(ZOOM.secondary, max),
    paint: { 'line-width': width(7, 0.6, 18, 8) },
  },
  {
    id: 'game-roads-motorway-casing', source: ROADS_SOURCE, cls: 'motorway', minzoom: from(ZOOM.motorwayCasing),
    opacity: (max) => fadeInPaint(ZOOM.motorwayCasing, max),
    paint: { 'line-width': width(9, 2.4, 18, 14) },
  },
  {
    id: 'game-roads-motorway', source: ROADS_SOURCE, cls: 'motorway', minzoom: from(ZOOM.motorway),
    opacity: (max) => fadeInPaint(ZOOM.motorway, max),
    paint: { 'line-width': width(6, 0.8, 18, 10) },
  },
];
const LAYER_IDS = LAYERS.map((layer) => layer.id);
/** Layers a ground vehicle can drive on (no rail, no casing): waypoint snapping in useBlueGroundLayer. */
export const DRIVABLE_ROAD_LAYER_IDS = LAYERS.filter((layer) => layer.cls !== 'rail' && !layer.id.endsWith('-casing')).map((layer) => layer.id);
const EMPTY_FC = { type: 'FeatureCollection', features: [] };

/** {"v":1,"c":{class:[line,...]}} -> GeoJSON lines with properties.c = class. */
export function decodeRoads(payload) {
  const features = [];
  Object.entries(payload?.c || {}).forEach(([cls, lines]) => {
    (Array.isArray(lines) ? lines : []).forEach((line) => {
      if (!Array.isArray(line) || line.length < 4) return;
      const coords = new Array(line.length / 2);
      let x = 0;
      let y = 0;
      for (let i = 0; i < line.length; i += 2) {
        x += line[i];
        y += line[i + 1];
        coords[i / 2] = [x / 1e5, y / 1e5];
      }
      features.push({ type: 'Feature', properties: { c: cls }, geometry: { type: 'LineString', coordinates: coords } });
    });
  });
  return { type: 'FeatureCollection', features };
}

async function fetchRoads(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return decodeRoads(await response.json());
}

function themedPaint(layer, theme) {
  const [color, max] = paletteFor(theme)[layer.id];
  return { 'line-color': color, 'line-opacity': layer.opacity(max) };
}

function ensureLayers(map, theme) {
  [ROADS_SOURCE, TRACKS_SOURCE].forEach((id) => {
    if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: EMPTY_FC, tolerance: 0.3, buffer: 32 });
  });
  const beforeId = BEFORE_CANDIDATES.find((id) => map.getLayer(id));
  LAYERS.forEach((layer) => {
    const { id, source, cls, minzoom, paint } = layer;
    if (map.getLayer(id)) return;
    map.addLayer({
      id,
      type: 'line',
      source,
      minzoom,
      filter: ['==', ['get', 'c'], cls],
      layout: { 'line-join': 'round', 'line-cap': 'round', visibility: 'none' },
      paint: { ...paint, ...themedPaint(layer, theme) },
    }, beforeId);
  });
}

// FrontlineMap and the region borders add their layers later: keep ours at the very bottom.
function keepAtBottom(map) {
  const beforeId = BEFORE_CANDIDATES.find((id) => map.getLayer(id));
  if (!beforeId) return;
  const order = (map.getStyle()?.layers || []).map((layer) => layer.id);
  const limit = order.indexOf(beforeId);
  if (LAYER_IDS.every((id) => order.indexOf(id) < limit)) return;
  LAYER_IDS.forEach((id) => {
    if (map.getLayer(id)) map.moveLayer(id, beforeId);
  });
}

function applyTheme(map, theme) {
  LAYERS.forEach((layer) => {
    if (!map.getLayer(layer.id)) return;
    Object.entries(themedPaint(layer, theme)).forEach(([key, value]) => map.setPaintProperty(layer.id, key, value));
  });
}

function removeLayers(map) {
  [...LAYER_IDS].reverse().forEach((id) => {
    if (map.getLayer(id)) map.removeLayer(id);
  });
  [ROADS_SOURCE, TRACKS_SOURCE].forEach((id) => {
    if (map.getSource(id)) map.removeSource(id);
  });
}

/**
 * @param {import('maplibre-gl').Map|null} map
 * @param {boolean} visible
 * @param {string|null} terrain  file prefix under /geo (e.g. 'syria'); null = no road network for this theater
 * @param {'dark'|'satellite'} [theme]  basemap under the roads: picks the palette
 */
export default function useRoadsLayer(map, visible, terrain, theme = 'dark') {
  const stateRef = useRef({ visible, terrain, theme });
  stateRef.current = { visible, terrain, theme };
  const syncRef = useRef(null);

  useEffect(() => {
    if (!map || !terrain) return undefined;
    let added = false;
    let disposed = false;
    const loaded = { roads: false, tracks: false };

    const load = (key, source, file) => {
      if (loaded[key]) return;
      loaded[key] = true;
      fetchRoads(`/geo/${terrain}-${file}.json`)
        .then((data) => {
          if (!disposed) map.getSource(source)?.setData(data);
        })
        .catch((error) => {
          loaded[key] = false;
          console.warn(`Road network (${file}) not available:`, error?.message || error);
        });
    };

    const sync = () => {
      if (disposed) return;
      if (!added) {
        try {
          ensureLayers(map, stateRef.current.theme);
          added = true;
        } catch {
          return;
        }
      }
      keepAtBottom(map);
      const show = stateRef.current.visible;
      LAYER_IDS.forEach((id) => {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none');
      });
      if (!show) return;
      load('roads', ROADS_SOURCE, 'roads');
      if (map.getZoom() >= TRACKS_MIN_ZOOM - FADE_ZOOM) load('tracks', TRACKS_SOURCE, 'tracks');
    };

    syncRef.current = sync;
    sync();
    map.on('load', sync);
    map.on('idle', sync);
    map.on('zoomend', sync);
    return () => {
      disposed = true;
      if (syncRef.current === sync) syncRef.current = null;
      map.off('load', sync);
      map.off('idle', sync);
      map.off('zoomend', sync);
      if (added && map.getStyle()) removeLayers(map);
    };
  }, [map, terrain]);

  // Toggle: apply at once (visibility, and the first download when shown).
  useEffect(() => {
    syncRef.current?.();
  }, [map, visible, terrain]);

  // Basemap switch: recolour the existing layers.
  useEffect(() => {
    if (map?.getStyle()) applyTheme(map, theme);
  }, [map, theme]);
}
