import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireUserId, rateLimit } from '@/lib/api-guard'
import { projectAccess, newCollabToken, logActivity } from '@/lib/collab'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * V3 Phase 10: invite links for a project I own.
 * GET  -> active invites (owner only) for the invite manager.
 * POST -> mint a new invite token: /join/{token}, capped uses, expiring.
 */

const InviteSchema = z.object({
  uses: z.number().int().min(1).max(50).optional(),
  expiresInDays: z.number().int().min(1).max(30).optional(),
})

async function actorName(userId: string): Promise<string> {
  const u = await db.user.findUnique({ where: { id: userId }, select: { name: true, email: true } })
  return u?.name ?? u?.email ?? 'Owner'
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { id } = await ctx.params
  const access = await projectAccess(id, userId)
  if (!access.ok || !access.isOwner) return NextResponse.json({ error: 'Owner only' }, { status: 403 })

  const now = new Date()
  const invites = await db.projectInvite.findMany({
    where: { projectId: id },
    orderBy: { createdAt: 'desc' },
    take: 20,
  })
  return NextResponse.json({
    invites: invites.map((i) => ({
      id: i.id,
      token: i.token,
      usesRemaining: i.usesRemaining,
      expiresAt: i.expiresAt,
      revoked: i.revoked,
      expired: i.expiresAt <= now,
      createdAt: i.createdAt,
    })),
  })
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { id } = await ctx.params
  const access = await projectAccess(id, userId)
  if (!access.ok || !access.isOwner) return NextResponse.json({ error: 'Owner only' }, { status: 403 })
  if (!rateLimit(`collab:invite:${userId}`, 10, 60_000).ok) {
    return NextResponse.json({ error: 'Too many invites, wait a minute' }, { status: 429 })
  }

  const body: unknown = await req.json().catch(() => ({}))
  const parsed = InviteSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Invalid invite settings' }, { status: 400 })

  const uses = parsed.data.uses ?? 10
  const days = parsed.data.expiresInDays ?? 7
  const token = newCollabToken()
  const invite = await db.projectInvite.create({
    data: {
      projectId: id,
      token,
      createdBy: userId,
      usesRemaining: uses,
      expiresAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000),
    },
  })
  await logActivity({
    projectId: id,
    userId,
    actorName: await actorName(userId),
    action: 'invited_member',
    detail: `Invite link minted: ${uses} uses, expires in ${days} day${days === 1 ? '' : 's'}`,
  })
  return NextResponse.json({ token: invite.token, usesRemaining: invite.usesRemaining, expiresAt: invite.expiresAt }, { status: 201 })
}

/** Revoke an invite (owner only). */
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { id } = await ctx.params
  const access = await projectAccess(id, userId)
  if (!access.ok || !access.isOwner) return NextResponse.json({ error: 'Owner only' }, { status: 403 })
  const token = new URL(req.url).searchParams.get('token')
  if (!token) return NextResponse.json({ error: 'Missing token' }, { status: 400 })
  const updated = await db.projectInvite.updateMany({
    where: { token, projectId: id },
    data: { revoked: true },
  })
  if (updated.count === 0) return NextResponse.json({ error: 'Invite not found' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
