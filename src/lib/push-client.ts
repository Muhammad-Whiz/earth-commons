'use client'

/**
 * Client-side web push plumbing (Phase 5).
 *
 * Flow: service worker registration (/sw.js) -> Notification permission ->
 * pushManager.subscribe with the VAPID public key from /api/config/public ->
 * POST the subscription to /api/push/subscribe (signed-in only; the server
 * stores endpoint + keys for the sender to encrypt to).
 *
 * Honest platform notes surfaced by the UI:
 * - The page must be served over HTTPS (prod) or localhost.
 * - iOS Safari only delivers push to sites installed as a PWA (Add to Home
 *   Screen); this is an Apple platform rule, not something the app chooses.
 */

export type PushState = 'unsupported' | 'default' | 'granted' | 'denied' | 'subscribed' | 'error'

function urlBase64ToUint8Array(base64String: string): Uint8Array {
 const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
 const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
 const raw = window.atob(base64)
 const output = new Uint8Array(raw.length)
 for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i)
 return output
}

export function pushSupported(): boolean {
 return typeof window !== 'undefined'
  && 'serviceWorker' in navigator
  && 'PushManager' in window
  && 'Notification' in window
}

export function notificationPermission(): NotificationPermission | 'unsupported' {
 if (!pushSupported()) return 'unsupported'
 return Notification.permission
}

async function getVapidPublicKey(): Promise<string | null> {
 try {
  const res = await fetch('/api/config/public')
  if (!res.ok) return null
  const data = await res.json()
  const key = data?.vapidPublicKey
  return typeof key === 'string' && key.length > 0 ? key : null
 } catch {
  return null
 }
}

/** Subscribe this device and persist the subscription server-side. */
export async function subscribeToPush(): Promise<{ ok: boolean; error?: string }> {
 if (!pushSupported()) return { ok: false, error: 'This browser does not support web push' }
 if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
  return { ok: false, error: 'Push requires HTTPS' }
 }
 try {
  const vapid = await getVapidPublicKey()
  if (!vapid) return { ok: false, error: 'Push is not configured on this deployment (no VAPID public key)' }

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return { ok: false, error: `Notification permission ${permission}` }

  const reg = await navigator.serviceWorker.register('/sw.js')
  // pick up an existing subscription (e.g. after reload) before creating one
  let sub = await reg.pushManager.getSubscription()
  if (!sub) {
   sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapid) as unknown as BufferSource,
   })
  }
  const json = sub.toJSON()
  const keys = json.keys as { p256dh?: string; auth?: string } | undefined
  if (!keys?.p256dh || !keys.auth) {
   return { ok: false, error: 'Browser returned a subscription without usable keys' }
  }
  const res = await fetch('/api/push/subscribe', {
   method: 'POST',
   headers: { 'Content-Type': 'application/json' },
   body: JSON.stringify({ endpoint: sub.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } }),
  })
  if (!res.ok) {
   const data = await res.json().catch(() => ({}))
   return { ok: false, error: data.error ?? `Subscription save failed (HTTP ${res.status})` }
  }
  return { ok: true }
 } catch (err) {
  return { ok: false, error: err instanceof Error ? err.message : 'Subscribe failed' }
 }
}

/** Remove this device's subscription both in the browser and on the server. */
export async function unsubscribeFromPush(): Promise<{ ok: boolean; error?: string }> {
 try {
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = reg ? await reg.pushManager.getSubscription() : await navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).catch(() => null)
  if (sub) {
   await fetch('/api/push/subscribe', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: sub.endpoint }),
   }).catch(() => null)
   await sub.unsubscribe()
  }
  return { ok: true }
 } catch (err) {
  return { ok: false, error: err instanceof Error ? err.message : 'Unsubscribe failed' }
 }
}

/** Current combined state for the UI toggle. */
export async function currentPushState(): Promise<PushState> {
 if (!pushSupported()) return 'unsupported'
 if (Notification.permission === 'denied') return 'denied'
 try {
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = reg ? await reg.pushManager.getSubscription() : null
  if (sub && Notification.permission === 'granted') return 'subscribed'
  return Notification.permission === 'granted' ? 'granted' : 'default'
 } catch {
  return 'error'
 }
}
