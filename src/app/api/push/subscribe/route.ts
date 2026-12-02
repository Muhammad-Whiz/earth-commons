import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireUserId, rateLimit, sweepIfNeeded } from '@/lib/api-guard'
import { ensureLearningTables } from '@/lib/db-bootstrap'

export const dynamic = 'force-dynamic'

const SubscribeSchema = z.object({
 endpoint: z.string().url().max(1000),
 keys: z.object({
  p256dh: z.string().min(40).max(200),
  auth: z.string().min(16).max(200),
 }),
})

function clientIp(req: NextRequest): string {
 const fwd = req.headers.get('x-forwarded-for')
 const first = fwd?.split(',')[0]?.trim()
 if (first) return first
 return req.headers.get('x-real-ip')?.trim() || 'unknown'
}

/**
 * Store (or refresh) this device's push subscription. Signed-in only: a push
 * subscription is a per-account delivery channel, so anonymous subscriptions
 * would create notifications nobody can attribute or revoke from the UI.
 * The endpoint is the natural unique key (one subscription per device);
 * re-subscribing the same endpoint refreshes its keys.
 */
export async function POST(req: NextRequest) {
 sweepIfNeeded()
 const userId = await requireUserId()
 if (!userId) {
  return NextResponse.json({ error: 'Sign in to enable push notifications' }, { status: 401 })
 }
 if (!rateLimit(`push:sub:${clientIp(req)}`, 20, 60_000).ok) {
  return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
 }

 const body: unknown = await req.json().catch(() => null)
 const parsed = SubscribeSchema.safeParse(body)
 if (!parsed.success) {
  return NextResponse.json({ error: 'Invalid subscription payload' }, { status: 400 })
 }
 const { endpoint, keys } = parsed.data

 try {
  await ensureLearningTables()
 } catch (err) {
  return NextResponse.json(
   { error: `Subscription storage unavailable: ${err instanceof Error ? err.message : String(err)}` },
   { status: 500 },
  )
 }

 const userAgent = (req.headers.get('user-agent') ?? '').slice(0, 200)
 const row = await db.pushSubscription.upsert({
  where: { endpoint },
  update: { userId, p256dh: keys.p256dh, auth: keys.auth, userAgent },
  create: { userId, endpoint, p256dh: keys.p256dh, auth: keys.auth, userAgent },
 })
 return NextResponse.json({ ok: true, id: row.id }, { status: 201 })
}

/** Unsubscribe by endpoint (called when the browser subscription is removed). */
export async function DELETE(req: NextRequest) {
 sweepIfNeeded()
 if (!rateLimit(`push:unsub:${clientIp(req)}`, 20, 60_000).ok) {
  return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
 }
 const body: unknown = await req.json().catch(() => null)
 const endpoint = (body as { endpoint?: unknown } | null)?.endpoint
 if (typeof endpoint !== 'string' || endpoint.length < 10 || endpoint.length > 1000) {
  return NextResponse.json({ error: 'Invalid endpoint' }, { status: 400 })
 }
 try {
  await ensureLearningTables()
 } catch (err) {
  return NextResponse.json(
   { error: `Subscription storage unavailable: ${err instanceof Error ? err.message : String(err)}` },
   { status: 500 },
  )
 }
 const gone = await db.pushSubscription.deleteMany({ where: { endpoint } })
 return NextResponse.json({ ok: true, removed: gone.count })
}
