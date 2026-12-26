// Vite supplies cacheName and urls, including the hashed JS and CSS.
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(urls)))
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('krikbuzz-shell-') && key !== cacheName) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || !urls.includes(url.pathname)) return
  if (url.pathname === '/' && request.mode !== 'navigate') return
  event.respondWith((async () => {
    const cache = await caches.open(cacheName)
    return await cache.match(url.pathname) || fetch(request)
  })())
})
