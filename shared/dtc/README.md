# DTC editor engine

Reads, creates and edits DCS data cartridges (`.dtc`) for the F/A-18C, F-16C,
AH-64D and F-14B(U). It is plain ESM with no dependencies and is shared by the
backend (`backend/src/services/dtcLibrary.js`) and the frontend (`@shared/dtc`).

| File | Purpose |
|---|---|
| `projection.js` | DCS x/y metres to WGS84 and back (per theater; Syria only for now) |
| `aircraft.js` | Aircraft registry and map layers: structures, limits, numbering |
| `model.js` | Create, parse, serialize, GeoJSON export and map edits |
| `defaults/*.json` | New-cartridge payloads and threat catalogs extracted from DCS |

## Rules the engine follows

- **Edits work on a copy and preserve unknown fields.** A file saved by DCS goes
  through parse and serialize unchanged.
- **New objects are built like the DCS DTC pages build them**, with the same
  fields, ids, numbering and limits.
- **Sparse collections stay arrays with `null` holes.** This applies to F/A-18
  corridors and FAOR/FLOT, and it is what DCS writes: DCS does not read back
  numeric keys written as an object.
- **Editing a page sets its `mirror_*` flag to `false`.** In the DCS UI that box
  is labelled "Do not upload tab data", and DCS saves it `false` on every page
  that holds data.
- **New objects get elevation `alt` = 0 unless the caller passes one.** DCS
  recomputes F-16 threat elevation from the terrain itself.

## After a DCS update

Run these with DCS installed. The DCS path is the first argument, or set it in
`DCS_INSTALL_PATH`.

```
npm run dtc:extract-defaults   # regenerate defaults/*.json from CoreMods/aircraft/*/DTC
npm run dtc:check-dcs          # load engine-made cartridges through DCS's own setData()
npm test
```

Both scripts run the game's DTC Lua descriptors with DCS's own Lua
(`bin/luae.exe`) through `scripts/dtc/extract-defaults.lua`.

## Tests

The test fixtures are:

- `test/fixtures/schema_*.dtc.gz`: cartridges saved by DCS 2.9.34 (Syria),
  one per aircraft.
- `syria-beacons.json`: beacon positions from the Syria terrain, used to check
  the projection to within 0.1 m.
