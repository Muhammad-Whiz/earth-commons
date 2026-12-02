import { db } from '@/lib/db'
import { ensureLearningTables } from '@/lib/db-bootstrap'

/**
 * Shared web-push sender (V3 Phase 9). One place owns the VAPID env contract,
 * the payload shape and the dead-endpoint pruning so the admin send route and
 * the alert-rules evaluation loop behave identically.
 *
 * Honesty: when the VAPID trio is missing, callers get configured:false and
 * surface the exact missing keys instead of pretending a push was delivered.
 */

export interface PushPayload {
  title: string
  body: string
  url?: string
  tag?: string
}

export interface PushResult {
  configured: boolean
  missing: string[]
  sent: number
  failed: number
  pruned: number
  total: number
  error?: string
}

export function pushVapidStatus(): { configured: boolean; missing: string[] } {
  const missing: string[] = []
  if (!process.env.VAPID_PUBLIC_KEY) missing.push('VAPID_PUBLIC_KEY')
  if (!process.env.VAPID_PRIVATE_KEY) missing.push('VAPID_PRIVATE_KEY')
  if (!process.env.VAPID_SUBJECT) missing.push('VAPID_SUBJECT')
  return { configured: missing.length === 0, missing }
}

async function sendToSubs(
  subs: { endpoint: string; p256dh: string; auth: string }[],
  payload: PushPayload,
): Promise<Omit<PushResult, 'configured' | 'missing'>> {
  const vPublic = process.env.VAPID_PUBLIC_KEY as string
  const vPrivate = process.env.VAPID_PRIVATE_KEY as string
  const vSubject = process.env.VAPID_SUBJECT as string

  let sent = 0
  let failed = 0
  const deadEndpoints: string[] = []
  let error: string | undefined

  if (subs.length > 0) {
    try {
      const webpush = (await import('web-push')).default
      webpush.setVapidDetails(vSubject, vPublic, vPrivate)
      const body = JSON.stringify({
        title: payload.title,
        body: payload.body,
        url: payload.url ?? '/',
        tag: payload.tag ?? 'earth-commons',
      })
      await Promise.all(
        subs.map(async (s) => {
          try {
            await webpush.sendNotification(
              { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
              body,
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
    } catch (err) {
      error = err instanceof Error ? err.message : String(err)
    }
  }

  let pruned = 0
  if (deadEndpoints.length > 0) {
    const gone = await db.pushSubscription.deleteMany({ where: { endpoint: { in: deadEndpoints } } })
    pruned = gone.count
  }

  return { sent, failed, pruned, total: subs.length, error }
}

/** Push to every device registered by one user (alert rules target the owner). */
export async function sendPushToUser(userId: string, payload: PushPayload): Promise<PushResult> {
  const status = pushVapidStatus()
  if (!status.configured) {
    return { configured: false, missing: status.missing, sent: 0, failed: 0, pruned: 0, total: 0 }
  }
  await ensureLearningTables()
  const subs = await db.pushSubscription.findMany({ where: { userId } })
  const res = await sendToSubs(subs, payload)
  return { configured: true, missing: [], ...res }
}

/** Push to every stored subscription (admin manual sends). */
export async function sendPushToAll(payload: PushPayload): Promise<PushResult> {
  const status = pushVapidStatus()
  if (!status.configured) {
    return { configured: false, missing: status.missing, sent: 0, failed: 0, pruned: 0, total: 0 }
  }
  await ensureLearningTables()
  const subs = await db.pushSubscription.findMany()
  const res = await sendToSubs(subs, payload)
  return { configured: true, missing: [], ...res }
}
