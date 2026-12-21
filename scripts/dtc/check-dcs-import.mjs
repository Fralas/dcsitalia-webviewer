#!/usr/bin/env node
/**
 * Compatibility check against a local DCS install.
 *
 * For every aircraft it builds a cartridge with the editor engine (one object on
 * every map layer), then loads it through the aircraft's own DTC descriptor
 * (setData -> returnData, what DCS runs when you open a cartridge) and reports
 * every value DCS drops or changes. No output beyond "OK" means DCS reads our
 * files exactly as we wrote them.
 *
 *   node scripts/dtc/check-dcs-import.mjs ["C:/Program Files/Eagle Dynamics/DCS World"]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AIRCRAFT_IDS, addMapItem, addVertex, createCartridge, describeLayers, getLayer, serializeCartridge,
} from '../../shared/dtc/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const dcsRoot = path.resolve(process.argv[2] || process.env.DCS_INSTALL_PATH || 'C:/Program Files/Eagle Dynamics/DCS World');
const luae = path.join(dcsRoot, 'bin/luae.exe');
const harness = path.join(__dirname, 'extract-defaults.lua');

const DESCRIPTORS = {
  'fa-18c': 'CoreMods/aircraft/FA-18C/DTC/FA-18C_hornet_DTC.lua',
  'f-16c': 'CoreMods/aircraft/F-16C/DTC/F-16C_50_DTC.lua',
  'ah-64d': 'CoreMods/aircraft/AH-64D/DTC/AH-64D_BLK_II_DTC.lua',
  'f-14bu': 'CoreMods/aircraft/F14/DTC/F-14BU_DTC.lua',
};

const P = [
  { lat: 35.40, lon: 35.95, alt: 40 },
  { lat: 35.55, lon: 36.30, alt: 300 },
  { lat: 35.20, lon: 36.45, alt: 500 },
];

function populate(id) {
  const defaults = JSON.parse(fs.readFileSync(path.join(repoRoot, `shared/dtc/defaults/${id}.json`), 'utf8'));
  let c = createCartridge(id, defaults, { name: `CHECK ${id}` });
  for (const layer of describeLayers(id, c)) {
    for (const col of layer.collections) {
      const ref = { layer: layer.id, collection: col.key };
      const res = addMapItem(id, c, ref, P[0], { corner: P[1] });
      c = res.cartridge;
      if (getLayer(id, layer.id).createVertex) {
        c = addVertex(id, c, { ...ref, index: res.index }, P[2]).cartridge;
      }
      if (!getLayer(id, layer.id).vertices) {
        c = addMapItem(id, c, ref, P[1]).cartridge;
      }
    }
  }
  return c;
}

// Fields DCS recomputes itself when it loads a cartridge, whatever the file says:
// threat elevation comes from its terrain (stubbed to 0 here), AH-64 area/zone
// label positions are generated for display (its own editor saves them empty).
const RECOMPUTED_BY_DCS = [
  /^data\.MPD\.THREAT_PTS\.\d+\.elev$/,
  /\.caption_pos\.\d+$/,
];

function diff(a, b, p, out) {
  if (RECOMPUTED_BY_DCS.some((re) => re.test(p))) return;
  const ta = Array.isArray(a) ? 'array' : typeof a;
  const tb = Array.isArray(b) ? 'array' : typeof b;
  if (a === null && b === undefined) return;
  // DCS JSON.lua writes an empty table as [] whatever it held.
  if ((ta === 'object' && tb === 'array' && b.length === 0 && Object.keys(a).length === 0)
    || (tb === 'object' && ta === 'array' && a.length === 0 && Object.keys(b).length === 0)) return;
  if (ta !== tb) { out.push(`${p}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`); return; }
  if (ta === 'number') {
    if (Math.abs(a - b) > 1e-6 * Math.max(1, Math.abs(a))) out.push(`${p}: ${a} -> ${b}`);
    return;
  }
  if (ta === 'array' || (ta === 'object' && a)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    keys.forEach((k) => diff(a[k], b[k], `${p}.${k}`, out));
    return;
  }
  if (a !== b) out.push(`${p}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`);
}

if (!fs.existsSync(luae)) {
  console.error(`DCS Lua not found: ${luae}`);
  process.exit(1);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dtc-check-'));
let failed = false;
for (const id of AIRCRAFT_IDS) {
  const cartridge = populate(id);
  const file = path.join(tmp, `${id}.dtc`);
  fs.writeFileSync(file, serializeCartridge(cartridge));
  const raw = execFileSync(luae, [harness, '--import', DESCRIPTORS[id], file], {
    cwd: dcsRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'inherit'],
  });
  const loaded = JSON.parse(raw);
  const out = [];
  diff(JSON.parse(serializeCartridge(cartridge)).data, loaded.data, 'data', out);
  if (out.length) {
    failed = true;
    console.log(`${id}: ${out.length} differences`);
    out.slice(0, 60).forEach((line) => console.log(`  ${line}`));
  } else {
    console.log(`${id}: OK`);
  }
}
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
