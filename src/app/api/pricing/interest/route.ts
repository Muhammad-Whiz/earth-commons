import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { rateLimit, sweepIfNeeded } from '@/lib/api-guard'
import { ensurePricingTables } from '@/lib/db-bootstrap'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * V3 Phase 12 revenue foundation: honest interest recording for the pricing
 * and donor pages. No payment processor is wired anywhere on the site and
 * both pages say so verbatim; this stores genuine follow-up requests from
 * schools and supporters in the live database. Admins read the inbox in
 * Build Status. Nothing is auto-charged, auto-subscribed or pretended.
 */
/** First hop of the proxy chain, falling back to x-real-ip, then a shared bucket. */
function clientIp(req: NextRequest): string {
  const fwd = req.headers.get('x-forwarded-for')
  const first = fwd?.split(',')[0]?.trim()
  if (first) return first
  return req.headers.get('x-real-ip')?.trim() || 'unknown'
}

const Body = z.object({
  name: z.string().trim().min(1, 'name is required').max(120),
  email: z.string().trim().email('a valid email is required').max(200),
  org: z.string().trim().max(160).optional().or(z.literal('')),
  kind: z.enum(['classroom', 'donor', 'other']),
  message: z.string().trim().max(1000, 'message is capped at 1000 characters').optional().or(z.literal('')),
})

export async function POST(req: NextRequest) {
  sweepIfNeeded()
  if (!rateLimit(`interest:${clientIp(req)}`, 5, 10 * 60_000).ok) {
    return NextResponse.json({ error: 'Too many requests, try again later' }, { status: 429 })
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

  try {
    await ensurePricingTables()
    const row = await db.licenseInterest.create({
      data: {
        name: parsed.data.name,
        email: parsed.data.email,
        org: parsed.data.org || null,
        kind: parsed.data.kind,
        message: parsed.data.message || null,
      },
    })
    return NextResponse.json({ ok: true, id: row.id })
  } catch (err) {
    return NextResponse.json(
      { error: `Could not record the request: ${err instanceof Error ? err.message : String(err)}` },
      { status: 500 },
    )
  }
}

export async function GET() {
  const session = await getServerSession(authOptions)
  const user = session?.user as { id?: string; role?: string } | null
  if (!user?.id) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  if (user.role !== 'admin') return NextResponse.json({ error: 'Admins only' }, { status: 403 })

  try {
    await ensurePricingTables()
    const items = await db.licenseInterest.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    })
    return NextResponse.json({ items })
  } catch (err) {
    return NextResponse.json(
      { error: `Interest storage unavailable: ${err instanceof Error ? err.message : String(err)}` },
      { status: 500 },
    )
  }
}
