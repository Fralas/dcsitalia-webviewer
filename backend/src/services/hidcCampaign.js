/**
 * HIDC campaign service: DCS pilot link, personal XP, active-region votes.
 *
 * DCORE files (same machine, see DCORE src/DBRIDGE and src/DMAP):
 *   - Export_Pilot_LinkRequests.json  hook DPILOT_LinkHook.lua appends "code|ucid|name|ts" lines (we truncate after use)
 *   - Export_Pilot_Connections.json   same hook, "ucid|name|ip|ts" per DCS connection: automatic link when the
 *                                     site user had the same IP (stored only as HMAC, never shown; we truncate)
 *   - Export_Pilot_Stats.json         DBRIDGE_Pilots.lua: flight time / sorties / XP / level per UCID (read-only)
 *   - Export_Pilot_Cargo.json         DBRIDGE_Cargo.lua: sling-load deliveries / kg / km per UCID (read-only)
 *   - Export_DCampaign_Focus.json     DMAP_Focus.lua: active region, BLUE attack region, candidates (read-only)
 *   - Export_DRegion_Status.json      DMAP_Region.lua: region -> "blue" | "red" (read-only)
 *   - Export_Pilot_WebLevels.json     written here: effective site level per UCID (mission XP, DCSServerBot),
 *                                     read by DBRIDGE_Pilots / DPILOT_SlotHook for the in-game level unlocks
 * Missions (services/hidcMissions.js): SEAD / DEAD / CAS / LOGISTICS per zone, accepted on the site,
 * completed in DCS within 2 hours; their XP is added to the pilot level.
 * Region votes open by themselves after each conquest, or are started by a pilot of level >= 5:
 * pilots pick the region to attack and the BLUE region to attack from; the winner is applied
 * through the DBRIDGE command queue (type "focus_vote").
 *
 * When DCSServerBot is configured (deps.serverBot, DCSSB_DATABASE_URL) it replaces the first two:
 * the Discord link comes from the bot's /linkme (players.discord_id) and XP is computed here from
 * its statistics table (slot time + landed sorties), with the same level curve as DBRIDGE_Pilots.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { DOC, loadJson, saveJson } from '../db/jsonStore.js';
import { optionalPath } from '../config/envPaths.js';
import * as discordAuth from './discordAuth.js';
import { createHidcMissions } from './hidcMissions.js';
import { mergeHistory } from './hidcMissionHistory.js';
import { createHidcAirLift, AIRLIFT_AIRCRAFT } from './hidcAirLift.js';
import { PILOT_ASSET_UNLOCKS } from '../config/pilotUnlocks.config.js';
import { createHidcCargoMissions, readDeliveriesFile } from './hidcCargoMissions.js';
import { createHidcVoteDiscord } from './hidcVoteDiscord.js';
import { createHidcSantaSleigh } from './hidcSantaSleigh.js';

const LINK_CODE_PATTERN = /^HIDC-[A-Z0-9]{6}$/;
const LINK_CODE_TTL_MS = 15 * 60 * 1000;

// Link automatico via IP: stesso IP pubblico sul sito e in DCS entro la finestra -> link permanente.
// Gli IP non vengono mai salvati in chiaro (HMAC con sale persistente) ne' mostrati a nessuno.
const IP_LINK = Object.freeze({
  enabled: String(process.env.HIDC_IP_LINK || '').trim().toLowerCase() !== 'false',
  windowMs: envInt('HIDC_IP_LINK_WINDOW_H', 12) * 60 * 60 * 1000,
  webTouchMs: 5 * 60 * 1000,      // rinnovo del "visto sul sito" al massimo ogni 5 min per utente
  maxIpsPerEntry: 5,
});
const REGION_PATTERN = /^REGION_\d{2}$/;

function envInt(name, fallback) {
  const value = Number.parseInt(process.env[name], 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function envIntOrZero(name, fallback) {
  const value = Number.parseInt(process.env[name], 10);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

// Region votes: open by themselves after each conquest, or started by a pilot (see tickVotes / startVote).
export const VOTE_RULES = Object.freeze({
  minStartLevel: envIntOrZero('HIDC_VOTE_MIN_LEVEL', 10),
  minVoterLevel: envIntOrZero('HIDC_VOTE_MIN_VOTER_LEVEL', 0),
  // After a pilot-started round, wait this long before another one can be started.
  cooldownMs: envIntOrZero('HIDC_VOTE_COOLDOWN_MIN', 60) * 60 * 1000,
  // Ballots needed for a round to be valid. Below it an automatic round is extended,
  // a pilot-started round closes and the active region stays.
  minVotes: envInt('HIDC_VOTE_MIN_VOTES', 3),
  durationMs: envInt('HIDC_VOTE_DURATION_MIN', 120) * 60 * 1000,
  retryMs: envInt('HIDC_VOTE_RETRY_MIN', 10) * 60 * 1000,
  applyTimeoutMs: envInt('HIDC_VOTE_APPLY_TIMEOUT_MIN', 7 * 24 * 60) * 60 * 1000,
  // Discord ids allowed to start and vote below the min levels (comma separated), e.g. staff or testers.
  levelBypassIds: String(process.env.HIDC_VOTE_LEVEL_BYPASS_IDS || '').split(',').map((id) => id.trim()).filter(Boolean),
});

const HISTORY_LIMIT = 20;

// Test only: force a pilot level per Discord id, "id:level,id:level" (e.g. to try the C-130 at level 80).
// Ignored in production.
const LEVEL_OVERRIDES = process.env.NODE_ENV === 'production'
  ? new Map()
  : new Map(String(process.env.HIDC_LEVEL_OVERRIDES || '').split(',')
    .map((entry) => entry.split(':').map((part) => part.trim()))
    .filter(([id, level]) => id && Number.isFinite(Number.parseInt(level, 10)))
    .map(([id, level]) => [id, Number.parseInt(level, 10)]));

function sanitizeText(value, maxLen = 120) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value).trim().slice(0, maxLen);
}

function regionLabel(regionId) {
  const match = String(regionId || '').match(/^REGION_0*(\d+)$/);
  return match ? `Regione ${match[1]}` : String(regionId || '?');
}

function readJsonFile(targetPath, fallback = null) {
  try {
    if (!targetPath || !fs.existsSync(targetPath)) return fallback;
    const raw = fs.readFileSync(targetPath, 'utf8');
    if (!raw || raw.trim() === '') return fallback;
    return JSON.parse(raw);
  } catch (error) {
    console.error(`HIDC read error (${targetPath}):`, error.message);
    return fallback;
  }
}

/**
 * @param {object} deps
 * @param {string|null} deps.dbridgeDir      DCORE src/DBRIDGE directory (inferred by server.js)
 * @param {(cmd: object) => object} deps.enqueueWebCommand
 * @param {(id: string) => boolean} deps.hasWebCommand
 * @param {(id: string) => object|null} deps.getWebCommandResult
 * @param {(event: string, payload: object) => void} deps.emit
 * @param {object} [deps.serverBot]  createDcsServerBot() instance (optional)
 * @param {() => Array} [deps.getZones]  frontline zones (id, status, tasks) for the missions
 * @param {(event: object) => void} [deps.pushFeed]  site activity feed
 * @param {() => Array} [deps.getActiveAirports]  BLUE airports (AI logistics missions)
 * @param {(airportId: string) => Array} [deps.getAirportStock]  warehouse rows of an airport
 * @param {() => number|null} [deps.readBluePoints]
 */
export function createHidcCampaign(deps) {
  const dbridgeDir = deps.dbridgeDir || null;
  const dcoreSrcDir = dbridgeDir ? path.dirname(dbridgeDir) : null;
  const files = {
    linkRequests: optionalPath('HIDC_PILOT_LINK_REQUESTS_FILE')
      || (dbridgeDir ? path.join(dbridgeDir, 'Export_Pilot_LinkRequests.json') : null),
    // Hook DPILOT_LinkHook.lua: "ucid|name|ip|ts" per connessione (link automatico via IP, svuotato dopo l'uso).
    connections: optionalPath('HIDC_PILOT_CONNECTIONS_FILE')
      || (dbridgeDir ? path.join(dbridgeDir, 'Export_Pilot_Connections.json') : null),
    stats: optionalPath('HIDC_PILOT_STATS_FILE')
      || (dbridgeDir ? path.join(dbridgeDir, 'Export_Pilot_Stats.json') : null),
    cargo: optionalPath('HIDC_PILOT_CARGO_FILE')
      || (dbridgeDir ? path.join(dbridgeDir, 'Export_Pilot_Cargo.json') : null),
    focus: optionalPath('HIDC_FOCUS_FILE')
      || (dcoreSrcDir ? path.join(dcoreSrcDir, 'DMAP', 'Export_DCampaign_Focus.json') : null),
    regionStatus: optionalPath('HIDC_REGION_STATUS_FILE')
      || (dcoreSrcDir ? path.join(dcoreSrcDir, 'DMAP', 'Export_DRegion_Status.json') : null),
    // CAP mission (DCORE DBRIDGE_Cap.lua): RED aircraft in the active area, cumulative time in area per UCID.
    capStatus: optionalPath('HIDC_CAP_STATUS_FILE')
      || (dbridgeDir ? path.join(dbridgeDir, 'Export_CAP_Status.json') : null),
    // ADVBASE / HUB missions (DCORE DMAS_AdvanceBase.lua): build status of each Advanced Base and LOGI HUB.
    buildStatus: optionalPath('HIDC_BUILD_STATUS_FILE')
      || (dcoreSrcDir ? path.join(dcoreSrcDir, 'DMAS', 'AdvanceBase_Status.json') : null),
    // BOARD missions (DCORE DNAVAL): unknown merchant ships and their boarded status.
    shipPositions: optionalPath('SHIP_POSITIONS_FILE')
      || (dbridgeDir ? path.join(dbridgeDir, 'Export_Ship_Positions.json') : null),
    // RIG missions (DCORE DSCORE_Rigs.lua): owner of each oil rig OR_XX.
    oilRigs: optionalPath('HIDC_OIL_RIGS_FILE')
      || (dcoreSrcDir ? path.join(dcoreSrcDir, 'DSCORE', 'Export_Oil_Rigs.json') : null),
    // BAI missions (DCORE DRED_GROUND GROUND.lua): RED convoys on the move (attack, recapture, SAM repair).
    convoys: optionalPath('HIDC_CONVOYS_FILE')
      || (dcoreSrcDir ? path.join(dcoreSrcDir, 'DRED_GROUND', 'Export_Ground_Convoys.json') : null),
    airlift: optionalPath('HIDC_AIRLIFT_STATE_FILE')
      || (dbridgeDir ? path.join(dbridgeDir, 'Export_AirLift.json') : null),
    // Production crates delivered at BLUE airports (DCORE DWAREHOUSE), for the "Trasporto cargo" missions.
    productionDeliveries: optionalPath('HIDC_PRODUCTION_DELIVERIES_FILE')
      || (dcoreSrcDir ? path.join(dcoreSrcDir, 'DWAREHOUSE', 'Export_Production_Deliveries.json') : null),
    // Written by the site: effective level per UCID for the in-game unlocks (DCORE DBRIDGE_Pilots).
    webLevels: optionalPath('HIDC_PILOT_WEB_LEVELS_FILE')
      || (dbridgeDir ? path.join(dbridgeDir, 'Export_Pilot_WebLevels.json') : null),
  };
  const botToken = String(process.env.DISCORD_BOT_TOKEN || '').trim();
  // Votes go to their own channel if set, otherwise to the campaign notifications channel.
  const voteChannelId = String(process.env.HIDC_VOTE_CHANNEL_ID || process.env.DISCORD_NOTIFY_CHANNEL_ID || '').trim();
  const siteUrl = String(process.env.FRONTEND_URL || '').trim();
  let linkRequestsSignature = '';
  const serverBot = deps.serverBot?.enabled ? deps.serverBot : null;

  // XP rules used with DCSServerBot (DCORE exports its own rules in Export_Pilot_Stats.json).
  const botRules = {
    xp_per_flight_minute: envIntOrZero('HIDC_XP_PER_MINUTE', 1),
    xp_per_sortie: envIntOrZero('HIDC_XP_PER_SORTIE', 10),
    level_max: envInt('HIDC_LEVEL_MAX', 110),
    level_xp_base: envInt('HIDC_LEVEL_XP_BASE', 60),
    level_xp_exp: Number.parseFloat(process.env.HIDC_LEVEL_XP_EXP) > 0 ? Number.parseFloat(process.env.HIDC_LEVEL_XP_EXP) : 1,
    source: 'dcsserverbot',
  };
  // Same curve as DBRIDGE_Pilots.lua: floor(base * L^exp), L = 0..max.
  const botThresholds = Array.from({ length: botRules.level_max + 1 }, (_, level) => (
    Math.floor(botRules.level_xp_base * level ** botRules.level_xp_exp)
  ));

  function botXp(entry) {
    const totals = entry?.totals;
    if (!totals) return { xp: 0, flightXp: 0, sortieXp: 0, sorties: 0 };
    const sorties = Math.min(totals.takeoffs, totals.landings);
    const flightXp = Math.floor(totals.playtimeSec / 60) * botRules.xp_per_flight_minute;
    const sortieXp = sorties * botRules.xp_per_sortie;
    return { xp: flightXp + sortieXp, flightXp, sortieXp, sorties };
  }

  function linkDisabledError() {
    const error = new Error('Il collegamento DCS si fa con /linkme di DCSServerBot sul Discord.');
    error.status = 409;
    return error;
  }

  // ---------------------------------------------------------------- storage

  function readLinks() {
    const raw = loadJson(DOC.HIDC_PILOT_LINKS, {});
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  }

  function readCodes() {
    const raw = loadJson(DOC.HIDC_PILOT_LINK_CODES, {});
    const codes = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const now = Date.now();
    let changed = false;
    Object.entries(codes).forEach(([code, entry]) => {
      if ((Number(entry?.expiresAt) || 0) <= now) {
        delete codes[code];
        changed = true;
      }
    });
    if (changed) saveJson(DOC.HIDC_PILOT_LINK_CODES, codes);
    return codes;
  }

  function readVotes() {
    const raw = loadJson(DOC.HIDC_REGION_VOTES, { current: null, history: [] });
    return {
      current: raw?.current && typeof raw.current === 'object' ? raw.current : null,
      history: Array.isArray(raw?.history) ? raw.history : [],
      lastFocusTarget: REGION_PATTERN.test(String(raw?.lastFocusTarget || '')) ? raw.lastFocusTarget : null,
    };
  }

  function writeVotes(state) {
    saveJson(DOC.HIDC_REGION_VOTES, {
      current: state.current || null,
      history: (state.history || []).slice(0, HISTORY_LIMIT),
      lastFocusTarget: state.lastFocusTarget || null,
    });
  }

  // ---------------------------------------------------------------- DCORE exports

  function readStats() {
    if (serverBot) {
      const snap = serverBot.getSnapshot();
      return {
        pilots: {},
        thresholds: botThresholds,
        rules: botRules,
        updatedAt: snap.updatedAt,
        available: Boolean(snap.ok),
        source: 'dcsserverbot',
      };
    }
    const parsed = readJsonFile(files.stats, null);
    const thresholds = Array.isArray(parsed?.level_thresholds) && parsed.level_thresholds.length > 0
      ? parsed.level_thresholds.map((value) => Number(value) || 0)
      : [0];
    return {
      pilots: parsed?.pilots && typeof parsed.pilots === 'object' ? parsed.pilots : {},
      thresholds,
      rules: parsed?.rules || null,
      updatedAt: Number(parsed?.updated_at) || null,
      available: Boolean(parsed),
    };
  }

  // Logistica per pilota (DCORE DBRIDGE_Cargo: casse al gancio o nel vano, truppe): somma sugli UCID collegati allo stesso account.
  function cargoForUcids(ucids) {
    if (serverBot?.getCargo) return serverBot.getCargo(ucids);
    const parsed = readJsonFile(files.cargo, null);
    const pilots = parsed?.pilots && typeof parsed.pilots === 'object' ? parsed.pilots : null;
    if (!pilots) return null;
    let found = false;
    const out = {
      deliveries: 0, kg: 0, km: 0, tkm: 0, last: null, bestKm: 0, bestKg: 0, bestAt: null,
      troops: 0, troopsKg: 0, troopsKm: 0, troopsTkm: 0,
    };
    (ucids || []).forEach((ucid) => {
      const row = pilots[ucid];
      if (!row) return;
      found = true;
      out.deliveries += Number(row.deliveries) || 0;
      out.kg += Number(row.kg) || 0;
      out.km += Number(row.km) || 0;
      out.tkm += Number(row.tkm) || 0;
      // Truppe imbarcate e sbarcate (DBRIDGE_Cargo troops_*).
      out.troops += Number(row.troops) || 0;
      out.troopsKg += Number(row.troops_kg) || 0;
      out.troopsKm += Number(row.troops_km) || 0;
      out.troopsTkm += Number(row.troops_tkm) || 0;
      // Longest single delivery (DBRIDGE_Cargo best_km / best_kg / best_at).
      if ((Number(row.best_km) || 0) > out.bestKm) {
        out.bestKm = Number(row.best_km) || 0;
        out.bestKg = Number(row.best_kg) || 0;
        out.bestAt = Number(row.best_at) || null;
      }
      const last = Number(row.last) || 0;
      if (last && (!out.last || last > out.last)) out.last = last;
    });
    return found ? out : {
      deliveries: 0, kg: 0, km: 0, tkm: 0, last: null, bestKm: 0, bestKg: 0, bestAt: null,
      troops: 0, troopsKg: 0, troopsKm: 0, troopsTkm: 0,
    };
  }

  // ---------------------------------------------------------------- test levels (never in production)
  // Accounts allowed to force their own level from the map test menu: HIDC_LEVEL_OVERRIDES ids and
  // HIDC_VOTE_LEVEL_BYPASS_IDS (staff / testers). The level picked in the menu wins over the .env one.

  function canUseTestLevel(discordId) {
    if (process.env.NODE_ENV === 'production' || !discordId) return false;
    const id = String(discordId);
    return LEVEL_OVERRIDES.has(id) || VOTE_RULES.levelBypassIds.includes(id);
  }

  function readTestLevels() {
    const raw = loadJson(DOC.HIDC_DEV_LEVELS, {});
    return raw && typeof raw === 'object' ? raw : {};
  }

  /** Forced level of an account, or null (menu choice first, then HIDC_LEVEL_OVERRIDES). */
  function forcedLevel(discordId) {
    if (!canUseTestLevel(discordId)) return null;
    const id = String(discordId);
    const picked = readTestLevels()[id];
    if (picked === 'real') return null;
    if (Number.isFinite(Number(picked))) return Number(picked);
    return LEVEL_OVERRIDES.has(id) ? LEVEL_OVERRIDES.get(id) : null;
  }

  function setTestLevel(user, level) {
    if (!canUseTestLevel(user?.id)) {
      const error = new Error('Livello di test non disponibile per questo account.');
      error.status = 403;
      throw error;
    }
    const levels = readTestLevels();
    if (level == null) {
      levels[String(user.id)] = 'real';
    } else {
      const value = Math.floor(Number(level));
      if (!Number.isFinite(value) || value < 0 || value > botRules.level_max) {
        const error = new Error(`Livello non valido (0-${botRules.level_max}).`);
        error.status = 400;
        throw error;
      }
      levels[String(user.id)] = value;
    }
    saveJson(DOC.HIDC_DEV_LEVELS, levels);
    deps.emit('hidc:campaign-updated', { reason: 'test-level' });
    deps.emit('hidc:airlift-updated', { reason: 'test-level' });
  }

  /** XP set exactly to the threshold of a forced test level, so higher and lower levels can both be tried. */
  function withLevelOverride(discordId, xp, thresholds) {
    const forced = forcedLevel(discordId);
    if (forced == null) return xp;
    const level = Math.max(0, Math.min(forced, thresholds.length - 1));
    return thresholds[level] || 0;
  }

  // Livelli 0-based: thresholds[i] = XP minima del livello i (0 = recluta), come DBRIDGE_Pilots.lua.
  function levelInfo(xp, thresholds) {
    let level = 0;
    thresholds.forEach((minXp, index) => {
      if (xp >= minXp) level = index;
    });
    const currentMin = thresholds[level] || 0;
    const nextMin = level + 1 < thresholds.length ? thresholds[level + 1] : null;
    return {
      level,
      xp,
      levelXp: currentMin,
      nextLevelXp: nextMin,
      maxLevel: thresholds.length - 1,
    };
  }

  function botPilot(discordId, stats) {
    const entry = serverBot.getPilot(discordId);
    if (!entry) return { link: null, stats: null, level: null, combat: null };
    const xp = botXp(entry);
    const missionXp = missionXpFor(discordId);
    return {
      link: { ucid: entry.ucids[0], ucids: entry.ucids, name: entry.name, linkedAt: null, source: 'dcsserverbot' },
      stats: {
        name: entry.name,
        flightSec: entry.totals.playtimeSec,
        sorties: xp.sorties,
        lastSeen: entry.lastFlight ? Math.floor(entry.lastFlight / 1000) : (entry.lastSeen ? Math.floor(entry.lastSeen / 1000) : null),
        flightXp: xp.flightXp,
        sortieXp: xp.sortieXp,
        missionXp: missionXp.total,
        missionsCompleted: missionXp.completed,
      },
      level: levelInfo(withLevelOverride(discordId, xp.xp + missionXp.total, stats.thresholds), stats.thresholds),
      combat: {
        takeoffs: entry.totals.takeoffs,
        landings: entry.totals.landings,
        kills: entry.totals.kills,
        pvp: entry.totals.pvp,
        deaths: entry.totals.deaths,
        ejections: entry.totals.ejections,
        crashes: entry.totals.crashes,
        teamkills: entry.totals.teamkills,
        killsBy: {
          planes: entry.totals.killsPlanes,
          helicopters: entry.totals.killsHelicopters,
          sams: entry.totals.killsSams,
          ground: entry.totals.killsGround,
          ships: entry.totals.killsShips,
        },
        deathsBy: {
          planes: entry.totals.deathsPlanes,
          helicopters: entry.totals.deathsHelicopters,
          sams: entry.totals.deathsSams,
          ground: entry.totals.deathsGround,
          ships: entry.totals.deathsShips,
          pvp: entry.totals.deathsPvp,
        },
        targets: entry.targets || [],
        nemeses: entry.nemeses || [],
        refueling: entry.refueling || null,
        aircraft: entry.aircraft.slice(0, 8),
        traps: entry.traps,
        sorties: entry.sorties || [],
        activity: entry.activity || {},
        records: entry.records || {},
        // Only the DCSSB_MOCK data has these for now; the profile hides each chart when missing.
        monthly: entry.monthly || null,
        hours: entry.hours || null,
        theatres: entry.theatres || null,
        sides: entry.sides || null,
        credits: entry.credits || null,
      },
    };
  }

  function pilotForUser(discordId, stats = readStats()) {
    if (serverBot) return botPilot(discordId, stats);
    const link = readLinks()[discordId] || null;
    if (!link?.ucid) return { link: null, stats: null, level: null };
    const row = stats.pilots[link.ucid] || null;
    const missionXp = missionXpFor(discordId);
    const xp = (Number(row?.xp) || 0) + missionXp.total;
    return {
      link,
      stats: row
        ? {
          name: row.name || link.name || null,
          flightSec: Number(row.flight_sec) || 0,
          sorties: Number(row.sorties) || 0,
          lastSeen: Number(row.last_seen) || null,
          missionXp: missionXp.total,
          missionsCompleted: missionXp.completed,
        }
        : { name: link.name || null, flightSec: 0, sorties: 0, lastSeen: null, missionXp: missionXp.total, missionsCompleted: missionXp.completed },
      level: levelInfo(withLevelOverride(discordId, xp, stats.thresholds), stats.thresholds),
    };
  }

  function readFocus() {
    const parsed = readJsonFile(files.focus, null);
    const candidates = Array.isArray(parsed?.candidates)
      ? parsed.candidates
        .filter((entry) => REGION_PATTERN.test(String(entry?.target || '')))
        .map((entry) => ({
          target: String(entry.target),
          froms: (Array.isArray(entry.froms) ? entry.froms : []).map(String).filter((id) => REGION_PATTERN.test(id)),
        }))
        .filter((entry) => entry.froms.length > 0)
      : [];
    return {
      available: Boolean(parsed),
      target: REGION_PATTERN.test(String(parsed?.target || '')) ? String(parsed.target) : null,
      from: REGION_PATTERN.test(String(parsed?.from || '')) ? String(parsed.from) : null,
      since: Number(parsed?.since) || null,
      allowSwitchWhileActive: parsed?.allow_switch_while_active === true,
      candidates,
    };
  }

  function readRegionStatus() {
    const parsed = readJsonFile(files.regionStatus, {});
    const out = {};
    Object.entries(parsed || {}).forEach(([regionId, status]) => {
      if (REGION_PATTERN.test(regionId)) out[regionId] = String(status) === 'blue' ? 'blue' : 'red';
    });
    return out;
  }

  // ---------------------------------------------------------------- Discord

  async function sendDirectMessage(userId, content) {
    if (!botToken || !userId) return false;
    try {
      const channelResponse = await fetch('https://discord.com/api/v10/users/@me/channels', {
        method: 'POST',
        headers: { Authorization: `Bot ${botToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipient_id: String(userId) }),
      });
      if (!channelResponse.ok) return false;
      const channel = await channelResponse.json();
      return postChannelMessage(channel?.id, content);
    } catch (error) {
      console.error('HIDC Discord DM failed:', error.message);
      return false;
    }
  }

  async function postChannelMessage(channelId, content) {
    if (!botToken || !channelId) return false;
    try {
      const response = await fetch(`https://discord.com/api/v10/channels/${encodeURIComponent(channelId)}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bot ${botToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: String(content).slice(0, 1900), allowed_mentions: { parse: [] } }),
      });
      return response.ok;
    } catch (error) {
      console.error('HIDC Discord channel message failed:', error.message);
      return false;
    }
  }

  // Region votes on Discord: card with menus to vote from the channel (hidcVoteDiscord.js).
  // HIDC_VOTE_DISCORD=false keeps the channel silent. Interactions come through the gateway (server.js).
  const voteDiscord = createHidcVoteDiscord({
    readVotes: () => readVotes(),
    writeVotes: (state) => writeVotes(state),
    castBallot: (user, voteId, target, from, source) => castBallot(user, voteId, target, from, source),
    checkVoter: (user) => requirePilot(user, VOTE_RULES.minVoterLevel, 'votare'),
    tally: (vote) => tally(vote),
    rules: VOTE_RULES,
    channelId: String(process.env.HIDC_VOTE_DISCORD || '').trim().toLowerCase() === 'false' ? '' : voteChannelId,
    botToken,
    siteUrl,
  });

  function announce(title, description) {
    voteDiscord.announce(title, description).catch(() => {});
  }

  // ---------------------------------------------------------------- link

  function generateCode(codes) {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 50; attempt += 1) {
      let suffix = '';
      for (let i = 0; i < 6; i += 1) suffix += alphabet[crypto.randomInt(0, alphabet.length)];
      const code = `HIDC-${suffix}`;
      if (!codes[code]) return code;
    }
    throw new Error('Unable to generate link code');
  }

  function getLinkState(discordId) {
    if (serverBot) {
      const entry = serverBot.getPilot(discordId);
      return entry
        ? { linked: true, link: { name: entry.name || null, linkedAt: null } }
        : { linked: false, pending: null };
    }
    const link = readLinks()[discordId] || null;
    if (link?.ucid) return { linked: true, link: { name: link.name || null, linkedAt: link.linkedAt || null } };
    const pending = Object.entries(readCodes()).find(([, entry]) => entry?.discordId === discordId);
    return {
      linked: false,
      pending: pending ? { code: pending[0], expiresAt: pending[1].expiresAt } : null,
    };
  }

  function startLink(discordId) {
    if (serverBot) throw linkDisabledError();
    const state = getLinkState(discordId);
    if (state.linked) return state;
    if (state.pending) return state;
    const codes = readCodes();
    const code = generateCode(codes);
    const expiresAt = Date.now() + LINK_CODE_TTL_MS;
    codes[code] = { discordId, expiresAt, createdAt: Date.now() };
    saveJson(DOC.HIDC_PILOT_LINK_CODES, codes);
    return { linked: false, pending: { code, expiresAt } };
  }

  async function sendLinkCodeByDiscord(discordId) {
    if (serverBot) throw linkDisabledError();
    const state = startLink(discordId);
    if (state.linked) return { sent: false, linked: true };
    if (!botToken) {
      const error = new Error('Bot Discord non configurato (DISCORD_BOT_TOKEN).');
      error.status = 503;
      throw error;
    }
    const minutes = Math.max(1, Math.round((state.pending.expiresAt - Date.now()) / 60000));
    const sent = await sendDirectMessage(discordId, [
      '**Collegamento account DCS - DCS Italia**',
      `Entra sul server HIDC e scrivi in chat: \`${state.pending.code}\``,
      'In alternativa, da uno slot, piazza sulla mappa F10 un marker con il codice come testo.',
      `Il codice scade tra ${minutes} minuti. Non sara' visibile agli altri player.`,
    ].join('\n'));
    if (!sent) {
      const error = new Error('Impossibile inviare il DM: controlla di accettare messaggi diretti dai membri del server.');
      error.status = 502;
      throw error;
    }
    return { sent: true, ...state };
  }

  function unlink(discordId) {
    if (serverBot) throw linkDisabledError();
    const links = readLinks();
    if (!links[discordId]) return false;
    delete links[discordId];
    saveJson(DOC.HIDC_PILOT_LINKS, links);
    // Scollegato a mano: niente piu' link automatico via IP per questo account (resta il codice).
    const ipState = readIpSeen();
    delete ipState.web[discordId];
    ipState.optOut = { ...(ipState.optOut || {}), [discordId]: Date.now() };
    saveJson(DOC.HIDC_PILOT_IP_SEEN, ipState);
    return true;
  }

  function parseLinkRequests(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return [];
    return trimmed.split(/\r?\n/).map((line) => {
      const parts = line.split('|');
      if (parts.length < 2) return null;
      return { code: parts[0], ucid: parts[1], name: parts[2] || '' };
    }).filter(Boolean);
  }

  function syncLinkRequests() {
    try {
      if (!files.linkRequests || !fs.existsSync(files.linkRequests)) return;
      const raw = fs.readFileSync(files.linkRequests, 'utf8');
      if (!raw || raw.trim() === '' || raw === linkRequestsSignature) return;
      linkRequestsSignature = raw;

      const codes = readCodes();
      const links = readLinks();
      const linked = [];
      parseLinkRequests(raw).forEach((request) => {
        const code = sanitizeText(request.code, 16).toUpperCase();
        const ucid = sanitizeText(request.ucid, 120);
        if (!LINK_CODE_PATTERN.test(code) || !ucid || !codes[code]) return;
        const discordId = sanitizeText(codes[code].discordId, 80);
        if (!discordId) return;
        // Un UCID appartiene a un solo account Discord.
        Object.keys(links).forEach((otherId) => {
          if (otherId !== discordId && links[otherId]?.ucid === ucid) delete links[otherId];
        });
        links[discordId] = { ucid, name: sanitizeText(request.name, 120) || null, linkedAt: Date.now() };
        delete codes[code];
        linked.push({ discordId, name: links[discordId].name });
      });

      // Codici scaduti/ignoti restano esclusi: il file viene comunque svuotato per non rileggerlo.
      fs.writeFileSync(files.linkRequests, '', 'utf8');
      linkRequestsSignature = '';

      if (linked.length > 0) {
        saveJson(DOC.HIDC_PILOT_LINKS, links);
        saveJson(DOC.HIDC_PILOT_LINK_CODES, codes);
        linked.forEach((entry) => {
          deps.emit('hidc:pilot-linked', { discordId: entry.discordId });
          sendDirectMessage(entry.discordId, `Account DCS **${entry.name || 'pilota'}** collegato al tuo profilo DCS Italia.`).catch(() => {});
        });
      }
    } catch (error) {
      console.error('HIDC link requests sync failed:', error.message);
    }
  }

  // ---------------------------------------------------------------- link via IP
  //
  // Store (DOC.HIDC_PILOT_IP_SEEN), solo hash:
  //   { salt, web: { discordId: [{ h, first, last }] }, game: { ucid: { name, ips: [{ h, first, last }] } } }
  // Un UCID e un account Discord si collegano quando condividono un hash IP visto entro IP_LINK.windowMs
  // e, su quell'IP, sono l'unico account Discord e l'unico UCID non ancora collegati (LAN / CGNAT
  // condivisi -> nessun link automatico, resta il codice manuale). Un link esistente non viene mai toccato.

  const webIpTouched = new Map(); // discordId -> { h, at } (throttle in memoria)

  function readIpSeen() {
    const raw = loadJson(DOC.HIDC_PILOT_IP_SEEN, {});
    const state = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    if (typeof state.salt !== 'string' || state.salt.length < 32) state.salt = crypto.randomBytes(32).toString('hex');
    if (!state.web || typeof state.web !== 'object') state.web = {};
    if (!state.game || typeof state.game !== 'object') state.game = {};
    return state;
  }

  function normalizeIp(value) {
    let ip = String(value || '').trim();
    if (ip.startsWith('::ffff:')) ip = ip.slice(7);
    const v4 = ip.match(/^(\d{1,3}(?:\.\d{1,3}){3})(?::\d+)?$/);
    if (v4) ip = v4[1];
    const v6 = ip.match(/^\[([^\]]+)\](?::\d+)?$/);
    if (v6) ip = v6[1];
    if (!ip || ip.length > 64) return null;
    // Loopback / non specificato: reverse proxy senza trust proxy o host locale, mai affidabili.
    if (ip === '::1' || ip === '::' || ip.startsWith('127.') || ip === '0.0.0.0') return null;
    return ip.toLowerCase();
  }

  function hashIp(state, ip) {
    return crypto.createHmac('sha256', state.salt).update(ip).digest('hex').slice(0, 32);
  }

  function touchIp(list, h, at) {
    const entries = Array.isArray(list) ? list : [];
    const existing = entries.find((entry) => entry?.h === h);
    if (existing) {
      existing.last = Math.max(Number(existing.last) || 0, at);
      existing.first = Math.min(Number(existing.first) || at, at);
    } else {
      entries.push({ h, first: at, last: at });
    }
    entries.sort((a, b) => (Number(b.last) || 0) - (Number(a.last) || 0));
    return entries.slice(0, IP_LINK.maxIpsPerEntry);
  }

  function pruneIpSeen(state, now) {
    const cutoff = now - IP_LINK.windowMs;
    Object.keys(state.web).forEach((id) => {
      const ips = (state.web[id] || []).filter((entry) => (Number(entry?.last) || 0) >= cutoff);
      if (ips.length > 0) state.web[id] = ips;
      else delete state.web[id];
    });
    Object.keys(state.game).forEach((ucid) => {
      const ips = (state.game[ucid]?.ips || []).filter((entry) => (Number(entry?.last) || 0) >= cutoff);
      if (ips.length > 0) state.game[ucid].ips = ips;
      else delete state.game[ucid];
    });
  }

  /** Richiesta autenticata sul sito: annota l'IP (hash) dell'utente. */
  function noteWebIp(discordId, rawIp) {
    if (!IP_LINK.enabled || serverBot || !discordId) return;
    const ip = normalizeIp(rawIp);
    if (!ip) return;
    const now = Date.now();
    const state = readIpSeen();
    const h = hashIp(state, ip);
    const touched = webIpTouched.get(discordId);
    if (touched && touched.h === h && now - touched.at < IP_LINK.webTouchMs) return;
    webIpTouched.set(discordId, { h, at: now });
    if (readLinks()[discordId]?.ucid) return; // gia' collegato: nulla da salvare
    if (state.optOut?.[discordId]) return;     // ha scollegato a mano: solo link manuale
    state.web[discordId] = touchIp(state.web[discordId], h, now);
    pruneIpSeen(state, now);
    saveJson(DOC.HIDC_PILOT_IP_SEEN, state);
    matchIpLinks(state);
  }

  /** Connessioni DCS dall'hook: hash degli IP nello store, file svuotato. */
  function syncConnections() {
    if (!files.connections || !fs.existsSync(files.connections)) return;
    try {
      const raw = fs.readFileSync(files.connections, 'utf8');
      if (!raw || raw.trim() === '') return;
      // Svuotato sempre (anche a link IP spento / DCSServerBot) per non far crescere il file.
      fs.writeFileSync(files.connections, '', 'utf8');
      if (!IP_LINK.enabled || serverBot) return;
      const state = readIpSeen();
      const now = Date.now();
      raw.trim().split(/\r?\n/).forEach((line) => {
        const [ucidRaw, nameRaw, ipRaw, tsRaw] = line.split('|');
        const ucid = sanitizeText(ucidRaw, 120);
        const ip = normalizeIp(ipRaw);
        if (!ucid || !ip) return;
        const tsSec = Number.parseInt(tsRaw, 10);
        const at = Number.isFinite(tsSec) && tsSec > 0 ? Math.min(tsSec * 1000, now) : now;
        if (at < now - IP_LINK.windowMs) return;
        const entry = state.game[ucid] || { name: null, ips: [] };
        entry.name = sanitizeText(nameRaw, 120) || entry.name || null;
        entry.ips = touchIp(entry.ips, hashIp(state, ip), at);
        state.game[ucid] = entry;
      });
      pruneIpSeen(state, now);
      saveJson(DOC.HIDC_PILOT_IP_SEEN, state);
      matchIpLinks(state);
    } catch (error) {
      console.error('HIDC connections sync failed:', error.message);
    }
  }

  function matchIpLinks(state) {
    const links = readLinks();
    const linkedDiscord = new Set(Object.keys(links).filter((id) => links[id]?.ucid));
    const linkedUcids = new Set(Object.values(links).map((link) => link?.ucid).filter(Boolean));

    // hash -> account Discord / UCID non collegati che lo hanno usato.
    const webByHash = new Map();
    Object.entries(state.web).forEach(([discordId, ips]) => {
      if (linkedDiscord.has(discordId)) return;
      (ips || []).forEach((entry) => {
        if (!webByHash.has(entry.h)) webByHash.set(entry.h, []);
        webByHash.get(entry.h).push({ discordId, first: Number(entry.first) || 0, last: Number(entry.last) || 0 });
      });
    });
    const gameByHash = new Map();
    Object.entries(state.game).forEach(([ucid, entry]) => {
      if (linkedUcids.has(ucid)) return;
      (entry?.ips || []).forEach((ipEntry) => {
        if (!gameByHash.has(ipEntry.h)) gameByHash.set(ipEntry.h, []);
        gameByHash.get(ipEntry.h).push({ ucid, name: entry.name || null, first: Number(ipEntry.first) || 0, last: Number(ipEntry.last) || 0 });
      });
    });

    const linked = [];
    gameByHash.forEach((games, h) => {
      const webs = webByHash.get(h);
      if (!webs || webs.length !== 1 || games.length !== 1) return;
      const web = webs[0];
      const game = games[0];
      if (linkedDiscord.has(web.discordId) || linkedUcids.has(game.ucid)) return;
      // Le due sessioni devono essere vicine nel tempo (IP dinamici riassegnati).
      const close = web.first <= game.last + IP_LINK.windowMs && game.first <= web.last + IP_LINK.windowMs;
      if (!close) return;
      links[web.discordId] = { ucid: game.ucid, name: game.name, linkedAt: Date.now(), method: 'ip' };
      linkedDiscord.add(web.discordId);
      linkedUcids.add(game.ucid);
      linked.push({ discordId: web.discordId, name: game.name });
    });

    if (linked.length === 0) return;
    saveJson(DOC.HIDC_PILOT_LINKS, links);
    // Collegati: i loro hash non servono piu'.
    linked.forEach((entry) => {
      delete state.web[entry.discordId];
      const ucid = links[entry.discordId].ucid;
      delete state.game[ucid];
      // Un eventuale codice manuale in attesa non serve piu'.
      const codes = readCodes();
      let codesChanged = false;
      Object.keys(codes).forEach((code) => {
        if (codes[code]?.discordId === entry.discordId) { delete codes[code]; codesChanged = true; }
      });
      if (codesChanged) saveJson(DOC.HIDC_PILOT_LINK_CODES, codes);
      deps.emit('hidc:pilot-linked', { discordId: entry.discordId });
      sendDirectMessage(entry.discordId, `Account DCS **${entry.name || 'pilota'}** collegato automaticamente al tuo profilo DCS Italia.`).catch(() => {});
    });
    saveJson(DOC.HIDC_PILOT_IP_SEEN, state);
  }

  // ---------------------------------------------------------------- votes
  //
  // A round asks every pilot ONE ballot with two choices: the RED region to attack and the BLUE
  // region to attack from (one of the regions bordering that target). Ballots can be changed until
  // the round closes. A round starts:
  //   - by itself when no region is active (a region was just conquered, or the campaign started);
  //   - when a pilot of level >= minStartLevel starts it from the map (change of active region).
  // Result: the target with most ballots wins; the base is the most voted base among the ballots
  // for the winning target. Ties go to the option that reached that count first. With no ballots
  // at all the round is extended. The winner goes to DCS through the DBRIDGE queue (focus_vote).

  function hasLevelBypass(discordId) {
    // A level picked in the test menu is tested as is: no bypass on top of it.
    if (Number.isFinite(Number(readTestLevels()[String(discordId || '')]))) return false;
    return VOTE_RULES.levelBypassIds.includes(String(discordId || ''));
  }

  function candidateOptions(focus) {
    return focus.candidates.map((entry) => ({ target: entry.target, froms: [...entry.froms] }));
  }

  /** Counts per target and per base, with the time each option reached its count (tie-break). */
  function tally(vote) {
    const targets = {};
    const froms = {};
    const ballots = Object.values(vote?.ballots || {})
      .filter((ballot) => ballot?.target && ballot?.from)
      .sort((a, b) => (a.at || 0) - (b.at || 0));
    ballots.forEach((ballot) => {
      const t = targets[ballot.target] || { votes: 0, reachedAt: 0 };
      t.votes += 1;
      t.reachedAt = ballot.at || 0;
      targets[ballot.target] = t;
      const key = `${ballot.target}|${ballot.from}`;
      const f = froms[key] || { votes: 0, reachedAt: 0 };
      f.votes += 1;
      f.reachedAt = ballot.at || 0;
      froms[key] = f;
    });
    return { targets, froms, total: ballots.length };
  }

  function best(entries) {
    return entries
      .filter(([, value]) => value.votes > 0)
      .sort((a, b) => b[1].votes - a[1].votes || a[1].reachedAt - b[1].reachedAt)[0] || null;
  }

  function voteWinner(vote) {
    const counts = tally(vote);
    const target = best(Object.entries(counts.targets));
    if (!target) return { ...counts, target: null, from: null };
    const from = best(Object.entries(counts.froms).filter(([key]) => key.startsWith(`${target[0]}|`)));
    return { ...counts, target: target[0], from: from ? from[0].split('|')[1] : null };
  }

  function publicVote(vote, discordId) {
    if (!vote) return null;
    const counts = tally(vote);
    const mine = discordId ? vote.ballots?.[discordId] || null : null;
    return {
      id: vote.id,
      kind: vote.kind || 'auto',
      status: vote.status,
      conquered: vote.conquered || null,
      startedBy: vote.startedBy ? { name: vote.startedBy.name } : null,
      activeTarget: vote.activeTarget || null,
      activeFrom: vote.activeFrom || null,
      createdAt: vote.createdAt,
      endsAt: vote.endsAt,
      closedAt: vote.closedAt || null,
      extensions: vote.extensions || 0,
      resultMessage: vote.resultMessage || null,
      target: vote.target || null,
      from: vote.from || null,
      total: counts.total,
      options: (vote.options || []).map((option) => ({
        target: option.target,
        votes: counts.targets[option.target]?.votes || 0,
        froms: option.froms.map((id) => ({ id, votes: counts.froms[`${option.target}|${id}`]?.votes || 0 })),
      })),
      myBallot: mine ? { target: mine.target, from: mine.from, source: mine.source || 'site', at: mine.at || null } : null,
    };
  }

  function requirePilot(user, minLevel, action) {
    const pilot = pilotForUser(user.id);
    if (!pilot.link) {
      const error = new Error('Collega prima il tuo account DCS dal profilo.');
      error.status = 403;
      throw error;
    }
    if ((pilot.level?.level ?? 0) < minLevel && !hasLevelBypass(user.id)) {
      const error = new Error(`Serve almeno il livello ${minLevel} per ${action} (attuale ${pilot.level?.level ?? 0}).`);
      error.status = 403;
      throw error;
    }
    return pilot;
  }

  // ---------------------------------------------------------------- level unlocks

  /** Asset levels exported by DCORE (Export_Pilot_Stats.json "unlock_levels"), read in both link modes. */
  function readUnlockLevels() {
    const parsed = readJsonFile(files.stats, null);
    const raw = parsed?.unlock_levels;
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  }

  /** Every level unlock (assets from DCORE + site-only vote / airlift), sorted by level. */
  function unlockCatalog() {
    const dcoreLevels = readUnlockLevels();
    const assets = PILOT_ASSET_UNLOCKS.map((entry) => {
      const fromDcore = Number.parseInt(dcoreLevels[entry.key], 10);
      return { ...entry, level: Number.isFinite(fromDcore) ? fromDcore : entry.level, source: 'dcore' };
    });
    const site = [
      { key: 'vote', level: VOTE_RULES.minStartLevel, label: 'Votazione regione', group: 'Campagna', detail: 'Avvia il voto della regione attiva', source: 'site' },
      ...Object.values(AIRLIFT_AIRCRAFT).map((aircraft) => ({
        key: `airlift_${aircraft.key.toLowerCase()}`,
        level: aircraft.minLevel,
        label: aircraft.label,
        group: 'Airlift AI',
        detail: aircraft.runwayOnly ? 'Solo aeroporti con pista' : 'Aeroporti, FARP ed eliporti',
        source: 'site',
      })),
    ];
    return [...assets, ...site]
      .filter((entry) => Number(entry.level) > 0)
      .map((entry, order) => ({ ...entry, order }))
      .sort((a, b) => a.level - b.level || a.order - b.order)
      .map(({ order, ...entry }) => entry);
  }

  /** Unlock list with the user's state, for the profile roadmap and the map menu locks. */
  function getUnlocks(user) {
    const pilot = user?.id ? pilotForUser(user.id) : null;
    const linked = Boolean(pilot?.link);
    const level = linked ? (pilot.level?.level ?? 0) : null;
    const bypass = Boolean(user?.id) && hasLevelBypass(user.id);
    return {
      unlocks: unlockCatalog().map((entry) => ({
        ...entry,
        unlocked: bypass || (level != null && level >= entry.level),
      })),
      me: user?.id ? { linked, level, bypass } : null,
    };
  }

  /** Throws 403 when the user is below the level of an unlock key (no-op for unknown keys). */
  function requireUnlock(user, key) {
    const entry = unlockCatalog().find((item) => item.key === key);
    if (!entry) return null;
    return requirePilot(user, entry.level, `usare ${entry.label}`);
  }

  // Effective site level per UCID -> DCORE (the only level DCORE uses for in-game unlocks).
  let webLevelsSignature = '';
  function writeWebLevels() {
    const target = files.webLevels;
    if (!target || !fs.existsSync(path.dirname(target))) return;
    const stats = readStats();
    // Source not ready (DCSServerBot snapshot / stats file): keep the last export instead of zeroing everyone.
    if (!stats.available) return;
    const levels = {};
    const add = (discordId, ucids) => {
      const pilot = pilotForUser(discordId, stats);
      const level = Number(pilot?.level?.level) || 0;
      (ucids || []).filter(Boolean).forEach((ucid) => {
        levels[ucid] = Math.max(levels[ucid] || 0, level);
      });
    };
    if (serverBot) {
      serverBot.listPilots().forEach((entry) => add(entry.discordId, entry.ucids));
    } else {
      Object.entries(readLinks()).forEach(([discordId, link]) => add(discordId, link?.ucids || [link?.ucid]));
    }
    const sorted = Object.fromEntries(Object.keys(levels).sort().map((ucid) => [ucid, levels[ucid]]));
    const signature = JSON.stringify(sorted);
    if (signature === webLevelsSignature) return;
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify({ updated_at: Math.floor(Date.now() / 1000), levels: sorted }, null, 2)}\n`, 'utf8');
    fs.renameSync(tmp, target);
    webLevelsSignature = signature;
  }

  /** Last round started by a pilot, for the start cooldown. */
  function lastManualRound(state) {
    return [state.current, ...state.history].find((vote) => vote?.kind === 'manual') || null;
  }

  function startCooldownUntil(state) {
    const last = lastManualRound(state);
    if (!last) return 0;
    const from = last.closedAt || last.createdAt || 0;
    return from + VOTE_RULES.cooldownMs;
  }

  function openRound(state, focus, { conquered = null, startedBy = null } = {}) {
    if (state.current) state.history.unshift(state.current);
    const now = Date.now();
    const vote = {
      id: `vote_${now}_${crypto.randomBytes(3).toString('hex')}`,
      kind: startedBy ? 'manual' : 'auto',
      status: 'open',
      conquered: conquered || null,
      startedBy: startedBy || null,
      // Region active when the round opened: if it changes in DCS meanwhile, the round is moot.
      activeTarget: focus.target || null,
      activeFrom: focus.from || null,
      options: candidateOptions(focus),
      createdAt: now,
      endsAt: now + VOTE_RULES.durationMs,
      extensions: 0,
      ballots: {},
    };
    state.current = vote;
    writeVotes(state);
    deps.emit('hidc:campaign-updated', { reason: 'vote-open' });
    // Card with the vote menus in the Discord channel.
    voteDiscord.publish(vote.id).catch(() => {});
    return vote;
  }

  function startVote(user) {
    requirePilot(user, VOTE_RULES.minStartLevel, 'avviare una votazione');
    const state = readVotes();
    if (state.current && (state.current.status === 'open' || state.current.status === 'passed')) {
      const error = new Error('C\'e\' gia\' una votazione in corso.');
      error.status = 409;
      throw error;
    }
    const until = startCooldownUntil(state);
    if (Date.now() < until) {
      const error = new Error(`Una nuova votazione si puo' avviare tra ${Math.ceil((until - Date.now()) / 60000)} minuti.`);
      error.status = 429;
      throw error;
    }
    const focus = readFocus();
    if (!focus.available) {
      const error = new Error('Stato campagna non disponibile.');
      error.status = 503;
      throw error;
    }
    if (focus.candidates.length === 0) {
      const error = new Error('Nessuna regione attaccabile al momento.');
      error.status = 409;
      throw error;
    }
    return openRound(state, focus, { startedBy: { id: user.id, name: user.globalName || user.username || user.id } });
  }

  /** One ballot per Discord id, from the site or from Discord (source): voting again changes it. */
  function castBallot(user, voteId, target, from, source = 'site') {
    requirePilot(user, VOTE_RULES.minVoterLevel, 'votare');
    const state = readVotes();
    const vote = state.current;
    if (!vote || vote.id !== voteId || vote.status !== 'open') {
      const error = new Error('Votazione non aperta.');
      error.status = 409;
      throw error;
    }
    const option = (vote.options || []).find((entry) => entry.target === target);
    if (!option) {
      const error = new Error(`${regionLabel(target)} non e' tra le regioni attaccabili.`);
      error.status = 400;
      throw error;
    }
    if (!option.froms.includes(from)) {
      const error = new Error(`${regionLabel(target)} non e' attaccabile da ${regionLabel(from)}.`);
      error.status = 400;
      throw error;
    }
    vote.ballots = vote.ballots || {};
    vote.ballots[user.id] = {
      target,
      from,
      at: Date.now(),
      name: user.globalName || user.username || user.id,
      source: source === 'discord' ? 'discord' : 'site',
    };
    writeVotes(state);
    deps.emit('hidc:campaign-updated', { reason: 'ballot' });
    voteDiscord.refresh(vote.id);
    return vote;
  }

  function closeVote(state, status, message) {
    const vote = state.current;
    vote.status = status;
    vote.closedAt = Date.now();
    vote.resultMessage = message || null;
    state.history.unshift(vote);
    state.current = null;
    voteDiscord.refresh(vote.id);
  }

  function enqueueFocusCommand(vote) {
    vote.commandId = vote.commandId || `focus_vote_${vote.id}`;
    if (!deps.hasWebCommand(vote.commandId)) {
      deps.enqueueWebCommand({
        id: vote.commandId,
        type: 'focus_vote',
        target: vote.target,
        from: vote.from,
        vote_id: vote.id,
        requested_by: vote.startedBy?.name ? `Votazione avviata da ${vote.startedBy.name}` : 'Votazione sito',
        requested_by_id: vote.startedBy?.id || '',
        ts: Date.now(),
      });
    }
  }

  function tickVotes() {
    try {
      const state = readVotes();
      const focus = readFocus();
      const now = Date.now();

      // Remember the active region, to name it when it gets conquered.
      if (focus.available && focus.target && state.lastFocusTarget !== focus.target) {
        state.lastFocusTarget = focus.target;
        writeVotes(state);
      }

      const vote = state.current;

      // ---- open round
      if (vote?.status === 'open') {
        if (focus.available && (focus.target || null) !== (vote.activeTarget || null)) {
          // The active region changed in DCS meanwhile (conquered, or picked by an admin): the
          // options are stale. A conquest opens a fresh automatic round on the next tick.
          const reason = focus.target
            ? `Annullata: in DCS e' ora attiva ${regionLabel(focus.target)}.`
            : `Annullata: ${regionLabel(vote.activeTarget)} non e' piu' attiva.`;
          closeVote(state, 'cancelled', reason);
          writeVotes(state);
          deps.emit('hidc:campaign-updated', { reason: 'vote-cancelled' });
          return;
        }
        if (now < vote.endsAt) return;
        const result = voteWinner(vote);
        // A round is valid only with at least minVotes ballots.
        if (!result.target || !result.from || result.total < VOTE_RULES.minVotes) {
          const short = `${result.total}/${VOTE_RULES.minVotes} voti minimi`;
          if (vote.kind === 'manual') {
            // Not enough pilots wanted the change: keep the current region.
            closeVote(state, 'rejected', `Non valida (${short}): la regione attiva resta invariata.`);
            writeVotes(state);
            announce('Votazione non valida', `Solo **${result.total}** voti su **${VOTE_RULES.minVotes}** minimi: la regione attiva resta invariata.`);
            deps.emit('hidc:campaign-updated', { reason: 'vote-closed' });
            return;
          }
          // After a conquest the campaign needs a region: keep the round open until it is valid.
          vote.endsAt = now + VOTE_RULES.durationMs;
          vote.extensions = (vote.extensions || 0) + 1;
          writeVotes(state);
          voteDiscord.refresh(vote.id);
          if (vote.extensions === 1) {
            announce('Votazione prorogata', `Non ci sono ancora abbastanza voti: votate dal menu della votazione o sul sito.\n\n**Stato**\n- Voti: **${result.total}** su **${VOTE_RULES.minVotes}** minimi\n- Chiude <t:${Math.floor(vote.endsAt / 1000)}:R>`);
          }
          deps.emit('hidc:campaign-updated', { reason: 'vote-extended' });
          return;
        }
        const targetVotes = result.targets[result.target].votes;
        vote.target = result.target;
        vote.from = result.from;
        if (result.target === vote.activeTarget && result.from === vote.activeFrom) {
          closeVote(state, 'applied', `Confermata ${regionLabel(result.target)} da ${regionLabel(result.from)} (${targetVotes}/${result.total} voti).`);
          writeVotes(state);
          announce('Votazione chiusa', `Resta attiva la **${regionLabel(result.target)}**.\n\n**Risultato**\n- Attacco da: **${regionLabel(result.from)}**\n- Voti: **${targetVotes}** su ${result.total}`);
          deps.emit('hidc:campaign-updated', { reason: 'vote-closed' });
          return;
        }
        vote.status = 'passed';
        vote.passedAt = now;
        vote.resultMessage = `Regione attiva: ${regionLabel(result.target)} da ${regionLabel(result.from)} (${targetVotes}/${result.total} voti).`;
        enqueueFocusCommand(vote);
        writeVotes(state);
        voteDiscord.refresh(vote.id);
        // The vote is valid: the site shows the new region as active right away (effectiveFocus),
        // DCS applies it in the background. DCORE's own region_active for a vote is not posted again.
        const previous = vote.activeTarget || vote.conquered || null;
        announce('Regione attiva cambiata', [
          previous
            ? `Regione attiva cambiata da **${regionLabel(previous)}** a **${regionLabel(result.target)}**.`
            : `Nuova regione attiva: **${regionLabel(result.target)}**.`,
          '',
          '**Risultato della votazione**',
          `- Attacco da: **${regionLabel(result.from)}**`,
          `- Voti: **${targetVotes}** su ${result.total}`,
        ].join('\n'));
        deps.emit('hidc:campaign-updated', { reason: 'vote-closed' });
        return;
      }

      // ---- passed round, waiting for DCS
      if (vote?.status === 'passed') {
        const result = vote.commandId ? deps.getWebCommandResult(vote.commandId) : null;
        // The site already showed the change: if DCS does not apply it, say so (the map goes back).
        const announceRevert = (why) => {
          const back = focus.target ? ` Resta attiva la **${regionLabel(focus.target)}**.` : '';
          announce('Cambio regione non applicato', `Il server DCS non ha applicato la **${regionLabel(vote.target)}**: ${why}.${back}`);
        };
        if (result) {
          closeVote(state, result.ok ? 'applied' : 'failed', result.ok
            ? (result.message || 'Applicata in DCS.')
            : `DCS ha rifiutato: ${result.message || 'errore'}`);
          writeVotes(state);
          if (!result.ok) announceRevert(result.message || 'errore');
          deps.emit('hidc:campaign-updated', { reason: 'vote-applied' });
          return;
        }
        if (now - (vote.passedAt || now) > VOTE_RULES.applyTimeoutMs) {
          closeVote(state, 'failed', 'Server DCS non raggiungibile: esito scaduto.');
          writeVotes(state);
          announceRevert('server non raggiungibile');
          deps.emit('hidc:campaign-updated', { reason: 'vote-expired' });
          return;
        }
        // The command queue has a TTL: re-enqueue until DCS answers (DBRIDGE is idempotent per id).
        enqueueFocusCommand(vote);
        writeVotes(state);
        return;
      }

      // ---- no round: open one by itself when DCS has no active region and offers candidates
      if (!focus.available || focus.target || focus.candidates.length === 0) return;
      const last = state.history[0];
      if (last?.status === 'failed' && now - (last.closedAt || 0) < VOTE_RULES.retryMs) return;
      const conquered = state.lastFocusTarget && readRegionStatus()[state.lastFocusTarget] === 'blue'
        ? state.lastFocusTarget
        : null;
      state.lastFocusTarget = null;
      openRound(state, focus, { conquered });
    } catch (error) {
      console.error('HIDC vote tick failed:', error.message);
    }
  }

  // ---------------------------------------------------------------- missions

  function sumXp(a, b) {
    const byType = { ...(a?.byType || {}) };
    Object.entries(b?.byType || {}).forEach(([type, count]) => { byType[type] = (byType[type] || 0) + count; });
    return {
      total: (Number(a?.total) || 0) + (Number(b?.total) || 0),
      completed: (Number(a?.completed) || 0) + (Number(b?.completed) || 0),
      byType,
    };
  }

  // Zone missions + cargo transports + the Christmas sleigh easter egg: all add to the pilot level.
  function missionXpFor(discordId) {
    if (!discordId) return { total: 0, completed: 0, byType: {} };
    return sumXp(sumXp(missions.xpFor(discordId), cargo.xpFor(discordId)), santa.xpFor(discordId));
  }

  function allMissionXp() {
    const out = { ...missions.allXp() };
    Object.entries(cargo.allXp()).forEach(([discordId, row]) => { out[discordId] = sumXp(out[discordId], row); });
    Object.entries(santa.allXp()).forEach(([discordId, row]) => { out[discordId] = sumXp(out[discordId], row); });
    return out;
  }

  /** Did the pilot fly in DCS after sinceMs? null when there is no flight data for them. */
  function flewSince(discordId, sinceMs) {
    if (serverBot) {
      const entry = serverBot.getPilot(discordId);
      if (!entry) return null;
      if ((Number(entry.lastFlight) || 0) >= sinceMs) return true;
      return (entry.sorties || []).some((sortie) => (
        sortie.outcome === 'open' || (Number(sortie.at) || 0) + (Number(sortie.sec) || 0) * 1000 >= sinceMs
      ));
    }
    const link = readLinks()[discordId];
    const row = link?.ucid ? readStats().pilots[link.ucid] : null;
    if (!row) return null;
    return (Number(row.last_seen) || 0) * 1000 >= sinceMs;
  }

  /** DCS UCIDs linked to a Discord account (DCSServerBot or HIDC-XXXXXX link). */
  function ucidsFor(discordId) {
    if (serverBot) return serverBot.getPilot(discordId)?.ucids || [];
    const link = readLinks()[discordId];
    return (link?.ucids || [link?.ucid]).filter(Boolean);
  }

  const missions = createHidcMissions({
    getZones: () => (typeof deps.getZones === 'function' ? deps.getZones() : []),
    readFocus: () => readJsonFile(files.focus, null),
    readCapStatus: () => readJsonFile(files.capStatus, null),
    readBuildStatus: () => readJsonFile(files.buildStatus, null),
    readShipPositions: () => readJsonFile(files.shipPositions, null),
    readOilRigs: () => readJsonFile(files.oilRigs, null),
    readConvoys: () => readJsonFile(files.convoys, null),
    getProductionPoints: () => (typeof deps.getProductionPoints === 'function' ? deps.getProductionPoints() : []),
    ucidsFor,
    requirePilot: (user, minLevel, action) => requirePilot(user, minLevel, action),
    flewSince,
    emit: deps.emit,
    pushFeed: deps.pushFeed,
  });

  // Easter egg: Santa's sleigh pulled by rats, +30 XP once a day until early January.
  const santa = createHidcSantaSleigh({
    getZones: () => (typeof deps.getZones === 'function' ? deps.getZones() : []),
  });

  // "Trasporto cargo" (tab Produzione): full production points -> nearest BLUE airport.
  const cargo = createHidcCargoMissions({
    getProductionPoints: () => (typeof deps.getProductionPoints === 'function' ? deps.getProductionPoints() : []),
    getAirports: () => (typeof deps.getActiveAirports === 'function' ? deps.getActiveAirports() : [])
      .filter((airport) => airport && airport.id && !airport.isCarrier)
      .map((airport) => ({
        id: airport.id,
        name: airport.displayName || airport.name || airport.id,
        aliases: [airport.name, airport.displayName, airport.csvPrefix, airport.id].filter(Boolean),
        coordinates: airport.coordinates || null,
      })),
    readDeliveries: () => readDeliveriesFile(files.productionDeliveries),
    requirePilot: (user, minLevel, action) => requirePilot(user, minLevel, action),
    flewSince,
    emit: deps.emit,
    pushFeed: deps.pushFeed,
  });

  // AI logistics missions (tab Logistica): CH-47 / C-130 flown by DCORE DBRIDGE_AirLift.lua.
  const airlift = createHidcAirLift({
    stateFile: files.airlift,
    getActiveAirports: () => (typeof deps.getActiveAirports === 'function' ? deps.getActiveAirports() : []),
    getAirportStock: (airportId) => (typeof deps.getAirportStock === 'function' ? deps.getAirportStock(airportId) : []),
    readBluePoints: () => (typeof deps.readBluePoints === 'function' ? deps.readBluePoints() : null),
    requirePilot: (user, minLevel, action) => requirePilot(user, minLevel, action),
    levelOf: (user) => {
      const pilot = pilotForUser(user.id);
      return pilot?.link ? (pilot.level?.level ?? 0) : null;
    },
    enqueueWebCommand: deps.enqueueWebCommand,
    hasWebCommand: deps.hasWebCommand,
    getWebCommandResult: deps.getWebCommandResult,
    emit: deps.emit,
    pushFeed: deps.pushFeed,
  });

  // ---------------------------------------------------------------- state for UI

  /**
   * Active region shown on the site: a validated vote (passed, DCS still applying it) is already
   * the active region, so the map switches as soon as the vote closes. pending=true until DCS confirms.
   */
  function effectiveFocus(focus, votes) {
    const vote = votes.current;
    if (vote?.status !== 'passed' || !vote.target || !vote.from) return { ...focus, pending: false };
    return { ...focus, target: vote.target, from: vote.from, since: vote.passedAt || focus.since, pending: true };
  }

  function getCampaignState(user) {
    const votes = readVotes();
    const focus = effectiveFocus(readFocus(), votes);
    const pilot = user?.id ? pilotForUser(user.id) : null;
    const level = pilot?.level?.level || 0;
    const linked = Boolean(pilot?.link);
    const bypass = hasLevelBypass(user?.id);
    const startLevelOk = level >= VOTE_RULES.minStartLevel || bypass;
    const voteLevelOk = level >= VOTE_RULES.minVoterLevel || bypass;
    const roundActive = votes.current?.status === 'open' || votes.current?.status === 'passed';
    const cooldownUntil = startCooldownUntil(votes);
    return {
      focus,
      regionStatus: readRegionStatus(),
      vote: publicVote(votes.current, user?.id),
      lastVote: publicVote(votes.history[0], user?.id),
      rules: {
        minStartLevel: VOTE_RULES.minStartLevel,
        minVoterLevel: VOTE_RULES.minVoterLevel,
        durationMin: Math.round(VOTE_RULES.durationMs / 60000),
        cooldownMin: Math.round(VOTE_RULES.cooldownMs / 60000),
        minVotes: VOTE_RULES.minVotes,
      },
      missions: missions.getPublicState(user),
      cargo: cargo.getPublicState(user),
      me: user?.id
        ? {
          linked,
          level,
          startLevelOk,
          voteLevelOk,
          startCooldownUntil: cooldownUntil > Date.now() ? cooldownUntil : null,
          canStart: linked && startLevelOk && !roundActive && focus.available
            && focus.candidates.length > 0 && Date.now() >= cooldownUntil,
          canVote: linked && voteLevelOk && votes.current?.status === 'open',
          // Test level menu on the map (dev only): null when this account cannot use it.
          testLevel: canUseTestLevel(user.id)
            ? { forced: forcedLevel(user.id), max: botRules.level_max }
            : null,
        }
        : null,
    };
  }

  function getPilotProfile(user) {
    const stats = readStats();
    const pilot = pilotForUser(user.id, stats);
    const ucids = pilot.link?.ucids || (pilot.link?.ucid ? [pilot.link.ucid] : []);
    return {
      ...getLinkState(user.id),
      linkSource: serverBot ? 'dcsserverbot' : 'hidc',
      statsAvailable: stats.available,
      stats: pilot.stats,
      level: pilot.level || levelInfo(0, stats.thresholds),
      rules: stats.rules,
      combat: pilot.combat || null,
      cargo: pilot.link ? cargoForUcids(ucids) : null,
      missionHistory: mergeHistory(missions.historyFor(user.id), cargo.historyFor(user.id)),
      botAvailable: Boolean(botToken) && !serverBot,
      // DCSSB_MOCK: the profile also fills the patch grid with catalog patches to preview the layout.
      mock: Boolean(serverBot?.mock),
      minStartLevel: VOTE_RULES.minStartLevel,
      unlocks: getUnlocks(user).unlocks,
    };
  }

  function getLeaderboard(limit = 10) {
    const stats = readStats();
    const missionXpAll = allMissionXp();
    if (serverBot) {
      return serverBot.listPilots()
        .map((entry) => {
          const xp = botXp(entry).xp + (missionXpAll[entry.discordId]?.total || 0);
          return {
            discordId: entry.discordId,
            name: entry.name || entry.discordId,
            xp,
            level: levelInfo(xp, stats.thresholds).level,
            flightSec: entry.totals.playtimeSec,
          };
        })
        .filter((row) => row.xp > 0)
        .sort((a, b) => b.xp - a.xp)
        .slice(0, limit);
    }
    const links = readLinks();
    return Object.entries(links)
      .map(([discordId, link]) => {
        const row = stats.pilots[link.ucid];
        if (!row) return null;
        const xp = (Number(row.xp) || 0) + (missionXpAll[discordId]?.total || 0);
        return {
          discordId,
          name: row.name || link.name || discordId,
          xp,
          level: levelInfo(xp, stats.thresholds).level,
          flightSec: Number(row.flight_sec) || 0,
        };
      })
      .filter(Boolean)
      .sort((a, b) => b.xp - a.xp)
      .slice(0, limit);
  }

  // ---------------------------------------------------------------- routes

  function requireUser(req, res) {
    const user = req.session?.user;
    if (!user?.id) {
      res.status(401).json({ error: 'Not authenticated' });
      return null;
    }
    return user;
  }

  function sendError(res, error) {
    res.status(Number(error.status) || 400).json({ error: error.message || 'Errore' });
  }

  function registerRoutes(app) {
    // Link automatico via IP: annota (hash) l'IP degli utenti loggati. Mai esposto nelle risposte.
    app.use('/api', (req, res, next) => {
      const userId = req.session?.user?.id;
      if (userId) {
        try {
          noteWebIp(String(userId), req.ip || req.socket?.remoteAddress);
        } catch (error) {
          console.error('HIDC ip note failed:', error.message);
        }
      }
      next();
    });

    // Easter egg status is public (guests see the sleigh too); claiming needs a Discord login.
    app.get('/api/hidc/easter/santa', (req, res) => {
      res.set('Cache-Control', 'no-store');
      res.json(santa.getStatus(req.session?.user || null));
    });

    app.post('/api/hidc/easter/santa/claim', (req, res) => {
      const user = requireUser(req, res);
      if (!user) return;
      try {
        res.json(santa.claim(user));
      } catch (error) {
        sendError(res, error);
      }
    });

    app.get('/api/hidc/pilot/me', (req, res) => {
      const user = requireUser(req, res);
      if (!user) return;
      res.json(getPilotProfile(user));
    });

    app.post('/api/hidc/pilot/link/start', (req, res) => {
      const user = requireUser(req, res);
      if (!user) return;
      try {
        res.json(startLink(user.id));
      } catch (error) {
        sendError(res, error);
      }
    });

    app.post('/api/hidc/pilot/link/discord', async (req, res) => {
      const user = requireUser(req, res);
      if (!user) return;
      try {
        res.json(await sendLinkCodeByDiscord(user.id));
      } catch (error) {
        sendError(res, error);
      }
    });

    app.delete('/api/hidc/pilot/link', (req, res) => {
      const user = requireUser(req, res);
      if (!user) return;
      try {
        res.json({ unlinked: unlink(user.id) });
      } catch (error) {
        sendError(res, error);
      }
    });

    // Level unlocks (profile roadmap, map menu locks). Works signed out too (no "unlocked" state then).
    app.get('/api/hidc/unlocks', (req, res) => {
      res.json(getUnlocks(req.session?.user || null));
    });

    app.get('/api/hidc/pilots/leaderboard', (req, res) => {
      res.json({ pilots: getLeaderboard(10) });
    });

    app.get('/api/hidc/campaign', (req, res) => {
      res.json(getCampaignState(req.session?.user || null));
    });

    // Test only: force the caller's level (body { level: number } or { level: null } for the real one).
    app.post('/api/hidc/dev/level', (req, res) => {
      const user = requireUser(req, res);
      if (!user) return;
      try {
        setTestLevel(user, req.body?.level ?? null);
        res.json(getCampaignState(user));
      } catch (error) {
        sendError(res, error);
      }
    });

    // A pilot of level >= minStartLevel starts a round (change of active region).
    app.post('/api/hidc/campaign/votes', (req, res) => {
      const user = requireUser(req, res);
      if (!user) return;
      try {
        startVote(user);
        res.json(getCampaignState(user));
      } catch (error) {
        sendError(res, error);
      }
    });

    app.get('/api/hidc/airlift', (req, res) => {
      res.json(airlift.getPublicState(req.session?.user || null));
    });

    // Weight (kg) / volume (m3) of each item: the order window uses it to show the load against the aircraft limits.
    app.get('/api/hidc/airlift/cargo-specs', (req, res) => {
      res.set('Cache-Control', 'public, max-age=3600');
      res.json({ items: airlift.getCargoSpecs() });
    });

    app.post('/api/hidc/airlift',(req, res) => {
      const user = requireUser(req, res);
      if (!user) return;
      try {
        airlift.order(user, req.body || {});
        res.json(airlift.getPublicState(user));
      } catch (error) {
        sendError(res, error);
      }
    });

    app.post('/api/hidc/missions/:missionId/accept', (req, res) => {
      const user = requireUser(req, res);
      if (!user) return;
      try {
        missions.accept(user, sanitizeText(req.params.missionId, 120));
        res.json(getCampaignState(user));
      } catch (error) {
        sendError(res, error);
      }
    });

    app.post('/api/hidc/cargo/:missionId/accept', (req, res) => {
      const user = requireUser(req, res);
      if (!user) return;
      try {
        cargo.accept(user, sanitizeText(req.params.missionId, 160));
        res.json(getCampaignState(user));
      } catch (error) {
        sendError(res, error);
      }
    });

    app.delete('/api/hidc/cargo/assignments/:assignmentId', (req, res) => {
      const user = requireUser(req, res);
      if (!user) return;
      try {
        cargo.abandon(user, sanitizeText(req.params.assignmentId, 80));
        res.json(getCampaignState(user));
      } catch (error) {
        sendError(res, error);
      }
    });

    app.delete('/api/hidc/missions/assignments/:assignmentId', (req, res) => {
      const user = requireUser(req, res);
      if (!user) return;
      try {
        missions.abandon(user, sanitizeText(req.params.assignmentId, 80));
        res.json(getCampaignState(user));
      } catch (error) {
        sendError(res, error);
      }
    });

    app.post('/api/hidc/campaign/votes/:voteId/ballot', (req, res) => {
      const user = requireUser(req, res);
      if (!user) return;
      try {
        const target = sanitizeText(req.body?.target, 16);
        const from = sanitizeText(req.body?.from, 16);
        if (!REGION_PATTERN.test(target) || !REGION_PATTERN.test(from)) {
          res.status(400).json({ error: 'Regione non valida.' });
          return;
        }
        castBallot(user, sanitizeText(req.params.voteId, 80), target, from);
        res.json(getCampaignState(user));
      } catch (error) {
        sendError(res, error);
      }
    });
  }

  function tick() {
    if (serverBot) serverBot.tick();
    else syncLinkRequests();
    syncConnections();
    tickVotes();
    missions.tick();
    try {
      cargo.tick();
    } catch (error) {
      console.error('HIDC cargo tick failed:', error.message);
    }
    airlift.tick();
    try {
      writeWebLevels();
    } catch (error) {
      console.error('HIDC web levels export failed:', error.message);
    }
  }

  return {
    files,
    registerRoutes,
    tick,
    // server.js: level gate on map actions / tanker spawns (config/pilotUnlocks.config.js keys).
    requireUnlock: (user, key) => requireUnlock(user, key),
    getUnlocks: (user) => getUnlocks(user),
    // Gateway INTERACTION_CREATE (server.js): votes from the Discord channel.
    handleDiscordInteraction: (interaction) => voteDiscord.handleInteraction(interaction),
    voteDiscordEnabled: voteDiscord.enabled,
    // Debug panel: test vote card (options of the open vote if any), votes in memory only.
    sendDiscordVoteTest: (by) => {
      const current = readVotes().current;
      return voteDiscord.publishTest({ by, options: current?.status === 'open' ? current.options : null });
    },
    // test hooks
    missions,
    cargo,
    airlift,
    _internals: { unlockCatalog, writeWebLevels, botThresholds, botXp, startVote, castBallot, tickVotes, voteWinner, syncLinkRequests, startLink, getCampaignState, getPilotProfile, levelInfo },
  };
}

export default { createHidcCampaign, VOTE_RULES };
