import { useCallback, useEffect, useRef } from 'react';
import { useUser } from '../../contexts/UserContext';
import { setGciBraaHooks } from '../../services/api';
import {
  aspectLabel,
  bearingMagnetic,
  distanceM,
  formatAngels,
  M_PER_NM,
  pad3,
} from './gciGeo';
import { projectAircraft } from './gciProject';
import { trackCallsign } from './useAircraftTracksLayer';
import './GciTools.css';

/**
 * BRAA measurements on the MapLibre map, always armed while the aircraft layer is on (no toolbar).
 *
 * Start: click an aircraft (or Shift+click any point), then click the target. Clicking on (or near) a track anchors that end to the aircraft, so the
 * measurement follows it as it flies. When the target is a track the label gives Bearing (magnetic) / Range (NM),
 * Altitude and Aspect (HOT / FLANK / BEAM / DRAG) seen from the origin; otherwise bearing / range only.
 * Only the clicks that start or finish a measurement are captured. Esc or right click cancels; × removes one.
 * In game: a signed-in user's measure that starts on a BLUE player and ends on another track is sent to the site
 * (PUT /api/gci/braa) and from there to DCS (DBRIDGE_Gci.lua), which gives that pilot the BRAA in a message
 * (up to 3 targets per pilot). The label then says "IN GAME". Guests keep the measures on the map only.
 * Drawn on an overlay canvas: an end anchored to an aircraft sits at its real altitude like the track symbol
 * (gciProject.js), a free end on the ground, so the line stays attached to the tracks on the tilted 3D map.
 */

const SNAP_PX = 16;
const MAX_MEASURES = 8;
const COLOR = '#facc15';
const HOOK_SYNC_MS = 2000;      // checks the measures for changes
const HOOK_HEARTBEAT_MS = 25000; // re-sends the same hooks: the site drops them after 75 s without news

const TEXT = {
  it: {
    remove: 'Rimuovi',
    inGame: '> IN GAME',
  },
  en: {
    remove: 'Remove',
    inGame: '> IN GAME',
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
  const { user } = useUser();
  const userId = user?.id || null;
  const sentRef = useRef(new Set()); // measure ids the site accepted for the game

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

  /** Screen point of a resolved end: the aircraft at its altitude, otherwise the ground. */
  const screenOf = useCallback((end) => (end.track ? projectAircraft(map, end.track) : map.project(end.pos)), [map]);

  /** Screen point -> end point, snapped to the nearest track within SNAP_PX. */
  const pickEnd = useCallback((point) => {
    let best = null;
    let bestD = SNAP_PX;
    (tracks?.getTracks() || []).forEach((track) => {
      const p = projectAircraft(map, track);
      if (!p) return;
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

  // Overlay canvas (line and end points), labels and redraw.
  useEffect(() => {
    if (!map) return undefined;
    let disposed = false;
    const container = map.getContainer();
    // Above the tracks overlay (it is inserted right after the map canvas, this one after it).
    const canvas = document.createElement('canvas');
    canvas.className = 'gci-braa-canvas';
    const tracksCanvas = container.querySelector('.gci-tracks-canvas');
    (tracksCanvas || map.getCanvas()).after(canvas);
    const ctx = canvas.getContext('2d');
    const labelRoot = document.createElement('div');
    labelRoot.className = 'gci-braa-labels';
    container.appendChild(labelRoot);
    labelRootRef.current = labelRoot;
    const labelEls = labelElsRef.current;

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

    const drawPoint = (p) => {
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = COLOR;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#0b0b0f';
      ctx.stroke();
    };

    const redraw = () => {
      if (disposed) return;
      const { width, height } = fitCanvas();
      ctx.clearRect(0, 0, width, height);
      const seen = new Set();
      const entries = measuresRef.current.map((m) => ({ key: m.id, from: m.from, to: m.to, removable: true }));
      if (pendingRef.current) {
        entries.push({ key: 'pending', from: pendingRef.current.from, to: pendingRef.current.cursor, removable: false });
      }

      entries.forEach((entry) => {
        const from = resolve(entry.from);
        const a = screenOf(from);
        if (!entry.to) {
          if (a) drawPoint(a);
          return;
        }
        const to = resolve(entry.to);
        const b = screenOf(to);
        if (a && b) {
          ctx.globalAlpha = 0.95;
          ctx.strokeStyle = COLOR;
          ctx.lineWidth = 2;
          ctx.lineCap = 'round';
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        if (a) drawPoint(a);
        if (b) drawPoint(b);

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
        if (sentRef.current.has(entry.key)) lines.push(TEXT[languageRef.current === 'en' ? 'en' : 'it'].inGame);

        const el = labelFor(entry.key, entry.removable ? () => {
          measuresRef.current = measuresRef.current.filter((m) => m.id !== entry.key);
          redrawRef.current();
        } : null);
        const text = lines.join('\n');
        const span = el.firstChild;
        if (span.textContent !== text) span.textContent = text;
        // Saved measurements: label at mid line, clear of the track data blocks. Pending one: next to the cursor.
        const anchor = entry.key === 'pending'
          ? b
          : (a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null);
        el.style.display = anchor ? '' : 'none';
        if (anchor) {
          const dx = entry.key === 'pending' ? 14 : 8;
          el.style.transform = `translate(${Math.round(anchor.x + dx)}px, ${Math.round(anchor.y + 6)}px)`;
        }
        el.classList.toggle('is-pending', entry.key === 'pending');
        seen.add(entry.key);
      });

      labelEls.forEach((el, key) => {
        if (!seen.has(key)) {
          el.remove();
          labelEls.delete(key);
        }
      });
    };
    redrawRef.current = redraw;

    // Every map frame (camera, terrain) and every track frame.
    map.on('render', redraw);
    map.on('resize', redraw);
    const unsubscribe = tracks?.subscribe(() => redraw());
    redraw();

    return () => {
      disposed = true;
      unsubscribe?.();
      canvas.remove();
      labelRoot.remove();
      labelEls.clear();
      redrawRef.current = () => {};
      try {
        map.off('render', redraw);
        map.off('resize', redraw);
      } catch {
        // map already removed
      }
    };
  }, [map, tracks, resolve, screenOf]);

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
    // The Christmas sleigh (SantaSleigh.jsx) is a marker inside the canvas container: never a BRAA end.
    const onMapSurface = (event) => Boolean(
      event.target?.closest?.('.maplibregl-canvas-container') && !event.target.closest('.santa-sleigh'),
    );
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

  // In game: the measures from a BLUE player to a track become hooks for that pilot (signed-in users only).
  useEffect(() => {
    if (!userId) return undefined;
    let disposed = false;
    let lastSent = '[]';
    let lastSentAt = 0;
    let busy = false;

    const currentHooks = () => measuresRef.current
      .filter((m) => m.from.trackId && m.to?.trackId && m.from.trackId !== m.to.trackId)
      .filter((m) => {
        const player = tracks?.getTrack(m.from.trackId);
        // A track that vanished for a tick keeps its hook (the site keeps it while the target was known).
        return !player || (player.player && player.side !== 'red');
      })
      .map((m) => ({ id: m.id, player: m.from.trackId, target: m.to.trackId }));

    const send = (hooks, body) => {
      busy = true;
      setGciBraaHooks(hooks)
        .then((result) => {
          if (disposed) return;
          lastSent = body;
          lastSentAt = Date.now();
          sentRef.current = new Set(Array.isArray(result?.accepted) ? result.accepted : []);
          redrawRef.current();
        })
        .catch(() => {
          // retried at the next check
        })
        .finally(() => { busy = false; });
    };

    const check = () => {
      if (busy || disposed) return;
      const hooks = currentHooks();
      const body = JSON.stringify(hooks);
      const stale = hooks.length > 0 && Date.now() - lastSentAt > HOOK_HEARTBEAT_MS;
      if (body !== lastSent || stale) send(hooks, body);
    };

    check();
    const timer = window.setInterval(check, HOOK_SYNC_MS);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      // Leaving the map (or logging out): the pilots stop getting this GCI's calls at once.
      if (lastSent !== '[]') setGciBraaHooks([]).catch(() => {});
      sentRef.current = new Set();
    };
  }, [userId, tracks]);

  // Turning the aircraft layer off removes the measurements too.
  useEffect(() => {
    if (visible) return;
    measuresRef.current = [];
    redrawRef.current();
  }, [visible]);

  // Everything is drawn on the map (overlay canvas + DOM labels): no React output.
  return null;
}
