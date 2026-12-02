import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { ensureAnalyticsTables } from '@/lib/db-bootstrap'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * V3 Phase 12 trust: admin-only view of the privacy-first analytics.
 * Returns the last 30 UTC days as per-day totals, the top page paths over
 * 30 days and an all-time total. Aggregate numbers only: the storage holds
 * no identifiable data in the first place, so there is nothing to leak.
 */

export async function GET() {
  const session = await getServerSession(authOptions)
  const user = session?.user as { id?: string; role?: string } | null
  if (!user?.id) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  if (user.role !== 'admin') return NextResponse.json({ error: 'Admins only' }, { status: 403 })

  try {
    await ensureAnalyticsTables()
  } catch (err) {
    return NextResponse.json(
      { error: `Analytics storage unavailable: ${err instanceof Error ? err.message : String(err)}` },
      { status: 500 },
    )
  }

  const since = new Date()
  since.setUTCHours(0, 0, 0, 0)
  since.setUTCDate(since.getUTCDate() - 29)

  const [rows, topRows, allTimeAgg] = await Promise.all([
    db.analyticsDay.groupBy({
      by: ['day'],
      where: { day: { gte: since } },
      _sum: { views: true },
      orderBy: { day: 'asc' },
    }),
    db.analyticsDay.groupBy({
      by: ['path'],
      where: { day: { gte: since } },
      _sum: { views: true },
      orderBy: { _sum: { views: 'desc' } },
      take: 12,
    }),
    db.analyticsDay.aggregate({ _sum: { views: true } }),
  ])

  // fill every day of the window so the admin chart shows honest zero days
  const perDay: { day: string; views: number }[] = []
  for (let i = 29; i >= 0; i--) {
    const d = new Date()
    d.setUTCHours(0, 0, 0, 0)
    d.setUTCDate(d.getUTCDate() - i)
    const key = d.toISOString().slice(0, 10)
    const hit = rows.find((r) => r.day.toISOString().slice(0, 10) === key)
    perDay.push({ day: key, views: hit?._sum.views ?? 0 })
  }

  return NextResponse.json({
    windowDays: 30,
    windowTotal: perDay.reduce((a, b) => a + b.views, 0),
    allTimeTotal: allTimeAgg._sum.views ?? 0,
    perDay,
    topPaths: topRows.map((r) => ({ path: r.path, views: r._sum.views ?? 0 })),
    privacyNote:
      'Self-hosted, aggregate page counts only. No cookies, no IPs, no user agents, no sessions, no referrers. Beacon skips entirely when the browser sends Do Not Track or Global Privacy Control.',
  })
}
