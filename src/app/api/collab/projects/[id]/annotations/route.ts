import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireUserId, rateLimit } from '@/lib/api-guard'
import { projectAccess, logActivity, sanitizeText } from '@/lib/collab'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * V3 Phase 10: map annotations (pins with comment threads) on a shared
 * project. Members drop pins anywhere on the Atlas and discuss them in
 * threads; pins render on the Atlas map for everyone in the project.
 */

const AnnotationCreateSchema = z.object({
  lng: z.number().min(-180).max(180),
  lat: z.number().min(-90).max(90),
  title: z.string().min(1, 'Pin needs a title').max(120),
})

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { id } = await ctx.params
  const access = await projectAccess(id, userId)
  if (!access.ok) return NextResponse.json({ error: 'Not a member of this project' }, { status: 403 })

  const rows = await db.mapAnnotation.findMany({
    where: { projectId: id },
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: { comments: { orderBy: { createdAt: 'asc' }, take: 100 } },
  })
  return NextResponse.json({
    annotations: rows.map((a) => ({
      id: a.id,
      lng: a.lng,
      lat: a.lat,
      title: a.title,
      status: a.status,
      createdBy: a.createdBy,
      creatorName: a.creatorName ?? 'Member',
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
      commentCount: a.comments.length,
      comments: a.comments.map((c) => ({
        id: c.id,
        authorName: c.authorName,
        authorId: c.userId,
        body: c.body,
        createdAt: c.createdAt,
      })),
    })),
  })
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const userId = await requireUserId()
  if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { id } = await ctx.params
  const access = await projectAccess(id, userId)
  if (!access.ok) return NextResponse.json({ error: 'Not a member of this project' }, { status: 403 })
  if (!rateLimit(`collab:annotation:${userId}`, 30, 60_000).ok) {
    return NextResponse.json({ error: 'Too many pins, wait a minute' }, { status: 429 })
  }

  const parsed = AnnotationCreateSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid pin' }, { status: 400 })
  }

  const user = await db.user.findUnique({ where: { id: userId }, select: { name: true, email: true } })
  const annotation = await db.mapAnnotation.create({
    data: {
      projectId: id,
      lng: parsed.data.lng,
      lat: parsed.data.lat,
      title: sanitizeText(parsed.data.title).slice(0, 120),
      createdBy: userId,
      creatorName: user?.name ?? user?.email ?? 'Member',
    },
  })
  await logActivity({
    projectId: id,
    userId,
    actorName: user?.name ?? user?.email ?? 'Member',
    action: 'added_annotation',
    detail: annotation.title,
  })
  return NextResponse.json({ annotation: { id: annotation.id } }, { status: 201 })
}
