import { useEffect, useRef } from 'react';
import { MAP_VISIBILITY, fadeFactor } from '../../config/mapVisibility';
import socketService from '../../services/socket';
import { getBlueGround } from '../../services/api';
import { formatType, offsetLonLat } from './gciGeo';
import { groundElevation, projectAt } from './gciProject';
import { DRIVABLE_ROAD_LAYER_IDS } from './useRoadsLayer';
import { natoSizeAt, symbolImage } from '../../config/natoSymbols';

/**
 * BLUE ground units on the MapLibre map, with RTS-style orders for the Tactical Commander.
 *
 * Data: DCORE DBRIDGE_Ground.lua -> backend aircraftTracks.js -> `blue-ground:updated` (sent only when something
 * changed: a full rescan every 30 s in DCS, every tick only for the groups moving on a site order). Moving units are
 * extrapolated with heading and speed for at most two ticks, like the aircraft.
 *
 * Drawing (own canvas over the map, redrawn on every map frame, no React state):
 *  - zoomed out a small friendly rectangle, from NATO_MIN_ZOOM the NATO symbol of each vehicle (config/natoSymbols.js,
 *    milsymbol), larger as the map zooms in; groups that cannot be ordered (SAM sites, fixed defences) dimmer;
 *  - one label per group from LABEL_MIN_ZOOM (type of the lead vehicle and number of vehicles);
 *  - the route of a group moving on a site order (the road points DCS still has to drive), and while waypoints are
 *    planned (Shift) the fastest road route of each selected group, computed by the site (backend roadRouter), in
 *    yellow;
 *  - the selection (yellow) and the selection box.
 *
 * Command mode (`command`: Tactical Commander unlocked; always on, no toggle; mouse only, touch screens keep the
 * usual map gestures). In game ground groups are one vehicle each (infantry and emplacements excepted), so selecting
 * a vehicle is selecting its group:
 *  - left click on a vehicle selects its group, Ctrl/Cmd + click adds or removes it; left drag draws a selection
 *    box (Ctrl keeps the current selection); a click on the empty map clears the selection;
 *  - right click: order to that point (replaces the planned waypoints); Shift + right click adds a waypoint, the
 *    order leaves when Shift is released; Esc cancels. Points closer than SNAP_PX to a drivable road are moved onto it;
 *  - the map pans with a right drag (left drag is the selection box); right-drag rotation is off meanwhile. The middle
 *    button is left to FrontlineMap (camera angle);
 *  - with nothing selected the right click opens the usual map menu.
 */

// Units from MAP_VISIBILITY.groundUnits (fading in; selected groups always), labels from groundUnitLabels.
const LABEL_MIN_ZOOM = MAP_VISIBILITY.groundUnitLabels;
const HIT_PX = 12;
const DRAG_PX = 5;
const SNAP_PX = 16;
const MAX_EXTRAPOLATE_TICKS = 2;
const LOCAL_ROUTE_MS = 60_000;
const MAX_WAYPOINTS = 8;
const BLUE = '#60a5fa';
const BLUE_DIM = 'rgba(147,197,253,0.55)';
const SELECT = '#fde68a';
const OUTLINE = '#0b1220';

const KTS_TO_MS = 0.514444;
// Touch screens: no selection box (it would replace the one-finger pan).
const FINE_POINTER = typeof window === 'undefined' || !window.matchMedia || window.matchMedia('(pointer: fine)').matches;

function nearestOnSegment(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return { x: a.x + dx * t, y: a.y + dy * t };
}

/** Screen point moved onto the nearest drivable road within SNAP_PX, or null (roads layer off or no road near). */
function snapToRoad(map, point) {
  const layers = DRIVABLE_ROAD_LAYER_IDS.filter((id) => map.getLayer(id));
  if (!layers.length) return null;
  let features;
  try {
    features = map.queryRenderedFeatures(
      [[point.x - SNAP_PX, point.y - SNAP_PX], [point.x + SNAP_PX, point.y + SNAP_PX]],
      { layers },
    );
  } catch {
    return null;
  }
  let best = null;
  let bestD = SNAP_PX;
  features.forEach((feature) => {
    const geometry = feature.geometry;
    const lines = geometry?.type === 'LineString' ? [geometry.coordinates]
      : geometry?.type === 'MultiLineString' ? geometry.coordinates : [];
    lines.forEach((coords) => {
      let prev = null;
      coords.forEach((c) => {
        const q = map.project(c);
        if (prev) {
          const n = nearestOnSegment(point, prev, q);
          const d = Math.hypot(n.x - point.x, n.y - point.y);
          if (d < bestD) {
            bestD = d;
            best = n;
          }
        }
        prev = q;
      });
    });
  });
  return best;
}

/** Zoomed out: plain friendly rectangle centred on (x, y). */
function drawMarker(ctx, x, y, r, { commandable, selected }) {
  const w = r * 2.1;
  const h = r * 1.45;
  ctx.beginPath();
  ctx.rect(x - w / 2, y - h / 2, w, h);
  ctx.fillStyle = commandable ? 'rgba(96,165,250,0.28)' : 'rgba(147,197,253,0.12)';
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3.2;
  ctx.stroke();
  ctx.strokeStyle = selected ? SELECT : (commandable ? BLUE : BLUE_DIM);
  ctx.lineWidth = selected ? 2 : 1.5;
  ctx.stroke();
}

// Zoomed in: NATO symbol of the unit's DCS type (config/natoSymbols.js); groups that cannot be ordered are dimmer.
function drawUnit(ctx, x, y, size, { type, commandable, selected }) {
  const img = symbolImage(type, size, { selected });
  const alpha = ctx.globalAlpha;
  if (!commandable && !selected) ctx.globalAlpha = alpha * 0.55;
  // Snapped to whole device pixels: a symbol drawn between pixels comes out blurred.
  const left = Math.round((x - img.ax) * img.dpr) / img.dpr;
  const top = Math.round((y - img.ay) * img.dpr) / img.dpr;
  ctx.drawImage(img.canvas, left, top, img.w, img.h);
  ctx.globalAlpha = alpha;
}

function drawText(ctx, text, x, y, color) {
  ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = OUTLINE;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

// Site answer { paths: { group: [[lat, lon, road], ...] } } -> Map(group -> [[lon, lat], ...]).
function toPaths(res) {
  return new Map(Object.entries(res?.paths || {})
    .map(([name, pts]) => [name, (Array.isArray(pts) ? pts : []).map(([lat, lon]) => [lon, lat])]));
}

// Identity of the route DCS reports for a group: its destination (the route shrinks while the group drives it, the
// destination stays until a new order).
function routeSignature(group) {
  const wps = group?.waypoints || [];
  return wps.length ? wps[wps.length - 1].join(',') : '';
}

/**
 * @param {import('maplibre-gl').Map|null} map
 * @param {object} options
 * @param {boolean} options.visible
 * @param {boolean} [options.command]  Tactical Commander unlocked: RTS selection and orders
 * @param {boolean} [options.interactive]  false while another map tool (placement...) owns the clicks
 * @param {(groups: string[]) => void} [options.onSelectionChange]
 * @param {(groups: string[], waypoints: {lat: number, lon: number}[]) => Promise<unknown>} [options.onOrder]
 * @param {(groups: string[], waypoints: {lat: number, lon: number}[]) => Promise<{paths?: object}>} [options.onPreview]
 *        fastest road route of each group, computed by the site (drawn while the waypoints are planned)
 */
export default function useBlueGroundLayer(map, options) {
  const snapshotRef = useRef({ units: [], groups: new Map(), updatedAt: 0, tickSec: 5, clockOffsetMs: 0 });
  const optionsRef = useRef(options);
  const drawRef = useRef(() => {});
  const selectionRef = useRef(new Set());
  const pendingRef = useRef([]); // planned waypoints [lon, lat] (Shift)
  // Route drawn as soon as an order is clicked: straight lines (or the road preview), then the road route of the
  // site's answer, until DCS reports a route different from the one it had before the order.
  const localRoutesRef = useRef(new Map()); // group -> { wps: [[lon, lat]], at, before: DCS route signature, sending }
  const previewRef = useRef({ key: '', paths: new Map() }); // road routes of the planned waypoints (site pathfinding)
  optionsRef.current = options;
  const { visible, command } = options;

  const notifySelection = () => {
    optionsRef.current.onSelectionChange?.([...selectionRef.current]);
  };

  // Data: initial fetch + pushes when something changed.
  useEffect(() => {
    let cancelled = false;
    const apply = (data) => {
      if (!data) return;
      const units = Array.isArray(data.units) ? data.units : [];
      const groups = new Map((Array.isArray(data.groups) ? data.groups : []).map((g) => [g.name, g]));
      const serverTime = Number(data.serverTime);
      snapshotRef.current = {
        units,
        groups,
        updatedAt: Number(data.updatedAt) || 0,
        tickSec: Math.max(1, Number(data.tickSec) || 5),
        clockOffsetMs: Number.isFinite(serverTime) ? serverTime - Date.now() : 0,
      };
      // Destroyed or removed groups leave the selection.
      let changed = false;
      selectionRef.current.forEach((name) => {
        if (!groups.get(name)?.commandable) {
          selectionRef.current.delete(name);
          changed = true;
        }
      });
      if (changed) notifySelection();
      drawRef.current();
    };
    getBlueGround().then((data) => { if (!cancelled) apply(data); }).catch(() => {});
    const unsubscribe = socketService.on('blue-ground:updated', apply);
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!map) return undefined;
    let disposed = false;
    let hits = []; // { unit, group, p }
    let leads = new Map(); // group name -> screen point of its first unit (routes start there)
    let box = null; // { x0, y0, x1, y1 } selection box in container px
    let press = null; // { button, x, y, moved, additive }
    let suppressClick = false; // left click right after a selection box
    let rightPannedAt = 0; // a right drag panned the map: no menu, no order
    let hovering = false;
    const container = map.getContainer();

    const canvas = document.createElement('canvas');
    canvas.className = 'gci-tracks-canvas';
    map.getCanvas().after(canvas);
    const ctx = canvas.getContext('2d');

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

    const ground = (lon, lat) => projectAt(map, lon, lat, groundElevation(map, lon, lat));
    // Identity of the current plan (selection + planned waypoints): a road preview is valid only for it.
    const planKey = () => `${[...selectionRef.current].sort().join('|')}#${pendingRef.current.map((p) => p.join(',')).join(';')}`;

    // Road routes have many points (junctions, bends): a dot only at the end, or on the given points.
    const dot = (p, color) => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    };
    const drawPath = (from, points, color, dash, marks = null) => {
      const pts = [from, ...points.map(([lon, lat]) => ground(lon, lat))].filter(Boolean);
      if (pts.length < 2) return;
      ctx.setLineDash(dash);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke();
      ctx.setLineDash([]);
      if (marks) marks.forEach(([lon, lat]) => { const p = ground(lon, lat); if (p) dot(p, color); });
      else dot(pts[pts.length - 1], color);
    };

    // Selection box: faint amber fill, thin edge over a dark halo (like the labels), solid corner brackets and the
    // number of groups it holds next to the cursor.
    const drawBox = (count) => {
      const x = Math.round(Math.min(box.x0, box.x1)) + 0.5;
      const y = Math.round(Math.min(box.y0, box.y1)) + 0.5;
      const w = Math.round(Math.abs(box.x1 - box.x0));
      const h = Math.round(Math.abs(box.y1 - box.y0));
      ctx.fillStyle = 'rgba(253,230,138,0.06)';
      ctx.fillRect(x, y, w, h);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(11,18,32,0.45)';
      ctx.strokeRect(x, y, w, h);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(253,230,138,0.5)';
      ctx.strokeRect(x, y, w, h);
      const len = Math.min(12, w / 2, h / 2);
      if (len >= 3) {
        ctx.beginPath();
        [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]].forEach(([cx, cy, sx, sy]) => {
          ctx.moveTo(cx + sx * len, cy);
          ctx.lineTo(cx, cy);
          ctx.lineTo(cx, cy + sy * len);
        });
        ctx.lineCap = 'square';
        ctx.lineWidth = 4;
        ctx.strokeStyle = OUTLINE;
        ctx.stroke();
        ctx.lineWidth = 2;
        ctx.strokeStyle = SELECT;
        ctx.stroke();
        ctx.lineCap = 'butt';
      }
      if (count) drawText(ctx, `×${count}`, box.x1 + 10, box.y1 + 14, SELECT);
    };

    const draw = () => {
      if (disposed) return;
      const { width, height } = fitCanvas();
      ctx.clearRect(0, 0, width, height);
      const frameHits = [];
      const frameLeads = new Map();
      const snap = snapshotRef.current;
      const show = optionsRef.current.visible;
      // Groups inside the selection box being dragged: drawn as selected already.
      const boxed = new Set();
      if (show && snap.units.length) {
        const zoom = map.getZoom();
        // NATO symbols only zoomed in (natoSizeAt), a small friendly rectangle below: nobody reads them zoomed out.
        const symbolSize = natoSizeAt(zoom);
        const nato = symbolSize > 0;
        // r = half the width of the drawn symbol (labels go right of it).
        const r = nato ? symbolSize * 0.8 : 3.5 + 2.5 * Math.min(1, Math.max(0, (zoom - 6) / 4));
        const selection = selectionRef.current;
        const nowMs = Date.now() + snap.clockOffsetMs;
        const dt = Math.max(0, Math.min(nowMs - snap.updatedAt, snap.tickSec * MAX_EXTRAPOLATE_TICKS * 1000)) / 1000;
        const inView = (p) => p && p.x > -40 && p.y > -40 && p.x < width + 40 && p.y < height + 40;

        const unitAlpha = fadeFactor(zoom, MAP_VISIBILITY.groundUnits);
        const placed = snap.units.filter((unit) => unitAlpha > 0 || selection.has(unit.group)).map((unit) => {
          let { lon, lat } = unit;
          if (unit.kts >= 1 && dt > 0) [lon, lat] = offsetLonLat([lon, lat], unit.hdg, unit.kts * KTS_TO_MS * dt);
          return { unit, group: snap.groups.get(unit.group), p: ground(lon, lat) };
        }).filter(({ p }) => p);
        placed.forEach(({ unit, p }) => {
          if (!frameLeads.has(unit.group)) frameLeads.set(unit.group, p);
        });
        if (box) {
          const x0 = Math.min(box.x0, box.x1);
          const x1 = Math.max(box.x0, box.x1);
          const y0 = Math.min(box.y0, box.y1);
          const y1 = Math.max(box.y0, box.y1);
          placed.forEach(({ unit, group, p }) => {
            if (group?.commandable && inView(p) && p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) boxed.add(unit.group);
          });
        }
        // Drawn as selected: the selection, or while a box is dragged what it would select on release.
        const shown = box ? new Set([...(box.additive ? selection : []), ...boxed]) : selection;

        // Routes under the symbols: DCS route of each moving group, else the one just ordered (until DCS reports it).
        const localRoutes = localRoutesRef.current;
        frameLeads.forEach((lead, name) => {
          const group = snap.groups.get(name);
          let wps = (group?.waypoints || []).map(([lat, lon]) => [lon, lat]);
          const local = localRoutes.get(name);
          const reported = wps.length && routeSignature(group) !== local?.before;
          if (local && (reported || Date.now() - local.at > LOCAL_ROUTE_MS)) localRoutes.delete(name);
          else if (local) wps = local.wps;
          if (!wps.length) return;
          const color = selection.has(name) ? 'rgba(253,230,138,0.85)' : 'rgba(96,165,250,0.75)';
          // Still waiting for the site: finer dash, the road route replaces it when the answer arrives.
          drawPath(lead, wps, color, localRoutes.get(name)?.sending ? [2, 4] : [6, 4]);
        });
        if (pendingRef.current.length) {
          const preview = previewRef.current.key === planKey() ? previewRef.current.paths : null;
          selection.forEach((name) => {
            const lead = frameLeads.get(name);
            if (lead) drawPath(lead, preview?.get(name) || pendingRef.current, SELECT, [2, 3], pendingRef.current);
          });
        }

        placed.forEach(({ unit, group, p }) => {
          if (!inView(p)) return;
          ctx.globalAlpha = 0.95 * (shown.has(unit.group) ? 1 : unitAlpha);
          const state = { type: unit.type, commandable: Boolean(group?.commandable), selected: shown.has(unit.group) };
          if (nato) drawUnit(ctx, p.x, p.y, symbolSize, state);
          else drawMarker(ctx, p.x, p.y, r, state);
          frameHits.push({ unit, group, p, r });
        });
        ctx.globalAlpha = 1;

        // One label per group (lead vehicle), skipped when it would cover one already drawn.
        if (zoom >= LABEL_MIN_ZOOM) {
          const boxes = [];
          frameLeads.forEach((p, name) => {
            if (!inView(p)) return;
            const group = snap.groups.get(name);
            const lead = placed.find(({ unit }) => unit.group === name)?.unit;
            const count = group?.units || 1;
            const text = `${formatType(lead?.type) || name}${count > 1 ? ` ×${count}` : ''}`;
            const w = ctx.measureText(text).width + 4;
            const b = { x: p.x + r + 5, y: p.y - 7, w, h: 14 };
            if (boxes.some((o) => b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h && o.y < b.y + b.h)) return;
            boxes.push(b);
            const selected = shown.has(name);
            drawText(ctx, text, b.x, p.y, selected ? SELECT : (group?.commandable ? '#bfdbfe' : BLUE_DIM));
          });
        }

        // Numbered planned waypoints.
        pendingRef.current.forEach(([lon, lat], i) => {
          const p = ground(lon, lat);
          if (p) drawText(ctx, String(i + 1), p.x + 5, p.y - 8, SELECT);
        });
      }

      if (box) drawBox(boxed.size);
      hits = frameHits;
      leads = frameLeads;
    };
    drawRef.current = draw;

    const commandOn = () => Boolean(FINE_POINTER && optionsRef.current.command && optionsRef.current.visible
      && optionsRef.current.interactive !== false);
    const onMap = (event) => Boolean(event.target?.closest?.('.maplibregl-canvas-container'));
    const toPoint = (event) => {
      const rect = map.getCanvas().getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    const pick = ({ x, y }) => {
      let best = null;
      let bestD = Infinity;
      for (let i = hits.length - 1; i >= 0; i -= 1) {
        const d = Math.hypot(hits[i].p.x - x, hits[i].p.y - y);
        // Within the drawn symbol (at least HIT_PX, for the small zoomed-out rectangle).
        if (d < bestD && d <= Math.max(HIT_PX, hits[i].r || 0) && hits[i].group?.commandable) {
          best = hits[i];
          bestD = d;
        }
      }
      return best;
    };

    const clearPlan = () => {
      if (!pendingRef.current.length) return;
      pendingRef.current = [];
      draw();
    };
    // Road routes of the planned waypoints, asked to the site after each new waypoint (answers for an older plan
    // are dropped).
    // One request at a time: waypoints added meanwhile are previewed together when it returns (the straight lines
    // are drawn at once anyway).
    let previewBusy = false;
    let previewAgain = false;
    const requestPreview = () => {
      const groups = [...selectionRef.current];
      const points = pendingRef.current;
      const onPreview = optionsRef.current.onPreview;
      if (!onPreview || !groups.length || !points.length) return;
      if (previewBusy) { previewAgain = true; return; }
      previewBusy = true;
      const key = planKey();
      Promise.resolve(onPreview(groups, points.map(([lon, lat]) => ({ lat, lon }))))
        .then((res) => {
          if (disposed || planKey() !== key) return;
          previewRef.current = { key, paths: toPaths(res) };
          draw();
        })
        .catch(() => {})
        .finally(() => {
          previewBusy = false;
          if (previewAgain && !disposed) {
            previewAgain = false;
            if (planKey() !== previewRef.current.key) requestPreview();
          }
        });
    };
    const setSelection = (names) => {
      selectionRef.current = new Set(names);
      clearPlan();
      notifySelection();
      draw();
    };

    // The route is drawn at the click (road preview of this plan when there is one, else straight lines) and
    // replaced by the road route of the answer. One order at a time: clicks while one is on its way are not sent
    // one by one, only the last one leaves when the answer arrives (its route is drawn at once all the same).
    let orderBusy = false;
    let nextOrder = null;
    const postOrder = (groups, wps, local) => {
      orderBusy = true;
      Promise.resolve(optionsRef.current.onOrder?.(groups, wps.map(([lon, lat]) => ({ lat, lon }))))
        .then((res) => {
          const paths = toPaths(res);
          groups.forEach((name) => {
            const entry = localRoutesRef.current.get(name);
            if (entry !== local.get(name)) return; // a newer click took over
            entry.sending = false;
            if (paths.get(name)?.length) entry.wps = paths.get(name);
          });
        })
        .catch(() => groups.forEach((name) => {
          if (localRoutesRef.current.get(name) === local.get(name)) localRoutesRef.current.delete(name);
        }))
        .finally(() => {
          orderBusy = false;
          if (disposed) return;
          const queued = nextOrder;
          nextOrder = null;
          if (queued) postOrder(queued.groups, queued.wps, queued.local);
          draw();
        });
    };
    const sendOrder = (points) => {
      const groups = [...selectionRef.current];
      if (!groups.length || !points.length) return;
      const wps = points.slice(0, MAX_WAYPOINTS);
      const at = Date.now();
      const preview = previewRef.current.key === planKey() ? previewRef.current.paths : null;
      const local = new Map();
      groups.forEach((name) => {
        const entry = {
          wps: preview?.get(name) || wps, at, sending: true,
          before: routeSignature(snapshotRef.current.groups.get(name)),
        };
        localRoutesRef.current.set(name, entry);
        local.set(name, entry);
      });
      pendingRef.current = [];
      draw();
      if (orderBusy) nextOrder = { groups, wps, local };
      else postOrder(groups, wps, local);
    };

    // Ordered point: the click, moved onto a drivable road when one is close.
    const orderPoint = (event) => {
      const point = toPoint(event);
      const snapped = snapToRoad(map, point) || point;
      const { lng, lat } = map.unproject([snapped.x, snapped.y]);
      return [lng, lat];
    };

    const onMouseDown = (event) => {
      if (!commandOn() || !onMap(event) || (event.button !== 0 && event.button !== 2)) return;
      const p = toPoint(event);
      press = { button: event.button, x: p.x, y: p.y, last: p, moved: false, additive: event.ctrlKey || event.metaKey };
    };
    const onMouseMove = (event) => {
      if (press) {
        const p = toPoint(event);
        if (!press.moved && Math.hypot(p.x - press.x, p.y - press.y) >= DRAG_PX) press.moved = true;
        if (press.moved && press.button === 0) {
          box = { x0: press.x, y0: press.y, x1: p.x, y1: p.y, additive: press.additive };
          draw();
        } else if (press.moved && press.button === 2) {
          map.panBy([press.last.x - p.x, press.last.y - p.y], { animate: false });
        }
        press.last = p;
        return;
      }
      const over = commandOn() && onMap(event) && Boolean(pick(toPoint(event)));
      if (over === hovering) return;
      hovering = over;
      map.getCanvas().style.cursor = over ? 'pointer' : '';
    };
    const onMouseUp = (event) => {
      if (!press) return;
      const done = press;
      press = null;
      // Right button: order on release (contextmenu fires on press on macOS, on release on Windows).
      if (done.button === 2) {
        if (done.moved) rightPannedAt = Date.now();
        else if (selectionRef.current.size) {
          const point = orderPoint(event);
          if (event.shiftKey) {
            if (pendingRef.current.length < MAX_WAYPOINTS) {
              pendingRef.current = [...pendingRef.current, point];
              requestPreview();
            }
            draw();
          } else {
            sendOrder([point]);
          }
        }
        return;
      }
      if (done.button === 0 && done.moved && box) {
        const x0 = Math.min(box.x0, box.x1);
        const x1 = Math.max(box.x0, box.x1);
        const y0 = Math.min(box.y0, box.y1);
        const y1 = Math.max(box.y0, box.y1);
        const inside = new Set(done.additive ? selectionRef.current : []);
        hits.forEach(({ unit, group, p }) => {
          if (group?.commandable && p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) inside.add(unit.group);
        });
        box = null;
        suppressClick = true;
        setSelection(inside);
      } else if (done.moved) {
        suppressClick = true;
      }
    };

    const onClick = (event) => {
      if (suppressClick) {
        suppressClick = false;
        event.stopPropagation();
        event.preventDefault();
        return;
      }
      if (event.defaultPrevented || !commandOn() || !onMap(event)) return;
      const hit = pick(toPoint(event));
      const additive = event.ctrlKey || event.metaKey;
      if (hit) {
        event.stopPropagation();
        event.preventDefault();
        const next = new Set(additive ? selectionRef.current : []);
        if (additive && next.has(hit.unit.group)) next.delete(hit.unit.group);
        else next.add(hit.unit.group);
        setSelection(next);
        return;
      }
      // Empty map: the click still reaches the map (zone panels), the selection is cleared.
      if (!additive && selectionRef.current.size) setSelection([]);
    };

    // With a selection (or after a right-drag pan) the right click is an order, not the map menu.
    const onContextMenu = (event) => {
      if (!commandOn() || !onMap(event)) return;
      const panned = Date.now() - rightPannedAt < 400;
      if (!selectionRef.current.size && !panned) return; // usual map menu
      event.stopPropagation();
      event.preventDefault();
    };

    const onKeyDown = (event) => {
      if (event.key !== 'Escape' || !commandOn()) return;
      if (pendingRef.current.length) clearPlan();
      else if (selectionRef.current.size) setSelection([]);
    };
    const onKeyUp = (event) => {
      if (event.key !== 'Shift' || !pendingRef.current.length) return;
      sendOrder(pendingRef.current);
    };

    map.on('render', draw);
    map.on('resize', draw);
    container.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    container.addEventListener('click', onClick, true);
    container.addEventListener('contextmenu', onContextMenu, true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    draw();

    return () => {
      disposed = true;
      container.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      container.removeEventListener('click', onClick, true);
      container.removeEventListener('contextmenu', onContextMenu, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      drawRef.current = () => {};
      canvas.remove();
      try {
        map.off('render', draw);
        map.off('resize', draw);
      } catch {
        // map already removed
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  // Command mode (always on with the unlock): left drag is the selection box, so MapLibre's drag pan / drag rotate are off meanwhile.
  useEffect(() => {
    if (!map) return undefined;
    const active = Boolean(FINE_POINTER && command && visible && options.interactive !== false);
    if (!active) {
      if (selectionRef.current.size || pendingRef.current.length) {
        selectionRef.current = new Set();
        pendingRef.current = [];
        notifySelection();
      }
      drawRef.current();
      return undefined;
    }
    const panWas = map.dragPan.isEnabled();
    const rotateWas = map.dragRotate.isEnabled();
    map.dragPan.disable();
    map.dragRotate.disable();
    drawRef.current();
    return () => {
      if (panWas) map.dragPan.enable();
      if (rotateWas) map.dragRotate.enable();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, command, visible, options.interactive]);

  useEffect(() => {
    drawRef.current();
  }, [visible]);
}
