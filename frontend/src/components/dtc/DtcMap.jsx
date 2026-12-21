import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import { CARTO_DARK_ALL_TILE_URL } from '../../config/cartoBasemap';
import { refKey } from './dtcUi';

/**
 * Map of a cartridge. Shows the engine's GeoJSON (points, shapes, vertices, derived lines) plus rings,
 * lets the user pick objects, drag points / vertices, and click positions while drawing.
 * The map is created once; data, selection and drawing follow through refs and setData.
 */

const EMPTY = { type: 'FeatureCollection', features: [] };
const SYRIA = { center: [37.2, 34.6], zoom: 6.2, bounds: [[29.5, 29.5], [42.5, 38.5]] };
const PICK_LAYERS = ['dtc-points', 'dtc-vertices', 'dtc-shape-line', 'dtc-fill'];
const DRAG_LAYERS = ['dtc-points', 'dtc-vertices'];

function featureRef(feature) {
  const p = feature?.properties;
  if (!p || p.index === undefined || p.index === null || p.role === 'derived' || p.role === 'ring') return null;
  const ref = { layer: p.layer, collection: p.collection, index: Number(p.index) };
  if (p.vertex !== undefined && p.vertex !== null) ref.vertex = Number(p.vertex);
  return ref;
}

function withSelection(collection, selectedKey) {
  return {
    type: 'FeatureCollection',
    features: collection.features.map((f) => ({
      ...f,
      properties: { ...f.properties, selected: refKey(featureRef(f) || {}) === selectedKey && Boolean(selectedKey) },
    })),
  };
}

export default function DtcMap({
  features = EMPTY,
  decorations = EMPTY,
  draft = EMPTY,
  selectedKey = '',
  drawing = false,
  focus = null,
  onSelect,
  onMapClick,
  onDoubleClick,
  onDragEnd,
  onPointerMove,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const readyRef = useRef(false);
  const markersRef = useRef([]);
  const state = useRef({});
  state.current = { features, decorations, draft, selectedKey, drawing, onSelect, onMapClick, onDoubleClick, onDragEnd, onPointerMove };

  const pushData = () => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const s = state.current;
    map.getSource('dtc')?.setData(withSelection(s.features, s.selectedKey));
    map.getSource('dtc-deco')?.setData(withSelection(s.decorations, s.selectedKey));
    map.getSource('dtc-draft')?.setData(s.draft);
    // Labels as DOM markers (the raster style has no glyphs).
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = s.features.features
      .filter((f) => f.properties.role === 'point' || (f.properties.role === 'vertex' && f.properties.vertex === 0))
      .map((f) => {
        const el = document.createElement('div');
        el.className = `dtc-map-label${refKey(featureRef(f)) === s.selectedKey || (f.properties.role === 'vertex' && `${f.properties.layer}|${f.properties.collection}|${f.properties.index}` === s.selectedKey) ? ' is-selected' : ''}`;
        el.textContent = f.properties.label;
        return new maplibregl.Marker({ element: el, anchor: 'left', offset: [9, -9] })
          .setLngLat(f.geometry.coordinates)
          .addTo(map);
      });
  };

  useEffect(() => {
    if (!containerRef.current) return undefined;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: { base: { type: 'raster', tiles: [CARTO_DARK_ALL_TILE_URL], tileSize: 256, maxzoom: 18 } },
        layers: [
          { id: 'bg', type: 'background', paint: { 'background-color': '#0b0b0b' } },
          { id: 'base', type: 'raster', source: 'base' },
        ],
      },
      center: SYRIA.center,
      zoom: SYRIA.zoom,
      maxBounds: [[SYRIA.bounds[0][0] - 3, SYRIA.bounds[0][1] - 3], [SYRIA.bounds[1][0] + 3, SYRIA.bounds[1][1] + 3]],
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      doubleClickZoom: false,
    });
    mapRef.current = map;
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.ScaleControl({ unit: 'nautical' }), 'bottom-left');

    map.on('load', () => {
      map.addSource('dtc', { type: 'geojson', data: EMPTY });
      map.addSource('dtc-deco', { type: 'geojson', data: EMPTY });
      map.addSource('dtc-draft', { type: 'geojson', data: EMPTY });
      const color = ['coalesce', ['get', 'color'], '#ffbb00'];
      map.addLayer({
        id: 'dtc-fill',
        type: 'fill',
        source: 'dtc',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': color, 'fill-opacity': ['case', ['get', 'selected'], 0.28, 0.14] },
      });
      map.addLayer({
        id: 'dtc-ring',
        type: 'line',
        source: 'dtc-deco',
        paint: {
          'line-color': color,
          'line-width': ['case', ['get', 'selected'], 2.5, 1.4],
          'line-opacity': 0.85,
          'line-dasharray': [3, 2],
        },
      });
      // F-16 geo lines joining the points of L1-L4 (not editable themselves): dashed.
      map.addLayer({
        id: 'dtc-derived-line',
        type: 'line',
        source: 'dtc',
        filter: ['==', ['get', 'role'], 'derived'],
        paint: { 'line-color': color, 'line-width': 1.8, 'line-dasharray': [2, 1.5] },
      });
      map.addLayer({
        id: 'dtc-shape-line',
        type: 'line',
        source: 'dtc',
        filter: ['all', ['==', ['get', 'role'], 'shape'], ['match', ['geometry-type'], ['LineString', 'Polygon'], true, false]],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': color,
          'line-width': ['case', ['get', 'selected'], 4, 2.4],
        },
      });
      map.addLayer({
        id: 'dtc-draft-line',
        type: 'line',
        source: 'dtc-draft',
        paint: { 'line-color': '#ffffff', 'line-width': 2, 'line-dasharray': [2, 2] },
      });
      map.addLayer({
        id: 'dtc-vertices',
        type: 'circle',
        source: 'dtc',
        filter: ['==', ['get', 'role'], 'vertex'],
        paint: {
          'circle-radius': ['case', ['get', 'selected'], 6, 4],
          'circle-color': '#0b0b0b',
          'circle-stroke-color': color,
          'circle-stroke-width': 2,
        },
      });
      map.addLayer({
        id: 'dtc-points',
        type: 'circle',
        source: 'dtc',
        filter: ['==', ['get', 'role'], 'point'],
        paint: {
          'circle-radius': ['case', ['get', 'selected'], 8, 6],
          'circle-color': color,
          'circle-stroke-color': ['case', ['get', 'selected'], '#ffffff', '#0b0b0b'],
          'circle-stroke-width': 2,
        },
      });
      map.addLayer({
        id: 'dtc-draft-points',
        type: 'circle',
        source: 'dtc-draft',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: { 'circle-radius': 4, 'circle-color': '#ffffff' },
      });
      readyRef.current = true;
      pushData();
    });

    // ---- picking / drawing
    map.on('click', (e) => {
      const s = state.current;
      if (s.drawing) {
        s.onMapClick?.({ lat: e.lngLat.lat, lon: e.lngLat.lng });
        return;
      }
      const hit = map.queryRenderedFeatures(e.point, { layers: PICK_LAYERS.filter((id) => map.getLayer(id)) })
        .map(featureRef)
        .find(Boolean);
      s.onSelect?.(hit || null);
    });
    map.on('dblclick', (e) => {
      if (state.current.drawing) {
        e.preventDefault();
        state.current.onDoubleClick?.();
      }
    });

    // ---- dragging points and vertices
    let drag = null;
    const onMove = (e) => {
      const s = state.current;
      s.onPointerMove?.({ lat: e.lngLat.lat, lon: e.lngLat.lng });
      if (!drag) {
        if (s.drawing) {
          map.getCanvas().style.cursor = 'crosshair';
          return;
        }
        const over = map.queryRenderedFeatures(e.point, { layers: DRAG_LAYERS.filter((id) => map.getLayer(id)) });
        const overAny = over.length || map.queryRenderedFeatures(e.point, { layers: PICK_LAYERS.filter((id) => map.getLayer(id)) }).length;
        map.getCanvas().style.cursor = over.length ? 'move' : (overAny ? 'pointer' : '');
        return;
      }
      drag.moved = true;
      drag.lngLat = e.lngLat;
      map.getSource('dtc-draft')?.setData({
        type: 'FeatureCollection',
        features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [e.lngLat.lng, e.lngLat.lat] }, properties: {} }],
      });
    };
    const onUp = () => {
      if (!drag) return;
      const done = drag;
      drag = null;
      map.dragPan.enable();
      map.getCanvas().style.cursor = '';
      map.getSource('dtc-draft')?.setData(state.current.draft);
      if (done.moved) {
        state.current.onDragEnd?.(done.ref, { lat: done.lngLat.lat, lon: done.lngLat.lng });
      }
    };
    map.on('mousedown', (e) => {
      if (state.current.drawing || e.originalEvent.button !== 0) return;
      const hit = map.queryRenderedFeatures(e.point, { layers: DRAG_LAYERS.filter((id) => map.getLayer(id)) })
        .map(featureRef)
        .find(Boolean);
      if (!hit) return;
      e.preventDefault();
      map.dragPan.disable();
      drag = { ref: hit, moved: false, lngLat: e.lngLat };
      state.current.onSelect?.(hit);
    });
    map.on('mousemove', onMove);
    map.on('mouseup', onUp);
    map.getCanvas().addEventListener('mouseleave', onUp);

    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => map.resize()) : null;
    observer?.observe(containerRef.current);

    return () => {
      observer?.disconnect();
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      readyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
    // Created once; everything else goes through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    pushData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [features, decorations, draft, selectedKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (map && !drawing) map.getCanvas().style.cursor = '';
  }, [drawing]);

  // Fly to a list selection.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focus || !Array.isArray(focus.coordinates)) return;
    const [lon, lat] = focus.coordinates;
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return;
    const b = map.getBounds();
    if (!b.contains([lon, lat])) map.easeTo({ center: [lon, lat], duration: 500 });
  }, [focus]);

  return <div ref={containerRef} className="dtc-map" />;
}
