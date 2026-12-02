import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUserId } from '@/lib/api-guard'
import { ensureAlertTables } from '@/lib/db-bootstrap'
import { RuleSchema, ruleData } from '../route'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** V3 Phase 9: edit (pause/resume/thresholds) or delete one own alert rule. */

async function ownRule(id: string, userId: string) {
  return db.alertRule.findFirst({ where: { id, userId } })
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { id } = await ctx.params
  const existing = await ownRule(id, userId)
  if (!existing) return NextResponse.json({ error: 'Rule not found' }, { status: 404 })

  const body: unknown = await req.json().catch(() => null)
  const parsed = RuleSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid rule' }, { status: 400 })
  }
  try {
    await ensureAlertTables()
  } catch (err) {
    return NextResponse.json(
      { error: `Rule storage unavailable: ${err instanceof Error ? err.message : String(err)}` },
      { status: 500 },
    )
  }
  await db.alertRule.update({ where: { id }, data: ruleData(parsed.data) })
  return NextResponse.json({ ok: true })
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { id } = await ctx.params
  const existing = await ownRule(id, userId)
  if (!existing) return NextResponse.json({ error: 'Rule not found' }, { status: 404 })
  await db.alertRule.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
