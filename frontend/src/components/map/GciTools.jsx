import { useCallback, useEffect, useRef } from 'react';
import {
  aspectLabel,
  bearingMagnetic,
  distanceM,
  formatAngels,
  M_PER_NM,
  pad3,
} from './gciGeo';
import { trackCallsign } from './useAircraftTracksLayer';
import './GciTools.css';

/**
 * BRAA measurements on the MapLibre map, always armed while the aircraft layer is on (no toolbar).
 *
 * Start: click an aircraft (or Shift+click any point), then click the target. Clicking on (or near) a track anchors that end to the aircraft, so the
 * measurement follows it as it flies. When the target is a track the label gives Bearing (magnetic) / Range (NM),
 * Altitude and Aspect (HOT / FLANK / BEAM / DRAG) seen from the origin; otherwise bearing / range only.
 * Only the clicks that start or finish a measurement are captured. Esc or right click cancels; × removes one.
 */

const SRC = 'gci-braa-src';
const LINE_LAYER = 'gci-braa-line';
const POINT_LAYER = 'gci-braa-points';
const BRAA_LAYERS = [LINE_LAYER, POINT_LAYER];
const SNAP_PX = 16;
const MAX_MEASURES = 8;
const COLOR = '#facc15';

const TEXT = {
  it: {
    remove: 'Rimuovi',
  },
  en: {
    remove: 'Remove',
  },
};

let measureSeq = 0;

function formatRange(m) {
  const nm = m / M_PER_NM;
  return nm < 10 ? nm.toFixed(1) : String(Math.round(nm));
}

export default function GciTools({ map, tracks, visible, language = 'it' }) {
  const measuresRef = useRef([]);  // [{ id, from, to }]
  const pendingRef = useRef(null); // { from, cursor }
  const labelRootRef = useRef(null);
  const labelElsRef = useRef(new Map());
  const redrawRef = useRef(() => {});
  const languageRef = useRef(language);
  languageRef.current = language;

  /** End point -> { pos: [lon, lat], track } (anchored ends follow the aircraft; last position if it vanished). */
  const resolve = useCallback((end) => {
    if (end.trackId) {
      const track = tracks?.getTrack(end.trackId);
      if (track) {
        end.pos = [track.lon, track.lat];
        return { pos: end.pos, track };
      }
    }
    return { pos: end.pos, track: null };
  }, [tracks]);

  /** Screen point -> end point, snapped to the nearest track within SNAP_PX. */
  const pickEnd = useCallback((point) => {
    let best = null;
    let bestD = SNAP_PX;
    (tracks?.getTracks() || []).forEach((track) => {
      const p = map.project([track.lon, track.lat]);
      const d = Math.hypot(p.x - point.x, p.y - point.y);
      if (d <= bestD) {
        bestD = d;
        best = track;
      }
    });
    if (best) return { trackId: best.id, pos: [best.lon, best.lat] };
    const ll = map.unproject([point.x, point.y]);
    return { trackId: null, pos: [ll.lng, ll.lat] };
  }, [map, tracks]);

  // Layers, labels and redraw.
  useEffect(() => {
    if (!map) return undefined;
    let disposed = false;
    const labelRoot = document.createElement('div');
    labelRoot.className = 'gci-braa-labels';
    map.getContainer().appendChild(labelRoot);
    labelRootRef.current = labelRoot;
    const labelEls = labelElsRef.current;

    // Layers only after the map `load`: touching sources earlier keeps the map "loading" and delays FrontlineMap's
    // own `load` setup (zones, airports...).
    let mapLoaded = map.loaded() || Boolean(map.getLayer('zones-hit-layer'));
    let lastWasEmpty = true;
    const ensureLayers = () => {
      if (disposed || !mapLoaded) return false;
      if (map.getSource(SRC)) return true;
      map.addSource(SRC, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({
        id: LINE_LAYER,
        type: 'line',
        source: SRC,
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-cap': 'round' },
        paint: { 'line-color': COLOR, 'line-width': 2, 'line-dasharray': [3, 2], 'line-opacity': 0.95 },
      });
      map.addLayer({
        id: POINT_LAYER,
        type: 'circle',
        source: SRC,
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 3.5,
          'circle-color': COLOR,
          'circle-stroke-color': '#0b0b0f',
          'circle-stroke-width': 1.5,
        },
      });
      return true;
    };

    // Keep the measurements above every other layer (tracks included).
    const bringToTop = () => {
      if (disposed || BRAA_LAYERS.some((id) => !map.getLayer(id))) return;
      const order = map.style?._order;
      if (Array.isArray(order) && BRAA_LAYERS.every((id, i) => order[order.length - BRAA_LAYERS.length + i] === id)) return;
      BRAA_LAYERS.forEach((id) => map.moveLayer(id));
    };

    const labelFor = (key, onRemove) => {
      let el = labelEls.get(key);
      if (!el) {
        el = document.createElement('div');
        el.className = 'gci-braa-label';
        const text = document.createElement('span');
        text.className = 'gci-braa-label__text';
        el.appendChild(text);
        if (onRemove) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'gci-braa-label__remove';
          btn.textContent = '×';
          btn.title = TEXT[languageRef.current === 'en' ? 'en' : 'it'].remove;
          btn.addEventListener('click', (event) => {
            event.stopPropagation();
            onRemove();
          });
          el.appendChild(btn);
        }
        labelRoot.appendChild(el);
        labelEls.set(key, el);
      }
      return el;
    };

    const redraw = () => {
      if (disposed) return;
      const features = [];
      const seen = new Set();
      const entries = measuresRef.current.map((m) => ({ key: m.id, from: m.from, to: m.to, removable: true }));
      if (pendingRef.current) {
        entries.push({ key: 'pending', from: pendingRef.current.from, to: pendingRef.current.cursor, removable: false });
      }

      entries.forEach((entry) => {
        const from = resolve(entry.from);
        if (!entry.to) {
          features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: from.pos }, properties: {} });
          return;
        }
        const to = resolve(entry.to);
        features.push(
          { type: 'Feature', geometry: { type: 'LineString', coordinates: [from.pos, to.pos] }, properties: {} },
          { type: 'Feature', geometry: { type: 'Point', coordinates: from.pos }, properties: {} },
          { type: 'Feature', geometry: { type: 'Point', coordinates: to.pos }, properties: {} },
        );

        const brg = pad3(bearingMagnetic(from.pos, to.pos));
        const rng = formatRange(distanceM(from.pos, to.pos));
        let lines;
        if (to.track && to.track.air) {
          const aspect = aspectLabel(to.track.hdg, to.pos, from.pos);
          lines = [`BRAA ${brg}/${rng}`, `${formatAngels(to.track.alt_ft)} ${aspect}`];
        } else {
          lines = [`BR ${brg}/${rng}`];
        }
        if (to.track) lines.push(trackCallsign(to.track, languageRef.current));

        const el = labelFor(entry.key, entry.removable ? () => {
          measuresRef.current = measuresRef.current.filter((m) => m.id !== entry.key);
          redrawRef.current();
        } : null);
        const text = lines.join('\n');
        const span = el.firstChild;
        if (span.textContent !== text) span.textContent = text;
        // Saved measurements: label at mid line, clear of the track data blocks. Pending one: next to the cursor.
        const anchor = entry.key === 'pending'
          ? map.project(to.pos)
          : map.project([(from.pos[0] + to.pos[0]) / 2, (from.pos[1] + to.pos[1]) / 2]);
        const dx = entry.key === 'pending' ? 14 : 8;
        el.style.transform = `translate(${Math.round(anchor.x + dx)}px, ${Math.round(anchor.y + 6)}px)`;
        el.classList.toggle('is-pending', entry.key === 'pending');
        seen.add(entry.key);
      });

      labelEls.forEach((el, key) => {
        if (!seen.has(key)) {
          el.remove();
          labelEls.delete(key);
        }
      });

      // No measurements: one empty update, then nothing (redraw runs on every track frame and map move).
      const isEmpty = features.length === 0;
      if (isEmpty && lastWasEmpty) return;
      if (ensureLayers()) {
        map.getSource(SRC)?.setData({ type: 'FeatureCollection', features });
        lastWasEmpty = isEmpty;
      }
    };
    redrawRef.current = redraw;

    const onLoad = () => {
      mapLoaded = true;
      lastWasEmpty = false;
      redraw();
    };
    if (!mapLoaded) map.once('load', onLoad);
    map.on('styledata', bringToTop);
    map.on('move', redraw);
    const unsubscribe = tracks?.subscribe(() => redraw());
    redraw();

    return () => {
      disposed = true;
      unsubscribe?.();
      labelRoot.remove();
      labelEls.clear();
      redrawRef.current = () => {};
      try {
        map.off('load', onLoad);
        map.off('styledata', bringToTop);
        map.off('move', redraw);
      } catch {
        // map already removed
      }
    };
  }, [map, tracks, resolve]);

  // Always armed while the aircraft layer is on. Capture phase on the map container: the clicks that start or
  // finish a measurement never reach MapLibre (nor the zone / airport click handlers); every other click passes.
  useEffect(() => {
    if (!map || !visible) return undefined;
    const container = map.getContainer();
    const canvas = map.getCanvas();

    const toPoint = (event) => {
      const rect = canvas.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    const onMapSurface = (event) => Boolean(event.target?.closest?.('.maplibregl-canvas-container'));
    const swallow = (event) => {
      event.stopPropagation();
      event.preventDefault();
    };
    const cancel = () => {
      pendingRef.current = null;
      canvas.classList.remove('gci-braa-cursor');
      redrawRef.current();
    };

    const onClick = (event) => {
      if (!onMapSurface(event)) return;
      const end = pickEnd(toPoint(event));
      if (pendingRef.current) {
        swallow(event);
        const measure = { id: `braa-${++measureSeq}`, from: pendingRef.current.from, to: end };
        measuresRef.current = [...measuresRef.current, measure].slice(-MAX_MEASURES);
        cancel();
        return;
      }
      // Start only on an aircraft (or Shift+click): an ordinary map click keeps its usual behaviour.
      if (!end.trackId && !event.shiftKey) return;
      swallow(event);
      pendingRef.current = { from: end, cursor: null };
      canvas.classList.add('gci-braa-cursor');
      redrawRef.current();
    };
    const onDblClick = (event) => {
      if (pendingRef.current && onMapSurface(event)) swallow(event);
    };
    const onContextMenu = (event) => {
      if (!pendingRef.current) return;
      swallow(event);
      cancel();
    };
    const onMouseMove = (event) => {
      if (!pendingRef.current) return;
      pendingRef.current.cursor = pickEnd(toPoint(event));
      redrawRef.current();
    };
    const onKey = (event) => {
      if (event.key === 'Escape' && pendingRef.current) cancel();
    };

    container.addEventListener('click', onClick, true);
    container.addEventListener('dblclick', onDblClick, true);
    container.addEventListener('contextmenu', onContextMenu, true);
    container.addEventListener('mousemove', onMouseMove);
    window.addEventListener('keydown', onKey);
    return () => {
      container.removeEventListener('click', onClick, true);
      container.removeEventListener('dblclick', onDblClick, true);
      container.removeEventListener('contextmenu', onContextMenu, true);
      container.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('keydown', onKey);
      cancel();
    };
  }, [map, visible, pickEnd]);

  // Turning the aircraft layer off removes the measurements too.
  useEffect(() => {
    if (visible) return;
    measuresRef.current = [];
    redrawRef.current();
  }, [visible]);

  // Everything is drawn on the map (layers + DOM labels): no React output.
  return null;
}
