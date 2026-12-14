/**
 * Dark basemap of the main map: black land with the colours of Carto Dark Matter, no streets, buildings or labels
 * (the in-game DCS roads are drawn on top), crisp at any zoom.
 *
 * - OpenFreeMap vector tiles (OpenMapTiles schema, no API key): water, rivers, built-up areas, country borders only;
 * - hillshade computed in the browser from the AWS terrarium elevation tiles (the same data as the 3D terrain).
 */

export const DARK_VECTOR_SOURCES = {
  darkVector: {
    type: 'vector',
    url: 'https://tiles.openfreemap.org/planet',
    attribution: '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/" target="_blank">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap contributors</a>',
  },
  // A source of its own (not terrainDem): MapLibre warns when one raster-dem source feeds terrain and hillshade.
  darkHillshadeDem: {
    type: 'raster-dem',
    tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
    tileSize: 256,
    maxzoom: 14,
    encoding: 'terrarium',
  },
};

export const DARK_VECTOR_BACKGROUND = '#0e0e0e';

const URBAN_CLASSES = ['residential', 'suburb', 'neighbourhood', 'industrial', 'commercial', 'retail'];

/** Bottom to top; all start visible (the basemap toggle hides them in satellite mode). */
export const DARK_VECTOR_LAYERS = [
  {
    id: 'dark-urban',
    type: 'fill',
    source: 'darkVector',
    'source-layer': 'landuse',
    filter: ['in', ['get', 'class'], ['literal', URBAN_CLASSES]],
    paint: { 'fill-color': '#151515' },
  },
  {
    id: 'dark-hillshade',
    type: 'hillshade',
    source: 'darkHillshadeDem',
    paint: {
      'hillshade-shadow-color': '#000000',
      'hillshade-highlight-color': '#2b2b2b',
      'hillshade-accent-color': '#0a0a0a',
      'hillshade-exaggeration': 0.35,
    },
  },
  {
    id: 'dark-water',
    type: 'fill',
    source: 'darkVector',
    'source-layer': 'water',
    paint: { 'fill-color': '#2c353c' },
  },
  {
    id: 'dark-waterway',
    type: 'line',
    source: 'darkVector',
    'source-layer': 'waterway',
    paint: {
      'line-color': '#2c353c',
      'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.5, 14, 2.5],
    },
  },
  {
    id: 'dark-country-border',
    type: 'line',
    source: 'darkVector',
    'source-layer': 'boundary',
    filter: ['==', ['get', 'admin_level'], 2],
    paint: { 'line-color': '#3f3f46', 'line-width': 1, 'line-dasharray': [3, 2] },
  },
].map((layer) => ({ ...layer, layout: { visibility: 'visible' } }));

export const DARK_VECTOR_LAYER_IDS = DARK_VECTOR_LAYERS.map((layer) => layer.id);
