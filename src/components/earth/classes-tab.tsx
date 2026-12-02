'use client'

import { useCallback, useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { CheckCircle2, CircleDashed, ClipboardCopy, Download, GraduationCap, Loader2, LogOut, Plus, RefreshCw, Trash2, Users } from 'lucide-react'
import { copyText } from '@/lib/clipboard'

/**
 * V3 Phase 7: the classroom tab. Teachers and admins create classes with a
 * join code and assign courses or learning paths; students join with the
 * code and see their own assignment progress, recomputed server-side from
 * the real lesson and path records on every read. Nothing here can be
 * marked done by hand: honest auto-verification only.
 */

interface TaughtClass {
 id: string
 name: string
 joinCode: string
 createdAt: string
 memberCount: number
 assignmentCount: number
}

interface EnrolledClass {
 id: string
 name: string
 teacherName: string | null
 joinedAt: string
 memberCount: number
 assignmentCount: number
}

interface AssignmentItem {
 id: string
 kind: string
 slug: string
 title: string
}

interface AssignmentStatusItem {
 assignmentId: string
 kind: string
 slug: string
 title: string
 status: 'done' | 'in-progress' | 'unavailable'
 detail: string
}

interface MemberSummary {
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

interface ClassDetail {
 id: string
 name: string
 joinCode: string
 teacherName: string | null
 canManage: boolean
 memberCount: number
 members: MemberSummary[]
 assignments: AssignmentItem[]
}

interface CourseOption {
 slug: string
 title: string
}

const statusChip = (s: AssignmentStatusItem['status']) => {
 if (s === 'done') return <Badge className="bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 border-emerald-600/30"><CheckCircle2 className="h-3 w-3 mr-1" aria-hidden /> Done</Badge>
 if (s === 'in-progress') return <Badge variant="outline" className="text-amber-700 dark:text-amber-400"><CircleDashed className="h-3 w-3 mr-1" aria-hidden /> In progress</Badge>
 return <Badge variant="outline" className="text-muted-foreground">Unavailable</Badge>
}

export function ClassesTab() {
 const { data: session, status } = useSession()
 const [loading, setLoading] = useState(false)
 const [error, setError] = useState<string | null>(null)
 const [notice, setNotice] = useState<string | null>(null)
 const [taught, setTaught] = useState<TaughtClass[]>([])
 const [enrolled, setEnrolled] = useState<EnrolledClass[]>([])
 const [canTeach, setCanTeach] = useState(false)
 const [newName, setNewName] = useState('')
 const [joinCode, setJoinCode] = useState('')
 const [busy, setBusy] = useState<string | null>(null)
 const [openClass, setOpenClass] = useState<ClassDetail | null>(null)
 const [courses, setCourses] = useState<CourseOption[]>([])
 const [assignKind, setAssignKind] = useState<'course' | 'path'>('course')
 const [assignSlug, setAssignSlug] = useState<string>('')
 const [pathOptions, setPathOptions] = useState<Array<{ id: string; title: string }>>([])

 const load = useCallback(async () => {
  setLoading(true)
  setError(null)
  try {
   const res = await fetch('/api/academy/classes')
   if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(body?.error ?? `classes list failed: HTTP ${res.status}`)
   }
   const body = (await res.json()) as { taughtClasses: TaughtClass[]; enrolledClasses: EnrolledClass[]; canTeach: boolean }
   setTaught(body.taughtClasses ?? [])
   setEnrolled(body.enrolledClasses ?? [])
   setCanTeach(Boolean(body.canTeach))
  } catch (e) {
   setError(e instanceof Error ? e.message : String(e))
  } finally {
   setLoading(false)
  }
 }, [])

 useEffect(() => {
  if (status === 'authenticated') void load()
 }, [status, load])

 const openDetail = useCallback(async (classId: string) => {
  setBusy(classId)
  setError(null)
  try {
   const res = await fetch(`/api/academy/classes/${classId}`)
   if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(body?.error ?? `class detail failed: HTTP ${res.status}`)
   }
   const body = (await res.json()) as { class: ClassDetail }
   setOpenClass(body.class)
   if (body.class.canManage && courses.length === 0) {
    const cres = await fetch('/api/academy/courses')
    if (cres.ok) {
     const cbody = (await cres.json()) as Array<{ slug: string; title: string }>
     setCourses(cbody.map((c) => ({ slug: c.slug, title: c.title })))
    }
   }
   if (body.class.canManage && pathOptions.length === 0) {
    const pres = await fetch('/api/academy/paths')
    if (pres.ok) {
     const pbody = (await pres.json()) as { paths: Array<{ id: string; title: string }> }
     setPathOptions(pbody.paths.map((p) => ({ id: p.id, title: p.title })))
    }
   }
  } catch (e) {
   setError(e instanceof Error ? e.message : String(e))
  } finally {
   setBusy(null)
  }
 }, [courses.length, pathOptions.length])

 const createClass = useCallback(async () => {
  setBusy('create')
  setError(null)
  setNotice(null)
  try {
   const res = await fetch('/api/academy/classes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: newName }),
   })
   const body = (await res.json().catch(() => null)) as { error?: string; class?: { name: string; joinCode: string } } | null
   if (!res.ok) throw new Error(body?.error ?? `create failed: HTTP ${res.status}`)
   setNotice(`Class "${body?.class?.name}" created. Join code: ${body?.class?.joinCode}`)
   setNewName('')
   await load()
  } catch (e) {
   setError(e instanceof Error ? e.message : String(e))
  } finally {
   setBusy(null)
  }
 }, [newName, load])

 const joinClass = useCallback(async () => {
  setBusy('join')
  setError(null)
  setNotice(null)
  try {
   const res = await fetch('/api/academy/classes/join', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: joinCode }),
   })
   const body = (await res.json().catch(() => null)) as { error?: string; joined?: { name: string } } | null
   if (!res.ok) throw new Error(body?.error ?? `join failed: HTTP ${res.status}`)
   setNotice(`Joined "${body?.joined?.name}".`)
   setJoinCode('')
   await load()
  } catch (e) {
   setError(e instanceof Error ? e.message : String(e))
  } finally {
   setBusy(null)
  }
 }, [joinCode, load])

 const leaveClass = useCallback(async (code: string) => {
  setBusy(`leave:${code}`)
  setError(null)
  try {
   const res = await fetch(`/api/academy/classes/join?code=${encodeURIComponent(code)}`, { method: 'DELETE' })
   const body = (await res.json().catch(() => null)) as { error?: string } | null
   if (!res.ok) throw new Error(body?.error ?? `leave failed: HTTP ${res.status}`)
   if (openClass) setOpenClass(null)
   await load()
  } catch (e) {
   setError(e instanceof Error ? e.message : String(e))
  } finally {
   setBusy(null)
  }
 }, [load, openClass])

 const deleteClass = useCallback(async (classId: string) => {
  setBusy(`del:${classId}`)
  setError(null)
  try {
   const res = await fetch(`/api/academy/classes/${classId}`, { method: 'DELETE' })
   const body = (await res.json().catch(() => null)) as { error?: string } | null
   if (!res.ok) throw new Error(body?.error ?? `delete failed: HTTP ${res.status}`)
   setOpenClass(null)
   await load()
  } catch (e) {
   setError(e instanceof Error ? e.message : String(e))
  } finally {
   setBusy(null)
  }
 }, [load])

 const addAssignment = useCallback(async () => {
  if (!openClass || !assignSlug) return
  setBusy('assign')
  setError(null)
  try {
   const res = await fetch(`/api/academy/classes/${openClass.id}/assignments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: assignKind, slug: assignSlug }),
   })
   const body = (await res.json().catch(() => null)) as { error?: string } | null
   if (!res.ok) throw new Error(body?.error ?? `assign failed: HTTP ${res.status}`)
   setAssignSlug('')
   await openDetail(openClass.id)
  } catch (e) {
   setError(e instanceof Error ? e.message : String(e))
  } finally {
   setBusy(null)
  }
 }, [openClass, assignKind, assignSlug, openDetail])

 const removeAssignment = useCallback(async (assignmentId: string) => {
  if (!openClass) return
  setBusy(`unassign:${assignmentId}`)
  setError(null)
  try {
   const res = await fetch(`/api/academy/classes/${openClass.id}/assignments?id=${encodeURIComponent(assignmentId)}`, { method: 'DELETE' })
   const body = (await res.json().catch(() => null)) as { error?: string } | null
   if (!res.ok) throw new Error(body?.error ?? `remove failed: HTTP ${res.status}`)
   await openDetail(openClass.id)
  } catch (e) {
   setError(e instanceof Error ? e.message : String(e))
  } finally {
   setBusy(null)
  }
 }, [openClass, openDetail])

 if (status === 'loading') {
  return <div className="flex items-center gap-2 text-sm text-muted-foreground px-2 py-6"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading classes...</div>
 }
 if (status !== 'authenticated') {
  return (
   <Card className="mx-2 sm:mx-0">
    <CardHeader><CardTitle className="text-lg flex items-center gap-2"><GraduationCap className="h-4 w-4" aria-hidden /> Classes need an account</CardTitle></CardHeader>
    <CardContent className="text-sm text-muted-foreground">
     Teachers create a class, share its join code, and assign real courses or paths; students join with the code and their progress is verified from the actual lesson records, never self-reported. Sign in to use it.
    </CardContent>
   </Card>
  )
 }

 return (
  <div className="px-2 sm:px-0 space-y-4 pb-6">
   {error && <div role="alert" className="text-sm text-destructive border border-destructive/30 rounded-md p-2">{error}</div>}
   {notice && <div role="status" className="text-sm text-emerald-700 dark:text-emerald-400 border border-emerald-600/30 rounded-md p-2">{notice}</div>}

   <div className="flex items-center justify-between">
    <h2 className="text-lg font-semibold">Classes</h2>
    <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
     {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />} Refresh
    </Button>
   </div>

   {canTeach && (
    <Card>
     <CardHeader><CardTitle className="text-base">Create a class</CardTitle></CardHeader>
     <CardContent className="flex flex-col sm:flex-row gap-2 sm:items-end">
      <div className="flex-1 space-y-1">
       <Label htmlFor="class-name">Class name</Label>
       <Input id="class-name" placeholder="e.g. Grade 9 Geography, Monday lab" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={60} />
      </div>
      <Button onClick={() => void createClass()} disabled={busy === 'create' || newName.trim().length < 3}>
       {busy === 'create' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />} Create
      </Button>
     </CardContent>
    </Card>
   )}

   <Card>
    <CardHeader><CardTitle className="text-base">Join a class</CardTitle></CardHeader>
    <CardContent className="flex flex-col sm:flex-row gap-2 sm:items-end">
     <div className="flex-1 space-y-1">
      <Label htmlFor="join-code">Join code (6 characters)</Label>
      <Input id="join-code" placeholder="e.g. XK7QWM" value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} maxLength={6} className="font-mono" />
     </div>
     <Button onClick={() => void joinClass()} disabled={busy === 'join' || joinCode.length !== 6}>
      {busy === 'join' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Users className="h-4 w-4" aria-hidden />} Join
     </Button>
    </CardContent>
   </Card>

   {taught.length > 0 && (
    <div className="space-y-2">
     <h3 className="text-sm font-semibold text-muted-foreground">Classes you teach</h3>
     {taught.map((c) => (
      <Card key={c.id}>
       <CardContent className="p-4 flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[180px]">
         <div className="font-medium">{c.name}</div>
         <div className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
          <span>{c.memberCount} student{c.memberCount === 1 ? '' : 's'}</span>
          <span aria-hidden>·</span>
          <span>{c.assignmentCount} assignment{c.assignmentCount === 1 ? '' : 's'}</span>
          <span aria-hidden>·</span>
          <code className="font-mono">{c.joinCode}</code>
          <button
           aria-label={`Copy join code for ${c.name}`}
           className="ml-1 inline-flex"
           onClick={async () => {
            const ok = await copyText(c.joinCode)
            setNotice(ok ? `Join code ${c.joinCode} copied.` : 'Copy blocked by the browser; the code is shown above.')
           }}
          >
           <ClipboardCopy className="h-3 w-3" aria-hidden />
          </button>
         </div>
        </div>
        <Button size="sm" variant="outline" onClick={() => void openDetail(c.id)} disabled={busy === c.id}>
         {busy === c.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null} Open
        </Button>
        <Button size="sm" variant="ghost" className="text-destructive" onClick={() => void deleteClass(c.id)} disabled={busy === `del:${c.id}`}>
         {busy === `del:${c.id}` ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />} Delete
        </Button>
       </CardContent>
      </Card>
     ))}
    </div>
   )}

   {enrolled.length > 0 && (
    <div className="space-y-2">
     <h3 className="text-sm font-semibold text-muted-foreground">Classes you joined</h3>
     {enrolled.map((c) => (
      <Card key={c.id}>
       <CardContent className="p-4 flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[180px]">
         <div className="font-medium">{c.name}</div>
         <div className="text-xs text-muted-foreground mt-0.5">teacher {c.teacherName ?? 'unknown'} · {c.memberCount} students · {c.assignmentCount} assignments</div>
        </div>
        <Button size="sm" variant="outline" onClick={() => void openDetail(c.id)} disabled={busy === c.id}>
         {busy === c.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null} My progress
        </Button>
        <Button size="sm" variant="ghost" onClick={() => void leaveClass(c.id)} disabled={busy === `leave:${c.id}`}>
         {busy === `leave:${c.id}` ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <LogOut className="h-4 w-4" aria-hidden />} Leave
        </Button>
       </CardContent>
      </Card>
     ))}
    </div>
   )}

   {openClass && (
    <Card>
     <CardHeader>
      <CardTitle className="text-base flex flex-wrap items-center justify-between gap-2">
       <span>{openClass.name}</span>
       <span className="text-xs font-normal text-muted-foreground">
        {openClass.canManage ? `join code ${openClass.joinCode} · ` : ''}{openClass.memberCount} student{openClass.memberCount === 1 ? '' : 's'} · teacher {openClass.teacherName ?? 'unknown'}
       </span>
      </CardTitle>
     </CardHeader>
     <CardContent className="space-y-4">
      {openClass.canManage && (
       <div className="flex flex-col sm:flex-row gap-2 sm:items-end border rounded-md p-3">
        <div className="w-full sm:w-32 space-y-1">
         <Label htmlFor="assign-kind">Kind</Label>
         <Select value={assignKind} onValueChange={(v) => { setAssignKind(v as 'course' | 'path'); setAssignSlug('') }}>
          <SelectTrigger id="assign-kind"><SelectValue /></SelectTrigger>
          <SelectContent>
           <SelectItem value="course">Course</SelectItem>
           <SelectItem value="path">Learning path</SelectItem>
          </SelectContent>
         </Select>
        </div>
        <div className="flex-1 space-y-1">
         <Label htmlFor="assign-slug">{assignKind === 'course' ? 'Course' : 'Path'}</Label>
         <Select value={assignSlug} onValueChange={setAssignSlug}>
          <SelectTrigger id="assign-slug"><SelectValue placeholder={assignKind === 'course' ? 'Pick a course' : 'Pick a path'} /></SelectTrigger>
          <SelectContent className="max-h-72">
           {assignKind === 'course'
            ? courses.map((c) => <SelectItem key={c.slug} value={c.slug}>{c.title}</SelectItem>)
            : pathOptions.map((p) => <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>)}
          </SelectContent>
         </Select>
        </div>
        <Button onClick={() => void addAssignment()} disabled={busy === 'assign' || !assignSlug}>
         {busy === 'assign' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />} Assign
        </Button>
       </div>
      )}

      {openClass.assignments.length === 0 && (
       <p className="text-sm text-muted-foreground">No assignments yet. {openClass.canManage ? 'Assign a course or a learning path above; completion is verified automatically from the lesson records.' : 'Your teacher has not assigned anything yet.'}</p>
      )}

      {openClass.assignments.length > 0 && (
       <div className="overflow-x-auto scroll-slim">
        <table className="w-full text-sm border-collapse">
         <thead>
          <tr className="text-left text-xs text-muted-foreground border-b">
           <th className="py-2 pr-3 font-medium">Student</th>
           <th className="py-2 pr-3 font-medium">Lessons</th>
           <th className="py-2 pr-3 font-medium">Quiz points</th>
           <th className="py-2 pr-3 font-medium">Certificates</th>
           {openClass.assignments.map((a) => (
            <th key={a.id} className="py-2 pr-3 font-medium">
             <span className="inline-flex items-center gap-1">
              {a.title}
              {openClass.canManage && (
               <button aria-label={`Remove assignment ${a.title}`} className="inline-flex text-muted-foreground hover:text-destructive" onClick={() => void removeAssignment(a.id)} disabled={busy === `unassign:${a.id}`}>
                {busy === `unassign:${a.id}` ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <Trash2 className="h-3 w-3" aria-hidden />}
               </button>
              )}
             </span>
            </th>
           ))}
          </tr>
         </thead>
         <tbody>
          {openClass.members.map((m) => (
           <tr key={m.userId} className="border-b last:border-0">
            <td className="py-2 pr-3">
             <div className="font-medium">{m.name}</div>
             {openClass.canManage && m.email && <div className="text-xs text-muted-foreground">{m.email}</div>}
            </td>
            <td className="py-2 pr-3">{m.lessonsDone}</td>
            <td className="py-2 pr-3">{m.quizScore}{m.quizTotal > 0 ? ` / ${m.quizTotal}` : ''}</td>
            <td className="py-2 pr-3">{m.certificates}</td>
            {openClass.assignments.map((a) => {
             const st = m.assignments.find((x) => x.assignmentId === a.id)
             return (
              <td key={a.id} className="py-2 pr-3">
               {st ? (
                <span className="inline-flex flex-col">
                 {statusChip(st.status)}
                 <span className="text-xs text-muted-foreground mt-0.5">{st.detail}</span>
                </span>
               ) : 'unassigned'}
              </td>
             )
            })}
           </tr>
          ))}
         </tbody>
        </table>
       </div>
      )}

      {openClass.canManage && (
       <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={() => { window.location.href = `/api/academy/classes/${openClass.id}/export` }}>
         <Download className="h-4 w-4" aria-hidden /> Export roster CSV
        </Button>
       </div>
      )}
     </CardContent>
    </Card>
   )}

   <p className="text-xs text-muted-foreground">
    Progress is recomputed from the real lesson and path records on every read. There is no self-marked "done" anywhere in a class, so a student cannot claim work they have not done.
   </p>
  </div>
 )
}
