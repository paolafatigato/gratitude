const CACHE_NAME = 'gratitude-v2';
const APP_SHELL = [
  './', './index.html', './style.css', './script.js', './manifest.json', './offline.html', './icon.png',
  './avatars/default.png', './symbols/fire.png', './symbols/star.png', './symbols/cart.png',
  './symbols/arrow.png', './symbols/settings.png',
  ...Array.from({ length: 10 }, (_, i) => `./emojis/${i + 1}.png`),
];
// Versioned or content-addressed files the app needs to start without a connection.
const isLibrary = url =>
  (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) ||
  url.hostname === 'fonts.gstatic.com' || url.hostname === 'fonts.googleapis.com';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function store(request, response) {
  if (response.ok) (await caches.open(CACHE_NAME)).put(request, response.clone());
  return response;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (isLibrary(url)) {
    event.respondWith(caches.match(request).then(hit => hit || fetch(request).then(res => store(request, res))));
    return;
  }
  if (url.origin !== self.location.origin) return;   // Firebase data always goes to the network

  // Own files: network first, so a new version shows up at once; cache when offline.
  event.respondWith(
    fetch(request)
      .then(res => store(request, res))
      .catch(async () =>
        (await caches.match(request, { ignoreSearch: true })) ||
        (request.mode === 'navigate' ? caches.match('./offline.html') : Response.error()))
  );
});
