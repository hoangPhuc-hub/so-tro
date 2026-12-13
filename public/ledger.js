const VN_TZ = 'Asia/Ho_Chi_Minh';
const DAY_MS = 86400000;

const vnParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: VN_TZ, year: 'numeric', month: '2-digit', day: '2-digit'
});

let uidCounter = 0;
function uid(prefix) {
  if (globalThis.crypto?.randomUUID) return prefix + '-' + crypto.randomUUID();
  return prefix + '-' + Date.now().toString(36) + '-' + (uidCounter++).toString(36);
}

export function emptyState() {
  return {
    version: 1,
    settings: {
      landlord: '',
      bank: null,
      graceDays: 5,
      defaults: {rent: 1500000, electricityRate: 3500, water: 50000, wifi: 30000, trash: 20000}
    },
    rooms: [],
    invoices: []
  };
}

function vnPartsOf(date) {
  const parts = {};
  for (const p of vnParts.formatToParts(date)) parts[p.type] = p.value;
  return parts;
}

export function vnDate(date) {
  const p = vnPartsOf(date);
  return `${p.year}-${p.month}-${p.day}`;
}

export function monthKey(date) {
  const p = vnPartsOf(date);
  return Number(p.year) * 100 + Number(p.month);
}

export function monthLabel(key) {
  return `Tháng ${key % 100}/${Math.floor(key / 100)}`;
}

export function prevMonth(key) {
  const y = Math.floor(key / 100), m = key % 100;
  return m === 1 ? (y - 1) * 100 + 12 : y * 100 + m - 1;
}

export function parseReading(text) {
  const input = String(text).trim().replace(',', '.');
  if (!/^\d{1,8}(?:\.\d{1,3})?$/.test(input)) return null;
  return Math.round(Number(input) * 1000) / 1000;
}

function roomOf(state, roomId) {
  const room = state.rooms.find(r => r.id === roomId);
  if (!room) throw new Error('Không tìm thấy phòng.');
  return room;
}

export function addRoom(state, {code, baseline = 0, baselineAt, rent, electricityRate, water, wifi, trash}, now) {
  code = String(code ?? '').trim();
  if (!code) throw new Error('Nhập mã phòng.');
  if (state.rooms.some(r => r.code.trim().toUpperCase() === code.toUpperCase())) {
    throw new Error('Mã phòng đã tồn tại.');
  }
  if (typeof baseline !== 'number' || !Number.isFinite(baseline) || baseline < 0) {
    throw new Error('Chỉ số đầu không hợp lệ.');
  }
  const d = state.settings.defaults;
  const room = {
    id: uid('room'),
    code,
    rent: rent ?? d.rent,
    electricityRate: electricityRate ?? d.electricityRate,
    water: water ?? d.water,
    wifi: wifi ?? d.wifi,
    trash: trash ?? d.trash,
    tenant: null,
    baseline,
    baselineAt: baselineAt ?? now.toISOString()
  };
  state.rooms.push(room);
  return room;
}

export function updateRoom(state, roomId, patch) {
  const room = roomOf(state, roomId);
  if (patch.code !== undefined) {
    const code = String(patch.code).trim();
    if (!code) throw new Error('Nhập mã phòng.');
    if (state.rooms.some(r => r.id !== roomId && r.code.trim().toUpperCase() === code.toUpperCase())) {
      throw new Error('Mã phòng đã tồn tại.');
    }
    room.code = code;
  }
  for (const key of ['rent', 'electricityRate', 'water', 'wifi', 'trash']) {
    if (patch[key] !== undefined) {
      if (!Number.isFinite(patch[key]) || patch[key] < 0) throw new Error('Đơn giá không hợp lệ.');
      room[key] = patch[key];
    }
  }
  return room;
}

export function setTenant(state, roomId, tenant) {
  const room = roomOf(state, roomId);
  if (tenant === null) {
    room.tenant = null;
    return room;
  }
  const name = String(tenant.name ?? '').trim();
  if (!name) throw new Error('Nhập tên người thuê.');
  room.tenant = {name, phone: String(tenant.phone ?? '').trim()};
  return room;
}

export function setBaseline(state, roomId, index, now) {
  const room = roomOf(state, roomId);
  if (typeof index !== 'number' || !Number.isFinite(index) || index < 0) {
    throw new Error('Chỉ số đầu không hợp lệ.');
  }
  room.baseline = index;
  room.baselineAt = now.toISOString();
  return room;
}

function roomInvoices(state, roomId) {
  return state.invoices.filter(inv => inv.roomId === roomId);
}

function prevIndexOf(room, invoices) {
  let best = null;
  for (const inv of invoices) {
    if (inv.issuedAt >= room.baselineAt && (!best || inv.month > best.month)) best = inv;
  }
  return best ? best.index : room.baseline;
}

export function lastIndex(state, roomId) {
  const room = roomOf(state, roomId);
  return prevIndexOf(room, roomInvoices(state, roomId));
}

export function issueInvoice(state, roomId, month, index, now) {
  const room = roomOf(state, roomId);
  if (!room.tenant) throw new Error('Phòng chưa có người thuê.');
  if (typeof index !== 'number' || !Number.isFinite(index)) throw new Error('Chỉ số điện không hợp lệ.');
  const existing = state.invoices.find(inv => inv.roomId === roomId && inv.month === month);
  if (existing && existing.payments.length > 0) {
    throw new Error('Phiếu đã có thanh toán, không sửa được chỉ số.');
  }
  const others = state.invoices.filter(inv =>
    inv.roomId === roomId && !(inv.roomId === roomId && inv.month === month));
  const prev = prevIndexOf(room, others);
  if (index < prev) throw new Error('Chỉ số mới thấp hơn kỳ trước.');
  const usage = Math.round((index - prev) * 1000) / 1000;
  const items = [
    {label: 'Tiền phòng', amount: room.rent},
    {label: 'Điện', amount: Math.round(usage * room.electricityRate)},
    {label: 'Nước', amount: room.water},
    {label: 'Wi-Fi', amount: room.wifi},
    {label: 'Rác', amount: room.trash}
  ].filter(item => item.amount > 0 || item.label === 'Tiền phòng' || item.label === 'Điện');
  const invoice = existing ?? {
    id: uid('inv'),
    roomId,
    month,
    payments: []
  };
  invoice.tenantName = room.tenant.name;
  invoice.electricityRate = room.electricityRate;   // chốt đơn giá lúc lập phiếu
  invoice.prevIndex = prev;
  invoice.index = index;
  invoice.usage = usage;
  invoice.items = items;
  invoice.total = items.reduce((s, i) => s + i.amount, 0);
  invoice.issuedAt = now.toISOString();
  invoice.dueDate = vnDate(new Date(now.getTime() + state.settings.graceDays * DAY_MS));
  if (!existing) state.invoices.push(invoice);
  return invoice;
}

export function paid(inv) {
  return inv.payments.reduce((s, p) => s + p.amount, 0);
}

export function remaining(inv) {
  return inv.total - paid(inv);
}

export function priorDebt(state, roomId, month) {
  return roomInvoices(state, roomId)
    .filter(inv => inv.month < month)
    .reduce((s, inv) => s + remaining(inv), 0);
}

export function amountDue(state, inv) {
  return remaining(inv) + priorDebt(state, inv.roomId, inv.month);
}

export function roomOutstanding(state, roomId) {
  return roomInvoices(state, roomId).reduce((s, inv) => s + remaining(inv), 0);
}

export function collect(state, roomId, amount, method, now) {
  const room = roomOf(state, roomId);
  if (!Number.isInteger(amount) || amount <= 0) throw new Error('Số tiền không hợp lệ.');
  const outstanding = roomOutstanding(state, roomId);
  if (amount > outstanding) throw new Error('Số tiền lớn hơn số còn nợ.');
  if (method !== 'cash' && method !== 'transfer') throw new Error('Phương thức không hợp lệ.');
  const batchId = uid('pay');
  const at = now.toISOString();
  const allocations = [];
  let left = amount;
  const unpaid = roomInvoices(state, roomId)
    .filter(inv => remaining(inv) > 0)
    .sort((a, b) => a.month - b.month || a.issuedAt.localeCompare(b.issuedAt));
  for (const inv of unpaid) {
    if (left <= 0) break;
    const part = Math.min(left, remaining(inv));
    // Mỗi phần của cùng lần thu lưu chung số dư phòng ngay sau lần thu.
    inv.payments.push({id: uid('pmt'), batchId, amount: part, method, at,
      balanceAfter: outstanding - amount, roomCode: room.code});
    allocations.push({invoiceId: inv.id, amount: part});
    left -= part;
  }
  return {batchId, amount, method, at, allocations};
}

export function receiptForBatch(state, batchId) {
  const parts = state.invoices
    .flatMap(inv => inv.payments.filter(p => p.batchId === batchId)
      .map(p => ({inv, p})))
    .sort((a, b) => a.inv.month - b.inv.month);
  if (!batchId || !parts.length) throw new Error('Không tìm thấy lần thu.');
  const {inv, p} = parts[0];
  if (parts.some(x => x.inv.roomId !== inv.roomId
      || x.p.method !== p.method || x.p.at !== p.at)) {
    throw new Error('Dữ liệu lần thu không khớp.');
  }
  return {
    batchId,
    roomId: inv.roomId,
    roomCode: p.roomCode ?? roomOf(state, inv.roomId).code,
    at: p.at,
    method: p.method,
    amount: parts.reduce((n, x) => n + x.p.amount, 0),
    balanceAfter: p.balanceAfter ?? null,
    allocations: parts.map(({inv, p}) => ({invoiceId: inv.id, amount: p.amount}))
  };
}

export function voidBatch(state, batchId) {
  let total = 0;
  for (const inv of state.invoices) {
    const removed = inv.payments.filter(p => p.batchId === batchId);
    for (const p of removed) total += p.amount;
    if (removed.length) inv.payments = inv.payments.filter(p => p.batchId !== batchId);
  }
  if (total === 0) throw new Error('Không tìm thấy lần thu.');
  return total;
}

export function isOverdue(inv, today) {
  return remaining(inv) > 0 && today > inv.dueDate;
}

export function daysOverdue(inv, today) {
  if (!isOverdue(inv, today)) return 0;
  return Math.max(0, Math.round((Date.parse(today) - Date.parse(inv.dueDate)) / DAY_MS));
}

export function roomStatus(state, room, month, today) {
  const invoices = roomInvoices(state, room.id);
  const outstanding = invoices.reduce((s, inv) => s + remaining(inv), 0);
  if (!room.tenant && outstanding === 0) return 'vacant';
  if (invoices.some(inv => isOverdue(inv, today))) return 'overdue';
  if (room.tenant && !invoices.some(inv => inv.month === month)) return 'pending';
  if (outstanding > 0) return 'unpaid';
  return 'paid';
}

export function monthSummary(state, month, today) {
  let billed = 0, collected = 0, cash = 0, transfer = 0;
  for (const inv of state.invoices) {
    if (inv.month === month) billed += inv.total;
    for (const p of inv.payments) {
      if (monthKey(new Date(p.at)) === month) {
        collected += p.amount;
        if (p.method === 'cash') cash += p.amount; else transfer += p.amount;
      }
    }
  }
  const outstanding = state.invoices.reduce((s, inv) => s + remaining(inv), 0);
  const debtors = state.rooms
    .map(room => {
      const invoices = roomInvoices(state, room.id);
      const due = invoices.reduce((s, inv) => s + remaining(inv), 0);
      const days = invoices.reduce((m, inv) => Math.max(m, daysOverdue(inv, today)), 0);
      const last = invoices.reduce((a, b) => !a || b.month > a.month ? b : a, null);
      return {
        roomId: room.id,
        code: room.code,
        tenantName: room.tenant?.name ?? last?.tenantName ?? '',
        due,
        daysOverdue: days
      };
    })
    .filter(d => d.due > 0)
    .sort((a, b) => b.daysOverdue - a.daysOverdue || b.due - a.due);
  return {billed, collected, cash, transfer, outstanding, debtors};
}

export function seedDemo(state, now) {
  const month = monthKey(now);
  const prev = prevMonth(month);
  const py = Math.floor(prev / 100), pm = prev % 100;
  const midPrev = new Date(Date.UTC(py, pm - 1, 15, 3));
  const latePrev = new Date(Date.UTC(py, pm - 1, 24, 3));
  const names = ['Khách mẫu A', 'Khách mẫu B', 'Khách mẫu C', 'Khách mẫu D',
    'Khách mẫu E', 'Khách mẫu F', 'Khách mẫu G', 'Khách mẫu H'];
  const firstOfPrev = new Date(Date.UTC(py, pm - 1, 1, -7));
  const mk = (i, opts) => addRoom(state, {code: 'P' + (i + 1), baselineAt: firstOfPrev.toISOString(), ...opts}, now);
  // P1: overdue, unpaid invoice last month
  const r1 = mk(0, {baseline: 1200});
  setTenant(state, r1.id, {name: names[0], phone: '0901000001'});
  issueInvoice(state, r1.id, prev, 1248, midPrev);
  // P2: last month paid in full (cash)
  const r2 = mk(1, {baseline: 800});
  setTenant(state, r2.id, {name: names[1], phone: '0901000002'});
  issueInvoice(state, r2.id, prev, 861, midPrev);
  collect(state, r2.id, roomOutstanding(state, r2.id), 'cash', latePrev);
  // P3: this month billed, unpaid, not yet due
  const r3 = mk(2, {baseline: 1500});
  setTenant(state, r3.id, {name: names[2], phone: '0901000003'});
  issueInvoice(state, r3.id, month, 1538, now);
  // P4: tenant, no invoice yet this month
  const r4 = mk(3, {baseline: 1000});
  setTenant(state, r4.id, {name: names[3], phone: '0901000004'});
  // P5: this month billed and paid (transfer)
  const r5 = mk(4, {baseline: 640});
  setTenant(state, r5.id, {name: names[4], phone: '0901000005'});
  issueInvoice(state, r5.id, month, 690, now);
  collect(state, r5.id, roomOutstanding(state, r5.id), 'transfer', now);
  // P6: vacant
  mk(5, {baseline: 0});
  // P7: last month partially paid, remainder overdue
  const r7 = mk(6, {baseline: 300});
  setTenant(state, r7.id, {name: names[6], phone: '0901000007'});
  issueInvoice(state, r7.id, prev, 352, midPrev);
  collect(state, r7.id, 500000, 'cash', latePrev);
  // P8: vacant
  mk(7, {baseline: 0});
  state.settings.demo = true;
  return state;
}
