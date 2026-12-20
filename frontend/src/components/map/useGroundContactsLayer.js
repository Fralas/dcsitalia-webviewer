import { useEffect, useRef } from 'react';
import { MAP_VISIBILITY, fadeFactor } from '../../config/mapVisibility';
import socketService from '../../services/socket';
import { getAircraftTracks } from '../../services/api';
import { formatType, offsetLonLat } from './gciGeo';
import { groundElevation, projectAt } from './gciProject';
import { natoSizeAt, symbolImage } from '../../config/natoSymbols';
import './GciTracks.css';

/**
 * RED ground units spotted by DCORE DFOW on the MapLibre map, next to the GCI aircraft tracks.
 *
 * Same source as the aircraft (DBRIDGE_Tracks.lua -> backend aircraftTracks.js, `ground` array of
 * aircraft-tracks:updated). The position is the one DFOW saw at its last pass (fog of war, every few minutes),
 * so nothing is extrapolated: the units are drawn where they were spotted, on the terrain.
 *
 *  - hostile ground symbol: zoomed out a small red diamond (SHORAD with the air-defence dome, AAA in orange with
 *    the dome, everything else an empty frame); from NATO_MIN_ZOOM the NATO hostile symbol of the DCS type
 *    (config/natoSymbols.js, milsymbol), larger as the map zooms in;
 *  - data block (type / category and age of the sighting) from LABEL_MIN_ZOOM. A spotted group is several
 *    units a few meters apart: below the maximum zoom one label per group (air defence first) carries "+N";
 *    at the maximum zoom every unit has its own label, stacked upwards with a leader line (with the map tilted
 *    the leaders rise from the terrain instead of diving into it);
 *  - RED convoys (`convoys`: attack / recapture / artillery / SAM repair, DRED_GROUND) always, spotted or not:
 *    live position of the lead vehicle, bigger red diamond with a heading leader, all alike. Data block at every
 *    zoom, before the ground units' ones: "Convoy", vehicles / destination zone and speed (no type), never
 *    the kind (attack, recapture, artillery, repair);
 *  - click on a unit or convoy (symbol or label): onSelect(item). Capture phase on the map container, like the GCI BRAA
 *    tool, so the click never reaches MapLibre (zone / airport panels); every other click passes;
 *  - own overlay canvas under the aircraft one, redrawn on every map frame (terrain and pitch stay in step);
 *    no React state, no re-render of FrontlineMap on updates.
 */

// Units from MAP_VISIBILITY.groundUnits (fading in; the selected one always), labels from groundUnitLabels.
const LABEL_MIN_ZOOM = MAP_VISIBILITY.groundUnitLabels;
const AGE_REFRESH_MS = 30_000;
const HIT_PX = 9;
const LABEL_W = 120;
const LABEL_H = 24;
const STACK_MAX = 30;
const RED_COLOR = '#f87171';
const AAA_COLOR = '#fb923c';
const OUTLINE = '#0b1220';

// Draw order (higher on top) and label priority (higher first).
const PRIORITY = { OTHER: 0, AAA: 1, SHORAD: 2 };

// Convoys: all red, whatever their kind.
const CONVOY_LEADER_M = 400;
const CONVOY_MIN_KTS = 2;

const isConvoy = (item) => Boolean(item?.kind);
const colorOf = (item) => {
  if (isConvoy(item)) return RED_COLOR;
  return item.category === 'AAA' ? AAA_COLOR : RED_COLOR;
};
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function groundUnitTitle(unit, language = 'it') {
  return formatType(unit?.type) || (language === 'en' ? 'Unknown' : 'Sconosciuto');
}

/** DCORE zone name (zone_012) as the map shows it (Zona 012). */
export function formatZoneName(name, language = 'it') {
  const raw = String(name || '').trim();
  const match = raw.match(/^zone_(.+)$/i);
  if (!match) return raw;
  return `${language === 'en' ? 'Zone' : 'Zona'} ${match[1]}`;
}

// Convoys are never labelled with their kind (attack, recapture, artillery, repair): just "Convoy".
const convoyWord = (language) => (language === 'en' ? 'Convoy' : 'Convoglio');
const convoyVehicles = (convoy, language) => `${convoy.units} ${language === 'en' ? 'veh' : 'mezzi'}`;
const convoyDest = (convoy, language) => (convoy.dest ? `→ ${formatZoneName(convoy.dest, language)}` : '');

/** Two-line data block of a convoy: "Convoy" and vehicles / destination and speed (no vehicle type). */
function convoyText(convoy, language) {
  const line1 = `${convoyWord(language)} ${convoyVehicles(convoy, language)}`;
  const line2 = [convoyDest(convoy, language), `${Math.round(convoy.kts)}kt`].filter(Boolean).join(' ');
  return `${line1}\n${line2}`;
}

/** One-line title of a ground unit or convoy (coordinates popup). */
export function groundContactTitle(item, nowMs, language = 'it') {
  if (isConvoy(item)) {
    return [`${convoyWord(language)} ${convoyVehicles(item, language)}`, formatType(item.type), convoyDest(item, language)]
      .filter(Boolean).join(' · ');
  }
  const age = formatSpottedAge(item.spottedAt, nowMs, language);
  return [groundUnitTitle(item, language), item.category, age].filter(Boolean).join(' \u00b7 ');
}

export function formatSpottedAge(spottedAt, nowMs, language) {
  if (!Number.isFinite(spottedAt)) return '';
  const min = Math.max(0, Math.round((nowMs - spottedAt) / 60000));
  if (min < 1) return language === 'en' ? 'now' : 'ora';
  if (min < 60) return `${min}m`;
  return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`;
}

/** Diamond frame centred on (x, y), half-diagonal r; dome inside for air defence. */
function drawSymbol(ctx, x, y, r, unit) {
  const color = colorOf(unit);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r, y);
  ctx.closePath();
  ctx.fillStyle = unit.category === 'AAA' ? 'rgba(251,146,60,0.18)' : 'rgba(248,113,113,0.18)';
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3.5;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  if (unit.category === 'SHORAD' || unit.category === 'AAA') {
    const d = r * 0.42;
    ctx.beginPath();
    ctx.arc(x, y + d * 0.55, d, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }
}

/** Zoomed in: NATO hostile symbol of the DCS type, snapped to whole device pixels (otherwise blurred). */
function drawNatoSymbol(ctx, x, y, size, type) {
  const img = symbolImage(type, size, { side: 'red' });
  const left = Math.round((x - img.ax) * img.dpr) / img.dpr;
  const top = Math.round((y - img.ay) * img.dpr) / img.dpr;
  ctx.drawImage(img.canvas, left, top, img.w, img.h);
}

/** Convoy: bigger red diamond with a vehicle (ellipse) glyph, the same for every kind. */
function drawConvoySymbol(ctx, x, y, r) {
  const color = RED_COLOR;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r, y);
  ctx.closePath();
  ctx.fillStyle = 'rgba(248,113,113,0.22)';
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(x, y, r * 0.42, r * 0.24, 0, 0, Math.PI * 2);
  ctx.stroke();
}

/**
 * @param {import('maplibre-gl').Map|null} map
 * @param {boolean} visible
 * @param {string} language
 * @param {{ selectedId?: string|null, onSelect?: (unit: object) => void, interactive?: boolean }} [options]
 *        interactive false (spawn / tanker placement...): clicks are never captured.
 */
export default function useGroundContactsLayer(map, visible, language = 'it', options = {}) {
  const snapshotRef = useRef({ ground: [], convoys: [], clockOffsetMs: 0 });
  const visibleRef = useRef(visible);
  const languageRef = useRef(language);
  const optionsRef = useRef(options);
  const drawRef = useRef(() => {});
  visibleRef.current = visible;
  languageRef.current = language;
  optionsRef.current = options;
  const selectedId = options.selectedId ?? null;

  // Data: initial fetch + socket pushes (the aircraft hook listens to the same event).
  useEffect(() => {
    let cancelled = false;
    const apply = (data) => {
      if (!data) return;
      const ground = Array.isArray(data.ground) ? data.ground : [];
      const convoys = Array.isArray(data.convoys) ? data.convoys : [];
      const previous = snapshotRef.current;
      const serverTime = Number(data.serverTime);
      snapshotRef.current = {
        ground,
        convoys,
        clockOffsetMs: Number.isFinite(serverTime) ? serverTime - Date.now() : 0,
      };
      // A selected convoy keeps moving: hand its new position to the popup (same id, so it stays open).
      const { selectedId: current, onSelect } = optionsRef.current;
      if (current && typeof onSelect === 'function') {
        const fresh = convoys.find((item) => item.id === current);
        if (fresh) onSelect(fresh);
      }
      // Pushed every few seconds for the aircraft: redraw only when there is something to show or to clear.
      if (ground.length || convoys.length || previous.ground.length || previous.convoys.length) drawRef.current();
    };
    getAircraftTracks().then((data) => { if (!cancelled) apply(data); }).catch(() => {});
    const unsubscribe = socketService.on('aircraft-tracks:updated', apply);
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    if (!map) return undefined;
    let disposed = false;
    let hovering = false;
    let hits = []; // last frame: { unit, p, box } (box = its label, if any), topmost last
    const labelEls = new Map(); // id -> div
    const container = map.getContainer();

    // Right above the map canvas: the aircraft overlay (added earlier, also right after the map canvas) ends up
    // above this one, so aircraft and their data blocks stay on top of the ground units.
    const canvas = document.createElement('canvas');
    canvas.className = 'gci-tracks-canvas';
    map.getCanvas().after(canvas);
    const ctx = canvas.getContext('2d');

    const labelRoot = document.createElement('div');
    labelRoot.className = 'gci-labels';
    canvas.after(labelRoot);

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

    const placeLabel = (unit, box, text, seen, selected) => {
      seen.add(unit.id);
      let el = labelEls.get(unit.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'gci-label is-red is-dfow';
        labelRoot.appendChild(el);
        labelEls.set(unit.id, el);
      }
      if (el.textContent !== text) el.textContent = text;
      el.classList.toggle('is-aaa', unit.category === 'AAA');
      el.classList.toggle('is-selected', selected);
      el.style.transform = `translate(${Math.round(box.x)}px, ${Math.round(box.y)}px)`;
    };

    // Labels in priority order (air defence first). Below the maximum zoom a label that would overlap one
    // already placed is counted on it ("+N"); at the maximum zoom it moves up to the first free slot.
    const layoutLabels = (ordered, stack, r, rc) => {
      const placed = []; // { unit, p, box, hidden, stacked }
      for (let i = ordered.length - 1; i >= 0; i -= 1) {
        const { unit, p } = ordered[i];
        const box = isConvoy(unit)
          ? { x: p.x + rc + 4, y: p.y - 10, w: LABEL_W + 40, h: LABEL_H }
          : { x: p.x + r + 4, y: p.y - 8, w: LABEL_W, h: LABEL_H };
        const owner = placed.find((o) => overlaps(box, o.box));
        if (!owner) {
          placed.push({ unit, p, box, hidden: 0, stacked: false });
        } else if (!stack) {
          owner.hidden += 1;
        } else {
          let tries = 0;
          while (tries < STACK_MAX && placed.some((o) => overlaps(box, o.box))) {
            box.y -= LABEL_H + 2;
            tries += 1;
          }
          if (tries < STACK_MAX && box.y > -LABEL_H) placed.push({ unit, p, box, hidden: 0, stacked: true });
          else owner.hidden += 1;
        }
      }
      return placed;
    };

    const draw = () => {
      if (disposed) return;
      const { width, height } = fitCanvas();
      ctx.clearRect(0, 0, width, height);
      const seen = new Set();
      const frameHits = [];
      const units = visibleRef.current ? snapshotRef.current.ground : [];
      const convoys = visibleRef.current ? snapshotRef.current.convoys : [];
      if (units.length || convoys.length) {
        const zoom = map.getZoom();
        const f = Math.min(1, Math.max(0, (zoom - 6) / 5));
        // NATO symbols only zoomed in (natoSizeAt), the small diamonds below. r / rc = half width of the symbol.
        const natoSize = natoSizeAt(zoom);
        const nato = natoSize > 0;
        const r = nato ? natoSize * 0.76 : 4.5 + 2.5 * f;
        const rc = nato ? (natoSize + 4) * 0.76 : r + 3;
        const withLabels = zoom >= LABEL_MIN_ZOOM;
        const unitAlpha = fadeFactor(zoom, MAP_VISIBILITY.groundUnits);
        const atMaxZoom = zoom >= map.getMaxZoom() - 0.05;
        const lang = languageRef.current;
        const selected = optionsRef.current.selectedId ?? null;
        const nowMs = Date.now() + snapshotRef.current.clockOffsetMs;
        const inView = (p) => p && p.x > -20 && p.y > -20 && p.x < width + 20 && p.y < height + 20;

        // Air defence last, so it is drawn on top of the trucks of the same group.
        const ordered = [...units]
          .sort((a, b) => (PRIORITY[a.category] ?? 0) - (PRIORITY[b.category] ?? 0))
          .filter((unit) => unitAlpha > 0 || unit.id === selected)
          .map((unit) => ({ unit, p: projectAt(map, unit.lon, unit.lat, groundElevation(map, unit.lon, unit.lat)) }))
          .filter(({ p }) => inView(p));
        const convoyItems = convoys
          .map((unit) => ({ unit, p: projectAt(map, unit.lon, unit.lat, groundElevation(map, unit.lon, unit.lat)) }))
          .filter(({ p }) => inView(p));

        // Convoy labels at every zoom and before the ground units' ones (last in the list = placed first).
        const placed = layoutLabels(withLabels ? [...ordered, ...convoyItems] : convoyItems, atMaxZoom, r, rc);
        const boxes = new Map(placed.map((entry) => [entry.unit.id, entry.box]));

        // Leader lines from each unit up to its stacked label (bottom-left corner), under the symbols.
        ctx.globalAlpha = 0.7;
        ctx.lineWidth = 1;
        placed.forEach(({ unit, p, box, stacked }) => {
          if (!stacked) return;
          ctx.strokeStyle = colorOf(unit);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(box.x - 2, box.y + box.h - 4);
          ctx.stroke();
        });

        ordered.forEach(({ unit, p }) => {
          ctx.globalAlpha = 0.95 * (unit.id === selected ? 1 : unitAlpha);
          if (nato) drawNatoSymbol(ctx, p.x, p.y, natoSize, unit.type);
          else drawSymbol(ctx, p.x, p.y, r, unit);
          frameHits.push({ unit, p, r, box: boxes.get(unit.id) || null });
        });

        // Convoys on top: heading leader (CONVOY_LEADER_M ahead, follows map bearing and pitch), then the symbol.
        convoyItems.forEach(({ unit, p }) => {
          if (unit.kts >= CONVOY_MIN_KTS) {
            const [lon, lat] = offsetLonLat([unit.lon, unit.lat], unit.hdg, CONVOY_LEADER_M);
            const q = projectAt(map, lon, lat, groundElevation(map, lon, lat));
            if (q) {
              const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
              const k = Math.max(len, rc + 14) / len; // never shorter than the symbol at low zoom
              ctx.globalAlpha = 0.95;
              ctx.strokeStyle = colorOf(unit);
              ctx.lineWidth = 2;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(p.x, p.y);
              ctx.lineTo(p.x + (q.x - p.x) * k, p.y + (q.y - p.y) * k);
              ctx.stroke();
            }
          }
          ctx.globalAlpha = 1;
          if (nato) drawNatoSymbol(ctx, p.x, p.y, natoSize + 4, unit.type);
          else drawConvoySymbol(ctx, p.x, p.y, rc);
          frameHits.push({ unit, p, r: rc, box: boxes.get(unit.id) || null });
        });

        const sel = selected && [...ordered, ...convoyItems].find(({ unit }) => unit.id === selected);
        if (sel) {
          ctx.globalAlpha = 1;
          ctx.strokeStyle = '#fde68a';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(sel.p.x, sel.p.y, (isConvoy(sel.unit) ? rc : r) + 5, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;

        placed.forEach(({ unit, box, hidden }) => {
          let text;
          if (isConvoy(unit)) {
            text = convoyText(unit, lang);
          } else {
            const more = hidden ? ` +${hidden}` : '';
            const age = formatSpottedAge(unit.spottedAt, nowMs, lang);
            text = `${groundUnitTitle(unit, lang)}${more}\n${unit.category}${age ? ` ${age}` : ''}`;
          }
          placeLabel(unit, box, text, seen, unit.id === selected);
        });
      }
      hits = frameHits;
      labelEls.forEach((el, id) => {
        if (!seen.has(id)) {
          el.remove();
          labelEls.delete(id);
        }
      });
    };
    drawRef.current = draw;

    // Topmost hit at a container point: a label first (it is what the user reads), then the nearest symbol.
    const pick = ({ x, y }) => {
      for (let i = hits.length - 1; i >= 0; i -= 1) {
        const { box } = hits[i];
        if (box && x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) return hits[i].unit;
      }
      let best = null;
      let bestD = Infinity;
      for (let i = hits.length - 1; i >= 0; i -= 1) {
        const d = Math.hypot(hits[i].p.x - x, hits[i].p.y - y);
        // Within the drawn symbol (at least HIT_PX, for the small zoomed-out diamonds).
        if (d < bestD && d <= Math.max(HIT_PX, hits[i].r || 0)) {
          best = hits[i].unit;
          bestD = d;
        }
      }
      return best;
    };

    const toPoint = (event) => {
      const rect = map.getCanvas().getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    const armed = (event) => visibleRef.current
      && optionsRef.current.interactive !== false
      && typeof optionsRef.current.onSelect === 'function'
      && Boolean(event.target?.closest?.('.maplibregl-canvas-container'));

    // Capture phase on the map container: a click on a unit never reaches MapLibre (zone / airport panels).
    // A click already taken by the GCI BRAA tool (default prevented) is left alone.
    const onClick = (event) => {
      if (event.defaultPrevented || !armed(event)) return;
      const unit = pick(toPoint(event));
      if (!unit) return;
      event.stopPropagation();
      event.preventDefault();
      optionsRef.current.onSelect(unit);
    };
    const onMouseMove = (event) => {
      const over = armed(event) && Boolean(pick(toPoint(event)));
      if (over === hovering) return;
      hovering = over;
      map.getCanvas().style.cursor = over ? 'pointer' : '';
    };

    // The age of the sighting in the data blocks ages even without new data.
    const ageTimer = window.setInterval(() => {
      if (!document.hidden && snapshotRef.current.ground.length) draw();
    }, AGE_REFRESH_MS);

    map.on('render', draw);
    map.on('resize', draw);
    container.addEventListener('click', onClick, true);
    container.addEventListener('mousemove', onMouseMove);
    draw();

    return () => {
      disposed = true;
      window.clearInterval(ageTimer);
      container.removeEventListener('click', onClick, true);
      container.removeEventListener('mousemove', onMouseMove);
      drawRef.current = () => {};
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

  // Layer toggle, language and selection ring.
  useEffect(() => {
    drawRef.current();
  }, [visible, language, selectedId]);
}
