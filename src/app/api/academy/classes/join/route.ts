import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireUserId, rateLimit } from '@/lib/api-guard'
import { ensureClassTables } from '@/lib/db-bootstrap'
import { isValidJoinCode } from '@/lib/classroom'

export const dynamic = 'force-dynamic'

const JoinSchema = z.object({
 code: z.string().trim().toUpperCase().min(6).max(6),
})

const LeaveSchema = z.object({
 code: z.string().trim().toUpperCase().min(6).max(6),
})

/** POST: join a class by its 6-character join code. */
export async function POST(req: NextRequest) {
 await ensureClassTables()
 const userId = await requireUserId()
 if (!userId) {
  return NextResponse.json({ error: 'Sign in to join a class.' }, { status: 401 })
 }
 if (!rateLimit(`classes:join:${userId}`, 10, 60 * 60 * 1000).ok) {
  return NextResponse.json({ error: 'Too many join attempts. Try again later.' }, { status: 429 })
 }
 const parsed = JoinSchema.safeParse(await req.json().catch(() => null))
 if (!parsed.success) {
  return NextResponse.json({ error: 'Enter the 6-character join code your teacher gave you.' }, { status: 400 })
 }
 if (!isValidJoinCode(parsed.data.code)) {
  return NextResponse.json({ error: 'That code format is not valid. Codes use letters and digits but never I, O, 0 or 1.' }, { status: 400 })
 }
 const klass = await db.class.findUnique({ where: { joinCode: parsed.data.code } })
 if (!klass) {
  return NextResponse.json({ error: 'No class matches that join code. Check it with your teacher.' }, { status: 404 })
 }
 if (klass.teacherId === userId) {
  return NextResponse.json({ error: 'You teach this class, so you cannot join it as a student.' }, { status: 400 })
 }
 try {
  const enrollment = await db.classEnrollment.create({
   data: { classId: klass.id, studentId: userId },
   include: { class: { select: { id: true, name: true } } },
  })
  return NextResponse.json(
   { joined: { classId: enrollment.class.id, name: enrollment.class.name, joinedAt: enrollment.joinedAt.toISOString() } },
   { status: 201 }
  )
 } catch (e) {
  const msg = e instanceof Error ? e.message : String(e)
  if (msg.includes('Unique constraint')) {
   return NextResponse.json({ error: 'You have already joined this class.' }, { status: 409 })
  }
  console.error('[classes:join] failed:', msg)
  return NextResponse.json({ error: msg }, { status: 500 })
 }
}

/** DELETE: leave a class by its join code. */
export async function DELETE(req: NextRequest) {
 await ensureClassTables()
 const userId = await requireUserId()
 if (!userId) {
  return NextResponse.json({ error: 'Sign in first.' }, { status: 401 })
 }
 const code = req.nextUrl.searchParams.get('code')?.trim().toUpperCase() ?? ''
 const parsed = LeaveSchema.safeParse({ code })
 if (!parsed.success) {
  return NextResponse.json({ error: 'Provide the 6-character class code to leave.' }, { status: 400 })
 }
 const klass = await db.class.findUnique({ where: { joinCode: parsed.data.code } })
 if (!klass) {
  return NextResponse.json({ error: 'No class matches that join code.' }, { status: 404 })
 }
 const deleted = await db.classEnrollment.deleteMany({ where: { classId: klass.id, studentId: userId } })
 if (deleted.count === 0) {
  return NextResponse.json({ error: 'You are not enrolled in that class.' }, { status: 404 })
 }
 return NextResponse.json({ left: { classId: klass.id, name: klass.name } })
}
