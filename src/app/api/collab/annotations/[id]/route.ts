import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireUserId } from '@/lib/api-guard'
import { projectAccess, logActivity } from '@/lib/collab'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * V3 Phase 10: resolve/reopen or delete a map annotation. Creator or owner.
 */

const AnnotationPatchSchema = z.object({
  status: z.enum(['open', 'resolved']).optional(),
  title: z.string().min(1).max(120).optional(),
})

async function loadAnnotation(id: string, userId: string) {
  const annotation = await db.mapAnnotation.findUnique({ where: { id } })
  if (!annotation) return { annotation: null, access: null }
  const access = await projectAccess(annotation.projectId, userId)
  return { annotation, access }
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { id } = await ctx.params
  const { annotation, access } = await loadAnnotation(id, userId)
  if (!annotation || !access?.ok) return NextResponse.json({ error: 'Pin not found' }, { status: 404 })

  const parsed = AnnotationPatchSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Invalid pin update' }, { status: 400 })

  const data: Record<string, unknown> = {}
  if (parsed.data.status !== undefined) data.status = parsed.data.status
  if (parsed.data.title !== undefined) data.title = parsed.data.title.slice(0, 120)

  await db.mapAnnotation.update({ where: { id }, data })
  const user = await db.user.findUnique({ where: { id: userId }, select: { name: true, email: true } })
  if (parsed.data.status && parsed.data.status !== annotation.status) {
    await logActivity({
      projectId: annotation.projectId,
      userId,
      actorName: user?.name ?? user?.email ?? 'Member',
      action: parsed.data.status === 'resolved' ? 'resolved_annotation' : 'reopened_annotation',
      detail: annotation.title,
    })
  }
  return NextResponse.json({ ok: true })
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { id } = await ctx.params
  const { annotation, access } = await loadAnnotation(id, userId)
  if (!annotation || !access?.ok) return NextResponse.json({ error: 'Pin not found' }, { status: 404 })
  if (annotation.createdBy !== userId && !access.isOwner) {
    return NextResponse.json({ error: 'Only the pin author or the owner can delete it' }, { status: 403 })
  }
  await db.mapAnnotation.delete({ where: { id } })
  const user = await db.user.findUnique({ where: { id: userId }, select: { name: true, email: true } })
  await logActivity({
    projectId: annotation.projectId,
    userId,
    actorName: user?.name ?? user?.email ?? 'Member',
    action: 'deleted_annotation',
    detail: annotation.title,
  })
  return NextResponse.json({ ok: true })
}
