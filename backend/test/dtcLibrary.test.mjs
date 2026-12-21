import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, test } from 'node:test';
import zlib from 'node:zlib';
import { createDtcLibrary, MAX_CARTRIDGES_PER_USER } from '../src/services/dtcLibrary.js';
import { addMapItem, parseCartridge } from '../../shared/dtc/index.js';

const sampleF18 = zlib.gunzipSync(
  fs.readFileSync(new URL('../../shared/dtc/test/fixtures/schema_f18.dtc.gz', import.meta.url)),
).toString('utf8');

const ALICE = { id: '1001', globalName: 'Alice' };
const BOB = { id: '1002', globalName: 'Bob' };
const CAROL = { id: '1003', globalName: 'Carol' };
const squadrons = {
  [ALICE.id]: [{ id: 'sq-vfa', name: 'VFA-1' }],
  [BOB.id]: [{ id: 'sq-vfa', name: 'VFA-1' }],
  [CAROL.id]: [{ id: 'sq-other', name: 'Other' }],
};

let lib;
beforeEach(() => {
  lib = createDtcLibrary({ db: new DatabaseSync(':memory:'), getSquadronsForUser: (id) => squadrons[id] || [] });
});

const statusOf = (fn) => {
  try {
    fn();
  } catch (error) {
    return error.status;
  }
  return 200;
};

test('create from scratch gives the DCS defaults for each aircraft', () => {
  for (const { id, dcsType } of lib.aircraft()) {
    const c = lib.create(ALICE, { aircraft: id, name: `New ${id}` });
    assert.equal(c.cartridge.type, dcsType);
    assert.equal(c.cartridge.name, `New ${id}`);
    assert.equal(c.terrain, 'Syria');
    assert.equal(c.version, 1);
    assert.equal(c.isOwner, true);
  }
  assert.equal(lib.list(ALICE.id).own.length, 4);
});

test('an uploaded DCS file is stored and downloaded unchanged', () => {
  const c = lib.create(ALICE, { cartridge: JSON.parse(sampleF18) });
  assert.equal(c.aircraft, 'fa-18c');
  assert.equal(c.name, 'schema_f18');
  const { fileName, body } = lib.download(c.id, ALICE.id);
  assert.equal(fileName, 'schema_f18.dtc');
  assert.deepEqual(JSON.parse(body), JSON.parse(sampleF18));
});

test('invalid uploads are rejected with 400', () => {
  assert.equal(statusOf(() => lib.create(ALICE, { cartridge: { foo: 1 } })), 400);
  assert.equal(statusOf(() => lib.create(ALICE, { cartridge: { name: 'x', type: 'MiG-29', data: {} } })), 400);
  assert.equal(statusOf(() => lib.create(ALICE, { aircraft: 'b-52' })), 400);
  assert.equal(statusOf(() => lib.create(ALICE, { aircraft: 'f-16c', name: 'a:b' })), 400);
  const other = JSON.parse(sampleF18);
  other.data.terrain = 'Caucasus';
  other.data.WYPT.terrain = 'Caucasus';
  assert.equal(statusOf(() => lib.create(ALICE, { cartridge: other })), 400);
});

test('update needs the current version (optimistic locking)', () => {
  const c = lib.create(ALICE, { aircraft: 'f-16c', name: 'CAP' });
  const { cartridge: edited } = addMapItem('f-16c', c.cartridge, { layer: 'NAV_PTS', collection: 'MPD' }, { lat: 35, lon: 36 });
  const saved = lib.update(c.id, ALICE.id, { version: 1, cartridge: edited, notes: 'north CAP' });
  assert.equal(saved.version, 2);
  assert.equal(saved.notes, 'north CAP');
  assert.equal(saved.cartridge.data.MPD.NAV_PTS.length, 1);
  assert.equal(statusOf(() => lib.update(c.id, ALICE.id, { version: 1, cartridge: edited })), 409);
});

test('a cartridge cannot change aircraft on update', () => {
  const c = lib.create(ALICE, { aircraft: 'f-16c' });
  const f18 = parseCartridge(sampleF18).cartridge;
  assert.equal(statusOf(() => lib.update(c.id, ALICE.id, { version: 1, cartridge: f18 })), 400);
});

test('private cartridges are invisible to others (404, not 403)', () => {
  const c = lib.create(ALICE, { aircraft: 'ah-64d' });
  assert.equal(statusOf(() => lib.get(c.id, BOB.id)), 404);
  assert.equal(statusOf(() => lib.download(c.id, BOB.id)), 404);
  assert.equal(statusOf(() => lib.remove(c.id, BOB.id)), 404);
  assert.equal(lib.list(BOB.id).shared.length, 0);
});

test('sharing with a squadron: members read, only the owner writes', () => {
  const c = lib.create(ALICE, { aircraft: 'fa-18c', name: 'Strike' });
  assert.equal(statusOf(() => lib.share(c.id, ALICE.id, 'sq-other')), 403);
  lib.share(c.id, ALICE.id, 'sq-vfa');

  const bobList = lib.list(BOB.id);
  assert.equal(bobList.shared.length, 1);
  assert.equal(bobList.shared[0].isOwner, false);
  assert.equal(lib.get(c.id, BOB.id).cartridge.name, 'Strike');
  assert.equal(statusOf(() => lib.update(c.id, BOB.id, { version: 1, notes: 'x' })), 403);
  assert.equal(statusOf(() => lib.share(c.id, BOB.id, null)), 403);
  assert.equal(statusOf(() => lib.get(c.id, CAROL.id)), 404);

  // Bob can copy it into his own library.
  const copy = lib.create(BOB, { copyOf: c.id });
  assert.equal(copy.cartridge.name, 'Strike copy');
  assert.equal(copy.isOwner, true);

  lib.share(c.id, ALICE.id, null);
  assert.equal(lib.list(BOB.id).shared.length, 0);
});

test('owner can delete', () => {
  const c = lib.create(ALICE, { aircraft: 'f-14bu' });
  lib.remove(c.id, ALICE.id);
  assert.equal(statusOf(() => lib.get(c.id, ALICE.id)), 404);
});

test('per-user quota', () => {
  for (let i = 0; i < MAX_CARTRIDGES_PER_USER; i += 1) lib.create(ALICE, { aircraft: 'f-14bu', name: `c${i}` });
  assert.equal(statusOf(() => lib.create(ALICE, { aircraft: 'f-14bu' })), 409);
  assert.equal(statusOf(() => lib.create(BOB, { aircraft: 'f-14bu' })), 200);
});

test('cartridges missing pages from an older DCS build are completed on import', () => {
  const old = JSON.parse(sampleF18);
  delete old.data.HARM;
  const c = lib.create(ALICE, { cartridge: old });
  assert.ok(c.cartridge.data.HARM);
});
