import { db } from '@/lib/db'
import { LEARNING_PATHS } from '@/lib/learning-paths'

/**
 * V3 Phase 7 classroom engine shared logic.
 *
 * Honest design notes:
 * - Join codes come from the same 32-char alphabet as certificate codes
 *   (no I/O/0/1) so a code read aloud in a classroom cannot be misheard
 *   into a wrong character.
 * - Assignment completion is recomputed from the real records on every
 *   read: a course assignment is done when every lesson of that course
 *   has a LessonProgress row for the student (the exact rule the
 *   certificate issuer enforces), a path assignment is done when every
 *   step of the path is verified (course steps from LessonProgress,
 *   action steps from PathStepDone). There is no write path for progress
 *   here, so nothing can be faked from the client.
 * - Students never see other students' names or emails; the teacher view
 *   is the only roster.
 */

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function makeJoinCode(): string {
 let out = ''
 for (let i = 0; i < 6; i++) {
  out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
 }
 return out
}

export function isValidJoinCode(code: string): boolean {
 return /^[A-HJ-NP-Z2-9]{6}$/.test(code)
}

export interface AssignmentStatusItem {
 assignmentId: string
 kind: string
 slug: string
 title: string
 status: 'done' | 'in-progress' | 'unavailable'
 detail: string
}

export interface MemberSummary {
 userId: string
 name: string
 email: string | null
 joinedAt: string
 lessonsDone: number
 quizScore: number
 quizTotal: number
 certificates: number
 assignments: AssignmentStatusItem[]
}

export interface ClassDetail {
 id: string
 name: string
 joinCode: string
 teacherId: string
 teacherName: string | null
 createdAt: string
 canManage: boolean
 memberCount: number
 members: MemberSummary[]
 assignments: Array<{ id: string; kind: string; slug: string; title: string }>
}

export function canManage(role: string | undefined, teacherId: string, userId: string): boolean {
 if (role === 'admin') return true
 if (role === 'teacher' && teacherId === userId) return true
 return teacherId === userId
}

/** For one student: own-class view data computed from their real rows. */
export async function studentAssignmentStatuses(
 userId: string,
 assignments: Array<{ id: string; kind: string; slug: string; title: string }>,
): Promise<{ items: AssignmentStatusItem[]; lessonsDone: number; quizScore: number; quizTotal: number; certificates: number }> {
 const progress = await db.lessonProgress.findMany({ where: { userId }, select: { lessonId: true, quizScore: true, quizTotal: true } })
 const doneLessonIds = new Set(progress.map((p) => p.lessonId))
 const lessons = await db.lesson.findMany({ select: { id: true, course: { select: { slug: true } } } })
 const courseDone = new Map<string, number>()
 const courseTotal = new Map<string, number>()
 for (const l of lessons) {
  courseTotal.set(l.course.slug, (courseTotal.get(l.course.slug) ?? 0) + 1)
  if (doneLessonIds.has(l.id)) courseDone.set(l.course.slug, (courseDone.get(l.course.slug) ?? 0) + 1)
 }
 const manual = await db.pathStepDone.findMany({ where: { userId } })
 const manualKeys = new Set(manual.map((m) => `${m.pathId}:${m.stepIdx}`))
 const certificates = await db.certificate.count({ where: { userId } })
 const items = assignments.map((a) => {
  const base = { assignmentId: a.id, kind: a.kind, slug: a.slug, title: a.title }
  if (a.kind === 'course') {
   const total = courseTotal.get(a.slug) ?? 0
   const done = courseDone.get(a.slug) ?? 0
   if (total === 0) return { ...base, status: 'unavailable' as const, detail: 'course has no lessons yet' }
   if (done >= total) return { ...base, status: 'done' as const, detail: `${done}/${total} lessons completed` }
   return { ...base, status: 'in-progress' as const, detail: `${done}/${total} lessons completed` }
  }
  const path = LEARNING_PATHS.find((p) => p.id === a.slug)
  const total = path?.steps.length ?? 0
  const done = path
   ? path.steps.filter((s, idx) => (s.kind === 'course' ? false : manualKeys.has(`${path.id}:${idx}`))).length +
     path.steps.filter((s) => s.kind === 'course' && s.slug).filter((s) => {
      const t = courseTotal.get(s.slug ?? '') ?? 0
      const d = courseDone.get(s.slug ?? '') ?? 0
      return t > 0 && d >= t
     }).length
   : 0
  if (total === 0) return { ...base, status: 'unavailable' as const, detail: 'path not found' }
  if (done >= total) return { ...base, status: 'done' as const, detail: `${done}/${total} steps verified` }
  return { ...base, status: 'in-progress' as const, detail: `${done}/${total} steps verified` }
 })
 return {
  items,
  lessonsDone: progress.length,
  quizScore: progress.reduce((s, p) => s + p.quizScore, 0),
  quizTotal: progress.reduce((s, p) => s + p.quizTotal, 0),
  certificates,
 }
}

/** Teacher/admin roster view: bulk queries, no per-student roundtrips. */
export async function buildClassDetail(
 classId: string,
 viewerId: string,
 viewerRole: string | undefined,
): Promise<ClassDetail | null> {
 const klass = await db.class.findUnique({
  where: { id: classId },
  include: {
   teacher: { select: { id: true, name: true } },
   assignments: { orderBy: { createdAt: 'asc' } },
   enrollments: { orderBy: { joinedAt: 'asc' }, include: { student: { select: { id: true, name: true, email: true } } } },
  },
 })
 if (!klass) return null
 const manage = canManage(viewerRole, klass.teacherId, viewerId)
 const enrolled = klass.enrollments.some((e) => e.studentId === viewerId)
 if (!manage && !enrolled) return null

 const assignments = klass.assignments.map((a) => ({ id: a.id, kind: a.kind, slug: a.slug, title: a.title }))
 const memberCount = klass.enrollments.length

 if (!manage) {
  const own = klass.enrollments.find((e) => e.studentId === viewerId)
  const st = await studentAssignmentStatuses(viewerId, assignments)
  return {
   id: klass.id,
   name: klass.name,
   joinCode: '',
   teacherId: klass.teacherId,
   teacherName: klass.teacher.name,
   createdAt: klass.createdAt.toISOString(),
   canManage: false,
   memberCount,
   members: [
    {
     userId: viewerId,
     name: own?.student.name ?? 'student',
     email: null,
     joinedAt: (own?.joinedAt ?? new Date()).toISOString(),
     lessonsDone: st.lessonsDone,
     quizScore: st.quizScore,
     quizTotal: st.quizTotal,
     certificates: st.certificates,
     assignments: st.items,
    },
   ],
   assignments,
  }
 }

 // Teacher view. One pass over the real tables for the whole roster.
 const memberIds = klass.enrollments.map((e) => e.studentId)
 const progressRows = memberIds.length
  ? await db.lessonProgress.findMany({
   where: { userId: { in: memberIds } },
   select: { userId: true, lessonId: true, quizScore: true, quizTotal: true },
  })
  : []
 const lessons = await db.lesson.findMany({ select: { id: true, course: { select: { slug: true } } } })
 const courseSlugByLessonId = new Map(lessons.map((l) => [l.id, l.course.slug]))
 const doneByUser = new Map<string, Set<string>>()
 const quizByUser = new Map<string, { score: number; total: number }>()
 for (const p of progressRows) {
  const set = doneByUser.get(p.userId) ?? new Set<string>()
  set.add(p.lessonId)
  doneByUser.set(p.userId, set)
  const q = quizByUser.get(p.userId) ?? { score: 0, total: 0 }
  q.score += p.quizScore
  q.total += p.quizTotal
  quizByUser.set(p.userId, q)
 }
 const certsByUser = new Map<string, number>()
 if (memberIds.length) {
  const certRows = await db.certificate.findMany({ where: { userId: { in: memberIds } }, select: { userId: true } })
  for (const c of certRows) certsByUser.set(c.userId, (certsByUser.get(c.userId) ?? 0) + 1)
 }
 const pathDoneRows = memberIds.length
  ? await db.pathStepDone.findMany({ where: { userId: { in: memberIds } }, select: { userId: true, pathId: true, stepIdx: true } })
  : []
 const pathDoneByUser = new Map<string, Set<string>>()
 for (const r of pathDoneRows) {
  const set = pathDoneByUser.get(r.userId) ?? new Set<string>()
  set.add(`${r.pathId}:${r.stepIdx}`)
  pathDoneByUser.set(r.userId, set)
 }
 const courseDoneByUser = new Map<string, Map<string, { done: number; total: number }>>()
 for (const memberId of memberIds) {
  const done = doneByUser.get(memberId) ?? new Set<string>()
  const perCourse = new Map<string, { done: number; total: number }>()
  for (const [lessonId, slug] of courseSlugByLessonId) {
   const cur = perCourse.get(slug) ?? { done: 0, total: 0 }
   cur.total += 1
   if (done.has(lessonId)) cur.done += 1
   perCourse.set(slug, cur)
  }
  courseDoneByUser.set(memberId, perCourse)
 }
 const pathTotals = new Map(LEARNING_PATHS.map((p) => [p.id, p.steps.length]))

 const members: MemberSummary[] = klass.enrollments.map((e) => {
  const perCourse = courseDoneByUser.get(e.studentId) ?? new Map()
  const manual = pathDoneByUser.get(e.studentId) ?? new Set<string>()
  const quiz = quizByUser.get(e.studentId) ?? { score: 0, total: 0 }
  return {
   userId: e.studentId,
   name: e.student.name ?? 'student',
   email: e.student.email,
   joinedAt: e.joinedAt.toISOString(),
   lessonsDone: (doneByUser.get(e.studentId) ?? new Set()).size,
   quizScore: quiz.score,
   quizTotal: quiz.total,
   certificates: certsByUser.get(e.studentId) ?? 0,
   assignments: assignments.map((a) => {
    if (a.kind === 'course') {
     const c = perCourse.get(a.slug)
     if (!c || c.total === 0) return { assignmentId: a.id, kind: a.kind, slug: a.slug, title: a.title, status: 'unavailable' as const, detail: 'course has no lessons yet' }
     if (c.done >= c.total) return { assignmentId: a.id, kind: a.kind, slug: a.slug, title: a.title, status: 'done' as const, detail: `${c.done}/${c.total} lessons completed` }
     return { assignmentId: a.id, kind: a.kind, slug: a.slug, title: a.title, status: 'in-progress' as const, detail: `${c.done}/${c.total} lessons completed` }
    }
    const path = LEARNING_PATHS.find((p) => p.id === a.slug)
    const total = path?.steps.length ?? 0
    const done = path
     ? path.steps.filter((s, idx) => {
       if (s.kind === 'action') return manual.has(`${path.id}:${idx}`)
       const c = s.slug ? perCourse.get(s.slug) : undefined
       return Boolean(c && c.total > 0 && c.done >= c.total)
      }).length
     : 0
    if (total === 0) return { assignmentId: a.id, kind: a.kind, slug: a.slug, title: a.title, status: 'unavailable' as const, detail: 'path not found' }
    if (done >= total) return { assignmentId: a.id, kind: a.kind, slug: a.slug, title: a.title, status: 'done' as const, detail: `${done}/${total} steps verified` }
    return { assignmentId: a.id, kind: a.kind, slug: a.slug, title: a.title, status: 'in-progress' as const, detail: `${done}/${total} steps verified` }
   }),
  }
 })

 return {
  id: klass.id,
  name: klass.name,
  joinCode: klass.joinCode,
  teacherId: klass.teacherId,
  teacherName: klass.teacher.name,
  createdAt: klass.createdAt.toISOString(),
  canManage: true,
  memberCount,
  members,
  assignments,
 }
}
