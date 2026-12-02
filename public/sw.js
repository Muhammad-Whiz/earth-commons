/* EARTH COMMONS push service worker.
 * Receives web push messages (VAPID, Phase 5) and shows a system notification;
 * clicking one focuses the app (or opens the payload url). No caching logic:
 * the app is a live dashboard, stale caches would lie about data freshness.
 */
self.addEventListener('install', (event) => {
 self.skipWaiting()
})

self.addEventListener('activate', (event) => {
 event.waitUntil(self.clients.claim())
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
