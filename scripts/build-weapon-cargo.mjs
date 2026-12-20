/**
 * Builds backend/src/config/weaponCargo.json (weight + volume of each warehouse item) from PesiArmiDCS.lua.
 * Used by the HIDC AI airlift (services/hidcAirLift.js) to cap the load of each aircraft.
 *
 *   node scripts/build-weapon-cargo.mjs "C:\path\PesiArmiDCS_con_m3.lua"
 *
 * Reads the PESI_ARMI_DCS lines: ["weapons.x.y"] = { kg = 12.3, m3 = 0.45, },  (m3 optional)
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const source = process.argv[2];
if (!source) {
  console.error('Uso: node scripts/build-weapon-cargo.mjs <PesiArmiDCS.lua>');
  process.exit(1);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = path.join(root, 'backend', 'src', 'config', 'weaponCargo.json');

const LINE = /^\s*\["([^"]+)"\]\s*=\s*\{([^}]*)\}/;
const items = {};
let withVolume = 0;
for (const line of fs.readFileSync(source, 'utf8').split(/\r?\n/)) {
  const match = LINE.exec(line);
  if (!match || !match[1].startsWith('weapons.')) continue;
  const kg = Number(/kg\s*=\s*([\d.]+)/.exec(match[2])?.[1]);
  const m3 = Number(/m3\s*=\s*([\d.]+)/.exec(match[2])?.[1]);
  if (!Number.isFinite(kg)) continue;
  const entry = { kg };
  if (Number.isFinite(m3)) {
    entry.m3 = m3;
    withVolume += 1;
  }
  items[match[1]] = entry;
}

const output = {
  source: path.basename(source),
  generatedAt: new Date().toISOString().slice(0, 10),
  note: 'kg dal database armi DCS; m3 dal Cargo Manager del C-130J (assente per munizioni dei cannoni, pod, serbatoi...).',
  items,
};
fs.writeFileSync(target, `${JSON.stringify(output, null, 0).replace(/\},"/g, '},\n"')}\n`);
console.log(`${Object.keys(items).length} voci (${withVolume} con volume) -> ${path.relative(root, target)}`);
