import { useEffect, useRef } from 'react';
import socketService from '../../services/socket';
import { getAircraftTracks } from '../../services/api';
import { formatAltitude, formatType, projectTrack } from './gciGeo';
import './GciTracks.css';

/**
 * Real-time aircraft on the MapLibre map (BLUE + anonymous RED), drawn like a GCI scope
 * (DCORE DBRIDGE_Tracks.lua -> backend aircraftTracks.js).
 *
 *  - track symbol (square = airplane, circle = helicopter), velocity leader (60 s of travel),
 *    radar history dots from the last snapshots, monospace data block (callsign / altitude speed / type);
 *  - DCS writes a snapshot every few seconds; between snapshots each airborne track is extrapolated along
 *    its heading at its ground speed, so motion is continuous without a faster DCS tick;
 *  - tracks live in refs and go straight to GeoJSON sources and DOM labels: no React state, no re-render
 *    of FrontlineMap on updates; the 4 Hz loop runs only while visible, in the foreground and with something flying.
 *
 * Returns a stable API ({ getTracks, subscribe }) used by the BRAA tool to follow moving tracks.
 */

const TRACK_SRC = 'gci-tracks-src';
const LEADER_SRC = 'gci-leaders-src';
const TRAIL_SRC = 'gci-trails-src';
const TRAIL_LAYER = 'gci-trails-layer';
const LEADER_LAYER = 'gci-leaders-layer';
const TRACK_LAYER = 'gci-tracks-layer';
const HIT_LAYER = 'gci-tracks-hit-layer';
const LAYERS = [TRAIL_LAYER, LEADER_LAYER, TRACK_LAYER, HIT_LAYER];
const PLANE_IMAGE_ID = 'gci-track-plane';
const HELI_IMAGE_ID = 'gci-track-heli';
const RED_PLANE_IMAGE_ID = 'gci-track-plane-red';
const RED_HELI_IMAGE_ID = 'gci-track-heli-red';
const FRAME_MS = 250;
const LEADER_SEC = 60;
const TRAIL_POINTS = 6;
const TRACK_COLOR = '#60a5fa';
const RED_COLOR = '#f87171';
const SIDE_COLOR = ['case', ['==', ['get', 'red'], 1], RED_COLOR, TRACK_COLOR];

// Friendly: square (airplane) / circle (helicopter). Hostile: diamond (airplane) / circle, in red.
const PLANE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
<rect x="5" y="5" width="14" height="14" fill="rgba(96,165,250,0.18)" stroke="#0b1220" stroke-width="4"/>
<rect x="5" y="5" width="14" height="14" fill="none" stroke="${TRACK_COLOR}" stroke-width="2"/></svg>`;
const HELI_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
<circle cx="12" cy="12" r="7" fill="rgba(96,165,250,0.18)" stroke="#0b1220" stroke-width="4"/>
<circle cx="12" cy="12" r="7" fill="none" stroke="${TRACK_COLOR}" stroke-width="2"/></svg>`;
const RED_PLANE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
<path d="M12 3 L21 12 L12 21 L3 12 Z" fill="rgba(248,113,113,0.18)" stroke="#0b1220" stroke-width="4" stroke-linejoin="round"/>
<path d="M12 3 L21 12 L12 21 L3 12 Z" fill="none" stroke="${RED_COLOR}" stroke-width="2" stroke-linejoin="round"/></svg>`;
const RED_HELI_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
<circle cx="12" cy="12" r="7" fill="rgba(248,113,113,0.18)" stroke="#0b1220" stroke-width="4"/>
<circle cx="12" cy="12" r="7" fill="none" stroke="${RED_COLOR}" stroke-width="2"/></svg>`;

const isRed = (track) => track.side === 'red';

const EMPTY_FC = { type: 'FeatureCollection', features: [] };

function loadSvgImage(markup) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Failed to load aircraft icon'));
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
  });
}

/** Data block title: pilot name, AI unit name, or just the aircraft type for RED (no callsign on the public site). */
export function trackCallsign(track, language = 'it') {
  if (isRed(track)) return formatType(track.type) || (language === 'en' ? 'Unknown' : 'Sconosciuto');
  if (track.player && track.name) return track.name;
  return `${language === 'en' ? 'AI' : 'IA'} ${track.id}`;
}

function trackDataLine(track) {
  if (!track.air) return 'GND';
  return `${formatAltitude(track.alt_ft)} ${Math.round(track.kts)}kt`;
}

export default function useAircraftTracksLayer(map, visible, language = 'it') {
  const snapshotRef = useRef({ aircraft: [], updatedAt: 0, tickSec: 5, clockOffsetMs: 0 });
  const trailsRef = useRef(new Map()); // id -> [[lon, lat], ...] oldest first
  const currentRef = useRef([]);       // last rendered (extrapolated) tracks
  const listenersRef = useRef(new Set());
  const visibleRef = useRef(visible);
  const languageRef = useRef(language);
  const renderRef = useRef(() => {});
  const startLoopRef = useRef(() => {});
  visibleRef.current = visible;
  languageRef.current = language;

  const apiRef = useRef(null);
  if (!apiRef.current) {
    apiRef.current = {
      getTracks: () => currentRef.current,
      getTrack: (id) => currentRef.current.find((track) => track.id === id) || null,
      subscribe: (fn) => {
        listenersRef.current.add(fn);
        return () => listenersRef.current.delete(fn);
      },
    };
  }

  // Data: initial fetch + socket pushes. Independent from the map instance.
  useEffect(() => {
    let cancelled = false;
    const apply = (data) => {
      if (!data || !Array.isArray(data.aircraft)) return;
      const serverTime = Number(data.serverTime);
      const trails = trailsRef.current;
      const alive = new Set();
      data.aircraft.forEach((track) => {
        alive.add(track.id);
        if (!track.air) {
          trails.delete(track.id);
          return;
        }
        const entry = trails.get(track.id) || { red: isRed(track), points: [] };
        const list = entry.points;
        const last = list[list.length - 1];
        if (!last || last[0] !== track.lon || last[1] !== track.lat) list.push([track.lon, track.lat]);
        while (list.length > TRAIL_POINTS) list.shift();
        trails.set(track.id, entry);
      });
      [...trails.keys()].forEach((id) => { if (!alive.has(id)) trails.delete(id); });

      snapshotRef.current = {
        aircraft: data.aircraft,
        updatedAt: Number(data.updatedAt) || Date.now(),
        tickSec: Math.max(1, Number(data.tickSec) || 5),
        clockOffsetMs: Number.isFinite(serverTime) ? serverTime - Date.now() : 0,
      };
      renderRef.current();
      startLoopRef.current();
    };
    getAircraftTracks().then((data) => { if (!cancelled) apply(data); }).catch(() => {});
    const unsubscribe = socketService.on('aircraft-tracks:updated', apply);
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  // Map layers, data blocks and interpolation loop.
  useEffect(() => {
    if (!map) return undefined;
    let disposed = false;
    let ready = false;
    let timer = 0;
    const labelEls = new Map(); // id -> div
    const labelRoot = document.createElement('div');
    labelRoot.className = 'gci-labels';
    map.getContainer().appendChild(labelRoot);

    const computeTracks = () => {
      const snap = snapshotRef.current;
      if (!visibleRef.current || !snap.aircraft.length) return [];
      const serverNow = Date.now() + snap.clockOffsetMs;
      // Never extrapolate further than two DCS ticks: a missed snapshot must not fly the track away.
      const dtSec = Math.min(Math.max(0, (serverNow - snap.updatedAt) / 1000), snap.tickSec * 2);
      return snap.aircraft.map((track) => {
        const [lon, lat] = projectTrack(track, dtSec);
        return { ...track, lon, lat };
      });
    };

    const setSource = (id, data) => {
      const source = map.getSource(id);
      if (source?.setData) source.setData(data);
    };

    const placeLabels = () => {
      const tracks = currentRef.current;
      const show = visibleRef.current;
      const seen = new Set();
      if (show) {
        const width = labelRoot.clientWidth;
        const height = labelRoot.clientHeight;
        tracks.forEach((track) => {
          const { x, y } = map.project([track.lon, track.lat]);
          if (x < -80 || y < -60 || x > width + 20 || y > height + 60) return;
          seen.add(track.id);
          let el = labelEls.get(track.id);
          if (!el) {
            el = document.createElement('div');
            el.className = 'gci-label';
            labelRoot.appendChild(el);
            labelEls.set(track.id, el);
          }
          // RED: type + altitude/speed only (the title already is the type).
          const text = isRed(track)
            ? `${trackCallsign(track, languageRef.current)}\n${trackDataLine(track)}`
            : `${trackCallsign(track, languageRef.current)}\n${trackDataLine(track)}\n${formatType(track.type)}`;
          if (el.textContent !== text) el.textContent = text;
          el.classList.toggle('is-red', isRed(track));
          el.classList.toggle('is-ai', !track.player && !isRed(track));
          el.classList.toggle('is-ground', !track.air);
          el.style.transform = `translate(${Math.round(x + 11)}px, ${Math.round(y - 8)}px)`;
        });
      }
      labelEls.forEach((el, id) => {
        if (!seen.has(id)) {
          el.remove();
          labelEls.delete(id);
        }
      });
    };

    const render = () => {
      if (disposed) return;
      const tracks = computeTracks();
      currentRef.current = tracks;
      if (ready) {
        setSource(TRACK_SRC, {
          type: 'FeatureCollection',
          features: tracks.map((track) => ({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [track.lon, track.lat] },
            properties: {
              id: track.id,
              heli: track.heli ? 1 : 0,
              red: isRed(track) ? 1 : 0,
              // Full intensity: BLUE players and every RED track; BLUE AI dimmed.
              bright: track.player || isRed(track) ? 1 : 0,
              air: track.air ? 1 : 0,
            },
          })),
        });
        setSource(LEADER_SRC, {
          type: 'FeatureCollection',
          features: tracks.filter((track) => track.air && track.kts >= 5).map((track) => ({
            type: 'Feature',
            geometry: {
              type: 'LineString',
              coordinates: [[track.lon, track.lat], projectTrack(track, LEADER_SEC)],
            },
            properties: { bright: track.player || isRed(track) ? 1 : 0, red: isRed(track) ? 1 : 0 },
          })),
        });
        const trailFeatures = [];
        if (visibleRef.current) {
          trailsRef.current.forEach(({ red, points }) => {
            points.forEach((coordinates, index) => {
              trailFeatures.push({
                type: 'Feature',
                geometry: { type: 'Point', coordinates },
                // Newest history dot ~0.6 opacity, oldest ~0.1.
                properties: { age: (index + 1) / points.length, red: red ? 1 : 0 },
              });
            });
          });
        }
        setSource(TRAIL_SRC, { type: 'FeatureCollection', features: trailFeatures });
        const visibility = visibleRef.current ? 'visible' : 'none';
        LAYERS.forEach((id) => {
          if (map.getLayer(id) && map.getLayoutProperty(id, 'visibility') !== visibility) {
            map.setLayoutProperty(id, 'visibility', visibility);
          }
        });
      }
      placeLabels();
      listenersRef.current.forEach((fn) => fn(tracks));
    };

    const shouldAnimate = () => visibleRef.current
      && !document.hidden
      && snapshotRef.current.aircraft.some((track) => track.air && track.kts >= 5);

    const loop = () => {
      timer = 0;
      if (disposed || !shouldAnimate()) return;
      render();
      timer = window.setTimeout(loop, FRAME_MS);
    };
    const startLoop = () => {
      if (!timer && !disposed && shouldAnimate()) timer = window.setTimeout(loop, FRAME_MS);
    };
    renderRef.current = render;
    startLoopRef.current = startLoop;

    const onVisibilityChange = () => {
      render();
      startLoop();
    };

    // The data block already says everything: hovering a track only shows it is clickable (BRAA start).
    const onMove = () => {
      map.getCanvas().style.cursor = 'pointer';
    };
    const onLeave = () => {
      map.getCanvas().style.cursor = '';
    };

    // FrontlineMap keeps adding layers after `load` (and a 3D custom layer): under them the tracks are not
    // drawn. Keep the GCI layers last (only the BRAA layers may sit above them, see GciTools.jsx);
    // the order check stops the styledata -> moveLayer loop.
    const bringToTop = () => {
      if (disposed || LAYERS.some((id) => !map.getLayer(id))) return;
      const order = map.style?._order?.filter((id) => !id.startsWith('gci-braa-'));
      if (Array.isArray(order) && LAYERS.every((id, i) => order[order.length - LAYERS.length + i] === id)) return;
      LAYERS.forEach((id) => map.moveLayer(id));
    };

    const setup = async () => {
      try {
        if (!map.hasImage(PLANE_IMAGE_ID)) map.addImage(PLANE_IMAGE_ID, await loadSvgImage(PLANE_SVG), { pixelRatio: 2 });
        if (!map.hasImage(HELI_IMAGE_ID)) map.addImage(HELI_IMAGE_ID, await loadSvgImage(HELI_SVG), { pixelRatio: 2 });
        if (!map.hasImage(RED_PLANE_IMAGE_ID)) map.addImage(RED_PLANE_IMAGE_ID, await loadSvgImage(RED_PLANE_SVG), { pixelRatio: 2 });
        if (!map.hasImage(RED_HELI_IMAGE_ID)) map.addImage(RED_HELI_IMAGE_ID, await loadSvgImage(RED_HELI_SVG), { pixelRatio: 2 });
      } catch (error) {
        console.error('Failed to initialize aircraft icons:', error);
        return;
      }
      if (disposed || map.getSource(TRACK_SRC)) return;
      map.addSource(TRAIL_SRC, { type: 'geojson', data: EMPTY_FC });
      map.addSource(LEADER_SRC, { type: 'geojson', data: EMPTY_FC });
      map.addSource(TRACK_SRC, { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: TRAIL_LAYER,
        type: 'circle',
        source: TRAIL_SRC,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 1.4, 9, 2.2],
          'circle-color': SIDE_COLOR,
          'circle-opacity': ['*', 0.6, ['get', 'age']],
        },
      });
      map.addLayer({
        id: LEADER_LAYER,
        type: 'line',
        source: LEADER_SRC,
        layout: { 'line-cap': 'round' },
        paint: {
          'line-color': SIDE_COLOR,
          'line-width': 1.5,
          'line-opacity': ['case', ['==', ['get', 'bright'], 1], 0.95, 0.55],
        },
      });
      map.addLayer({
        id: TRACK_LAYER,
        type: 'symbol',
        source: TRACK_SRC,
        layout: {
          'icon-image': [
            'case',
            ['all', ['==', ['get', 'red'], 1], ['==', ['get', 'heli'], 1]], RED_HELI_IMAGE_ID,
            ['==', ['get', 'red'], 1], RED_PLANE_IMAGE_ID,
            ['==', ['get', 'heli'], 1], HELI_IMAGE_ID,
            PLANE_IMAGE_ID,
          ],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 5, 0.8, 9, 1.05],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'symbol-sort-key': ['get', 'bright'],
        },
        paint: {
          // BLUE AI tracks and aircraft on the ground are dimmed.
          'icon-opacity': ['case', ['all', ['==', ['get', 'bright'], 1], ['==', ['get', 'air'], 1]], 1, 0.55],
        },
      });
      map.addLayer({
        id: HIT_LAYER,
        type: 'circle',
        source: TRACK_SRC,
        paint: { 'circle-radius': 12, 'circle-color': '#000000', 'circle-opacity': 0.001 },
      });
      map.on('mousemove', HIT_LAYER, onMove);
      map.on('mouseleave', HIT_LAYER, onLeave);
      map.on('styledata', bringToTop);
      ready = true;
      render();
      startLoop();
    };

    map.on('move', placeLabels);
    map.on('resize', placeLabels);
    if (map.isStyleLoaded()) setup();
    else map.once('load', setup);
    document.addEventListener('visibilitychange', onVisibilityChange);
    render();

    return () => {
      disposed = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      renderRef.current = () => {};
      startLoopRef.current = () => {};
      labelRoot.remove();
      map.off('load', setup);
      try {
        map.off('move', placeLabels);
        map.off('resize', placeLabels);
        map.off('mousemove', HIT_LAYER, onMove);
        map.off('mouseleave', HIT_LAYER, onLeave);
        map.off('styledata', bringToTop);
      } catch {
        // map already removed
      }
    };
  }, [map]);

  // Layer toggle and language.
  useEffect(() => {
    renderRef.current();
    startLoopRef.current();
  }, [visible, language]);

  return apiRef.current;
}
