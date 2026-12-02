import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireUserId, rateLimit } from '@/lib/api-guard'
import { ensureClassTables } from '@/lib/db-bootstrap'
import { canManage } from '@/lib/classroom'
import { LEARNING_PATHS } from '@/lib/learning-paths'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'

export const dynamic = 'force-dynamic'

const AddSchema = z.object({
 kind: z.enum(['course', 'path']),
 slug: z.string().trim().min(3).max(64),
})

async function sessionRole(): Promise<string | undefined> {
 const session = await getServerSession(authOptions)
 return (session?.user as { role?: string } | undefined)?.role
}

/** POST: assign a course or a learning path to the class. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ classId: string }> }) {
 await ensureClassTables()
 const userId = await requireUserId()
 if (!userId) {
  return NextResponse.json({ error: 'Sign in first.' }, { status: 401 })
 }
 if (!rateLimit(`assignments:add:${userId}`, 20, 60 * 60 * 1000).ok) {
  return NextResponse.json({ error: 'Too many assignment changes. Try again later.' }, { status: 429 })
 }
 const { classId } = await params
 const klass = await db.class.findUnique({ where: { id: classId }, select: { id: true, name: true, teacherId: true } })
 if (!klass) {
  return NextResponse.json({ error: 'Class not found.' }, { status: 404 })
 }
 if (!canManage(await sessionRole(), klass.teacherId, userId)) {
  return NextResponse.json({ error: 'Only the class teacher or an administrator can assign work.' }, { status: 403 })
 }
 const parsed = AddSchema.safeParse(await req.json().catch(() => null))
 if (!parsed.success) {
  return NextResponse.json({ error: 'kind must be course or path and slug must be present.' }, { status: 400 })
 }
 const { kind, slug } = parsed.data
 let title: string
 if (kind === 'course') {
  const course = await db.course.findUnique({ where: { slug }, select: { title: true, published: true } })
  if (!course || !course.published) {
   return NextResponse.json({ error: `No published course with slug ${slug}.` }, { status: 400 })
  }
  title = course.title
 } else {
  const path = LEARNING_PATHS.find((p) => p.id === slug)
  if (!path) {
   return NextResponse.json({ error: `No learning path with id ${slug}.` }, { status: 400 })
  }
  title = path.title
 }
 try {
  const assignment = await db.assignment.create({ data: { classId: klass.id, kind, slug, title } })
  return NextResponse.json(
   { assignment: { id: assignment.id, kind: assignment.kind, slug: assignment.slug, title: assignment.title } },
   { status: 201 }
  )
 } catch (e) {
  const msg = e instanceof Error ? e.message : String(e)
  if (msg.includes('Unique constraint')) {
   return NextResponse.json({ error: 'That course or path is already assigned to this class.' }, { status: 409 })
  }
  console.error('[assignments] create failed:', msg)
  return NextResponse.json({ error: msg }, { status: 500 })
 }
}

/** DELETE: remove an assignment from the class (?id=assignmentId). */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ classId: string }> }) {
 await ensureClassTables()
 const userId = await requireUserId()
 if (!userId) {
  return NextResponse.json({ error: 'Sign in first.' }, { status: 401 })
 }
 const { classId } = await params
 const id = req.nextUrl.searchParams.get('id') ?? ''
 const klass = await db.class.findUnique({ where: { id: classId }, select: { id: true, teacherId: true } })
 if (!klass) {
  return NextResponse.json({ error: 'Class not found.' }, { status: 404 })
 }
 if (!canManage(await sessionRole(), klass.teacherId, userId)) {
  return NextResponse.json({ error: 'Only the class teacher or an administrator can remove assignments.' }, { status: 403 })
 }
 const deleted = await db.assignment.deleteMany({ where: { id, classId: klass.id } })
 if (deleted.count === 0) {
  return NextResponse.json({ error: 'Assignment not found in this class.' }, { status: 404 })
 }
 return NextResponse.json({ deleted: id })
}
