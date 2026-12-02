import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireUserId, rateLimit, sweepIfNeeded } from '@/lib/api-guard'
import { ensureLearningTables } from '@/lib/db-bootstrap'
import { LEARNING_PATHS, validatePaths, type LearningPath } from '@/lib/learning-paths'

export const dynamic = 'force-dynamic'

const ToggleSchema = z.object({
 pathId: z.string().trim().min(3).max(64),
 stepIdx: z.number().int().min(0).max(16),
 done: z.boolean(),
})

/**
 * Per-step completion state for one path id: course steps are recomputed
 * from LessonProgress on every read (real auto-verification), action steps
 * come from PathStepDone rows.
 */
async function courseCompletionFor(userId: string): Promise<Map<string, { done: number; total: number }>> {
 const lessons = await db.lesson.findMany({
  select: { id: true, courseId: true, course: { select: { slug: true } } },
 })
 const progress = await db.lessonProgress.findMany({
  where: { userId },
  select: { lessonId: true },
 })
 const doneByCourse = new Map<string, number>()
 const totalByCourse = new Map<string, number>()
 for (const l of lessons) {
  totalByCourse.set(l.course.slug, (totalByCourse.get(l.course.slug) ?? 0) + 1)
 }
 const doneLessonIds = new Set(progress.map((p) => p.lessonId))
 for (const l of lessons) {
  if (doneLessonIds.has(l.id)) {
   doneByCourse.set(l.course.slug, (doneByCourse.get(l.course.slug) ?? 0) + 1)
  }
 }
 const out = new Map<string, { done: number; total: number }>()
 for (const [slug, total] of totalByCourse) {
  out.set(slug, { done: doneByCourse.get(slug) ?? 0, total })
 }
 return out
}

function shapePaths(
 userId: string | null,
 manualDone: Set<string>,
 courseDone: Map<string, { done: number; total: number }>,
): Array<LearningPath & { stepsDone: boolean[]; completedCount: number }> {
 return LEARNING_PATHS.map((p) => {
  const stepsDone = p.steps.map((s) => {
   if (s.kind === 'course') {
    const c = s.slug ? courseDone.get(s.slug) : undefined
    return Boolean(c && c.total > 0 && c.done >= c.total)
   }
   return manualDone.has(`${p.id}:${p.steps.indexOf(s)}`)
  })
  return {
   ...p,
   stepsDone,
   completedCount: stepsDone.filter(Boolean).length,
  }
 })
}

export async function GET() {
 const pathErrs = validatePaths()
 if (pathErrs.length > 0) {
  // registry is code; a broken entry is a deploy-time bug, fail loudly
  return NextResponse.json({ error: `Path registry invalid: ${pathErrs.join('; ')}` }, { status: 500 })
 }

 const userId = await requireUserId()
 if (!userId) {
  return NextResponse.json({
   signedIn: false,
   paths: LEARNING_PATHS.map((p) => ({ ...p, stepsDone: p.steps.map(() => false), completedCount: 0 })),
  })
 }

 try {
  await ensureLearningTables()
 } catch (err) {
  return NextResponse.json(
   { error: `Learning tables unavailable: ${err instanceof Error ? err.message : String(err)}` },
   { status: 500 },
  )
 }

 const [manual, courseDone] = await Promise.all([
  db.pathStepDone.findMany({ where: { userId }, select: { pathId: true, stepIdx: true } }),
  courseCompletionFor(userId),
 ])
 const manualDone = new Set(manual.map((m) => `${m.pathId}:${m.stepIdx}`))
 return NextResponse.json({
  signedIn: true,
  paths: shapePaths(userId, manualDone, courseDone),
 })
}

/**
 * Toggle an ACTION step. Course steps are computed, never stored, so marking
 * them manually is rejected with an explanation rather than silently stored.
 */
export async function POST(req: NextRequest) {
 sweepIfNeeded()
 const userId = await requireUserId()
 if (!userId) {
  return NextResponse.json({ error: 'Sign in to save path progress' }, { status: 401 })
 }
 if (!rateLimit(`paths:post:${userId}`, 60, 60_000).ok) {
  return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
 }

 const body: unknown = await req.json().catch(() => null)
 const parsed = ToggleSchema.safeParse(body)
 if (!parsed.success) return NextResponse.json({ error: 'Invalid input' }, { status: 400 })
 const { pathId, stepIdx, done } = parsed.data

 const path = LEARNING_PATHS.find((p) => p.id === pathId)
 const step = path?.steps[stepIdx]
 if (!path || !step) return NextResponse.json({ error: 'Path or step not found' }, { status: 404 })
 if (step.kind !== 'action') {
  return NextResponse.json(
   { error: 'Course steps are completed automatically when every lesson quiz of that course is passed; they cannot be marked by hand.' },
   { status: 400 },
  )
 }

 try {
  await ensureLearningTables()
 } catch (err) {
  return NextResponse.json(
   { error: `Learning tables unavailable: ${err instanceof Error ? err.message : String(err)}` },
   { status: 500 },
  )
 }

 if (done) {
  await db.pathStepDone.upsert({
   where: { userId_pathId_stepIdx: { userId, pathId, stepIdx } },
   update: { completedAt: new Date() },
   create: { userId, pathId, stepIdx },
  })
 } else {
  await db.pathStepDone.deleteMany({ where: { userId, pathId, stepIdx } })
 }
 return NextResponse.json({ ok: true, pathId, stepIdx, done })
}
