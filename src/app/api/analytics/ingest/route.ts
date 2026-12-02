import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { rateLimit, sweepIfNeeded } from '@/lib/api-guard'
import { ensureAnalyticsTables } from '@/lib/db-bootstrap'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * V3 Phase 12 trust: privacy-first, self-hosted page analytics.
 *
 * The contract with every visitor, stated on the pricing page and honored
 * here in code:
 * - no cookies, no localStorage, no sessions
 * - no IP addresses, no user agents, no referrer strings are written
 * - the client beacon refuses to fire when the browser sends Do Not Track
 *   or Global Privacy Control
 * - only an aggregate counter per (UTC day, page path) is stored
 *
 * POST body: { path: string }. Anything else is rejected. /api/* and
 * non-page paths are rejected so this table can never record internal
 * endpoint traffic.
 */
/** First hop of the proxy chain, falling back to x-real-ip, then a shared bucket. */
function clientIp(req: NextRequest): string {
  const fwd = req.headers.get('x-forwarded-for')
  const first = fwd?.split(',')[0]?.trim()
  if (first) return first
  return req.headers.get('x-real-ip')?.trim() || 'unknown'
}

const Body = z.object({
  path: z
    .string()
    .max(120)
    .refine((v) => v.startsWith('/') && !v.startsWith('/api/'), {
      message: 'path must be a page path starting with / and never /api/',
    })
    .refine((v) => !v.includes('?') && !v.includes('#'), {
      message: 'query strings and fragments are stripped before counting',
    })
    .refine((v) => /^\/[A-Za-z0-9/_\-.]*$/.test(v), {
      message: 'path may contain letters, digits, slashes, dots, dashes and underscores only',
    }),
})

export async function POST(req: NextRequest) {
  sweepIfNeeded()
  // generous but finite: one pageview is one call; bursts are capped
  if (!rateLimit(`analytics:${clientIp(req)}`, 40, 60_000).ok) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'invalid JSON body' }, { status: 400 })
  }
  const parsed = Body.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'invalid body' }, { status: 400 })
  }

  const path = parsed.data.path.slice(0, 120)
  const day = new Date()
  day.setUTCHours(0, 0, 0, 0)

  try {
    await ensureAnalyticsTables()
    await db.analyticsDay.upsert({
      where: { day_path: { day, path } },
      update: { views: { increment: 1 }, lastSeen: new Date() },
      create: { day, path, views: 1 },
    })
  } catch (err) {
    // analytics must never break a page: answer ok-shaped failure, log verbatim
    console.error('[analytics] ingest failed:', err instanceof Error ? err.message : String(err))
    return NextResponse.json({ stored: false }, { status: 202 })
  }
  return NextResponse.json({ stored: true })
}
