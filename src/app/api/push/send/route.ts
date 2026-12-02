import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { rateLimit } from '@/lib/api-guard'
import { ensureLearningTables } from '@/lib/db-bootstrap'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const SendSchema = z.object({
 title: z.string().trim().min(1).max(120),
 body: z.string().trim().min(1).max(300),
 url: z.string().trim().max(200).optional(),
 tag: z.string().trim().max(60).optional(),
})

/**
 * Send a push notification to every stored subscription.
 *
 * Auth: either the cron bearer (the hourly loop can push real alert digests)
 * or an admin session (manual sends from the Integrations panel). Web push
 * needs the VAPID env trio (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
 * VAPID_SUBJECT); when they are missing the route answers 503 with the exact
 * reason instead of pretending. Dead endpoints (404/410 from the push
 * service) are pruned from the registry on the fly.
 */
export async function POST(req: NextRequest) {
 const secret = process.env.CRON_SECRET
 const auth = req.headers.get('authorization') ?? ''
 const isCron = Boolean(secret) && auth === `Bearer ${secret}`

 let adminEmail: string | null = null
 if (!isCron) {
  const session = await getServerSession(authOptions)
  const role = session?.user?.role
  if (role !== 'admin') {
   return NextResponse.json({ error: 'Push sending requires the cron bearer token or an admin session' }, { status: 401 })
  }
  adminEmail = session?.user?.email ?? null
 }
 if (!isCron && !rateLimit(`push:send:${adminEmail ?? 'admin'}`, 10, 60_000).ok) {
  return NextResponse.json({ error: 'Too many send requests' }, { status: 429 })
 }

 const vPublic = process.env.VAPID_PUBLIC_KEY
 const vPrivate = process.env.VAPID_PRIVATE_KEY
 const vSubject = process.env.VAPID_SUBJECT
 if (!vPublic || !vPrivate || !vSubject) {
  return NextResponse.json(
   { error: 'Push is not configured: set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT on this deployment' },
   { status: 503 },
  )
 }

 const body: unknown = await req.json().catch(() => null)
 const parsed = SendSchema.safeParse(body)
 if (!parsed.success) return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })

 try {
  await ensureLearningTables()
 } catch (err) {
  return NextResponse.json(
   { error: `Subscription storage unavailable: ${err instanceof Error ? err.message : String(err)}` },
   { status: 500 },
  )
 }

 const subs = await db.pushSubscription.findMany()
 if (subs.length === 0) {
  return NextResponse.json({ sent: 0, failed: 0, pruned: 0, note: 'No subscriptions registered yet' })
 }

 const webpush = (await import('web-push')).default
 webpush.setVapidDetails(vSubject, vPublic, vPrivate)

 const payload = JSON.stringify({
  title: parsed.data.title,
  body: parsed.data.body,
  url: parsed.data.url ?? '/',
  tag: parsed.data.tag ?? 'earth-commons',
 })

 let sent = 0
 let failed = 0
 const deadEndpoints: string[] = []
 await Promise.all(
  subs.map(async (s) => {
   try {
    await webpush.sendNotification(
     { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
     payload,
     { TTL: 3600 },
    )
    sent += 1
   } catch (err) {
    failed += 1
    const code = (err as { statusCode?: number }).statusCode
    if (code === 404 || code === 410) deadEndpoints.push(s.endpoint)
   }
  }),
 )

 let pruned = 0
 if (deadEndpoints.length > 0) {
  const gone = await db.pushSubscription.deleteMany({ where: { endpoint: { in: deadEndpoints } } })
  pruned = gone.count
 }

 return NextResponse.json({ sent, failed, pruned, total: subs.length })
}
