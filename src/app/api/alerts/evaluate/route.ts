import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { requireUserId, rateLimit } from '@/lib/api-guard'
import { ensureAlertTables } from '@/lib/db-bootstrap'
import { evaluateAlertRules } from '@/lib/alert-eval'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

/**
 * V3 Phase 9: run one evaluation pass of the alert rules against the live feeds.
 *
 * Auth:
 * - cron bearer (the hourly refresh loop calls this after the pulse checks)
 * - admin session: evaluates every active rule
 * - any signed-in user: evaluates only their own rules (the honest "check my
 *   rules now" button in Watch)
 *
 * The response is the verbatim evaluation summary, including feed source
 * errors; nothing is hidden.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  const auth = req.headers.get('authorization') ?? ''
  const isCron = Boolean(secret) && auth === `Bearer ${secret}`

  let scopeUserId: string | undefined
  if (isCron) {
    scopeUserId = undefined
  } else {
    const session = await getServerSession(authOptions)
    const user = session?.user
    if (!user?.id) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
    const body: unknown = await req.json().catch(() => ({}))
    const mineOnly = Boolean((body as { mine?: boolean })?.mine)
    if (user.role !== 'admin' || mineOnly) {
      scopeUserId = user.id
      if (!rateLimit(`alerts:evaluate:${user.id}`, 6, 60_000).ok) {
        return NextResponse.json({ error: 'Too many evaluations, wait a minute' }, { status: 429 })
      }
    }
  }

  try {
    await ensureAlertTables()
  } catch (err) {
    return NextResponse.json(
      { error: `Rule storage unavailable: ${err instanceof Error ? err.message : String(err)}` },
      { status: 500 },
    )
  }

  try {
    const summary = await evaluateAlertRules(req.nextUrl.origin, {
      trigger: isCron ? 'cron' : 'manual',
      userId: scopeUserId,
    })
    return NextResponse.json(summary)
  } catch (err) {
    return NextResponse.json(
      { error: `Evaluation failed: ${err instanceof Error ? err.message : String(err)}` },
      { status: 500 },
    )
  }
}
