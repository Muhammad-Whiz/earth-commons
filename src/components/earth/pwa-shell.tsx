'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { WifiOff } from 'lucide-react'

/**
 * Offline shell plumbing (PWA v1): registers /sw.js once on load and renders
 * an honest banner while the browser is offline. The banner states the real
 * boundary: the app shell works, but live feeds, sign-in and saving need a
 * network connection. No caching of API responses happens anywhere (the
 * service worker bypasses them), so the app never shows stale data as if it
 * were fresh.
 */

function subscribeOnline(onChange: () => void) {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

export function PwaShell() {
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    // server snapshot: never render the banner during SSR or hydration
    () => true,
  )

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // registration failure (old browser, blocked context) must not break the app
      })
    }
  }, [])

  if (online) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 bottom-0 z-50 border-t bg-background/95 backdrop-blur"
    >
      <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-2 text-sm text-muted-foreground">
        <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          You are offline. The app shell works, but live feeds, sign-in and saving need a network
          connection.
        </span>
      </div>
    </div>
  )
}
