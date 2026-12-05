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
  search: svg`<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>`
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
  const sheet = el('section', 'card');
  const hero = el('div', 'empty-hero');
  const bigIc = el('span', 'big-ic');
  bigIc.innerHTML = ICONS.home;
  hero.append(bigIc, el('h1', null, 'Bắt đầu với dãy phòng của bạn'),
    el('p', null, 'Nhập số phòng và đơn giá mặc định. Có thể sửa từng phòng sau.'));
  sheet.append(hero);
  const count = numInput(25);
  const prefix = textInput('P', {maxLength: 6});
  const d = state.settings.defaults;
  const rent = numInput(d.rent), rate = numInput(d.electricityRate, '0.01'),
    water = numInput(d.water), wifi = numInput(d.wifi), trash = numInput(d.trash);
  sheet.append(field('Số phòng (1–200)', count), field('Tiền tố mã phòng', prefix));
  const grid = el('div', 'grid-2');
  grid.append(field('Tiền phòng', rent), field('Giá điện /số', rate),
    field('Nước', water), field('Wi-Fi', wifi), field('Rác', trash));
  sheet.append(grid);
  const err = el('p', 'feedback error');
  err.hidden = true;
  const row = el('div', 'btn-row');
  row.append(btn('Tạo phòng', 'primary', () => {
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
  }));
  sheet.append(row);
  const row2 = el('div', 'btn-row');
  row2.append(btn('Xem thử với dữ liệu mẫu', 'secondary', () => {
    L.seedDemo(state, new Date());
    persist();
    render();
  }));
  sheet.append(row2, err);
  view.append(sheet);
}

function renderHome(m, t) {
  if (!state.rooms.length) return renderFirstRun();
  const sum = L.monthSummary(state, m, t);
  const hero = el('section', 'hero');
  hero.append(el('div', 'lbl', 'Còn phải thu'));
  hero.append(el('div', 'amt', money(sum.outstanding)));
  if (sum.billed > 0) {
    const prog = el('div', 'prog');
    const fill = el('i');
    fill.style.width = Math.min(100, Math.round(sum.collected / sum.billed * 100)) + '%';
    prog.append(fill);
    hero.append(prog, el('div', 'cap', `Đã thu ${money(sum.collected)} / ${money(sum.billed)} tháng này`));
  }
  view.append(hero);

  const statuses = state.rooms.map(r => L.roomStatus(state, r, m, t));
  const counts = {
    all: state.rooms.length,
    pending: statuses.filter(s => s === 'pending').length,
    unpaid: state.rooms.filter(r => L.roomOutstanding(state, r.id) > 0).length,
    overdue: statuses.filter(s => s === 'overdue').length,
    vacant: statuses.filter(s => s === 'vacant').length
  };
  const tiles = el('div', 'tiles');
  const stats = [
    [counts.all, 'Tổng phòng'],
    [state.rooms.filter(r => r.tenant).length, 'Đang ở'],
    [counts.pending, 'Chưa ghi điện'],
    [counts.unpaid, 'Chưa thu']
  ];
  for (const [v, label] of stats) {
    const cell = el('div', 'tile');
    cell.append(el('strong', null, String(v)), el('span', null, label));
    tiles.append(cell);
  }
  view.append(tiles);

  const chips = el('div', 'chips');
  const defs = [['all', 'Tất cả'], ['pending', 'Chưa ghi điện'], ['unpaid', 'Chưa thu'],
    ['overdue', 'Quá hạn'], ['vacant', 'Trống']];
  for (const [key, label] of defs) {
    const c = el('button', 'chip', `${label} ${counts[key]}`);
    c.type = 'button';
    c.setAttribute('aria-pressed', String(filter === key));
    c.addEventListener('click', () => { filter = key; render(); });
    chips.append(c);
  }
  view.append(chips);

  const box = el('div', 'searchbox');
  box.append(icon('search'));
  const search = document.createElement('input');
  search.type = 'search';
  search.placeholder = 'Tìm số phòng';
  search.setAttribute('aria-label', 'Tìm số phòng');
  search.value = query;
  box.append(search);
  view.append(box);

  const listWrap = el('div', 'rooms');
  view.append(listWrap);
  function refreshList() {
    listWrap.replaceChildren();
    const q = query.trim().toUpperCase().replace(/\s+/g, '');
    const list = state.rooms.filter(room => {
      if (q && !room.code.toUpperCase().includes(q)) return false;
      if (filter === 'all') return true;
      if (filter === 'unpaid') return L.roomOutstanding(state, room.id) > 0;
      return L.roomStatus(state, room, m, t) === filter;
    });
    for (const room of list) {
      const status = L.roomStatus(state, room, m, t);
      const due = L.roomOutstanding(state, room.id);
      const card = el('button', 'room-card s-' + status);
      card.type = 'button';
      const top = el('div', 'rc-top');
      top.append(el('strong', null, room.code), pill(status));
      card.append(top, el('div', 'rc-name', room.tenant ? room.tenant.name : 'Phòng trống'));
      card.append(el('div', 'rc-amt' + (status === 'overdue' ? ' overdue' : ''),
        due > 0 ? money(due) : ''));
      card.addEventListener('click', () => go('/room/' + room.id));
      listWrap.append(card);
    }
    if (!list.length) view.append(el('p', 'center-note', 'Không tìm thấy phòng.'));
  }
  search.addEventListener('input', () => {
    query = search.value;
    view.querySelectorAll('.center-note').forEach(n => n.remove());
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
  head.append(back, el('h1', null, `Phiếu ${L.monthLabel(inv.month)}`));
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
  if (!state.settings.bank) {
    const n = el('div', 'notice warn');
    n.append(icon('alert'));
    const span = el('span');
    span.append('Chưa có tài khoản nhận tiền nên phiếu chưa có mã QR. ');
    const a = el('a', null, 'Mở Cài đặt');
    a.href = '#/settings';
    span.append(a);
    n.append(span);
    view.append(n);
  }

  const slipCard = el('div', 'slip-card');
  const img = el('img', 'slip');
  img.alt = 'Ảnh phiếu thu';
  slipCard.append(img);
  view.append(slipCard);

  const hint = el('p', 'feedback'); hint.hidden = true;
  const share = btn('Gửi Zalo', 'primary block', () => {
    if (slipBlob) shareBlob(slipBlob, slipFileName('invoice', room.code, inv.month), hint);
  }, 'share');
  share.disabled = true;
  view.append(share);

  const row = el('div', 'btn-row');
  const collectBtn = btn('Thu tiền', 'secondary', () => collectDialog(room, inv.id), 'cash');
  if (L.roomOutstanding(state, room.id) <= 0) collectBtn.disabled = true;
  row.append(collectBtn);
  const remind = btn('Nhắc qua Zalo', 'danger', () => {
    if (reminderBlob) shareBlob(reminderBlob, slipFileName('reminder', room.code, inv.month), hint);
  }, 'bell');
  remind.disabled = true;
  if (overdue) row.append(remind);
  view.append(row, hint);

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
      const rowP = el('div', 'list-row');
      const badge = el('span', 'ic-badge' + (p.method === 'cash' ? '' : ' neutral'));
      badge.innerHTML = ICONS[p.method === 'cash' ? 'cash' : 'wallet'];
      const left = el('div');
      left.append(el('strong', null, p.method === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'));
      left.append(el('div', 'muted', ddmmyyyy(L.vnDate(new Date(p.at)))));
      const right = el('div', 'btn-row');
      right.style.marginTop = '0';
      right.style.flex = 'none';
      right.style.alignItems = 'center';
      right.append(el('span', 'money', money(p.amount)));
      const batchTotal = state.invoices
        .flatMap(i => i.payments)
        .filter(x => x.batchId === p.batchId)
        .reduce((s, x) => s + x.amount, 0);
      const voidBtn = btn('Huỷ', 'ghost', async () => {
        if (!await confirmSheet({title: 'Huỷ lần thu', message: `Huỷ lần thu ${money(batchTotal)}? Số nợ sẽ được tính lại.`, okLabel: 'Huỷ lần thu', danger: true})) return;
        try {
          L.voidBatch(state, p.batchId);
          lastBatch = null;
          lastBatchInvoiceId = null;
          persist(); render();
          toast('Đã huỷ lần thu, nợ được tính lại.');
        } catch (e) { toast(e.message, 'error'); }
      });
      right.append(voidBtn);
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

function collectDialog(room, invoiceId) {
  const max = L.roomOutstanding(state, room.id);
  const amount = numInput(max);
  const methodCash = document.createElement('input');
  methodCash.type = 'radio'; methodCash.name = 'method'; methodCash.value = 'cash'; methodCash.checked = true;
  const methodTr = document.createElement('input');
  methodTr.type = 'radio'; methodTr.name = 'method'; methodTr.value = 'transfer';
  const lCash = el('label', 'radio'); lCash.append(methodCash, 'Tiền mặt');
  const lTr = el('label', 'radio'); lTr.append(methodTr, 'Chuyển khoản');
  const err = el('p', 'feedback error'); err.hidden = true;
  const d = dialog('Thu tiền phòng ' + room.code,
    [el('p', 'sheet-msg', `Còn nợ ${money(max)}`), field('Số tiền thu', amount), lCash, lTr, err],
    [btn('Huỷ bỏ', 'ghost'), btn('Xác nhận', 'primary')]);
  const [cancel, ok] = d.querySelectorAll('.btn-row .btn');
  cancel.addEventListener('click', () => d.close());
  ok.addEventListener('click', () => {
    try {
      const batch = L.collect(state, room.id, intOf(amount), methodTr.checked ? 'transfer' : 'cash', new Date());
      lastBatch = batch;
      lastBatchInvoiceId = invoiceId;
      persist(); d.close(); render();
    } catch (e) { err.textContent = e.message; err.hidden = false; }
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
    holder.value = holder.value.normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/đ/g, 'd').replace(/Đ/g, 'D').toUpperCase().replace(/[^A-Z0-9 ]/g, '');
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

const asciiHolder = s => String(s).normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .replace(/đ/g, 'd').replace(/Đ/g, 'D')
  .toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim();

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
