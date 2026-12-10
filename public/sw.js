/* EARTH COMMONS service worker (v2, PWA v2).
 * Three honest jobs:
 * 1. Push (VAPID, Phase 5): receive web push messages and show a system
 *    notification; clicking one focuses the app (or opens the payload url).
 * 2. Offline shell (PWA v1): make the app openable with no network. Static
 *    build assets are cache-first (hashed filenames, safe to pin). Page
 *    navigations are network-first so a fresh deploy always wins while
 *    online, with the last successfully loaded page served when the network
 *    is gone. A small honest fallback page is served when nothing was cached.
 * 3. API last-known-good (PWA v2): GETs to same-origin read APIs are tried
 *    against the network first; a successful answer is ALSO stored as that
 *    endpoint's last known good (LKG) copy. When the network is down and the
 *    app asks again, the stored copy is served WITH explicit X-EC-LKG /
 *    X-EC-LKG-AGE headers so the UI can (and does) label it as outdated in
 *    the page. This is an emergency layer, never a freshness lie: the stored
 *    copy is only reachable when the network itself fails, an error answer
 *    from a reachable server is passed through untouched (an outage must stay
 *    visible, not be masked by old data), auth/analytics/push endpoints are
 *    excluded, and every stale serve is loudly labeled.
 *
 * What stays network-only: every third-party tile or terrain request
 * (different origin), Turbopack HMR traffic in dev, byte-range media, and all
 * non-GET methods.
 */
const SHELL_CACHE = 'ec-shell-v1'
const API_CACHE = 'ec-api-lkg-v1'
const API_LKG_MAX_ENTRIES = 60
const API_LKG_TIMEOUT_MS = 5000
// endpoints that must never be cached or served stale (auth sessions,
// analytics beacons, push subscription plumbing)
const API_EXCLUDE = ['/api/auth/', '/api/analytics/', '/api/push/']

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
   const keep = new Set([SHELL_CACHE, API_CACHE])
   await Promise.all(names.filter((n) => !keep.has(n)).map((n) => caches.delete(n)))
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

function isApiLkgCandidate(url) {
 if (!url.pathname.startsWith('/api/')) return false
 return !API_EXCLUDE.some((p) => url.pathname.startsWith(p))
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

// ---- API last-known-good helpers ------------------------------------------

// store the response as an explicit LKG copy: same body, same status, plus a
// timestamp header the serve-stale path reads to compute the honest age
async function putApiLkg(cache, request, response) {
 try {
  const body = await response.clone().arrayBuffer()
  const headers = new Headers(response.headers)
  headers.set('X-EC-LKG-AT', String(Date.now()))
  headers.set('X-EC-LKG', 'stored')
  // stored copies must never be confused with live answers by other caches
  headers.set('Cache-Control', 'no-store')
  const tagged = new Response(body, { status: response.status, headers })
  await cache.put(request, tagged)
  await evictApiLkg(cache)
 } catch (err) {
  // a tagging failure must never break the live answer path
 }
}

async function evictApiLkg(cache) {
 try {
  const keys = await cache.keys()
  if (keys.length <= API_LKG_MAX_ENTRIES) return
  const withTimes = await Promise.all(
   keys.map(async (k) => {
    const hit = await cache.match(k)
    const at = hit ? Number(hit.headers.get('X-EC-LKG-AT') || 0) : 0
    return { key: k, at }
   })
  )
  withTimes.sort((a, b) => a.at - b.at)
  const overflow = withTimes.length - API_LKG_MAX_ENTRIES
  for (let i = 0; i < overflow; i++) await cache.delete(withTimes[i].key)
 } catch (err) {
  // eviction is housekeeping, never load-bearing
 }
}

// serve the stored LKG copy with loud staleness headers; returns null when
// nothing was stored (the caller then lets the original network error surface)
async function serveApiLkg(request) {
 const cache = await caches.open(API_CACHE)
 const stored = await cache.match(request)
 if (!stored) return null
 const at = Number(stored.headers.get('X-EC-LKG-AT') || 0)
 const ageSec = at ? Math.max(1, Math.round((Date.now() - at) / 1000)) : 0
 const headers = new Headers(stored.headers)
 headers.set('X-EC-LKG', '1')
 headers.set('X-EC-LKG-AGE', String(ageSec))
 headers.delete('X-EC-LKG-AT')
 return new Response(await stored.arrayBuffer(), { status: stored.status, headers })
}

self.addEventListener('fetch', (event) => {
 const req = event.request
 if (req.method !== 'GET') return
 const url = new URL(req.url)
 if (url.origin !== self.location.origin) return // third-party tiles and terrain: network only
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

  if (isApiLkgCandidate(url)) {
   // PWA v2: network first with a timeout, pass reachable-server answers
   // (including errors) through untouched, and only when the network itself
   // fails serve the labeled last known good copy
   event.respondWith(
    (async () => {
     const ctrl = new AbortController()
     const timer = setTimeout(() => ctrl.abort(), API_LKG_TIMEOUT_MS)
     let res = null
     try {
      res = await fetch(req, { signal: ctrl.signal })
     } catch (err) {
      const stale = await serveApiLkg(req)
      if (stale) return stale
      throw err // nothing stored: the caller sees the real network failure
     } finally {
      clearTimeout(timer)
     }
     if (res && res.ok) {
      const cache = await caches.open(API_CACHE)
      await putApiLkg(cache, req, res)
     }
     return res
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
     .then((r) => {
      if (r && r.ok) cache.put(req, r.clone())
      return r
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
