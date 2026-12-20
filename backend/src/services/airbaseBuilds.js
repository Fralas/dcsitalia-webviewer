/**
 * Advanced Base / LOGI HUB build state for the tactical map, from DCORE DMAS AdvanceBase_Status.json
 * (DMAS_AdvanceBase.lua, rewritten every 60 s).
 *
 * Row in the file:
 *   { name, status: true | false | "building", logi_hub, hub_candidate, hub_forced,
 *     build?: [[label, count, max], ...],                     // BLUE airbase without base yet
 *     hub_trunks?, hub_trunks_required?, hub_production?, hub_production_required? }  // hub upgrade
 *
 * Output: airbase name -> {
 *   code, type: 'logihub' | 'advbase' | 'building' | 'none',
 *   build: [{ label, count, max }] | null,   // Advanced Base construction progress
 *   hub: { trunks, trunksRequired, production, productionRequired } | null,  // LOGI HUB upgrade progress
 *   progress: 0..1 | null,                   // overall progress of whichever build is running
 * }
 */

function int(value, fallback = 0) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function buildRows(raw) {
  if (!Array.isArray(raw)) return null;
  const rows = raw
    .filter((entry) => Array.isArray(entry) && entry.length >= 3)
    .map(([label, count, max]) => ({ label: String(label || '?'), count: int(count), max: int(max) }));
  return rows.length > 0 ? rows : null;
}

/** Share of the work done: each requirement weighs the same, capped at its max. */
function shareDone(parts) {
  const valid = parts.filter((part) => part.max > 0);
  if (valid.length === 0) return null;
  const total = valid.reduce((sum, part) => sum + Math.min(1, part.count / part.max), 0);
  return Math.round((total / valid.length) * 100) / 100;
}

export function normalizeAirbaseBuilds(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  Object.entries(raw).forEach(([key, row]) => {
    if (!row || typeof row !== 'object' || !row.name) return;
    const code = String(key).replace(/^Advanced Base\s*/i, '');
    let type = 'none';
    if (row.logi_hub === true) type = 'logihub';
    else if (row.status === true) type = 'advbase';
    else if (row.status === 'building') type = 'building';

    const build = type === 'building' ? buildRows(row.build) : null;
    const hub = type === 'advbase' && row.hub_trunks_required != null
      ? {
        trunks: int(row.hub_trunks),
        trunksRequired: int(row.hub_trunks_required, 5),
        production: int(row.hub_production),
        productionRequired: int(row.hub_production_required, 40),
      }
      : null;

    let progress = null;
    if (build) progress = shareDone(build);
    else if (hub) {
      progress = shareDone([
        { count: hub.trunks, max: hub.trunksRequired },
        { count: hub.production, max: hub.productionRequired },
      ]);
    }

    out[String(row.name)] = {
      code,
      type,
      hubCandidate: row.hub_candidate === true,
      build,
      hub,
      progress,
    };
  });
  return out;
}

export default { normalizeAirbaseBuilds };
