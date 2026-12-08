/* EARTH COMMONS service worker.
 * Two honest jobs:
 * 1. Push (VAPID, Phase 5): receive web push messages and show a system
 *    notification; clicking one focuses the app (or opens the payload url).
 * 2. Offline shell (PWA v1): make the app openable with no network. Static
 *    build assets are cache-first (hashed filenames, safe to pin). Page
 *    navigations are network-first so a fresh deploy always wins while
 *    online, with the last successfully loaded page served when the network
 *    is gone. A small honest fallback page is served when nothing was cached.
 *
 * What is deliberately NOT cached, because stale caches would lie about data
 * freshness: every /api route (live feeds, auth, alerts), every third-party
 * tile or terrain request (different origin), and Turbopack HMR traffic in
 * dev. Offline means the shell, not the data; the UI shows an offline banner
 * that says exactly that.
 */
const SHELL_CACHE = 'ec-shell-v1'

self.addEventListener('install', (event) => {
 // Precache the app shell during install so the very first visit can still
 // reopen offline (the initial navigation is never seen by the fetch handler,
 // because the worker activates only after that response was served).
 event.waitUntil(
  (async () => {
   const cache = await caches.open(SHELL_CACHE)
   await cache.add('/').catch(() => null)
  })(),
 )
 self.skipWaiting()
})

self.addEventListener('activate', (event) => {
 event.waitUntil(
  (async () => {
   const names = await caches.keys()
   await Promise.all(names.filter((n) => n !== SHELL_CACHE).map((n) => caches.delete(n)))
   await self.clients.claim()
  })()
 )
})

function isStaticAsset(url) {
 return (
  url.pathname.startsWith('/_next/static/') ||
  url.pathname.startsWith('/icons/') ||
  url.pathname === '/favicon.ico' ||
  url.pathname === '/favicon-32.png' ||
  url.pathname === '/logo.svg' ||
  url.pathname === '/manifest.webmanifest' ||
  url.pathname === '/maplibre-gl-worker.mjs'
 )
}

// navigation fallback: honest, dependency-free, no emoji
function offlineFallback() {
 return new Response(
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>EARTH COMMONS: offline</title><style>body{background:#0b0f0b;color:#fbfaf7;font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0}main{max-width:36rem;padding:2rem}h1{font-size:1.25rem;font-weight:600}p{line-height:1.6;color:#a7b0a7}</style></head><body><main><h1>You are offline</h1><p>EARTH COMMONS could not reach the network and this page was not cached yet. Live feeds, sign-in and saving all need a connection. Reconnect and reload to continue.</p></main></body></html>',
  { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
 )
}

function offlineNotCached() {
 return new Response('', { status: 504, statusText: 'offline and not cached' })
}

self.addEventListener('fetch', (event) => {
 const req = event.request
 if (req.method !== 'GET') return
 const url = new URL(req.url)
 if (url.origin !== self.location.origin) return // third-party tiles and terrain: network only
 if (url.pathname.startsWith('/api/')) return // live data, auth, alerts: never cached
 if (url.pathname.startsWith('/_next/dev/')) return // Turbopack HMR in dev: network only
 if (req.headers.has('range')) return // byte-range media: network only

 try {
  if (req.mode === 'navigate') {
   event.respondWith(
    (async () => {
     try {
      const res = await fetch(req)
      if (res && res.ok) {
       const cache = await caches.open(SHELL_CACHE)
       cache.put(req, res.clone())
      }
      return res
     } catch (err) {
      const cached = (await caches.match(req)) || (await caches.match('/'))
      return cached || offlineFallback()
     }
    })(),
   )
   return
  }

  if (isStaticAsset(url)) {
   event.respondWith(
    (async () => {
     const cached = await caches.match(req)
     if (cached) return cached
     try {
      const res = await fetch(req)
      if (res && res.ok) {
       const cache = await caches.open(SHELL_CACHE)
       cache.put(req, res.clone())
      }
      return res
     } catch (err) {
      return offlineNotCached()
     }
    })(),
   )
   return
  }

  // other same-origin GETs (cesium assets and workers fetched at runtime):
  // stale-while-revalidate, safe because none of it carries a freshness claim
  event.respondWith(
   (async () => {
    const cache = await caches.open(SHELL_CACHE)
    const cached = await cache.match(req)
    const network = fetch(req)
     .then((res) => {
      if (res && res.ok) cache.put(req, res.clone())
      return res
     })
     .catch(() => null)
    event.waitUntil(network)
    return cached || (await network) || offlineNotCached()
   })(),
  )
 } catch (err) {
  // never let the handler break a request: fall back to default browser behavior
 }
})

self.addEventListener('push', (event) => {
 let data = { title: 'EARTH COMMONS alert', body: 'New hazard alert digest available.', url: '/' }
 try {
  if (event.data) {
   const parsed = event.data.json()
   data = { ...data, ...parsed }
  }
 } catch (err) {
  // payload was not JSON: fall back to the raw text so nothing is silently dropped
  if (event.data) data.body = event.data.text().slice(0, 300)
 }
 event.waitUntil(
  self.registration.showNotification(data.title, {
   body: data.body,
   icon: '/favicon-32.png',
   badge: '/favicon-32.png',
   tag: data.tag || 'earth-commons',
   data: { url: data.url || '/' },
  }),
 )
})

self.addEventListener('notificationclick', (event) => {
 event.notification.close()
 const url = (event.notification.data && event.notification.data.url) || '/'
 event.waitUntil(
  self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
   for (const client of clientList) {
    if ('focus' in client) return client.focus()
   }
   return self.clients.openWindow(url)
  }),
 )
})
