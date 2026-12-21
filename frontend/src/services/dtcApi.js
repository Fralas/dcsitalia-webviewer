/**
 * DTC editor: library API client + browser helpers for .dtc files.
 *
 * The engine itself (projection, aircraft layers, edits) lives in shared/dtc and
 * is imported from '@shared/dtc'. Default cartridges are loaded lazily, one
 * aircraft at a time (the F/A-18 one is ~220 KB).
 */
import { parseCartridge, serializeCartridge, cartridgeFileName } from '@shared/dtc';
import { resolveApiBase } from './api';

const API_BASE = resolveApiBase();

async function request(endpoint, { method = 'GET', body } = {}) {
  const response = await fetch(`${API_BASE}/dtc${endpoint}`, {
    method,
    credentials: 'include',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || `HTTP ${response.status}`);
    error.status = response.status;
    error.code = payload.code;
    if (response.status === 401 && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('auth:unauthorized', { detail: { endpoint: `/dtc${endpoint}` } }));
    }
    throw error;
  }
  return payload;
}

const enc = encodeURIComponent;

/** { own: Summary[], shared: Summary[], squadrons: {id,name}[], limits } */
export const listCartridges = () => request('/cartridges');

/** Full cartridge record: summary fields + `cartridge` ({ name, type, data }) + `version`. */
export const getCartridge = (id) => request(`/cartridges/${enc(id)}`).then((r) => r.cartridge);

/** New cartridge from the DCS defaults. */
export const createCartridgeFromScratch = (aircraft, name) => request('/cartridges', { method: 'POST', body: { aircraft, name } })
  .then((r) => r.cartridge);

/** Stores a cartridge read from a .dtc file (see readDtcFile). */
export const importCartridge = (cartridge, notes) => request('/cartridges', { method: 'POST', body: { cartridge, notes } })
  .then((r) => r.cartridge);

/** Copies a cartridge you can see (yours or shared) into your library. */
export const copyCartridge = (id, name) => request('/cartridges', { method: 'POST', body: { copyOf: id, name } })
  .then((r) => r.cartridge);

/** Saves an edited cartridge; `version` is the one you loaded (409 if stale). */
export const saveCartridge = (id, { version, cartridge, notes }) => request(`/cartridges/${enc(id)}`, {
  method: 'PUT',
  body: { version, cartridge, notes },
}).then((r) => r.cartridge);

/** Shares with one of your squadrons, or stops sharing with null. */
export const shareCartridge = (id, squadronId) => request(`/cartridges/${enc(id)}/share`, {
  method: 'PUT',
  body: { squadronId },
}).then((r) => r.cartridge);

export const deleteCartridge = (id) => request(`/cartridges/${enc(id)}`, { method: 'DELETE' });

/** Direct link that downloads the stored .dtc (session cookie auth). */
export const cartridgeDownloadUrl = (id) => `${API_BASE}/dtc/cartridges/${enc(id)}/download`;

// ---------------------------------------------------------------- local ---

const defaultsLoaders = import.meta.glob(['@shared/dtc/defaults/*.json', '!**/catalogs.json'], { import: 'default' });
const defaultsCache = new Map();

/** DCS default payload for an aircraft id ('fa-18c', 'f-16c', 'ah-64d', 'f-14bu'). */
export async function loadDtcDefaults(aircraftId) {
  if (!defaultsCache.has(aircraftId)) {
    const key = Object.keys(defaultsLoaders).find((k) => k.endsWith(`/defaults/${aircraftId}.json`));
    if (!key) throw new Error(`No DTC defaults for ${aircraftId}`);
    defaultsCache.set(aircraftId, defaultsLoaders[key]());
  }
  return defaultsCache.get(aircraftId);
}

/** Reads a .dtc picked by the user. @returns {Promise<{aircraftId, cartridge}>} */
export async function readDtcFile(file) {
  const text = await file.text();
  return parseCartridge(text);
}

/** Saves a cartridge to disk as <name>.dtc, formatted like DCS writes it. */
export function downloadDtcFile(cartridge) {
  const blob = new Blob([serializeCartridge(cartridge)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = cartridgeFileName(cartridge);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
