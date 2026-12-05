import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { crc16, vietQRPayload, transferContent } from '../public/vietqr.js';

const require = createRequire(import.meta.url);
const qrcodeSrc = readFileSync(new URL('../public/vendor/qrcode.js', import.meta.url), 'utf8');
const qrcodeSandbox = {module: {exports: {}}};
qrcodeSandbox.exports = qrcodeSandbox.module.exports;
vm.runInNewContext(qrcodeSrc, qrcodeSandbox);
const qrcode = qrcodeSandbox.module.exports;
const jsQR = require('jsqr');

const V1 = '00020101021138570010A00000072701270006970403011300110123456780208QRIBFTTA53037045802VN63049E6F';
const V2 = '00020101021238570010A00000072701270006970403011300110123456780208QRIBFTTA5303704540717680005802VN62210817PHONG N2 T12 2026630400A5';
const V3 = '00020101021238570010A00000072701270006970403011300110123456780208QRIBFTTA53037045405500005802VN63041098';
const V4 = '00020101021238530010A0000007270123000697042201091234567890208QRIBFTTA5303704540721255005802VN62210817PHONG A10 T1 20276304D38E';

test('crc16 CCITT-FALSE', () => {
  assert.equal(crc16('123456789'), '29B1');
});

test('payload vectors', () => {
  assert.equal(vietQRPayload({bin: '970403', account: '0011012345678'}), V1);
  assert.equal(vietQRPayload({bin: '970403', account: '0011012345678', amount: 1768000, content: 'PHONG N2 T12 2026'}), V2);
  assert.equal(vietQRPayload({bin: '970403', account: '0011012345678', amount: 50000}), V3);
  assert.equal(vietQRPayload({bin: '970422', account: '123456789', amount: 2125500, content: 'PHONG A10 T1 2027'}), V4);
});

test('validation throws', () => {
  assert.throws(() => vietQRPayload({bin: '12345', account: '1'}));
  assert.throws(() => vietQRPayload({bin: '970403', account: ''}));
  assert.throws(() => vietQRPayload({bin: '970403', account: 'a'.repeat(20)}));
  assert.throws(() => vietQRPayload({bin: '970403', account: '1', amount: -1}));
  assert.throws(() => vietQRPayload({bin: '970403', account: '1', amount: 1.5}));
  assert.throws(() => vietQRPayload({bin: '970403', account: '1', content: 'a'}));
  assert.throws(() => vietQRPayload({bin: '970403', account: '1', content: 'X'.repeat(26)}));
});

test('transferContent', () => {
  assert.equal(transferContent('N2', 202612), 'PHONG N2 T12 2026');
  assert.equal(transferContent('A10', 202701), 'PHONG A10 T1 2027');
  assert.equal(transferContent('Đô 7', 202603), 'PHONG DO7 T3 2026');
  assert.equal(transferContent('phòng-đẹp 12345', 202601).length <= 25, true);
});

test('QR round trip decodes to V2 payload', () => {
  const qr = qrcode(0, 'M');
  qr.addData(V2);
  qr.make();
  const n = qr.getModuleCount();
  const scale = 4, quiet = 4;
  const size = (n + quiet * 2) * scale;
  const data = new Uint8ClampedArray(size * size * 4);
  data.fill(255);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!qr.isDark(r, c)) continue;
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const px = (quiet + c) * scale + dx;
          const py = (quiet + r) * scale + dy;
          const off = (py * size + px) * 4;
          data[off] = data[off + 1] = data[off + 2] = 0;
        }
      }
    }
  }
  const decoded = jsQR(data, size, size);
  assert.equal(decoded?.data, V2);
});
