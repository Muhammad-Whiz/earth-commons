'use client'

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSession } from 'next-auth/react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
 ArrowLeft, Award, BookOpen, Brain, CheckCircle2, CircleDashed, Clock, Footprints,
 GraduationCap, Hammer, History, Link2, ListChecks, Loader2, Target,
} from 'lucide-react'
import { useUI, type DeptId } from '@/lib/store'
import { CurriculumMap } from './curriculum-map'
import { FlashcardsView } from './flashcards-view'
import { PathsView } from './paths-view'
import { CertificatesView } from './certificates-view'
import { ClassesTab } from './classes-tab'

interface LessonSummary {
 id: string
 slug: string
 title: string
 completed: boolean
 quiz: { score: number; total: number } | null
}
interface CourseSummary {
 id: string
 slug: string
 title: string
 subject: string
 level: string
 summary: string
 objectives: string[]
 estimatedMin: number
 lessonCount: number
 completedCount: number
 quizScoreSum: number
 quizTotalSum: number
}
interface QuizQuestionView {
 id: string
 prompt: string
 options: string[]
 order: number
}
interface LessonFull {
 id: string
 slug: string
 title: string
 order: number
 body: string
 exercise: string | null
 exerciseDept: string | null
 datasetRefs: Array<{ title: string; source: string; license: string; url: string }>
 completed: boolean
 quizScore: number | null
 quizTotal: number | null
 quiz: QuizQuestionView[]
}
interface CourseFull {
 id: string
 slug: string
 title: string
 subject: string
 level: string
 summary: string
 objectives: string[]
 estimatedMin: number
 lessons: LessonFull[]
}
interface GradingItem {
 prompt: string
 chosen: number | null
 answerIdx: number
 correct: boolean
 options: string[]
 explain: string | null
}

// "Continue where you left off": last opened course + lesson, browser-local only.
interface LastOpened {
 course: string
 lesson: string
 title: string
 at: number
}

const LAST_KEY = 'ec-academy-last'
const LAST_TTL_MS = 30 * 24 * 60 * 60 * 1000

const DEPT_LABEL: Record<string, string> = {
 atlas: 'Open Earth Atlas',
 intelligence: 'Open Earth Intelligence',
 research: 'Open Data Library',
}

export function AcademyView() {
 const { data: session } = useSession()
 const setDept = useUI((s) => s.setDept)
 const [courses, setCourses] = useState<CourseSummary[] | null>(null)
 const [course, setCourse] = useState<CourseFull | null>(null)
 const [lesson, setLesson] = useState<LessonFull | null>(null)
 const [loading, setLoading] = useState(false)
 const [lastOpened, setLastOpened] = useState<LastOpened | null>(null)
 const [learningTab, setLearningTab] = useState('courses')
 const [claiming, setClaiming] = useState(false)
 const [claimMsg, setClaimMsg] = useState<{ ok: boolean; text: string } | null>(null)

 const loadCourses = useCallback(async () => {
 try {
 const res = await fetch('/api/academy/courses')
 if (res.ok) {
 const data = await res.json()
 setCourses(data.courses ?? [])
 }
 } catch {
 setCourses([])
 }
 }, [])

 useEffect(() => {
 loadCourses()
 }, [loadCourses, session])

 const openCourse = useCallback(async (slug: string) => {
 setLoading(true)
 setLesson(null)
 try {
 const res = await fetch(`/api/academy/courses/${slug}`)
 if (res.ok) {
 const data = await res.json()
 setCourse(data.course)
 }
 } finally {
 setLoading(false)
 }
 }, [])

 const openLesson = useCallback((l: LessonFull) => {
 setLesson(l)
 }, [])

 // read the last-opened entry once on mount, only entries younger than 30 days count
 useEffect(() => {
 try {
 const raw = window.localStorage.getItem(LAST_KEY)
 if (!raw) return
 const p = JSON.parse(raw) as Partial<LastOpened> | null
 if (
 p && typeof p.course === 'string' && typeof p.lesson === 'string' &&
 typeof p.at === 'number' && Date.now() - p.at < LAST_TTL_MS
 ) {
 setLastOpened({
 course: p.course,
 lesson: p.lesson,
 title: typeof p.title === 'string' ? p.title : '',
 at: p.at,
 })
 }
 } catch {
 // corrupted entry or storage unavailable: the resume card simply does not show
 }
 }, [])

 // record the last opened lesson whenever one is open (browser-local, no account)
 useEffect(() => {
 if (!course || !lesson) return
 const entry: LastOpened = { course: course.slug, lesson: lesson.slug, title: lesson.title, at: Date.now() }
 try {
 window.localStorage.setItem(LAST_KEY, JSON.stringify(entry))
 } catch {
 // private mode / quota: continue without the resume card
 }
 setLastOpened(entry)
 }, [course, lesson])

 function backToCourses() {
 setCourse(null)
 setLesson(null)
 loadCourses()
 }

 /** jump straight back into the stored course + lesson pair */
 async function resumeLearning(courseSlug: string, lessonSlug: string) {
 setLoading(true)
 setLesson(null)
 try {
 const res = await fetch(`/api/academy/courses/${courseSlug}`)
 if (res.ok) {
 const data = await res.json()
 const c: CourseFull | undefined = data.course
 if (c) {
 setCourse(c)
 const target: LessonFull | undefined = c.lessons.find((l) => l.slug === lessonSlug)
 if (target) setLesson(target)
 }
 }
 } finally {
 setLoading(false)
 }
 }

 function openExerciseDept(dept: string | null | undefined) {
 if (!dept) return
 if (dept === 'research') setDept('research')
 else if (dept === 'intelligence') setDept('intelligence')
 else setDept('atlas')
 }

 /** Claim a course certificate; the server re-verifies completion from the database. */
 async function claimCertificate(courseSlug: string) {
 setClaiming(true)
 setClaimMsg(null)
 try {
 const res = await fetch('/api/academy/certificates', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ courseSlug }),
 })
 const data = await res.json()
 if (!res.ok) {
 setClaimMsg({ ok: false, text: data.error ?? 'Claim failed' })
 return
 }
 setClaimMsg({
 ok: true,
 text: `Certificate issued: ${data.certificate.code}. Open the Certificates tab to print or verify it.`,
 })
 } catch {
 setClaimMsg({ ok: false, text: 'Network error' })
 } finally {
 setClaiming(false)
 }
 }

 if (!courses) {
 return (
 <div className="flex-1 flex items-center justify-center">
 <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
 </div>
 )
 }

 // ---------- tab bodies ----------
 let coursesTab: ReactNode
 if (course && lesson) {
 coursesTab = (
 <LessonPlayer
 course={course}
 lesson={lesson}
 signedIn={Boolean(session?.user)}
 onBack={() => setLesson(null)}
 onOpenDept={openExerciseDept}
 onGraded={(score, total) => {
 setLesson((l) => (l ? { ...l, completed: true, quizScore: score, quizTotal: total } : l))
 }}
 />
 )
 } else if (course) {
 const done = course.lessons.filter((l) => l.completed).length
 const signedIn = Boolean(session?.user)
 const courseComplete = course.lessons.length > 0 && done === course.lessons.length
 coursesTab = (
 <div className="flex-1 min-h-0 overflow-y-auto scroll-slim px-2 sm:px-4 pb-6">
 <div className="max-w-3xl mx-auto space-y-4">
 <Button variant="ghost" size="sm" onClick={backToCourses} className="gap-1.5 -ml-2">
 <ArrowLeft className="h-4 w-4" /> All courses
 </Button>
 <div>
 <div className="flex items-center gap-2 flex-wrap">
 <Badge variant="default">{course.level}</Badge>
 <Badge variant="outline">{course.subject.replace(/_/g, ' ')}</Badge>
 <span className="text-xs text-muted-foreground flex items-center gap-1">
 <Clock className="h-3 w-3" /> ~{course.estimatedMin} min
 </span>
 </div>
 <h2 className="text-xl font-semibold mt-2">{course.title}</h2>
 <p className="text-sm text-muted-foreground mt-1">{course.summary}</p>
 </div>

 <Card>
 <CardHeader className="pb-1">
 <CardTitle className="text-sm flex items-center gap-2">
 <Target className="h-4 w-4 text-primary" /> Learning objectives
 </CardTitle>
 </CardHeader>
 <CardContent>
 <ul className="text-sm space-y-1 list-disc pl-5">
 {course.objectives.map((o, i) => (
 <li key={i}>{o}</li>
 ))}
 </ul>
 </CardContent>
 </Card>

 {courseComplete && (
 <Card className="border-primary/40">
 <CardContent className="p-3 space-y-2">
 <p className="text-sm font-medium flex items-center gap-2">
 <Award className="h-4 w-4 text-primary" /> Course complete: claim your certificate
 </p>
 {signedIn ? (
 <>
 <p className="text-xs text-muted-foreground">
 The server re-checks your lesson records before issuing; the certificate carries a
 public verification code.
 </p>
 <Button size="sm" disabled={claiming} onClick={() => void claimCertificate(course.slug)}>
 {claiming && <Loader2 className="h-3 w-3 mr-1 animate-spin" />}
 Claim certificate
 </Button>
 </>
 ) : (
 <p className="text-[11px] text-muted-foreground">
 Sign in to claim: the certificate verifies against your account lesson records.
 </p>
 )}
 {claimMsg && (
 <p className={`text-xs ${claimMsg.ok ? 'text-primary' : 'text-destructive'}`}>
 {claimMsg.text}
 </p>
 )}
 </CardContent>
 </Card>
 )}

 <div className="flex items-center gap-2 text-sm">
 <ListChecks className="h-4 w-4 text-primary" />
 <span className="font-medium">Lessons</span>
 <span className="text-muted-foreground text-xs">
 {done}/{course.lessons.length} completed
 </span>
 </div>
 <div className="space-y-2">
 {course.lessons.map((l, i) => (
 <button
 key={l.id}
 className="w-full text-left border rounded-lg px-3 py-2.5 hover:bg-accent/60 transition-colors flex items-center gap-3"
 onClick={() => openLesson(l)}
 >
 {l.completed ? (
 <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
 ) : (
 <CircleDashed className="h-4 w-4 text-muted-foreground shrink-0" />
 )}
 <span className="flex-1 min-w-0">
 <span className="text-sm font-medium block truncate">
 {i + 1}. {l.title}
 </span>
 {l.quizScore !== null && l.quizTotal !== null && (
 <span className="text-xs text-muted-foreground">
 quiz {l.quizScore}/{l.quizTotal}
 </span>
 )}
 </span>
 <BookOpen className="h-4 w-4 text-muted-foreground shrink-0" />
 </button>
 ))}
 </div>
 </div>
 </div>
 )
 } else {
 coursesTab = (
 <div className="flex-1 min-h-0 overflow-y-auto scroll-slim px-2 sm:px-4 pb-6">
 <div className="max-w-5xl mx-auto space-y-4">
 <div>
 <h2 className="text-base font-semibold flex items-center gap-2">
 <GraduationCap className="h-4 w-4 text-primary" /> Earth Academy
 </h2>
 <p className="text-sm text-muted-foreground mt-1">
 Original courses with live exercises on real platform data. Progress and quiz scores are
 saved {session?.user ? 'to your account.' : 'only when signed in, everything is still readable without an account.'}
 </p>
 </div>

 {lastOpened && (
 <Card className="border-primary/40">
 <CardContent className="p-3 flex flex-wrap items-center gap-3">
 <History className="h-4 w-4 text-primary shrink-0" aria-hidden />
 <div className="min-w-0 flex-1">
 <p className="text-sm font-medium truncate">Continue: {lastOpened.title || 'your last lesson'}</p>
 <p className="text-[11px] text-muted-foreground">
 Picked up where you stopped, saved in this browser {new Date(lastOpened.at).toLocaleDateString()}.
 </p>
 </div>
 <Button
 size="sm"
 disabled={loading}
 onClick={() => void resumeLearning(lastOpened.course, lastOpened.lesson)}
 >
 Resume lesson
 </Button>
 </CardContent>
 </Card>
 )}

 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
 {courses.map((c) => (
 <Card
 key={c.id}
 className="cursor-pointer hover:border-primary/50 transition-colors min-w-0"
 onClick={() => openCourse(c.slug)}
 >
 <CardHeader className="pb-1">
 <CardTitle className="text-sm flex items-center justify-between gap-2 min-w-0">
 <span className="truncate min-w-0">{c.title}</span>
 <Badge variant="default" className="shrink-0">{c.level}</Badge>
 </CardTitle>
 </CardHeader>
 <CardContent>
 <p className="text-xs text-muted-foreground line-clamp-2">{c.summary}</p>
 <div className="flex items-center gap-3 mt-2 text-[11px] text-muted-foreground">
 <span className="flex items-center gap-1">
 <Clock className="h-3 w-3" /> ~{c.estimatedMin} min
 </span>
 <span>{c.lessonCount} lessons</span>
 <span className="capitalize">{c.subject.replace(/_/g, ' ')}</span>
 </div>
 {c.completedCount > 0 && (
 <div className="mt-2">
 <Progress value={(c.completedCount / c.lessonCount) * 100} className="h-1.5" />
 <p className="text-[10px] text-muted-foreground mt-1">
 {c.completedCount}/{c.lessonCount} lessons
 {c.quizTotalSum > 0 && ` · quiz points ${c.quizScoreSum}/${c.quizTotalSum}`}
 </p>
 </div>
 )}
 </CardContent>
 </Card>
 ))}
 </div>
 </div>
 </div>
 )
 }

 // ---------- shell: 4-tab learning hub ----------
 return (
 <Tabs
 value={learningTab}
 onValueChange={setLearningTab}
 className="flex-1 min-h-0 flex flex-col gap-2"
 >
 <div className="px-2 sm:px-4 pt-1">
 <TabsList className="grid w-full max-w-2xl grid-cols-5 h-9">
 <TabsTrigger value="courses" className="gap-1 text-xs">
 <BookOpen className="h-3.5 w-3.5" aria-hidden /> Courses
 </TabsTrigger>
 <TabsTrigger value="flashcards" className="gap-1 text-xs">
 <Brain className="h-3.5 w-3.5" aria-hidden /> Cards
 </TabsTrigger>
 <TabsTrigger value="paths" className="gap-1 text-xs">
 <Footprints className="h-3.5 w-3.5" aria-hidden /> Paths
 </TabsTrigger>
 <TabsTrigger value="certificates" className="gap-1 text-xs">
 <Award className="h-3.5 w-3.5" aria-hidden /> Certificates
 </TabsTrigger>
 <TabsTrigger value="classes" className="gap-1 text-xs">
 <GraduationCap className="h-3.5 w-3.5" aria-hidden /> Classes
 </TabsTrigger>
 </TabsList>
 </div>
 <TabsContent value="courses" className="flex-1 min-h-0 flex flex-col mt-0">
 {coursesTab}
 </TabsContent>
 <TabsContent
 value="flashcards"
 className="flex-1 min-h-0 overflow-y-auto scroll-slim px-2 sm:px-4 pb-6 mt-0"
 >
 <FlashcardsView />
 </TabsContent>
 <TabsContent
 value="paths"
 className="flex-1 min-h-0 overflow-y-auto scroll-slim px-2 sm:px-4 pb-6 mt-0"
 >
 <PathsView
 onOpenCourse={(slug) => {
 setLearningTab('courses')
 void openCourse(slug)
 }}
 onOpenDept={(dept) => setDept(dept as DeptId)}
 />
 </TabsContent>
 <TabsContent
 value="certificates"
 className="flex-1 min-h-0 overflow-y-auto scroll-slim px-2 sm:px-4 pb-6 mt-0"
 >
 <CertificatesView />
 </TabsContent>
 <TabsContent
 value="classes"
 className="flex-1 min-h-0 overflow-y-auto scroll-slim px-2 sm:px-4 pb-6 mt-0"
 >
 <ClassesTab />
 </TabsContent>
 </Tabs>
 )
}

// ================= lesson player =================

function LessonPlayer({
 course,
 lesson,
 signedIn,
 onBack,
 onOpenDept,
 onGraded,
}: {
 course: CourseFull
 lesson: LessonFull
 signedIn: boolean
 onBack: () => void
 onOpenDept: (dept: string) => void
 onGraded: (score: number, total: number) => void
}) {
 const [answers, setAnswers] = useState<Record<string, number>>({})
 const [grading, setGrading] = useState<GradingItem[] | null>(null)
 const [score, setScore] = useState<{ score: number; total: number } | null>(null)
 const [submitting, setSubmitting] = useState(false)
 const [error, setError] = useState<string | null>(null)

 const paragraphs = useMemo(() => lesson.body.split('\n\n'), [lesson.body])
 const answeredAll = lesson.quiz.every((q) => answers[q.id] !== undefined)

 async function submit() {
 setSubmitting(true)
 setError(null)
 try {
 const res = await fetch('/api/academy/progress', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({
 lessonId: lesson.id,
 answers: lesson.quiz.map((q) => answers[q.id] ?? -1),
 }),
 })
 const data = await res.json()
 if (!res.ok) {
 setError(data.error ?? 'Grading failed')
 return
 }
 setGrading(data.grading)
 setScore({ score: data.score, total: data.total })
 // completion state is only claimed when the score was actually persisted
 if (data.saved) onGraded(data.score, data.total)
 } catch {
 setError('Network error')
 } finally {
 setSubmitting(false)
 }
 }

 return (
 <div className="flex-1 min-h-0 overflow-y-auto scroll-slim px-2 sm:px-4 pb-6">
 <div className="max-w-3xl mx-auto space-y-4">
 <div className="flex items-center gap-2">
 <Button variant="ghost" size="sm" onClick={onBack} className="gap-1.5 -ml-2">
 <ArrowLeft className="h-4 w-4" /> {course.title}
 </Button>
 <span className="ml-auto text-xs text-muted-foreground">
 Lesson {lesson.order} of {course.lessons.length}
 </span>
 </div>

 <div>
 <h2 className="text-xl font-semibold">{lesson.title}</h2>
 {lesson.completed && (
 <p className="text-xs text-primary flex items-center gap-1 mt-1">
 <CheckCircle2 className="h-3 w-3" /> completed
 {lesson.quizScore !== null && lesson.quizTotal !== null && `, quiz ${lesson.quizScore}/${lesson.quizTotal}`}
 </p>
 )}
 </div>

 <div className="space-y-3">
 {paragraphs.map((p, i) => (
 <p key={i} className="text-sm leading-relaxed text-foreground/90">
 {p}
 </p>
 ))}
 </div>

 {lesson.exercise && (
 <Card className="border-primary/40">
 <CardHeader className="pb-1">
 <CardTitle className="text-sm flex items-center gap-2">
 <Hammer className="h-4 w-4 text-primary" /> Hands-on exercise, live platform data
 </CardTitle>
 </CardHeader>
 <CardContent className="space-y-3">
 <p className="text-sm">{lesson.exercise}</p>
 {lesson.exerciseDept && (
 <Button size="sm" variant="outline" onClick={() => onOpenDept(lesson.exerciseDept as string)}>
 {DEPT_LABEL[lesson.exerciseDept] ?? 'Open the tool'}
 </Button>
 )}
 </CardContent>
 </Card>
 )}

 {lesson.datasetRefs.length > 0 && (
 <Card>
 <CardHeader className="pb-1">
 <CardTitle className="text-sm">Data used in this lesson</CardTitle>
 </CardHeader>
 <CardContent className="space-y-1.5">
 {lesson.datasetRefs.map((d, i) => (
 <a
 key={i}
 href={d.url}
 target="_blank"
 rel="noreferrer"
 className="flex items-start gap-1.5 text-xs text-muted-foreground hover:text-foreground"
 >
 <Link2 className="h-3 w-3 mt-0.5 shrink-0" />
 <span>
 {d.title}, {d.source} · <span className="italic">{d.license}</span>
 </span>
 </a>
 ))}
 <Separator className="my-2" />
 <p className="text-[10px] text-muted-foreground">
 Lesson text is original EARTH COMMONS content; external materials are linked, never copied.
 AI use in graded work is logged and must be cited (Earth Intelligence answers carry tool
 traces + citations for exactly this).
 </p>
 </CardContent>
 </Card>
 )}

 {lesson.quiz.length > 0 && (
 <Card>
 <CardHeader className="pb-1">
 <CardTitle className="text-sm flex items-center gap-2">
 <ListChecks className="h-4 w-4 text-primary" /> Check your understanding
 </CardTitle>
 </CardHeader>
 <CardContent className="space-y-4">
 {lesson.quiz.map((q, qi) => {
 const g = grading?.[qi]
 return (
 <div key={q.id} className="space-y-2">
 <p className="text-sm font-medium">
 {qi + 1}. {q.prompt}
 </p>
 <RadioGroup
 value={answers[q.id]?.toString()}
 onValueChange={(v) => setAnswers((a) => ({ ...a, [q.id]: Number(v) }))}
 disabled={Boolean(grading)}
 className="gap-1.5"
 >
 {q.options.map((opt, oi) => {
 const chosen = g && g.chosen === oi
 const correctOne = g && g.answerIdx === oi
 return (
 <div key={oi} className="flex items-center gap-2">
 <RadioGroupItem value={oi.toString()} id={`${q.id}-${oi}`} />
 <Label
 htmlFor={`${q.id}-${oi}`}
 className={`text-sm font-normal ${
 g
 ? correctOne
 ? 'text-primary font-medium'
 : chosen
 ? 'text-destructive'
 : 'text-muted-foreground'
 : ''
 }`}
 >
 {opt}
 </Label>
 </div>
 )
 })}
 </RadioGroup>
 {g && (
 <p className={`text-xs ${g.correct ? 'text-primary' : 'text-destructive'}`}>
 {g.correct ? 'Correct, ' : 'Not quite, '}
 {g.explain}
 </p>
 )}
 </div>
 )
 })}

 {!grading && (
 <div className="flex items-center gap-3">
 <Button onClick={submit} disabled={!answeredAll || submitting} size="sm">
 {submitting && <Loader2 className="h-3 w-3 mr-1 animate-spin" />}
 Submit answers
 </Button>
 {!signedIn && (
 <p className="text-[11px] text-muted-foreground">
 Sign in to save your score and completion.
 </p>
 )}
 {!answeredAll && !signedIn && null}
 </div>
 )}
 {!grading && !answeredAll && (
 <p className="text-[11px] text-muted-foreground">
 Answer all {lesson.quiz.length} questions to submit.
 </p>
 )}
 {score && (
 <div className="border rounded-md px-3 py-2 bg-accent/40 text-sm flex items-center justify-between gap-3 flex-wrap">
 <span>
 <span className="font-medium">Score: {score.score}/{score.total}</span>
 {signedIn ? (
 <span className="text-muted-foreground">, saved to your account</span>
 ) : (
 <span className="text-muted-foreground">, sign in to save progress</span>
 )}
 </span>
 <Button
 variant="outline" size="sm" className="h-7 text-xs"
 aria-label="Clear quiz answers and try again"
 onClick={() => { setGrading(null); setScore(null); setAnswers({}); setError(null) }}
 >
 Try again
 </Button>
 </div>
 )}
 {error && <p className="text-xs text-destructive">{error}</p>}
 </CardContent>
 </Card>
 )}
 <CurriculumMap />
 </div>
 </div>
 )
}
