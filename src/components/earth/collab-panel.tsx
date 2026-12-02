'use client'

/**
 * V3 Phase 10: Collaboration lite, the Workspace Team tab.
 *
 * Shared projects with invite links, multi-user notes, map pins with comment
 * threads and an honest activity log. Transport honesty mirrors the chat
 * panel: socket.io fanout in the sandbox shows a green "live" badge; when
 * the realtime service is unreachable (Vercel Hobby has no websockets) the
 * panel polls the DB-backed APIs every 5 s and says so with an amber
 * "near-live" badge.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import {
 Users, Plus, Loader2, LogIn, Copy, Link2, Trash2, Pin, MessageSquare, MapPin,
 Check, CircleDot, Radio, WifiOff, Send, ExternalLink, UserMinus, History,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
 Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
 AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
 AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
 Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { ScrollArea } from '@/components/ui/scroll-area'
import { toast } from '@/hooks/use-toast'
import { useUI } from '@/lib/store'
import { io, type Socket } from 'socket.io-client'

// ---------- types ----------

interface CollabMember {
 id: string
 userId: string
 role: string
 name: string
 joinedAt: string
 isMe: boolean
}

interface CollabProject {
 id: string
 title: string
 kind: string
 description: string | null
 updatedAt: string
 isOwner: boolean
 myRole: string
 members: CollabMember[]
 memberCount: number
}

interface SharedNote {
 id: string
 title: string | null
 body: string
 color: string
 kind: string
 pinned: boolean
 authorName: string
 authorId: string
 createdAt: string
 updatedAt: string
}

interface PinComment {
 id: string
 authorName: string
 authorId: string | null
 body: string
 createdAt: string
}

interface MapPin {
 id: string
 lng: number
 lat: number
 title: string
 status: string
 creatorName: string
 createdAt: string
 commentCount: number
 comments: PinComment[]
}

interface ActivityRow {
 id: string
 actorName: string
 action: string
 detail: string | null
 createdAt: string
}

interface InviteRow {
 id: string
 token: string
 usesRemaining: number
 expiresAt: string
 revoked: boolean
 expired: boolean
 createdAt: string
}

type CollabStatus = 'connecting' | 'live' | 'near-live'

const ACTION_LABEL: Record<string, string> = {
 created_project: 'created the project',
 invited_member: 'minted an invite link',
 joined_project: 'joined via invite link',
 removed_member: 'removed a member',
 left_project: 'left the project',
 added_note: 'added a note',
 edited_note: 'edited a note',
 deleted_note: 'deleted a note',
 added_annotation: 'dropped a map pin',
 resolved_annotation: 'resolved a pin',
 reopened_annotation: 'reopened a pin',
 deleted_annotation: 'deleted a pin',
 commented: 'commented on a pin',
}

const COLOR_OPTIONS = ['amber', 'green', 'rose', 'sky', 'violet'] as const

// ---------- realtime hook (chat-panel pattern) ----------

function useCollabRealtime(projectId: string | null, enabled: boolean, onEvent: () => void) {
 const socketRef = useRef<Socket | null>(null)
 const [status, setStatus] = useState<CollabStatus>('connecting')
 const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
 const lastHbRef = useRef<number>(Date.now())
 const onEventRef = useRef(onEvent)
 onEventRef.current = onEvent

 const stopPolling = useCallback(() => {
  if (pollRef.current) {
   clearInterval(pollRef.current)
   pollRef.current = null
  }
 }, [])

 useEffect(() => {
  if (!enabled || !projectId) {
   setStatus('connecting')
   return
  }
  setStatus('connecting')
  lastHbRef.current = Date.now()

  const socket = io('/?XTransformPort=3004', {
   transports: ['websocket', 'polling'],
   reconnection: true,
   reconnectionDelayMax: 30000,
   timeout: 8000,
  })
  socketRef.current = socket

  socket.on('connect', () => {
   setStatus('live')
   stopPolling()
   socket.emit('collab:join', { projectId })
  })
  socket.on('collab:event', () => onEventRef.current())
  socket.on('collab:hb', () => {
   lastHbRef.current = Date.now()
  })
  const goNearLive = () => {
   setStatus('near-live')
   if (!pollRef.current) {
    pollRef.current = setInterval(() => onEventRef.current(), 5000)
   }
  }
  socket.on('disconnect', goNearLive)
  socket.on('connect_error', goNearLive)

  // liveness watchdog: a socket that claims live but stops heartbeating is
  // demoted to honest polling
  const watchdog = setInterval(() => {
   setStatus((s) => {
    if (s === 'live' && Date.now() - lastHbRef.current > 70_000) {
     socket.disconnect()
     goNearLive()
     return 'near-live'
    }
    return s
   })
  }, 10_000)

  return () => {
   clearInterval(watchdog)
   stopPolling()
   socket.disconnect()
   socketRef.current = null
  }
 }, [projectId, enabled, stopPolling])

 const emit = useCallback((type: string, data: unknown) => {
  if (socketRef.current?.connected && projectId) {
   socketRef.current.emit('collab:event', { projectId, type, data })
  }
 }, [projectId])

 return { status, emit }
}

function StatusBadge({ status }: { status: CollabStatus }) {
 if (status === 'live') {
  return (
   <Badge variant="default" className="gap-1 border border-emerald-600/40 bg-emerald-600/15 text-emerald-700 dark:text-emerald-400">
    <Radio className="h-3 w-3" /> live
   </Badge>
  )
 }
 if (status === 'near-live') {
  return (
   <Badge variant="outline" className="gap-1 border-amber-500/40 text-amber-700 dark:text-amber-400">
    <WifiOff className="h-3 w-3" /> near-live, polling every 5 s
   </Badge>
  )
 }
 return (
  <Badge variant="outline" className="gap-1">
   <Loader2 className="h-3 w-3 animate-spin" /> connecting
  </Badge>
 )
}

// ---------------------------------------------------------------- panel

export function CollabPanel() {
 const { data: session } = useSession()
 const qc = useQueryClient()
 const signedIn = Boolean(session?.user)
 const requestDropPin = useUI((s) => s.requestDropPin)
 const setAtlasPinProject = useUI((s) => s.setAtlasPinProject)

 const [openProjectId, setOpenProjectId] = useState<string | null>(null)
 const [inviteFor, setInviteFor] = useState<CollabProject | null>(null)
 const [confirmLeave, setConfirmLeave] = useState<CollabMember | null>(null)

 const projectsQ = useQuery({
  queryKey: ['collab-projects'],
  queryFn: async () => {
   const res = await fetch('/api/collab/projects')
   if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `HTTP ${res.status}`)
   return (await res.json()) as { projects: CollabProject[] }
  },
  enabled: signedIn,
 })

 const openProject = useMemo(
  () => projectsQ.data?.projects.find((p) => p.id === openProjectId) ?? null,
  [projectsQ.data, openProjectId],
 )

 if (!signedIn) {
  return (
   <div className="space-y-3">
    <Card>
     <CardContent className="flex flex-col items-center gap-2 py-8 text-center">
      <Users className="h-8 w-8 text-muted-foreground" />
      <p className="text-sm font-medium">Shared projects</p>
      <p className="max-w-sm text-xs text-muted-foreground">
       Sign in to share projects with a link: teammates join as collaborators, share notes,
       drop pins on the Atlas and keep an honest activity log.
      </p>
     </CardContent>
    </Card>
   </div>
  )
 }

 const projects = projectsQ.data?.projects ?? []

 return (
  <div className="space-y-3">
   <div className="flex items-center justify-between gap-2">
    <p className="text-xs text-muted-foreground">
     Projects you own or joined. Invite links are capped and expiring; everything is DB-backed.
    </p>
    <Button
     size="sm" variant="outline" className="h-8 shrink-0"
     onClick={() => qc.invalidateQueries({ queryKey: ['collab-projects'] })}
    >
     Refresh
    </Button>
   </div>

   {projectsQ.isLoading ? (
    <>
     <Skeleton className="h-20 w-full" />
     <Skeleton className="h-20 w-full" />
    </>
   ) : projectsQ.isError ? (
    <p className="text-xs text-destructive">Could not load shared projects: {(projectsQ.error as Error).message}</p>
   ) : projects.length === 0 ? (
    <Card>
     <CardContent className="py-8 text-center">
      <Users className="mx-auto h-8 w-8 text-muted-foreground" />
      <p className="mt-2 text-sm font-medium">No shared projects yet</p>
      <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
       Create a project in the Projects tab, then open it here and mint an invite link to share.
      </p>
     </CardContent>
    </Card>
   ) : (
    <div className="space-y-2">
     {projects.map((p) => (
      <Card key={p.id} className="py-3">
       <CardContent className="space-y-2 px-3">
        <div className="flex items-start justify-between gap-2">
         <div className="min-w-0">
          <div className="flex items-center gap-2">
           <p className="truncate text-sm font-medium">{p.title}</p>
           <Badge variant={p.isOwner ? 'default' : 'secondary'} className="shrink-0 text-[10px]">
            {p.isOwner ? 'owner' : 'collaborator'}
           </Badge>
          </div>
          {p.description && (
           <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">{p.description}</p>
          )}
          <p className="mt-0.5 text-[11px] text-muted-foreground">
           {p.memberCount} member{p.memberCount === 1 ? '' : 's'}
           {' | '}updated {format(new Date(p.updatedAt), 'MMM d, HH:mm')}
          </p>
         </div>
         <div className="flex shrink-0 items-center gap-1.5">
          {/* member initials, max 4 */}
          <div className="hidden items-center sm:flex">
           {p.members.slice(0, 4).map((m) => (
            <span
             key={m.id}
             title={m.name}
             className="-ml-1.5 flex h-6 w-6 items-center justify-center rounded-full border bg-primary/10 text-[10px] font-semibold first:ml-0"
            >
             {m.name.slice(0, 2).toUpperCase()}
            </span>
           ))}
           {p.memberCount > 4 && (
            <span className="-ml-1.5 flex h-6 w-6 items-center justify-center rounded-full border bg-muted text-[10px]">
             +{p.memberCount - 4}
            </span>
           )}
          </div>
          {p.isOwner && (
           <Button size="sm" variant="outline" className="h-7" onClick={() => setInviteFor(p)}>
            <Link2 className="h-3 w-3" /> Invite
           </Button>
          )}
          <Button size="sm" className="h-7" onClick={() => setOpenProjectId(p.id)}>
           Open
          </Button>
         </div>
        </div>
       </CardContent>
      </Card>
     ))}
    </div>
   )}

   {/* project workspace dialog */}
   {openProject && (
    <ProjectWorkspaceDialog
     project={openProject}
     onClose={() => setOpenProjectId(null)}
     onDropPin={(projectId) => {
      setOpenProjectId(null)
      requestDropPin(projectId)
      setAtlasPinProject(projectId)
     }}
     onAskLeave={(m) => setConfirmLeave(m)}
    />
   )}

   {/* invite manager dialog */}
   {inviteFor && <InviteDialog project={inviteFor} onClose={() => setInviteFor(null)} />}

   {/* leave/remove confirm */}
   <AlertDialog open={Boolean(confirmLeave)} onOpenChange={(v) => !v && setConfirmLeave(null)}>
    <AlertDialogContent>
     <AlertDialogHeader>
      <AlertDialogTitle>{confirmLeave?.isMe ? 'Leave this project?' : 'Remove member?'}</AlertDialogTitle>
      <AlertDialogDescription>
       {confirmLeave?.isMe
        ? 'You will lose access to the shared notes, pins and activity log.'
        : `${confirmLeave?.name ?? 'This member'} will lose access to the shared project.`}
      </AlertDialogDescription>
     </AlertDialogHeader>
     <AlertDialogFooter>
      <AlertDialogCancel>Cancel</AlertDialogCancel>
      <AlertDialogAction
       onClick={async () => {
        if (!confirmLeave) return
        try {
         const res = await fetch(`/api/collab/members/${confirmLeave.id}`, { method: 'DELETE' })
         if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `HTTP ${res.status}`)
         qc.invalidateQueries({ queryKey: ['collab-projects'] })
         if (openProjectId) qc.invalidateQueries({ queryKey: ['collab-detail', openProjectId] })
         toast({ description: confirmLeave.isMe ? 'You left the project' : 'Member removed' })
        } catch (e) {
         toast({ description: e instanceof Error ? e.message : 'Failed', variant: 'destructive' })
        } finally {
         setConfirmLeave(null)
        }
       }}
      >
       {confirmLeave?.isMe ? 'Leave' : 'Remove'}
      </AlertDialogAction>
     </AlertDialogFooter>
    </AlertDialogContent>
   </AlertDialog>
  </div>
 )
}

// ---------------------------------------------------------------- workspace dialog

function ProjectWorkspaceDialog({
 project,
 onClose,
 onDropPin,
 onAskLeave,
}: {
 project: CollabProject
 onClose: () => void
 onDropPin: (projectId: string) => void
 onAskLeave: (m: CollabMember) => void
}) {
 const qc = useQueryClient()
 const invalidateAll = useCallback(() => {
  qc.invalidateQueries({ queryKey: ['collab-detail', project.id] })
  qc.invalidateQueries({ queryKey: ['collab-projects'] })
 }, [qc, project.id])

 const { status, emit } = useCollabRealtime(project.id, true, invalidateAll)

 const notesQ = useQuery({
  queryKey: ['collab-notes', project.id],
  queryFn: async () => {
   const res = await fetch(`/api/collab/projects/${project.id}/notes`)
   if (!res.ok) throw new Error(`HTTP ${res.status}`)
   return (await res.json()) as { notes: SharedNote[] }
  },
 })
 const pinsQ = useQuery({
  queryKey: ['collab-pins', project.id],
  queryFn: async () => {
   const res = await fetch(`/api/collab/projects/${project.id}/annotations`)
   if (!res.ok) throw new Error(`HTTP ${res.status}`)
   return (await res.json()) as { annotations: MapPin[] }
  },
 })
 const activityQ = useQuery({
  queryKey: ['collab-activity', project.id],
  queryFn: async () => {
   const res = await fetch(`/api/collab/projects/${project.id}/activity`)
   if (!res.ok) throw new Error(`HTTP ${res.status}`)
   return (await res.json()) as { activity: ActivityRow[] }
  },
 })

 return (
  <Dialog open onOpenChange={(v) => !v && onClose()}>
  <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-2xl">
   <DialogHeader>
    <DialogTitle className="flex items-center gap-2">
     {project.title}
     <StatusBadge status={status} />
    </DialogTitle>
    <DialogDescription className="text-xs">
     {project.memberCount} member{project.memberCount === 1 ? '' : 's'} | shared notes, map pins and
     activity log {status === 'live' ? 'update instantly here' : 'refresh every 5 seconds while polling'}
    </DialogDescription>
   </DialogHeader>

   <Tabs defaultValue="notes" className="flex min-h-0 flex-1 flex-col">
    <TabsList className="grid w-full grid-cols-4">
     <TabsTrigger value="notes" className="text-[11px]">Notes</TabsTrigger>
     <TabsTrigger value="pins" className="text-[11px]">Pins ({pinsQ.data?.annotations.length ?? 0})</TabsTrigger>
     <TabsTrigger value="activity" className="text-[11px]">Activity</TabsTrigger>
     <TabsTrigger value="members" className="text-[11px]">Members ({project.memberCount})</TabsTrigger>
    </TabsList>

    <ScrollArea className="min-h-[280px] flex-1 pr-2">
     {/* NOTES */}
     <TabsContent value="notes" className="mt-2 space-y-2">
      <AddNoteForm projectId={project.id} onAdded={(note) => emit('note:added', note)} />
      {notesQ.isLoading ? (
       <Skeleton className="h-16 w-full" />
      ) : (notesQ.data?.notes ?? []).length === 0 ? (
       <p className="py-4 text-center text-xs text-muted-foreground">No shared notes yet. Add the first one.</p>
      ) : (
       (notesQ.data?.notes ?? []).map((n) => (
        <SharedNoteRow key={n.id} note={n} onChanged={invalidateAll} onEmit={emit} />
       ))
      )}
     </TabsContent>

     {/* PINS */}
     <TabsContent value="pins" className="mt-2 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
       <Button size="sm" className="h-7" onClick={() => onDropPin(project.id)}>
        <Pin className="h-3 w-3" /> Drop pin in Atlas
       </Button>
       <p className="text-[11px] text-muted-foreground">
        Pins render on the Atlas map for everyone in the project.
       </p>
      </div>
      {pinsQ.isLoading ? (
       <Skeleton className="h-16 w-full" />
      ) : (pinsQ.data?.annotations ?? []).length === 0 ? (
       <p className="py-4 text-center text-xs text-muted-foreground">No pins yet. Drop one from the Atlas.</p>
      ) : (
       (pinsQ.data?.annotations ?? []).map((a) => (
        <PinRow key={a.id} pin={a} projectId={project.id} onChanged={invalidateAll} onEmit={emit} />
       ))
      )}
     </TabsContent>

     {/* ACTIVITY */}
     <TabsContent value="activity" className="mt-2 space-y-1.5">
      {activityQ.isLoading ? (
       <Skeleton className="h-16 w-full" />
      ) : (activityQ.data?.activity ?? []).length === 0 ? (
       <p className="py-4 text-center text-xs text-muted-foreground">Nothing logged yet.</p>
      ) : (
       (activityQ.data?.activity ?? []).map((a) => (
        <div key={a.id} className="flex items-start gap-2 rounded-md border p-2 text-xs">
         <History className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
         <div className="min-w-0 flex-1">
          <p>
           <span className="font-medium">{a.actorName}</span>{' '}
           {ACTION_LABEL[a.action] ?? a.action}
           {a.detail ? <span className="text-muted-foreground"> | {a.detail}</span> : null}
          </p>
          <p className="text-[10px] text-muted-foreground">{format(new Date(a.createdAt), 'MMM d, HH:mm:ss')}</p>
         </div>
        </div>
       ))
      )}
     </TabsContent>

     {/* MEMBERS */}
     <TabsContent value="members" className="mt-2 space-y-1.5">
      {project.members.map((m) => (
       <div key={m.id} className="flex items-center justify-between gap-2 rounded-md border p-2">
        <div className="flex min-w-0 items-center gap-2">
         <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-semibold">
          {m.name.slice(0, 2).toUpperCase()}
         </span>
         <div className="min-w-0">
          <p className="truncate text-xs font-medium">
           {m.name}
           {m.isMe ? <span className="text-muted-foreground"> (you)</span> : null}
          </p>
          <p className="text-[10px] text-muted-foreground">
           {m.role} | joined {format(new Date(m.joinedAt), 'MMM d')}
          </p>
         </div>
        </div>
        {(project.isOwner || m.isMe) && m.role !== 'owner' && (
         <Button size="sm" variant="ghost" className="h-7 shrink-0 text-destructive" onClick={() => onAskLeave(m)}>
          <UserMinus className="h-3 w-3" /> {m.isMe ? 'Leave' : 'Remove'}
         </Button>
        )}
       </div>
      ))}
     </TabsContent>
    </ScrollArea>
   </Tabs>
  </DialogContent>
  </Dialog>
 )
}

// ---------------------------------------------------------------- shared note row

function SharedNoteRow({
 note,
 onChanged,
 onEmit,
}: {
 note: SharedNote
 onChanged: () => void
 onEmit: (type: string, data: unknown) => void
}) {
 const { data: session } = useSession()
 const isMine = note.authorId === session?.user?.id
 const [editing, setEditing] = useState(false)
 const [body, setBody] = useState(note.body)
 const [title, setTitle] = useState(note.title ?? '')

 const save = async () => {
  try {
   const res = await fetch(`/api/collab/notes/${note.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body, title: title || null }),
   })
   if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `HTTP ${res.status}`)
   onEmit('note:edited', { id: note.id })
   onChanged()
   setEditing(false)
   toast({ description: 'Note saved' })
  } catch (e) {
   toast({ description: e instanceof Error ? e.message : 'Save failed', variant: 'destructive' })
  }
 }

 const remove = async () => {
  try {
   const res = await fetch(`/api/collab/notes/${note.id}`, { method: 'DELETE' })
   if (!res.ok) throw new Error(`HTTP ${res.status}`)
   onEmit('note:deleted', { id: note.id })
   onChanged()
  } catch (e) {
   toast({ description: e instanceof Error ? e.message : 'Delete failed', variant: 'destructive' })
  }
 }

 const colorClass: Record<string, string> = {
  amber: 'border-amber-500/40 bg-amber-500/5',
  green: 'border-emerald-500/40 bg-emerald-500/5',
  rose: 'border-rose-500/40 bg-rose-500/5',
  sky: 'border-sky-500/40 bg-sky-500/5',
  violet: 'border-violet-500/40 bg-violet-500/5',
 }

 return (
  <div className={`rounded-md border p-2.5 ${colorClass[note.color] ?? ''}`}>
   {editing ? (
    <div className="space-y-2">
     <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" className="h-8 text-xs" maxLength={140} />
     <Textarea value={body} onChange={(e) => setBody(e.target.value)} className="min-h-[70px] text-xs" maxLength={4000} />
     <div className="flex justify-end gap-1.5">
      <Button size="sm" variant="outline" className="h-7" onClick={() => setEditing(false)}>Cancel</Button>
      <Button size="sm" className="h-7" onClick={save}>Save</Button>
     </div>
    </div>
   ) : (
    <>
     <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
       {note.title && <p className="truncate text-xs font-semibold">{note.title}</p>}
       <p className="whitespace-pre-wrap text-xs">{note.body}</p>
      </div>
      {(isMine) && (
       <div className="flex shrink-0 gap-1">
        <Button size="icon" variant="ghost" className="h-6 w-6" aria-label="Edit note" onClick={() => setEditing(true)}>
         <Check className="h-3 w-3" />
        </Button>
        <Button size="icon" variant="ghost" className="h-6 w-6 text-destructive" aria-label="Delete note" onClick={remove}>
         <Trash2 className="h-3 w-3" />
        </Button>
       </div>
      )}
     </div>
     <p className="mt-1 text-[10px] text-muted-foreground">
      {note.authorName} | {format(new Date(note.createdAt), 'MMM d, HH:mm')}
     </p>
    </>
   )}
  </div>
 )
}

// ---------------------------------------------------------------- add note form

function AddNoteForm({ projectId, onAdded }: { projectId: string; onAdded: (note: unknown) => void }) {
 const [open, setOpen] = useState(false)
 const [title, setTitle] = useState('')
 const [body, setBody] = useState('')
 const [color, setColor] = useState<string>('amber')
 const [busy, setBusy] = useState(false)

 const submit = async () => {
  if (!body.trim()) {
   toast({ description: 'Note body is empty', variant: 'destructive' })
   return
  }
  setBusy(true)
  try {
   const res = await fetch(`/api/collab/projects/${projectId}/notes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: title || undefined, body, color }),
   })
   const data = await res.json()
   if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
   onAdded(data.note)
   setTitle('')
   setBody('')
   setOpen(false)
   toast({ description: 'Note added to the project' })
  } catch (e) {
   toast({ description: e instanceof Error ? e.message : 'Failed', variant: 'destructive' })
  } finally {
   setBusy(false)
  }
 }

 if (!open) {
  return (
   <Button size="sm" variant="outline" className="h-7" onClick={() => setOpen(true)}>
    <Plus className="h-3 w-3" /> Add shared note
   </Button>
  )
 }

 return (
  <div className="space-y-2 rounded-md border p-2.5">
   <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" className="h-8 text-xs" maxLength={140} />
   <Textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Shared with every member of this project" className="min-h-[70px] text-xs" maxLength={4000} />
   <div className="flex items-center justify-between gap-2">
    <Select value={color} onValueChange={setColor}>
     <SelectTrigger className="h-8 w-[130px] text-xs">
      <SelectValue />
     </SelectTrigger>
     <SelectContent>
      {COLOR_OPTIONS.map((c) => (
       <SelectItem key={c} value={c} className="text-xs capitalize">{c}</SelectItem>
      ))}
     </SelectContent>
    </Select>
    <div className="flex gap-1.5">
     <Button size="sm" variant="outline" className="h-7" onClick={() => setOpen(false)}>Cancel</Button>
     <Button size="sm" className="h-7" onClick={submit} disabled={busy}>
      {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />} Add
     </Button>
    </div>
   </div>
  </div>
 )
}

// ---------------------------------------------------------------- pin row + thread

function PinRow({
 pin,
 projectId,
 onChanged,
 onEmit,
}: {
 pin: MapPin
 projectId: string
 onChanged: () => void
 onEmit: (type: string, data: unknown) => void
}) {
 const [threadOpen, setThreadOpen] = useState(false)
 const [comment, setComment] = useState('')
 const [busy, setBusy] = useState(false)
 const { data: session } = useSession()

 const addComment = async () => {
  if (!comment.trim()) return
  setBusy(true)
  try {
   const res = await fetch(`/api/collab/annotations/${pin.id}/comments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: comment }),
   })
   const data = await res.json()
   if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
   onEmit('pin:commented', { pinId: pin.id })
   setComment('')
   onChanged()
  } catch (e) {
   toast({ description: e instanceof Error ? e.message : 'Failed', variant: 'destructive' })
  } finally {
   setBusy(false)
  }
 }

 const setStatus = async (status: 'open' | 'resolved') => {
  try {
   const res = await fetch(`/api/collab/annotations/${pin.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
   })
   if (!res.ok) throw new Error(`HTTP ${res.status}`)
   onEmit('pin:status', { pinId: pin.id, status })
   onChanged()
  } catch (e) {
   toast({ description: e instanceof Error ? e.message : 'Failed', variant: 'destructive' })
  }
 }

 const flyToPin = () => {
  window.dispatchEvent(new CustomEvent('ec:flyto', { detail: { lng: pin.lng, lat: pin.lat, zoom: 8 } }))
  useUI.getState().setDept('atlas')
  useUI.getState().setAtlasPinProject(projectId)
 }

 return (
  <div className="rounded-md border p-2.5">
   <div className="flex items-start justify-between gap-2">
    <div className="min-w-0">
     <div className="flex items-center gap-1.5">
      <MapPin className={`h-3.5 w-3.5 shrink-0 ${pin.status === 'resolved' ? 'text-emerald-600' : 'text-amber-600'}`} />
      <p className="truncate text-xs font-semibold">{pin.title}</p>
      {pin.status === 'resolved' ? (
       <Badge variant="outline" className="shrink-0 border-emerald-600/40 text-emerald-700 dark:text-emerald-400">
        resolved
       </Badge>
      ) : (
       <Badge variant="outline" className="shrink-0 border-amber-500/40 text-amber-700 dark:text-amber-400">
        open
       </Badge>
      )}
     </div>
     <p className="mt-0.5 text-[10px] text-muted-foreground">
      {pin.creatorName} | {pin.lat.toFixed(3)}, {pin.lng.toFixed(3)} | {format(new Date(pin.createdAt), 'MMM d, HH:mm')} |{' '}
      {pin.commentCount} comment{pin.commentCount === 1 ? '' : 's'}
     </p>
    </div>
    <div className="flex shrink-0 gap-1">
     <Button size="sm" variant="outline" className="h-7" onClick={flyToPin}>
      View in Atlas
     </Button>
     <Button size="sm" variant="ghost" className="h-7" onClick={() => setThreadOpen((v) => !v)}>
      <MessageSquare className="h-3 w-3" />
     </Button>
     {pin.status === 'open' ? (
      <Button size="sm" variant="ghost" className="h-7" onClick={() => setStatus('resolved')} title="Resolve pin">
       <Check className="h-3 w-3" />
      </Button>
     ) : (
      <Button size="sm" variant="ghost" className="h-7" onClick={() => setStatus('open')} title="Reopen pin">
       <CircleDot className="h-3 w-3" />
      </Button>
     )}
    </div>
   </div>

   {threadOpen && (
    <div className="mt-2 space-y-1.5 border-t pt-2">
     {pin.comments.length === 0 ? (
      <p className="text-[11px] text-muted-foreground">No comments yet.</p>
     ) : (
      pin.comments.map((c) => (
       <div key={c.id} className="rounded-md bg-muted/40 p-2 text-[11px]">
        <p className="font-medium">{c.authorName}</p>
        <p className="whitespace-pre-wrap">{c.body}</p>
        <p className="mt-0.5 text-[10px] text-muted-foreground">{format(new Date(c.createdAt), 'MMM d, HH:mm')}</p>
       </div>
      ))
     )}
     <div className="flex gap-1.5">
      <Input
       value={comment}
       onChange={(e) => setComment(e.target.value)}
       placeholder={`Comment as ${session?.user?.name ?? 'member'}...`}
       className="h-8 text-xs"
       maxLength={500}
       onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
         e.preventDefault()
         addComment()
        }
       }}
      />
      <Button size="sm" className="h-8" onClick={addComment} disabled={busy || !comment.trim()}>
       {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
      </Button>
     </div>
    </div>
   )}
  </div>
 )
}

// ---------------------------------------------------------------- invite dialog

function InviteDialog({ project, onClose }: { project: CollabProject; onClose: () => void }) {
 const qc = useQueryClient()
 const [uses, setUses] = useState('10')
 const [days, setDays] = useState('7')
 const [busy, setBusy] = useState(false)
 const [lastToken, setLastToken] = useState<string | null>(null)
 const [origin, setOrigin] = useState('')

 useEffect(() => {
  setOrigin(window.location.origin)
 }, [])

 const invitesQ = useQuery({
  queryKey: ['collab-invites', project.id],
  queryFn: async () => {
   const res = await fetch(`/api/collab/projects/${project.id}/invite`)
   if (!res.ok) throw new Error(`HTTP ${res.status}`)
   return (await res.json()) as { invites: InviteRow[] }
  },
 })

 const mint = async () => {
  setBusy(true)
  try {
   const res = await fetch(`/api/collab/projects/${project.id}/invite`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uses: Number(uses) || 10, expiresInDays: Number(days) || 7 }),
   })
   const data = await res.json()
   if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
   setLastToken(data.token)
   qc.invalidateQueries({ queryKey: ['collab-invites', project.id] })
   qc.invalidateQueries({ queryKey: ['collab-projects'] })
  } catch (e) {
   toast({ description: e instanceof Error ? e.message : 'Failed', variant: 'destructive' })
  } finally {
   setBusy(false)
  }
 }

 const revoke = async (token: string) => {
  try {
   const res = await fetch(`/api/collab/projects/${project.id}/invite?token=${token}`, { method: 'DELETE' })
   if (!res.ok) throw new Error(`HTTP ${res.status}`)
   qc.invalidateQueries({ queryKey: ['collab-invites', project.id] })
  } catch (e) {
   toast({ description: e instanceof Error ? e.message : 'Failed', variant: 'destructive' })
  }
 }

 const link = lastToken ? `${origin}/join/${lastToken}` : ''

 return (
  <Dialog open onOpenChange={(v) => !v && onClose()}>
  <DialogContent className="sm:max-w-md">
   <DialogHeader>
    <DialogTitle>Invite to {project.title}</DialogTitle>
    <DialogDescription className="text-xs">
     Anyone with the link can join as a collaborator until the uses run out or the link expires.
    </DialogDescription>
   </DialogHeader>
   <div className="space-y-3">
    <div className="grid grid-cols-2 gap-2">
     <div className="space-y-1">
      <Label htmlFor="invite-uses" className="text-xs">Max uses (1-50)</Label>
      <Input id="invite-uses" type="number" min="1" max="50" value={uses} onChange={(e) => setUses(e.target.value)} />
     </div>
     <div className="space-y-1">
      <Label htmlFor="invite-days" className="text-xs">Expires in days (1-30)</Label>
      <Input id="invite-days" type="number" min="1" max="30" value={days} onChange={(e) => setDays(e.target.value)} />
     </div>
    </div>
    <Button size="sm" className="w-full" onClick={mint} disabled={busy}>
     {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
     Mint invite link
    </Button>

    {link && (
     <div className="space-y-1.5 rounded-md border p-2.5">
      <Label className="text-xs">Latest invite link</Label>
      <div className="flex items-center gap-1.5">
       <Input readOnly value={link} className="h-8 font-mono text-[11px]" />
       <Button
        size="icon" variant="outline" className="h-8 w-8 shrink-0" aria-label="Copy invite link"
        onClick={async () => {
         try {
          await navigator.clipboard.writeText(link)
          toast({ description: 'Invite link copied' })
         } catch {
          toast({ description: 'Clipboard blocked, copy it manually', variant: 'destructive' })
         }
        }}
       >
        <Copy className="h-3.5 w-3.5" />
       </Button>
      </div>
      <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] underline">
       open the join page <ExternalLink className="h-3 w-3" />
      </a>
     </div>
    )}

    <div className="space-y-1.5">
     <Label className="text-xs">Active and past invites</Label>
     {invitesQ.isLoading ? (
      <Skeleton className="h-10 w-full" />
     ) : (invitesQ.data?.invites ?? []).length === 0 ? (
      <p className="text-[11px] text-muted-foreground">No invites minted yet.</p>
     ) : (
      <ScrollArea className="max-h-[160px]">
       <div className="space-y-1 pr-2">
        {(invitesQ.data?.invites ?? []).map((i) => {
         const dead = i.revoked || i.expired || i.usesRemaining <= 0
         return (
          <div key={i.id} className="flex items-center justify-between gap-2 rounded-md border p-2 text-[11px]">
           <div className="min-w-0">
            <p className="truncate font-mono">{i.token}</p>
            <p className="text-muted-foreground">
             {i.usesRemaining} use{i.usesRemaining === 1 ? '' : 's'} left | expires {format(new Date(i.expiresAt), 'MMM d')}
            </p>
           </div>
           <div className="flex shrink-0 items-center gap-1">
            {dead ? (
             <Badge variant="outline" className="text-[10px]">
              {i.revoked ? 'revoked' : i.expired ? 'expired' : 'used up'}
             </Badge>
            ) : (
             <Badge variant="outline" className="border-emerald-600/40 text-[10px] text-emerald-700 dark:text-emerald-400">
              active
             </Badge>
            )}
            {!i.revoked && (
             <Button size="icon" variant="ghost" className="h-6 w-6 text-destructive" aria-label="Revoke invite" onClick={() => revoke(i.token)}>
              <Trash2 className="h-3 w-3" />
             </Button>
            )}
           </div>
          </div>
         )
        })}
       </div>
      </ScrollArea>
     )}
    </div>
   </div>
   <DialogFooter>
    <Button variant="outline" size="sm" onClick={onClose}>Done</Button>
   </DialogFooter>
  </DialogContent>
  </Dialog>
 )
}
