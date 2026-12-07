/**
 * HIDC missions: one mission per zone of the active region, accepted from the site and completed in DCS.
 *
 * Generation (zone tasks from DCORE DMAP Export_Dzone_ActiveTask.json, zone status from Export_Dzone_Status.json):
 *   - zone with SEAD                  -> SEAD
 *   - zone with DEAD (with or without CAS) -> DEAD
 *   - zone with CAS only              -> CAS
 *   - empty zone (status NEUTRAL, white) -> LOGISTICS
 * When SEAD is cleared on a "SEAD, DEAD, CAS" zone the DEAD mission appears, and so on.
 *
 * A pilot accepts a mission and has HIDC_MISSION_DURATION_MIN (default 120) to complete it.
 * The mission is complete when its task is no longer active on the zone (LOGISTICS: the zone turned BLUE)
 * and the pilot flew in DCS after accepting (DCSServerBot sorties, or DBRIDGE last_seen).
 * A completed mission adds XP to the pilot's level (stored here, per Discord account).
 *
 * CAP (DCORE DBRIDGE_Cap.lua, Export_CAP_Status.json): area = active RED region (focus target) + BLUE region the
 * attack starts from (focus from). Offered while at least one RED airplane or helicopter is airborne in the area.
 * It never completes early (RED aircraft shot down, area empty): it closes HIDC_CAP_DURATION_MIN (60) after
 * acceptance, completed with XP if the pilot flew at least HIDC_CAP_MIN_AREA_MIN (30) inside the area,
 * failed otherwise. Time in area = growth of the pilot's cumulative cap_sec (per UCID) since acceptance.
 *
 * ADVBASE / HUB (DCORE DMAS AdvanceBase_Status.json): build an Advanced Base at a BLUE airbase, or upgrade a built
 * one to a LOGI HUB. Worth HIDC_BUILD_XP_MULTIPLIER (3) x the LOGISTICS XP. Complete when the build finishes while
 * the mission is accepted; no flight needed (HIDC_BUILD_REQUIRE_FLIGHT). DCORE checks Advanced Bases only every
 * 15 min, so ADVBASE stays open HIDC_ADVBASE_GRACE_MIN (16) after its countdown for that check to come in.
 * Cancelled if the airbase is lost or the hub was built with LOGI DEBUG. zoneId = airbase name.
 *
 * BOARD (DCORE DNAVAL_CivShip.lua, DBRIDGE/Export_Ship_Positions.json): one mission per unknown merchant ship
 * (UNSV_CIVSHIP_*, kind "civilian") not yet boarded. Complete when the ship turns "boarded" while the mission is
 * accepted (DNAVAL rewrites the export at once on boarding) and the pilot flew. Cancelled if the ship leaves the
 * export (sunk, or arrived and despawned). Export older than HIDC_BOARD_STALE_MIN (DCS down): board left alone.
 * zoneId = ship group name; lat/lon follow the ship.
 *
 * RIG (DCORE DSCORE_Rigs.lua, DSCORE/Export_Oil_Rigs.json): conquest of an oil rig OR_XX not held by BLUE.
 * Complete when the rig turns BLUE (confirmed for confirmMs) and the pilot flew.
 *
 * PP (DCORE DSCORE_Rigs.lua, DSCORE/Export_Production_Points.json): build a Production Point not built yet.
 * Worth the build XP, no flight needed (as ADVBASE / HUB). Complete when it turns built.
 *
 * BAI (DCORE DRED_GROUND GROUND.lua, DRED_GROUND/Export_Ground_Convoys.json): one mission per RED convoy on the move
 * (kind attack / recapture / sam_repair, status "active"). Complete when the convoy is destroyed and the pilot flew;
 * failed if it reaches its destination first. Export older than HIDC_BAI_STALE_MIN (DCS down): board left alone.
 * zoneId = convoy group name, code = kind, target = destination zone; lat/lon follow the convoy (DCORE every ~10 min).
 *
 * BOARD, RIG, PP and BAI are "point" missions: zoneId = ship / zone / convoy name, lat/lon on the mission. All last 2 h
 * (HIDC_MISSION_DURATION_MIN). DCORE refreshes the rig zones a few at a time (5 every 5 min): HIDC_RIG_GRACE_MIN /
 * HIDC_PP_GRACE_MIN (default 0) keep RIG / PP open that long after the countdown for a late check. Cancelled if the
 * point leaves its export for confirmMs (ship sunk or arrived, PP region no longer active, DCS restarted); with no data
 * the board is left alone.
 */
import crypto from 'crypto';
import { DOC, loadJson, saveJson } from '../db/jsonStore.js';
import { trimHistory } from './hidcMissionHistory.js';

// Board order: priority missions first (CAP, BAI), then the zone tasks.
export const MISSION_TYPES = Object.freeze(['CAP', 'BAI', 'SEAD', 'DEAD', 'CAS', 'LOGISTICS', 'ADVBASE', 'HUB', 'PP', 'RIG', 'BOARD']);

const BUILD_TYPES = new Set(['ADVBASE', 'HUB']);
// Priority missions: top of the list on the site and more XP (HIDC_MISSION_XP_CAP / _BAI).
export const PRIORITY_TYPES = Object.freeze(['CAP', 'BAI']);
const POINT_TYPES = new Set(['BOARD', 'RIG', 'PP', 'BAI']);
const TYPE_LABELS = {
  ADVBASE: 'Advanced Base', HUB: 'Logi HUB', BOARD: 'Abbordaggio', RIG: 'Conquista', PP: 'Costruzione',
};
const CONVOY_KINDS = Object.freeze(['attack', 'recapture', 'sam_repair']);

/**
 * Place in the feed messages: "nave 03" for UNSV_CIVSHIP_03#000, "oil rig 03" for OR_03, "PP 012" for PP_012,
 * "convoglio verso zone_113" for a BAI, otherwise the zone name.
 */
function placeName({ type, zoneId, target }) {
  const name = String(zoneId || '');
  const number = (pattern) => name.match(pattern)?.[1];
  if (type === 'BAI') return target ? `convoglio verso ${target}` : 'convoglio';
  if (type === 'BOARD' && number(/CIVSHIP_(\d+)/i)) return `nave ${number(/CIVSHIP_(\d+)/i)}`;
  if (type === 'RIG' && number(/^OR_(\w+)/i)) return `oil rig ${number(/^OR_(\w+)/i)}`;
  if (type === 'PP' && number(/^PP_(\w+)/i)) return `PP ${number(/^PP_(\w+)/i)}`;
  return name;
}

function envInt(name, fallback) {
  const value = Number.parseInt(process.env[name], 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function envIntOrZero(name, fallback) {
  const value = Number.parseInt(process.env[name], 10);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

const LOGISTICS_XP = envIntOrZero('HIDC_MISSION_XP_LOGISTICS', 40);
const BUILD_XP = LOGISTICS_XP * envInt('HIDC_BUILD_XP_MULTIPLIER', 3);

export const MISSION_RULES = Object.freeze({
  durationMs: envInt('HIDC_MISSION_DURATION_MIN', 120) * 60 * 1000,
  maxActive: envInt('HIDC_MISSION_MAX_ACTIVE', 2),
  // The task must stay cleared this long before the mission counts as done (export glitches, mission restarts).
  confirmMs: envIntOrZero('HIDC_MISSION_CONFIRM_SEC', 90) * 1000,
  // XP is given only if the pilot flew in DCS after accepting.
  requireFlight: String(process.env.HIDC_MISSION_REQUIRE_FLIGHT || 'true').toLowerCase() !== 'false',
  cap: Object.freeze({
    durationMs: envInt('HIDC_CAP_DURATION_MIN', 60) * 60 * 1000,
    minAreaMs: envInt('HIDC_CAP_MIN_AREA_MIN', 30) * 60 * 1000,
    // Export_CAP_Status.json older than this (DCS down): no new CAP offered, time not counted.
    staleMs: envInt('HIDC_CAP_STALE_SEC', 180) * 1000,
  }),
  build: Object.freeze({
    requireFlight: String(process.env.HIDC_BUILD_REQUIRE_FLIGHT || 'false').toLowerCase() === 'true',
    advBaseGraceMs: envIntOrZero('HIDC_ADVBASE_GRACE_MIN', 16) * 60 * 1000,
    // The hub check runs every 30 s in DCORE: room for it and for the site's own tick.
    hubGraceMs: 60 * 1000,
  }),
  board: Object.freeze({
    // DNAVAL exports every 7 min (ship_export.interval_sec = 420): older than this means DCS is down.
    staleMs: envInt('HIDC_BOARD_STALE_MIN', 20) * 60 * 1000,
    shipPrefix: String(process.env.HIDC_BOARD_SHIP_PREFIX || 'UNSV_CIVSHIP_').toUpperCase(),
  }),
  // Time a point mission stays open after its countdown, and whether XP needs a flight.
  point: Object.freeze({
    BOARD: Object.freeze({ graceMs: 0, requireFlight: null }),
    RIG: Object.freeze({ graceMs: envIntOrZero('HIDC_RIG_GRACE_MIN', 0) * 60 * 1000, requireFlight: null }),
    PP: Object.freeze({ graceMs: envIntOrZero('HIDC_PP_GRACE_MIN', 0) * 60 * 1000, requireFlight: 'build' }),
    BAI: Object.freeze({ graceMs: 0, requireFlight: null }),
  }),
  bai: Object.freeze({
    // GROUND.lua rewrites the convoy export on every event and every ~10 min (GROUND_CONVOY_POSITION_UPDATE_SEC = 610).
    staleMs: envInt('HIDC_BAI_STALE_MIN', 25) * 60 * 1000,
  }),
  xp: Object.freeze({
    CAP: envIntOrZero('HIDC_MISSION_XP_CAP', 90),
    SEAD: envIntOrZero('HIDC_MISSION_XP_SEAD', 60),
    DEAD: envIntOrZero('HIDC_MISSION_XP_DEAD', 50),
    CAS: envIntOrZero('HIDC_MISSION_XP_CAS', 40),
    BAI: envIntOrZero('HIDC_MISSION_XP_BAI', 90),
    LOGISTICS: LOGISTICS_XP,
    ADVBASE: envIntOrZero('HIDC_MISSION_XP_ADVBASE', BUILD_XP),
    HUB: envIntOrZero('HIDC_MISSION_XP_HUB', BUILD_XP),
    PP: envIntOrZero('HIDC_MISSION_XP_PP', BUILD_XP),
    RIG: envIntOrZero('HIDC_MISSION_XP_RIG', 60),
    BOARD: envIntOrZero('HIDC_MISSION_XP_BOARD', 60),
  }),
});

const RECENT_LIMIT = 3;

function zoneTasks(zone) {
  return (Array.isArray(zone?.tasks) ? zone.tasks : []).map((task) => String(task).trim().toUpperCase());
}

function zoneStatus(zone) {
  return String(zone?.status || '').trim().toUpperCase();
}

/** Mission type a zone generates now, or null. */
export function missionTypeForZone(zone) {
  const tasks = zoneTasks(zone);
  if (tasks.includes('SEAD')) return 'SEAD';
  if (tasks.includes('DEAD')) return 'DEAD';
  if (tasks.includes('CAS')) return 'CAS';
  if (zoneStatus(zone) === 'NEUTRAL') return 'LOGISTICS';
  return null;
}

function durationMsFor(type) {
  return type === 'CAP' ? MISSION_RULES.cap.durationMs : MISSION_RULES.durationMs;
}

/** Fresh CAP status from DCORE, or null (file missing or older than staleMs). */
function freshCapStatus(raw, now) {
  if (!raw || typeof raw !== 'object') return null;
  const updatedMs = (Number(raw.updated_at) || 0) * 1000;
  if (!updatedMs || now - updatedMs > MISSION_RULES.cap.staleMs) return null;
  return raw;
}

/** DCORE CAP tick (tick_sec in Export_CAP_Status.json, default 15 s) in ms. */
function capTickMs(status) {
  return Math.max(1, Number(status?.tick_sec) || 15) * 1000;
}

/** CAP area { target, from, regions } when at least one RED airplane/helicopter is airborne in it, else null. */
function capOffer(status) {
  if (!status?.target) return null;
  const regions = [status.target, status.from].filter((region, index, list) => region && list.indexOf(region) === index);
  const redAir = status.red_air && typeof status.red_air === 'object' ? status.red_air : {};
  const present = regions.some((region) => (
    (Number(redAir[region]?.airplane) || 0) + (Number(redAir[region]?.helicopter) || 0) > 0
  ));
  return present ? { target: status.target, from: status.from || null, regions } : null;
}

/** Airbase name -> AdvanceBase_Status.json row, or null (file missing or being written). */
function buildsByName(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const rows = Object.entries(raw)
    .filter(([, row]) => row && typeof row === 'object' && row.name)
    .map(([key, row]) => [String(row.name), { ...row, code: key.replace(/^Advanced Base\s*/i, '') }]);
  return rows.length > 0 ? new Map(rows) : null;
}

/** Build mission an airbase offers now, or null. status: false = not BLUE, "building" = BLUE without base. */
function buildTypeFor(row) {
  if (row.status === 'building') return 'ADVBASE';
  if (row.status === true && row.logi_hub !== true && row.hub_candidate === true) return 'HUB';
  return null;
}

function finiteOrNull(value) {
  const n = Number(value);
  return value != null && Number.isFinite(n) ? n : null;
}

/**
 * Unknown merchant ships from DNAVAL: group name -> point, or null (file missing, being written or stale).
 * A point is { open, done, lat, lon }: open = mission offered, done = mission accomplished.
 * The CIVILIANSHIP_xx templates parked in the ME are not missions: only the spawned UNSV_CIVSHIP_ ones.
 */
function civShipPoints(raw, now) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.ships)) return null;
  const updatedMs = (Number(raw.updatedAt) || 0) * 1000;
  if (!updatedMs || now - updatedMs > MISSION_RULES.board.staleMs) return null;
  const ships = new Map();
  raw.ships.forEach((ship) => {
    const name = String(ship?.group || '');
    if (ship?.kind !== 'civilian' || !name.toUpperCase().startsWith(MISSION_RULES.board.shipPrefix)) return;
    const boarded = ship.status === 'boarded';
    ships.set(name, { open: !boarded, done: boarded, lat: finiteOrNull(ship.lat), lon: finiteOrNull(ship.lon) });
  });
  return ships;
}

/** Oil rigs OR_XX from DSCORE: open while not BLUE, done when BLUE. Null without data (file missing or empty). */
function oilRigPoints(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const rigs = new Map();
  raw.forEach((rig) => {
    const name = String(rig?.zone_name || '');
    const owner = String(rig?.owner || '').toUpperCase();
    if (!name || rig.zone_found === false || owner === 'MISSING') return;
    rigs.set(name, { open: owner !== 'BLUE', done: owner === 'BLUE', lat: finiteOrNull(rig.lat), lon: finiteOrNull(rig.lon) });
  });
  return rigs;
}

/**
 * Production Points (server.js normalized rows): open while not built, done when built. DSCORE lists only the PPs of
 * active (or already activated) regions. Null without data.
 */
function productionPoints(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const points = new Map();
  rows.forEach((pp) => {
    const name = String(pp?.zone_name || pp?.id || '');
    if (!name || pp.owner === 'MISSING') return;
    points.set(name, {
      open: pp.built !== true,
      done: pp.built === true,
      lat: finiteOrNull(pp.coordinates?.lat ?? pp.lat),
      lon: finiteOrNull(pp.coordinates?.lon ?? pp.lon),
    });
  });
  return points;
}

/** Convoy kind from DCORE, or from the group name (UNSV_G_ATTACK_, UNSV_G_RECAP_, UNSV_SAM_REPAIR_) on older exports. */
function convoyKind(convoy) {
  const kind = String(convoy?.kind || '').toLowerCase();
  if (CONVOY_KINDS.includes(kind)) return kind;
  const id = String(convoy?.convoy_id || '').toUpperCase();
  if (id.includes('UNSV_G_ATTACK_')) return 'attack';
  if (id.includes('UNSV_G_RECAP_')) return 'recapture';
  if (id.includes('UNSV_SAM_REPAIR_')) return 'sam_repair';
  return null;
}

/**
 * RED convoys from DRED_GROUND: group name -> point, or null (file missing, being written or stale).
 * open while on the move, done when destroyed, failed when it reached its destination.
 */
function convoyPoints(raw, now) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.convoys)) return null;
  const updatedMs = (Number(raw.updated_at) || 0) * 1000;
  if (!updatedMs || now - updatedMs > MISSION_RULES.bai.staleMs) return null;
  const convoys = new Map();
  raw.convoys.forEach((convoy) => {
    const name = String(convoy?.convoy_id || '');
    const kind = convoyKind(convoy);
    if (!name || !kind) return;
    const status = String(convoy.status || '').toLowerCase();
    convoys.set(name, {
      open: status === 'active',
      done: status === 'destroyed',
      failed: status === 'arrived',
      lat: finiteOrNull(convoy.position_lat),
      lon: finiteOrNull(convoy.position_lon),
      code: kind,
      target: String(convoy.destination_zone || '') || null,
    });
  });
  return convoys;
}

/** Copies the point position on a board entry or an assignment; true if it moved. */
function followPoint(entry, point) {
  if (!point || point.lat == null || point.lon == null) return false;
  if (entry.lat === point.lat && entry.lon === point.lon) return false;
  entry.lat = point.lat;
  entry.lon = point.lon;
  return true;
}

function buildDone(type, row) {
  return type === 'HUB' ? row.logi_hub === true : row.status === true;
}

/** Is the mission's task still active on the zone? */
function taskActive(type, zone) {
  if (type === 'LOGISTICS') return zoneStatus(zone) === 'NEUTRAL';
  return zoneTasks(zone).includes(type);
}

/**
 * @param {object} deps
 * @param {() => Array} deps.getZones              frontline zones (id, status, tasks)
 * @param {() => object} deps.readFocus            active region (target, target_zones)
 * @param {(user: object) => object} deps.requirePilot  throws if the Discord user has no linked DCS pilot
 * @param {(discordId: string, sinceMs: number) => boolean|null} deps.flewSince  null = no flight data
 * @param {() => object|null} [deps.readCapStatus]  DCORE Export_CAP_Status.json
 * @param {() => object|null} [deps.readBuildStatus]  DCORE AdvanceBase_Status.json
 * @param {() => object|null} [deps.readShipPositions]  DCORE DBRIDGE/Export_Ship_Positions.json
 * @param {() => Array|null} [deps.readOilRigs]  DCORE DSCORE/Export_Oil_Rigs.json
 * @param {() => Array} [deps.getProductionPoints]  DCORE Production Points (server.js normalized rows)
 * @param {() => object|null} [deps.readConvoys]  DCORE DRED_GROUND/Export_Ground_Convoys.json
 * @param {(discordId: string) => string[]} [deps.ucidsFor]  DCS UCIDs linked to the Discord account
 * @param {(event: string, payload: object) => void} deps.emit
 * @param {(event: object) => void} [deps.pushFeed]
 */
export function createHidcMissions(deps) {
  function readState() {
    const raw = loadJson(DOC.HIDC_MISSIONS, null) || {};
    return {
      board: raw.board && typeof raw.board === 'object' ? raw.board : {},
      active: Array.isArray(raw.active) ? raw.active : [],
      history: Array.isArray(raw.history) ? raw.history : [],
      xp: raw.xp && typeof raw.xp === 'object' ? raw.xp : {},
    };
  }

  function writeState(state) {
    saveJson(DOC.HIDC_MISSIONS, {
      board: state.board,
      active: state.active,
      history: trimHistory(state.history),
      xp: state.xp,
    });
  }

  function zonesById() {
    const zones = deps.getZones() || [];
    return new Map(zones.filter((zone) => zone?.id).map((zone) => [String(zone.id), zone]));
  }

  function readCap(now) {
    return freshCapStatus(typeof deps.readCapStatus === 'function' ? deps.readCapStatus() : null, now);
  }

  function readBuilds() {
    return buildsByName(typeof deps.readBuildStatus === 'function' ? deps.readBuildStatus() : null);
  }

  /** Point missions by type: { BOARD, RIG, PP, BAI } -> Map name -> point, or null without data. */
  function readPoints(now) {
    return {
      BOARD: civShipPoints(typeof deps.readShipPositions === 'function' ? deps.readShipPositions() : null, now),
      RIG: oilRigPoints(typeof deps.readOilRigs === 'function' ? deps.readOilRigs() : null),
      PP: productionPoints(typeof deps.getProductionPoints === 'function' ? deps.getProductionPoints() : null),
      BAI: convoyPoints(typeof deps.readConvoys === 'function' ? deps.readConvoys() : null, now),
    };
  }

  /** Cumulative seconds in the CAP area of the pilot's UCIDs; 0 if never seen there, null without CAP data. */
  function capSecFor(capStatus, discordId) {
    if (!capStatus) return null;
    const pilots = capStatus.pilots && typeof capStatus.pilots === 'object' ? capStatus.pilots : {};
    const ucids = typeof deps.ucidsFor === 'function' ? deps.ucidsFor(discordId) || [] : [];
    return ucids.reduce((sum, ucid) => sum + (Number(pilots[ucid]?.cap_sec) || 0), 0);
  }

  /** Brings the board in line with the zones and the CAP area: new missions appear, cleared ones go. */
  function syncBoard(state, zones, now, capStatus = readCap(now), builds = readBuilds(), points = readPoints(now)) {
    const haveZones = zones.size > 0; // no zone data (file missing): leave the zone missions alone
    const focus = deps.readFocus();
    let changed = false;
    const wanted = new Map();
    if (haveZones) {
      zones.forEach((zone, zoneId) => {
        const type = missionTypeForZone(zone);
        if (type) wanted.set(`${zoneId}|${type}`, { zoneId, type });
      });
    }
    const offer = capOffer(capStatus);
    if (offer) wanted.set(`${offer.target}|CAP`, { zoneId: offer.target, type: 'CAP', regions: offer.regions });
    builds?.forEach((row, name) => {
      const type = buildTypeFor(row);
      if (type) wanted.set(`${name}|${type}`, { zoneId: name, type, code: row.code });
    });
    POINT_TYPES.forEach((type) => {
      points[type]?.forEach((point, name) => {
        if (point.open) wanted.set(`${name}|${type}`, { zoneId: name, type, point });
      });
    });
    Object.values(state.board).forEach((mission) => {
      const key = `${mission.zoneId}|${mission.type}`;
      if (BUILD_TYPES.has(mission.type)) {
        if (!builds) return; // no build data: leave the build missions alone
      } else if (POINT_TYPES.has(mission.type)) {
        if (!points[mission.type]) return; // no data for this kind of point: leave its missions alone
      } else if (!haveZones && mission.type !== 'CAP') return;
      if (!wanted.has(key)) {
        delete state.board[mission.id];
        changed = true;
      } else {
        if (POINT_TYPES.has(mission.type) && followPoint(mission, wanted.get(key).point)) changed = true;
        wanted.delete(key);
      }
    });
    wanted.forEach(({ zoneId, type, regions, code, point }) => {
      const id = `${zoneId}:${type}:${now}`;
      const mission = { id, zoneId, type, region: focus?.target || null, createdAt: now, ...(regions ? { regions } : {}), ...(code ? { code } : {}) };
      if (point) {
        followPoint(mission, point);
        if (point.code) mission.code = point.code;
        if (point.target) mission.target = point.target;
      }
      state.board[id] = mission;
      changed = true;
    });
    return changed;
  }

  function closeAssignment(state, assignment, status, now, extra = {}) {
    state.active = state.active.filter((entry) => entry.id !== assignment.id);
    const closed = { ...assignment, ...extra, status, closedAt: now };
    state.history.unshift(closed);
    return closed;
  }

  function award(state, assignment) {
    const xp = MISSION_RULES.xp[assignment.type] || 0;
    const row = state.xp[assignment.discordId] || { total: 0, completed: 0, byType: {} };
    row.total += xp;
    row.completed += 1;
    row.byType[assignment.type] = (row.byType[assignment.type] || 0) + 1;
    state.xp[assignment.discordId] = row;
    return xp;
  }

  /**
   * CAP: adds the growth of the pilot's cap_sec to the assignment, closes it only at expiry.
   * Counter reset in DCORE (value below the last one): the new value is all time since the reset.
   */
  function evaluateCap(state, assignment, capStatus, now) {
    const value = capSecFor(capStatus, assignment.discordId);
    if (value != null) {
      const last = assignment.capLast;
      if (last == null) assignment.capLast = value;
      else if (value !== last) {
        assignment.capSec = (Number(assignment.capSec) || 0) + (value > last ? value - last : value);
        assignment.capLast = value;
        // The counter grew: the pilot is in the area now (the site keeps the clock running between exports).
        assignment.capGrowAt = now;
      }
    }
    // No growth for 2 DCORE ticks: out of the area (or landed).
    const growMaxMs = 2 * capTickMs(capStatus);
    if (assignment.capGrowAt && now - assignment.capGrowAt > growMaxMs) assignment.capGrowAt = null;
    if (now < assignment.expiresAt) return null;
    const capSec = Number(assignment.capSec) || 0;
    if (capSec * 1000 >= MISSION_RULES.cap.minAreaMs) {
      const xp = award(state, assignment);
      return { kind: 'completed', entry: closeAssignment(state, assignment, 'completed', now, { xp }) };
    }
    return { kind: 'failed', entry: closeAssignment(state, assignment, 'failed', now, { reason: 'cap-time' }) };
  }

  /** ADVBASE / HUB: done when the build finished while the mission was accepted. */
  function evaluateBuild(state, assignment, builds, now) {
    const { type, zoneId, expiresAt } = assignment;
    const row = builds?.get(zoneId) || null;
    const deadline = expiresAt + (type === 'ADVBASE' ? MISSION_RULES.build.advBaseGraceMs : MISSION_RULES.build.hubGraceMs);
    const close = (kind, extra) => ({ kind, entry: closeAssignment(state, assignment, kind, now, extra) });

    if (row && !assignment.clearedAt) {
      if (buildDone(type, row)) {
        if (row.hub_forced === true) return close('cancelled');
        assignment.lostSeenAt = null;
        // The row can come back built long after the deadline (site down): too late.
        if (!assignment.clearSeenAt && now <= deadline) assignment.clearSeenAt = now;
      } else {
        assignment.clearSeenAt = null; // not built (any more): export glitch
        if (row.status === false) {
          if (!assignment.lostSeenAt) assignment.lostSeenAt = now;
          if (now - assignment.lostSeenAt >= MISSION_RULES.confirmMs) return close('cancelled');
        } else {
          assignment.lostSeenAt = null;
        }
      }
      if (assignment.clearSeenAt && now - assignment.clearSeenAt >= MISSION_RULES.confirmMs) {
        assignment.clearedAt = assignment.clearSeenAt;
      }
    }
    if (assignment.clearedAt
      && (!MISSION_RULES.build.requireFlight || deps.flewSince(assignment.discordId, assignment.acceptedAt) === true)) {
      return close('completed', { xp: award(state, assignment) });
    }
    // Build seen in time but not confirmed yet: let the confirmation finish.
    const confirming = Boolean(assignment.clearSeenAt) && !assignment.clearedAt;
    if (now > deadline && !confirming) {
      return close('expired', assignment.clearedAt ? { reason: 'no-flight' } : {});
    }
    return null;
  }

  /**
   * BOARD / RIG / PP / BAI: done when the point is seen done before the deadline (countdown + grace) and stays done
   * for confirmMs, then XP once the pilot flew (PP: build rule). Gone from its export for confirmMs: cancelled.
   * BAI convoy arrived at its destination first: failed.
   */
  function evaluatePoint(state, assignment, points, now) {
    const rules = MISSION_RULES.point[assignment.type];
    const deadline = assignment.expiresAt + rules.graceMs;
    const close = (kind, extra) => ({ kind, entry: closeAssignment(state, assignment, kind, now, extra) });
    if (points && !assignment.clearedAt) {
      const point = points.get(assignment.zoneId);
      if (!point) {
        assignment.clearSeenAt = null;
        if (!assignment.lostSeenAt) assignment.lostSeenAt = now;
        if (now - assignment.lostSeenAt >= MISSION_RULES.confirmMs) return close('cancelled');
      } else {
        assignment.lostSeenAt = null;
        followPoint(assignment, point);
        if (point.failed && !assignment.clearSeenAt) return close('failed', { reason: 'arrived' });
        if (!point.done) assignment.clearSeenAt = null; // not done (any more): export glitch
        // The point can come back done long after the deadline (site down): too late.
        else if (!assignment.clearSeenAt && now <= deadline) assignment.clearSeenAt = now;
        if (assignment.clearSeenAt && now - assignment.clearSeenAt >= MISSION_RULES.confirmMs) {
          assignment.clearedAt = assignment.clearSeenAt;
        }
      }
    }
    if (assignment.clearedAt) {
      const needFlight = rules.requireFlight === 'build' ? MISSION_RULES.build.requireFlight : MISSION_RULES.requireFlight;
      if (!needFlight || deps.flewSince(assignment.discordId, assignment.acceptedAt) === true) {
        return close('completed', { xp: award(state, assignment) });
      }
    }
    // Done seen in time but not confirmed yet: let the confirmation finish.
    const confirming = Boolean(assignment.clearSeenAt) && !assignment.clearedAt;
    if (now > deadline && !confirming) return close('expired', assignment.clearedAt ? { reason: 'no-flight' } : {});
    return null;
  }

  /** Checks every accepted mission: completed, waiting for a flight, expired or cancelled. */
  function evaluate(state, zones, now, capStatus = readCap(now), builds = readBuilds(), points = readPoints(now)) {
    const focus = deps.readFocus();
    const events = [];
    [...state.active].forEach((assignment) => {
      if (POINT_TYPES.has(assignment.type)) {
        const event = evaluatePoint(state, assignment, points[assignment.type], now);
        if (event) events.push(event);
        return;
      }
      if (assignment.type === 'CAP') {
        const event = evaluateCap(state, assignment, capStatus, now);
        if (event) events.push(event);
        return;
      }
      if (BUILD_TYPES.has(assignment.type)) {
        const event = evaluateBuild(state, assignment, builds, now);
        if (event) events.push(event);
        return;
      }
      if (zones.size === 0) return;
      const zone = zones.get(assignment.zoneId);
      const status = zoneStatus(zone);
      const cleared = Boolean(zone) && !taskActive(assignment.type, zone);

      if (cleared) {
        // Region switched while the task was open: the zone left the active region, it was not done by the pilot.
        const capturedByBlue = status === 'BLUE';
        const outOfFocus = Boolean(focus?.target && assignment.region && focus.target !== assignment.region);
        const lostLogistics = assignment.type === 'LOGISTICS' && !capturedByBlue;
        if (!capturedByBlue && (outOfFocus || lostLogistics)) {
          events.push({ kind: 'cancelled', entry: closeAssignment(state, assignment, 'cancelled', now) });
          return;
        }
        if (!assignment.clearSeenAt) {
          if (now > assignment.expiresAt) {
            events.push({ kind: 'expired', entry: closeAssignment(state, assignment, 'expired', now) });
            return;
          }
          assignment.clearSeenAt = now;
        }
      } else if (assignment.clearSeenAt && !assignment.clearedAt) {
        assignment.clearSeenAt = null; // came back before confirmation (export glitch)
      }

      if (assignment.clearSeenAt && !assignment.clearedAt && now - assignment.clearSeenAt >= MISSION_RULES.confirmMs) {
        assignment.clearedAt = assignment.clearSeenAt;
      }

      if (assignment.clearedAt) {
        const flew = deps.flewSince(assignment.discordId, assignment.acceptedAt);
        if (flew === true || !MISSION_RULES.requireFlight) {
          const xp = award(state, assignment);
          events.push({ kind: 'completed', entry: closeAssignment(state, assignment, 'completed', now, { xp }) });
          return;
        }
        // Task done but no flight yet in DCS data (the bot snapshot lags a minute): keep waiting until expiry.
      }

      if (now > assignment.expiresAt) {
        events.push({
          kind: 'expired',
          entry: closeAssignment(state, assignment, 'expired', now, assignment.clearedAt ? { reason: 'no-flight' } : {}),
        });
      }
    });
    return events;
  }

  function announce(events) {
    events.forEach(({ kind, entry }) => {
      if (kind !== 'completed') return;
      deps.pushFeed?.({
        type: 'ato.mission.completed',
        title: 'Missione completata',
        message: `${entry.pilotName || 'Un pilota'} ha completato ${TYPE_LABELS[entry.type] || entry.type} su ${placeName(entry)} (+${entry.xp} XP)`,
        actor: entry.pilotName || null,
        zone_id: entry.zoneId,
        metadata: { zone_id: entry.zoneId, type: entry.type, xp: entry.xp },
      });
    });
  }

  function tick(now = Date.now()) {
    const state = readState();
    const zones = zonesById();
    const capStatus = readCap(now);
    const builds = readBuilds();
    const points = readPoints(now);
    const boardChanged = syncBoard(state, zones, now, capStatus, builds, points);
    const before = JSON.stringify(state.active);
    const events = evaluate(state, zones, now, capStatus, builds, points);
    if (boardChanged || events.length > 0 || JSON.stringify(state.active) !== before) {
      writeState(state);
      deps.emit('hidc:campaign-updated', { reason: 'missions' });
    }
    announce(events);
    return events;
  }

  function accept(user, missionId, now = Date.now()) {
    const pilot = deps.requirePilot(user, 0, 'accettare una missione');
    const state = readState();
    const capStatus = readCap(now);
    syncBoard(state, zonesById(), now, capStatus);
    const mission = state.board[missionId];
    if (!mission) {
      const error = new Error('Missione non piu disponibile.');
      error.status = 404;
      throw error;
    }
    const mine = state.active.filter((entry) => entry.discordId === user.id);
    if (mine.some((entry) => entry.missionId === missionId)) {
      const error = new Error('Hai gia accettato questa missione.');
      error.status = 409;
      throw error;
    }
    if (mine.length >= MISSION_RULES.maxActive) {
      const error = new Error(MISSION_RULES.maxActive === 1
        ? 'Hai gia una missione in corso: completala o abbandonala prima.'
        : `Puoi avere al massimo ${MISSION_RULES.maxActive} missioni in corso.`);
      error.status = 409;
      throw error;
    }
    const assignment = {
      id: crypto.randomUUID(),
      missionId,
      zoneId: mission.zoneId,
      type: mission.type,
      region: mission.region || deps.readFocus()?.target || null,
      discordId: user.id,
      pilotName: pilot.stats?.name || pilot.link?.name || user.username || null,
      acceptedAt: now,
      expiresAt: now + durationMsFor(mission.type),
      clearSeenAt: null,
      clearedAt: null,
    };
    if (mission.code) assignment.code = mission.code;
    if (mission.target) assignment.target = mission.target;
    if (POINT_TYPES.has(mission.type)) followPoint(assignment, mission);
    if (mission.type === 'CAP') {
      assignment.regions = Array.isArray(mission.regions) ? mission.regions : [mission.zoneId];
      assignment.capSec = 0;
      // Baseline of the cumulative counter; null without CAP data now (set on the first fresh export).
      assignment.capLast = capSecFor(capStatus, user.id);
    }
    state.active.push(assignment);
    writeState(state);
    deps.emit('hidc:campaign-updated', { reason: 'mission-accepted' });
    deps.pushFeed?.({
      type: 'ato.mission.accepted',
      title: 'Missione accettata',
      message: `${assignment.pilotName || 'Un pilota'} ha accettato ${TYPE_LABELS[assignment.type] || assignment.type} su ${placeName(assignment)}`,
      actor: assignment.pilotName,
      zone_id: assignment.zoneId,
      metadata: { zone_id: assignment.zoneId, type: assignment.type, expires_at: assignment.expiresAt },
    });
    return assignment;
  }

  function abandon(user, assignmentId, now = Date.now()) {
    const state = readState();
    const assignment = state.active.find((entry) => entry.id === assignmentId && entry.discordId === user.id);
    if (!assignment) {
      const error = new Error('Missione non trovata.');
      error.status = 404;
      throw error;
    }
    closeAssignment(state, assignment, 'abandoned', now);
    writeState(state);
    deps.emit('hidc:campaign-updated', { reason: 'mission-abandoned' });
  }

  /** Mission XP of a Discord account (added to the pilot level). */
  function xpFor(discordId) {
    const row = readState().xp[discordId];
    return row ? { total: Number(row.total) || 0, completed: Number(row.completed) || 0, byType: row.byType || {} } : { total: 0, completed: 0, byType: {} };
  }

  function allXp() {
    return readState().xp;
  }

  function publicAssignment(entry) {
    return {
      id: entry.id,
      missionId: entry.missionId,
      zoneId: entry.zoneId,
      type: entry.type,
      xp: entry.xp ?? (MISSION_RULES.xp[entry.type] || 0),
      acceptedAt: entry.acceptedAt,
      expiresAt: entry.expiresAt,
      // Task done in DCS, waiting for the pilot's flight to show up in the stats.
      awaitingFlight: Boolean(entry.clearedAt),
      ...(entry.code ? { code: entry.code } : {}),
      ...(entry.target ? { target: entry.target } : {}),
      ...(POINT_TYPES.has(entry.type) ? { lat: entry.lat ?? null, lon: entry.lon ?? null } : {}),
      ...(entry.type === 'CAP'
        ? {
          regions: entry.regions || [entry.zoneId],
          capMinutes: Math.floor((Number(entry.capSec) || 0) / 60),
          capSec: Math.floor(Number(entry.capSec) || 0),
          // Set while the pilot is counted in the area: the site adds the seconds since then, up to capTickSec.
          capInAreaAt: entry.status ? null : (entry.capGrowAt || null),
          capTickSec: 15,
          capRequiredMin: Math.round(MISSION_RULES.cap.minAreaMs / 60000),
        }
        : {}),
      status: entry.status || 'active',
      closedAt: entry.closedAt || null,
      reason: entry.reason || null,
    };
  }

  /** The pilot's missions, in progress and closed (profile history). */
  function historyFor(discordId) {
    const state = readState();
    return [...state.active, ...state.history]
      .filter((entry) => entry.discordId === discordId)
      .map((entry) => publicAssignment(entry));
  }

  function getPublicState(user, now = Date.now()) {
    const state = readState();
    const discordId = user?.id || null;
    const pilotsByMission = new Map();
    state.active.forEach((entry) => {
      const list = pilotsByMission.get(entry.missionId) || [];
      list.push(entry.pilotName || '?');
      pilotsByMission.set(entry.missionId, list);
    });
    const mine = discordId ? state.active.filter((entry) => entry.discordId === discordId) : [];
    return {
      rules: {
        durationMin: Math.round(MISSION_RULES.durationMs / 60000),
        maxActive: MISSION_RULES.maxActive,
        requireFlight: MISSION_RULES.requireFlight,
        xp: MISSION_RULES.xp,
        cap: {
          durationMin: Math.round(MISSION_RULES.cap.durationMs / 60000),
          minAreaMin: Math.round(MISSION_RULES.cap.minAreaMs / 60000),
        },
      },
      available: Object.values(state.board)
        .map((mission) => ({
          id: mission.id,
          zoneId: mission.zoneId,
          type: mission.type,
          ...(mission.regions ? { regions: mission.regions } : {}),
          ...(mission.code ? { code: mission.code } : {}),
          ...(mission.target ? { target: mission.target } : {}),
          ...(POINT_TYPES.has(mission.type) ? { lat: mission.lat ?? null, lon: mission.lon ?? null } : {}),
          durationMin: Math.round(durationMsFor(mission.type) / 60000),
          xp: MISSION_RULES.xp[mission.type] || 0,
          priority: PRIORITY_TYPES.includes(mission.type),
          createdAt: mission.createdAt,
          pilots: pilotsByMission.get(mission.id) || [],
          mine: mine.some((entry) => entry.missionId === mission.id),
        }))
        .sort((a, b) => MISSION_TYPES.indexOf(a.type) - MISSION_TYPES.indexOf(b.type)
          || a.zoneId.localeCompare(b.zoneId, undefined, { numeric: true })),
      mine: discordId
        ? {
          active: mine.map(publicAssignment),
          recent: state.history.filter((entry) => entry.discordId === discordId).slice(0, RECENT_LIMIT).map(publicAssignment),
          xp: xpFor(discordId),
          canAccept: mine.length < MISSION_RULES.maxActive,
        }
        : null,
      now,
    };
  }

  return { tick, accept, abandon, xpFor, allXp, historyFor, getPublicState, _internals: { readState, syncBoard, evaluate } };
}

export default { createHidcMissions, missionTypeForZone, MISSION_RULES, MISSION_TYPES, PRIORITY_TYPES };
