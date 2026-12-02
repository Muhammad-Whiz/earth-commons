import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireUserId, rateLimit, sweepIfNeeded } from '@/lib/api-guard'
import { ensureAlertTables } from '@/lib/db-bootstrap'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * V3 Phase 9: user-defined alert rules, CRUD list + create.
 * Rules are evaluated inside the cron refresh loop and on demand
 * (POST /api/alerts/evaluate) against the real hazard feeds.
 */

export const RuleSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    kinds: z.array(z.enum(['earthquake', 'volcano', 'flood', 'wildfire', 'cyclone', 'drought'])).max(6).optional(),
    minMagnitude: z.number().min(0).max(10).nullable().optional(),
    stormWindKt: z.number().min(10).max(200).nullable().optional(),
    alertLevels: z.array(z.enum(['RED', 'ORANGE'])).max(2).optional(),
    watchLat: z.number().min(-90).max(90).nullable().optional(),
    watchLon: z.number().min(-180).max(180).nullable().optional(),
    radiusKm: z.number().min(1).max(5000).nullable().optional(),
    floodFlagged: z.boolean().optional(),
    paused: z.boolean().optional(),
  })
  .refine(
    (v) => !(v.floodFlagged === true && (v.watchLat == null || v.watchLon == null)),
    { message: 'The flood check needs a watch point (lat and lon)' },
  )
  .refine(
    (v) => !(v.radiusKm != null && (v.watchLat == null || v.watchLon == null)),
    { message: 'The radius filter needs a watch point (lat and lon)' },
  )

export type RuleInput = z.infer<typeof RuleSchema>

export function ruleData(input: RuleInput) {
  return {
    name: input.name,
    kinds: JSON.stringify(input.kinds ?? []),
    minMagnitude: input.minMagnitude ?? null,
    stormWindKt: input.stormWindKt ?? null,
    alertLevels: JSON.stringify(input.alertLevels ?? []),
    watchLat: input.watchLat ?? null,
    watchLon: input.watchLon ?? null,
    radiusKm: input.radiusKm ?? null,
    floodFlagged: input.floodFlagged ?? false,
    paused: input.paused ?? false,
  }
}

export async function GET() {
  const userId = await requireUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  try {
    await ensureAlertTables()
  } catch (err) {
    return NextResponse.json(
      { error: `Rule storage unavailable: ${err instanceof Error ? err.message : String(err)}` },
      { status: 500 },
    )
  }
  const rules = await db.alertRule.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    include: { _count: { select: { triggers: true } } },
  })
  return NextResponse.json({
    rules: rules.map((r) => ({
      id: r.id,
      name: r.name,
      kinds: JSON.parse(r.kinds),
      minMagnitude: r.minMagnitude,
      stormWindKt: r.stormWindKt,
      alertLevels: JSON.parse(r.alertLevels),
      watchLat: r.watchLat,
      watchLon: r.watchLon,
      radiusKm: r.radiusKm,
      floodFlagged: r.floodFlagged,
      paused: r.paused,
      lastTriggeredAt: r.lastTriggeredAt,
      createdAt: r.createdAt,
      triggerCount: r._count.triggers,
    })),
  })
}

export async function POST(req: NextRequest) {
  const userId = await requireUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  sweepIfNeeded()
  if (!rateLimit(`alerts:rules:create:${userId}`, 10, 60_000).ok) {
    return NextResponse.json({ error: 'Too many rule changes, wait a minute' }, { status: 429 })
  }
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
  const count = await db.alertRule.count({ where: { userId } })
  if (count >= 25) {
    return NextResponse.json({ error: 'Rule limit reached (25). Delete a rule to add another.' }, { status: 400 })
  }
  const rule = await db.alertRule.create({ data: { userId, ...ruleData(parsed.data) } })
  return NextResponse.json({ rule: { id: rule.id, name: rule.name } }, { status: 201 })
}
