import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../public/ledger.js';

function mkState() {
  const state = L.emptyState();
  const room = L.addRoom(state, {code: 'N2', baseline: 1000, baselineAt: '2026-11-01T00:00:00Z'}, new Date('2026-11-01T00:00:00Z'));
  L.setTenant(state, room.id, {name: 'Khách thử A', phone: '0900000000'});
  return {state, room};
}

test('monthKey at VN month boundary', () => {
  assert.equal(L.monthKey(new Date('2026-11-30T16:59:59Z')), 202611);
  assert.equal(L.monthKey(new Date('2026-11-30T17:30:00Z')), 202612);
  assert.equal(L.monthLabel(202612), 'Tháng 12/2026');
  assert.equal(L.prevMonth(202601), 202512);
  assert.equal(L.prevMonth(202612), 202611);
});

test('parseReading rules', () => {
  assert.equal(L.parseReading('1345'), 1345);
  assert.equal(L.parseReading('1345,5'), 1345.5);
  assert.equal(L.parseReading('1345.125'), 1345.125);
  assert.equal(L.parseReading('123456789'), null);
  assert.equal(L.parseReading('12.3456'), null);
  assert.equal(L.parseReading('abc'), null);
});

test('electricity rounding', () => {
  const {state, room} = mkState();
  const inv = L.issueInvoice(state, room.id, 202612, 1048, new Date('2026-12-05T03:00:00Z'));
  assert.equal(inv.usage, 48);
  assert.equal(inv.items.find(i => i.label === 'Điện').amount, 168000);
  assert.equal(inv.total, 1500000 + 168000 + 50000 + 30000 + 20000);
});

test('electricity rounding with decimals', () => {
  const {state, room} = mkState();
  const inv = L.issueInvoice(state, room.id, 202612, 1012.5, new Date('2026-12-05T03:00:00Z'));
  assert.equal(inv.usage, 12.5);
  assert.equal(inv.items.find(i => i.label === 'Điện').amount, 43750);
});

test('issue rejects lower index and vacant room', () => {
  const {state, room} = mkState();
  assert.throws(() => L.issueInvoice(state, room.id, 202612, 999, new Date()), /thấp hơn/);
  const vacant = L.addRoom(state, {code: 'N3', baseline: 0}, new Date());
  assert.throws(() => L.issueInvoice(state, vacant.id, 202612, 100, new Date()), /người thuê/);
});

test('re-issue replaces unpaid invoice, refused after payment', () => {
  const {state, room} = mkState();
  const now = new Date('2026-12-05T03:00:00Z');
  const inv = L.issueInvoice(state, room.id, 202612, 1048, now);
  const again = L.issueInvoice(state, room.id, 202612, 1050, now);
  assert.equal(again.id, inv.id);
  assert.equal(again.index, 1050);
  assert.equal(state.invoices.length, 1);
  L.collect(state, room.id, 100000, 'cash', now);
  assert.throws(() => L.issueInvoice(state, room.id, 202612, 1060, now), /thanh toán/);
});

test('dueDate uses graceDays', () => {
  const {state, room} = mkState();
  const inv = L.issueInvoice(state, room.id, 202612, 1048, new Date('2026-12-05T20:00:00Z'));
  // 2026-12-06 03:00 VN + 5 days = 2026-12-11
  assert.equal(inv.dueDate, '2026-12-11');
});

test('priorDebt and amountDue with two unpaid months', () => {
  const {state, room} = mkState();
  const nov = L.issueInvoice(state, room.id, 202611, 1048, new Date('2026-11-05T03:00:00Z'));
  const dec = L.issueInvoice(state, room.id, 202612, 1090, new Date('2026-12-05T03:00:00Z'));
  assert.equal(L.priorDebt(state, room.id, 202612), nov.total);
  assert.equal(L.amountDue(state, dec), dec.total + nov.total);
  assert.equal(L.amountDue(state, nov), nov.total);
});

test('collect FIFO across invoices with partial remainder', () => {
  const {state, room} = mkState();
  const nov = L.issueInvoice(state, room.id, 202611, 1048, new Date('2026-11-05T03:00:00Z'));
  const dec = L.issueInvoice(state, room.id, 202612, 1090, new Date('2026-12-05T03:00:00Z'));
  assert.equal(nov.total, 1768000);
  assert.equal(dec.total, 1747000);
  const batch = L.collect(state, room.id, 2000000, 'cash', new Date('2026-12-10T03:00:00Z'));
  assert.equal(L.remaining(nov), 0);
  assert.equal(L.paid(dec), 232000);
  assert.equal(L.roomOutstanding(state, room.id), dec.total - 232000);
  assert.equal(batch.allocations.length, 2);
  assert.equal(nov.payments[0].batchId, dec.payments[0].batchId);
});

test('collect rejects bad amounts', () => {
  const {state, room} = mkState();
  L.issueInvoice(state, room.id, 202612, 1048, new Date('2026-12-05T03:00:00Z'));
  const now = new Date('2026-12-10T03:00:00Z');
  assert.throws(() => L.collect(state, room.id, 0, 'cash', now), /không hợp lệ/);
  assert.throws(() => L.collect(state, room.id, -5, 'cash', now), /không hợp lệ/);
  assert.throws(() => L.collect(state, room.id, 100.5, 'cash', now), /không hợp lệ/);
  assert.throws(() => L.collect(state, room.id, 99999999, 'cash', now), /lớn hơn/);
});

test('voidBatch restores FIFO-split payments', () => {
  const {state, room} = mkState();
  const nov = L.issueInvoice(state, room.id, 202611, 1048, new Date('2026-11-05T03:00:00Z'));
  const dec = L.issueInvoice(state, room.id, 202612, 1090, new Date('2026-12-05T03:00:00Z'));
  const batch = L.collect(state, room.id, 2000000, 'cash', new Date('2026-12-10T03:00:00Z'));
  assert.equal(L.remaining(nov), 0);
  assert.equal(L.paid(dec), 232000);
  const removed = L.voidBatch(state, batch.batchId);
  assert.equal(removed, 2000000);
  assert.equal(L.remaining(nov), nov.total);
  assert.equal(L.remaining(dec), dec.total);
  assert.equal(L.roomOutstanding(state, room.id), nov.total + dec.total);
});

test('voidBatch throws on unknown batch', () => {
  const {state} = mkState();
  assert.throws(() => L.voidBatch(state, 'pay-nonexistent'), /Không tìm thấy/);
});

test('isOverdue boundary', () => {
  const {state, room} = mkState();
  const inv = L.issueInvoice(state, room.id, 202612, 1048, new Date('2026-12-05T20:00:00Z'));
  assert.equal(inv.dueDate, '2026-12-11');
  assert.equal(L.isOverdue(inv, '2026-12-11'), false);
  assert.equal(L.isOverdue(inv, '2026-12-12'), true);
  assert.equal(L.daysOverdue(inv, '2026-12-14'), 3);
});

test('roomStatus precedence', () => {
  const {state, room} = mkState();
  assert.equal(L.roomStatus(state, room, 202612, '2026-12-05'), 'pending');
  const inv = L.issueInvoice(state, room.id, 202612, 1048, new Date('2026-12-01T20:00:00Z'));
  assert.equal(L.roomStatus(state, room, 202612, '2026-12-05'), 'unpaid');
  assert.equal(L.roomStatus(state, room, 202612, '2026-12-20'), 'overdue');
  L.collect(state, room.id, inv.total, 'cash', new Date('2026-12-20T03:00:00Z'));
  assert.equal(L.roomStatus(state, room, 202612, '2026-12-20'), 'paid');
  const vacant = L.addRoom(state, {code: 'N9', baseline: 0}, new Date());
  assert.equal(L.roomStatus(state, vacant, 202612, '2026-12-20'), 'vacant');
});

test('monthSummary cash/transfer split and debtor ordering', () => {
  const state = L.emptyState();
  const mkRoom = (code, name, baseline) => {
    const r = L.addRoom(state, {code, baseline, baselineAt: '2026-11-01T00:00:00Z'}, new Date());
    L.setTenant(state, r.id, {name});
    return r;
  };
  const a = mkRoom('P1', 'A', 1000);
  const b = mkRoom('P2', 'B', 1000);
  const aNov = L.issueInvoice(state, a.id, 202611, 1048, new Date('2026-11-05T03:00:00Z'));
  const bNov = L.issueInvoice(state, b.id, 202611, 1048, new Date('2026-11-05T03:00:00Z'));
  const bDec = L.issueInvoice(state, b.id, 202612, 1090, new Date('2026-12-05T03:00:00Z'));
  L.collect(state, a.id, 500000, 'cash', new Date('2026-12-03T03:00:00Z'));
  L.collect(state, b.id, 300000, 'transfer', new Date('2026-12-04T03:00:00Z'));
  const s = L.monthSummary(state, 202612, '2026-12-10');
  assert.equal(s.collected, 800000);
  assert.equal(s.cash, 500000);
  assert.equal(s.transfer, 300000);
  assert.equal(s.billed, bDec.total);
  assert.equal(s.outstanding, (aNov.total - 500000) + (bNov.total - 300000) + bDec.total);
  // same overdue days (30): larger total debt first
  assert.equal(s.debtors[0].roomId, b.id);
  assert.equal(s.debtors[1].roomId, a.id);
  assert.equal(s.debtors[0].daysOverdue, 30);
  assert.equal(s.debtors[1].daysOverdue, 30);
});

test('lastIndex after setBaseline', () => {
  const {state, room} = mkState();
  L.issueInvoice(state, room.id, 202611, 1048, new Date('2026-11-05T03:00:00Z'));
  assert.equal(L.lastIndex(state, room.id), 1048);
  L.setBaseline(state, room.id, 10, new Date('2026-12-05T02:00:00Z'));
  assert.equal(L.lastIndex(state, room.id), 10);
  const inv = L.issueInvoice(state, room.id, 202612, 20, new Date('2026-12-05T03:00:00Z'));
  assert.equal(inv.prevIndex, 10);
  assert.equal(L.lastIndex(state, room.id), 20);
});

test('setBaseline after invoice excludes it from prev index', () => {
  const state = L.emptyState();
  const room = L.addRoom(state, {code: 'N2', baseline: 0}, new Date('2026-11-01T00:00:00Z'));
  L.setTenant(state, room.id, {name: 'A'});
  L.issueInvoice(state, room.id, 202612, 1345, new Date('2026-12-01T03:00:00Z'));
  assert.equal(L.lastIndex(state, room.id), 1345);
  L.setBaseline(state, room.id, 0, new Date('2026-12-10T03:00:00Z'));
  assert.equal(L.lastIndex(state, room.id), 0);
  const jan = L.issueInvoice(state, room.id, 202701, 40, new Date('2027-01-05T03:00:00Z'));
  assert.equal(jan.usage, 40);
});

test('setBaseline then re-issue same month recomputes usage', () => {
  const state = L.emptyState();
  const room = L.addRoom(state, {code: 'N2', baseline: 0}, new Date('2026-11-01T00:00:00Z'));
  L.setTenant(state, room.id, {name: 'A'});
  const inv = L.issueInvoice(state, room.id, 202612, 1345, new Date('2026-12-05T03:00:00Z'));
  assert.equal(inv.usage, 1345);
  L.setBaseline(state, room.id, 1297, new Date('2026-12-10T03:00:00Z'));
  const re = L.issueInvoice(state, room.id, 202612, 1345, new Date('2026-12-10T04:00:00Z'));
  assert.equal(re.usage, 48);
  assert.equal(re.items.find(i => i.label === 'Điện').amount, 168000);
  assert.equal(L.lastIndex(state, room.id), 1345);
});

test('seedDemo fills all screens', () => {
  const state = L.emptyState();
  L.seedDemo(state, new Date('2026-12-10T03:00:00Z'));
  assert.equal(state.settings.demo, true);
  assert.equal(state.rooms.length, 8);
  const s = L.monthSummary(state, 202612, '2026-12-10');
  assert.ok(s.outstanding > 0);
  assert.ok(s.debtors.length > 0);
  assert.ok(s.debtors.some(d => d.daysOverdue > 0));
  assert.ok(state.rooms.some(r => L.roomStatus(state, r, 202612, '2026-12-10') === 'pending'));
  assert.ok(state.rooms.some(r => L.roomStatus(state, r, 202612, '2026-12-10') === 'vacant'));
});

test('receiptForBatch: FIFO split snapshot, immutable balance, JSON round-trip', () => {
  const {state, room} = mkState();
  const nov = L.issueInvoice(state, room.id, 202611, 1048, new Date('2026-11-05T03:00:00Z'));
  const dec = L.issueInvoice(state, room.id, 202612, 1090, new Date('2026-12-05T03:00:00Z'));
  assert.equal(nov.total, 1768000);
  assert.equal(dec.total, 1747000);
  const batch = L.collect(state, room.id, 2000000, 'cash', new Date('2026-12-10T03:00:00Z'));
  assert.equal(L.roomOutstanding(state, room.id), 1515000);

  const rc = L.receiptForBatch(JSON.parse(JSON.stringify(state)), batch.batchId);
  assert.equal(rc.batchId, batch.batchId);
  assert.equal(rc.roomId, room.id);
  assert.equal(rc.roomCode, 'N2');
  assert.equal(rc.method, 'cash');
  assert.equal(rc.amount, 2000000);
  assert.equal(rc.balanceAfter, 1515000);
  assert.deepEqual(rc.allocations, [
    {invoiceId: nov.id, amount: 1768000},
    {invoiceId: dec.id, amount: 232000}
  ]);

  // Thu nốt phần còn lại — biên nhận lần đầu phải giữ nguyên số dư lúc thu.
  L.collect(state, room.id, 1515000, 'transfer', new Date('2026-12-11T03:00:00Z'));
  assert.equal(L.roomOutstanding(state, room.id), 0);
  const rc1 = L.receiptForBatch(state, batch.batchId);
  assert.equal(rc1.amount, 2000000);
  assert.equal(rc1.balanceAfter, 1515000);
  assert.equal(rc1.method, 'cash');
});

test('receiptForBatch survives tenant/price/room changes (snapshot isolation)', () => {
  const {state, room} = mkState();
  L.issueInvoice(state, room.id, 202612, 1048, new Date('2026-12-05T03:00:00Z'));
  const batch = L.collect(state, room.id, 500000, 'cash', new Date('2026-12-10T03:00:00Z'));
  const before = L.receiptForBatch(state, batch.batchId);
  assert.equal(before.balanceAfter, 1268000);

  L.setTenant(state, room.id, {name: 'Người thuê khác', phone: '0999'});
  L.updateRoom(state, room.id, {code: 'X9', rent: 9999999, electricityRate: 99999});
  const after = L.receiptForBatch(state, batch.batchId);
  assert.equal(after.amount, 500000);
  assert.equal(after.balanceAfter, 1268000);
  assert.equal(after.roomCode, 'N2');           // chốt lúc thu, không theo mã mới
  assert.deepEqual(after.allocations, before.allocations);
  // Tên khách trên phiếu là snapshot lúc lập — không đổi theo người thuê hiện tại.
  assert.equal(state.invoices[0].tenantName, 'Khách thử A');
});

test('receiptForBatch throws after void; legacy records give null balance', () => {
  const {state, room} = mkState();
  L.issueInvoice(state, room.id, 202612, 1048, new Date('2026-12-05T03:00:00Z'));
  const batch = L.collect(state, room.id, 500000, 'cash', new Date('2026-12-10T03:00:00Z'));
  assert.equal(L.receiptForBatch(state, batch.batchId).balanceAfter, 1268000);
  L.voidBatch(state, batch.batchId);
  assert.throws(() => L.receiptForBatch(state, batch.batchId), /Không tìm thấy/);

  const batch2 = L.collect(state, room.id, 500000, 'cash', new Date('2026-12-11T03:00:00Z'));
  // Giả lập bản ghi cũ chưa có snapshot.
  for (const inv of state.invoices) {
    for (const p of inv.payments) { delete p.balanceAfter; delete p.roomCode; }
  }
  const rc = L.receiptForBatch(state, batch2.batchId);
  assert.equal(rc.balanceAfter, null);
  assert.equal(rc.roomCode, 'N2');   // fallback sang mã phòng hiện tại
  assert.equal(rc.amount, 500000);
});

test('collect stamps balanceAfter/roomCode on every allocated record', () => {
  const {state, room} = mkState();
  L.issueInvoice(state, room.id, 202611, 1048, new Date('2026-11-05T03:00:00Z'));
  L.issueInvoice(state, room.id, 202612, 1090, new Date('2026-12-05T03:00:00Z'));
  L.collect(state, room.id, 1000000, 'cash', new Date('2026-12-10T03:00:00Z'));
  for (const inv of state.invoices) {
    for (const p of inv.payments) {
      assert.equal(p.balanceAfter, 2515000);
      assert.equal(p.roomCode, 'N2');
    }
  }
});

test('issueInvoice snapshots electricityRate at issue time', () => {
  const {state, room} = mkState();
  const inv = L.issueInvoice(state, room.id, 202612, 1048, new Date('2026-12-05T03:00:00Z'));
  assert.equal(inv.electricityRate, 3500);
  L.updateRoom(state, room.id, {electricityRate: 4000});
  const inv2 = L.issueInvoice(state, room.id, 202701, 1100, new Date('2027-01-05T03:00:00Z'));
  assert.equal(inv2.electricityRate, 4000);
  assert.equal(inv.electricityRate, 3500);
});

test('addRoom validates code uniqueness', () => {
  const {state} = mkState();
  assert.throws(() => L.addRoom(state, {code: ' n2 '}, new Date()), /tồn tại/);
  assert.throws(() => L.addRoom(state, {code: ' '}, new Date()), /mã phòng/i);
});
