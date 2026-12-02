import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireUserId, rateLimit } from '@/lib/api-guard'
import { ensureClassTables } from '@/lib/db-bootstrap'
import { makeJoinCode } from '@/lib/classroom'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'

export const dynamic = 'force-dynamic'

const CreateSchema = z.object({
 name: z.string().trim().min(3).max(60),
})

async function sessionRole(): Promise<string | undefined> {
 const session = await getServerSession(authOptions)
 return (session?.user as { role?: string } | undefined)?.role
}

/**
 * GET: the signed-in user's classroom world. taughtClasses = classes they
 * manage (teacher or admin), enrolledClasses = classes they joined as a
 * student. Guests get an honest 401.
 */
export async function GET() {
 await ensureClassTables()
 const userId = await requireUserId()
 if (!userId) {
  return NextResponse.json({ error: 'Sign in to see your classes.' }, { status: 401 })
 }
 const [taught, enrolled, role] = await Promise.all([
  db.class.findMany({
   where: { teacherId: userId },
   orderBy: { createdAt: 'desc' },
   select: {
    id: true,
    name: true,
    joinCode: true,
    createdAt: true,
    _count: { select: { enrollments: true, assignments: true } },
   },
  }),
  db.classEnrollment.findMany({
   where: { studentId: userId },
   orderBy: { joinedAt: 'desc' },
   select: {
    joinedAt: true,
    class: {
     select: {
      id: true,
      name: true,
      createdAt: true,
      teacher: { select: { name: true } },
      _count: { select: { enrollments: true, assignments: true } },
     },
    },
   },
  }),
  sessionRole(),
 ])
 return NextResponse.json({
  taughtClasses: taught.map((c) => ({
   id: c.id,
   name: c.name,
   joinCode: c.joinCode,
   createdAt: c.createdAt.toISOString(),
   memberCount: c._count.enrollments,
   assignmentCount: c._count.assignments,
  })),
  enrolledClasses: enrolled.map((e) => ({
   id: e.class.id,
   name: e.class.name,
   teacherName: e.class.teacher.name,
   joinedAt: e.joinedAt.toISOString(),
   memberCount: e.class._count.enrollments,
   assignmentCount: e.class._count.assignments,
  })),
  canTeach: role === 'admin' || role === 'teacher',
 })
}

/**
 * POST: create a class. teacher or admin only; admins can teach too, which
 * is honest because teacher is a role, not a licence the platform sells.
 * Join codes are retried on the (unlikely) unique collision.
 */
export async function POST(req: NextRequest) {
 await ensureClassTables()
 const userId = await requireUserId()
 if (!userId) {
  return NextResponse.json({ error: 'Sign in to create a class.' }, { status: 401 })
 }
 if (!rateLimit(`classes:create:${userId}`, 5, 60 * 60 * 1000).ok) {
  return NextResponse.json({ error: 'Too many class creations. Try again later.' }, { status: 429 })
 }
 const role = await sessionRole()
 if (role !== 'teacher' && role !== 'admin') {
  return NextResponse.json(
   { error: 'Creating classes needs the teacher role. An administrator can promote you from the Integrations > Team roles panel.' },
   { status: 403 }
  )
 }
 const parsed = CreateSchema.safeParse(await req.json().catch(() => null))
 if (!parsed.success) {
  return NextResponse.json({ error: 'Class name must be 3 to 60 characters.' }, { status: 400 })
 }
 for (let attempt = 0; attempt < 5; attempt++) {
  try {
   const klass = await db.class.create({
    data: { name: parsed.data.name, joinCode: makeJoinCode(), teacherId: userId },
   })
   return NextResponse.json(
    { class: { id: klass.id, name: klass.name, joinCode: klass.joinCode, createdAt: klass.createdAt.toISOString() } },
    { status: 201 }
   )
  } catch (e) {
   const msg = e instanceof Error ? e.message : String(e)
   if (!msg.includes('Unique constraint')) {
    console.error('[classes] create failed:', msg)
    return NextResponse.json({ error: msg }, { status: 500 })
   }
  }
 }
 return NextResponse.json({ error: 'Could not allocate a unique join code after 5 tries.' }, { status: 500 })
}
