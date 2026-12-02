import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUserId } from '@/lib/api-guard'
import { projectAccess } from '@/lib/collab'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** V3 Phase 10: members list for one project, membership required. */

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { id } = await ctx.params
  const access = await projectAccess(id, userId)
  if (!access.ok) return NextResponse.json({ error: 'Not a member of this project' }, { status: 403 })

  const members = await db.projectMember.findMany({
    where: { projectId: id },
    orderBy: { createdAt: 'asc' },
    include: { user: { select: { name: true, email: true } } },
  })
  return NextResponse.json({
    members: members.map((m) => ({
      id: m.id,
      userId: m.userId,
      role: m.role,
      name: m.user?.name ?? m.user?.email ?? 'Member',
      joinedAt: m.createdAt,
      isMe: m.userId === userId,
    })),
  })
}
