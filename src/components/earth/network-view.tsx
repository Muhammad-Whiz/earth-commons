'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { io, type Socket } from 'socket.io-client'
import { useSession } from 'next-auth/react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import {
 Users, RefreshCw, FolderOpen, Trophy, Megaphone, CheckCircle2,
 ShieldAlert, ArrowRight, Loader2, Globe2, UserCircle2, Copy,
 MessageSquare, Send, Wifi, WifiOff,
} from 'lucide-react'
import { useUI, type DeptId } from '@/lib/store'
import { toast } from '@/hooks/use-toast'
import { copyText } from '@/lib/clipboard'

interface Activity {
 id: string
 type: string
 message: string
 createdAt: string
 user?: { name?: string | null; username?: string | null } | null
}

interface PublicProject {
 id: string
 title: string
 kind: string
 summary?: string | null
 publishedAt?: string | null
 owner?: { name?: string | null; username?: string | null; role?: string | null } | null
}

interface ProjectDetail {
 id: string
 title: string
 kind: string
 summary?: string | null
 publishedAt?: string | null
 createdAt?: string | null
 owner?: { name?: string | null; username?: string | null; role?: string | null } | null
 builderSites: Array<{ name: string; areaKm2: number; perimeterKm: number; bufferKm: number; createdAt: string }>
}

interface ProjectDetailResponse {
 project: ProjectDetail
 privacyNote: string
}

interface Challenge {
 id: string
 slug: string
 title: string
 description: string
 dept: string
 difficulty: string
}

interface MyProject {
 id: string
 title: string
 kind: string
 isPublic: boolean
 summary?: string | null
 updatedAt: string
}

const DEPT_LABELS: Record<string, string> = {
 atlas: 'Earth Atlas',
 workspace: 'My Workspace',
 intelligence: 'Earth Intelligence',
 academy: 'Earth Academy',
 research: 'Earth Research',
 globe3d: 'Earth 3D',
 timemachine: 'Earth Time Machine',
 builder: 'Earth Builder',
 futures: 'Earth Futures',
 network: 'Earth Network',
 coverage: 'Build Status',
}

// ---------- Earth Network Live chat (Phase 2) ----------

interface ChatMsg {
 id: string
 name: string
 content: string
 createdAt: string
 system?: boolean
 userId?: string | null
}

type ChatStatus = 'connecting' | 'live' | 'near-live'

const CHAT_NAME_KEY = 'ec-chat-name'
const CHAT_MAX = 500

function sanitizeChatText(text: string): string {
  
 return text.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()
}

/**
 * Database-backed live chat. History lives in ChatMessage via
 * /api/network/chat; instant fanout + presence run over socket.io when the
 * chat mini-service is reachable, otherwise the panel degrades to 5 s
 * database polling and says so. Both transports dedupe by message id.
 */
function LiveChatPanel() {
 const { status: authStatus, data: sessionData } = useSession()
 const [messages, setMessages] = useState<ChatMsg[]>([])
 const [status, setStatus] = useState<ChatStatus>('connecting')
 const [online, setOnline] = useState<number | null>(null)
 const [draft, setDraft] = useState('')
 const [sending, setSending] = useState(false)
 const [error, setError] = useState<string | null>(null)
 const [guestName, setGuestName] = useState<string>(() => {
  try { return localStorage.getItem(CHAT_NAME_KEY) ?? '' } catch { return '' }
 })

 const sessionName = authStatus === 'authenticated' ? (sessionData?.user?.name ?? 'Member') : null
 const effectiveName = sessionName ?? guestName

 const socketRef = useRef<Socket | null>(null)
 const seenRef = useRef<Set<string>>(new Set())
 const mineRef = useRef<Set<string>>(new Set())
 const nameRef = useRef(effectiveName)
 const lastJoinRef = useRef<string | null>(null)
 const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
 const listRef = useRef<HTMLDivElement | null>(null)
 const lastHbRef = useRef(0)
 const statusRef = useRef<ChatStatus>('connecting')

 useEffect(() => { nameRef.current = effectiveName }, [effectiveName])
 useEffect(() => { statusRef.current = status }, [status])

 const merge = useCallback((incoming: ChatMsg[]) => {
  setMessages((prev) => {
   const next = prev.slice()
   for (const m of incoming) {
    if (!m.id || seenRef.current.has(m.id)) continue
    seenRef.current.add(m.id)
    next.push(m)
   }
   next.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
   return next.slice(-200)
  })
 }, [])

 const startPolling = useCallback(() => {
  if (pollRef.current) return
  pollRef.current = setInterval(() => {
   void (async () => {
    try {
     const r = await fetch('/api/network/chat?limit=30')
     if (r.ok) merge(((await r.json()) as { messages: ChatMsg[] }).messages)
    } catch { /* next tick retries */ }
   })()
  }, 5000)
 }, [merge])

 const stopPolling = useCallback(() => {
  if (pollRef.current) {
   clearInterval(pollRef.current)
   pollRef.current = null
  }
 }, [])

 // initial history from the database (the source of truth)
 useEffect(() => {
  let alive = true
  void (async () => {
   try {
    const r = await fetch('/api/network/chat?limit=60')
    if (!r.ok) return
    const d = (await r.json()) as { messages: ChatMsg[] }
    if (alive) merge(d.messages)
   } catch { /* history stays empty, honest */ }
  })()
  return () => { alive = false }
 }, [merge])

 // socket fanout + presence; connect/disconnect with the panel lifecycle
 useEffect(() => {
  const socket = io('/?XTransformPort=3003', {
   transports: ['websocket', 'polling'],
   reconnection: true,
   reconnectionAttempts: Infinity,
   reconnectionDelay: 1500,
   reconnectionDelayMax: 30000,
   timeout: 8000,
  })
  socketRef.current = socket

  socket.on('connect', () => {
   setStatus('live')
   stopPolling()
   lastHbRef.current = Date.now()
   if (nameRef.current) {
    socket.emit('join', { name: nameRef.current })
    lastJoinRef.current = nameRef.current
   }
  })
  socket.on('disconnect', () => {
   setStatus('near-live')
   lastJoinRef.current = null
   startPolling()
  })
  socket.on('connect_error', () => {
   setStatus('near-live')
   startPolling()
  })
  socket.on('chat', (m: ChatMsg) => merge([m]))
  socket.on('presence', (p: { online: number }) => setOnline(p.online))
  socket.on('hb', () => { lastHbRef.current = Date.now() })
  socket.on('chat-error', (d: { error?: string }) => setError(d?.error ?? 'The chat service rejected the message.'))
  socket.on('join-error', (d: { error?: string }) => setError(d?.error ?? 'Join failed.'))

  return () => {
   socket.disconnect()
   socketRef.current = null
   stopPolling()
  }
 }, [merge, startPolling, stopPolling])

 // Liveness watchdog: the realtime service emits a heartbeat every 20 s. If a
 // socket claims to be live but heartbeats stopped (half-open proxy socket,
 // background-tab throttling), force a disconnect so the honest near-live
 // state and the infinite-backoff reconnect take over instead of silently
 // swallowing messages.
 useEffect(() => {
  const watchdog = setInterval(() => {
   if (statusRef.current === 'live' && lastHbRef.current > 0 && Date.now() - lastHbRef.current > 70_000) {
    socketRef.current?.disconnect()
   }
  }, 10_000)
  return () => clearInterval(watchdog)
 }, [])

 // re-join when the display name changes while connected
 useEffect(() => {
  if (effectiveName && socketRef.current?.connected && lastJoinRef.current !== effectiveName) {
   socketRef.current.emit('join', { name: effectiveName })
   lastJoinRef.current = effectiveName
  }
 }, [effectiveName, status])

 // keep the newest message in view
 useEffect(() => {
  const el = listRef.current
  if (el) el.scrollTop = el.scrollHeight
 }, [messages.length, status])

 const myUserId = sessionData?.user?.id
 const isMine = (m: ChatMsg) => (myUserId ? m.userId === myUserId : mineRef.current.has(m.id))

 const send = async () => {
  const content = sanitizeChatText(draft).slice(0, CHAT_MAX)
  if (!content || sending || !effectiveName) return
  setError(null)
  setSending(true)
  try {
   const r = await fetch('/api/network/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: sessionName ? undefined : effectiveName, content }),
   })
   const d = (await r.json().catch(() => ({}))) as { message?: ChatMsg; error?: string }
   if (!r.ok || !d.message) {
    setError(d.error ?? 'Could not send the message.')
    return
   }
   mineRef.current.add(d.message.id)
   merge([d.message])
   if (socketRef.current?.connected) {
    socketRef.current.emit('chat', {
     id: d.message.id,
     name: d.message.name,
     content: d.message.content,
     createdAt: d.message.createdAt,
    })
   }
   setDraft('')
   if (!sessionName) {
    try { localStorage.setItem(CHAT_NAME_KEY, effectiveName) } catch { /* storage unavailable */ }
   }
  } finally {
   setSending(false)
  }
 }

 const canSend = effectiveName.length > 0 && !sending && status !== 'connecting'

 return (
  <Card>
   <CardHeader className="pb-2">
    <CardTitle className="text-sm flex items-center gap-2 flex-wrap">
     <MessageSquare className="h-4 w-4 text-primary" /> Live room
     {status === 'connecting' && (
      <Badge variant="outline" className="text-[10px] px-1.5 py-0">
       <Loader2 className="h-3 w-3 animate-spin mr-1" /> connecting
      </Badge>
     )}
     {status === 'live' && (
      <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
       <Wifi className="h-3 w-3 mr-1" /> realtime{online !== null ? ` · ${online} online` : ''}
      </Badge>
     )}
     {status === 'near-live' && (
      <Badge variant="outline" className="text-[10px] px-1.5 py-0 text-amber-700 dark:text-amber-400">
       <WifiOff className="h-3 w-3 mr-1" /> near-live, polling every 5 s
      </Badge>
     )}
    </CardTitle>
   </CardHeader>
   <CardContent className="space-y-3">
    <div
     ref={listRef}
     role="log"
     aria-live="polite"
     aria-label="Earth Network live chat messages"
     className="max-h-96 overflow-y-auto scroll-slim rounded-md border p-3 space-y-2 text-xs"
    >
     {messages.length === 0 && (
      <p className="text-muted-foreground text-center py-6">No messages yet, say hello to the network.</p>
     )}
     {messages.map((m) =>
      m.system ? (
       <p key={m.id} className="text-center text-[10px] italic text-muted-foreground">{m.content}</p>
      ) : (
       <div
        key={m.id}
        className={`rounded-md px-2.5 py-1.5 max-w-[85%] ${isMine(m) ? 'ml-auto bg-primary/10' : 'bg-muted/40'}`}
       >
        <p className="font-medium text-[11px]">
         {m.name}
         <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">
          {new Date(m.createdAt).toLocaleTimeString()}
         </span>
        </p>
        <p className="whitespace-pre-wrap break-words">{m.content}</p>
       </div>
      ),
     )}
    </div>

    {authStatus !== 'authenticated' && (
     effectiveName ? (
      <p className="text-[11px] text-muted-foreground">
       Chatting as <span className="font-medium">{guestName}</span> (guest)
       <Button variant="ghost" size="sm" className="ml-2 h-5 px-1.5 text-[10px]" onClick={() => setGuestName('')}>
        Change
       </Button>
      </p>
     ) : (
      <Input
       value={guestName}
       onChange={(e) => setGuestName(e.target.value.slice(0, 24))}
       placeholder="Pick a display name to join (guests, 1-24 characters)"
       aria-label="Display name for guest chat"
       className="h-8 text-xs"
      />
     )
    )}

    <div className="flex gap-2">
     <Input
      value={draft}
      onChange={(e) => setDraft(e.target.value.slice(0, CHAT_MAX))}
      onKeyDown={(e) => {
       if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        void send()
       }
      }}
      placeholder={effectiveName ? 'Share a finding, question, or milestone' : 'Pick a display name first'}
      disabled={authStatus === 'loading'}
      aria-label="Chat message"
      maxLength={CHAT_MAX}
      className="h-9 flex-1"
     />
     <Button size="sm" onClick={() => void send()} disabled={!canSend} aria-label="Send chat message">
      {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
      Send
     </Button>
    </div>
    {draft.length > 0 && <p className="text-[10px] text-muted-foreground text-right">{draft.length}/{CHAT_MAX}</p>}
    {error && <p className="text-xs text-destructive" role="alert">{error}</p>}

    <p className="text-[10px] text-muted-foreground">
     History is stored in the database. Messages fan out instantly over socket.io where the realtime
     service is deployed; if it is unreachable this panel polls the database every 5 s and says so above.
     Guests are rate limited to 10 messages a minute, 500 characters per message, join and leave notices
     are system generated.
    </p>
   </CardContent>
  </Card>
 )
}

function timeAgo(iso: string): string {
 const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
 if (s < 60) return 'just now'
 if (s < 3600) return `${Math.floor(s / 60)} min ago`
 if (s < 86400) return `${Math.floor(s / 3600)} h ago`
 return `${Math.floor(s / 86400)} d ago`
}

/**
 * Copy a shareable anchor link for a feed/project item with a stable database id:
 * `${origin}/#${id}`. Items without a stable id never get a button, no id is faked.
 */
async function copyItemLink(id: string): Promise<void> {
 const url = `${location.origin}/#${id}`
 const ok = await copyText(url)
 if (ok) {
 toast({ title: 'Link copied', description: url })
 } else {
 toast({ title: 'Copy failed', description: 'The clipboard is unavailable in this browser context.', variant: 'destructive' })
 }
}

export function NetworkView() {
 const { status } = useSession()
 const setDept = useUI((s) => s.setDept)

 const [feed, setFeed] = useState<Activity[] | null>(null)
 const [projects, setProjects] = useState<PublicProject[] | null>(null)
 const [challenges, setChallenges] = useState<Challenge[] | null>(null)
 const [myProjects, setMyProjects] = useState<MyProject[]>([])
 const [msg, setMsg] = useState<string | null>(null)
 const [refreshing, setRefreshing] = useState(false)
 const [publishFor, setPublishFor] = useState<string | null>(null)
 const [publishSummary, setPublishSummary] = useState('')
 const [activeTab, setActiveTab] = useState('feed')
 const [detailId, setDetailId] = useState<string | null>(null)
 const [detail, setDetail] = useState<ProjectDetailResponse | null>(null)
 const [detailLoading, setDetailLoading] = useState(false)

 const openDetail = useCallback(async (id: string) => {
 setDetailId(id)
 setDetail(null)
 setDetailLoading(true)
 try {
 const r = await fetch(`/api/network/projects/${id}`)
 if (r.ok) setDetail((await r.json()) as ProjectDetailResponse)
 } finally {
 setDetailLoading(false)
 }
 }, [])

 const loadFeed = useCallback(async () => {
 setRefreshing(true)
 try {
 const r = await fetch('/api/network/feed')
 if (r.ok) setFeed(((await r.json()) as { activities: Activity[] }).activities)
 } finally {
 setRefreshing(false)
 }
 }, [])

 const loadProjects = useCallback(async () => {
 const r = await fetch('/api/network/projects')
 if (r.ok) setProjects(((await r.json()) as { projects: PublicProject[] }).projects)
 }, [])

 const loadChallenges = useCallback(async () => {
 const r = await fetch('/api/network/challenges')
 if (r.ok) setChallenges(((await r.json()) as { challenges: Challenge[] }).challenges)
 }, [])

 const loadMyProjects = useCallback(async () => {
 if (status !== 'authenticated') {
 setMyProjects([])
 return
 }
 const r = await fetch('/api/workspace/projects')
 if (r.ok) {
 const d = (await r.json()) as { projects: MyProject[] }
 setMyProjects(d.projects)
 }
 }, [status])

 useEffect(() => {
 void loadFeed()
 void loadProjects()
 void loadChallenges()
 }, [loadFeed, loadProjects, loadChallenges])

 useEffect(() => {
 void loadMyProjects()
 }, [loadMyProjects])

 // re-sync own projects + public shelf whenever the projects tab opens
 useEffect(() => {
 if (activeTab === 'projects') {
 void loadMyProjects()
 void loadProjects()
 }
 }, [activeTab, loadMyProjects, loadProjects])

 // honest v1 realtime: 30 s polling (socket.io mini-service runs in production deploy)
 useEffect(() => {
 const id = setInterval(() => void loadFeed(), 30_000)
 return () => clearInterval(id)
 }, [loadFeed])

 const publish = async (projectId: string) => {
 setMsg(null)
 const r = await fetch('/api/network/publish', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ projectId, summary: publishSummary.trim() || 'Shared via Earth Network.' }),
 })
 const d = (await r.json().catch(() => ({}))) as { error?: string }
 if (!r.ok) {
 setMsg(d.error ?? 'Publish failed.')
 return
 }
 setMsg('Published to Earth Network.')
 setPublishFor(null)
 setPublishSummary('')
 void loadProjects()
 void loadFeed()
 void loadMyProjects()
 }

 const unpublish = async (projectId: string) => {
 setMsg(null)
 const r = await fetch('/api/network/publish', {
 method: 'DELETE',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ projectId }),
 })
 if (!r.ok) {
 setMsg('Unpublish failed.')
 return
 }
 setMsg('Unpublished.')
 void loadProjects()
 void loadFeed()
 void loadMyProjects()
 }

 const completeChallenge = async (slug: string) => {
 setMsg(null)
 if (status !== 'authenticated') {
 setDept('network')
 useUI.getState().setAuthOpen(true)
 return
 }
 const r = await fetch('/api/network/challenges/complete', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ slug }),
 })
 const d = (await r.json().catch(() => ({}))) as { error?: string }
 if (!r.ok) {
 setMsg(d.error ?? 'Could not record completion.')
 return
 }
 setMsg('Recorded, shown in the feed as self-reported.')
 void loadFeed()
 }

 return (
 <div className="flex-1 min-h-0 overflow-y-auto scroll-slim p-4">
 <div className="max-w-3xl mx-auto space-y-4">
 <div className="flex items-center gap-2">
 <h2 className="text-lg font-semibold">Earth Network</h2>
 <Badge variant="secondary">v1</Badge>
 <Button size="sm" variant="ghost" className="ml-auto gap-1.5" onClick={() => void loadFeed()}>
 <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
 </Button>
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
 <Card className="border-primary/30">
 <CardContent className="pt-4 text-xs space-y-1">
 <p className="flex items-center gap-1.5 font-medium"><ShieldAlert className="h-3.5 w-3.5 text-primary" /> Moderation status, honest</p>
 <p className="text-muted-foreground">
 v1 moderation: community rules below, labeled self-reports, and owner-controlled
 publishing. A full moderation suite (report queue, admin actions) ships in a later
 phase, it is not faked here.
 </p>
 </CardContent>
 </Card>
 <Card className="border-primary/30">
 <CardContent className="pt-4 text-xs space-y-1">
 <p className="flex items-center gap-1.5 font-medium"><Globe2 className="h-3.5 w-3.5 text-primary" /> Realtime, honest</p>
 <p className="text-muted-foreground">
  The feed auto-refreshes every 30 s. The Live tab is a database-backed chat room:
  instant fanout over socket.io where the realtime service is deployed, automatic
  near-live polling through the database otherwise, presence counts websocket
  clients only. Stated exactly as it is.
 </p>
 </CardContent>
 </Card>
 </div>

 <Tabs value={activeTab} defaultValue="feed" onValueChange={setActiveTab} className="w-full">
 <TabsList className="grid w-full grid-cols-4">
 <TabsTrigger value="feed" className="gap-1.5"><Megaphone className="h-4 w-4" /> Feed</TabsTrigger>
 <TabsTrigger value="projects" className="gap-1.5"><FolderOpen className="h-4 w-4" /> Projects</TabsTrigger>
 <TabsTrigger value="challenges" className="gap-1.5"><Trophy className="h-4 w-4" /> Challenges</TabsTrigger>
 <TabsTrigger value="live" className="gap-1.5"><MessageSquare className="h-4 w-4" /> Live</TabsTrigger>
 </TabsList>

 {/* FEED */}
 <TabsContent value="feed">
 <Card>
 <CardHeader className="pb-2">
 <CardTitle className="text-sm">Community activity</CardTitle>
 </CardHeader>
 <CardContent>
 {feed === null && <Loader2 className="h-4 w-4 animate-spin" />}
 {feed && feed.length === 0 && (
 <p className="text-xs text-muted-foreground">
 Nothing yet. Publish a project or complete a challenge to start the feed.
 </p>
 )}
 {feed && feed.length > 0 && (
 <ul className="space-y-2">
 {feed.map((a) => (
 <li key={a.id} className="flex items-start gap-2 text-xs border-b pb-2 last:border-0">
 {a.type === 'challenge_completed' ? (
 <Trophy className="h-3.5 w-3.5 mt-0.5 text-amber-600 shrink-0" />
 ) : a.type === 'published_project' ? (
 <Megaphone className="h-3.5 w-3.5 mt-0.5 text-primary shrink-0" />
 ) : (
 <UserCircle2 className="h-3.5 w-3.5 mt-0.5 text-muted-foreground shrink-0" />
 )}
 <span className="flex-1">
 {a.message}
 {a.type === 'challenge_completed' && (
 <Badge variant="outline" className="ml-1.5 text-[10px] px-1 py-0">self-reported</Badge>
 )}
 </span>
 <span className="text-[10px] text-muted-foreground whitespace-nowrap mt-0.5">{timeAgo(a.createdAt)}</span>
 {a.id && (
 <Button
 variant="ghost"
 size="sm"
 className="h-6 w-6 shrink-0 p-0 text-muted-foreground hover:text-foreground"
 aria-label="Copy link to this feed item"
 onClick={() => void copyItemLink(a.id)}
 >
 <Copy className="h-3 w-3" />
 </Button>
 )}
 </li>
 ))}
 </ul>
 )}
 </CardContent>
 </Card>
 </TabsContent>

 {/* PROJECTS */}
 <TabsContent value="projects">
 <div className="space-y-3">
 {status === 'authenticated' && (
 <Card>
 <CardHeader className="pb-2">
 <CardTitle className="text-sm">Your projects, publish to the community</CardTitle>
 </CardHeader>
 <CardContent className="space-y-2">
 {myProjects.length === 0 && (
 <p className="text-xs text-muted-foreground">
 No projects yet, create one in My Workspace, then publish it here.
 </p>
 )}
 {myProjects.map((p) => (
 <div key={p.id} className="rounded-md border p-2.5 text-xs space-y-2">
 <div className="flex items-center gap-2">
 <span className="font-medium">{p.title}</span>
 <Badge variant="outline" className="text-[10px]">{p.kind}</Badge>
 {p.isPublic && <Badge className="text-[10px]">public</Badge>}
 </div>
 {publishFor === p.id ? (
 <div className="space-y-2">
 <Textarea
 value={publishSummary}
 onChange={(e) => setPublishSummary(e.target.value)}
 placeholder="Public summary (what did you build/analyze? max 500 chars)"
 rows={2}
 maxLength={500}
 />
 <div className="flex gap-2">
 <Button size="sm" onClick={() => void publish(p.id)} disabled={!publishSummary.trim()}>
 Confirm publish
 </Button>
 <Button size="sm" variant="outline" onClick={() => setPublishFor(null)}>Cancel</Button>
 </div>
 </div>
 ) : (
 <div className="flex gap-2">
 {!p.isPublic && (
 <Button size="sm" variant="secondary" onClick={() => { setPublishFor(p.id); setPublishSummary(p.summary ?? '') }}>
 Publish…
 </Button>
 )}
 {p.isPublic && (
 <Button size="sm" variant="outline" onClick={() => void unpublish(p.id)}>Unpublish</Button>
 )}
 </div>
 )}
 </div>
 ))}
 </CardContent>
 </Card>
 )}

 <Card>
 <CardHeader className="pb-2">
 <CardTitle className="text-sm flex items-center justify-between">
 {detailId ? 'Public project, details' : 'Public projects'}
 <Badge variant="outline">{projects?.length ?? 0}</Badge>
 </CardTitle>
 </CardHeader>
 <CardContent>
 {detailId && (
 <div className="mb-3">
 <Button size="sm" variant="outline" onClick={() => { setDetailId(null); setDetail(null) }}>
 ← Back to shelf
 </Button>
 </div>
 )}

 {detailId && detailLoading && <Loader2 className="h-4 w-4 animate-spin" />}
 {detailId && !detailLoading && !detail && (
 <p className="text-xs text-muted-foreground">Project not found or no longer public.</p>
 )}
 {detailId && detail && (
 <div className="space-y-3">
 <div className="flex items-start justify-between gap-2 flex-wrap">
 <div className="min-w-0">
 <p className="text-sm font-semibold">{detail.project.title}</p>
 <p className="text-[11px] text-muted-foreground mt-0.5">
 by {detail.project.owner?.name ?? 'a member'}
 {detail.project.owner?.username ? ` (@${detail.project.owner.username})` : ''}
 {' · '}published {detail.project.publishedAt ? timeAgo(detail.project.publishedAt) : ''}
 </p>
 </div>
 <Badge variant="outline" className="text-[10px]">{detail.project.kind}</Badge>
 </div>
 {detail.project.summary && (
 <p className="text-xs text-muted-foreground">{detail.project.summary}</p>
 )}

 {detail.project.builderSites.length > 0 && (
 <div className="rounded-md border p-2.5 space-y-2">
 <p className="text-xs font-medium flex items-center gap-1.5">
 <FolderOpen className="h-3.5 w-3.5 text-primary" />
 Linked screening sites ({detail.project.builderSites.length}), aggregate statistics only
 </p>
 <div className="overflow-x-auto">
 <table className="w-full text-xs">
 <thead>
 <tr className="text-muted-foreground text-left">
 <th className="px-2 py-1 font-medium">Site</th>
 <th className="px-2 py-1 font-medium text-right">Area</th>
 <th className="px-2 py-1 font-medium text-right">Perimeter</th>
 <th className="px-2 py-1 font-medium text-right">Buffer</th>
 </tr>
 </thead>
 <tbody>
 {detail.project.builderSites.map((s) => (
 <tr key={s.name} className="border-t">
 <td className="px-2 py-1.5 font-medium truncate max-w-[180px]" title={s.name}>{s.name}</td>
 <td className="px-2 py-1.5 text-right font-mono">{s.areaKm2 >= 1000 ? `${(s.areaKm2 / 1000).toFixed(1)}k` : s.areaKm2.toFixed(1)} km²</td>
 <td className="px-2 py-1.5 text-right font-mono">{s.perimeterKm >= 1000 ? `${(s.perimeterKm / 1000).toFixed(1)}k` : s.perimeterKm.toFixed(1)} km</td>
 <td className="px-2 py-1.5 text-right font-mono">{s.bufferKm} km</td>
 </tr>
 ))}
 </tbody>
 </table>
 </div>
 <p className="text-[10px] flex gap-1.5 text-amber-700 dark:text-amber-400">
 <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
 Builder outputs are screening indicators, not engineering decisions, they require professional review.
 </p>
 </div>
 )}

 <p className="text-[10px] text-muted-foreground">{detail.privacyNote}</p>
 </div>
 )}

 {!detailId && (
 <>
 {projects === null && <Loader2 className="h-4 w-4 animate-spin" />}
 {projects && projects.length === 0 && (
 <p className="text-xs text-muted-foreground">Nothing published yet.</p>
 )}
 {projects && projects.length > 0 && (
 <ul className="space-y-2">
 {projects.map((p) => (
 <li key={p.id} className="rounded-md border p-2.5 text-xs space-y-1">
 <div className="flex items-center gap-2">
 <span className="font-medium">{p.title}</span>
 <Badge variant="outline" className="text-[10px]">{p.kind}</Badge>
 {p.id && (
 <Button
 variant="ghost"
 size="sm"
 className="ml-auto h-6 w-6 shrink-0 p-0 text-muted-foreground hover:text-foreground"
 aria-label={`Copy project link for ${p.title}`}
 onClick={() => void copyItemLink(p.id)}
 >
 <Copy className="h-3 w-3" />
 </Button>
 )}
 </div>
 {p.summary && <p className="text-muted-foreground">{p.summary}</p>}
 <div className="flex items-center justify-between gap-2">
 <p className="text-[10px] text-muted-foreground">
 by {p.owner?.name ?? 'a member'} · {p.publishedAt ? timeAgo(p.publishedAt) : ''}
 </p>
 <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => void openDetail(p.id)}>
 Details
 </Button>
 </div>
 </li>
 ))}
 </ul>
 )}
 </>
 )}
 </CardContent>
 </Card>
 </div>
 </TabsContent>

 {/* CHALLENGES */}
 <TabsContent value="challenges">
 <Card>
 <CardHeader className="pb-2">
 <CardTitle className="text-sm">Open challenges, all run on live platform data</CardTitle>
 </CardHeader>
 <CardContent className="space-y-2">
 {challenges === null && <Loader2 className="h-4 w-4 animate-spin" />}
 {challenges && challenges.length === 0 && (
 <p className="text-xs text-muted-foreground">No challenges active.</p>
 )}
 {challenges?.map((c) => (
 <div key={c.id} className="rounded-md border p-3 text-xs space-y-2">
 <div className="flex items-center gap-2 flex-wrap">
 <span className="font-medium text-sm">{c.title}</span>
 <Badge variant="outline" className="text-[10px]">{c.difficulty}</Badge>
 </div>
 <p className="text-muted-foreground">{c.description}</p>
 <div className="flex gap-2 flex-wrap">
 <Button size="sm" variant="secondary" onClick={() => setDept(c.dept as DeptId)}>
 Open {DEPT_LABELS[c.dept] ?? c.dept} <ArrowRight className="h-3.5 w-3.5 ml-1" />
 </Button>
 <Button size="sm" variant="outline" onClick={() => void completeChallenge(c.slug)}>
 <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Mark complete
 </Button>
 </div>
 </div>
 ))}
 <p className="text-[10px] text-muted-foreground pt-1">
 Completions are self-reported and labeled as such in the feed, honest by design.
 </p>
 </CardContent>
 </Card>
 </TabsContent>

 {/* LIVE CHAT */}
 <TabsContent value="live">
 <LiveChatPanel />
 </TabsContent>
 </Tabs>

 {msg && <p className="text-xs text-muted-foreground">{msg}</p>}

 <Card>
 <CardHeader className="pb-2">
 <CardTitle className="text-sm flex items-center gap-2"><Users className="h-4 w-4 text-primary" /> Community rules</CardTitle>
 </CardHeader>
 <CardContent className="text-xs text-muted-foreground space-y-1">
 <p>1. Attribute your data, every export already carries citations; keep them.</p>
 <p>2. No fabricated results, claim only what the tool actually computed.</p>
 <p>3. Screen, don&rsquo;t decide, anything that looks like engineering/land-use output needs professional review.</p>
 <p>4. Respect licenses: OSM contributions stay ODbL share-alike; Copernicus/World Bank attribution travels with exports.</p>
 </CardContent>
 </Card>
 </div>
 </div>
 )
}
