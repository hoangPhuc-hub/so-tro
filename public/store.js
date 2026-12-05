import { emptyState } from './ledger.js';

const KEY = 'sotro-v1';
const CORRUPT_KEY = 'sotro-v1-corrupt';

function defaultStorage() {
  return globalThis.localStorage;
}

function validState(value) {
  return Boolean(value && typeof value === 'object' && value.version === 1 &&
    value.settings && typeof value.settings === 'object' &&
    Array.isArray(value.rooms) && Array.isArray(value.invoices));
}

export function load(storage = defaultStorage()) {
  let raw = null;
  try {
    raw = storage.getItem(KEY);
  } catch {
    return emptyState();
  }
  if (raw === null || raw === undefined) return emptyState();
  try {
    const state = JSON.parse(raw);
    if (validState(state)) return state;
  } catch {}
  try {
    storage.setItem(CORRUPT_KEY, raw);
  } catch {}
  return emptyState();
}

export function save(state, storage = defaultStorage()) {
  storage.setItem(KEY, JSON.stringify(state));
}

export function exportBackup(state) {
  return JSON.stringify({
    app: 'sotro',
    version: 1,
    exportedAt: new Date().toISOString(),
    state
  }, null, 2);
}

export function importBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Tệp sao lưu không đọc được.');
  }
  if (!data || data.app !== 'sotro') throw new Error('Đây không phải tệp sao lưu của Sổ Trọ.');
  if (data.version !== 1) throw new Error('Tệp sao lưu thuộc phiên bản khác, chưa hỗ trợ.');
  if (!validState(data.state)) throw new Error('Dữ liệu trong tệp sao lưu không hợp lệ.');
  return data.state;
}
