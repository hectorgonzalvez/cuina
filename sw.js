// Keeps the app working without a connection. Recipes and photos are not here: they live in IndexedDB.

const CACHE = 'cuina-v10';
const FILES = [
  './', 'index.html', 'style.css', 'app.js', 'manifest.json', 'icon-192.png', 'icon-512.png',
  'fonts/sofia-sans-latin.woff2', 'fonts/sofia-sans-latin-ext.woff2',
  ...['backup', 'board', 'cooking', 'db', 'desk', 'form', 'lang', 'menu', 'parse', 'photo', 'picker', 'planner', 'recipe', 'sections', 'share', 'shopping', 'sync', 'tile', 'timers', 'ui', 'words', 'zip'].map(f => `js/${f}.js`)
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

// Newest version from the network, saved copy if there is none. The search part of the address
// is left out: it only carries text shared from another app, and that must not leave the phone.
async function answer(e) {
  const url = e.request.url.split(/[?#]/)[0];
  const cache = await caches.open(CACHE), saved = await cache.match(url);
  const network = fetch(url, { cache: 'no-cache' }).then(async res => {
    if (res.ok && saved) await cache.put(url, res.clone());
    return res;
  });
  if (!saved) return network;
  e.waitUntil(network.catch(() => {}));
  return Promise.race([network.then(res => res.ok ? res : saved, () => saved), new Promise(ok => setTimeout(ok, WAIT, saved))]);
}
