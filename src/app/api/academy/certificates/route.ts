import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireUserId, rateLimit, sweepIfNeeded } from '@/lib/api-guard'
import { ensureLearningTables } from '@/lib/db-bootstrap'

export const dynamic = 'force-dynamic'

const ClaimSchema = z.object({
 courseSlug: z.string().trim().min(3).max(64),
})

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no I, O, 0, 1: verification codes are read aloud

function newCode(): string {
 let s = ''
 for (let i = 0; i < 8; i += 1) {
  s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
 }
 return `EC-${s}`
}

/**
 * Claim a course certificate. The completion claim is NEVER taken from the
 * client: this route re-reads LessonProgress from the database, requires
 * every lesson of the course to be completed, aggregates the quiz scores
 * from those rows and only then issues (or refreshes) the certificate.
 */
export async function POST(req: NextRequest) {
 sweepIfNeeded()
 const userId = await requireUserId()
 if (!userId) {
  return NextResponse.json({ error: 'Sign in to claim certificates' }, { status: 401 })
 }
 if (!rateLimit(`certs:post:${userId}`, 20, 60_000).ok) {
  return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
 }

 const body: unknown = await req.json().catch(() => null)
 const parsed = ClaimSchema.safeParse(body)
 if (!parsed.success) return NextResponse.json({ error: 'Invalid input' }, { status: 400 })
 const courseSlug = parsed.data.courseSlug

 const course = await db.course.findUnique({
  where: { slug: courseSlug },
  include: { lessons: { select: { id: true } } },
 })
 if (!course) return NextResponse.json({ error: 'Course not found' }, { status: 404 })

 const lessonsTotal = course.lessons.length
 if (lessonsTotal === 0) {
  return NextResponse.json({ error: 'Course has no lessons yet' }, { status: 400 })
 }

 const progress = await db.lessonProgress.findMany({
  where: { userId, lessonId: { in: course.lessons.map((l) => l.id) } },
 })
 const lessonsDone = progress.length
 if (lessonsDone < lessonsTotal) {
  return NextResponse.json(
   { error: `Course not finished yet: ${lessonsDone}/${lessonsTotal} lessons completed. Finish every lesson quiz first.` },
   { status: 400 },
  )
 }

 const quizScore = progress.reduce((s, p) => s + p.quizScore, 0)
 const quizTotal = progress.reduce((s, p) => s + p.quizTotal, 0)

 try {
  await ensureLearningTables()
 } catch (err) {
  return NextResponse.json(
   { error: `Learning tables unavailable: ${err instanceof Error ? err.message : String(err)}` },
   { status: 500 },
  )
 }

 // idempotent claim: re-claiming refreshes the stats but keeps the code stable
 const existing = await db.certificate.findUnique({
  where: { userId_courseSlug: { userId, courseSlug } },
 })
 let cert = existing
 if (existing) {
  cert = await db.certificate.update({
   where: { id: existing.id },
   data: { lessonsDone, lessonsTotal, quizScore, quizTotal },
  })
 } else {
  // collision-safe code minting (the alphabet has 32^8 combinations)
  for (let attempt = 0; attempt < 5; attempt += 1) {
   try {
    cert = await db.certificate.create({
     data: {
      code: newCode(),
      userId,
      courseSlug,
      courseTitle: course.title,
      lessonsDone,
      lessonsTotal,
      quizScore,
      quizTotal,
     },
    })
    break
   } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    if (!msg.includes('Unique constraint')) throw err
    if (attempt === 4) throw err
   }
  }
 }

 return NextResponse.json({ certificate: cert && { ...cert, issuedAt: cert.issuedAt.toISOString() } })
}

/** The caller's issued certificates, newest first. */
export async function GET() {
 const userId = await requireUserId()
 if (!userId) {
  return NextResponse.json({ error: 'Sign in to see your certificates' }, { status: 401 })
 }

 try {
  await ensureLearningTables()
 } catch (err) {
  return NextResponse.json(
   { error: `Learning tables unavailable: ${err instanceof Error ? err.message : String(err)}` },
   { status: 500 },
  )
 }

 const certs = await db.certificate.findMany({
  where: { userId },
  orderBy: { issuedAt: 'desc' },
 })
 return NextResponse.json({
  certificates: certs.map((c) => ({ ...c, issuedAt: c.issuedAt.toISOString() })),
 })
}
