'use client'

import { useMemo, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import {
 StickyNote, MapPin, FolderKanban, Plus, Star, Trash2, Loader2, LogIn,
 Crosshair, Navigation, NotebookPen, Pin, PinOff, Check, Link2, Copy, Users,
 Database,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { toast } from '@/hooks/use-toast'
import { ShareLinkButton } from '@/components/earth/share-button'
import { CollabPanel } from '@/components/earth/collab-panel'
import { WorkspaceDatasets } from '@/components/earth/workspace-datasets'
import { useUI } from '@/lib/store'

// ---------- types ----------

interface Note {
 id: string
 kind: 'note' | 'sticky' | string
 title?: string | null
 body: string
 color: string
 pinned: boolean
 projectId?: string | null
 createdAt: string
 updatedAt: string
}

interface SavedPlace {
 id: string
 name: string
 lng: number
 lat: number
 zoom: number
 note?: string | null
 createdAt: string
}

interface Project {
 id: string
 title: string
 kind: string
 settings: Record<string, unknown>
 _count?: { notes: number; builderSites: number }
 updatedAt: string
}

interface ShareRow {
 id: string
 token: string
 kind: string
 title: string
 approved: boolean
 createdAt: string
 updatedAt: string
}

const STICKY_COLORS: Record<string, { card: string; dot: string }> = {
 amber: { card: 'bg-amber-100 text-amber-950 border-amber-300 dark:bg-amber-950/60 dark:text-amber-50 dark:border-amber-800', dot: 'bg-amber-400' },
 green: { card: 'bg-green-100 text-green-950 border-green-300 dark:bg-green-950/60 dark:text-green-50 dark:border-green-800', dot: 'bg-green-500' },
 rose: { card: 'bg-rose-100 text-rose-950 border-rose-300 dark:bg-rose-950/60 dark:text-rose-50 dark:border-rose-800', dot: 'bg-rose-400' },
 sky: { card: 'bg-sky-100 text-sky-950 border-sky-300 dark:bg-sky-950/60 dark:text-sky-50 dark:border-sky-800', dot: 'bg-sky-400' },
 violet: { card: 'bg-violet-100 text-violet-950 border-violet-300 dark:bg-violet-950/60 dark:text-violet-50 dark:border-violet-800', dot: 'bg-violet-400' },
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
 const r = await fetch(url, {
 ...init,
 headers: init?.body ? { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } : init?.headers,
 })
 if (r.status === 401) throw new Error('You are signed out, sign in again.')
 if (!r.ok) {
 const data = await r.json().catch(() => ({}))
 throw new Error(data.error ?? `Request failed (${r.status})`)
 }
 return r.json()
}

function flyMapTo(lng: number, lat: number, zoom?: number) {
 useUI.getState().setDept('atlas')
 let tries = 0
 const timer = setInterval(() => {
 tries += 1
 window.dispatchEvent(new CustomEvent('ec:flyto', { detail: { lng, lat, zoom } }))
 if (tries >= 8) clearInterval(timer)
 }, 350)
}

// ---------- note editor with debounced autosave ----------

function NoteEditor({ note, onClose }: { note: Note; onClose: () => void }) {
 const qc = useQueryClient()
 const [title, setTitle] = useState(note.title ?? '')
 const [body, setBody] = useState(note.body)
 const [color, setColor] = useState(note.color)
 const [pinned, setPinned] = useState(note.pinned)
 const [saving, setSaving] = useState(false)
 const [savedAt, setSavedAt] = useState<Date | null>(null)
 const dirtyRef = useRef<Partial<Note>>({})
 const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

 const patch = useMutation({
 mutationFn: (data: Partial<Note>) =>
 api<{ note: Note }>(`/api/workspace/notes/${note.id}`, { method: 'PATCH', body: JSON.stringify(data) }),
 onSuccess: () => {
 setSaving(false)
 setSavedAt(new Date())
 qc.invalidateQueries({ queryKey: ['workspace-notes'] })
 },
 onError: (e: Error) => {
 setSaving(false)
 toast({ title: 'Autosave failed', description: e.message, variant: 'destructive' })
 },
 })

 function flush() {
 if (timerRef.current) clearTimeout(timerRef.current)
 if (Object.keys(dirtyRef.current).length > 0) {
 patch.mutate(dirtyRef.current)
 dirtyRef.current = {}
 }
 }

 function schedule(field: keyof Note, value: unknown) {
 dirtyRef.current = { ...dirtyRef.current, [field]: value }
 setSaving(true)
 if (timerRef.current) clearTimeout(timerRef.current)
 timerRef.current = setTimeout(() => {
 if (Object.keys(dirtyRef.current).length > 0) {
 patch.mutate(dirtyRef.current)
 dirtyRef.current = {}
 }
 }, 800)
 }

 return (
 <Dialog open onOpenChange={(v) => { if (!v) { flush(); onClose() } }}>
 <DialogContent className="sm:max-w-xl">
 <DialogHeader>
 <DialogTitle className="flex items-center gap-2">
 <NotebookPen className="h-4 w-4 text-primary" /> Edit {note.kind === 'sticky' ? 'sticky' : 'note'}
 <span className="ml-auto text-xs font-normal text-muted-foreground flex items-center gap-1.5">
 {saving && <><Loader2 className="h-3 w-3 animate-spin" /> saving…</>}
 {!saving && savedAt && <><Check className="h-3 w-3 text-primary" /> saved {format(savedAt, 'HH:mm:ss')}</>}
 </span>
 </DialogTitle>
 <DialogDescription>Changes autosave to your account.</DialogDescription>
 </DialogHeader>
 <div className="space-y-3">
 <Input value={title} placeholder="Title" maxLength={140} onChange={(e) => { setTitle(e.target.value); schedule('title', e.target.value) }} />
 <Textarea
 value={body}
 placeholder={note.kind === 'sticky' ? 'Quick thought…' : 'Write anything, field observations, exam prep, project plans. Markdown supported later.'}
 rows={note.kind === 'sticky' ? 4 : 10}
 onChange={(e) => { setBody(e.target.value); schedule('body', e.target.value) }}
 />
 <div className="flex flex-wrap items-center gap-4">
 <div className="flex items-center gap-1.5">
 {(Object.keys(STICKY_COLORS)).map((c) => (
 <button
 key={c}
 aria-label={`Color ${c}`}
 onClick={() => { setColor(c); schedule('color', c) }}
 className={`h-6 w-6 rounded-full ${STICKY_COLORS[c].dot} ${color === c ? 'ring-2 ring-offset-2 ring-foreground' : ''}`}
 />
 ))}
 </div>
 <div className="flex items-center gap-2">
 <Switch checked={pinned} onCheckedChange={(v) => { setPinned(v); schedule('pinned', v) }} id="pin-toggle" />
 <Label htmlFor="pin-toggle" className="text-sm flex items-center gap-1">
 {pinned ? <Pin className="h-3 w-3" /> : <PinOff className="h-3 w-3" />} Pinned
 </Label>
 </div>
 </div>
 </div>
 <DialogFooter>
 <Button variant="outline" onClick={() => { flush(); onClose() }}>Done</Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>
 )
}

// ---------- main view ----------

export function WorkspaceView() {
 const { data: session, status } = useSession()
 const qc = useQueryClient()
 const setAuthOpen = useUI((s) => s.setAuthOpen)
 const pendingSavedPlace = useUI((s) => s.pendingSavedPlace)
 const clearPendingSavedPlace = useUI((s) => s.clearPendingSavedPlace)
 const mapCenter = useUI((s) => s.mapCenter)

 const [filter, setFilter] = useState<'all' | 'note' | 'sticky'>('all')
 const [editing, setEditing] = useState<Note | null>(null)
 const [newNoteOpen, setNewNoteOpen] = useState<false | 'note' | 'sticky'>(false)
 const [newNoteTitle, setNewNoteTitle] = useState('')
 const [newNoteBody, setNewNoteBody] = useState('')
 const [newNoteColor, setNewNoteColor] = useState('amber')

 const [addPlaceOpen, setAddPlaceOpen] = useState(false)
 const [placeName, setPlaceName] = useState('')
 const [placeLng, setPlaceLng] = useState('')
 const [placeLat, setPlaceLat] = useState('')
 const [placeNote, setPlaceNote] = useState('')

 const [newProjectOpen, setNewProjectOpen] = useState(false)
 const [projectTitle, setProjectTitle] = useState('')
 const [projectKind, setProjectKind] = useState('atlas')
 const [projectDesc, setProjectDesc] = useState('')

 const [confirmDelete, setConfirmDelete] = useState<{ type: 'note' | 'place' | 'project'; id: string; name: string } | null>(null)
 const [openProject, setOpenProject] = useState<Project | null>(null)
 const [tab, setTab] = useState('notes')
 const [projNoteTitle, setProjNoteTitle] = useState('')
 const [projNoteBody, setProjNoteBody] = useState('')

 const notesQ = useQuery({
 queryKey: ['workspace-notes'],
 queryFn: () => api<{ notes: Note[] }>('/api/workspace/notes'),
 enabled: !!session?.user,
 })
 const placesQ = useQuery({
 queryKey: ['workspace-places'],
 queryFn: () => api<{ places: SavedPlace[] }>('/api/workspace/places'),
 enabled: !!session?.user,
 })
 const projectsQ = useQuery({
 queryKey: ['workspace-projects'],
 queryFn: () => api<{ projects: Project[] }>('/api/workspace/projects'),
 enabled: !!session?.user,
 })
 // V3 Phase 11: dataset count badge for the Datasets tab (full list rendered by WorkspaceDatasets)
 const datasetsQ = useQuery({
 queryKey: ['workspace-datasets'],
 queryFn: () => api<{ datasets: unknown[] }>('/api/datasets'),
 enabled: !!session?.user,
 })
 const datasetsCount = datasetsQ.data?.datasets.length ?? 0

 // A place saved from the Atlas identify card arrives here: the dialog opens
 // prefilled directly from the pending value (no effect-driven state writes).
 const pending = pendingSavedPlace && session?.user ? pendingSavedPlace : null
 const placeDialogOpen = addPlaceOpen || !!pending
 const effName = pending ? pending.label ?? 'Saved from Atlas' : placeName
 const effLng = pending ? pending.lng.toFixed(5) : placeLng
 const effLat = pending ? pending.lat.toFixed(5) : placeLat
 const effNote = pending ? '' : placeNote

 function detachPending() {
 if (!pendingSavedPlace) return
 setPlaceName(pendingSavedPlace.label ?? 'Saved from Atlas')
 setPlaceLng(pendingSavedPlace.lng.toFixed(5))
 setPlaceLat(pendingSavedPlace.lat.toFixed(5))
 setPlaceNote('')
 clearPendingSavedPlace()
 }

 const invalidate = (key: string) => qc.invalidateQueries({ queryKey: [key] })

 const createNote = useMutation({
 mutationFn: (vars: { kind: string; projectId?: string; title?: string; body?: string }) =>
 api<{ note: Note }>('/api/workspace/notes', {
 method: 'POST',
 body: JSON.stringify({
 kind: vars.kind,
 title: (vars.title ?? newNoteTitle) || null,
 body: vars.body ?? newNoteBody,
 color: newNoteColor,
 projectId: vars.projectId ?? undefined,
 }),
 }),
 onSuccess: (_r, vars) => {
 invalidate('workspace-notes')
 if (vars.projectId) {
 qc.invalidateQueries({ queryKey: ['workspace-project-notes', vars.projectId] })
 setProjNoteTitle(''); setProjNoteBody('')
 }
 setNewNoteOpen(false)
 setNewNoteTitle(''); setNewNoteBody(''); setNewNoteColor('amber')
 },
 onError: (e: Error) => toast({ title: 'Could not create', description: e.message, variant: 'destructive' }),
 })

 // Notes belonging to the project detail dialog, filtered server side.
 const projectNotesQ = useQuery({
 queryKey: ['workspace-project-notes', openProject?.id],
 queryFn: () => api<{ notes: Note[] }>(`/api/workspace/notes?projectId=${openProject!.id}`),
 enabled: !!session?.user && !!openProject,
 })

 const createPlace = useMutation({
 mutationFn: (d: { name: string; lng: number; lat: number; note: string | null }) =>
 api<{ place: SavedPlace }>('/api/workspace/places', {
 method: 'POST',
 body: JSON.stringify({
 name: d.name, lng: d.lng, lat: d.lat,
 zoom: Math.round((mapCenter.zoom + 2) * 10) / 10, note: d.note,
 }),
 }),
 onSuccess: (_r, d) => {
 invalidate('workspace-places')
 setAddPlaceOpen(false)
 clearPendingSavedPlace()
 toast({ title: 'Place saved', description: `${d.name} added to your workspace.` })
 },
 onError: (e: Error) => toast({ title: 'Could not save place', description: e.message, variant: 'destructive' }),
 })

 const createProject = useMutation({
 mutationFn: () =>
 api<{ project: Project }>('/api/workspace/projects', {
 method: 'POST',
 body: JSON.stringify({ title: projectTitle, kind: projectKind, description: projectDesc || undefined }),
 }),
 onSuccess: () => {
 invalidate('workspace-projects')
 setNewProjectOpen(false)
 setProjectTitle(''); setProjectDesc('')
 },
 onError: (e: Error) => toast({ title: 'Could not create project', description: e.message, variant: 'destructive' }),
 })

 const doDelete = useMutation({
 mutationFn: (d: { type: 'note' | 'place' | 'project'; id: string }) =>
 api(`/api/workspace/${d.type === 'note' ? 'notes' : d.type === 'place' ? 'places' : 'projects'}/${d.id}`, { method: 'DELETE' }),
 onSuccess: (_r, d) => {
 invalidate(d.type === 'note' ? 'workspace-notes' : d.type === 'place' ? 'workspace-places' : 'workspace-projects')
 setConfirmDelete(null)
 },
 onError: (e: Error) => toast({ title: 'Delete failed', description: e.message, variant: 'destructive' }),
 })

 // Public share links (V3 Phase 8): list mine, revoke hard-deletes the artifact.
 const sharesQ = useQuery({
 queryKey: ['workspace-shares'],
 queryFn: () => api<{ shares: ShareRow[] }>('/api/share'),
 enabled: !!session?.user,
 })
 const revokeShare = useMutation({
 mutationFn: (token: string) => api<{ ok: boolean }>(`/api/share/${token}`, { method: 'DELETE' }),
 onSuccess: () => {
 invalidate('workspace-shares')
 toast({ title: 'Link revoked', description: 'The public URL stops resolving immediately.' })
 },
 onError: (e: Error) => toast({ title: 'Revoke failed', description: e.message, variant: 'destructive' }),
 })

 const notes = notesQ.data?.notes ?? []
 const visibleNotes = useMemo(
 () => notes.filter((n) => filter === 'all' || n.kind === filter),
 [notes, filter]
 )
 const stickies = visibleNotes.filter((n) => n.kind === 'sticky')
 const longform = visibleNotes.filter((n) => n.kind === 'note')
 const places = placesQ.data?.places ?? []
 const projects = projectsQ.data?.projects ?? []

 // ---------- signed-out state ----------

 if (status === 'loading') {
 return (
 <div className="flex-1 flex items-center justify-center p-8">
 <Loader2 className="h-5 w-5 animate-spin text-primary" />
 </div>
 )
 }

 if (!session?.user) {
 return (
 <div className="flex-1 min-h-0 overflow-y-auto scroll-slim p-4">
 <div className="max-w-xl mx-auto py-10 space-y-6">
 <Card>
 <CardHeader>
 <CardTitle className="flex items-center gap-2">
 <StickyNote className="h-5 w-5 text-primary" /> My Workspace, sign in to open
 </CardTitle>
 </CardHeader>
 <CardContent className="space-y-4 text-sm text-muted-foreground">
 <p>
 One place for everything you collect while exploring the Earth: longform notes, quick sticky notes,
 saved map places, and projects that tie them together. Everything is stored in our database and waits
 for you when you come back.
 </p>
 <ul className="space-y-1.5">
 <li className="flex gap-2"><NotebookPen className="h-4 w-4 text-primary shrink-0 mt-0.5" /> Notes &amp; sticky notes with colors, pinning and autosave</li>
 <li className="flex gap-2"><MapPin className="h-4 w-4 text-primary shrink-0 mt-0.5" /> Saved places, click &ldquo;Save place&rdquo; on any Atlas location</li>
 <li className="flex gap-2"><FolderKanban className="h-4 w-4 text-primary shrink-0 mt-0.5" /> Projects to organize notes by coursework, fieldwork or research</li>
 </ul>
 {pendingSavedPlace && (
 <p className="text-xs text-amber-700 dark:text-amber-400">
 You clicked &ldquo;Save place&rdquo; in the Atlas ({pendingSavedPlace.lat.toFixed(4)},{' '}
 {pendingSavedPlace.lng.toFixed(4)}), sign in and it will open ready to save.
 </p>
 )}
 <Button onClick={() => setAuthOpen(true)} className="gap-2">
 <LogIn className="h-4 w-4" /> Sign in or create a free account
 </Button>
 </CardContent>
 </Card>
 </div>
 </div>
 )
 }

 const user = session.user

 // ---------- signed-in state ----------

 return (
 <div className="flex-1 min-h-0 flex flex-col">
 <div className="px-4 pb-2 flex flex-wrap items-center gap-2">
 <p className="text-sm text-muted-foreground">
 Signed in as <span className="font-medium text-foreground">{user.name ?? user.email}</span>
 <Badge variant="secondary" className="ml-2 text-[10px] capitalize">{user.role}</Badge>
 </p>
 <div className="ml-auto flex gap-2">
 <Button size="sm" variant="outline" className="gap-1.5" onClick={() => { setNewNoteColor('amber'); setNewNoteOpen('sticky') }}>
 <StickyNote className="h-3.5 w-3.5" /> Sticky
 </Button>
 <Button size="sm" className="gap-1.5" onClick={() => setNewNoteOpen('note')}>
 <Plus className="h-3.5 w-3.5" /> New note
 </Button>
 </div>
 </div>

 <Tabs value={tab} onValueChange={setTab} className="flex-1 min-h-0 flex flex-col px-4 pb-3 gap-3">
 <TabsList className="w-fit">
 <TabsTrigger value="notes" className="gap-1.5"><NotebookPen className="h-3.5 w-3.5" /> Notes &amp; Stickies</TabsTrigger>
 <TabsTrigger value="places" className="gap-1.5"><MapPin className="h-3.5 w-3.5" /> Saved Places <Badge variant="secondary" className="ml-1 text-[10px]">{places.length}</Badge></TabsTrigger>
 <TabsTrigger value="projects" className="gap-1.5"><FolderKanban className="h-3.5 w-3.5" /> Projects <Badge variant="secondary" className="ml-1 text-[10px]">{projects.length}</Badge></TabsTrigger>
 <TabsTrigger value="links" className="gap-1.5"><Link2 className="h-3.5 w-3.5" /> Public links</TabsTrigger>
 <TabsTrigger value="datasets" className="gap-1.5"><Database className="h-3.5 w-3.5" /> Datasets <Badge variant="secondary" className="ml-1 text-[10px]">{datasetsCount}</Badge></TabsTrigger>
 <TabsTrigger value="team" className="gap-1.5"><Users className="h-3.5 w-3.5" /> Team</TabsTrigger>
 </TabsList>

 {/* NOTES & STICKIES */}
 <TabsContent value="notes" className="flex-1 min-h-0 mt-0">
 <ScrollArea className="h-full pr-2">
 <div className="flex items-center gap-2 pb-3">
 {(['all', 'note', 'sticky'] as const).map((f) => (
 <button
 key={f}
 onClick={() => setFilter(f)}
 className={`text-xs rounded-full border px-3 py-1 transition-colors ${
 filter === f ? 'bg-primary text-primary-foreground border-primary' : 'hover:bg-accent'
 }`}
 >
 {f === 'all' ? 'All' : f === 'note' ? 'Notes' : 'Stickies'}
 </button>
 ))}
 <span className="ml-auto text-xs text-muted-foreground">
 {notes.length} item{notes.length === 1 ? '' : 's'} · autosaves to Supabase Postgres
 </span>
 </div>

 {notesQ.isLoading ? (
 <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
 {[0, 1, 2].map((i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
 </div>
 ) : visibleNotes.length === 0 ? (
 <Card className="border-dashed">
 <CardContent className="py-10 text-center text-sm text-muted-foreground">
 <StickyNote className="h-8 w-8 mx-auto mb-2 text-primary/60" />
 No notes yet. Capture your first thought, a sticky for quick ideas, a note for structured writing.
 </CardContent>
 </Card>
 ) : (
 <div className="space-y-5 pb-6">
 {stickies.length > 0 && (
 <div>
 <p className="text-xs font-medium text-muted-foreground mb-2">STICKY NOTES</p>
 <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
 {stickies.map((n) => (
 <button key={n.id} onClick={() => setEditing(n)} className="text-left">
 <Card className={`h-full border shadow-sm hover:shadow-md transition-shadow ${STICKY_COLORS[n.color]?.card ?? STICKY_COLORS.amber.card}`}>
 <CardContent className="p-3">
 <div className="flex items-start justify-between gap-2">
 <p className="text-sm font-semibold line-clamp-1">{n.title || 'Sticky'}</p>
 {n.pinned && <Pin className="h-3.5 w-3.5 shrink-0" />}
 </div>
 <p className="text-xs mt-1.5 line-clamp-4 whitespace-pre-wrap">{n.body || ':'}</p>
 <p className="text-[10px] mt-2 opacity-70">{format(new Date(n.updatedAt), 'MMM d, HH:mm')}</p>
 </CardContent>
 </Card>
 </button>
 ))}
 </div>
 </div>
 )}
 {longform.length > 0 && (
 <div>
 <p className="text-xs font-medium text-muted-foreground mb-2">NOTES</p>
 <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
 {longform.map((n) => (
 <Card key={n.id} className="hover:shadow-md transition-shadow">
 <CardContent className="p-4">
 <div className="flex items-start justify-between gap-2">
 <button className="text-left flex-1 min-w-0" onClick={() => setEditing(n)}>
 <p className="text-sm font-semibold line-clamp-1">{n.title || 'Untitled note'}</p>
 <p className="text-xs text-muted-foreground mt-1 line-clamp-3 whitespace-pre-wrap">{n.body || ':'}</p>
 <p className="text-[10px] text-muted-foreground mt-2">{format(new Date(n.updatedAt), 'PPpp')}</p>
 </button>
 <div className="flex flex-col gap-1">
 <Button
 variant="ghost" size="icon" className="h-6 w-6"
 aria-label={n.pinned ? 'Unpin note' : 'Pin note'}
 onClick={() => api(`/api/workspace/notes/${n.id}`, { method: 'PATCH', body: JSON.stringify({ pinned: !n.pinned }) }).then(() => invalidate('workspace-notes'))}
 >
 {n.pinned ? <Pin className="h-3.5 w-3.5 text-primary" /> : <PinOff className="h-3.5 w-3.5" />}
 </Button>
 <Button
 variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-destructive"
 aria-label="Delete note"
 onClick={() => setConfirmDelete({ type: 'note', id: n.id, name: n.title || 'this note' })}
 >
 <Trash2 className="h-3.5 w-3.5" />
 </Button>
 </div>
 </div>
 </CardContent>
 </Card>
 ))}
 </div>
 </div>
 )}
 </div>
 )}
 </ScrollArea>
 </TabsContent>

 {/* SAVED PLACES */}
 <TabsContent value="places" className="flex-1 min-h-0 mt-0">
 <ScrollArea className="h-full pr-2">
 <div className="flex items-center gap-2 pb-3">
 <Button
 size="sm" variant="outline" className="gap-1.5"
 onClick={() => {
 clearPendingSavedPlace()
 setPlaceName(''); setPlaceLng(mapCenter.lng.toFixed(5)); setPlaceLat(mapCenter.lat.toFixed(5)); setPlaceNote('')
 setAddPlaceOpen(true)
 }}
 >
 <Plus className="h-3.5 w-3.5" /> Add current map view
 </Button>
 <span className="text-xs text-muted-foreground">
 Map is at {mapCenter.lat.toFixed(3)}, {mapCenter.lng.toFixed(3)} (z{mapCenter.zoom.toFixed(1)})
 </span>
 </div>
 {placesQ.isLoading ? (
 <div className="space-y-2">{[0, 1].map((i) => <Skeleton key={i} className="h-16 rounded-xl" />)}</div>
 ) : places.length === 0 ? (
 <Card className="border-dashed">
 <CardContent className="py-10 text-center text-sm text-muted-foreground">
 <MapPin className="h-8 w-8 mx-auto mb-2 text-primary/60" />
 No saved places yet. In Earth Atlas, click any location and press &ldquo;Save place&rdquo;, or add the current map view above.
 </CardContent>
 </Card>
 ) : (
 <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pb-6">
 {places.map((p) => (
 <Card key={p.id}>
 <CardContent className="p-4">
 <div className="flex items-start justify-between gap-2">
 <div className="min-w-0">
 <p className="text-sm font-semibold truncate">{p.name}</p>
 <p className="text-xs font-mono text-muted-foreground">{p.lat.toFixed(5)}, {p.lng.toFixed(5)} · z{p.zoom}</p>
 {p.note && <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{p.note}</p>}
 <p className="text-[10px] text-muted-foreground mt-1">{format(new Date(p.createdAt), 'PP')}</p>
 </div>
 <div className="flex flex-col gap-1 shrink-0">
 <Button variant="outline" size="sm" className="h-7 gap-1" onClick={() => flyMapTo(p.lng, p.lat, p.zoom)}>
 <Navigation className="h-3 w-3" /> Fly
 </Button>
 <ShareLinkButton
 kind="atlas_view"
 label="Share"
 buildPayload={() => ({ placeId: p.id })}
 />
 <Button
 variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive"
 aria-label={`Delete ${p.name}`}
 onClick={() => setConfirmDelete({ type: 'place', id: p.id, name: p.name })}
 >
 <Trash2 className="h-3.5 w-3.5" />
 </Button>
 </div>
 </div>
 </CardContent>
 </Card>
 ))}
 </div>
 )}
 </ScrollArea>
 </TabsContent>

 {/* PROJECTS */}
 <TabsContent value="projects" className="flex-1 min-h-0 mt-0">
 <ScrollArea className="h-full pr-2">
 <div className="pb-3">
 <Button size="sm" className="gap-1.5" onClick={() => setNewProjectOpen(true)}>
 <Plus className="h-3.5 w-3.5" /> New project
 </Button>
 </div>
 {projectsQ.isLoading ? (
 <div className="grid grid-cols-1 md:grid-cols-2 gap-3">{[0, 1].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
 ) : projects.length === 0 ? (
 <Card className="border-dashed">
 <CardContent className="py-10 text-center text-sm text-muted-foreground">
 <FolderKanban className="h-8 w-8 mx-auto mb-2 text-primary/60" />
 Projects group your notes and (soon) map layers, research runs and academy progress, e.g. &ldquo;Monsoon Fieldwork 2027&rdquo; or &ldquo;Geography Exam Prep&rdquo;.
 </CardContent>
 </Card>
 ) : (
 <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pb-6">
 {projects.map((p) => (
 <Card
 key={p.id}
 role="button"
 tabIndex={0}
 aria-label={`Open project ${p.title}`}
 className="cursor-pointer hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring transition-shadow"
 onClick={() => setOpenProject(p)}
 onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpenProject(p) } }}
 >
 <CardContent className="p-4">
 <div className="flex items-start justify-between gap-2">
 <div className="min-w-0">
 <p className="text-sm font-semibold truncate">{p.title}</p>
 <div className="flex items-center gap-2 mt-1">
 <Badge variant="outline" className="text-[10px] capitalize">{p.kind}</Badge>
 <span className="text-xs text-muted-foreground">{p._count?.notes ?? 0} note{(p._count?.notes ?? 0) === 1 ? '' : 's'}</span>
 {(p._count?.builderSites ?? 0) > 0 && (
 <span className="text-xs text-muted-foreground">· {p._count?.builderSites} builder site{(p._count?.builderSites ?? 0) === 1 ? '' : 's'}</span>
 )}
 </div>
 {typeof p.settings?.description === 'string' && p.settings.description && (
 <p className="text-xs text-muted-foreground mt-1.5 line-clamp-2">{p.settings.description as string}</p>
 )}
 <p className="text-[10px] text-muted-foreground mt-1.5">updated {format(new Date(p.updatedAt), 'PP')}</p>
 </div>
 <Button
 variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0"
 aria-label={`Delete ${p.title}`}
 onClick={(e) => { e.stopPropagation(); setConfirmDelete({ type: 'project', id: p.id, name: p.title }) }}
 >
 <Trash2 className="h-3.5 w-3.5" />
 </Button>
 </div>
 </CardContent>
 </Card>
 ))}
 </div>
 )}
 </ScrollArea>
 </TabsContent>

 {/* V3 PHASE 11: DATASETS (CSV/GeoJSON upload, Atlas layers, GIS LAB inputs) */}
 <TabsContent value="datasets" className="flex-1 min-h-0 mt-0">
 <ScrollArea className="h-full pr-2">
 <WorkspaceDatasets />
 </ScrollArea>
 </TabsContent>

 {/* PUBLIC SHARE LINKS (V3 Phase 8) */}
 <TabsContent value="links" className="flex-1 min-h-0 mt-0">
 <ScrollArea className="h-full pr-2">
 <div className="pb-3 flex flex-wrap items-center gap-2">
 <p className="text-xs text-muted-foreground">
 Every public link you have shared: certificates, saved views, screenings, briefs and dossiers.
 Revoking a link makes it stop resolving immediately.
 </p>
 <a href="/gallery" target="_blank" rel="noreferrer" className="ml-auto text-xs underline underline-offset-2 text-primary">
 Open the public gallery
 </a>
 </div>
 {sharesQ.isLoading ? (
 <div className="space-y-2">{[0, 1].map((i) => <Skeleton key={i} className="h-14 rounded-xl" />)}</div>
 ) : (sharesQ.data?.shares ?? []).length === 0 ? (
 <Card className="border-dashed">
 <CardContent className="py-10 text-center text-sm text-muted-foreground">
 <Link2 className="h-8 w-8 mx-auto mb-2 text-primary/60" />
 No public links yet. Press &ldquo;Share public link&rdquo; on a certificate, saved place, Builder screening, Place Brief or industry dossier.
 </CardContent>
 </Card>
 ) : (
 <div className="space-y-2 pb-6">
 {(sharesQ.data?.shares ?? []).map((sh) => (
 <div key={sh.id} className="flex items-center gap-2 rounded-lg border p-2.5">
 <div className="min-w-0 flex-1">
 <p className="text-sm font-medium truncate">{sh.title}</p>
 <p className="text-[11px] text-muted-foreground font-mono truncate">/s/{sh.token} &middot; updated {format(new Date(sh.updatedAt), 'PP')}</p>
 </div>
 <Badge variant={sh.approved ? 'default' : 'outline'} className="shrink-0 text-[10px]">
 {sh.approved ? 'In gallery' : 'Not listed'}
 </Badge>
 <Button
 variant="outline" size="sm" className="h-7 gap-1 shrink-0"
 onClick={() => void navigator.clipboard?.writeText(`${window.location.origin}/s/${sh.token}`).catch(() => {})}
 aria-label={`Copy link for ${sh.title}`}
 >
 <Copy className="h-3 w-3" /> Copy
 </Button>
 <Button
 variant="ghost" size="sm" className="h-7 gap-1 shrink-0 text-destructive hover:text-destructive"
 onClick={() => revokeShare.mutate(sh.token)}
 aria-label={`Revoke link for ${sh.title}`}
 >
 <Trash2 className="h-3 w-3" /> Revoke
 </Button>
 </div>
 ))}
 </div>
 )}
 </ScrollArea>
 </TabsContent>

 {/* TEAM: V3 Phase 10 collaboration lite */}
 <TabsContent value="team" className="flex-1 min-h-0 mt-0">
 <ScrollArea className="h-full pr-2">
  <div className="pb-3">
   <CollabPanel />
  </div>
 </ScrollArea>
 </TabsContent>
 </Tabs>
 <Dialog open={!!openProject} onOpenChange={(v) => { if (!v) setOpenProject(null) }}>
 <DialogContent className="sm:max-w-lg">
 <DialogHeader>
 <DialogTitle className="flex items-center gap-2">
 <FolderKanban className="h-4 w-4 text-primary" /> {openProject?.title}
 </DialogTitle>
 <DialogDescription className="flex items-center gap-2">
 <Badge variant="outline" className="text-[10px] capitalize">{openProject?.kind}</Badge>
 {openProject && <span>updated {format(new Date(openProject.updatedAt), 'PP')}</span>}
 </DialogDescription>
 </DialogHeader>
 {typeof openProject?.settings?.description === 'string' && openProject?.settings.description && (
 <p className="text-sm text-muted-foreground -mt-1">{openProject.settings.description as string}</p>
 )}
 <Separator />
 <ScrollArea className="max-h-56 overflow-y-auto scroll-slim">
 {projectNotesQ.isLoading ? (
 <div className="flex items-center justify-center py-6"><Loader2 className="h-4 w-4 animate-spin text-primary" /></div>
 ) : (projectNotesQ.data?.notes ?? []).length === 0 ? (
 <p className="text-sm text-muted-foreground text-center py-4">
 No notes in this project yet. Add one below, notes you create here stay linked to this project.
 </p>
 ) : (
 <div className="space-y-2 pr-2">
 {(projectNotesQ.data?.notes ?? []).map((n) => (
 <div key={n.id} className="flex items-start gap-2 rounded-lg border p-2.5">
 <div className="min-w-0 flex-1">
 <p className="text-sm font-medium truncate flex items-center gap-1.5">
 {n.kind === 'sticky' && <StickyNote className="h-3.5 w-3.5 shrink-0" />}
 {n.pinned && <Pin className="h-3 w-3 shrink-0 text-primary" />}
 {n.title || (n.kind === 'sticky' ? 'Sticky' : 'Note')}
 </p>
 <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{n.body || 'Empty body'}</p>
 <p className="text-[10px] text-muted-foreground mt-1">updated {format(new Date(n.updatedAt), 'PPp')}</p>
 </div>
 <Button
 variant="outline" size="sm" className="h-7 gap-1 shrink-0"
 onClick={() => { setOpenProject(null); setTab('notes'); setEditing(n) }}
 >
 Open note
 </Button>
 </div>
 ))}
 </div>
 )}
 </ScrollArea>
 <div className="space-y-2">
 <p className="text-xs font-medium text-muted-foreground">ADD A NOTE TO THIS PROJECT</p>
 <Input
 value={projNoteTitle}
 onChange={(e) => setProjNoteTitle(e.target.value)}
 placeholder="Note title (optional)"
 aria-label="Project note title"
 />
 <Textarea
 value={projNoteBody}
 onChange={(e) => setProjNoteBody(e.target.value)}
 placeholder="Start writing…"
 aria-label="Project note body"
 rows={3}
 />
 <Button
 size="sm"
 className="gap-1.5"
 disabled={createNote.isPending || !projNoteBody.trim() || !openProject}
 onClick={() => openProject && createNote.mutate({ kind: 'note', projectId: openProject.id, title: projNoteTitle, body: projNoteBody })}
 >
 {createNote.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Add note
 </Button>
 </div>
 </DialogContent>
 </Dialog>

 {/* new note / sticky dialog */}
 <Dialog open={newNoteOpen !== false} onOpenChange={(v) => { if (!v) setNewNoteOpen(false) }}>
 <DialogContent className="sm:max-w-lg">
 <DialogHeader>
 <DialogTitle>{newNoteOpen === 'sticky' ? 'New sticky note' : 'New note'}</DialogTitle>
 <DialogDescription>
 {newNoteOpen === 'sticky' ? 'A quick colored card on your board.' : 'Longer writing, saved as you type.'}
 </DialogDescription>
 </DialogHeader>
 <div className="space-y-3">
 <Input value={newNoteTitle} onChange={(e) => setNewNoteTitle(e.target.value)} placeholder="Title" maxLength={140} />
 <Textarea value={newNoteBody} onChange={(e) => setNewNoteBody(e.target.value)} rows={newNoteOpen === 'sticky' ? 4 : 8} placeholder="Start writing…" />
 <div className="flex items-center gap-1.5">
 {Object.keys(STICKY_COLORS).map((c) => (
 <button
 key={c} aria-label={`Color ${c}`}
 onClick={() => setNewNoteColor(c)}
 className={`h-6 w-6 rounded-full ${STICKY_COLORS[c].dot} ${newNoteColor === c ? 'ring-2 ring-offset-2 ring-foreground' : ''}`}
 />
 ))}
 </div>
 </div>
 <DialogFooter>
 <Button variant="outline" onClick={() => setNewNoteOpen(false)}>Cancel</Button>
 <Button onClick={() => newNoteOpen && createNote.mutate({ kind: newNoteOpen })} disabled={createNote.isPending || !newNoteBody.trim()}>
 {createNote.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Create
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>

 {/* add place dialog */}
 <Dialog
 open={placeDialogOpen}
 onOpenChange={(v) => { if (!v) { clearPendingSavedPlace(); setAddPlaceOpen(false) } }}
 >
 <DialogContent className="sm:max-w-md">
 <DialogHeader>
 <DialogTitle className="flex items-center gap-2"><MapPin className="h-4 w-4 text-primary" /> Save place</DialogTitle>
 <DialogDescription>Coordinates are stored exactly, this is a GIS platform, not a phone book.</DialogDescription>
 </DialogHeader>
 <div className="space-y-3">
 <div className="space-y-1.5">
 <Label htmlFor="pl-name">Name</Label>
 <Input id="pl-name" value={effName} onChange={(e) => { detachPending(); setPlaceName(e.target.value) }} placeholder="e.g. Field site: Clifton beach" maxLength={140} />
 </div>
 <div className="grid grid-cols-2 gap-3">
 <div className="space-y-1.5">
 <Label htmlFor="pl-lat">Latitude</Label>
 <Input id="pl-lat" value={effLat} onChange={(e) => { detachPending(); setPlaceLat(e.target.value) }} inputMode="decimal" placeholder="-90 … 90" />
 </div>
 <div className="space-y-1.5">
 <Label htmlFor="pl-lng">Longitude</Label>
 <Input id="pl-lng" value={effLng} onChange={(e) => { detachPending(); setPlaceLng(e.target.value) }} inputMode="decimal" placeholder="-180 … 180" />
 </div>
 </div>
 <Button
 variant="outline" size="sm" className="w-full gap-1.5"
 onClick={() => {
 detachPending()
 setPlaceLng(mapCenter.lng.toFixed(5)); setPlaceLat(mapCenter.lat.toFixed(5))
 }}
 >
 <Crosshair className="h-3.5 w-3.5" /> Use current map view ({mapCenter.lat.toFixed(4)}, {mapCenter.lng.toFixed(4)})
 </Button>
 <div className="space-y-1.5">
 <Label htmlFor="pl-note">Note (optional)</Label>
 <Textarea id="pl-note" value={effNote} onChange={(e) => { detachPending(); setPlaceNote(e.target.value) }} rows={2} maxLength={2000} />
 </div>
 </div>
 <DialogFooter>
 <Button variant="outline" onClick={() => { clearPendingSavedPlace(); setAddPlaceOpen(false) }}>Cancel</Button>
 <Button
 disabled={createPlace.isPending || !effName.trim()}
 onClick={() => {
 const lat = Number(effLat), lng = Number(effLng)
 if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
 toast({ title: 'Invalid coordinates', description: 'Latitude −90…90, longitude −180…180.', variant: 'destructive' })
 return
 }
 createPlace.mutate({ name: effName.trim(), lng, lat, note: effNote || null })
 }}
 >
 {createPlace.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Save place
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>

 {/* new project dialog */}
 <Dialog open={newProjectOpen} onOpenChange={setNewProjectOpen}>
 <DialogContent className="sm:max-w-md">
 <DialogHeader>
 <DialogTitle>New project</DialogTitle>
 <DialogDescription>A container for notes, places and (in later phases) research runs and map layers.</DialogDescription>
 </DialogHeader>
 <div className="space-y-3">
 <div className="space-y-1.5">
 <Label htmlFor="pr-title">Title</Label>
 <Input id="pr-title" value={projectTitle} onChange={(e) => setProjectTitle(e.target.value)} maxLength={140} placeholder="e.g. Indus Delta fieldwork" />
 </div>
 <div className="space-y-1.5">
 <Label>Kind</Label>
 <Select value={projectKind} onValueChange={setProjectKind}>
 <SelectTrigger><SelectValue /></SelectTrigger>
 <SelectContent>
 <SelectItem value="atlas">Atlas exploration</SelectItem>
 <SelectItem value="research">Research</SelectItem>
 <SelectItem value="builder">Planning / Builder</SelectItem>
 <SelectItem value="academy">Academy coursework</SelectItem>
 </SelectContent>
 </Select>
 </div>
 <div className="space-y-1.5">
 <Label htmlFor="pr-desc">Description (optional)</Label>
 <Textarea id="pr-desc" value={projectDesc} onChange={(e) => setProjectDesc(e.target.value)} rows={3} maxLength={2000} />
 </div>
 </div>
 <DialogFooter>
 <Button variant="outline" onClick={() => setNewProjectOpen(false)}>Cancel</Button>
 <Button onClick={() => createProject.mutate()} disabled={createProject.isPending || !projectTitle.trim()}>
 {createProject.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Create project
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>

 {/* note editor */}
 {editing && <NoteEditor note={editing} onClose={() => setEditing(null)} />}

 {/* delete confirmation */}
 <AlertDialog open={!!confirmDelete} onOpenChange={(v) => { if (!v) setConfirmDelete(null) }}>
 <AlertDialogContent>
 <AlertDialogHeader>
 <AlertDialogTitle>Delete {confirmDelete?.name}?</AlertDialogTitle>
 <AlertDialogDescription>
 This permanently removes it from your workspace. This cannot be undone.
 </AlertDialogDescription>
 </AlertDialogHeader>
 <AlertDialogFooter>
 <AlertDialogCancel>Keep it</AlertDialogCancel>
 <AlertDialogAction
 className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
 onClick={() => confirmDelete && doDelete.mutate({ type: confirmDelete.type, id: confirmDelete.id })}
 >
 {doDelete.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Delete
 </AlertDialogAction>
 </AlertDialogFooter>
 </AlertDialogContent>
 </AlertDialog>

 <Separator className="opacity-0" />
 {/* auth dialog lives in the header (AuthMenu) */}
 </div>
 )
}
