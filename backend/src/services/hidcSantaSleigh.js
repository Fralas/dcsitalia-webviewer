/**
 * Christmas easter egg: Santa's sleigh (pulled by rats instead of reindeer) flies over the map.
 * A logged-in user who clicks it gets SANTA_XP, at most once per calendar day (Europe/Rome),
 * until the end of the season. The XP is added to the pilot level like the mission XP
 * (hidcCampaign missionXpFor / allMissionXp, byType.SANTA).
 *
 * Season (inclusive, Rome calendar days), overridable from .env:
 *   HIDC_SANTA_FROM  default 2026-12-01
 *   HIDC_SANTA_UNTIL default 2027-01-03
 *
 * The sleigh position is not stored: every browser computes it from the clock on a loop
 * around the centre returned here, so everybody sees it in the same place.
 */
import { DOC, loadJson, saveJson } from '../db/jsonStore.js';

export const SANTA_XP = 30;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ROME_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit',
});

function envDay(name, fallback) {
  const value = String(process.env[name] || '').trim();
  return DAY_PATTERN.test(value) ? value : fallback;
}

/** "YYYY-MM-DD" of the given instant in Rome. */
export function romeDay(date = new Date()) {
  return ROME_DAY.format(date);
}

function emptyXp() {
  return { total: 0, completed: 0, byType: {} };
}

/** Centre and size of the loop: the middle of the frontline zones, or null (the client keeps its own). */
function routeFromZones(zones) {
  const points = (Array.isArray(zones) ? zones : [])
    .map((zone) => ({
      lat: Number(zone?.coordinates?.lat ?? zone?.lat),
      lon: Number(zone?.coordinates?.lon ?? zone?.lon),
    }))
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180);
  if (points.length === 0) return null;
  const lats = points.map((p) => p.lat);
  const lons = points.map((p) => p.lon);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  return {
    lat: (minLat + maxLat) / 2,
    lon: (minLon + maxLon) / 2,
    // Half extent of the area, clamped so the sleigh stays visible at the usual zoom.
    spanLat: Math.min(1.2, Math.max(0.25, (maxLat - minLat) / 2 * 0.6)),
    spanLon: Math.min(1.6, Math.max(0.35, (maxLon - minLon) / 2 * 0.6)),
  };
}

/**
 * @param {object} deps
 * @param {() => Array} deps.getZones
 */
export function createHidcSantaSleigh(deps = {}) {
  const from = envDay('HIDC_SANTA_FROM', '2026-12-01');
  const until = envDay('HIDC_SANTA_UNTIL', '2027-01-03');

  function readState() {
    const raw = loadJson(DOC.HIDC_EASTER_EGGS, null) || {};
    return {
      claims: raw.claims && typeof raw.claims === 'object' ? raw.claims : {},
      xp: raw.xp && typeof raw.xp === 'object' ? raw.xp : {},
    };
  }

  function writeState(state) {
    saveJson(DOC.HIDC_EASTER_EGGS, { claims: state.claims, xp: state.xp });
  }

  function isActive(day = romeDay()) {
    return day >= from && day <= until;
  }

  function getStatus(user) {
    const today = romeDay();
    const active = isActive(today);
    const claim = user?.id ? readState().claims[user.id] : null;
    return {
      active,
      from,
      until,
      xp: SANTA_XP,
      today,
      loggedIn: Boolean(user?.id),
      claimedToday: Boolean(claim && claim.lastDay === today),
      claims: Number(claim?.count) || 0,
      route: active && typeof deps.getZones === 'function' ? routeFromZones(deps.getZones()) : null,
    };
  }

  function claim(user) {
    const today = romeDay();
    if (!isActive(today)) {
      const error = new Error('La slitta è già tornata al Polo Nord.');
      error.status = 410;
      throw error;
    }
    const state = readState();
    const previous = state.claims[user.id];
    if (previous?.lastDay === today) {
      const error = new Error('Hai già preso gli XP della slitta oggi: torna domani!');
      error.status = 409;
      throw error;
    }
    state.claims[user.id] = {
      lastDay: today,
      count: (Number(previous?.count) || 0) + 1,
      name: String(user.username || user.global_name || '').slice(0, 64),
    };
    const xp = state.xp[user.id] || emptyXp();
    state.xp[user.id] = {
      total: (Number(xp.total) || 0) + SANTA_XP,
      completed: (Number(xp.completed) || 0) + 1,
      byType: { ...(xp.byType || {}), SANTA: ((xp.byType || {}).SANTA || 0) + 1 },
    };
    writeState(state);
    return { ok: true, xp: SANTA_XP, ...getStatus(user) };
  }

  return {
    getStatus,
    claim,
    xpFor(discordId) {
      const row = readState().xp[discordId];
      return row ? { total: Number(row.total) || 0, completed: Number(row.completed) || 0, byType: { ...(row.byType || {}) } } : emptyXp();
    },
    allXp() {
      return { ...readState().xp };
    },
  };
}
