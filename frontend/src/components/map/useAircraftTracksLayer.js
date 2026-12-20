import { useEffect, useRef } from 'react';
import socketService from '../../services/socket';
import { getAircraftTracks } from '../../services/api';
import { formatAltitude, formatType, projectTrack } from './gciGeo';
import { aircraftElevation, projectAircraft, projectAt } from './gciProject';
import './GciTracks.css';

/**
 * Real-time aircraft on the MapLibre map (BLUE + anonymous RED), drawn like a GCI scope
 * (DCORE DBRIDGE_Tracks.lua -> backend aircraftTracks.js).
 *
 *  - track symbol (square = airplane, circle = helicopter), velocity leader (60 s of travel),
 *    radar history dots from the last snapshots, monospace data block (callsign / altitude speed / type);
 *  - every track is drawn at its real altitude (gciProject.js): tilting the 3D map, aircraft stay in the air
 *    above the terrain instead of being draped on it. That is why they are on an overlay canvas redrawn on
 *    every map frame and not in MapLibre layers (2D layers always sit on the ground);
 *  - DCS writes a snapshot every few seconds; between snapshots each airborne track is extrapolated along
 *    its heading at its ground speed, so motion is continuous without a faster DCS tick;
 *  - tracks live in refs and go straight to the canvas and DOM labels: no React state, no re-render
 *    of FrontlineMap on updates; the 4 Hz loop runs only while visible, in the foreground and with something flying.
 *
 * Returns a stable API ({ getTracks, subscribe }) used by the BRAA tool to follow moving tracks.
 */

const FRAME_MS = 250;
const HIT_PX = 12;
export const LEADER_SEC = 60;
export const TRAIL_POINTS = 6;
const TRACK_COLOR = '#60a5fa';
const RED_COLOR = '#f87171';

// Friendly: square (airplane) / circle (helicopter). Hostile: diamond (airplane) / circle, in red.
export const PLANE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
<rect x="5" y="5" width="14" height="14" fill="rgba(96,165,250,0.18)" stroke="#0b1220" stroke-width="4"/>
<rect x="5" y="5" width="14" height="14" fill="none" stroke="${TRACK_COLOR}" stroke-width="2"/></svg>`;
export const HELI_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
<circle cx="12" cy="12" r="7" fill="rgba(96,165,250,0.18)" stroke="#0b1220" stroke-width="4"/>
<circle cx="12" cy="12" r="7" fill="none" stroke="${TRACK_COLOR}" stroke-width="2"/></svg>`;
export const RED_PLANE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
<path d="M12 3 L21 12 L12 21 L3 12 Z" fill="rgba(248,113,113,0.18)" stroke="#0b1220" stroke-width="4" stroke-linejoin="round"/>
<path d="M12 3 L21 12 L12 21 L3 12 Z" fill="none" stroke="${RED_COLOR}" stroke-width="2" stroke-linejoin="round"/></svg>`;
export const RED_HELI_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
<circle cx="12" cy="12" r="7" fill="rgba(248,113,113,0.18)" stroke="#0b1220" stroke-width="4"/>
<circle cx="12" cy="12" r="7" fill="none" stroke="${RED_COLOR}" stroke-width="2"/></svg>`;

const ICONS = {
  'blue-plane': PLANE_SVG,
  'blue-heli': HELI_SVG,
  'red-plane': RED_PLANE_SVG,
  'red-heli': RED_HELI_SVG,
};

const isRed = (track) => track.side === 'red';
// Full intensity: BLUE players and every RED track; BLUE AI dimmed.
const isBright = (track) => Boolean(track.player || isRed(track));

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

export function trackDataLine(track) {
  if (!track.air) return 'GND';
  return `${formatAltitude(track.alt_ft)} ${Math.round(track.kts)}kt`;
}

export default function useAircraftTracksLayer(map, visible, language = 'it') {
  const snapshotRef = useRef({ aircraft: [], updatedAt: 0, tickSec: 5, clockOffsetMs: 0 });
  const trailsRef = useRef(new Map()); // id -> { red, points: [[lon, lat, alt_ft], ...] oldest first }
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
        if (!last || last[0] !== track.lon || last[1] !== track.lat) list.push([track.lon, track.lat, track.alt_ft]);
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

  // Overlay canvas (symbols, leaders, history dots at the real altitude), data blocks and interpolation loop.
  useEffect(() => {
    if (!map) return undefined;
    let disposed = false;
    let timer = 0;
    let hovering = false;
    const screen = new Map(); // id -> { x, y } of the last drawn frame (hover)
    const labelEls = new Map(); // id -> div
    const container = map.getContainer();

    // Right above the map canvas, under markers and popups (they come later in the canvas container).
    const canvas = document.createElement('canvas');
    canvas.className = 'gci-tracks-canvas';
    map.getCanvas().after(canvas);
    const ctx = canvas.getContext('2d');

    const labelRoot = document.createElement('div');
    labelRoot.className = 'gci-labels';
    container.appendChild(labelRoot);

    const images = {};
    Object.entries(ICONS).forEach(([key, markup]) => {
      loadSvgImage(markup).then((image) => {
        if (disposed) return;
        images[key] = image;
        draw();
      }).catch((error) => console.error(error));
    });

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

    const fitCanvas = () => {
      const width = container.clientWidth;
      const height = container.clientHeight;
      const dpr = window.devicePixelRatio || 1;
      const w = Math.round(width * dpr);
      const h = Math.round(height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { width, height };
    };

    const placeLabel = (track, point, seen) => {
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
      el.style.transform = `translate(${Math.round(point.x + 11)}px, ${Math.round(point.y - 8)}px)`;
    };

    // Same look as the former MapLibre layers: 12 px symbol (icon-size 0.8 -> 1.05 from z5 to z9),
    // 1.5 px leader, history dots 1.4 -> 2.2 px at 0.6 * age; BLUE AI and ground tracks dimmed.
    // With the map tilted a faint drop line joins each airborne track to its ground position.
    const draw = () => {
      if (disposed) return;
      const { width, height } = fitCanvas();
      ctx.clearRect(0, 0, width, height);
      screen.clear();
      const seen = new Set();
      const tracks = visibleRef.current ? currentRef.current : [];
      if (tracks.length) {
        const f = Math.min(1, Math.max(0, (map.getZoom() - 5) / 4));
        const iconPx = 12 * (0.8 + 0.25 * f);
        const dotR = 1.4 + 0.8 * f;
        const tilted = map.getPitch() > 5;
        const inView = (p) => p && p.x > -80 && p.y > -60 && p.x < width + 20 && p.y < height + 60;

        trailsRef.current.forEach(({ red, points }) => {
          ctx.fillStyle = red ? RED_COLOR : TRACK_COLOR;
          points.forEach(([lon, lat, altFt], index) => {
            const p = projectAt(map, lon, lat, aircraftElevation(map, lon, lat, altFt, true));
            if (!inView(p)) return;
            ctx.globalAlpha = 0.6 * ((index + 1) / points.length);
            ctx.beginPath();
            ctx.arc(p.x, p.y, dotR, 0, Math.PI * 2);
            ctx.fill();
          });
        });

        // Dimmed tracks first, bright ones on top (former symbol-sort-key).
        const ordered = [...tracks].sort((a, b) => Number(isBright(a)) - Number(isBright(b)));
        ordered.forEach((track) => {
          const p = projectAircraft(map, track);
          if (!inView(p)) return;
          screen.set(track.id, p);
          const color = isRed(track) ? RED_COLOR : TRACK_COLOR;
          const bright = isBright(track);

          if (tilted && track.air) {
            const g = map.project([track.lon, track.lat]);
            ctx.globalAlpha = 0.3;
            ctx.strokeStyle = color;
            ctx.lineWidth = 1;
            ctx.setLineDash([2, 3]);
            ctx.beginPath();
            ctx.moveTo(g.x, g.y);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
            ctx.setLineDash([]);
          }

          if (track.air && track.kts >= 5) {
            const [lon, lat] = projectTrack(track, LEADER_SEC);
            const q = projectAircraft(map, track, lon, lat);
            if (q) {
              ctx.globalAlpha = bright ? 0.95 : 0.55;
              ctx.strokeStyle = color;
              ctx.lineWidth = 1.5;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(p.x, p.y);
              ctx.lineTo(q.x, q.y);
              ctx.stroke();
            }
          }

          const image = images[`${isRed(track) ? 'red' : 'blue'}-${track.heli ? 'heli' : 'plane'}`];
          if (image) {
            ctx.globalAlpha = bright && track.air ? 1 : 0.55;
            ctx.drawImage(image, p.x - iconPx / 2, p.y - iconPx / 2, iconPx, iconPx);
          }
          placeLabel(track, p, seen);
        });
        ctx.globalAlpha = 1;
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
      draw();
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
    const onMouseMove = (event) => {
      const rect = map.getCanvas().getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      let over = false;
      screen.forEach((p) => {
        if (!over && Math.hypot(p.x - x, p.y - y) <= HIT_PX) over = true;
      });
      if (over !== hovering) {
        hovering = over;
        map.getCanvas().style.cursor = over ? 'pointer' : '';
      }
    };

    // Every GL frame (camera moves, terrain tiles streaming in) redraws the overlay in step with the map.
    map.on('render', draw);
    map.on('resize', draw);
    container.addEventListener('mousemove', onMouseMove);
    document.addEventListener('visibilitychange', onVisibilityChange);
    render();
    startLoop();

    return () => {
      disposed = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      container.removeEventListener('mousemove', onMouseMove);
      renderRef.current = () => {};
      startLoopRef.current = () => {};
      canvas.remove();
      labelRoot.remove();
      try {
        map.off('render', draw);
        map.off('resize', draw);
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
