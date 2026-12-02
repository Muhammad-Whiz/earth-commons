import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUserId } from '@/lib/api-guard'
import { ensureCollabTables } from '@/lib/db-bootstrap'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * V3 Phase 10: collaboration lite. GET lists every project the user owns or
 * is a member of, with members and my role, so the Workspace Team tab can
 * show the shared-work shelf.
 */

export async function GET() {
  const userId = await requireUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  try {
    await ensureCollabTables()
  } catch (err) {
    return NextResponse.json(
      { error: `Collaboration storage unavailable: ${err instanceof Error ? err.message : String(err)}` },
      { status: 500 },
    )
  }

  const memberships = await db.projectMember.findMany({
    where: { userId },
    include: { project: { include: { members: { include: { user: { select: { name: true, email: true } } } } } } },
  })

  // projects owned but (still) without a membership row are picked up too
  const owned = await db.project.findMany({
    where: { ownerUserId: userId, id: { notIn: memberships.map((m) => m.projectId) } },
    include: { members: { include: { user: { select: { name: true, email: true } } } } },
  })

  const serialize = (p: {
    id: string
    title: string
    kind: string
    description: string | null
    updatedAt: Date
    ownerUserId: string | null
    members: { id: string; userId: string; role: string; createdAt: Date; user: { name: string | null; email: string | null } }[]
  }, role: 'owner' | 'collaborator') => ({
    id: p.id,
    title: p.title,
    kind: p.kind,
    description: p.description,
    updatedAt: p.updatedAt,
    isOwner: role === 'owner',
    myRole: role,
    members: p.members.map((m) => ({
      id: m.id,
      userId: m.userId,
      role: m.role,
      name: m.user?.name ?? m.user?.email ?? 'Member',
      joinedAt: m.createdAt,
      isMe: m.userId === userId,
    })),
    memberCount: p.members.length,
  })

  const mine = memberships.map((m) =>
    serialize(m.project, m.project.ownerUserId === userId ? 'owner' : (m.role as 'owner' | 'collaborator')),
  )
  const ownedExtra = owned.map((p) => serialize(p, 'owner'))

  const sortNewest = (a: { updatedAt: string | Date }, b: { updatedAt: string | Date }) =>
    new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  const projects = [...mine, ...ownedExtra].sort(sortNewest)

  return NextResponse.json({ projects })
}
