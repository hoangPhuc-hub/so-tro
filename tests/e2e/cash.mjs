import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';

const BASE = 'http://localhost:8766';
// Artifacts mới mỗi lần chạy — không ghi đè kết quả cũ.
const ARTROOT = new URL('../../artifacts/', import.meta.url).pathname;
mkdirSync(ARTROOT, {recursive: true});
const SHOTS = mkdtempSync(join(ARTROOT, 'review-')) + '/';

const errors = [];
const browser = await chromium.launch();

const noToasts = page => page.waitForFunction(
  () => !document.getElementById('toast-root').children.length, null,
  {timeout: 6000}).catch(() => {});
const shot = async (page, name) => {
  await noToasts(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({path: SHOTS + name + '.png', animations: 'disabled'});
};
const waitSlip = (page, sel) => page.waitForFunction(s =>
  document.querySelector(s)?.src.startsWith('blob:'), sel);
const waitReceiptImg = page => page.waitForFunction(() => {
  const imgs = document.querySelectorAll('img.slip');
  return imgs.length >= 2 && imgs[1].src.startsWith('blob:');
});

try {
  // ---------- context 390px: luồng tiền mặt đầy đủ ----------
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}});
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('dialog', d => { errors.push('native dialog: ' + d.message()); d.dismiss(); });

  await page.goto(BASE + '/');
  await shot(page, '01-first-run-390');
  await page.getByRole('button', {name: 'Xem thử với dữ liệu mẫu'}).click();
  await page.waitForSelector('.room-card');
  await shot(page, '02-home-390');
  const nav = await page.locator('.tabbar').boundingBox();
  assert.ok(nav.y >= 775, 'navigation must stay at the bottom on mobile');

  // P3 demo: phiếu tháng này chưa thu (tổng 1.733.000 đ)
  await page.locator('.room-card', {hasText: 'P3'}).click();
  await page.locator('.list-row').first().click();
  await page.waitForFunction(() => location.hash.startsWith('#/invoice/'));
  await waitSlip(page, 'img.slip');

  // Xem cho khách: bảng tiền phòng, chưa có thu, không tài khoản ngân hàng
  await page.getByRole('button', {name: 'Xem cho khách'}).click();
  const guest = page.locator('dialog').last();
  await guest.waitFor();
  let gtext = await guest.textContent();
  assert.ok(gtext.includes('Bảng tiền phòng'), 'guest sheet title');
  assert.ok(gtext.includes('Bảng tính tiền phòng'), 'guest sheet note');
  assert.ok(gtext.includes('CẦN THANH TOÁN'), 'guest sheet total label');
  assert.ok(gtext.includes('1.733.000'), 'guest sheet full amount');
  for (const label of ['Tiền phòng', 'Điện', 'Nước', 'Wi-Fi', 'Rác']) {
    assert.ok(gtext.includes(label), 'guest sheet item ' + label);
  }
  assert.ok(gtext.includes('1.500') && gtext.includes('1.538'), 'guest sheet meter');
  await shot(page, '02b-guest-390');
  const dueRow = guest.locator('.lrow', {hasText: 'CẦN THANH TOÁN'});
  assert.ok((await dueRow.textContent()).includes('1.733.000'), 'guest sheet due = full bill');
  assert.ok(!gtext.includes('Ngân hàng') && !gtext.includes('Chủ tài khoản'),
    'guest sheet must not show bank details');
  assert.equal(await guest.locator('img').count(), 0, 'guest sheet has no images');
  await guest.getByRole('button', {name: 'Đóng', exact: true}).click();

  // Lối tắt ở trang phòng: Thu tiền mặt -> dialog thu
  await page.goBack();
  await page.waitForSelector('.room-card, h1');
  const roomPage = page.locator('h1', {hasText: 'Phòng P3'});
  await roomPage.waitFor();
  await page.getByRole('button', {name: 'Thu tiền mặt'}).click();
  const collect = page.locator('dialog').last();
  await collect.waitFor();
  await shot(page, '03-cash-dialog');

  // Từ chối số tiền sai định dạng — không cho xác nhận
  const amountInput = collect.locator('input[inputmode="numeric"]');
  const okBtn = collect.getByRole('button', {name: 'Xác nhận'});
  await amountInput.fill('12a5');
  assert.equal(await okBtn.isDisabled(), true, 'malformed amount disables submit');
  await amountInput.fill('500000');
  assert.equal(await okBtn.isDisabled(), false, 'valid amount enables submit');
  let ctext = await collect.textContent();
  assert.ok(ctext.includes('1.233.000'), 'live preview shows remaining 1.233.000');
  assert.ok(!ctext.includes('Trừ nợ kỳ cũ trước'), 'single bill: no FIFO note');
  await okBtn.click();

  // Biên nhận giấy tự mở: số dư lúc thu + từng khoản + chỉ số
  const sheet = page.locator('dialog.ledger-sheet');
  await sheet.waitFor();
  await shot(page, '04-ledger-sheet');
  let stext = await sheet.textContent();
  assert.ok(stext.includes('Biên nhận tiền mặt'), 'sheet title cash');
  assert.ok(stext.includes('500.000'), 'sheet received amount');
  assert.ok(stext.includes('1.233.000'), 'sheet balance after collection');
  assert.ok(stext.includes('Còn nợ ngay sau lần thu'), 'sheet historic balance label');
  for (const label of ['Tiền phòng', 'Điện', 'Nước', 'Wi-Fi', 'Rác']) {
    assert.ok(stext.includes(label), 'sheet item ' + label);
  }
  assert.ok(stext.includes('1.500') && stext.includes('1.538'), 'sheet meter indices');
  assert.ok(stext.includes('Chép vào sổ'), 'sheet copy block');
  const copy = await sheet.locator('.ledger-copy').innerText();
  assert.ok(copy.includes('133.000') && copy.includes('1.233.000'));
  assert.equal(copy.match(/500\.000/g)?.length, 1, 'one collection, one amount to copy');
  assert.ok(stext.includes('Cách ghi sổ 12 tháng'), 'sheet guide');
  assert.ok(stext.includes('Dữ liệu mẫu'), 'sheet demo mark');
  await sheet.locator('.ledger-guide summary').click();
  await sheet.locator('.ledger-guide').scrollIntoViewIfNeeded();
  assert.ok((await sheet.locator('.ledger-guide').innerText()).includes('1.600.000'));
  await shot(page, '04b-guide');
  await sheet.getByRole('button', {name: 'Đóng', exact: true}).click();

  // Về phiếu: ảnh biên nhận thứ hai xuất hiện, không thu thêm lần nữa
  await waitReceiptImg(page);
  const slipCount = await page.locator('img.slip').count();
  assert.equal(slipCount, 2, 'invoice slip + receipt slip');

  // Reload: mở lại biên nhận từ lịch sử, số tiền không đổi
  await page.reload();
  await waitSlip(page, 'img.slip');
  await page.getByRole('button', {name: 'Xem biên nhận'}).click();
  const sheet2 = page.locator('dialog.ledger-sheet');
  await sheet2.waitFor();
  let stext2 = await sheet2.textContent();
  assert.ok(stext2.includes('500.000'), 'reopened sheet amount');
  assert.ok(stext2.includes('1.233.000'), 'reopened sheet balance');
  await sheet2.getByRole('button', {name: 'Đóng', exact: true}).click();

  // Xem cho khách sau thu: CẦN THANH TOÁN đúng phần còn lại — không thu trùng
  await page.getByRole('button', {name: 'Xem cho khách'}).click();
  const guest2 = page.locator('dialog').last();
  await guest2.waitFor();
  let gtext2 = await guest2.textContent();
  assert.ok(gtext2.includes('Đã thanh toán'), 'guest sheet shows paid row');
  const dueRow2 = guest2.locator('.lrow', {hasText: 'CẦN THANH TOÁN'});
  const dueText2 = await dueRow2.textContent();
  assert.ok(dueText2.includes('1.233.000'), 'guest sheet due = remaining only');
  assert.ok(!dueText2.includes('1.733.000'), 'guest sheet must not double-count');
  await guest2.getByRole('button', {name: 'Đóng', exact: true}).click();

  // ---------- không tràn ngang ở 360px và desktop ----------
  for (const vp of [{width: 320, height: 650}, {width: 360, height: 740}, {width: 1280, height: 800}]) {
    await page.setViewportSize(vp);
    await page.goto(BASE + '/#/');
    await page.waitForSelector('.room-card');
    const overflowX = await page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflowX <= 0, `horizontal overflow at ${vp.width}px: ${overflowX}px`);
  }
  await page.setViewportSize({width: 390, height: 844});

  // ---------- PWA offline với service worker đã nạp ----------
  await page.waitForFunction(() => navigator.serviceWorker?.controller, null, {timeout: 20000});
  await page.reload();
  await page.waitForSelector('.room-card');
  await page.context().setOffline(true);
  await page.reload();
  await page.waitForSelector('.room-card', {timeout: 15000});
  const offlineRooms = await page.locator('.room-card').count();
  assert.ok(offlineRooms >= 8, 'offline render shows demo rooms');
  await page.context().setOffline(false);
  await ctx.close();

  // ---------- context 1280px: first-run + demo home ----------
  const ctx2 = await browser.newContext({viewport: {width: 1280, height: 800}});
  const desk = await ctx2.newPage();
  desk.on('pageerror', e => errors.push('desktop pageerror: ' + e.message));
  desk.on('console', m => { if (m.type() === 'error') errors.push('desktop console: ' + m.text()); });
  await desk.goto(BASE + '/');
  await shot(desk, '05-first-run-1280');
  await desk.getByRole('button', {name: 'Xem thử với dữ liệu mẫu'}).click();
  await desk.waitForSelector('.room-card');
  await shot(desk, '06-home-1280');
  await ctx2.close();

  assert.deepEqual(errors, [], 'page errors/console errors: ' + errors.join(' | '));
  console.log('CASH PASS · review shots in ' + SHOTS);
} catch (e) {
  console.error('CASH FAIL:', e.message);
  if (errors.length) console.error('Page errors:', errors.join(' | '));
  process.exitCode = 1;
} finally {
  await browser.close();
}
