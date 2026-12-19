function normalizeAirbaseName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function collectAirportStatusAliases(airport) {
  const aliases = new Set();
  const add = (value) => {
    if (!value) return;
    const raw = String(value).trim();
    if (!raw) return;
    aliases.add(raw);
    aliases.add(normalizeAirbaseName(raw));
  };
  const addUnderscoreVariant = (value) => {
    if (!value) return;
    add(String(value).trim().replace(/[\s-]+/g, '_'));
  };

  add(airport?.name);
  add(airport?.displayName);
  add(airport?.csvPrefix);
  add(airport?.id);
  add(airport?.id?.replace(/-/g, '_'));
  addUnderscoreVariant(airport?.name);
  addUnderscoreVariant(airport?.displayName);
  addUnderscoreVariant(airport?.id);

  return aliases;
}

function lookupAirbaseStatusValue(airport, airbaseStatus = {}) {
  if (!airport || !airbaseStatus || typeof airbaseStatus !== 'object') {
    return undefined;
  }

  const normalizedStatus = {};
  Object.entries(airbaseStatus).forEach(([key, value]) => {
    normalizedStatus[normalizeAirbaseName(key)] = value;
  });

  for (const alias of collectAirportStatusAliases(airport)) {
    if (Object.prototype.hasOwnProperty.call(airbaseStatus, alias)) {
      return airbaseStatus[alias];
    }
    const normalizedAlias = normalizeAirbaseName(alias);
    if (Object.prototype.hasOwnProperty.call(normalizedStatus, normalizedAlias)) {
      return normalizedStatus[normalizedAlias];
    }
  }

  return undefined;
}

export function normalizeAirportCoalition(value) {
  if (value === true || value === 1) return 'blue';
  if (value === false || value === 0) return 'neutral';

  const state = String(value || '').trim().toLowerCase();
  if (state === 'blue' || state === 'blu' || state === 'true') return 'blue';
  if (state === 'red' || state === 'rosso') return 'red';
  if (state === 'neutral' || state === 'neutrale' || state === 'white' || state === 'false') return 'neutral';
  return 'neutral';
}

export function resolveAirportTypeCoalition(...sources) {
  for (const source of sources) {
    const raw = typeof source === 'string' ? source : source?.coalition;
    const state = String(raw || '').trim().toLowerCase();
    if (state === 'blue' || state === 'blu') return 'blue';
    if (state === 'red' || state === 'rosso') return 'red';
    if (state === 'neutral' || state === 'neutrale' || state === 'white') return 'neutral';
  }
  return '';
}

export function getAirportCoalition(airport, airbaseStatus = null) {
  const hasStatusFile = airbaseStatus && Object.keys(airbaseStatus).length > 0;
  if (hasStatusFile) {
    const statusValue = lookupAirbaseStatusValue(airport, airbaseStatus);
    if (statusValue !== undefined) {
      return normalizeAirportCoalition(statusValue);
    }
  }

  if (airport?.isMainBase || airport?.isCarrier || airport?.isAlwaysActive) {
    return 'blue';
  }

  return 'neutral';
}

/**
 * Resolve whether an airport should appear as coalition-active on the map.
 */
export function isAirportActiveOnMap(airport, airbaseStatus = null) {
  if (!airport?.coordinates) return false;
  if (airport.isMainBase || airport.isCarrier) return true;
  if (airport.isAlwaysActive) return true;

  const hasStatusFile = airbaseStatus && Object.keys(airbaseStatus).length > 0;
  if (hasStatusFile) {
    const statusValue = lookupAirbaseStatusValue(airport, airbaseStatus);
    if (statusValue !== undefined) {
      return normalizeAirportCoalition(statusValue) === 'blue';
    }
  }

  if (airport.isActive === false) return false;
  return airport.isActive !== false;
}

/**
 * Advanced Base / LOGI HUB state of an airport (backend airbase:builds, keyed by DCS airbase name), or null.
 * kind: 'logihub' | 'advbase' | 'building' | 'airport'. Airbases missing from the DCORE file are plain airports.
 */
export function getAirportBaseInfo(airport, airbaseBuilds = null) {
  const row = airbaseBuilds && Object.keys(airbaseBuilds).length > 0
    ? lookupAirbaseStatusValue(airport, airbaseBuilds)
    : undefined;
  if (row && typeof row === 'object') {
    const kind = row.type === 'logihub' || row.type === 'advbase' || row.type === 'building' ? row.type : 'airport';
    return {
      kind,
      code: row.code || '',
      build: Array.isArray(row.build) ? row.build : null,
      hub: row.hub && typeof row.hub === 'object' ? row.hub : null,
      progress: Number.isFinite(Number(row.progress)) && row.progress != null ? Number(row.progress) : null,
    };
  }
  return { kind: 'airport', code: '', build: null, hub: null, progress: null };
}
