import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireUserId, rateLimit } from '@/lib/api-guard'
import { projectAccess, logActivity, sanitizeText } from '@/lib/collab'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * V3 Phase 10: shared project notes. Every member (owner included) can add
 * notes; the list is shared across the team. DB is the source of truth; the
 * client mirrors it over the collab socket when the sandbox realtime service
 * is up and falls back to polling elsewhere.
 */

const NoteCreateSchema = z.object({
  title: z.string().max(140).optional(),
  body: z.string().min(1, 'Note body is required').max(4000),
  color: z.enum(['amber', 'green', 'rose', 'sky', 'violet']).optional(),
  kind: z.enum(['note', 'sticky']).optional(),
})

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { id } = await ctx.params
  const access = await projectAccess(id, userId)
  if (!access.ok) return NextResponse.json({ error: 'Not a member of this project' }, { status: 403 })

  const rows = await db.note.findMany({
    where: { projectId: id },
    orderBy: [{ pinned: 'desc' }, { updatedAt: 'desc' }],
    take: 100,
    include: { user: { select: { name: true, email: true } } },
  })
  return NextResponse.json({
    notes: rows.map((n) => ({
      id: n.id,
      title: n.title,
      body: n.body,
      color: n.color,
      kind: n.kind,
      pinned: n.pinned,
      authorName: n.user?.name ?? n.user?.email ?? 'Member',
      authorId: n.userId,
      createdAt: n.createdAt,
      updatedAt: n.updatedAt,
    })),
  })
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { id } = await ctx.params
  const access = await projectAccess(id, userId)
  if (!access.ok) return NextResponse.json({ error: 'Not a member of this project' }, { status: 403 })
  if (!rateLimit(`collab:note:${userId}`, 30, 60_000).ok) {
    return NextResponse.json({ error: 'Too many notes, wait a minute' }, { status: 429 })
  }

  const parsed = NoteCreateSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid note' }, { status: 400 })
  }

  const user = await db.user.findUnique({ where: { id: userId }, select: { name: true, email: true } })
  const note = await db.note.create({
    data: {
      userId,
      projectId: id,
      kind: parsed.data.kind ?? 'note',
      title: parsed.data.title ? sanitizeText(parsed.data.title).slice(0, 140) : null,
      body: sanitizeText(parsed.data.body),
      color: parsed.data.color ?? 'amber',
    },
  })
  await logActivity({
    projectId: id,
    userId,
    actorName: user?.name ?? user?.email ?? 'Member',
    action: 'added_note',
    detail: note.title ?? note.body.slice(0, 80),
  })
  return NextResponse.json({ note: { id: note.id } }, { status: 201 })
}
