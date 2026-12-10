/* sw.js — service worker: cache do "shell" para instalar como PWA e abrir
   offline. Estratégia: cache-first para os arquivos do app; a comunicação com
   a mesa é via WebSocket (não passa por cache). */
const CACHE = 'mixmonitor-v1';
const SHELL = [
  './', './index.html', './manifest.webmanifest',
  './css/styles.css',
  './js/app.js', './js/sources.js', './js/mixer-sim.js', './js/model.js',
  './js/state.js', './js/maps.js', './js/dsp.js', './js/widgets.js',
  './js/eq-view.js', './js/ui-operator.js', './js/ui-monitor.js',
  './icons/icon.svg',
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL).catch(() => {})));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.protocol === 'ws:' || url.protocol === 'wss:') return;
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      // guarda cópias dos próprios arquivos
      if (res.ok && url.origin === location.origin) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    }).catch(() => caches.match('./index.html')))
  );
});
