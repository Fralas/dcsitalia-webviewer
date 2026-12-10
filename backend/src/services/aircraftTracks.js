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
 *
 * The same file carries `ground`: RED ground units spotted by DCORE DFOW (fog of war). Their position is the one
 * at the moment of spotting (refreshed every few minutes by DFOW), not a live one: the browser never moves them.
 * And `convoys`: RED attack / recapture / artillery / SAM repair convoys (DRED_GROUND), always shown, spotted or not, with the
 * live position, heading and speed of the lead vehicle.
 */

const DEFAULT_TICK_SEC = 5;

// Late-activation templates not yet activated: DCS still lists them as in the air, with the speed set in
// the Mission Editor, but they never move (position identical tick after tick). A real AI aircraft always
// moves between two ticks, so AI tracks are hidden until they move. Players are always shown.
const FROZEN_POS_EPS = 0.00002;   // ~2 m in lat/lon
const FROZEN_ALT_EPS_FT = 3;

// Template groups that must never appear (unit name prefix, BLUE only: RED ids are anonymous).
const HIDDEN_NAME_PREFIXES = String(process.env.AIRCRAFT_TRACKS_HIDE_PREFIXES ?? 'REGION_,FAC_')
  .split(',').map((prefix) => prefix.trim().toUpperCase()).filter(Boolean);

function isHiddenTemplate(entry) {
  if (entry.player) return false;
  const id = entry.id.toUpperCase();
  return HIDDEN_NAME_PREFIXES.some((prefix) => id.startsWith(prefix));
}

function isFrozenAi(entry, previous) {
  if (entry.player) return false;
  // First sighting: wait one tick to see it move before showing it.
  if (!previous) return true;
  return Math.abs(entry.lat - previous.lat) < FROZEN_POS_EPS
    && Math.abs(entry.lon - previous.lon) < FROZEN_POS_EPS
    && Math.abs((entry.alt_ft ?? 0) - (previous.alt_ft ?? 0)) < FROZEN_ALT_EPS_FT;
}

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

const GROUND_CATEGORIES = new Set(['SHORAD', 'AAA', 'OTHER']);

function normalizeGround(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const lat = toNum(entry.lat);
  const lon = toNum(entry.lon);
  if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const id = String(entry.id || '').trim();
  if (!id) return null;
  const category = String(entry.category || '').toUpperCase();
  const spottedAt = toNum(entry.spotted_at);
  return {
    id,
    side: 'red',
    // Anonymous like the RED aircraft: type and DFOW category only, never the unit or group name.
    type: String(entry.type || '').trim(),
    category: GROUND_CATEGORIES.has(category) ? category : 'OTHER',
    lat,
    lon,
    alt_ft: toNum(entry.alt_ft),
    // Unix ms of the DFOW pass that saw the unit.
    spottedAt: spottedAt === null ? null : spottedAt * 1000,
  };
}

const CONVOY_KINDS = new Set(['attack', 'recapture', 'artillery', 'sam_repair']);

function normalizeConvoy(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const lat = toNum(entry.lat);
  const lon = toNum(entry.lon);
  if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const id = String(entry.id || '').trim();
  if (!id) return null;
  const kind = String(entry.kind || '').toLowerCase();
  const hdg = toNum(entry.hdg);
  return {
    id,
    side: 'red',
    kind: CONVOY_KINDS.has(kind) ? kind : 'attack',
    units: Math.max(1, Math.round(toNum(entry.units) || 1)),
    type: String(entry.type || '').trim(),
    // Destination zone (DCORE zone name, e.g. zone_012): already public on the map.
    dest: String(entry.dest || '').trim(),
    lat,
    lon,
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
  let ground = [];
  let convoys = [];
  let lastPositions = new Map(); // id -> last normalized entry (all tracks, hidden ones included)
  let updatedAt = null;
  let tickSec = DEFAULT_TICK_SEC;
  let lastMtimeMs = 0;
  let busy = false;
  let timer = null;

  const payload = () => ({ aircraft, ground, convoys, updatedAt, tickSec, serverTime: Date.now() });

  const broadcast = () => {
    io.volatile.emit('aircraft-tracks:updated', payload());
  };

  const clear = () => {
    lastPositions = new Map();
    if (aircraft.length === 0 && ground.length === 0 && convoys.length === 0) return;
    aircraft = [];
    ground = [];
    convoys = [];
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
      const normalized = incoming.map(normalizeAircraft).filter(Boolean);
      aircraft = normalized.filter((entry) => !isHiddenTemplate(entry) && !isFrozenAi(entry, lastPositions.get(entry.id)));
      lastPositions = new Map(normalized.map((entry) => [entry.id, entry]));
      ground = (Array.isArray(parsed?.ground) ? parsed.ground : []).map(normalizeGround).filter(Boolean);
      convoys = (Array.isArray(parsed?.convoys) ? parsed.convoys : []).map(normalizeConvoy).filter(Boolean);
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
