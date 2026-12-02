import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUserId, rateLimit } from '@/lib/api-guard'
import { ensureCollabTables, logActivity } from '@/lib/collab'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * V3 Phase 10: public invite preview + join.
 * GET  /api/collab/invite/{token} -> what am I joining (public, honest states)
 * POST /api/collab/invite/{token} -> join as collaborator (signed-in, one row per user)
 */

async function loadInvite(token: string) {
  await ensureCollabTables()
  return db.projectInvite.findUnique({
    where: { token },
    include: {
      project: { select: { id: true, title: true, kind: true, description: true, owner: { select: { name: true, email: true } } } },
    },
  })
}

function inviteState(invite: NonNullable<Awaited<ReturnType<typeof loadInvite>>>) {
  const expired = invite.expiresAt <= new Date()
  const exhausted = invite.usesRemaining <= 0
  const valid = !invite.revoked && !expired && !exhausted
  return { valid, expired, exhausted, revoked: invite.revoked }
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params
  const invite = await loadInvite(token)
  if (!invite || !invite.project) {
    return NextResponse.json({ error: 'Invite not found' }, { status: 404 })
  }
  const state = inviteState(invite)
  return NextResponse.json({
    projectTitle: invite.project.title,
    projectKind: invite.project.kind,
    projectDescription: invite.project.description,
    ownerName: invite.project.owner?.name ?? invite.project.owner?.email ?? 'the owner',
    usesRemaining: invite.usesRemaining,
    expiresAt: invite.expiresAt,
    ...state,
  })
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const userId = await requireUserId()
  if (!userId) return NextResponse.json({ error: 'Sign in to join a shared project' }, { status: 401 })
  const { token } = await ctx.params
  if (!rateLimit(`collab:join:${userId}`, 6, 60_000).ok) {
    return NextResponse.json({ error: 'Too many join attempts, wait a minute' }, { status: 429 })
  }
  const invite = await loadInvite(token)
  if (!invite || !invite.project) return NextResponse.json({ error: 'Invite not found' }, { status: 404 })
  const state = inviteState(invite)
  if (state.revoked) return NextResponse.json({ error: 'This invite was revoked by the owner' }, { status: 410 })
  if (state.expired) return NextResponse.json({ error: 'This invite expired' }, { status: 410 })
  if (state.exhausted) return NextResponse.json({ error: 'This invite ran out of uses' }, { status: 410 })

  const already = await db.projectMember.findUnique({
    where: { projectId_userId: { projectId: invite.projectId, userId } },
  })
  if (already) return NextResponse.json({ ok: true, alreadyMember: true, projectId: invite.projectId })

  const user = await db.user.findUnique({ where: { id: userId }, select: { name: true, email: true } })
  const actor = user?.name ?? user?.email ?? 'New member'

  const [membership] = await db.$transaction([
    db.projectMember.create({
      data: { projectId: invite.projectId, userId, role: 'collaborator' },
    }),
    db.projectInvite.update({
      where: { id: invite.id },
      data: { usesRemaining: { decrement: 1 } },
    }),
  ])
  await logActivity({
    projectId: invite.projectId,
    userId,
    actorName: actor,
    action: 'joined_project',
    detail: 'Joined via invite link',
  })
  return NextResponse.json({
    ok: true,
    projectId: invite.projectId,
    membershipId: membership.id,
    alreadyMember: false,
  }, { status: 201 })
}
