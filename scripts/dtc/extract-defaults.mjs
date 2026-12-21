#!/usr/bin/env node
/**
 * Regenerates shared/dtc/defaults/*.json from a local DCS World install.
 *
 * Each aircraft's DTC descriptor is run by DCS's own Lua (bin/luae.exe) through
 * extract-defaults.lua, which calls init() + returnData() like the Mission Editor
 * does for a brand new cartridge. Re-run after a DCS update changes the DTC pages.
 *
 *   node scripts/dtc/extract-defaults.mjs ["C:/Program Files/Eagle Dynamics/DCS World"]
 *
 * The DCS path can also come from DCS_INSTALL_PATH.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const outDir = path.join(repoRoot, 'shared/dtc/defaults');

const dcsRoot = path.resolve(
  process.argv[2]
  || process.env.DCS_INSTALL_PATH
  || 'C:/Program Files/Eagle Dynamics/DCS World',
);

// Keys match AIRCRAFT ids in shared/dtc/aircraft.js.
const DESCRIPTORS = {
  'fa-18c': 'CoreMods/aircraft/FA-18C/DTC/FA-18C_hornet_DTC.lua',
  'f-16c': 'CoreMods/aircraft/F-16C/DTC/F-16C_50_DTC.lua',
  'ah-64d': 'CoreMods/aircraft/AH-64D/DTC/AH-64D_BLK_II_DTC.lua',
  'f-14bu': 'CoreMods/aircraft/F14/DTC/F-14BU_DTC.lua',
};

function readDcsVersion() {
  try {
    const cfg = fs.readFileSync(path.join(dcsRoot, 'autoupdate.cfg'), 'utf8');
    return cfg.match(/"version"\s*:\s*"([^"]+)"/)?.[1] || 'unknown';
  } catch {
    return 'unknown';
  }
}

const luae = path.join(dcsRoot, 'bin/luae.exe');
if (!fs.existsSync(luae)) {
  console.error(`DCS Lua not found: ${luae}`);
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });
const dcsVersion = readDcsVersion();
const harness = path.join(__dirname, 'extract-defaults.lua');

for (const [id, descriptor] of Object.entries(DESCRIPTORS)) {
  const raw = execFileSync(luae, [harness, descriptor, 'Syria'], {
    cwd: dcsRoot,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const cartridge = JSON.parse(raw);
  const out = { dcsVersion, type: cartridge.type, data: cartridge.data };
  const file = path.join(outDir, `${id}.json`);
  fs.writeFileSync(file, `${JSON.stringify(out)}\n`);
  console.log(`${id}: ${cartridge.type} -> ${path.relative(repoRoot, file)} (${fs.statSync(file).size} bytes)`);
}
// Threat presets offered by the DTC pages (name, default label, range in metres).
const CATALOGS = {
  f16ThreatPoints: ['CoreMods/aircraft/F-16C/DTC/MPD/THREAT_PTS_defs.lua', 'THREAT_PTS_defs'],
  f18MezThreats: ['CoreMods/aircraft/FA-18C/DTC/SA/MEZ_THRTS_defs.lua', 'MEZ_THRTS_defs'],
};

const catalogs = { dcsVersion };
for (const [key, [file, globalName]] of Object.entries(CATALOGS)) {
  const raw = execFileSync(luae, [harness, '--table', file, globalName], {
    cwd: dcsRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  catalogs[key] = JSON.parse(raw);
}
const catalogFile = path.join(outDir, 'catalogs.json');
fs.writeFileSync(catalogFile, `${JSON.stringify(catalogs, null, 1)}\n`);
console.log(`catalogs -> ${path.relative(repoRoot, catalogFile)}`);
console.log(`DCS ${dcsVersion}`);
