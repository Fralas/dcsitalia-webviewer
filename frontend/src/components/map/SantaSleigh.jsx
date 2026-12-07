import { useCallback, useEffect, useRef, useState } from 'react';
import { useUser } from '../../contexts/UserContext';
import { claimSantaSleigh, getSantaSleigh } from '../../services/api';
import { projectTrack } from './gciGeo';
import { projectAircraft } from './gciProject';
import { LEADER_SEC, PLANE_SVG, TRAIL_POINTS, trackDataLine } from './useAircraftTracksLayer';
import './GciTracks.css';
import './SantaSleigh.css';

/**
 * Christmas easter egg: a fake GCI track of Santa's sleigh, pulled by rats instead of reindeer.
 * It looks exactly like a friendly player track (same square symbol, 60 s speed vector, history dots
 * every 5 s and data block as useAircraftTracksLayer), but it is always on the map.
 * It loops over the theatre until early January (season decided by the backend, /api/hidc/easter/santa).
 * A click gives the signed-in user +XP once a day (POST .../claim); guests just get a wink.
 *
 * The position is a function of the clock (same for every browser), so nothing is broadcast.
 * It is a DOM element in the map canvas container, placed at its altitude like the real tracks (gciProject.js):
 * the BRAA tool ignores clicks on .santa-sleigh, and the map never sees them.
 */

const LOOP_MS = 45 * 60 * 1000;
const TRAIL_STEP_MS = 5000; // DCS tracks tick (DBRIDGE_Tracks tick_sec)
const FRAME_MS = 80;
const STATUS_REFRESH_MS = 10 * 60 * 1000;
const BUBBLE_MS = 4500;
const ALT_FT = 35000;
const M_PER_DEG = 111320;
const MS_TO_KTS = 1.943844;

const TEXT = {
  it: {
    callsign: 'SANTA 1-1',
    title: 'Babbo Natale (ha perso le renne)',
    claimed: (xp) => `+${xp} XP! Ho ho ho... squit!`,
    already: 'Hai già preso gli XP della slitta oggi: torna domani!',
    login: (xp) => `Accedi con Discord per prendere ${xp} XP dalla slitta.`,
    error: 'La slitta non risponde, riprova.',
    done: 'XP di oggi presi',
  },
  en: {
    callsign: 'SANTA 1-1',
    title: 'Santa Claus (lost his reindeer)',
    claimed: (xp) => `+${xp} XP! Ho ho ho... squeak!`,
    already: 'You already took the sleigh XP today: come back tomorrow!',
    login: (xp) => `Sign in with Discord to grab ${xp} XP from the sleigh.`,
    error: 'The sleigh is not answering, try again.',
    done: "Today's XP taken",
  },
};

const SLEIGH = { air: true, alt_ft: ALT_FT };

/** Same zoom curve as the track layer: icon-size 0.8 at z5 -> 1.05 at z9; trail dots 1.4 -> 2.2 px. */
function zoomLerp(zoom, at5, at9) {
  const f = Math.min(1, Math.max(0, (zoom - 5) / 4));
  return at5 + (at9 - at5) * f;
}

/** Figure-eight around the route centre; returns position, heading and ground speed at time ms. */
function sleighAt(route, ms) {
  const k = (2 * Math.PI) / LOOP_MS;
  const t = (ms % LOOP_MS) * k;
  const lon = route.lon + route.spanLon * Math.sin(t);
  const lat = route.lat + route.spanLat * 0.55 * Math.sin(2 * t);
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const vEast = route.spanLon * Math.cos(t) * k * M_PER_DEG * cosLat; // m per ms
  const vNorth = route.spanLat * 1.1 * Math.cos(2 * t) * k * M_PER_DEG;
  const hdg = ((Math.atan2(vEast, vNorth) * 180) / Math.PI + 360) % 360;
  const kts = Math.hypot(vEast, vNorth) * 1000 * MS_TO_KTS;
  return { lat, lon, hdg, kts };
}

export default function SantaSleigh({ map, language = 'it' }) {
  const { user } = useUser();
  const userId = user?.id || null;
  const [status, setStatus] = useState(null);
  const statusRef = useRef(null);
  const partsRef = useRef(null);
  const bubbleTimerRef = useRef(null);
  const busyRef = useRef(false);
  const fallbackRouteRef = useRef(null);
  const text = TEXT[language === 'en' ? 'en' : 'it'];
  const textRef = useRef(text);
  textRef.current = text;

  const loadStatus = useCallback(() => getSantaSleigh()
    .then((data) => setStatus(data && typeof data === 'object' ? data : null))
    .catch(() => {}), []);

  useEffect(() => {
    loadStatus();
    const timer = window.setInterval(loadStatus, STATUS_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [loadStatus, userId]);

  useEffect(() => {
    statusRef.current = status;
    const parts = partsRef.current;
    if (!parts) return;
    parts.root.classList.toggle('is-claimed', Boolean(status?.claimedToday));
    parts.root.title = status?.claimedToday ? `${textRef.current.title} - ${textRef.current.done}` : textRef.current.title;
  }, [status, language]);

  const showBubble = useCallback((message, tone) => {
    const parts = partsRef.current;
    if (!parts) return;
    parts.bubble.textContent = message;
    parts.bubble.className = `santa-bubble is-${tone} is-visible`;
    if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = window.setTimeout(() => {
      parts.bubble.classList.remove('is-visible');
    }, BUBBLE_MS);
  }, []);

  const onSleighClick = useCallback(async () => {
    const current = statusRef.current;
    const t = textRef.current;
    if (!current?.active || busyRef.current) return;
    if (!current.loggedIn) {
      showBubble(t.login(current.xp), 'info');
      return;
    }
    if (current.claimedToday) {
      showBubble(t.already, 'info');
      return;
    }
    busyRef.current = true;
    try {
      const result = await claimSantaSleigh();
      setStatus(result);
      showBubble(t.claimed(result?.xp ?? current.xp), 'ok');
    } catch (error) {
      if (error?.status === 409) {
        setStatus((prev) => (prev ? { ...prev, claimedToday: true } : prev));
        showBubble(t.already, 'info');
      } else if (error?.status === 401) {
        setStatus((prev) => (prev ? { ...prev, loggedIn: false } : prev));
        showBubble(t.login(current.xp), 'info');
      } else {
        showBubble(error?.message || t.error, 'warn');
      }
    } finally {
      busyRef.current = false;
    }
  }, [showBubble]);

  const active = Boolean(status?.active);

  useEffect(() => {
    if (!map || !active) return undefined;

    const root = document.createElement('div');
    root.className = 'santa-sleigh';
    root.setAttribute('role', 'button');
    root.setAttribute('aria-label', textRef.current.title);
    root.tabIndex = 0;
    root.innerHTML = `
      ${'<div class="santa-trail-dot"></div>'.repeat(TRAIL_POINTS)}
      <div class="santa-stalk"></div>
      <div class="santa-leader"></div>
      <div class="santa-icon">${PLANE_SVG}</div>
      <div class="gci-label santa-label"></div>
      <div class="santa-bubble"></div>`;
    const parts = {
      root,
      dots: [...root.querySelectorAll('.santa-trail-dot')],
      icon: root.querySelector('.santa-icon'),
      leader: root.querySelector('.santa-leader'),
      stalk: root.querySelector('.santa-stalk'),
      label: root.querySelector('.santa-label'),
      bubble: root.querySelector('.santa-bubble'),
    };
    partsRef.current = parts;
    root.classList.toggle('is-claimed', Boolean(statusRef.current?.claimedToday));
    root.title = textRef.current.title;

    // Keep the click away from the map (zone selection, BRAA, context menu).
    const stop = (event) => event.stopPropagation();
    const onClick = (event) => {
      event.stopPropagation();
      event.preventDefault();
      onSleighClick();
    };
    const onKey = (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onSleighClick();
      }
    };
    ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'contextmenu', 'touchstart', 'wheel']
      .forEach((type) => root.addEventListener(type, stop));
    root.addEventListener('click', onClick);
    root.addEventListener('keydown', onKey);

    // In the canvas container after the track overlays: above them, under popups opened later.
    map.getCanvasContainer().appendChild(root);

    let frame = 0;
    let lastDraw = 0;
    let lastLabel = '';
    // Redrawn on every map frame (pan, zoom, tilt: in step with the track overlay, no lag behind the map)
    // and, while the map is still, by a light timer that moves the sleigh along its route.
    const paint = () => {
      let route = statusRef.current?.route;
      if (!route) {
        if (!fallbackRouteRef.current) {
          const center = map.getCenter();
          fallbackRouteRef.current = { lat: center.lat, lon: center.lng, spanLat: 0.8, spanLon: 1.1 };
        }
        route = fallbackRouteRef.current;
      }
      const nowMs = Date.now();
      const pos = sleighAt(route, nowMs);
      const here = projectAircraft(map, SLEIGH, pos.lon, pos.lat);
      root.style.visibility = here ? '' : 'hidden';
      if (!here) return;
      root.style.transform = `translate(${(here.x - 12).toFixed(1)}px, ${(here.y - 12).toFixed(1)}px)`;
      const zoom = map.getZoom();
      // The 24 px symbol is drawn at half size, like the track icons (pixelRatio 2).
      parts.icon.style.transform = `translate(-50%, -50%) scale(${(zoomLerp(zoom, 0.8, 1.05) / 2).toFixed(3)})`;
      const segment = (el, to) => {
        const dx = to.x - here.x;
        const dy = to.y - here.y;
        el.style.width = `${Math.hypot(dx, dy).toFixed(1)}px`;
        el.style.transform = `rotate(${((Math.atan2(dy, dx) * 180) / Math.PI).toFixed(1)}deg)`;
      };
      // Speed vector: where the sleigh will be in LEADER_SEC, at the same altitude.
      const [nextLon, nextLat] = projectTrack({ ...pos, air: true }, LEADER_SEC);
      const there = projectAircraft(map, SLEIGH, nextLon, nextLat);
      if (there) segment(parts.leader, there);
      // Drop line to the ground when the map is tilted, like the tracks.
      const tilted = map.getPitch() > 5;
      parts.stalk.style.display = tilted ? '' : 'none';
      if (tilted) segment(parts.stalk, map.project([pos.lon, pos.lat]));
      // History dots at the last tick positions, newest brightest (like gci-trails-layer).
      const dotPx = zoomLerp(zoom, 1.4, 2.2) * 2;
      const lastTick = Math.floor(nowMs / TRAIL_STEP_MS) * TRAIL_STEP_MS;
      parts.dots.forEach((dot, i) => {
        const past = sleighAt(route, lastTick - i * TRAIL_STEP_MS);
        const p = projectAircraft(map, SLEIGH, past.lon, past.lat);
        if (!p) return;
        dot.style.width = `${dotPx}px`;
        dot.style.height = `${dotPx}px`;
        dot.style.transform = `translate(${(p.x - here.x - dotPx / 2).toFixed(1)}px, ${(p.y - here.y - dotPx / 2).toFixed(1)}px)`;
        dot.style.opacity = (0.6 * (TRAIL_POINTS - i) / TRAIL_POINTS).toFixed(2);
      });
      const t = textRef.current;
      const label = `${t.callsign}\n${trackDataLine({ air: true, alt_ft: ALT_FT, kts: pos.kts })}`;
      if (label !== lastLabel) {
        parts.label.textContent = label;
        lastLabel = label;
      }
    };
    const tick = (now) => {
      frame = window.requestAnimationFrame(tick);
      if (now - lastDraw < FRAME_MS) return;
      lastDraw = now;
      paint();
    };
    map.on('render', paint);
    frame = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(frame);
      try {
        map.off('render', paint);
      } catch {
        // map already removed
      }
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
      root.remove();
      partsRef.current = null;
    };
  }, [map, active, onSleighClick]);

  return null;
}
