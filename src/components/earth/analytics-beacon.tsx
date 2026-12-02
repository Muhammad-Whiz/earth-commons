'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'

/**
 * V3 Phase 12 trust: privacy-first page analytics beacon.
 *
 * Fires one anonymous POST per page view. It stores nothing in the browser
 * (no cookies, no localStorage), sends no identifiers, and refuses to fire
 * at all when the browser signals Do Not Track or Global Privacy Control.
 * The server stores only an aggregate (UTC day, path) counter. Errors are
 * swallowed: analytics must never break a page.
 */
export function AnalyticsBeacon() {
  const pathname = usePathname()

  useEffect(() => {
    if (!pathname) return
    if (pathname.startsWith('/api/')) return
    // strip query and fragment; the server validates and caps anyway
    const path = pathname.split('?')[0]?.split('#')[0] || '/'
    type Nav = Navigator & { doNotTrack?: string; globalPrivacyControl?: boolean }
    const nav = navigator as Nav
    if (nav.doNotTrack === '1' || nav.globalPrivacyControl === true) return

    fetch('/api/analytics/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
      keepalive: true,
    }).catch(() => {})
  }, [pathname])

  return null
}
