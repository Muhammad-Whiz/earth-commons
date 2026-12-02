import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireUserId } from '@/lib/api-guard'
import { projectAccess, logActivity, sanitizeText } from '@/lib/collab'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * V3 Phase 10: edit or delete a shared project note. The author or the owner
 * may change it; both actions land in the project activity log.
 */

const NotePatchSchema = z.object({
  title: z.string().max(140).nullable().optional(),
  body: z.string().min(1).max(4000).optional(),
  color: z.enum(['amber', 'green', 'rose', 'sky', 'violet']).optional(),
  pinned: z.boolean().optional(),
})

async function loadNoteWithAccess(noteId: string, userId: string) {
  const note = await db.note.findUnique({ where: { id: noteId } })
  if (!note || !note.projectId) return { note: null, access: null }
  const access = await projectAccess(note.projectId, userId)
  return { note, access }
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { id } = await ctx.params
  const { note, access } = await loadNoteWithAccess(id, userId)
  if (!note || !access?.ok) return NextResponse.json({ error: 'Note not found' }, { status: 404 })
  if (note.userId !== userId && !access.isOwner) {
    return NextResponse.json({ error: 'Only the author or the owner can edit this note' }, { status: 403 })
  }

  const parsed = NotePatchSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Invalid note update' }, { status: 400 })

  const data: Record<string, unknown> = {}
  if (parsed.data.title !== undefined) data.title = parsed.data.title ? sanitizeText(parsed.data.title).slice(0, 140) : null
  if (parsed.data.body !== undefined) data.body = sanitizeText(parsed.data.body)
  if (parsed.data.color !== undefined) data.color = parsed.data.color
  if (parsed.data.pinned !== undefined) data.pinned = parsed.data.pinned

  await db.note.update({ where: { id }, data })
  const user = await db.user.findUnique({ where: { id: userId }, select: { name: true, email: true } })
  await logActivity({
    projectId: note.projectId as string,
    userId,
    actorName: user?.name ?? user?.email ?? 'Member',
    action: 'edited_note',
    detail: (note.title ?? note.body.slice(0, 80)),
  })
  return NextResponse.json({ ok: true })
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { id } = await ctx.params
  const { note, access } = await loadNoteWithAccess(id, userId)
  if (!note || !access?.ok) return NextResponse.json({ error: 'Note not found' }, { status: 404 })
  if (note.userId !== userId && !access.isOwner) {
    return NextResponse.json({ error: 'Only the author or the owner can delete this note' }, { status: 403 })
  }
  await db.note.delete({ where: { id } })
  const user = await db.user.findUnique({ where: { id: userId }, select: { name: true, email: true } })
  await logActivity({
    projectId: note.projectId as string,
    userId,
    actorName: user?.name ?? user?.email ?? 'Member',
    action: 'deleted_note',
    detail: note.title ?? note.body.slice(0, 80),
  })
  return NextResponse.json({ ok: true })
}
