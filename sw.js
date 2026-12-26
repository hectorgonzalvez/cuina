// Keeps the app working without a connection. Recipes and photos are not here: they live in IndexedDB.

const CACHE = 'cuina-v4';
const FILES = [
  './', 'index.html', 'style.css', 'app.js', 'manifest.json', 'icon-192.png', 'icon-512.png',
  'fonts/sofia-sans-latin.woff2', 'fonts/sofia-sans-latin-ext.woff2',
  ...['backup', 'db', 'form', 'lang', 'parse', 'photo', 'recipe', 'shopping', 'sync', 'tile', 'timers', 'ui', 'zip'].map(f => `js/${f}.js`)
];
const WAIT = 3000; // on a slow network the saved copy opens instead

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('cuina-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(answer(e));
});

// Newest version from the network, saved copy if there is none
async function answer(e) {
  const cache = await caches.open(CACHE), saved = await cache.match(e.request, { ignoreSearch: true });
  const network = fetch(e.request, { cache: 'no-cache' }).then(async res => {
    if (res.ok && saved) await cache.put(e.request, res.clone());
    return res;
  });
  if (!saved) return network;
  e.waitUntil(network.catch(() => {}));
  return Promise.race([network.then(res => res.ok ? res : saved, () => saved), new Promise(ok => setTimeout(ok, WAIT, saved))]);
}
