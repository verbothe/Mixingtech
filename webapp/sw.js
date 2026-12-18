/* sw.js — service worker do PWA.
   Estratégia NETWORK-FIRST para os arquivos do app: quando há internet,
   sempre pega a versão mais nova do servidor (e atualiza o cache); sem
   internet, cai para a cópia salva. Isso garante que o app SEMPRE atualize
   ao abrir com rede, sem ficar preso numa versão antiga.
   A comunicação com a mesa é via WebSocket e não passa por aqui. */
const CACHE = 'mixmonitor-v66';
const SHELL = [
  './', './index.html', './manifest.webmanifest',
  './css/styles.css',
  './js/app.js', './js/auth.js', './js/cloud.js', './js/sources.js', './js/mixer-sim.js', './js/room-sim.js', './js/model.js',
  './js/state.js', './js/maps.js', './js/dsp.js', './js/widgets.js',
  './js/eq-view.js', './js/ui-operator.js', './js/ui-monitor.js', './js/scenes.js', './js/presets.js', './js/fx-defs.js', './js/layout.js', './js/ch-presets.js', './js/ui-layout.js', './js/verbo.js', './js/scribble.js', './js/native-bridge.js',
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
  if (url.origin !== location.origin) return; // deixa o navegador cuidar de terceiros

  // network-first: tenta rede, atualiza cache; se falhar, usa cache; por fim, index.
  e.respondWith(
    fetch(req).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
  );
});
