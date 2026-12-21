/**
 * DTC cartridge model: create, read, write and edit DCS .dtc files.
 *
 * A .dtc file is JSON: { name, type, data }. Edits work on a deep copy and only
 * touch the fields they own, so anything this editor does not know about (new
 * DCS pages, fields added by a patch) survives an import/export round trip.
 *
 * Shared by the backend and the frontend. Default payloads are passed in
 * (shared/dtc/defaults/<aircraft>.json) so this module stays environment-free.
 */

import { AIRCRAFT, aircraftByDcsType, getAircraft, getLayer } from './aircraft.js';
import { DEFAULT_THEATER, dcsToLatLon, isSupportedTheater, latLonToDcs } from './projection.js';

/** Characters the DCS DTC manager refuses in a cartridge name (it is a file name). */
const FORBIDDEN_NAME_CHARS = /[*/?<>|\\:"]/;
export const MAX_NAME_LENGTH = 64;

export class DtcError extends Error {
  constructor(message, code = 'DTC_INVALID') {
    super(message);
    this.name = 'DtcError';
    this.code = code;
  }
}

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isPresent = (v) => v !== null && v !== undefined;
const clone = (v) => (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));

function getPath(obj, path) {
  return path.reduce((node, key) => (node == null ? undefined : node[key]), obj);
}

function setPath(obj, path, value) {
  const parent = getPath(obj, path.slice(0, -1));
  if (isPlainObject(parent)) parent[path[path.length - 1]] = value;
}

// ------------------------------------------------------------ names -------

export function validateCartridgeName(name) {
  const value = typeof name === 'string' ? name.trim() : '';
  if (!value) return 'Name is required';
  if (value.length > MAX_NAME_LENGTH) return `Name is longer than ${MAX_NAME_LENGTH} characters`;
  if (FORBIDDEN_NAME_CHARS.test(value)) return 'Name cannot contain * / ? < > | \\ : "';
  return null;
}

export function setCartridgeName(cartridge, name) {
  const error = validateCartridgeName(name);
  if (error) throw new DtcError(error, 'DTC_BAD_NAME');
  const next = clone(cartridge);
  const value = name.trim();
  next.name = value;
  const aircraft = aircraftByDcsType(next.type);
  (aircraft?.namePaths || []).forEach((path) => setPath(next.data, path, value));
  return next;
}

/** File name DCS uses when it saves the cartridge. */
export function cartridgeFileName(cartridge) {
  return `${cartridge.name || 'DTC'}.dtc`;
}

// ------------------------------------------------------------ terrain -----

export function getTerrain(cartridge) {
  const aircraft = aircraftByDcsType(cartridge?.type);
  for (const path of aircraft?.terrainPaths || []) {
    const value = getPath(cartridge.data, path);
    if (typeof value === 'string' && value) return value;
  }
  return DEFAULT_THEATER;
}

function applyTerrain(cartridge, terrain) {
  const aircraft = aircraftByDcsType(cartridge.type);
  (aircraft?.terrainPaths || []).forEach((path) => setPath(cartridge.data, path, terrain));
}

// ------------------------------------------------------- create / parse ---

/**
 * New cartridge for an aircraft, identical to "New" in the DCS DTC manager.
 * @param {string} aircraftId key of AIRCRAFT
 * @param {{type: string, data: object}} defaults shared/dtc/defaults/<aircraft>.json
 */
export function createCartridge(aircraftId, defaults, { name, terrain = DEFAULT_THEATER } = {}) {
  const aircraft = getAircraft(aircraftId);
  if (!defaults || defaults.type !== aircraft.dcsType || !isPlainObject(defaults.data)) {
    throw new DtcError(`Defaults do not match ${aircraft.label}`, 'DTC_BAD_DEFAULTS');
  }
  if (!isSupportedTheater(terrain)) throw new DtcError(`Unsupported terrain "${terrain}"`, 'DTC_BAD_TERRAIN');
  const cartridge = { data: clone(defaults.data), name: 'DTC', type: aircraft.dcsType };
  applyTerrain(cartridge, terrain);
  return setCartridgeName(cartridge, name || `${aircraft.dcsType} DTC`);
}

/**
 * Reads a .dtc (JSON text or parsed object).
 * @returns {{aircraftId: string, cartridge: object}}
 */
export function parseCartridge(input) {
  let raw = input;
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input.replace(/^\uFEFF/, ''));
    } catch (error) {
      throw new DtcError(`Not a valid DTC file: ${error.message}`, 'DTC_BAD_JSON');
    }
  }
  if (!isPlainObject(raw) || !isPlainObject(raw.data) || typeof raw.type !== 'string') {
    throw new DtcError('Not a DTC file: expected { name, type, data }', 'DTC_BAD_SHAPE');
  }
  const aircraft = aircraftByDcsType(raw.type);
  if (!aircraft) {
    const supported = Object.values(AIRCRAFT).map((a) => a.dcsType).join(', ');
    throw new DtcError(`Aircraft "${raw.type}" is not supported (supported: ${supported})`, 'DTC_UNSUPPORTED_AIRCRAFT');
  }
  const cartridge = clone(raw);
  cartridge.name = validateCartridgeName(cartridge.name) ? `${aircraft.dcsType} DTC` : cartridge.name.trim();
  return { aircraftId: aircraft.id, cartridge };
}

/**
 * Adds keys present in the defaults but missing from the cartridge (a file saved
 * by an older DCS build). Existing values, arrays and unknown keys are untouched.
 */
export function fillMissingDefaults(cartridge, defaults) {
  const next = clone(cartridge);
  const walk = (target, source) => {
    Object.keys(source).forEach((key) => {
      if (!(key in target)) {
        target[key] = clone(source[key]);
      } else if (isPlainObject(target[key]) && isPlainObject(source[key])) {
        walk(target[key], source[key]);
      }
    });
  };
  if (defaults && isPlainObject(defaults.data)) walk(next.data, defaults.data);
  return next;
}

/** JSON text as written by DCS (pretty, 4 spaces). Holes in arrays stay null. */
export function serializeCartridge(cartridge) {
  const { name, type, data } = cartridge;
  return `${JSON.stringify({ data, name, type }, null, 4)}\n`;
}

// ------------------------------------------------------------ map read ----

function itemPosition(item, terrain) {
  if (!isPresent(item) || !Number.isFinite(item.x) || !Number.isFinite(item.y)) return null;
  const { lat, lon } = dcsToLatLon(item.x, item.y, terrain);
  return [lon, lat];
}

/**
 * Every map object of the cartridge as GeoJSON (WGS84). Each feature carries
 * { layer, collection, index, vertex?, kind, label } so the UI can edit it back.
 */
export function toFeatureCollection(aircraftId, cartridge) {
  const aircraft = getAircraft(aircraftId);
  const terrain = getTerrain(cartridge);
  const data = clone(cartridge.data);
  const features = [];

  aircraft.layers.forEach((layer) => {
    layer.collections(data).forEach((collection) => {
      const base = { layer: layer.id, collection: collection.key, kind: layer.kind };
      collection.items.forEach((item, index) => {
        if (!isPresent(item)) return;
        const label = layer.itemLabel ? layer.itemLabel(item, index) : String(index + 1);

        if (layer.vertices) {
          const verts = (layer.vertices(item) || []).filter(isPresent);
          const coords = verts.map((v) => itemPosition(v, terrain)).filter(Boolean);
          const closed = layer.kind === 'polygon' || (layer.closed && layer.closed(item));
          if (coords.length >= 2) {
            features.push({
              type: 'Feature',
              geometry: closed && coords.length >= 3
                ? { type: 'Polygon', coordinates: [[...coords, coords[0]]] }
                : { type: 'LineString', coordinates: coords },
              properties: { ...base, index, label, role: 'shape' },
            });
          }
          coords.forEach((coordinates, vertex) => features.push({
            type: 'Feature',
            geometry: { type: 'Point', coordinates },
            properties: { ...base, index, vertex, label, role: 'vertex' },
          }));
          return;
        }

        const coordinates = itemPosition(item, terrain);
        if (!coordinates) return;
        const properties = { ...base, index, label, role: 'point' };
        if (layer.radiusMeters) properties.radiusMeters = layer.radiusMeters(item);
        if (layer.kind === 'orbit') {
          Object.assign(properties, {
            course: item.course || 0,
            lengthMeters: item.length || 0,
            diameterMeters: item.diameter || 0,
            turn: item.turn_direction || 'Left',
          });
        }
        features.push({ type: 'Feature', geometry: { type: 'Point', coordinates }, properties });
      });

      if (layer.derivedLines) {
        layer.derivedLines(collection.items).forEach((line) => {
          const coords = line.points.map((p) => itemPosition(p, terrain)).filter(Boolean);
          if (coords.length < 2) return;
          features.push({
            type: 'Feature',
            geometry: { type: 'LineString', coordinates: coords },
            properties: { ...base, label: line.label, line: line.key, role: 'derived' },
          });
        });
      }
    });
  });

  return { type: 'FeatureCollection', features };
}

// ------------------------------------------------------------ map edit ----

function resolve(aircraftId, data, layerId, collectionKey) {
  const layer = getLayer(aircraftId, layerId);
  const collection = layer.collections(data).find((c) => c.key === collectionKey);
  if (!collection) throw new DtcError(`Unknown collection "${collectionKey}" in ${layerId}`, 'DTC_BAD_REF');
  return { layer, collection };
}

function toGrid(position, terrain) {
  const lat = Number(position?.lat);
  const lon = Number(position?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new DtcError('lat/lon required', 'DTC_BAD_POSITION');
  const { x, y } = latLonToDcs(lat, lon, terrain);
  const alt = Number.isFinite(Number(position.alt)) ? Number(position.alt) : 0;
  return { x, y, alt, lat, lon };
}

function placeOn(target, grid, layer) {
  target.x = grid.x;
  target.y = grid.y;
  if (layer.storesLatLon) {
    target.lat = Math.round(grid.lat * 1e6) / 1e6;
    target.lon = Math.round(grid.lon * 1e6) / 1e6;
  }
}

function sortItems(layer, items) {
  if (!layer.sortKey) return;
  items.sort((a, b) => (Number(a?.[layer.sortKey]) || 0) - (Number(b?.[layer.sortKey]) || 0));
}

// The page now holds data the pilot wants in the jet: untick "Do not upload tab data".
function markForUpload(layer, data) {
  if (layer.uploadFlag && getPath(data, layer.uploadFlag) !== undefined) setPath(data, layer.uploadFlag, false);
}

function trimTrailingHoles(items) {
  while (items.length && !isPresent(items[items.length - 1])) items.pop();
}

/**
 * Adds a map object at a WGS84 position.
 * @param position {lat, lon, alt?} alt = terrain elevation in metres
 * @param options  layer specific (threat preset, line number, point type...)
 * @returns {{cartridge: object, index: number}}
 */
export function addMapItem(aircraftId, cartridge, { layer: layerId, collection: collectionKey }, position, options = {}) {
  const next = clone(cartridge);
  const terrain = getTerrain(next);
  const { layer, collection } = resolve(aircraftId, next.data, layerId, collectionKey);
  const { items } = collection;
  const used = items.filter(isPresent).length;
  if (layer.maxItems && used >= layer.maxItems) {
    throw new DtcError(`${layer.label}: maximum ${layer.maxItems} reached`, 'DTC_LIMIT');
  }

  const grid = toGrid(position, terrain);
  const extra = { ...options };
  if (options.corner) {
    const corner = toGrid(options.corner, terrain);
    extra.x2 = corner.x;
    extra.y2 = corner.y;
  }
  const created = layer.create({ ...grid, items, parent: collection.parent, data: next.data, options: extra });
  if (!created) throw new DtcError(`${layer.label}: no free slot`, 'DTC_LIMIT');

  let index;
  if (layer.sparse) {
    while (items.length < created.slot) items.push(null);
    items[created.slot] = created.item;
    index = created.slot;
  } else {
    items.push(created);
    sortItems(layer, items);
    index = items.indexOf(created);
  }
  markForUpload(layer, next.data);
  return { cartridge: next, index };
}

/** Moves a point object, or one vertex of a shape when `vertex` is given. */
export function moveMapItem(aircraftId, cartridge, ref, position) {
  const next = clone(cartridge);
  const terrain = getTerrain(next);
  const { layer, collection } = resolve(aircraftId, next.data, ref.layer, ref.collection);
  const item = collection.items[ref.index];
  if (!isPresent(item)) throw new DtcError('Item not found', 'DTC_BAD_REF');
  const grid = toGrid(position, terrain);

  if (layer.vertices) {
    const vertex = layer.vertices(item)?.[ref.vertex];
    if (!isPresent(vertex)) throw new DtcError('Vertex not found', 'DTC_BAD_REF');
    if (layer.rectangle) {
      moveRectangleCorner(layer.vertices(item), ref.vertex, grid);
    } else {
      placeOn(vertex, grid, layer);
    }
  } else {
    placeOn(item, grid, layer);
  }
  markForUpload(layer, next.data);
  return next;
}

// Rectangles stay axis-aligned on the DCS grid, like the Mission Editor keeps them.
function moveRectangleCorner(vertices, cornerIndex, grid) {
  const opposite = vertices[(cornerIndex + 2) % 4];
  const corners = [
    { x: grid.x, y: grid.y },
    { x: opposite.x, y: grid.y },
    { x: opposite.x, y: opposite.y },
    { x: grid.x, y: opposite.y },
  ];
  // Re-anchor so the dragged corner keeps its index.
  for (let i = 0; i < 4; i += 1) {
    const src = corners[(i - cornerIndex + 4) % 4];
    vertices[i].x = src.x;
    vertices[i].y = src.y;
  }
}

/** Inserts a vertex in a shape (at = index to insert before, default end). */
export function addVertex(aircraftId, cartridge, ref, position, at) {
  const next = clone(cartridge);
  const terrain = getTerrain(next);
  const { layer, collection } = resolve(aircraftId, next.data, ref.layer, ref.collection);
  if (!layer.vertices || !layer.createVertex) throw new DtcError(`${layer.label} has fixed vertices`, 'DTC_BAD_REF');
  const item = collection.items[ref.index];
  if (!isPresent(item)) throw new DtcError('Item not found', 'DTC_BAD_REF');
  const verts = layer.vertices(item);
  const max = layer.maxVerticesFor ? layer.maxVerticesFor(item) : layer.maxVertices;
  if (max && verts.length >= max) throw new DtcError(`${layer.label}: maximum ${max} points`, 'DTC_LIMIT');

  const vertex = layer.createVertex({ ...toGrid(position, terrain), item });
  const where = Number.isInteger(at) && at >= 0 && at <= verts.length ? at : verts.length;
  verts.splice(where, 0, vertex);
  layer.renumberVertices?.(item);
  return { cartridge: next, vertex: where };
}

export function removeVertex(aircraftId, cartridge, ref) {
  const next = clone(cartridge);
  const { layer, collection } = resolve(aircraftId, next.data, ref.layer, ref.collection);
  const item = collection.items[ref.index];
  if (!isPresent(item) || !layer.vertices || layer.rectangle) throw new DtcError('Cannot remove this vertex', 'DTC_BAD_REF');
  const verts = layer.vertices(item);
  if (verts.length <= (layer.minVertices || 1)) {
    return removeMapItem(aircraftId, cartridge, ref);
  }
  verts.splice(ref.vertex, 1);
  layer.renumberVertices?.(item);
  return next;
}

export function removeMapItem(aircraftId, cartridge, ref) {
  const next = clone(cartridge);
  const { layer, collection } = resolve(aircraftId, next.data, ref.layer, ref.collection);
  const { items } = collection;
  if (!isPresent(items[ref.index])) throw new DtcError('Item not found', 'DTC_BAD_REF');
  layer.onRemove?.(items[ref.index], next.data);
  if (layer.sparse) {
    items[ref.index] = null;
    trimTrailingHoles(items);
  } else {
    items.splice(ref.index, 1);
    layer.renumber?.(items);
  }
  return next;
}

/**
 * Updates plain fields of a map object (note, text, radius...). Coordinates and
 * identifiers go through the dedicated functions above, so they are rejected here.
 */
const PROTECTED_FIELDS = new Set(['x', 'y', 'lat', 'lon', 'id', 'num', 'number', 'points', 'vertices']);

export function updateMapItem(aircraftId, cartridge, ref, fields) {
  const next = clone(cartridge);
  const { layer, collection } = resolve(aircraftId, next.data, ref.layer, ref.collection);
  const item = collection.items[ref.index];
  if (!isPresent(item)) throw new DtcError('Item not found', 'DTC_BAD_REF');
  Object.entries(fields || {}).forEach(([key, value]) => {
    if (PROTECTED_FIELDS.has(key) && !layer.allowFields?.includes(key)) throw new DtcError(`Field "${key}" cannot be set directly`, 'DTC_BAD_FIELD');
    item[key] = value;
  });
  sortItems(layer, collection.items);
  markForUpload(layer, next.data);
  return next;
}

/** Layers of an aircraft for the UI (no functions). */
export function describeLayers(aircraftId, cartridge) {
  const aircraft = getAircraft(aircraftId);
  const data = cartridge ? clone(cartridge.data) : null;
  return aircraft.layers.map((layer) => ({
    id: layer.id,
    label: layer.label,
    kind: layer.kind,
    maxItems: layer.maxItems || null,
    maxVertices: layer.maxVertices || null,
    collections: data
      ? layer.collections(data).map((c) => ({ key: c.key, label: c.label, count: c.items.filter(isPresent).length }))
      : [],
  }));
}
