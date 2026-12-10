'use client'

import { useEffect, useState, type ReactNode } from 'react'

/**
 * Idle-mount helper (homepage TBT step 3).
 *
 * Non-critical shell widgets (tour machinery, digest bell, help text) used to
 * mount and fetch during the hydration burst, where their work chained into
 * the same long tasks the lab TBT metric sums. This component holds them back
 * until the browser first goes idle (capped so they always appear), then
 * mounts them normally. While waiting it renders `placeholder` so header
 * widgets reserve their exact layout box (no layout shift), and null when no
 * placeholder is given (tour machinery renders nothing while closed anyway).
 *
 * The browser's own idle scheduling is the honest tool here: the same work
 * still happens, it just lands after the critical paint instead of inside it.
 */

export function IdleMount({
 children,
 placeholder = null,
 timeoutMs = 1200,
}: {
 children: ReactNode
 placeholder?: ReactNode
 timeoutMs?: number
}) {
 const [mounted, setMounted] = useState(false)

 useEffect(() => {
 let cancelled = false
 const go = () => {
 if (!cancelled) setMounted(true)
 }
 if (typeof requestIdleCallback === 'function') {
 requestIdleCallback(go, { timeout: timeoutMs })
 } else {
 const t = setTimeout(go, Math.min(timeoutMs, 600))
 return () => {
 cancelled = true
 clearTimeout(t)
 }
 }
 return () => {
 cancelled = true
 }
 // timeoutMs is a constant per call site, so a stable identity keeps the effect run-once
 }, [])

 if (!mounted) return <>{placeholder}</>
 return <>{children}</>
}
