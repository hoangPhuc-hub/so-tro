import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, seedDemo } from '../public/ledger.js';
import { load, save, exportBackup, importBackup } from '../public/store.js';

function memStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: k => map.has(k) ? map.get(k) : null,
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k),
    map
  };
}

test('load returns empty state when absent', () => {
  const s = load(memStorage());
  assert.deepEqual(s, emptyState());
});

test('save/load round trip', () => {
  const storage = memStorage();
  const state = emptyState();
  seedDemo(state, new Date('2026-12-10T03:00:00Z'));
  save(state, storage);
  const back = load(storage);
  assert.deepEqual(back, state);
});

test('corrupt data preserved, load falls back', () => {
  const storage = memStorage({'sotro-v1': '{not json'});
  const s = load(storage);
  assert.deepEqual(s, emptyState());
  assert.equal(storage.getItem('sotro-v1-corrupt'), '{not json');
});

test('corrupt shape also preserved', () => {
  const storage = memStorage({'sotro-v1': '{"foo":1}'});
  assert.deepEqual(load(storage), emptyState());
  assert.equal(storage.getItem('sotro-v1-corrupt'), '{"foo":1}');
});

test('export/import backup round trip', () => {
  const state = emptyState();
  seedDemo(state, new Date('2026-12-10T03:00:00Z'));
  const text = exportBackup(state);
  const back = importBackup(text);
  assert.deepEqual(back, state);
});

test('importBackup rejects bad backups', () => {
  assert.throws(() => importBackup('not json'), /đọc được/);
  assert.throws(() => importBackup('{"app":"other","version":1,"state":{}}'), /Sổ Trọ/);
  assert.throws(() => importBackup('{"app":"sotro","version":2,"state":{}}'), /phiên bản/);
  assert.throws(() => importBackup('{"app":"sotro","version":1,"state":{"x":1}}'), /không hợp lệ/);
});
