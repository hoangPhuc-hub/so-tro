import * as L from './ledger.js';
import * as S from './store.js';
import { banks } from './banks.js';
import { renderSlip, slipFileName } from './receipt.js';
import { readMeter } from './ocr.js';

const view = document.getElementById('view');
const demoBanner = document.getElementById('demo-banner');
const monthChip = document.getElementById('month-chip');
const fmt = new Intl.NumberFormat('vi-VN');
const fmt3 = new Intl.NumberFormat('vi-VN', {maximumFractionDigits: 3});
const money = v => fmt.format(v) + ' đ';
const idx = v => fmt3.format(v);
const today = () => L.vnDate(new Date());
const currentMonth = () => L.monthKey(new Date());
// Bỏ dấu tiếng Việt để tìm kiếm/đối chiếu không cần gõ đúng dấu.
const fold = s => String(s ?? '').normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/đ/g, 'd').replace(/Đ/g, 'D');
const cloneState = s => {
  try { return structuredClone(s); }
  catch { return JSON.parse(JSON.stringify(s)); }
};

let state = S.load();
try { navigator.storage?.persist?.(); } catch {}

let filter = 'all';
let query = '';
let debtsMonth = currentMonth();
let slipBlob = null;
let reminderBlob = null;
let receiptBlob = null;
let lastBatch = null;
let lastBatchInvoiceId = null;
let photoURL = null;
let objectURLs = [];
let renderToken = 0;
let ledgerDlg = null;
let pendingLedgerSheet = null;
let lastRouteKey = null;

const STATUS = {
  vacant: 'Trống', pending: 'Chưa ghi điện', overdue: 'Quá hạn',
  unpaid: 'Chưa thu', paid: 'Đã thu'
};

const svg = p => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const ICONS = {
  home: svg`<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9 21v-6h6v6"/>`,
  wallet: svg`<path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a2 2 0 0 0 0 4h4v-4Z"/>`,
  gear: svg`<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>`,
  camera: svg`<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>`,
  share: svg`<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/>`,
  cash: svg`<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>`,
  bell: svg`<path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>`,
  check: svg`<polyline points="20 6 9 17 4 12"/>`,
  alert: svg`<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>`,
  user: svg`<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>`,
  bolt: svg`<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>`,
  chevLeft: svg`<polyline points="15 18 9 12 15 6"/>`,
  chevRight: svg`<polyline points="9 18 15 12 9 6"/>`,
  plus: svg`<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>`,
  download: svg`<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>`,
  upload: svg`<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>`,
  trash: svg`<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>`,
  search: svg`<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>`,
  key: svg`<path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/>`,
  eye: svg`<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>`,
  fileText: svg`<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>`
};

function icon(name, cls = 'sm') {
  const s = document.createElement('span');
  s.className = 'ic ' + cls;
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONS[name];
  return s;
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function btn(label, cls, fn, iconName) {
  const b = el('button', 'btn ' + cls);
  b.type = 'button';
  if (iconName) b.append(icon(iconName, label ? 'sm' : ''));
  if (label !== null) b.append(document.createTextNode(label));
  if (fn) b.addEventListener('click', fn);
  return b;
}

function field(labelText, input) {
  const label = el('label', 'field');
  label.textContent = labelText;
  label.append(input);
  return label;
}

function numInput(value, step) {
  const i = document.createElement('input');
  i.type = 'number';
  i.inputMode = 'numeric';
  i.min = '0';
  if (step) i.step = step;
  i.value = String(value);
  return i;
}

function textInput(value, attrs = {}) {
  const i = document.createElement('input');
  i.type = 'text';
  i.value = value ?? '';
  Object.assign(i, attrs);
  return i;
}

function intOf(input) {
  return Number(String(input.value).replace(/[^\d]/g, ''));
}

function persist() { S.save(state); }

function route() {
  const hash = location.hash.replace(/^#\/?/, '');
  const [path, qs] = hash.split('?');
  const seg = path.split('/').filter(Boolean);
  return {seg, params: new URLSearchParams(qs ?? '')};
}

function go(hash) { location.hash = hash; }

function ddmmyyyy(d) {
  const [y, m, dd] = d.split('-');
  return `${dd}/${m}/${y}`;
}

function shortMoney(v) {
  if (!v) return '0';
  if (v >= 1e6) return (v / 1e6).toFixed(1).replace('.', ',').replace(',0', '') + 'tr';
  if (v >= 1e3) return Math.round(v / 1e3) + 'k';
  return String(v);
}

function toast(message, kind = 'info') {
  const t = el('div', 'toast ' + kind, message);
  t.setAttribute('role', 'status');
  document.getElementById('toast-root').append(t);
  setTimeout(() => { t.classList.add('hide'); setTimeout(() => t.remove(), 300); }, 3500);
}

function dialog(title, nodes, buttons = []) {
  const d = document.createElement('dialog');
  d.append(el('h2', null, title));
  for (const n of nodes) d.append(n);
  const row = el('div', 'btn-row');
  for (const b of buttons) row.append(b);
  if (buttons.length) d.append(row);
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}

function confirmSheet({title, message, okLabel = 'Đồng ý', danger = false}) {
  return new Promise(resolve => {
    const cancel = btn('Huỷ bỏ', 'ghost');
    const ok = btn(okLabel, danger ? 'danger' : 'primary');
    const d = dialog(title, [el('p', 'sheet-msg', message)], [cancel, ok]);
    const done = v => { d.close(); resolve(v); };
    cancel.addEventListener('click', () => done(false));
    ok.addEventListener('click', () => done(true));
    d.addEventListener('cancel', e => { e.preventDefault(); done(false); });
  });
}

function downloadBlob(blob, filename, hint, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  if (hint && text) { hint.textContent = text; hint.hidden = false; }
}

function shareBlob(blob, filename, hint, text = 'Đã lưu ảnh phiếu, mở Zalo để gửi') {
  const file = new File([blob], filename, {type: blob.type || 'application/octet-stream'});
  if (navigator.canShare && navigator.canShare({files: [file]})) {
    navigator.share({files: [file]}).catch(e => {
      if (e?.name !== 'AbortError') downloadBlob(blob, filename, hint, text);
    });
    return;
  }
  downloadBlob(blob, filename, hint, text);
}

function roomOf(id) { return state.rooms.find(r => r.id === id); }
function invoiceOf(id) { return state.invoices.find(i => i.id === id); }

function pill(status) {
  return el('span', 'pill s-' + status, STATUS[status]);
}

function cardHead(iconName, title, helper) {
  const head = el('div', 'card-head');
  const badge = el('span', 'ic-badge');
  badge.innerHTML = ICONS[iconName];
  const txt = el('div');
  txt.append(el('h2', null, title));
  if (helper) txt.append(el('div', 'helper', helper));
  head.append(badge, txt);
  return head;
}

// ---------- views ----------

function renderFirstRun() {
  const wrap = el('div', 'setup-wrap');

  // Panel chào mừng: nền petrol đậm + tranh dãy nhà, illustration phủ nửa dưới.
  const art = el('div', 'setup-art');
  const copy = el('div', 'setup-copy');
  copy.append(el('h1', null, 'Sổ trọ của bạn'),
    el('p', null, 'Từ chỉ số điện đến biên nhận tiền mặt.'));
  art.append(copy);
  const scene = el('img', 'setup-img');
  scene.src = './day-phong.svg';
  scene.alt = '';
  scene.setAttribute('aria-hidden', 'true');
  art.append(scene);
  wrap.append(art);

  const sheet = el('section', 'card setup-form');
  sheet.append(el('h2', null, 'Thiết lập dãy phòng'),
    el('p', 'sub', 'Nhập số phòng và đơn giá mặc định. Có thể sửa từng phòng sau.'));
  const count = numInput(25);
  const prefix = textInput('P', {maxLength: 6});
  const d = state.settings.defaults;
  const rent = numInput(d.rent), rate = numInput(d.electricityRate, '0.01'),
    water = numInput(d.water), wifi = numInput(d.wifi), trash = numInput(d.trash);
  const top = el('div', 'grid-2');
  top.append(field('Số phòng (1–200)', count), field('Tiền tố mã phòng', prefix));
  sheet.append(top);
  const grid = el('div', 'grid-2');
  grid.append(field('Tiền phòng', rent), field('Giá điện /số', rate),
    field('Nước', water), field('Wi-Fi', wifi), field('Rác', trash));
  sheet.append(grid);
  const err = el('p', 'feedback error');
  err.hidden = true;
  const create = btn('Tạo phòng', 'primary block', () => {
    const n = intOf(count);
    const p = prefix.value.trim() || 'P';
    if (n < 1 || n > 200) { err.textContent = 'Số phòng phải từ 1 đến 200.'; err.hidden = false; return; }
    Object.assign(state.settings.defaults, {
      rent: intOf(rent), electricityRate: Number(rate.value) || d.electricityRate,
      water: intOf(water), wifi: intOf(wifi), trash: intOf(trash)
    });
    for (let i = 1; i <= n; i++) L.addRoom(state, {code: p + i, baseline: 0}, new Date());
    persist();
    render();
  });
  const demo = btn('Xem thử với dữ liệu mẫu', 'secondary block', () => {
    L.seedDemo(state, new Date());
    persist();
    render();
  });
  demo.style.marginTop = '10px';
  sheet.append(create, demo, err);
  wrap.append(sheet);
  view.append(wrap);
}

function renderHome(m, t) {
  if (!state.rooms.length) return renderFirstRun();
  const sum = L.monthSummary(state, m, t);

  // Bảng cân đối: nợ toàn kỳ + tách tiền mặt/chuyển khoản trong tháng.
  const hero = el('section', 'hero2');
  const copy = el('div', 'hero-copy');
  copy.append(el('div', 'lbl', 'Còn phải thu các kỳ'));
  copy.append(el('div', 'amt', money(sum.outstanding)));
  const art = el('div', 'hero-art');
  const scene = el('img');
  scene.src = './day-phong.svg';
  scene.alt = '';
  scene.setAttribute('aria-hidden', 'true');
  art.append(scene);
  const facts = el('div', 'hero-facts');
  for (const [iconName, lbl, val] of [
    ['cash', 'Thu tiền mặt', sum.cash],
    ['wallet', 'Thu chuyển khoản', sum.transfer]
  ]) {
    const f = el('div', 'hero-fact');
    const badge = el('span', 'ic-badge');
    badge.innerHTML = ICONS[iconName];
    const txt = el('div');
    txt.append(el('div', 'hf-lbl', lbl), el('div', 'hf-val', money(val)));
    f.append(badge, txt);
    facts.append(f);
  }
  hero.append(copy, art, facts);
  view.append(hero);

  const statuses = state.rooms.map(r => L.roomStatus(state, r, m, t));
  const occupied = state.rooms.filter(r => r.tenant).length;
  const counts = {
    all: state.rooms.length,
    pending: statuses.filter(s => s === 'pending').length,
    unpaid: state.rooms.filter(r => L.roomOutstanding(state, r.id) > 0).length,
    paid: statuses.filter(s => s === 'paid').length,
    overdue: statuses.filter(s => s === 'overdue').length,
    vacant: statuses.filter(s => s === 'vacant').length
  };

  const head = el('div', 'rooms-head');
  const headLeft = el('div');
  headLeft.append(el('h2', null, 'Danh sách phòng'),
    el('span', 'rooms-count', `${occupied}/${state.rooms.length} phòng đang ở`));
  head.append(headLeft);

  const box = el('div', 'searchbox rooms-search');
  box.append(icon('search'));
  const search = document.createElement('input');
  search.type = 'search';
  search.placeholder = 'Tìm phòng hoặc tên khách';
  search.setAttribute('aria-label', 'Tìm phòng hoặc tên khách');
  search.value = query;
  box.append(search);
  head.append(box);
  view.append(head);

  const chips = el('div', 'chips');
  const defs = [['all', 'Tất cả'], ['pending', 'Chưa ghi điện'], ['unpaid', 'Chưa thu'],
    ['paid', 'Đã thu'], ['overdue', 'Quá hạn'], ['vacant', 'Trống']];
  for (const [key, label] of defs) {
    const c = el('button', 'chip', `${label} ${counts[key]}`);
    c.type = 'button';
    c.setAttribute('aria-pressed', String(filter === key));
    c.addEventListener('click', () => { filter = key; render(); });
    chips.append(c);
  }
  view.append(chips);

  const listWrap = el('div', 'rooms');
  view.append(listWrap);
  const emptyNote = el('p', 'center-note', 'Không tìm thấy phòng.');
  emptyNote.hidden = true;
  view.append(emptyNote);
  function refreshList() {
    listWrap.replaceChildren();
    const q = fold(query.trim());
    const list = state.rooms.filter(room => {
      if (q && !fold(room.code).includes(q) && !fold(room.tenant?.name).includes(q)) return false;
      if (filter === 'all') return true;
      if (filter === 'unpaid') return L.roomOutstanding(state, room.id) > 0;
      return L.roomStatus(state, room, m, t) === filter;
    });
    for (const room of list) {
      const status = L.roomStatus(state, room, m, t);
      const due = L.roomOutstanding(state, room.id);
      const card = el('button', 'room-card s-' + status);
      card.type = 'button';
      const door = el('span', 'rc-door');
      door.innerHTML = ICONS.key;
      door.append(el('b', null, room.code));
      const mid = el('span', 'rc-mid');
      mid.append(el('span', 'rc-name' + (room.tenant ? '' : ' vacant'),
        room.tenant ? room.tenant.name : 'Phòng trống'));
      mid.append(pill(status));
      const right = el('span', 'rc-right');
      if (due > 0) {
        right.append(el('span', 'rc-amt' + (status === 'overdue' ? ' overdue' : ''), money(due)));
      }
      const chev = icon('chevRight', 'sm rc-chev');
      right.append(chev);
      card.append(door, mid, right);
      card.addEventListener('click', () => go('/room/' + room.id));
      listWrap.append(card);
    }
    emptyNote.hidden = list.length > 0;
    emptyNote.textContent = q ? 'Không tìm thấy phòng phù hợp.' : 'Không có phòng trong mục này.';
  }
  search.addEventListener('input', () => {
    query = search.value;
    refreshList();
  });
  refreshList();
}

function tenantDialog(room) {
  const adding = !room.tenant;
  const name = textInput(room.tenant?.name ?? '', {placeholder: 'Họ tên', autocomplete: 'off'});
  const phone = textInput(room.tenant?.phone ?? '', {placeholder: 'Số điện thoại', inputMode: 'tel', autocomplete: 'off'});
  const nodes = [field('Họ tên', name), field('Số điện thoại', phone)];
  let reading = null;
  if (adding) {
    reading = textInput(String(L.lastIndex(state, room.id)), {inputMode: 'decimal', autocomplete: 'off'});
    nodes.push(field('Chỉ số điện lúc nhận phòng', reading));
  }
  const err = el('p', 'feedback error'); err.hidden = true;
  nodes.push(err);
  const d = dialog(adding ? 'Thêm người thuê' : 'Sửa người thuê', nodes,
    [btn('Huỷ bỏ', 'ghost'), btn('Lưu', 'primary')]);
  const [cancel, ok] = d.querySelectorAll('.btn-row .btn');
  cancel.addEventListener('click', () => d.close());
  ok.addEventListener('click', () => {
    try {
      let value = null;
      if (adding) {
        value = L.parseReading(reading.value);
        if (value === null) throw new Error('Chỉ số điện lúc nhận phòng không hợp lệ.');
      }
      L.setTenant(state, room.id, {name: name.value, phone: phone.value});
      if (adding) L.setBaseline(state, room.id, value, new Date());
      persist(); d.close(); render();
    } catch (e) { err.textContent = e.message; err.hidden = false; }
  });
}

function pricesDetails(room) {
  const det = document.createElement('details');
  det.className = 'card';
  const sum = document.createElement('summary');
  const left = el('div');
  left.append(el('h2', null, 'Đơn giá phòng này'),
    el('div', 'sub', `Phòng ${money(room.rent)} · Điện ${fmt.format(room.electricityRate)} đ/số`));
  const chev = icon('chevRight', 'sm chev');
  sum.append(left, chev);
  det.append(sum);
  const rent = numInput(room.rent), rate = numInput(room.electricityRate, '0.01'),
    water = numInput(room.water), wifi = numInput(room.wifi), trash = numInput(room.trash);
  const grid = el('div', 'grid-2');
  grid.append(field('Tiền phòng', rent), field('Giá điện /số', rate),
    field('Nước', water), field('Wi-Fi', wifi), field('Rác', trash));
  det.append(grid);
  const err = el('p', 'feedback error'); err.hidden = true;
  const row = el('div', 'btn-row');
  row.append(btn('Lưu đơn giá', 'primary', () => {
    try {
      L.updateRoom(state, room.id, {
        rent: intOf(rent), electricityRate: Number(rate.value) || 0,
        water: intOf(water), wifi: intOf(wifi), trash: intOf(trash)
      });
      persist(); render();
      toast('Đã lưu đơn giá.');
    } catch (e) { err.textContent = e.message; err.hidden = false; }
  }));
  det.append(row, err);
  return det;
}

function baselineDialog(room) {
  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'decimal';
  input.value = String(L.lastIndex(state, room.id));
  const note = el('p', 'sheet-msg', 'Dùng khi thay công tơ hoặc bắt đầu tính từ một mốc mới. Phiếu cũ hơn mốc này sẽ không còn được tính vào kỳ trước.');
  const err = el('p', 'feedback error'); err.hidden = true;
  const d = dialog('Đặt lại mốc công tơ', [note, field('Chỉ số mốc mới', input), err],
    [btn('Huỷ bỏ', 'ghost'), btn('Lưu', 'primary')]);
  const [cancel, ok] = d.querySelectorAll('.btn-row .btn');
  cancel.addEventListener('click', () => d.close());
  ok.addEventListener('click', () => {
    const v = L.parseReading(input.value);
    if (v === null) { err.textContent = 'Chỉ số không hợp lệ.'; err.hidden = false; return; }
    L.setBaseline(state, room.id, v, new Date());
    persist(); d.close(); render();
  });
}

function meterSheet(room, m) {
  const sheet = el('section', 'card');
  sheet.append(cardHead('bolt', 'Điện tháng này', `Chỉ số kỳ trước: ${idx(L.lastIndex(state, room.id))}`));

  const cap = el('label', 'capture-tile');
  const capIc = el('span', 'ic');
  capIc.innerHTML = ICONS.camera;
  cap.append(capIc, document.createTextNode('Chụp công tơ'),
    el('small', null, 'hoặc nhập số bên dưới'));
  const file = document.createElement('input');
  file.type = 'file';
  file.accept = 'image/*';
  file.setAttribute('capture', 'environment');
  cap.append(file);
  sheet.append(cap);

  const ocrStatus = el('p', 'feedback'); ocrStatus.hidden = true;
  const preview = el('img', 'photo-preview'); preview.alt = 'Ảnh công tơ để đối chiếu chỉ số'; preview.hidden = true;
  sheet.append(ocrStatus, preview);

  const prev = L.lastIndex(state, room.id);
  const reading = textInput('', {inputMode: 'decimal', autocomplete: 'off', placeholder: 'Nhập hoặc đọc từ ảnh'});
  const errEl = el('p', 'feedback error'); errEl.hidden = true;
  const dl = el('dl', 'bd');
  const totalRow = el('div', 'bd-total');
  const totalVal = el('strong', null, '—');
  totalRow.append(el('span', null, 'Tổng tiền'), totalVal);
  const issue = btn('Lập phiếu', 'primary block');
  issue.disabled = true;

  function preview2() {
    const text = reading.value;
    const r = L.parseReading(text);
    let err = '';
    if (text.trim() && r === null) err = 'Nhập chỉ số gồm tối đa 8 chữ số nguyên và 3 số lẻ.';
    else if (r !== null && r < prev) err = 'Chỉ số mới thấp hơn kỳ trước. Kiểm tra lại dãy số trên công tơ.';
    errEl.textContent = err; errEl.hidden = !err;
    dl.replaceChildren();
    if (r === null || r < prev) { totalVal.textContent = '—'; issue.disabled = true; return; }
    const usage = Math.round((r - prev) * 1000) / 1000;
    const rows = [
      ['Tiền phòng', room.rent],
      [`Điện · ${idx(usage)} số`, Math.round(usage * room.electricityRate)],
      ['Nước', room.water], ['Wi-Fi', room.wifi], ['Rác', room.trash]
    ];
    let total = 0;
    for (const [label, amount] of rows) {
      total += amount;
      const div = el('div', 'bd-row');
      div.append(el('dt', null, label), el('span', 'lead'), el('dd', null, money(amount)));
      dl.append(div);
    }
    totalVal.textContent = money(total);
    issue.disabled = false;
  }
  reading.addEventListener('input', preview2);
  issue.addEventListener('click', () => {
    const r = L.parseReading(reading.value);
    if (r === null) return;
    try {
      const inv = L.issueInvoice(state, room.id, m, r, new Date());
      persist();
      go('/invoice/' + inv.id);
    } catch (e) {
      errEl.textContent = e.message; errEl.hidden = false;
    }
  });

  file.addEventListener('change', async () => {
    const f = file.files[0];
    file.value = '';
    if (!f) return;
    if (photoURL) URL.revokeObjectURL(photoURL);
    photoURL = URL.createObjectURL(f);
    preview.src = photoURL; preview.hidden = false;
    ocrStatus.textContent = 'Đang đọc số trên ảnh…'; ocrStatus.hidden = false;
    const token = renderToken;
    const {reading: value, confidence} = await readMeter(f);
    if (token !== renderToken) return;
    if (value === null) {
      ocrStatus.textContent = confidence === 0
        ? 'Chưa mở được bộ đọc ảnh. Vẫn có thể nhập số bằng tay.'
        : 'Chưa đọc chắc số. Chụp sát dãy số hoặc nhập tay.';
      return;
    }
    ocrStatus.textContent = `Đọc được ${idx(value)} · Đối chiếu ảnh trước khi lập phiếu.`;
    if (!reading.value.trim()) { reading.value = String(value); preview2(); }
  });

  sheet.append(field('Chỉ số mới', reading), errEl, dl, totalRow, issue);
  const ghost = btn('Đặt lại mốc công tơ', 'ghost block sm', () => baselineDialog(room));
  ghost.style.marginTop = '8px';
  sheet.append(ghost);
  return sheet;
}

function renderRoom(id, m, t) {
  const room = roomOf(id);
  if (!room) { go('/'); return; }
  const status = L.roomStatus(state, room, m, t);
  const head = el('div', 'page-head');
  const back = btn(null, 'ghost back-ic', () => go('/'), 'chevLeft');
  back.setAttribute('aria-label', 'Về danh sách phòng');
  head.append(back, el('h1', null, 'Phòng ' + room.code), pill(status));
  view.append(head);

  const outstanding = L.roomOutstanding(state, room.id);
  if (outstanding > 0) {
    // Nút tắt: một chạm tới ô thu tiền, không phải mở từng phiếu.
    const latestUnpaid = state.invoices
      .filter(i => i.roomId === room.id && L.remaining(i) > 0)
      .sort((a, b) => b.month - a.month)[0];
    const actions = el('div', 'btn-row cash-actions');
    actions.append(btn('Xem cho khách', 'secondary', () => guestSheet(latestUnpaid), 'eye'),
      btn('Thu tiền mặt', 'primary', () => collectDialog(room, latestUnpaid.id, {fromRoom: true}), 'cash'));
    view.append(actions);
    const n = el('div', 'notice ' + (status === 'overdue' ? 'danger' : 'warn'));
    n.append(icon('alert'), el('span', null, `Phòng còn nợ ${money(outstanding)}.`));
    view.append(n);
  }

  const tenant = el('section', 'card');
  tenant.append(cardHead('user', 'Người thuê'));
  if (room.tenant) {
    tenant.append(el('p', null, room.tenant.name));
    if (room.tenant.phone) tenant.append(el('p', 'muted-t', room.tenant.phone));
    const row = el('div', 'btn-row');
    row.append(btn('Sửa người thuê', 'secondary', () => tenantDialog(room)));
    row.append(btn('Trả phòng', 'danger', async () => {
      if (L.roomOutstanding(state, room.id) > 0) {
        toast(`Phòng còn nợ ${money(L.roomOutstanding(state, room.id))}. Thu hết nợ trước khi trả phòng.`, 'error');
        return;
      }
      if (await confirmSheet({title: 'Trả phòng', message: `Trả phòng ${room.code}? Người thuê sẽ bị xoá khỏi phòng.`, okLabel: 'Trả phòng', danger: true})) {
        L.setTenant(state, room.id, null);
        persist(); render();
      }
    }));
    tenant.append(row);
  } else {
    tenant.append(el('p', 'muted-t', 'Chưa có người thuê.'));
    const row = el('div', 'btn-row');
    row.append(btn('Thêm người thuê', 'primary', () => tenantDialog(room), 'plus'));
    tenant.append(row);
  }
  view.append(tenant);

  if (room.tenant) view.append(meterSheet(room, m));
  view.append(pricesDetails(room));

  const history = el('section', 'card');
  history.append(cardHead('cash', 'Phiếu đã lập'));
  const list = el('div', 'list');
  state.invoices.filter(i => i.roomId === room.id)
    .sort((a, b) => b.month - a.month)
    .forEach(inv => {
      const rowBtn = el('button', 'list-row');
      rowBtn.type = 'button';
      const left = el('div');
      const r = L.remaining(inv);
      left.append(el('strong', null, L.monthLabel(inv.month)));
      left.append(el('div', 'muted' + (r > 0 && L.isOverdue(inv, today()) ? ' danger-t' : ''),
        r > 0 ? `Còn nợ ${money(r)}` : 'Đã thu đủ'));
      rowBtn.append(left, el('span', 'money', money(inv.total)));
      rowBtn.addEventListener('click', () => go('/invoice/' + inv.id));
      list.append(rowBtn);
    });
  history.append(list);
  if (!list.children.length) history.append(el('p', 'muted-t', 'Chưa có phiếu nào.'));
  view.append(history);
}

function renderInvoice(id, t) {
  const inv = invoiceOf(id);
  if (!inv) { go('/'); return; }
  const room = roomOf(inv.roomId);
  const token = ++renderToken;
  slipBlob = reminderBlob = receiptBlob = null;

  const head = el('div', 'page-head');
  const back = btn(null, 'ghost back-ic', () => go('/room/' + inv.roomId), 'chevLeft');
  back.setAttribute('aria-label', 'Về phòng');
  head.append(back, el('h1', null, `${room.code} · ${L.monthLabel(inv.month)}`));
  view.append(head);

  const due = L.amountDue(state, inv);
  const overdue = L.isOverdue(inv, t);
  if (overdue) {
    const n = el('div', 'notice danger');
    n.append(icon('alert'), el('span', null,
      `Phiếu đã quá hạn ${L.daysOverdue(inv, t)} ngày. Cần thu ${money(due)}.`));
    view.append(n);
  } else if (L.remaining(inv) > 0) {
    const n = el('div', 'notice warn');
    n.append(icon('alert'), el('span', null,
      `Cần thu ${money(due)} · Hạn đóng ${ddmmyyyy(inv.dueDate)}.`));
    view.append(n);
  }
  if (!state.settings.bank && due > 0) {
    const n = el('p', 'small-note');
    n.append('Chưa có tài khoản nhận tiền — phiếu chưa có mã QR. ');
    const a = el('a', null, 'Mở Cài đặt');
    a.href = '#/settings';
    n.append(a);
    view.append(n);
  }

  const slipCard = el('div', 'slip-card');
  const img = el('img', 'slip');
  img.alt = 'Ảnh phiếu thu';
  slipCard.append(img);

  const hint = el('p', 'feedback'); hint.hidden = true;
  const share = btn('Gửi Zalo', 'primary block', () => {
    if (slipBlob) shareBlob(slipBlob, slipFileName('invoice', room.code, inv.month), hint);
  }, 'share');
  share.disabled = true;

  const row = el('div', 'btn-row cash-actions');
  // Phiếu đã thu đủ thì không thu tiếp từ trang này — dùng lối tắt ở trang phòng.
  const collectBtn = btn('Thu tiền', 'primary', () => collectDialog(room, inv.id), 'cash');
  if (L.remaining(inv) <= 0 || L.roomOutstanding(state, room.id) <= 0) collectBtn.disabled = true;
  const guestBtn = btn('Xem cho khách', 'secondary', () => guestSheet(inv), 'eye');
  row.append(guestBtn, collectBtn);
  view.append(row, slipCard, share);
  let remind = null;
  if (overdue) {
    const row2 = el('div', 'btn-row');
    remind = btn('Nhắc qua Zalo', 'danger', () => {
      if (reminderBlob) shareBlob(reminderBlob, slipFileName('reminder', room.code, inv.month), hint);
    }, 'bell');
    remind.disabled = true;
    row2.append(remind);
    view.append(row2);
  }
  view.append(hint);

  renderSlip({kind: 'invoice', state, invoice: inv, today: t}).then(blob => {
    if (token !== renderToken) return;
    slipBlob = blob;
    img.src = URL.createObjectURL(blob);
    objectURLs.push(img.src);
    share.disabled = false;
  }).catch(() => { if (token === renderToken) img.alt = 'Không tạo được ảnh phiếu.'; });
  if (overdue) {
    renderSlip({kind: 'reminder', state, invoice: inv, today: t}).then(blob => {
      if (token !== renderToken) return;
      reminderBlob = blob;
      remind.disabled = false;
    }).catch(() => {});
  }

  const payments = el('section', 'card');
  payments.append(cardHead('cash', 'Lịch sử thu tiền'));
  if (inv.payments.length) {
    const list = el('div', 'list');
    for (const p of inv.payments) {
      const rowP = el('div', 'list-row payment-row');
      const badge = el('span', 'ic-badge' + (p.method === 'cash' ? '' : ' neutral'));
      badge.innerHTML = ICONS[p.method === 'cash' ? 'cash' : 'wallet'];
      const left = el('div');
      left.append(el('strong', null, p.method === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'));
      left.append(el('div', 'muted', ddmmyyyy(L.vnDate(new Date(p.at)))));
      const batchTotal = state.invoices
        .flatMap(i => i.payments)
        .filter(x => x.batchId === p.batchId)
        .reduce((s, x) => s + x.amount, 0);
      if (batchTotal > p.amount) {
        left.append(el('div', 'muted', `Một phần của lần thu ${money(batchTotal)}`));
      }
      const right = el('div', 'pay-right');
      right.append(el('span', 'money', money(p.amount)));
      const acts = el('div', 'acts');
      const viewBtn = btn('Xem biên nhận', 'ghost sm', () => showLedgerSheet(p.batchId), 'fileText');
      const voidBtn = btn('Huỷ', 'ghost sm', async () => {
        if (!await confirmSheet({title: 'Huỷ lần thu', message: `Huỷ lần thu ${money(batchTotal)}? Số nợ sẽ được tính lại.`, okLabel: 'Huỷ lần thu', danger: true})) return;
        try {
          // Ghi nháp rồi mới chốt — không để lại khoản thu "ma" khi lưu lỗi.
          const next = cloneState(state);
          L.voidBatch(next, p.batchId);
          S.save(next);
          state = next;
          lastBatch = null;
          lastBatchInvoiceId = null;
          render();
          toast('Đã huỷ lần thu, nợ được tính lại.');
        } catch (e) { toast(e.message, 'error'); }
      });
      acts.append(viewBtn, voidBtn);
      right.append(acts);
      rowP.append(badge, left, right);
      list.append(rowP);
    }
    payments.append(list);
  } else {
    payments.append(el('p', 'muted-t', 'Chưa thu tiền cho phiếu này.'));
  }
  view.append(payments);

  if (lastBatch && lastBatchInvoiceId === inv.id) {
    const batch = lastBatch;
    const section = el('section', 'card');
    section.append(cardHead('check', 'Biên nhận vừa thu'));
    const rcard = el('div', 'slip-card');
    const rimg = el('img', 'slip');
    rimg.alt = 'Ảnh biên nhận';
    rcard.append(rimg);
    const rhint = el('p', 'feedback'); rhint.hidden = true;
    const rshare = btn('Gửi biên nhận', 'primary block', () => {
      if (receiptBlob) shareBlob(receiptBlob, slipFileName('receipt', room.code, inv.month), rhint);
    }, 'share');
    rshare.disabled = true;
    rshare.style.marginTop = '10px';
    section.append(rcard, rshare, rhint);
    view.append(section);
    renderSlip({kind: 'receipt', state, batch}).then(blob => {
      if (token !== renderToken) return;
      receiptBlob = blob;
      rimg.src = URL.createObjectURL(blob);
      objectURLs.push(rimg.src);
      rshare.disabled = false;
    }).catch(() => {});
  }
}

// ---------- biên nhận giấy / bảng tiền ----------

const lrow = (l, v, cls) => {
  const r = el('div', 'lrow' + (cls ? ' ' + cls : ''));
  r.append(el('span', 'lr-l', l), el('span', 'lr-v', v));
  return r;
};

// Các dòng tiền của một phiếu: chỉ số điện + từng khoản + tổng phiếu.
function invChargeRows(inv) {
  const rows = [];
  for (const item of inv.items ?? []) {
    let lbl = item.label;
    if (item.label === 'Điện' && inv.prevIndex != null) {
      lbl = `Điện · ${idx(inv.usage)} số (${idx(inv.prevIndex)}→${idx(inv.index)})`;
    }
    rows.push(lrow(lbl, money(item.amount)));
  }
  rows.push(lrow('Tổng phiếu', money(inv.total), 'lr-total'));
  return rows;
}

function ledgerCopyText(rc) {
  const at = ddmmyyyy(L.vnDate(new Date(rc.at))).slice(0, 5);
  const lines = [at];
  for (const a of rc.allocations) {
    const inv = invoiceOf(a.invoiceId);
    const power = inv.items.find(item => item.label === 'Điện');
    lines.push(`T${inv.month % 100}/${Math.floor(inv.month / 100)}`,
      `Điện ${idx(inv.prevIndex)} → ${idx(inv.index)}${power ? ': ' + money(power.amount) : ''}`);
    if (rc.allocations.length > 1) lines.push(`Trừ ${money(a.amount)}`);
  }
  const bal = rc.balanceAfter ?? L.roomOutstanding(state, rc.roomId);
  const balLbl = rc.balanceAfter != null ? 'Còn' : 'Còn hiện tại';
  lines.push(`Thu ${money(rc.amount)}`, `${balLbl} ${money(bal)}`);
  return lines.join(' · ').replaceAll(' đ', '\u00a0đ');
}

// Sheet biên nhận giấy cho người thuê không dùng điện thoại: chỉ đọc,
// một lần thu = một khối, có số dư "lúc thu" đã chốt trong ledger.
function showLedgerSheet(batchId) {
  let rc;
  try { rc = L.receiptForBatch(state, batchId); }
  catch (e) { toast(e.message, 'error'); return; }
  if (ledgerDlg) { try { ledgerDlg.close(); } catch {} ledgerDlg = null; }

  const d = document.createElement('dialog');
  d.className = 'ledger-sheet';
  const body = el('div', 'ledger-body');

  const head = el('div', 'ledger-head');
  head.append(el('h2', null, rc.method === 'cash' ? 'Biên nhận tiền mặt' : 'Biên nhận chuyển khoản'));
  const room = roomOf(rc.roomId);
  const tenant = rc.allocations
    .map(a => invoiceOf(a.invoiceId)?.tenantName).find(Boolean);
  head.append(el('div', 'ledger-room',
    rc.roomCode + (tenant ? ' · ' + tenant : (room?.tenant ? ' · ' + room.tenant.name : ''))));
  const ref = rc.batchId.replace(/^pay-/, '').slice(0, 8).toUpperCase();
  head.append(el('div', 'ledger-date', `${ddmmyyyy(L.vnDate(new Date(rc.at)))} · Mã ${ref}`));
  head.append(el('div', 'ledger-amount', money(rc.amount)));
  body.append(head);

  body.append(el('div', 'ledger-copy-label', 'Chép vào sổ'));
  body.append(el('div', 'ledger-copy', ledgerCopyText(rc)));

  for (const a of rc.allocations) {
    const inv = invoiceOf(a.invoiceId);
    if (!inv) continue;
    const sec = el('div', 'ledger-sec');
    sec.append(el('h3', null, L.monthLabel(inv.month)));
    const rows = el('div');
    for (const r of invChargeRows(inv)) rows.append(r);
    rows.append(lrow('Trả cho kỳ này', money(a.amount), 'lr-alloc'));
    sec.append(rows);
    body.append(sec);
  }

  const bal = el('div', 'ledger-balance');
  if (rc.balanceAfter !== null) {
    bal.append(el('span', 'lb-l', 'Còn nợ ngay sau lần thu'),
      el('span', 'lb-v', money(rc.balanceAfter)));
  } else {
    bal.append(el('span', 'lb-l', 'Còn nợ hiện tại'),
      el('span', 'lb-v', money(L.roomOutstanding(state, rc.roomId))));
  }
  body.append(bal);
  if (state.settings.demo) {
    body.append(el('div', 'ledger-demo', 'Dữ liệu mẫu — không phải sổ thật.'));
  }

  const det = document.createElement('details');
  det.className = 'ledger-guide';
  det.append(el('summary', null, 'Cách ghi sổ 12 tháng'));
  const last = invoiceOf(rc.allocations.at(-1).invoiceId);
  const fixed = last.items.filter(item => item.label !== 'Điện');
  det.append(el('p', null, `Đầu trang · Phòng ${rc.roomCode} · ${L.monthLabel(last.month)}`));
  for (const item of fixed) det.append(lrow(item.label, money(item.amount)));
  det.append(lrow('Tổng cố định', money(fixed.reduce((s, item) => s + item.amount, 0)), 'lr-total'));
  if (last.electricityRate != null) det.append(lrow('Giá điện', `${idx(last.electricityRate)} đ/số`));
  const ol = el('ol');
  for (const s of [
    'Khách giữ sổ giấy. Ban đầu ghi: phòng, tiền phòng, nước, Wi-Fi, rác và đơn giá điện.',
    'Khi đổi bất kỳ giá nào, ghi giá mới và tháng bắt đầu áp dụng.',
    'Mỗi lần thu tiền ghi một dòng: ngày, kỳ, chỉ số điện, tiền điện, số thu và số còn nợ.',
    'Chủ trọ ký xác nhận dưới mỗi dòng thu.'
  ]) ol.append(el('li', null, s));
  det.append(ol);
  body.append(det);

  d.append(body);
  const foot = el('div', 'ledger-foot');
  foot.append(btn('Đóng', 'primary block', () => d.close()));
  d.append(foot);
  d.addEventListener('close', () => {
    if (ledgerDlg === d) ledgerDlg = null;
    d.remove();
  });
  document.body.append(d);
  d.showModal();
  ledgerDlg = d;
}

// Bảng tiền phòng cho khách xem trước khi trả: số liệu hiện tại,
// không phải biên nhận, không tài khoản ngân hàng.
function guestSheet(inv) {
  const room = roomOf(inv.roomId);
  const nodes = [];
  const note = el('p', 'small-note',
    `Bảng tính tiền phòng ${L.monthLabel(inv.month)} — chưa phải biên nhận.`);
  nodes.push(note);
  const info = el('div');
  info.append(lrow('Phòng', room?.code ?? '—'),
    lrow('Người thuê', inv.tenantName ?? '—'),
    lrow('Ngày lập', ddmmyyyy(L.vnDate(new Date(inv.issuedAt)))));
  nodes.push(info);
  const charges = el('div');
  for (const r of invChargeRows(inv)) charges.append(r);
  nodes.push(charges);
  const debt = L.priorDebt(state, inv.roomId, inv.month);
  const got = L.paid(inv);
  const extra = el('div');
  if (debt > 0) extra.append(lrow('Nợ kỳ trước', money(debt)));
  if (got > 0) extra.append(lrow('Đã thanh toán', '-' + money(got)));
  extra.append(lrow('CẦN THANH TOÁN', money(L.amountDue(state, inv)), 'lr-total'));
  nodes.push(extra);
  const d = dialog('Bảng tiền phòng', nodes, [btn('Đóng', 'primary', () => d.close())]);
  d.classList.add('ledger-sheet');
}

function collectDialog(room, invoiceId, {fromRoom = false} = {}) {
  const max = L.roomOutstanding(state, room.id);
  const invCtx = invoiceId ? invoiceOf(invoiceId) : null;
  // Phiếu cũ: mặc định chỉ thu đủ tới kỳ đó; phiếu mới nhất: toàn bộ nợ phòng.
  const def = invCtx ? Math.min(L.amountDue(state, invCtx), max) : max;
  const unpaidCount = state.invoices
    .filter(i => i.roomId === room.id && L.remaining(i) > 0).length;

  const amount = document.createElement('input');
  amount.type = 'text';
  amount.inputMode = 'numeric';
  amount.autocomplete = 'off';
  amount.value = String(def);
  amount.setAttribute('aria-label', 'Số tiền thu');

  const methodCash = document.createElement('input');
  methodCash.type = 'radio'; methodCash.name = 'method'; methodCash.value = 'cash'; methodCash.checked = true;
  const methodTr = document.createElement('input');
  methodTr.type = 'radio'; methodTr.name = 'method'; methodTr.value = 'transfer';
  const cashTile = el('label', 'pay-tile');
  const cashBadge = el('span', 'ic-badge'); cashBadge.innerHTML = ICONS.cash;
  cashTile.append(methodCash, cashBadge, document.createTextNode('Tiền mặt'));
  const trTile = el('label', 'pay-tile');
  const trBadge = el('span', 'ic-badge neutral'); trBadge.innerHTML = ICONS.wallet;
  trTile.append(methodTr, trBadge, document.createTextNode('Chuyển khoản'));
  const methods = el('div', 'pay-methods');
  methods.append(cashTile, trTile);

  const preview = el('div', 'money-preview');
  preview.setAttribute('aria-live', 'polite');
  const pvAmt = el('div', 'mp-row');
  const pvLeft = el('div', 'mp-row mp-total');
  preview.append(pvAmt, pvLeft);

  const err = el('p', 'feedback error'); err.hidden = true;
  const msgs = [];
  if (unpaidCount > 1 && invCtx && L.remaining(invCtx) > 0) {
    msgs.push(`Phiếu ${L.monthLabel(invCtx.month)} còn ${money(L.remaining(invCtx))}.`);
  }
  msgs.push(`Tổng nợ phòng: ${money(max)}.`);
  if (unpaidCount > 1) msgs.push('Trừ nợ kỳ cũ trước.');
  const ok = btn('Xác nhận', 'primary');
  const d = dialog('Thu tiền phòng ' + room.code,
    [el('p', 'sheet-msg', msgs.join(' ')), field('Số tiền thu (đ)', amount), preview, methods, err],
    [btn('Huỷ bỏ', 'ghost'), ok]);
  const [cancel] = d.querySelectorAll('.btn-row .btn');
  cancel.addEventListener('click', () => d.close());

  function refreshPreview() {
    const raw = amount.value.trim();
    const n = /^\d+$/.test(raw) ? Number(raw) : NaN;
    const valid = Number.isSafeInteger(n) && n > 0 && n <= max;
    ok.disabled = !valid;
    pvAmt.replaceChildren(
      el('span', null, 'Số tiền thu'),
      el('strong', null, /^\d+$/.test(raw) && Number.isSafeInteger(n) ? money(n) : raw || '—'));
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(n) || n <= 0) {
      pvLeft.replaceChildren(el('span', null, 'Nhập số tiền bằng chữ số.'));
    } else if (n > max) {
      pvLeft.replaceChildren(el('span', null, 'Số tiền lớn hơn số còn nợ.'));
    } else {
      pvLeft.replaceChildren(
        el('span', null, 'Còn lại sau khi thu'),
        el('strong', null, money(max - n)));
    }
  }
  amount.addEventListener('input', refreshPreview);
  refreshPreview();

  ok.addEventListener('click', () => {
    const raw = amount.value.trim();
    const n = /^\d+$/.test(raw) ? Number(raw) : NaN;
    if (!Number.isSafeInteger(n) || n <= 0) {
      err.textContent = 'Nhập số tiền hợp lệ (chỉ chữ số).'; err.hidden = false; return;
    }
    if (n > max) {
      err.textContent = 'Số tiền lớn hơn số còn nợ.'; err.hidden = false; return;
    }
    err.hidden = true;
    ok.disabled = true;
    cancel.disabled = true;
    try {
      // Lưu bản ghi TRƯỚC khi báo thành công: nếu save lỗi không có khoản thu "ma".
      const next = cloneState(state);
      const batch = L.collect(next, room.id, n, methodTr.checked ? 'transfer' : 'cash', new Date());
      S.save(next);
      state = next;
      lastBatch = batch;
      lastBatchInvoiceId = invoiceId ?? null;
      const method = batch.method;
      d.close();
      // Thu tiền mặt -> mở ngay tờ biên nhận giấy để ghi vào sổ.
      if (method === 'cash') pendingLedgerSheet = batch.batchId;
      if (fromRoom && invoiceId) go('/invoice/' + invoiceId);   // hashchange -> render()
      else render();
    } catch (e) {
      ok.disabled = false;
      cancel.disabled = false;
      err.textContent = e.message; err.hidden = false;
    }
  });
}

function renderDebts(t) {
  const nav = el('div', 'month-nav');
  const prevB = btn(null, 'secondary nav-arrow', () => { debtsMonth = L.prevMonth(debtsMonth); render(); }, 'chevLeft');
  prevB.setAttribute('aria-label', 'Tháng trước');
  const nextB = btn(null, 'secondary nav-arrow', () => {
    debtsMonth = debtsMonth % 100 === 12 ? (Math.floor(debtsMonth / 100) + 1) * 100 + 1 : debtsMonth + 1;
    render();
  }, 'chevRight');
  nextB.setAttribute('aria-label', 'Tháng sau');
  nav.append(prevB, el('strong', null, L.monthLabel(debtsMonth)), nextB);
  view.append(nav);

  const s = L.monthSummary(state, debtsMonth, t);
  const stats = el('div', 'stats');
  const statCard = (iconName, tint, label, amount, sub, danger) => {
    const c = el('div', 'stat');
    const badge = el('span', 'ic-badge' + (tint ? ' ' + tint : ''));
    badge.innerHTML = ICONS[iconName];
    const body = el('div', 'stat-body');
    body.append(el('div', 'stat-lbl', label));
    c.append(badge, body, el('div', 'stat-amt' + (danger ? ' danger' : ''), amount));
    if (sub) {
      const subRow = el('div', 'stat-sub');
      sub.forEach((part, i) => {
        if (i) subRow.append(document.createTextNode(' · '));
        subRow.append(el('span', null, part));
      });
      c.append(subRow);
    }
    return c;
  };
  stats.append(
    statCard('wallet', '', 'Phải thu tháng này', money(s.billed)),
    statCard('cash', '', 'Đã thu', money(s.collected),
      ['Tiền mặt ' + money(s.cash), 'Chuyển khoản ' + money(s.transfer)]),
    statCard('alert', s.outstanding > 0 ? 'danger' : '', 'Còn nợ (tất cả)', money(s.outstanding), null, s.outstanding > 0)
  );
  view.append(stats);

  const debtSheet = el('section', 'card');
  debtSheet.append(cardHead('alert', 'Phòng còn nợ'));
  if (s.debtors.length) {
    const list = el('div', 'list');
    for (const dtr of s.debtors) {
      const rowB = el('button', 'list-row' + (dtr.daysOverdue > 0 ? ' overdue' : ''));
      rowB.type = 'button';
      const badge = el('span', 'room-badge' + (dtr.daysOverdue > 0 ? ' danger' : ''), dtr.code);
      const left = el('div');
      left.append(el('strong', null, dtr.tenantName || 'Phòng trống'));
      left.append(el('div', 'muted' + (dtr.daysOverdue > 0 ? ' danger-t' : ''),
        dtr.daysOverdue > 0 ? `Quá hạn ${dtr.daysOverdue} ngày` : 'Chưa quá hạn'));
      rowB.append(badge, left, el('span', 'money', money(dtr.due)));
      rowB.addEventListener('click', () => {
        const unpaid = state.invoices
          .filter(i => i.roomId === dtr.roomId && L.remaining(i) > 0)
          .sort((a, b) => b.month - a.month)[0];
        if (unpaid) go('/invoice/' + unpaid.id);
      });
      list.append(rowB);
    }
    debtSheet.append(list);
  } else {
    debtSheet.append(el('p', 'muted-t', 'Không còn phòng nào nợ.'));
  }
  view.append(debtSheet);

  const chartSheet = el('section', 'card');
  chartSheet.append(cardHead('cash', 'Đã thu 6 tháng gần nhất'));
  const months = [];
  let mk2 = debtsMonth;
  for (let i = 0; i < 6; i++) { months.unshift(mk2); mk2 = L.prevMonth(mk2); }
  const sums = months.map(mo => L.monthSummary(state, mo, t).collected);
  const maxV = Math.max(...sums, 1);
  const nowM = currentMonth();
  const chart = el('div', 'chart');
  months.forEach((mo, i) => {
    const col = el('div', 'col' + (mo === nowM ? ' now' : ''));
    const bw = el('div', 'bwrap');
    const i2 = el('i');
    i2.style.height = Math.max(4, Math.round(sums[i] / maxV * 100)) + '%';
    bw.append(i2);
    col.append(el('span', 'val', shortMoney(sums[i])), bw, el('span', 'mlbl', 'T' + (mo % 100)));
    chart.append(col);
  });
  chartSheet.append(chart);
  view.append(chartSheet);
}

function renderSettings() {
  const landlord = el('section', 'card');
  landlord.append(cardHead('user', 'Tên chủ trọ', 'Tên in trên phiếu thu.'));
  const nameInput = textInput(state.settings.landlord, {placeholder: 'Tên in trên phiếu'});
  const row1 = el('div', 'btn-row');
  row1.append(btn('Lưu tên', 'primary', () => {
    state.settings.landlord = nameInput.value.trim();
    persist(); render();
    toast('Đã lưu tên chủ trọ.');
  }));
  landlord.append(field('Tên hiển thị', nameInput), row1);
  view.append(landlord);

  const bank = el('section', 'card');
  bank.append(cardHead('wallet', 'Tài khoản nhận tiền', 'Mã VietQR sẽ được in kèm trên phiếu.'));
  if (state.settings.bank) {
    const saved = el('div', 'saved-bank');
    const ck = icon('check');
    saved.append(ck, el('span', null,
      `${state.settings.bank.bankName} · ${state.settings.bank.account} · ${state.settings.bank.holder}`));
    bank.append(saved);
  }
  const sel = document.createElement('select');
  sel.append(new Option('— Chọn ngân hàng —', ''));
  for (const b of banks) sel.append(new Option(b.shortName, b.bin));
  const acc = textInput(state.settings.bank?.account ?? '', {inputMode: 'numeric', autocomplete: 'off', placeholder: 'Số tài khoản'});
  const holder = textInput(state.settings.bank?.holder ?? '', {autocomplete: 'off', placeholder: 'TÊN CHỦ TÀI KHOẢN'});
  holder.addEventListener('input', () => {
    holder.value = fold(holder.value).toUpperCase().replace(/[^A-Z0-9 ]/g, '');
  });
  if (state.settings.bank) sel.value = state.settings.bank.bin;
  const err = el('p', 'feedback error'); err.hidden = true;
  const row2 = el('div', 'btn-row');
  row2.append(btn('Lưu tài khoản', 'primary', () => {
    const b = banks.find(x => x.bin === sel.value);
    if (!b) { err.textContent = 'Chọn ngân hàng.'; err.hidden = false; return; }
    if (!/^[0-9A-Za-z]{1,19}$/.test(acc.value.trim())) {
      err.textContent = 'Số tài khoản không hợp lệ.'; err.hidden = false; return;
    }
    if (!holder.value.trim()) { err.textContent = 'Nhập tên chủ tài khoản.'; err.hidden = false; return; }
    state.settings.bank = {bin: b.bin, bankName: b.shortName, account: acc.value.trim(), holder: holder.value.trim()};
    persist(); render();
    toast('Đã lưu tài khoản nhận tiền.');
  }));
  if (state.settings.bank) {
    const del = btn('Xoá tài khoản', 'danger', async () => {
      if (!await confirmSheet({title: 'Xoá tài khoản', message: 'Phiếu mới sẽ không còn mã QR chuyển khoản.', okLabel: 'Xoá', danger: true})) return;
      state.settings.bank = null; persist(); render();
      toast('Đã xoá tài khoản nhận tiền.');
    });
    del.style.flex = '0 0 auto';
    row2.append(del);
  }
  bank.append(field('Ngân hàng', sel), field('Số tài khoản', acc), field('Tên chủ tài khoản', holder), row2, err);
  view.append(bank);

  const prefs = el('section', 'card');
  prefs.append(cardHead('gear', 'Mặc định', 'Đơn giá áp dụng cho phòng mới tạo.'));
  const grace = numInput(state.settings.graceDays);
  const d = state.settings.defaults;
  const rent = numInput(d.rent), rate = numInput(d.electricityRate, '0.01'),
    water = numInput(d.water), wifi = numInput(d.wifi), trash = numInput(d.trash);
  const grid = el('div', 'grid-2');
  grid.append(field('Tiền phòng', rent), field('Giá điện /số', rate),
    field('Nước', water), field('Wi-Fi', wifi), field('Rác', trash));
  const row3 = el('div', 'btn-row');
  row3.append(btn('Lưu mặc định', 'primary', () => {
    state.settings.graceDays = Math.max(0, intOf(grace));
    Object.assign(state.settings.defaults, {
      rent: intOf(rent), electricityRate: Number(rate.value) || 0,
      water: intOf(water), wifi: intOf(wifi), trash: intOf(trash)
    });
    persist(); render();
    toast('Đã lưu mặc định.');
  }));
  prefs.append(field('Hạn đóng sau khi lập phiếu (ngày)', grace), grid, row3);
  view.append(prefs);

  const addSheet = el('section', 'card');
  addSheet.append(cardHead('plus', 'Thêm phòng', 'Phòng mới được thêm vào cuối danh sách.'));
  const code = textInput('', {placeholder: 'Mã phòng, ví dụ P26'});
  const base = textInput('0', {inputMode: 'decimal'});
  const aerr = el('p', 'feedback error'); aerr.hidden = true;
  const row4 = el('div', 'btn-row');
  row4.append(btn('Thêm phòng', 'primary', () => {
    try {
      const b = L.parseReading(base.value);
      if (b === null) throw new Error('Chỉ số điện đầu không hợp lệ.');
      L.addRoom(state, {code: code.value, baseline: b}, new Date());
      persist(); render();
      toast('Đã thêm phòng.');
    } catch (e) { aerr.textContent = e.message; aerr.hidden = false; }
  }, 'plus'));
  addSheet.append(field('Mã phòng', code), field('Chỉ số điện đầu', base), row4, aerr);
  view.append(addSheet);

  const backup = el('section', 'card');
  backup.append(cardHead('download', 'Sao lưu & khôi phục', 'Lưu toàn bộ dữ liệu ra một tệp JSON.'));
  const bh = el('p', 'feedback'); bh.hidden = true;
  const row5 = el('div', 'btn-row');
  row5.append(btn('Sao lưu', 'primary', () => {
    const blob = new Blob([S.exportBackup(state)], {type: 'application/json'});
    shareBlob(blob, `sotro-saoluu-${today()}.json`, bh, 'Đã tải tệp sao lưu.');
  }, 'download'));
  const restoreLabel = el('label', 'btn secondary');
  restoreLabel.append(icon('upload'), document.createTextNode('Khôi phục'));
  const restoreInput = document.createElement('input');
  restoreInput.type = 'file';
  restoreInput.accept = '.json,application/json';
  restoreInput.className = 'visually-hidden';
  restoreLabel.append(restoreInput);
  row5.append(restoreLabel);
  backup.append(row5, bh);
  view.append(backup);
  restoreInput.addEventListener('change', async () => {
    const f = restoreInput.files[0];
    restoreInput.value = '';
    if (!f) return;
    try {
      const imported = S.importBackup(await f.text());
      if (!await confirmSheet({title: 'Khôi phục dữ liệu', message: 'Thay thế toàn bộ dữ liệu hiện tại bằng bản sao lưu này?', okLabel: 'Khôi phục', danger: true})) return;
      state = imported;
      lastBatch = null;
      lastBatchInvoiceId = null;
      persist(); render();
      toast('Đã khôi phục dữ liệu.');
    } catch (e) { toast(e.message, 'error'); }
  });

  const install = el('section', 'card');
  install.append(cardHead('share', 'Cài lên iPhone'));
  const ol = el('ol', 'steps');
  for (const s of [
    'Mở trang này bằng Safari.',
    'Bấm nút Chia sẻ, rồi chọn Thêm vào màn hình chính.',
    'Bấm Thêm. Sau đó mở Sổ Trọ từ biểu tượng ngoài màn hình.'
  ]) ol.append(el('li', null, s));
  install.append(ol);
  view.append(install);
}

const asciiHolder = s => fold(s).toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim();

function renderSetupLink(params) {
  const bin = params.get('bin') ?? '';
  const acc = params.get('acc') ?? '';
  const name = asciiHolder(params.get('name') ?? '');
  const b = banks.find(x => x.bin === bin);
  const sheet = el('section', 'card');
  sheet.append(cardHead('wallet', 'Tài khoản nhận tiền'));
  if (!b) {
    const n = el('div', 'notice warn');
    n.append(icon('alert'), el('span', null, 'Đường dẫn thiết lập không hợp lệ hoặc ngân hàng chưa hỗ trợ.'));
    sheet.append(n);
    const row = el('div', 'btn-row');
    row.append(btn('Về trang chính', 'primary', () => go('/')));
    sheet.append(row);
  } else {
    sheet.append(el('p', null, 'Dùng tài khoản nhận tiền này?'));
    const saved = el('div', 'saved-bank');
    saved.append(el('span', null, `${b.shortName} · ${acc} · ${name}`));
    saved.style.marginTop = '10px';
    sheet.append(saved);
    const row = el('div', 'btn-row');
    row.append(btn('Bỏ qua', 'ghost', () => go('/')));
    row.append(btn('Lưu', 'primary', () => {
      if (!/^[0-9A-Za-z]{1,19}$/.test(acc) || !name) {
        toast('Đường dẫn thiết lập không hợp lệ.', 'error');
        return;
      }
      state.settings.bank = {bin: b.bin, bankName: b.shortName, account: acc, holder: name};
      persist();
      toast('Đã lưu tài khoản nhận tiền.');
      location.hash = '';
    }));
    sheet.append(row);
  }
  view.append(sheet);
}

// ---------- router ----------

function render() {
  const {seg, params} = route();
  const t = today();
  const m = currentMonth();
  renderToken++;
  const routeKey = seg.join('/') + '?' + (location.hash.split('?')[1] ?? '');
  // Đổi route thì đóng sheet biên nhận đang mở — không để sheet lơ lửng trên trang khác.
  if (ledgerDlg && routeKey !== lastRouteKey) {
    try { ledgerDlg.close(); } catch {}
    ledgerDlg = null;
  }
  lastRouteKey = routeKey;
  if (photoURL) { URL.revokeObjectURL(photoURL); photoURL = null; }
  for (const u of objectURLs) URL.revokeObjectURL(u);
  objectURLs = [];
  if (seg[0] !== 'invoice' || seg[1] !== lastBatchInvoiceId) {
    lastBatch = null;
    lastBatchInvoiceId = null;
  }
  view.replaceChildren();
  demoBanner.hidden = !state.settings.demo;
  monthChip.textContent = L.monthLabel(m);
  const tab = seg[0] === 'debts' ? 'debts' : seg[0] === 'settings' ? 'settings' : 'home';
  view.dataset.page = seg.length ? 'sub' : 'home';
  document.querySelectorAll('.tabbar a').forEach(a => {
    a.classList.toggle('active', a.dataset.tab === tab);
  });
  window.scrollTo(0, 0);
  try {
    if (seg[0] === 'setup') renderSetupLink(params);
    else if (seg[0] === 'debts') renderDebts(t);
    else if (seg[0] === 'settings') renderSettings();
    else if (seg[0] === 'room' && seg[1]) renderRoom(seg[1], m, t);
    else if (seg[0] === 'invoice' && seg[1]) renderInvoice(seg[1], t);
    else renderHome(m, t);
  } catch (e) {
    view.append(el('p', 'feedback error', e.message));
  }
  if (pendingLedgerSheet) {
    const bid = pendingLedgerSheet;
    pendingLedgerSheet = null;
    try { showLedgerSheet(bid); }
    catch (e) { toast(e.message, 'error'); }
  }
}

document.getElementById('demo-clear').addEventListener('click', async () => {
  if (!await confirmSheet({title: 'Xoá dữ liệu mẫu', message: 'Xoá toàn bộ dữ liệu mẫu và bắt đầu lại?', okLabel: 'Xoá', danger: true})) return;
  const bank = state.settings.bank;
  state = L.emptyState();
  state.settings.bank = bank;
  lastBatch = null;
  lastBatchInvoiceId = null;
  persist();
  go('/');
  render();
});

document.querySelectorAll('.tabbar a').forEach(a => {
  const pill2 = el('span', 'tab-pill');
  pill2.innerHTML = ICONS[a.dataset.icon];
  a.prepend(pill2);
});

window.addEventListener('hashchange', render);
render();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
