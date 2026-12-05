import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const OUT = new URL('../public/', import.meta.url).pathname;

// Rounded-square gradient tile + white house glyph with a QR/receipt motif.
// Glyph stays inside the central 70% (maskable-safe).
const svg = size => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#145c39"/><stop offset=".6" stop-color="#1f7a4d"/><stop offset="1" stop-color="#2e9963"/>
  </linearGradient></defs>
  <rect width="512" height="512" rx="112" fill="url(#g)"/>
  <g fill="none" stroke="#ffffff" stroke-width="26" stroke-linecap="round" stroke-linejoin="round">
    <path d="M146 254 256 156l110 98"/>
    <path d="M178 238v118a16 16 0 0 0 16 16h124a16 16 0 0 0 16-16V238"/>
  </g>
  <g fill="#ffffff">
    <rect x="216" y="282" width="18" height="18" rx="3"/>
    <rect x="242" y="282" width="18" height="18" rx="3"/>
    <rect x="268" y="282" width="18" height="18" rx="3"/>
    <rect x="216" y="308" width="18" height="18" rx="3"/>
    <rect x="268" y="308" width="18" height="18" rx="3"/>
    <rect x="216" y="334" width="18" height="18" rx="3"/>
    <rect x="242" y="334" width="18" height="18" rx="3"/>
    <rect x="268" y="334" width="18" height="18" rx="3"/>
    <rect x="294" y="308" width="18" height="18" rx="3"/>
    <rect x="294" y="282" width="18" height="18" rx="3" opacity="0"/>
  </g>
</svg>`;

const browser = await chromium.launch();
for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon-180.png', 180]]) {
  const page = await browser.newPage({viewport: {width: size, height: size}});
  await page.setContent(`<body style="margin:0">${svg(size)}</body>`);
  const buf = await page.screenshot({omitBackground: false});
  writeFileSync(OUT + name, buf);
  await page.close();
  console.log(name, buf.length, 'bytes');
}
await browser.close();
