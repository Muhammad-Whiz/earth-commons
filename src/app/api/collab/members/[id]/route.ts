import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUserId } from '@/lib/api-guard'
import { projectAccess, logActivity } from '@/lib/collab'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * V3 Phase 10: remove a member. The owner can remove anyone; a member can
 * remove themselves (leave). Membership row + activity log updated.
 */

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { id } = await ctx.params
  const member = await db.projectMember.findUnique({ where: { id }, include: { project: true } })
  if (!member) return NextResponse.json({ error: 'Membership not found' }, { status: 404 })

  const access = await projectAccess(member.projectId, userId)
  if (!access.ok) return NextResponse.json({ error: 'Not a member of this project' }, { status: 403 })
  const isSelf = member.userId === userId
  if (!isSelf && !access.isOwner) {
    return NextResponse.json({ error: 'Only the owner can remove other members' }, { status: 403 })
  }
  if (member.role === 'owner' && !isSelf) {
    return NextResponse.json({ error: 'The owner row cannot be removed' }, { status: 400 })
  }

  await db.projectMember.delete({ where: { id } })
  const actor = await db.user.findUnique({ where: { id: userId }, select: { name: true, email: true } })
  const target = await db.user.findUnique({ where: { id: member.userId }, select: { name: true, email: true } })
  await logActivity({
    projectId: member.projectId,
    userId,
    actorName: actor?.name ?? actor?.email ?? 'Member',
    action: isSelf ? 'left_project' : 'removed_member',
    detail: isSelf ? 'Left the project' : `Removed ${target?.name ?? target?.email ?? 'a member'}`,
  })
  return NextResponse.json({ ok: true })
}
