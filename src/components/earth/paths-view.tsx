'use client'

import { useCallback, useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import {
 BookOpen, CheckCircle2, CircleDashed, Footprints, Loader2, MapPin,
} from 'lucide-react'
import type { PathStep } from '@/lib/learning-paths'

interface PathStepView extends PathStep {
 done: boolean
}

/** API shape: completion flags travel as a parallel array, keyed by step index. */
interface ApiPath {
 id: string
 title: string
 blurb: string
 steps: PathStep[]
 stepsDone: boolean[]
 completedCount: number
}

interface PathView {
 id: string
 title: string
 blurb: string
 steps: PathStepView[]
 completedCount: number
}

/**
 * Learning paths: guided sequences across real courses and departments.
 * Course steps verify themselves from actual lesson progress on the server
 * (they cannot be clicked done); action steps are marked by hand because
 * tool use inside a department is open-ended by design, which the UI states
 * plainly.
 */
export function PathsView({ onOpenCourse, onOpenDept }: {
 onOpenCourse: (slug: string) => void
 onOpenDept: (dept: string) => void
}) {
 const { data: session } = useSession()
 const signedIn = Boolean(session?.user)
 const [paths, setPaths] = useState<PathView[] | null>(null)
 const [busy, setBusy] = useState<string | null>(null)
 const [error, setError] = useState<string | null>(null)

 const load = useCallback(async () => {
 try {
 const res = await fetch('/api/academy/paths')
 if (res.ok) {
 const data = await res.json()
 const raw = (data.paths ?? []) as ApiPath[]
 setPaths(
  raw.map((p) => ({
  id: p.id,
  title: p.title,
  blurb: p.blurb,
  completedCount: p.completedCount,
  steps: p.steps.map((s, i) => ({ ...s, done: Boolean(p.stepsDone?.[i]) })),
  })),
 )
 }
 } catch {
 setPaths([])
 }
 }, [])

 useEffect(() => {
 load()
 }, [load, signedIn])

 async function toggleStep(pathId: string, stepIdx: number, done: boolean) {
 setBusy(`${pathId}:${stepIdx}`)
 setError(null)
 try {
 const res = await fetch('/api/academy/paths', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ pathId, stepIdx, done }),
 })
 const data = await res.json()
 if (!res.ok) {
 setError(data.error ?? 'Failed to update step')
 return
 }
 await load()
 } catch {
 setError('Network error')
 } finally {
 setBusy(null)
 }
 }

 if (paths === null) {
 return (
 <div className="flex-1 flex items-center justify-center">
 <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
 </div>
 )
 }

 return (
 <div className="space-y-4">
 <div>
 <h2 className="text-sm font-semibold flex items-center gap-2">
 <Footprints className="h-4 w-4 text-primary" /> Learning paths
 </h2>
 <p className="text-xs text-muted-foreground mt-1">
 Guided sequences across the real courses and tools. Course steps complete themselves when
 every lesson quiz of that course is passed; action steps you mark yourself after doing the
 work, because open-ended tool use cannot be auto-verified without fake precision.
 </p>
 </div>

 {error && <p className="text-xs text-destructive">{error}</p>}
 {!signedIn && (
 <p className="text-[11px] text-muted-foreground">
 Progress tracking needs an account. Everything below still shows its full structure so you
 can follow the sequence signed out.
 </p>
 )}

 <div className="space-y-4">
 {paths.map((p) => (
 <Card key={p.id}>
 <CardHeader className="pb-1">
 <CardTitle className="text-sm flex items-center justify-between gap-2 min-w-0">
 <span className="truncate min-w-0">{p.title}</span>
 <Badge
 variant={p.completedCount === p.steps.length ? 'default' : 'outline'}
 className="shrink-0"
 >
 {p.completedCount}/{p.steps.length}
 </Badge>
 </CardTitle>
 </CardHeader>
 <CardContent className="space-y-3">
 <p className="text-xs text-muted-foreground">{p.blurb}</p>
 <Progress value={(p.completedCount / p.steps.length) * 100} className="h-1.5" />
 <div className="space-y-2">
 {p.steps.map((s, i) => (
 <div key={i} className="flex items-start gap-2.5 rounded-lg border px-3 py-2">
 <span className="mt-0.5 shrink-0">
 {s.done ? (
 <CheckCircle2 className="h-4 w-4 text-primary" aria-label="step complete" />
 ) : (
 <CircleDashed className="h-4 w-4 text-muted-foreground" aria-label="step not complete yet" />
 )}
 </span>
 <div className="min-w-0 flex-1">
 <p className={`text-sm leading-snug ${s.done ? 'text-foreground' : ''}`}>
 <span className="text-muted-foreground mr-1.5">{i + 1}.</span>{s.label}
 </p>
 <p className="text-[11px] text-muted-foreground mt-0.5">{s.hint}</p>
 <div className="flex flex-wrap items-center gap-2 mt-1.5">
 {s.kind === 'course' && s.slug && (
 <Button
 size="sm"
 variant="outline"
 className="h-7 text-xs gap-1"
 onClick={() => onOpenCourse(s.slug as string)}
 >
 <BookOpen className="h-3 w-3" /> Open course
 </Button>
 )}
 {s.kind === 'action' && s.dept && (
 <>
 <Button
 size="sm"
 variant="outline"
 className="h-7 text-xs gap-1"
 onClick={() => onOpenDept(s.dept as string)}
 >
 <MapPin className="h-3 w-3" /> Open the tool
 </Button>
 <Button
 size="sm"
 variant={s.done ? 'ghost' : 'outline'}
 className="h-7 text-xs"
 disabled={!signedIn || busy === `${p.id}:${i}`}
 onClick={() => void toggleStep(p.id, i, !s.done)}
 aria-label={s.done ? `Mark step ${i + 1} as not done` : `Mark step ${i + 1} as done`}
 >
 {busy === `${p.id}:${i}` && <Loader2 className="h-3 w-3 animate-spin mr-1" />}
 {s.done ? 'Undo mark' : 'Mark done'}
 </Button>
 </>
 )}
 {s.kind === 'course' && (
 <span className="text-[10px] text-muted-foreground italic">
 completes automatically with the course
 </span>
 )}
 </div>
 </div>
 </div>
 ))}
 </div>
 </CardContent>
 </Card>
 ))}
 </div>
 </div>
 )
}
