'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { WifiOff, DatabaseZap } from 'lucide-react'

/**
 * Offline shell plumbing (PWA v1 + v2): registers /sw.js once on load and
 * renders honest banners while the browser is offline.
 *
 * v1 row: the app shell works, but live feeds, sign-in and saving need a
 * network connection.
 *
 * v2 row: the service worker keeps a last known good copy of read API answers
 * and serves it, with loud X-EC-LKG headers, when the network is down. This
 * component installs a tiny window.fetch observer (module scope, so it runs
 * before the deferred mount) that watches for those headers and lists the
 * endpoints that answered from the emergency cache, with their true age. The
 * label clears per endpoint when a fresh answer for it arrives again, and
 * entirely when the browser comes back online. No stale value is ever shown
 * as if it were fresh: the banner says exactly what is old and how old.
 */

interface StaleEntry {
 ageSec: number
 servedAt: number
}

const staleStore = new Map<string, StaleEntry>()
const staleListeners = new Set<() => void>()
let staleWatcherInstalled = false
// the rendered banner text lives in the store itself, recomputed on every
// mutation, so the component reads it with useSyncExternalStore and never
// needs a setState inside an effect
let staleBannerText = ''

function emitStale() {
 staleBannerText = computeStaleText()
 for (const fn of staleListeners) fn()
}

function computeStaleText(): string {
 if (staleStore.size === 0) return ''
 const entries = [...staleStore.entries()].sort((a, b) => a[1].ageSec - b[1].ageSec)
 const freshest = entries[0]
 const shown = entries.slice(0, 3).map(([p]) => p).join(', ')
 const more = entries.length > 3 ? ` and ${entries.length - 3} more` : ''
 return `${freshest ? formatAge(freshest[1].ageSec) : ''} | ${shown}${more}`
}

function markStale(path: string, ageSec: number) {
 staleStore.set(path, { ageSec, servedAt: Date.now() })
 // keep the banner focused: at most 8 endpoints, oldest dropped
 if (staleStore.size > 8) {
  const oldest = [...staleStore.entries()].sort((a, b) => a[1].servedAt - b[1].servedAt)[0]
  if (oldest) staleStore.delete(oldest[0])
 }
 emitStale()
}

function markFresh(path: string) {
 if (staleStore.delete(path)) emitStale()
}

function clearStale() {
 if (staleStore.size > 0) {
  staleStore.clear()
  emitStale()
 }
}

function installStaleWatcher() {
 if (staleWatcherInstalled || typeof window === 'undefined') return
 staleWatcherInstalled = true
 const original = window.fetch.bind(window)
 window.fetch = async (...args: Parameters<typeof fetch>) => {
  const res = await original(...args)
  try {
   // only same-origin /api GETs can carry the LKG markers
   const url = new URL(res.url, window.location.origin)
   if (url.origin === window.location.origin && url.pathname.startsWith('/api/')) {
    if (res.headers.get('X-EC-LKG') === '1') {
     const age = Number(res.headers.get('X-EC-LKG-AGE') || '0')
     markStale(url.pathname, Number.isFinite(age) ? age : 0)
    } else {
     markFresh(url.pathname)
    }
   }
  } catch {
   // the observer must never alter or break a response
  }
  return res
 }
}

function subscribeStale(onChange: () => void) {
 staleListeners.add(onChange)
 return () => {
  staleListeners.delete(onChange)
 }
}

function subscribeOnline(onChange: () => void) {
 window.addEventListener('online', onChange)
 window.addEventListener('offline', onChange)
 return () => {
  window.removeEventListener('online', onChange)
  window.removeEventListener('offline', onChange)
 }
}

function formatAge(sec: number): string {
 if (sec < 60) return 'just cached'
 if (sec < 3600) return `cached ${Math.round(sec / 60)} min ago`
 if (sec < 86400) return `cached ${Math.round(sec / 3600)} h ago`
 return `cached ${Math.round(sec / 86400)} d ago`
}

export function PwaShell() {
 const online = useSyncExternalStore(
  subscribeOnline,
  () => navigator.onLine,
  // server snapshot: never render the banner during SSR or hydration
  () => true,
 )
 const staleText = useSyncExternalStore(
  subscribeStale,
  () => staleBannerText,
  // server snapshot: no stale data can exist during SSR
  () => '',
 )

 useEffect(() => {
  installStaleWatcher()
 }, [])

 useEffect(() => {
  if (online) {
   // give in-flight revalidations a moment to land before dropping labels
   const t = window.setTimeout(clearStale, 2500)
   return () => window.clearTimeout(t)
  }
 }, [online])

 useEffect(() => {
  if ('serviceWorker' in navigator) {
   // TBT step 3: registration and the worker's install fetch (the shell
   // precache) move off the hydration-critical path to the first idle slot,
   // capped so offline support always arrives even on a busy main thread.
   const register = () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
     // registration failure (old browser, blocked context) must not break the app
    })
   }
   let timer: number | undefined
   if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(register, { timeout: 2000 })
   } else {
    timer = window.setTimeout(register, 900)
   }
   return () => {
    if (timer !== undefined) window.clearTimeout(timer)
   }
  }
 }, [])

 const showStale = staleText !== ''
 // the offline row shows only on a real browser offline event; the stale row
 // shows whenever last-known-good answers are flowing, because a server can
 // be unreachable while navigator.onLine still reports true (pauses, outages,
 // captive portals), and hiding the label then would misrepresent stale data
 if (online && !showStale) return null

 const [agePart, endpointsPart] = staleText.split(' | ')

 return (
  <div
   role="status"
   aria-live="polite"
   className="fixed inset-x-0 bottom-0 z-50 border-t bg-background/95 backdrop-blur"
  >
   {showStale && (
    <div className="mx-auto flex max-w-7xl items-start gap-2 px-4 pt-2 text-sm text-amber-600 dark:text-amber-400">
     <DatabaseZap className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
     <span>
      Live network unavailable: some data is served from the last known good cache ({endpointsPart}).
      Freshest {agePart}. Values may be outdated and refresh automatically once the network
      returns.
     </span>
    </div>
   )}
   {!online && (
    <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-2 text-sm text-muted-foreground">
     <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
     <span>
      You are offline. The app shell works, but sign-in, saving and any live feed not listed above
      need a network connection.
     </span>
    </div>
   )}
  </div>
 )
}
