import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUserId } from '@/lib/api-guard'
import { projectAccess } from '@/lib/collab'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** V3 Phase 10: the project activity log, newest first, members only. */

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { id } = await ctx.params
  const access = await projectAccess(id, userId)
  if (!access.ok) return NextResponse.json({ error: 'Not a member of this project' }, { status: 403 })

  const rows = await db.projectActivity.findMany({
    where: { projectId: id },
    orderBy: { createdAt: 'desc' },
    take: 100,
  })
  return NextResponse.json({
    activity: rows.map((a) => ({
      id: a.id,
      actorName: a.actorName ?? 'Member',
      actorId: a.userId,
      action: a.action,
      detail: a.detail,
      createdAt: a.createdAt,
    })),
  })
}
