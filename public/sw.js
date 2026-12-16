// Service worker: l'app funziona anche offline.
// I file dell'app sono messi in cache all'installazione; le richieste verso Google (dati) non passano mai dalla cache.
const VERSION = '__VERSION__';
const CACHE = `bilancio-${VERSION}`;
const SHELL = [
  './',
  './index.html',
  `./assets/app.js?v=${VERSION}`,
  `./assets/app.css?v=${VERSION}`,
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('bilancio-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// L'app chiede di attivare subito la nuova versione quando l'utente tocca "Aggiorna".
self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Pagine: prima la rete (per ricevere gli aggiornamenti), poi la cache se offline.
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match('./index.html')));
    return;
  }
  // Risorse dell'app: prima la cache.
  event.respondWith(caches.match(event.request).then((hit) => hit || fetch(event.request)));
});

// Tocco su una notifica dell'app: riapre l'app sulla pagina indicata.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || './', self.registration.scope).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((finestre) => {
    for (const f of finestre) { if ('focus' in f) { f.navigate?.(url); return f.focus(); } }
    return self.clients.openWindow(url);
  }));
});
