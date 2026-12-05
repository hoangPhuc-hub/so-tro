import { paid, remaining, priorDebt, amountDue, roomOutstanding, monthLabel, vnDate, daysOverdue } from './ledger.js';
import { vietQRPayload, transferContent } from './vietqr.js';

const W = 1080;
const PAD = 72;
const fmt = new Intl.NumberFormat('vi-VN');
const fmt3 = new Intl.NumberFormat('vi-VN', {maximumFractionDigits: 3});
const money = v => fmt.format(v) + ' đ';
const idx = v => fmt3.format(v);

function ddmmyyyy(d) {
  const [y, m, dd] = d.split('-');
  return `${dd}/${m}/${y}`;
}

const ascii = s => String(s).normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/đ/g, 'd').replace(/Đ/g, 'D')
  .replace(/[^A-Za-z0-9]/g, '') || 'phong';

const PREFIX = {invoice: 'phieu', reminder: 'nhac', receipt: 'biennhan'};

export function slipFileName(kind, roomCode, month) {
  const y = Math.floor(month / 100), m = month % 100;
  return `${PREFIX[kind] ?? 'phieu'}-${ascii(roomCode)}-${y}-${m}.png`;
}

function rowHeight(r) {
  switch (r.t) {
    case 'band': return 150;
    case 'title': return 96;
    case 'big': return 120;
    case 'qr': return r.size + 24;
    case 'gap': return r.h ?? 28;
    case 'divider': return 44;
    case 'small': return 48;
    default: return 56;
  }
}

function drawQR(ctx, payload, x, y, size) {
  const qr = globalThis.qrcode(0, 'M');
  qr.addData(payload);
  qr.make();
  const n = qr.getModuleCount();
  const cell = size / (n + 8);
  const off = x + (W - 2 * PAD - size) / 2 + cell * 4;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x + (W - 2 * PAD - size) / 2, y, size, size);
  ctx.fillStyle = '#1a1a1a';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) {
        ctx.fillRect(Math.floor(off + c * cell), Math.floor(y + cell * (4 + r)),
          Math.ceil(cell), Math.ceil(cell));
      }
    }
  }
}

function drawRows(rows) {
  const hasBand = rows[0]?.t === 'band';
  const height = (hasBand ? 0 : PAD) + rows.reduce((s, r) => s + rowHeight(r), 0) + PAD;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, height);
  let y = hasBand ? 0 : PAD;
  for (const r of rows) {
    const h = rowHeight(r);
    switch (r.t) {
      case 'band':
        ctx.fillStyle = '#145c39';
        ctx.fillRect(0, y, W, h);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 58px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(r.text, W / 2, y + h / 2);
        break;
      case 'title':
        ctx.fillStyle = '#202d23';
        ctx.font = '700 58px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(r.text, W / 2, y + h / 2);
        break;
      case 'text':
      case 'small':
        ctx.fillStyle = r.color ?? '#2a332c';
        ctx.font = `${r.bold ? 650 : 400} ${r.t === 'small' ? 34 : 40}px system-ui, sans-serif`;
        ctx.textAlign = r.align ?? 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(r.text, r.align === 'center' ? W / 2 : r.align === 'right' ? W - PAD : PAD, y + h / 2);
        break;
      case 'pair':
        ctx.fillStyle = r.color ?? '#2a332c';
        ctx.font = `400 40px system-ui, sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(r.pair[0], PAD, y + h / 2);
        ctx.font = '650 40px system-ui, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(r.pair[1], W - PAD, y + h / 2);
        break;
      case 'big':
        ctx.fillStyle = '#145c39';
        ctx.font = '800 64px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(r.text, W / 2, y + h / 2);
        break;
      case 'divider':
        ctx.strokeStyle = '#c9c5b8';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 8]);
        ctx.beginPath();
        ctx.moveTo(PAD, y + h / 2);
        ctx.lineTo(W - PAD, y + h / 2);
        ctx.stroke();
        ctx.setLineDash([]);
        break;
      case 'qr':
        drawQR(ctx, r.payload, PAD, y + 12, r.size);
        break;
    }
    y += h;
  }
  return canvas;
}

function invoiceRows(state, invoice, kind, today) {
  const room = state.rooms.find(r => r.id === invoice.roomId);
  const debt = priorDebt(state, invoice.roomId, invoice.month);
  const due = amountDue(state, invoice);
  const got = paid(invoice);
  const rows = [
    {t: 'band', text: kind === 'reminder' ? 'NHẮC THANH TOÁN' : 'PHIẾU THU TIỀN PHÒNG'},
  ];
  if (kind === 'reminder') {
    rows.push({t: 'gap', h: 18}, {t: 'text', align: 'center', bold: true, color: '#b3261e',
      text: `Đã quá hạn ${daysOverdue(invoice, today)} ngày`});
  }
  if (state.settings.landlord) {
    rows.push({t: 'small', align: 'center', text: state.settings.landlord});
  } else {
    rows.push({t: 'gap', h: 18});
  }
  rows.push(
    {t: 'text', align: 'center', bold: true, text: `Phòng ${room.code} · ${monthLabel(invoice.month)}`},
    {t: 'text', align: 'center', text: `Người thuê: ${invoice.tenantName}`},
    {t: 'gap', h: 20},
    {t: 'text', text: `Chỉ số điện: ${idx(invoice.prevIndex)} → ${idx(invoice.index)} (${idx(invoice.usage)} số)`},
    {t: 'gap', h: 8}
  );
  for (const item of invoice.items) rows.push({t: 'pair', pair: [item.label, money(item.amount)]});
  if (debt > 0) rows.push({t: 'pair', pair: ['Nợ kỳ trước', money(debt)]});
  if (got > 0) rows.push({t: 'pair', color: '#2c6e31', pair: ['Đã thanh toán', '-' + money(got)]});
  rows.push(
    {t: 'divider'},
    {t: 'big', text: `CẦN THANH TOÁN: ${money(due)}`},
    {t: 'text', align: 'center', text: `Hạn đóng: ${ddmmyyyy(invoice.dueDate)}`}
  );
  const bank = state.settings.bank;
  if (bank && due > 0) {
    const content = transferContent(room.code, invoice.month);
    const payload = vietQRPayload({bin: bank.bin, account: bank.account, amount: due, content});
    rows.push(
      {t: 'gap', h: 24},
      {t: 'qr', payload, size: 560},
      {t: 'small', align: 'center', text: bank.bankName},
      {t: 'text', align: 'center', bold: true, text: bank.account},
      {t: 'text', align: 'center', text: bank.holder},
      {t: 'small', align: 'center', text: `Nội dung: ${content}`}
    );
  }
  return rows;
}

function receiptRows(state, batch) {
  const inv = state.invoices.find(i => i.id === batch.allocations[0]?.invoiceId);
  const room = inv && state.rooms.find(r => r.id === inv.roomId);
  const left = inv ? roomOutstanding(state, inv.roomId) : 0;
  const rows = [
    {t: 'band', text: 'BIÊN NHẬN'},
    {t: 'gap', h: 18},
    {t: 'text', align: 'center', bold: true,
      text: `Phòng ${room?.code ?? ''} · ${ddmmyyyy(vnDate(new Date(batch.at)))}`},
  ];
  if (inv) rows.push({t: 'text', align: 'center', text: `Người thuê: ${inv.tenantName}`});
  rows.push(
    {t: 'gap', h: 20},
    {t: 'pair', pair: ['Số tiền đã thu', money(batch.amount)]},
    {t: 'pair', pair: ['Hình thức', batch.method === 'cash' ? 'Tiền mặt' : 'Chuyển khoản']},
    {t: 'divider'},
    {t: 'big', text: left > 0 ? `Còn nợ: ${money(left)}` : 'Đã thanh toán đủ'}
  );
  return rows;
}

export function renderSlip({kind, state, invoice, batch, today}) {
  const rows = kind === 'receipt'
    ? receiptRows(state, batch)
    : invoiceRows(state, invoice, kind, today);
  const canvas = drawRows(rows);
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Không tạo được ảnh phiếu.')), 'image/png');
  });
}
