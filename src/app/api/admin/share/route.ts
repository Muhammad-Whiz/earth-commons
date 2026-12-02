import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { rateLimit, sweepIfNeeded } from '@/lib/api-guard'
import { ensureShareTables } from '@/lib/db-bootstrap'
import { isShareKind } from '@/lib/share'

export const dynamic = 'force-dynamic'

const RoleSchema = z.object({
  id: z.string().trim().min(4).max(64),
  approved: z.boolean(),
})

/**
 * Gallery moderation, admin-only (same gate as team roles): list every share
 * artifact by state and flip the approved toggle. An approved artifact appears
 * in /gallery and its card shows the approved state honestly in the owner's
 * share list; a denied (unapproved) artifact keeps a working /s/{token} URL
 * but never enters the gallery.
 */
async function requireAdmin() {
  const session = await getServerSession(authOptions)
  const user = session?.user
  if (!user || user.role !== 'admin') {
    return { user: null, res: NextResponse.json(
      { error: 'Share moderation is restricted to administrators.' },
      { status: 403 },
    ) }
  }
  return { user, res: null }
}

export async function GET(req: NextRequest) {
  sweepIfNeeded()
  const { res } = await requireAdmin()
  if (res) return res
  if (!rateLimit('share:admin:get', 60, 60_000).ok) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }
  try {
    await ensureShareTables()
  } catch (err) {
    return NextResponse.json(
      { error: `Share tables unavailable: ${err instanceof Error ? err.message : String(err)}` },
      { status: 500 },
    )
  }

  const state = req.nextUrl.searchParams.get('state') ?? 'all'
  const kindRaw = req.nextUrl.searchParams.get('kind')
  const kind = kindRaw && isShareKind(kindRaw) ? kindRaw : undefined

  const where = {
    ...(state === 'pending' ? { approved: false } : state === 'approved' ? { approved: true } : {}),
    ...(kind ? { kind } : {}),
  }

  const rows = await db.shareArtifact.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 200,
    select: {
      id: true,
      token: true,
      kind: true,
      title: true,
      approved: true,
      createdAt: true,
      updatedAt: true,
      user: { select: { name: true, email: true } },
    },
  })

  const items = rows.map((r) => ({
    id: r.id,
    token: r.token,
    kind: r.kind,
    title: r.title,
    approved: r.approved,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    owner: r.user?.name?.trim() || r.user?.email || 'unknown',
  }))

  const counts = {
    total: await db.shareArtifact.count(),
    approved: await db.shareArtifact.count({ where: { approved: true } }),
    pending: await db.shareArtifact.count({ where: { approved: false } }),
  }

  return NextResponse.json({ items, counts })
}

export async function PATCH(req: NextRequest) {
  sweepIfNeeded()
  const { res } = await requireAdmin()
  if (res) return res
  if (!rateLimit('share:admin:patch', 60, 60_000).ok) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }

  const parsed = RoleSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: 'Expected { id, approved }' }, { status: 400 })
  }

  try {
    await ensureShareTables()
  } catch (err) {
    return NextResponse.json(
      { error: `Share tables unavailable: ${err instanceof Error ? err.message : String(err)}` },
      { status: 500 },
    )
  }

  const existing = await db.shareArtifact.findUnique({ where: { id: parsed.data.id }, select: { id: true } })
  if (!existing) {
    return NextResponse.json({ error: 'Share artifact not found' }, { status: 404 })
  }
  const row = await db.shareArtifact.update({
    where: { id: parsed.data.id },
    data: { approved: parsed.data.approved, updatedAt: new Date() },
    select: { id: true, token: true, approved: true },
  })
  return NextResponse.json({ ok: true, artifact: row })
}
