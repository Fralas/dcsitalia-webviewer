/**
 * HIDC AI logistics missions (tab Logistica): a pilot orders an AI CH-47 or C-130 to move munitions
 * from one BLUE airport's warehouse to another, paying BLUE points.
 *
 *   - CH-47 from level HIDC_AIRLIFT_CH47_MIN_LEVEL (12), airports + heliports/FARPs
 *   - C-130 from level HIDC_AIRLIFT_C130_MIN_LEVEL (80, between EWAR and CRUISE), airports with a runway only
 *   - cost = aircraft base + HIDC_AIRLIFT_COST_PER_UNIT per munition carried
 *   - load cap per aircraft (weight + hold volume, config/weaponCargo.json): C-130 130,000 lb / 170 m3, CH-47 24,000 lb / 42 m3
 *
 * The order goes to DCS through the DBRIDGE queue (type "ai_airlift"): DCORE DBRIDGE_AirLift.lua re-checks stock
 * and points, moves the (simulated) cargo and flies the aircraft. Its state file Export_AirLift.json (read-only here)
 * carries the flights and the crash sites: if the aircraft goes down, 15 crates with the cargo wait at the crash point
 * to be slung to a BLUE airport. Crash sites are persistent in DCORE (they survive a mission restart).
 */
import fs from 'fs';
import crypto from 'crypto';
import { DOC, loadJson, saveJson } from '../db/jsonStore.js';

function envInt(name, fallback) {
  const value = Number.parseInt(process.env[name], 10);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function envFloat(name, fallback) {
  const value = Number.parseFloat(process.env[name]);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

const LB_TO_KG = 0.45359237;

/**
 * Weight (kg) and volume (m3) of each warehouse item, built from PesiArmiDCS.lua by scripts/build-weapon-cargo.mjs.
 * Items without m3 (cannon rounds and a few bombs / missiles) count for their weight only.
 */
function loadCargoSpecs() {
  try {
    const raw = JSON.parse(fs.readFileSync(new URL('../config/weaponCargo.json', import.meta.url), 'utf8'));
    return raw && typeof raw.items === 'object' ? raw.items : {};
  } catch (error) {
    console.error('HIDC airlift: weaponCargo.json not readable, no load limits:', error.message);
    return {};
  }
}
export const CARGO_SPECS = Object.freeze(loadCargoSpecs());

/** Total weight / volume of a load; `unknown` = items with no weight in the table (counted as 0). */
export function cargoLoad(items) {
  let kg = 0;
  let m3 = 0;
  const unknown = [];
  (items || []).forEach(({ id, qty }) => {
    const spec = CARGO_SPECS[id];
    if (!spec) {
      unknown.push(id);
      return;
    }
    kg += (Number(spec.kg) || 0) * qty;
    m3 += (Number(spec.m3) || 0) * qty;
  });
  return { kg, m3, unknown };
}

export const AIRLIFT_AIRCRAFT = Object.freeze({
  CH47: Object.freeze({
    key: 'CH47',
    label: 'CH-47F Chinook',
    minLevel: envInt('HIDC_AIRLIFT_CH47_MIN_LEVEL', 12),
    baseCost: envInt('HIDC_AIRLIFT_CH47_BASE_COST', 50),
    runwayOnly: false,
    // Cruise speed of the AI (DCORE DBRIDGE_Config.lua airlift.aircraft.CH47.speed_kmh): route time estimate on the site.
    speedKmh: 250,
    // Load cap: 24,000 lb (10,886 kg), CH-47F max payload.
    maxKg: Math.round(envFloat('HIDC_AIRLIFT_CH47_MAX_LBS', 24000) * LB_TO_KG),
    // Cabin of the CH-47F: ~9.3 x 2.29 x 1.98 m (30.5 x 7.5 x 6.5 ft) = ~42 m3.
    maxM3: envFloat('HIDC_AIRLIFT_CH47_MAX_M3', 42),
  }),
  C130: Object.freeze({
    key: 'C130',
    label: 'C-130J-30 Super Hercules',
    minLevel: envInt('HIDC_AIRLIFT_C130_MIN_LEVEL', 80),
    baseCost: envInt('HIDC_AIRLIFT_C130_BASE_COST', 120),
    runwayOnly: true,
    speedKmh: 500,
    // Load cap: 130,000 lb (58,967 kg).
    maxKg: Math.round(envFloat('HIDC_AIRLIFT_C130_MAX_LBS', 130000) * LB_TO_KG),
    // Usable hold of the C-130J-30: ~6,022 cu ft (16.9 x 3.12 x 2.74 m floor + ramp) = ~170 m3.
    maxM3: envFloat('HIDC_AIRLIFT_C130_MAX_M3', 170),
  }),
});

export const AIRLIFT_RULES = Object.freeze({
  costPerUnit: envFloat('HIDC_AIRLIFT_COST_PER_UNIT', 0.5),
  cratesPerLoad: 15,
});

const ORDER_HISTORY = 60;
// CSV ids such as "weapons.droptanks.1100L Tank Empty" or "weapons.containers.{INV-SMOKE-WHITE}": spaces allowed, no commas / newlines.
const ITEM_PATTERN = /^weapons\.[A-Za-z0-9_]+\.[^,\r\n]{1,100}$/;
// Categories not offered for AI transport: pods / containers, drop tanks, torpedoes, adapters / pylons.
export const AIRLIFT_EXCLUDED_CATEGORIES = Object.freeze(['containers', 'droptanks', 'torpedoes', 'adapters']);

export function airliftCost(aircraftKey, units) {
  const aircraft = AIRLIFT_AIRCRAFT[aircraftKey];
  if (!aircraft) return 0;
  return aircraft.baseCost + Math.ceil(Math.max(0, units) * AIRLIFT_RULES.costPerUnit);
}

function httpError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

/**
 * @param {object} deps
 * @param {string|null} deps.stateFile                Export_AirLift.json (DCORE, read-only)
 * @param {() => Array} deps.getActiveAirports         BLUE airports (config objects: id, name, csvPrefix, isHeliport, isCarrier, coordinates)
 * @param {(airportId: string) => Array} deps.getAirportStock  warehouse rows [{ item, quantity }] from the CSV buffer
 * @param {() => number|null} deps.readBluePoints
 * @param {(user, minLevel, action) => object} deps.requirePilot
 * @param {(user) => number} deps.levelOf
 * @param {(cmd: object) => object} deps.enqueueWebCommand
 * @param {(id: string) => boolean} [deps.hasWebCommand]  is the command still in the DBRIDGE queue?
 * @param {(id: string) => object|null} deps.getWebCommandResult
 * @param {(event: string, payload: object) => void} deps.emit
 * @param {(event: object) => void} [deps.pushFeed]
 */
export function createHidcAirLift(deps) {
  let lastStateMtime = 0;
  let lastResultSignature = '';

  function readOrders() {
    const raw = loadJson(DOC.HIDC_AIRLIFT, null) || {};
    return Array.isArray(raw.orders) ? raw.orders : [];
  }

  function writeOrders(orders) {
    saveJson(DOC.HIDC_AIRLIFT, { orders: orders.slice(0, ORDER_HISTORY) });
  }

  function readDcoreState() {
    try {
      if (!deps.stateFile || !fs.existsSync(deps.stateFile)) return { flights: [], sites: [], available: false };
      const raw = fs.readFileSync(deps.stateFile, 'utf8');
      const parsed = raw.trim() ? JSON.parse(raw) : {};
      return {
        flights: Array.isArray(parsed.flights) ? parsed.flights : [],
        sites: Array.isArray(parsed.sites) ? parsed.sites : [],
        updatedAt: Number(parsed.updated_at) || null,
        available: true,
      };
    } catch (error) {
      console.error('HIDC airlift state read error:', error.message);
      return { flights: [], sites: [], available: false };
    }
  }

  function airportOptions() {
    return (deps.getActiveAirports() || [])
      .filter((airport) => airport && airport.id && !airport.isCarrier)
      .map((airport) => ({
        id: airport.id,
        name: airport.displayName || airport.name || airport.id,
        dcsName: airport.csvPrefix || airport.name,
        isHeliport: airport.isHeliport === true,
        coordinates: airport.coordinates || null,
      }));
  }

  function order(user, body, now = Date.now()) {
    const aircraft = AIRLIFT_AIRCRAFT[String(body?.aircraft || '').toUpperCase()];
    if (!aircraft) throw httpError('Mezzo non valido.');
    const pilot = deps.requirePilot(user, aircraft.minLevel, `ordinare un ${aircraft.label}`);

    const airports = airportOptions();
    const from = airports.find((airport) => airport.id === String(body?.fromId || ''));
    const to = airports.find((airport) => airport.id === String(body?.toId || ''));
    if (!from || !to) throw httpError('Partenza e arrivo devono essere aeroporti BLUE.');
    if (from.id === to.id) throw httpError('Partenza e arrivo coincidono.');
    if (aircraft.runwayOnly && (from.isHeliport || to.isHeliport)) {
      throw httpError(`Il ${aircraft.label} non può partire o atterrare su eliporti e FARP.`);
    }

    const stock = new Map((deps.getAirportStock(from.id) || []).map((row) => [String(row.item), Math.max(0, Math.floor(Number(row.quantity) || 0))]));
    const merged = new Map();
    (Array.isArray(body?.items) ? body.items : []).forEach((row) => {
      const id = String(row?.id || '').trim();
      const qty = Math.floor(Number(row?.qty) || 0);
      if (!ITEM_PATTERN.test(id) || qty <= 0) return;
      if (AIRLIFT_EXCLUDED_CATEGORIES.includes(id.split('.')[1])) {
        throw httpError(`${id.split('.').slice(2).join('.')} non è trasportabile con le missioni IA.`);
      }
      merged.set(id, (merged.get(id) || 0) + qty);
    });
    if (merged.size === 0) throw httpError('Scegli almeno una munizione da trasportare.');
    const items = [...merged.entries()].map(([id, qty]) => {
      const have = stock.get(id) || 0;
      if (qty > have) throw httpError(`Stock insufficiente a ${from.name}: ${id.split('.').pop()} ${have}/${qty}.`);
      return { id, qty };
    });
    const units = items.reduce((sum, item) => sum + item.qty, 0);
    const load = cargoLoad(items);
    const fmt = (n) => Math.round(n).toLocaleString('it-IT');
    if (aircraft.maxKg > 0 && load.kg > aircraft.maxKg) {
      throw httpError(`Carico troppo pesante per il ${aircraft.label}: ${fmt(load.kg)}/${fmt(aircraft.maxKg)} kg.`);
    }
    if (aircraft.maxM3 > 0 && load.m3 > aircraft.maxM3) {
      throw httpError(`Il carico non entra nella stiva del ${aircraft.label}: ${load.m3.toFixed(1)}/${aircraft.maxM3} m³.`);
    }
    const cost = airliftCost(aircraft.key, units);
    const blue = deps.readBluePoints();
    if (Number.isFinite(blue) && blue < cost) throw httpError(`Punti BLUE insufficienti (${blue}/${cost}).`, 409);

    const id = `AL${now.toString(36).toUpperCase()}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const pilotName = pilot.stats?.name || pilot.link?.name || user.username || null;
    const commandId = `airlift_${id}`;
    const command = {
      id: commandId,
      type: 'ai_airlift',
      mission_id: id,
      aircraft: aircraft.key,
      from: from.dcsName,
      to: to.dcsName,
      items,
      cost,
      pilot: pilotName || '',
      requested_by: pilotName || '',
      requested_by_id: user.id,
      // Stays in the queue until DCS answers, even if the mission is not running right now.
      keep_until_result: true,
      ts: now,
    };
    deps.enqueueWebCommand(command);
    const entry = {
      command,
      id,
      commandId,
      discordId: user.id,
      pilotName,
      aircraft: aircraft.key,
      fromId: from.id,
      toId: to.id,
      fromName: from.name,
      toName: to.name,
      items,
      units,
      weightKg: Math.round(load.kg),
      volumeM3: Math.round(load.m3 * 10) / 10,
      cost,
      createdAt: now,
    };
    writeOrders([entry, ...readOrders()]);
    deps.emit('hidc:airlift-updated', { reason: 'ordered' });
    deps.pushFeed?.({
      type: 'logistics.airlift.ordered',
      title: 'Missione logistica IA',
      message: `${pilotName || 'Un pilota'} ha ordinato un ${aircraft.label}: ${from.name} → ${to.name}, ${units} munizioni`,
      actor: pilotName,
      metadata: { aircraft: aircraft.key, from: from.id, to: to.id, units, cost },
    });
    return entry;
  }

  /** Order status: DCS result first (refused?), then the flight in the DCORE state file. */
  function publicOrder(entry, flightsById) {
    const flight = flightsById.get(entry.id) || null;
    // The live result leaves the DBRIDGE files once the command is pruned: fall back to the saved one.
    const result = deps.getWebCommandResult(entry.commandId) || entry.dcsResult || null;
    let status = 'queued';
    let message = null;
    if (result && result.ok === false) {
      status = 'refused';
      message = result.message || null;
    } else if (flight) {
      status = flight.status || 'enroute';
      message = flight.reason || null;
    } else if (result && result.ok === true) {
      status = 'enroute';
    }
    return {
      id: entry.id,
      aircraft: entry.aircraft,
      pilotName: entry.pilotName,
      mine: false,
      fromId: entry.fromId,
      toId: entry.toId,
      fromName: entry.fromName,
      toName: entry.toName,
      items: entry.items,
      units: entry.units,
      weightKg: entry.weightKg ?? null,
      volumeM3: entry.volumeM3 ?? null,
      cost: entry.cost,
      createdAt: entry.createdAt,
      status,
      message: message || (status === 'queued' ? 'In attesa del server DCS' : null),
      position: flight && Number.isFinite(Number(flight.lat)) && flight.status === 'enroute'
        ? { lat: Number(flight.lat), lon: Number(flight.lon) }
        : null,
      endedAt: flight?.ended_at ? Number(flight.ended_at) * 1000 : null,
      siteId: flight?.site_id || null,
    };
  }

  function publicSite(site) {
    const crates = (Array.isArray(site.crates) ? site.crates : [])
      .filter((crate) => Number.isFinite(Number(crate.lat)) && Number.isFinite(Number(crate.lon)));
    const units = crates.reduce((sum, crate) => sum + (crate.items || []).reduce((s, it) => s + (Number(it.qty) || 0), 0), 0);
    return {
      id: String(site.id),
      flightId: site.flight_id || null,
      aircraft: site.aircraft || null,
      pilotName: site.pilot || null,
      from: site.from || null,
      to: site.to || null,
      lat: Number(site.lat),
      lon: Number(site.lon),
      createdAt: site.created_at ? Number(site.created_at) * 1000 : null,
      cratesLeft: crates.length,
      recovered: Number(site.recovered) || 0,
      lost: Number(site.lost) || 0,
      units,
      crates: crates.map((crate) => ({ lat: Number(crate.lat), lon: Number(crate.lon) })),
    };
  }

  function getPublicState(user) {
    const dcore = readDcoreState();
    const flightsById = new Map(dcore.flights.map((flight) => [String(flight.id), flight]));
    const level = user?.id ? deps.levelOf(user) : null;
    const orders = readOrders().map((entry) => ({
      ...publicOrder(entry, flightsById),
      mine: Boolean(user?.id && entry.discordId === user.id),
    }));
    return {
      available: dcore.available,
      rules: {
        costPerUnit: AIRLIFT_RULES.costPerUnit,
        cratesPerLoad: AIRLIFT_RULES.cratesPerLoad,
        aircraft: Object.values(AIRLIFT_AIRCRAFT).map((aircraft) => ({
          ...aircraft,
          unlocked: level != null && level >= aircraft.minLevel,
        })),
      },
      me: user?.id ? { level, linked: level != null } : null,
      bluePoints: deps.readBluePoints(),
      airports: airportOptions().map(({ dcsName, ...rest }) => rest),
      orders,
      sites: dcore.sites
        .map(publicSite)
        .filter((site) => site.cratesLeft > 0 && Number.isFinite(site.lat) && Number.isFinite(site.lon)),
    };
  }

  /** DBRIDGE command of an order (older orders did not store it: rebuilt from the airport config). */
  function commandFor(entry) {
    if (entry.command) return { ...entry.command, keep_until_result: true, ts: Date.now() };
    const airports = new Map(airportOptions().map((airport) => [airport.id, airport]));
    const from = airports.get(entry.fromId);
    const to = airports.get(entry.toId);
    if (!from || !to) return null;
    return {
      id: entry.commandId,
      type: 'ai_airlift',
      mission_id: entry.id,
      aircraft: entry.aircraft,
      from: from.dcsName,
      to: to.dcsName,
      items: entry.items,
      cost: entry.cost,
      pilot: entry.pilotName || '',
      requested_by: entry.pilotName || '',
      requested_by_id: entry.discordId,
      keep_until_result: true,
      ts: Date.now(),
    };
  }

  /**
   * Orders still waiting for DCS: save its answer on the order as soon as it comes (the result files are pruned
   * later), and put the command back in the queue if it got lost (old TTL, queue file reset, site restart).
   */
  function syncPendingOrders() {
    const orders = readOrders();
    const flights = new Set(readDcoreState().flights.map((flight) => String(flight.id)));
    let dirty = false;
    let changed = false;
    orders.forEach((entry) => {
      if (entry.dcsResult) return;
      const result = deps.getWebCommandResult(entry.commandId);
      if (result) {
        entry.dcsResult = { ok: result.ok === true, message: result.message || '', at: Date.now() };
        dirty = true;
        changed = true;
        return;
      }
      if (flights.has(String(entry.id))) return; // DCS took it (state file), result already pruned
      if (typeof deps.hasWebCommand === 'function' && !deps.hasWebCommand(entry.commandId)) {
        const command = commandFor(entry);
        if (command) deps.enqueueWebCommand(command);
      }
    });
    if (dirty) writeOrders(orders);
    return changed;
  }

  /** Tells the clients when DCS rewrites the state file or answers a command. */
  function tick() {
    let changed = syncPendingOrders();
    try {
      if (deps.stateFile && fs.existsSync(deps.stateFile)) {
        const mtime = fs.statSync(deps.stateFile).mtimeMs;
        if (mtime !== lastStateMtime) {
          changed = lastStateMtime !== 0;
          lastStateMtime = mtime;
        }
      }
    } catch {
      // state file being rewritten: next tick
    }
    const signature = readOrders().slice(0, 20)
      .map((entry) => `${entry.id}:${deps.getWebCommandResult(entry.commandId)?.ok ?? '-'}`).join('|');
    if (signature !== lastResultSignature) {
      changed = changed || lastResultSignature !== '';
      lastResultSignature = signature;
    }
    if (changed) deps.emit('hidc:airlift-updated', { reason: 'dcs' });
  }

  return { order, getPublicState, tick, readDcoreState, getCargoSpecs: () => CARGO_SPECS };
}

export default { createHidcAirLift, airliftCost, cargoLoad, AIRLIFT_AIRCRAFT, AIRLIFT_RULES };
