export function crc16(str) {
  let crc = 0xFFFF;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function tlv(id, value) {
  return id + String(value.length).padStart(2, '0') + value;
}

export function vietQRPayload({bin, account, amount = 0, content = ''}) {
  if (!/^\d{6}$/.test(String(bin))) throw new Error('Mã ngân hàng (BIN) phải gồm 6 chữ số.');
  if (!/^[0-9A-Za-z]{1,19}$/.test(String(account))) throw new Error('Số tài khoản không hợp lệ.');
  if (!Number.isSafeInteger(amount) || amount < 0) throw new Error('Số tiền không hợp lệ.');
  if (!/^[A-Z0-9 ]{0,25}$/.test(content)) throw new Error('Nội dung chuyển khoản không hợp lệ.');
  const consumer = tlv('00', String(bin)) + tlv('01', String(account));
  const template = tlv('00', 'A000000727') + tlv('01', consumer) + tlv('02', 'QRIBFTTA');
  let payload = tlv('00', '01') + tlv('01', amount > 0 ? '12' : '11') +
    tlv('38', template) + tlv('53', '704');
  if (amount > 0) payload += tlv('54', String(amount));
  payload += tlv('58', 'VN');
  if (content) payload += tlv('62', tlv('08', content));
  payload += '6304';
  return payload + crc16(payload);
}

export function transferContent(roomCode, month) {
  const y = Math.floor(month / 100);
  const m = month % 100;
  const code = String(roomCode).normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toUpperCase().replace(/[^A-Z0-9]/g, '');
  return `PHONG ${code} T${m} ${y}`.slice(0, 25);
}
