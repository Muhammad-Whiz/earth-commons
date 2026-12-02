import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireUserId, rateLimit } from '@/lib/api-guard'
import { projectAccess, logActivity, sanitizeText } from '@/lib/collab'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * V3 Phase 10: comment on a map annotation thread. Members only. The
 * annotation's project membership gates the write; the comment count and
 * thread render on the pin popup and in the team panel.
 */

const CommentSchema = z.object({
  body: z.string().min(1, 'Comment is empty').max(500),
})

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { id } = await ctx.params
  const annotation = await db.mapAnnotation.findUnique({ where: { id } })
  if (!annotation) return NextResponse.json({ error: 'Pin not found' }, { status: 404 })
  const access = await projectAccess(annotation.projectId, userId)
  if (!access.ok) return NextResponse.json({ error: 'Not a member of this project' }, { status: 403 })
  if (!rateLimit(`collab:comment:${userId}`, 60, 60_000).ok) {
    return NextResponse.json({ error: 'Too many comments, wait a minute' }, { status: 429 })
  }

  const parsed = CommentSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid comment' }, { status: 400 })
  }

  const user = await db.user.findUnique({ where: { id: userId }, select: { name: true, email: true } })
  const comment = await db.annotationComment.create({
    data: {
      annotationId: id,
      userId,
      authorName: user?.name ?? user?.email ?? 'Member',
      body: sanitizeText(parsed.data.body).slice(0, 500),
    },
  })
  await db.mapAnnotation.update({ where: { id }, data: { updatedAt: new Date() } })
  await logActivity({
    projectId: annotation.projectId,
    userId,
    actorName: comment.authorName,
    action: 'commented',
    detail: `${annotation.title}: ${comment.body.slice(0, 60)}`,
  })
  return NextResponse.json(
    { comment: { id: comment.id, authorName: comment.authorName, body: comment.body, createdAt: comment.createdAt } },
    { status: 201 },
  )
}
