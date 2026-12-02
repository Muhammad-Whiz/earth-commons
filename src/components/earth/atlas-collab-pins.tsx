'use client'

/**
 * V3 Phase 10: collaboration map pins on the Atlas.
 *
 * UI pieces: the project-pins popover control, the pin title dialog shown
 * after a drop-mode click, and the pin thread dialog (comments + resolve).
 * Data is DB-backed via /api/collab; the atlas view keeps this panel honest
 * with 5 s polling while a project is selected (near-live, no websocket on
 * this surface, stated in the UI).
 */

import { useEffect, useRef, useState } from 'react'
import { format } from 'date-fns'
import {
 Loader2, MapPin, MessageSquare, Send, Check, CircleDot, Trash2, WifiOff,
 Crosshair, Users,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
 Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
 Popover, PopoverContent, PopoverTrigger,
} from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { toast } from '@/hooks/use-toast'

export interface CollabPin {
 id: string
 lng: number
 lat: number
 title: string
 status: string
 creatorName: string
 createdAt: string
 commentCount: number
 comments: {
  id: string
  authorName: string
  authorId: string | null
  body: string
  createdAt: string
 }[]
}

export interface CollabProjectLite {
 id: string
 title: string
}

// ---------------------------------------------------------------- popover control

export function AtlasPinsControl({
 projects,
 selectedId,
 onSelect,
 pinCount,
 onDropPin,
}: {
 projects: CollabProjectLite[]
 selectedId: string | null
 onSelect: (id: string | null) => void
 pinCount: number
 onDropPin: () => void
}) {
 const [open, setOpen] = useState(false)

 return (
  <Popover open={open} onOpenChange={setOpen}>
   <PopoverTrigger asChild>
    <Button
     variant="outline"
     className="relative h-11 w-11 rounded-xl border bg-card/90 shadow-md backdrop-blur"
     aria-label="Project pins"
    >
     <MapPin className={`h-4 w-4 ${selectedId ? 'text-amber-600' : ''}`} />
     {selectedId && pinCount > 0 && (
      <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-600 px-1 text-[9px] font-semibold text-white">
       {pinCount}
      </span>
     )}
    </Button>
   </PopoverTrigger>
   <PopoverContent side="left" className="w-72 space-y-2.5">
    <div className="space-y-1">
     <p className="text-sm font-medium">Project pins</p>
     <p className="text-[11px] text-muted-foreground">
      Shared pins from a collab project, visible to every member. Pick a project, click a pin to open
      its thread; drop new pins from the Team panel or here.
     </p>
    </div>
    <Select
     value={selectedId ?? 'none'}
     onValueChange={(v) => onSelect(v === 'none' ? null : v)}
    >
     <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
     <SelectContent>
      <SelectItem value="none" className="text-xs">No project pins</SelectItem>
      {projects.map((p) => (
       <SelectItem key={p.id} value={p.id} className="text-xs">{p.title}</SelectItem>
      ))}
     </SelectContent>
    </Select>
    {selectedId && (
     <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
      <WifiOff className="h-3 w-3" /> near-live, pins poll every 5 s
     </div>
    )}
    {selectedId && (
     <Button size="sm" className="h-7 w-full gap-1" onClick={() => { setOpen(false); onDropPin() }}>
      <Crosshair className="h-3 w-3" /> Drop a pin on the map
     </Button>
    )}
    {!selectedId && (
     <p className="text-[11px] text-muted-foreground">
      <Users className="mr-1 inline h-3 w-3" />
      Projects you own or joined appear here (see Workspace, Team tab).
     </p>
    )}
   </PopoverContent>
  </Popover>
 )
}

// ---------------------------------------------------------------- drop-pin title dialog

export function PinTitleDialog({
 lng,
 lat,
 projectId,
 projects,
 onCreated,
 onCancel,
}: {
 lng: number
 lat: number
 projectId: string
 projects: CollabProjectLite[]
 onCreated: () => void
 onCancel: () => void
}) {
 const [title, setTitle] = useState('')
 const [busy, setBusy] = useState(false)
 const projectTitle = projects.find((p) => p.id === projectId)?.title ?? 'the selected project'

 const submit = async () => {
  if (!title.trim()) return
  setBusy(true)
  try {
   const res = await fetch(`/api/collab/projects/${projectId}/annotations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lng, lat, title: title.trim() }),
   })
   const data = await res.json()
   if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
   toast({ description: 'Pin dropped; every member sees it' })
   onCreated()
  } catch (e) {
   toast({ description: e instanceof Error ? e.message : 'Pin failed', variant: 'destructive' })
   onCancel()
  } finally {
   setBusy(false)
  }
 }

 return (
  <Dialog open onOpenChange={(v) => !v && onCancel()}>
   <DialogContent className="sm:max-w-sm">
    <DialogHeader>
     <DialogTitle className="flex items-center gap-1.5">
      <MapPin className="h-4 w-4 text-amber-600" /> Drop a project pin
     </DialogTitle>
     <DialogDescription className="text-xs">
      {lat.toFixed(4)}, {lng.toFixed(4)} into {projectTitle}. Members see the pin and can discuss it.
     </DialogDescription>
    </DialogHeader>
    <Input
     autoFocus
     value={title}
     onChange={(e) => setTitle(e.target.value)}
     placeholder="Pin title, e.g. Inspect this shoreline"
     maxLength={120}
     onKeyDown={(e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
       e.preventDefault()
       submit()
      }
     }}
    />
    <DialogFooter>
     <Button variant="outline" size="sm" onClick={onCancel}>Cancel</Button>
     <Button size="sm" onClick={submit} disabled={!title.trim() || busy}>
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Crosshair className="h-3.5 w-3.5" />}
      Drop pin
     </Button>
    </DialogFooter>
   </DialogContent>
  </Dialog>
 )
}

// ---------------------------------------------------------------- thread dialog

export function PinThreadDialog({
 pinId,
 projectId,
 projects,
 onClose,
 onChanged,
}: {
 pinId: string
 projectId: string
 projects: CollabProjectLite[]
 onClose: () => void
 onChanged: () => void
}) {
 const [pin, setPin] = useState<CollabPin | null>(null)
 const [loading, setLoading] = useState(true)
 const [comment, setComment] = useState('')
 const [busy, setBusy] = useState(false)
 const commentsRef = useRef<HTMLDivElement | null>(null)

 const fetchPin = async () => {
  try {
   const res = await fetch(`/api/collab/projects/${projectId}/annotations`)
   if (!res.ok) throw new Error(`HTTP ${res.status}`)
   const data = (await res.json()) as { annotations: CollabPin[] }
   setPin(data.annotations.find((a) => a.id === pinId) ?? null)
  } catch {
   // keep the last state; the 5 s poll will retry
  } finally {
   setLoading(false)
  }
 }

 useEffect(() => {
  void fetchPin()
  // thread stays near-live while open: same 5 s honesty as the atlas layer
  const t = setInterval(() => void fetchPin(), 5000)
  return () => clearInterval(t)
 }, [pinId, projectId])

 useEffect(() => {
  if (commentsRef.current) {
   commentsRef.current.scrollTop = commentsRef.current.scrollHeight
  }
 }, [pin?.comments.length])

 const addComment = async () => {
  if (!comment.trim()) return
  setBusy(true)
  try {
   const res = await fetch(`/api/collab/annotations/${pinId}/comments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: comment.trim() }),
   })
   const data = await res.json()
   if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
   setComment('')
   await fetchPin()
   onChanged()
  } catch (e) {
   toast({ description: e instanceof Error ? e.message : 'Comment failed', variant: 'destructive' })
  } finally {
   setBusy(false)
  }
 }

 const setStatus = async (status: 'open' | 'resolved') => {
  try {
   const res = await fetch(`/api/collab/annotations/${pinId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
   })
   if (!res.ok) throw new Error(`HTTP ${res.status}`)
   await fetchPin()
   onChanged()
  } catch (e) {
   toast({ description: e instanceof Error ? e.message : 'Failed', variant: 'destructive' })
  }
 }

 const removePin = async () => {
  try {
   const res = await fetch(`/api/collab/annotations/${pinId}`, { method: 'DELETE' })
   if (!res.ok) throw new Error(`HTTP ${res.status}`)
   toast({ description: 'Pin deleted' })
   onChanged()
   onClose()
  } catch (e) {
   toast({ description: e instanceof Error ? e.message : 'Failed', variant: 'destructive' })
  }
 }

 return (
  <Dialog open onOpenChange={(v) => !v && onClose()}>
   <DialogContent className="sm:max-w-md">
    <DialogHeader>
     <DialogTitle className="flex items-center gap-1.5">
      <MapPin className={`h-4 w-4 ${pin?.status === 'resolved' ? 'text-emerald-600' : 'text-amber-600'}`} />
      {pin?.title ?? 'Project pin'}
      {pin && pin.status === 'resolved' ? (
       <Badge variant="outline" className="border-emerald-600/40 text-emerald-700 dark:text-emerald-400">resolved</Badge>
      ) : pin ? (
       <Badge variant="outline" className="border-amber-500/40 text-amber-700 dark:text-amber-400">open</Badge>
      ) : null}
     </DialogTitle>
     <DialogDescription className="text-xs">
      {pin
       ? `${pin.creatorName} | ${pin.lat.toFixed(4)}, ${pin.lng.toFixed(4)} | ${format(new Date(pin.createdAt), 'MMM d, HH:mm')}`
       : projects.find((p) => p.id === projectId)?.title ?? 'Shared project'}
     </DialogDescription>
    </DialogHeader>

    {loading ? (
     <div className="flex justify-center py-6"><Loader2 className="h-4 w-4 animate-spin" /></div>
    ) : !pin ? (
     <p className="py-6 text-center text-sm text-muted-foreground">
      This pin was deleted by a member. Close and the map will refresh.
     </p>
    ) : (
     <div className="space-y-2">
      <div ref={commentsRef} className="scroll-slim max-h-56 space-y-1.5 overflow-y-auto pr-1">
       {pin.comments.length === 0 ? (
        <p className="py-3 text-center text-[11px] text-muted-foreground">No comments yet. Start the thread.</p>
       ) : (
        pin.comments.map((c) => (
         <div key={c.id} className="rounded-md bg-muted/40 p-2 text-xs">
          <p className="font-medium">{c.authorName}</p>
          <p className="whitespace-pre-wrap">{c.body}</p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">{format(new Date(c.createdAt), 'MMM d, HH:mm')}</p>
         </div>
        ))
       )}
      </div>
      <div className="flex gap-1.5">
       <Input
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="Add to the thread..."
        className="h-8 text-xs"
        maxLength={500}
        onKeyDown={(e) => {
         if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault()
          addComment()
         }
        }}
       />
       <Button size="sm" className="h-8" onClick={addComment} disabled={busy || !comment.trim()} aria-label="Send comment">
        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
       </Button>
      </div>
      <p className="flex items-center gap-1 text-[10px] text-muted-foreground">
       <MessageSquare className="h-3 w-3" /> near-live, thread polls every 5 s
      </p>
     </div>
    )}

    {pin && (
     <DialogFooter className="flex-row items-center justify-between gap-2 sm:justify-between">
      <div className="flex gap-1.5">
       {pin.status === 'open' ? (
        <Button variant="outline" size="sm" className="h-8 gap-1" onClick={() => setStatus('resolved')}>
         <Check className="h-3.5 w-3.5" /> Resolve
        </Button>
       ) : (
        <Button variant="outline" size="sm" className="h-8 gap-1" onClick={() => setStatus('open')}>
         <CircleDot className="h-3.5 w-3.5" /> Reopen
        </Button>
       )}
      </div>
      <Button variant="ghost" size="sm" className="h-8 gap-1 text-destructive" onClick={removePin}>
       <Trash2 className="h-3.5 w-3.5" /> Delete
      </Button>
     </DialogFooter>
    )}
   </DialogContent>
  </Dialog>
 )
}
