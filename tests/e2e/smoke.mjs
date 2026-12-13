import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { PNG } from 'pngjs';
import * as L from '../../public/ledger.js';
import { vietQRPayload, transferContent } from '../../public/vietqr.js';
import { importBackup } from '../../public/store.js';

const require = createRequire(import.meta.url);
const jsQR = require('jsqr');

const BASE = 'http://localhost:8766';
// Mỗi lần chạy một thư mục artifacts mới — không ghi đè kết quả cũ.
const ARTROOT = new URL('../../artifacts/', import.meta.url).pathname;
mkdirSync(ARTROOT, {recursive: true});
const ART = mkdtempSync(join(ARTROOT, 'smoke-')) + '/';

const errors = [];
const browser = await chromium.launch();
const page = await browser.newPage({viewport: {width: 390, height: 844}});
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('dialog', d => { errors.push('native dialog: ' + d.message()); d.dismiss(); });

const noToasts = () => page.waitForFunction(
  () => !document.getElementById('toast-root').children.length, null,
  {timeout: 6000}).catch(() => {});
const shot = async name => {
  await noToasts();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({path: ART + name + '.png', animations: 'disabled'});
};
const shotBottom = async name => {
  await noToasts();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.screenshot({path: ART + name + '.png', fullPage: false});
};
const shotDialog = async name => {
  await noToasts();
  await page.waitForTimeout(350);
  await page.screenshot({path: ART + name + '.png', fullPage: false});
};
const waitSlip = sel => page.waitForFunction(s =>
  document.querySelector(s)?.src.startsWith('blob:'), sel);
const waitReceipt = () => page.waitForFunction(() => {
  const imgs = document.querySelectorAll('img.slip');
  return imgs.length >= 2 && imgs[1].src.startsWith('blob:');
});
// Sau mỗi lần thu tiền mặt app tự mở tờ biên nhận giấy — đóng lại để đi tiếp.
const closeLedgerSheet = async () => {
  await page.waitForSelector('dialog.ledger-sheet');
  await page.locator('dialog.ledger-sheet')
    .getByRole('button', {name: 'Đóng', exact: true}).click();
};
const tab = name => page.getByLabel('Điều hướng chính').getByRole('link', {name});

try {
  // 1. First run -> demo data
  await page.goto(BASE + '/');
  await shot('00-first-run');
  await page.getByRole('button', {name: 'Xem thử với dữ liệu mẫu'}).click();
  await page.waitForSelector('.room-card');
  await shot('01-home-demo');

  // 2. Open room with tenant, no invoice this month (P4 in seedDemo)
  await page.locator('.room-card', {hasText: 'P4'}).click();
  await page.waitForSelector('text=Chỉ số mới');
  await shot('02-room-top');
  await shotBottom('02b-room-scrolled');

  // 3. Type new index -> Lập phiếu
  const prev = await page.locator('text=Chỉ số kỳ trước:').textContent();
  assert.match(prev, /1\.000/);
  await page.locator('label.field:has-text("Chỉ số mới") input').fill('1052');
  await page.getByRole('button', {name: 'Lập phiếu'}).click();
  await page.waitForFunction(() => location.hash.startsWith('#/invoice/'));
  const invoiceUrl = page.url();
  await waitSlip('img.slip');
  await shot('03-invoice-slip');
  await shotBottom('03b-invoice-buttons');

  // 4. Setup link -> save bank account
  await page.goto(BASE + '/#/setup?bin=970403&acc=0011012345678&name=NGUYEN%20VAN%20A');
  await page.waitForSelector('text=Dùng tài khoản nhận tiền này?');
  await shot('04-setup-link');
  await page.getByRole('button', {name: 'Lưu'}).click();
  await page.waitForSelector('.room-card');

  // 5. Reopen invoice, wait for slip, share -> fallback download saves PNG
  await page.goto(invoiceUrl);
  await waitSlip('img.slip');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', {name: 'Gửi Zalo'}).click()
  ]);
  const slipPath = ART + 'slip-phieu.png';
  await download.saveAs(slipPath);
  await page.waitForSelector('text=Đã lưu ảnh phiếu, mở Zalo để gửi');

  // 6. Decode QR in saved slip
  const png = PNG.sync.read(readFileSync(slipPath));
  const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  assert.ok(decoded, 'QR not decoded from slip PNG');
  const month = L.monthKey(new Date());
  const expected = vietQRPayload({
    bin: '970403', account: '0011012345678',
    amount: 1500000 + Math.round(52 * 3500) + 50000 + 30000 + 20000,
    content: transferContent('P4', month)
  });
  assert.equal(decoded.data, expected);
  writeFileSync(ART + 'qr-decoded.txt', decoded.data + '\n');

  // 7. Thu tiền partial cash -> receipt appears
  await page.getByRole('button', {name: 'Thu tiền'}).click();
  const dlg = page.locator('dialog');
  await shotDialog('05-collect-sheet');
  await dlg.locator('input[inputmode="numeric"]').fill('500000');
  await dlg.getByRole('button', {name: 'Xác nhận'}).click();
  await waitReceipt();
  await closeLedgerSheet();
  await shot('06-receipt');

  // 7b. Void the payment via confirm sheet, outstanding back to full, collect again
  await page.locator('section.card', {hasText: 'Lịch sử thu tiền'})
    .getByRole('button', {name: 'Huỷ'}).click();
  await page.waitForSelector('dialog');
  await shotDialog('06b-confirm-sheet');
  await page.locator('dialog').getByRole('button', {name: 'Huỷ lần thu'}).click();
  await page.waitForSelector('text=Cần thu 1.782.000');
  await page.waitForSelector('text=Chưa thu tiền cho phiếu này.');
  await page.getByRole('button', {name: 'Thu tiền'}).click();
  await page.locator('dialog input[inputmode="numeric"]').fill('500000');
  await page.locator('dialog').getByRole('button', {name: 'Xác nhận'}).click();
  await waitReceipt();
  await closeLedgerSheet();

  // 8. Công nợ page shows collected amount
  await tab('Công nợ').click();
  await page.waitForSelector('.chart');
  await page.waitForSelector('text=Tiền mặt 500.000 đ');
  await shot('07-debts');

  // 9. Overdue room P1 -> reminder slip share downloads PNG
  await tab('Phòng').click();
  await page.locator('.room-card', {hasText: 'P1'}).click();
  await page.locator('.list-row').first().click();
  await waitSlip('img.slip');
  await page.waitForFunction(() => [...document.querySelectorAll('button')]
    .some(b => b.textContent === 'Nhắc qua Zalo' && !b.disabled));
  await shot('08-invoice-overdue');
  const [remindDl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', {name: 'Nhắc qua Zalo'}).click()
  ]);
  await remindDl.saveAs(ART + 'slip-nhac.png');

  // 10. Vacant room P6 -> add tenant with move-in reading 250
  await tab('Phòng').click();
  await page.locator('.room-card', {hasText: 'P6'}).click();
  await page.getByRole('button', {name: 'Thêm người thuê'}).click();
  const tenantDlg = page.locator('dialog');
  await tenantDlg.locator('label.field:has-text("Họ tên") input').fill('Khách thử X');
  await tenantDlg.locator('label.field:has-text("Chỉ số điện lúc nhận phòng") input').fill('250');
  await tenantDlg.getByRole('button', {name: 'Lưu'}).click();
  await page.waitForSelector('text=Chỉ số kỳ trước: 250');
  await shot('09-tenant-movein');

  // 11. Cài đặt -> backup download -> importBackup accepts
  await tab('Cài đặt').click();
  await page.waitForSelector('text=Sao lưu & khôi phục');
  await shot('10-settings');
  const [backupDl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', {name: 'Sao lưu'}).click()
  ]);
  const backupPath = ART + 'sotro-saoluu.json';
  await backupDl.saveAs(backupPath);
  const restored = importBackup(readFileSync(backupPath, 'utf8'));
  assert.equal(restored.rooms.length, 8);
  assert.ok(restored.invoices.length > 0);
  assert.equal(restored.settings.bank.bin, '970403');

  // 12. Desktop 1280x800: home + settings
  await page.setViewportSize({width: 1280, height: 800});
  await tab('Phòng').click();
  await page.waitForSelector('.room-card');
  await shot('11-home-desktop');
  await tab('Cài đặt').click();
  await page.waitForSelector('text=Sao lưu & khôi phục');
  await shot('12-settings-desktop');

  // 13. 360x740: home, no horizontal overflow
  await page.setViewportSize({width: 360, height: 740});
  await tab('Phòng').click();
  await page.waitForSelector('.room-card');
  const overflowX = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflowX <= 0, `horizontal overflow at 360px: ${overflowX}px`);
  await shot('13-home-360');

  assert.deepEqual(errors, [], 'page errors/console errors: ' + errors.join(' | '));
  console.log('SMOKE PASS · artifacts in ' + ART);
} catch (e) {
  console.error('SMOKE FAIL:', e.message);
  if (errors.length) console.error('Page errors:', errors.join(' | '));
  try { await shot('99-fail'); } catch {}
  process.exitCode = 1;
} finally {
  await browser.close();
}
