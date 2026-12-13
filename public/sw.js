const VERSION = 'sotro-web-v4';
const SHELL = [
  './', './index.html', './style.css', './app.js', './ledger.js', './store.js',
  './receipt.js', './ocr.js', './vietqr.js', './banks.js', './app.webmanifest',
  './day-phong.svg',
  './icon-192.png', './icon-512.png', './apple-touch-icon-180.png',
  './vendor/qrcode.js', './vendor/tesseract.min.js', './vendor/worker.min.js',
  './vendor/tesseract-core-lstm.wasm.js', './vendor/tesseract-core-simd-lstm.wasm.js',
  './vendor/tesseract-core-relaxedsimd-lstm.wasm.js', './vendor/eng.traineddata.gz'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(SHELL)));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('sotro-web-') && key !== VERSION)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (url.pathname.includes('/vendor/')) {
    event.respondWith(caches.open(VERSION).then(async cache => {
      const cached = await cache.match(request);
      if (cached) return cached;
      const live = await fetch(request);
      if (live.ok) await cache.put(request, live.clone());
      return live;
    }));
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    try {
      const live = await fetch(request);
      if (live.ok) await cache.put(request, live.clone());
      return live;
    } catch {
      const cached = await cache.match(request);
      if (cached) return cached;
      if (request.mode === 'navigate') {
        const index = await cache.match('./index.html');
        if (index) return index;
      }
      throw new Error('offline');
    }
  })());
});
