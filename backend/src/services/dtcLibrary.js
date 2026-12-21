/**
 * DTC library: each pilot's DCS data cartridges, optionally shared with a squadron.
 *
 * Cartridges are validated with the shared engine (shared/dtc) and stored whole,
 * unknown fields included, so a file uploaded here downloads back byte-for-byte
 * equivalent. Writes use optimistic concurrency: callers send the `version` they
 * edited and get a 409 if someone saved in between.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  AIRCRAFT,
  AIRCRAFT_IDS,
  DtcError,
  createCartridge,
  fillMissingDefaults,
  getTerrain,
  isSupportedTheater,
  parseCartridge,
  serializeCartridge,
  setCartridgeName,
} from '../../../shared/dtc/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULTS_DIR = path.resolve(__dirname, '../../../shared/dtc/defaults');

export const MAX_CARTRIDGES_PER_USER = 100;
/** Compact JSON size cap; the largest DCS default (F/A-18) is ~220 KB. */
export const MAX_CARTRIDGE_BYTES = 2 * 1024 * 1024;
export const MAX_NOTES_LENGTH = 2000;

export class DtcLibraryError extends Error {
  constructor(message, status = 400, code = 'DTC_LIBRARY') {
    super(message);
    this.name = 'DtcLibraryError';
    this.status = status;
    this.code = code;
  }
}

const defaultsCache = new Map();

export function loadDefaults(aircraftId) {
  if (!AIRCRAFT[aircraftId]) throw new DtcLibraryError(`Unknown aircraft "${aircraftId}"`, 400, 'DTC_BAD_AIRCRAFT');
  if (!defaultsCache.has(aircraftId)) {
    const file = path.join(DEFAULTS_DIR, `${aircraftId}.json`);
    defaultsCache.set(aircraftId, JSON.parse(fs.readFileSync(file, 'utf8')));
  }
  return defaultsCache.get(aircraftId);
}

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

function rowToSummary(row, userId) {
  return {
    id: row.id,
    name: row.name,
    aircraft: row.aircraft,
    aircraftLabel: AIRCRAFT[row.aircraft]?.label || row.aircraft,
    dcsType: row.dcs_type,
    terrain: row.terrain,
    notes: row.notes || '',
    owner: { id: row.owner_id, name: row.owner_name },
    isOwner: row.owner_id === userId,
    sharedSquadronId: row.shared_squadron_id || null,
    version: row.version,
    sizeBytes: row.size_bytes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * @param {object} deps
 * @param {import('node:sqlite').DatabaseSync} deps.db
 * @param {(userId: string) => Array<{id: string, name: string}>} deps.getSquadronsForUser
 */
export function createDtcLibrary({ db, getSquadronsForUser = () => [] }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS dtc_cartridges (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      owner_name TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      aircraft TEXT NOT NULL,
      dcs_type TEXT NOT NULL,
      terrain TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      shared_squadron_id TEXT,
      payload TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_dtc_owner ON dtc_cartridges(owner_id);
    CREATE INDEX IF NOT EXISTS idx_dtc_squadron ON dtc_cartridges(shared_squadron_id);
  `);

  const SUMMARY_COLUMNS = `id, owner_id, owner_name, name, aircraft, dcs_type, terrain, notes,
    shared_squadron_id, size_bytes, version, created_at, updated_at`;
  const stmt = {
    byOwner: db.prepare(`SELECT ${SUMMARY_COLUMNS} FROM dtc_cartridges WHERE owner_id = ? ORDER BY updated_at DESC`),
    countByOwner: db.prepare('SELECT COUNT(*) AS n FROM dtc_cartridges WHERE owner_id = ?'),
    get: db.prepare('SELECT * FROM dtc_cartridges WHERE id = ?'),
    insert: db.prepare(`
      INSERT INTO dtc_cartridges (id, owner_id, owner_name, name, aircraft, dcs_type, terrain, notes,
        shared_squadron_id, payload, size_bytes, version, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, 1, ?, ?)
    `),
    update: db.prepare(`
      UPDATE dtc_cartridges
      SET name = ?, terrain = ?, notes = ?, payload = ?, size_bytes = ?, version = version + 1, updated_at = ?
      WHERE id = ? AND version = ?
    `),
    share: db.prepare('UPDATE dtc_cartridges SET shared_squadron_id = ?, updated_at = ? WHERE id = ?'),
    remove: db.prepare('DELETE FROM dtc_cartridges WHERE id = ?'),
  };

  function userSquadronIds(userId) {
    return new Set((getSquadronsForUser(userId) || []).map((s) => String(s.id)));
  }

  function canRead(row, userId) {
    if (!row) return false;
    if (row.owner_id === userId) return true;
    return Boolean(row.shared_squadron_id) && userSquadronIds(userId).has(row.shared_squadron_id);
  }

  function loadRow(id, userId, { owner = false } = {}) {
    const row = stmt.get.get(String(id || ''));
    // Same 404 for missing and not visible: ids of others' cartridges are not leaked.
    if (!canRead(row, userId)) throw new DtcLibraryError('Cartridge not found', 404, 'DTC_NOT_FOUND');
    if (owner && row.owner_id !== userId) {
      throw new DtcLibraryError('Only the owner can change this cartridge', 403, 'DTC_NOT_OWNER');
    }
    return row;
  }

  /** Validates a cartridge object/text and returns it normalised for storage. */
  function validate(input, expectedAircraft) {
    let parsed;
    try {
      parsed = parseCartridge(input);
    } catch (error) {
      if (error instanceof DtcError) throw new DtcLibraryError(error.message, 400, error.code);
      throw error;
    }
    if (expectedAircraft && parsed.aircraftId !== expectedAircraft) {
      throw new DtcLibraryError('A cartridge cannot change aircraft', 400, 'DTC_AIRCRAFT_CHANGED');
    }
    const terrain = getTerrain(parsed.cartridge);
    if (!isSupportedTheater(terrain)) {
      throw new DtcLibraryError(`Map "${terrain}" is not supported yet`, 400, 'DTC_BAD_TERRAIN');
    }
    const payload = JSON.stringify(parsed.cartridge);
    const size = Buffer.byteLength(payload, 'utf8');
    if (size > MAX_CARTRIDGE_BYTES) throw new DtcLibraryError('Cartridge is too large', 413, 'DTC_TOO_LARGE');
    return { ...parsed, terrain, payload, size };
  }

  function withPayload(row, userId) {
    return { ...rowToSummary(row, userId), cartridge: JSON.parse(row.payload) };
  }

  return {
    aircraft() {
      return AIRCRAFT_IDS.map((id) => ({ id, label: AIRCRAFT[id].label, dcsType: AIRCRAFT[id].dcsType }));
    },

    /** Own cartridges plus those shared with the user's squadrons (no payloads). */
    list(userId) {
      const own = stmt.byOwner.all(userId).map((row) => rowToSummary(row, userId));
      const squadrons = getSquadronsForUser(userId) || [];
      const shared = [];
      if (squadrons.length) {
        const ids = squadrons.map((s) => String(s.id));
        const placeholders = ids.map(() => '?').join(',');
        db.prepare(`SELECT ${SUMMARY_COLUMNS} FROM dtc_cartridges
          WHERE shared_squadron_id IN (${placeholders}) AND owner_id != ? ORDER BY updated_at DESC`)
          .all(...ids, userId)
          .forEach((row) => shared.push(rowToSummary(row, userId)));
      }
      return { own, shared, squadrons, limits: { maxCartridges: MAX_CARTRIDGES_PER_USER } };
    },

    get(id, userId) {
      return withPayload(loadRow(id, userId), userId);
    },

    /** .dtc file content as DCS writes it, plus its file name. */
    download(id, userId) {
      const row = loadRow(id, userId);
      const cartridge = JSON.parse(row.payload);
      return { fileName: `${cartridge.name || row.name}.dtc`, body: serializeCartridge(cartridge) };
    },

    /**
     * Creates a cartridge, from scratch ({ aircraft, name }) or from an uploaded
     * file ({ cartridge }: object or .dtc text). `copyOf` duplicates a visible one.
     */
    create(user, body = {}) {
      const userId = String(user?.id || '');
      if (!userId) throw new DtcLibraryError('Not authenticated', 401, 'DTC_AUTH');
      if (stmt.countByOwner.get(userId).n >= MAX_CARTRIDGES_PER_USER) {
        throw new DtcLibraryError(`Library full (${MAX_CARTRIDGES_PER_USER} cartridges)`, 409, 'DTC_QUOTA');
      }

      let source;
      if (body.copyOf) {
        source = JSON.parse(loadRow(body.copyOf, userId).payload);
      } else if (body.cartridge) {
        source = body.cartridge;
      } else {
        const aircraftId = String(body.aircraft || '');
        try {
          source = createCartridge(aircraftId, loadDefaults(aircraftId), { name: body.name, terrain: body.terrain });
        } catch (error) {
          if (error instanceof DtcError) throw new DtcLibraryError(error.message, 400, error.code);
          throw error;
        }
      }

      let { aircraftId, cartridge } = validate(source);
      // Older DCS builds may lack pages added since: complete them with today's defaults.
      cartridge = fillMissingDefaults(cartridge, loadDefaults(aircraftId));
      if (body.name || body.copyOf) {
        const name = body.name || `${cartridge.name} copy`;
        try {
          cartridge = setCartridgeName(cartridge, name.slice(0, 64));
        } catch (error) {
          throw new DtcLibraryError(error.message, 400, error.code);
        }
      }
      const checked = validate(cartridge, aircraftId);

      const now = Date.now();
      const id = `dtc_${crypto.randomUUID()}`;
      stmt.insert.run(
        id,
        userId,
        text(user.globalName || user.username || user.name || userId, 120),
        checked.cartridge.name,
        aircraftId,
        checked.cartridge.type,
        checked.terrain,
        text(body.notes, MAX_NOTES_LENGTH),
        checked.payload,
        checked.size,
        now,
        now,
      );
      return withPayload(stmt.get.get(id), userId);
    },

    /** Saves a new revision. `version` must be the one the client loaded. */
    update(id, userId, body = {}) {
      const row = loadRow(id, userId, { owner: true });
      const version = Number(body.version);
      if (!Number.isInteger(version)) throw new DtcLibraryError('version is required', 400, 'DTC_VERSION');
      if (version !== row.version) {
        throw new DtcLibraryError('The cartridge was changed elsewhere: reload it', 409, 'DTC_CONFLICT');
      }
      const checked = body.cartridge ? validate(body.cartridge, row.aircraft) : null;
      const payload = checked ? checked.payload : row.payload;
      const name = checked ? checked.cartridge.name : row.name;
      const notes = body.notes === undefined ? row.notes : text(body.notes, MAX_NOTES_LENGTH);
      const result = stmt.update.run(
        name,
        checked ? checked.terrain : row.terrain,
        notes,
        payload,
        checked ? checked.size : row.size_bytes,
        Date.now(),
        row.id,
        version,
      );
      if (Number(result.changes) !== 1) {
        throw new DtcLibraryError('The cartridge was changed elsewhere: reload it', 409, 'DTC_CONFLICT');
      }
      return withPayload(stmt.get.get(row.id), userId);
    },

    /** Shares with one of the owner's squadrons, or stops sharing (squadronId null). */
    share(id, userId, squadronId) {
      const row = loadRow(id, userId, { owner: true });
      const target = squadronId ? String(squadronId) : null;
      if (target && !userSquadronIds(userId).has(target)) {
        throw new DtcLibraryError('You are not a member of that squadron', 403, 'DTC_NOT_MEMBER');
      }
      stmt.share.run(target, Date.now(), row.id);
      return rowToSummary(stmt.get.get(row.id), userId);
    },

    remove(id, userId) {
      const row = loadRow(id, userId, { owner: true });
      stmt.remove.run(row.id);
      return { id: row.id };
    },
  };
}
