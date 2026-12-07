import fs from 'fs';

/**
 * Real-time aircraft tracks for the map (BLUE, plus anonymous RED: type only).
 *
 * DCORE DBRIDGE_Tracks.lua rewrites Export_Aircraft_Tracks.json every few seconds (players only by default).
 * Kept cheap on purpose:
 *  - polling uses an async fs.stat and reads the file only when its mtime changed (no sync I/O on the event loop);
 *  - one broadcast per DCS tick, as volatile (a slow client skips a frame instead of queueing them);
 *  - the payload is compact; the browser interpolates between ticks with heading and speed.
 * When DCS stops writing (mission down, server crash) the tracks are cleared after staleMs.
 */

const DEFAULT_TICK_SEC = 5;

function toNum(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function normalizeAircraft(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const lat = toNum(entry.lat);
  const lon = toNum(entry.lon);
  if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const id = String(entry.id || '').trim();
  if (!id) return null;
  const hdg = toNum(entry.hdg);
  const red = String(entry.side || '').toLowerCase() === 'red';
  return {
    id,
    side: red ? 'red' : 'blue',
    // RED tracks are anonymous on the public site: type only, never a callsign or player name.
    name: red ? '' : String(entry.name || '').trim(),
    type: String(entry.type || '').trim(),
    heli: entry.heli === true,
    player: red ? false : entry.player === true,
    air: entry.air === true,
    lat,
    lon,
    alt_ft: toNum(entry.alt_ft),
    hdg: hdg === null ? 0 : ((hdg % 360) + 360) % 360,
    kts: Math.max(0, toNum(entry.kts) || 0),
  };
}

/**
 * @param {object} deps
 * @param {import('socket.io').Server} deps.io
 * @param {string|null} deps.file  Export_Aircraft_Tracks.json
 * @param {number} [deps.pollMs]
 */
export function createAircraftTracks({ io, file, pollMs = 1000 }) {
  let aircraft = [];
  let updatedAt = null;
  let tickSec = DEFAULT_TICK_SEC;
  let lastMtimeMs = 0;
  let busy = false;
  let timer = null;

  const payload = () => ({ aircraft, updatedAt, tickSec, serverTime: Date.now() });

  const broadcast = () => {
    io.volatile.emit('aircraft-tracks:updated', payload());
  };

  const clear = () => {
    if (aircraft.length === 0) return;
    aircraft = [];
    updatedAt = Date.now();
    broadcast();
  };

  const poll = async () => {
    if (busy || !file) return;
    busy = true;
    try {
      let stat;
      try {
        stat = await fs.promises.stat(file);
      } catch {
        clear();
        return;
      }

      const staleMs = Math.max(30_000, tickSec * 6 * 1000);
      if (Date.now() - stat.mtimeMs > staleMs) {
        clear();
        return;
      }
      if (stat.mtimeMs === lastMtimeMs) return;

      const raw = await fs.promises.readFile(file, 'utf8');
      if (!raw || !raw.trim()) return;
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return; // partial write: retry on the next poll
      }
      lastMtimeMs = stat.mtimeMs;

      const incoming = Array.isArray(parsed?.aircraft) ? parsed.aircraft : [];
      aircraft = incoming.map(normalizeAircraft).filter(Boolean);
      tickSec = Math.max(1, toNum(parsed?.tick_sec) || DEFAULT_TICK_SEC);
      // Interpolation is anchored to when the file was written (mtime), not to the DCS clock.
      updatedAt = Math.round(stat.mtimeMs);
      broadcast();
    } catch (error) {
      console.error('Failed aircraft tracks sync:', error.message);
    } finally {
      busy = false;
    }
  };

  return {
    start() {
      if (timer || !file) return;
      poll();
      timer = setInterval(poll, pollMs);
      timer.unref?.();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
    getState: payload,
    sendTo(socket) {
      socket.emit('aircraft-tracks:updated', payload());
    },
  };
}
