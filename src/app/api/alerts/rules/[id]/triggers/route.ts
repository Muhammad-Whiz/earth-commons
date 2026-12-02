import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUserId } from '@/lib/api-guard'
import { ensureAlertTables } from '@/lib/db-bootstrap'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * V3 Phase 9: trigger history for one own rule, newest first, with the
 * verbatim feed snapshot stored at trigger time.
 */

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { id } = await ctx.params
  try {
    await ensureAlertTables()
  } catch (err) {
    return NextResponse.json(
      { error: `Rule storage unavailable: ${err instanceof Error ? err.message : String(err)}` },
      { status: 500 },
    )
  }
  const rule = await db.alertRule.findFirst({ where: { id, userId } })
  if (!rule) return NextResponse.json({ error: 'Rule not found' }, { status: 404 })

  const rows = await db.alertTrigger.findMany({
    where: { ruleId: id },
    orderBy: { createdAt: 'desc' },
    take: 25,
  })
  return NextResponse.json({
    triggers: rows.map((t) => {
      let detail: Record<string, unknown> = {}
      try {
        const p = JSON.parse(t.detail)
        if (p && typeof p === 'object') detail = p as Record<string, unknown>
      } catch {
        // keep empty detail, honest
      }
      return {
        id: t.id,
        itemKey: t.itemKey,
        source: t.source,
        kind: t.kind,
        title: t.title,
        detail,
        pushedAt: t.pushedAt,
        createdAt: t.createdAt,
      }
    }),
  })
}
