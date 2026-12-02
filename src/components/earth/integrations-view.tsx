// Key Vault, admin integrations panel. Integration: render <IntegrationsView /> from src/app/page.tsx for dept id 'integrations' (gate visibility to admins in the nav).
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
 KeyRound,
 Search,
 Pencil,
 ExternalLink,
 FlaskConical,
 Loader2,
 ShieldCheck,
 CheckCircle2,
 XCircle,
 CircleSlash,
 Database,
 Terminal,
 Trash2,
 ClipboardPaste,
 RefreshCw,
 Users,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
 Dialog,
 DialogContent,
 DialogDescription,
 DialogFooter,
 DialogHeader,
 DialogTitle,
} from '@/components/ui/dialog'
import { toast } from '@/hooks/use-toast'
import { useUI } from '@/lib/store'

interface CatalogEntry {
 service: string
 name: string
 category: string
 envVar?: string
 docsUrl: string
 freeTier: string
 clientSide?: boolean
 testHint: string
}

interface KeyRow {
 service: string
 maskedValue: string
 label: string | null
 enabled: boolean
 updatedBy: string | null
 updatedAt: string
}

interface IntegrationsData {
 catalog: CatalogEntry[]
 rows: KeyRow[]
 resolution: Record<string, 'env' | 'db' | 'missing'>
}

type TestState =
 | { phase: 'loading' }
 | { phase: 'done'; ok: boolean | null; status: number; detail: string }

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
 const res = await fetch(url, init)
 const data = (await res.json().catch(() => ({}))) as T & { error?: string }
 if (!res.ok) throw new Error(data?.error ?? `Request failed (${res.status})`)
 return data
}

// ---------------------------------------------------------------- public key status (P1-D)
// Read-only resolution chips for the three client-safe surfaces. Fed by the EXISTING
// public endpoints /api/health (env-only booleans) and /api/config/public (env or
// enabled vault row). The endpoints return key values by design; this panel renders
// ONLY booleans (ok/missing) and never displays or stores a key value.

type PublicKeyId = 'maptiler' | 'cesium' | 'openweather'

const PUBLIC_KEY_ROWS: { id: PublicKeyId; label: string; hint: string }[] = [
 { id: 'maptiler', label: 'MapTiler', hint: 'basemap tiles, client-side' },
 { id: 'cesium', label: 'Cesium ion', hint: '3D globe, client-side' },
 { id: 'openweather', label: 'OpenWeather', hint: 'live weather layer, client-side' },
]

interface HealthResponse {
 keys?: Record<string, boolean>
}

interface PublicConfigResponse {
 maptilerKey?: string | null
 cesiumToken?: string | null
 openweatherKey?: string | null
}

interface PublicKeySnapshot {
 env: Record<PublicKeyId, boolean>
 resolved: Record<PublicKeyId, boolean>
 checkedAt: number | null
 error: string | null
 loading: boolean
}

interface TeamUser {
 id: string
 name: string | null
 email: string | null
 role: string
 createdAt: string
}

/** Module-level fetcher for the team list: pure data, keeps effects in the subscribe pattern. */
async function fetchTeamUsers(): Promise<{ users: TeamUser[]; error?: string }> {
 try {
 const res = await fetch('/api/admin/users')
 if (res.ok) {
 const data = await res.json()
 return { users: data.users ?? [] }
 }
 const data = await res.json().catch(() => ({}))
 return { users: [], error: data.error ?? `HTTP ${res.status}` }
 } catch {
 return { users: [], error: 'Network error' }
 }
}

function PublicKeyChip({ env, resolved }: { env: boolean; resolved: boolean }) {
 if (env) {
 return (
 <Badge className="gap-1 bg-emerald-700 text-[10px] text-white hover:bg-emerald-700">
 <CheckCircle2 className="h-3 w-3" /> ok (env)
 </Badge>
 )
 }
 if (resolved) {
 return (
 <Badge className="gap-1 bg-emerald-700 text-[10px] text-white hover:bg-emerald-700">
 <CheckCircle2 className="h-3 w-3" /> ok (vault)
 </Badge>
 )
 }
 return (
 <Badge variant="destructive" className="gap-1 text-[10px]">
 <XCircle className="h-3 w-3" /> missing
 </Badge>
 )
}

function SourceBadge({ source, envVar }: { source: 'env' | 'db' | 'missing'; envVar?: string }) {
 if (source === 'env') {
 return (
 <Badge variant="outline" className="border-emerald-600/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 gap-1 text-[10px]">
 <Terminal className="h-3 w-3" /> ENV{envVar ? `: ${envVar}` : ''}
 </Badge>
 )
 }
 if (source === 'db') {
 return (
 <Badge variant="outline" className="border-amber-600/40 bg-amber-500/10 text-amber-700 dark:text-amber-400 gap-1 text-[10px]">
 <Database className="h-3 w-3" /> DB
 </Badge>
 )
 }
 return (
 <Badge variant="outline" className="text-muted-foreground text-[10px]">
 missing
 </Badge>
 )
}

function TestBadge({ test }: { test: TestState }) {
 if (test.phase === 'loading') {
 return (
 <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
 <Loader2 className="h-3.5 w-3.5 animate-spin" /> testing…
 </span>
 )
 }
 if (test.ok === true) {
 return (
 <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
 <CheckCircle2 className="h-3.5 w-3.5" /> OK ({test.status})
 </span>
 )
 }
 if (test.ok === false) {
 return (
 <span className="inline-flex items-center gap-1.5 text-xs font-medium text-destructive">
 <XCircle className="h-3.5 w-3.5" /> FAILED ({test.status || 'net'})
 </span>
 )
 }
 return (
 <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
 <CircleSlash className="h-3.5 w-3.5" /> N/A
 </span>
 )
}

export function IntegrationsView() {
 const { data: session, status } = useSession()
 const setAuthOpen = useUI((s) => s.setAuthOpen)
 const queryClient = useQueryClient()

 const isAdmin = session?.user?.role === 'admin'
 const [search, setSearch] = useState('')

 // read-only client-side key status (admin only, this whole panel is admin-gated)
 const [pubKeys, setPubKeys] = useState<PublicKeySnapshot>({
 env: { maptiler: false, cesium: false, openweather: false },
 resolved: { maptiler: false, cesium: false, openweather: false },
 checkedAt: null,
 error: null,
 loading: false,
 })

 // --- team roles state (admin-only, loaded once per panel mount) ---
 const [teamUsers, setTeamUsers] = useState<TeamUser[] | null>(null)
 const [teamErr, setTeamErr] = useState<string | null>(null)
 const [teamBusy, setTeamBusy] = useState<string | null>(null)
 const [teamReload, setTeamReload] = useState(0)

 useEffect(() => {
 if (!isAdmin) return
 let alive = true
 fetchTeamUsers().then((r) => {
 if (!alive) return
 setTeamUsers(r.users)
 setTeamErr(r.error ?? null)
 })
 return () => {
 alive = false
 }
 }, [isAdmin, teamReload])

 async function setRole(u: TeamUser, role: string) {
 setTeamBusy(u.id)
 setTeamErr(null)
 try {
 const res = await fetch('/api/admin/users', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ userId: u.id, role }),
 })
 const data = await res.json()
 if (!res.ok) {
 setTeamErr(data.error ?? 'Role change failed')
 return
 }
 setTeamUsers((prev) => (prev ? prev.map((x) => (x.id === u.id ? { ...x, role } : x)) : prev))
 } catch {
 setTeamErr('Network error')
 } finally {
 setTeamBusy(null)
 }
 }

 const checkPublicKeys = useCallback(async () => {
 setPubKeys((p) => ({ ...p, loading: true, error: null }))
 try {
 const [health, config] = await Promise.all([
 jsonFetch<HealthResponse>('/api/health'),
 jsonFetch<PublicConfigResponse>('/api/config/public'),
 ])
 setPubKeys({
 env: {
 maptiler: health.keys?.maptiler === true,
 cesium: health.keys?.cesium === true,
 openweather: health.keys?.openweather === true,
 },
 resolved: {
 maptiler: Boolean(config.maptilerKey),
 cesium: Boolean(config.cesiumToken),
 openweather: Boolean(config.openweatherKey),
 },
 checkedAt: Date.now(),
 error: null,
 loading: false,
 })
 } catch (e) {
 setPubKeys((p) => ({ ...p, loading: false, error: e instanceof Error ? e.message : 'Status check failed' }))
 }
 }, [])

 const [tests, setTests] = useState<Record<string, TestState>>({})
 const [editing, setEditing] = useState<CatalogEntry | null>(null)
 const [editValue, setEditValue] = useState('')
 const [editLabel, setEditLabel] = useState('')
 const [togglingService, setTogglingService] = useState<string | null>(null)
 // bulk paste (owner drops a whole chat batch of keys at once)
 const [bulkOpen, setBulkOpen] = useState(false)
 const [bulkText, setBulkText] = useState('')
 const [bulkBusy, setBulkBusy] = useState(false)
 const [bulkReport, setBulkReport] = useState<{
 saved: { service: string; name: string; maskedValue: string }[]
 failed: { service: string; error: string }[]
 unknownLines: string[]
 message: string
 } | null>(null)

 // check the client-side key chips once on mount
 useEffect(() => {
 void checkPublicKeys()
 }, [checkPublicKeys])

 const query = useQuery<IntegrationsData>({
 queryKey: ['integrations'],
 queryFn: () => jsonFetch('/api/integrations'),
 enabled: isAdmin,
 retry: 1,
 })

 const { catalog, rows, resolution } = useMemo(() => {
 const d = query.data
 return {
 catalog: d?.catalog ?? [],
 rows: d?.rows ?? [],
 resolution: d?.resolution ?? {},
 }
 }, [query.data])

 const rowByService = useMemo(() => new Map(rows.map((r) => [r.service, r])), [rows])
 const resolvedCount = catalog.filter((c) => (resolution[c.service] ?? 'missing') !== 'missing').length

 /** Groups keep the catalog's authored order; each category collapses into one scrollable block. */
 const groups = useMemo(() => {
 const q = search.trim().toLowerCase()
 const filtered = catalog.filter((c) => {
 if (!q) return true
 return (
 c.name.toLowerCase().includes(q) ||
 c.service.toLowerCase().includes(q) ||
 c.category.toLowerCase().includes(q)
 )
 })
 const byCat = new Map<string, CatalogEntry[]>()
 for (const c of filtered) {
 const list = byCat.get(c.category) ?? []
 list.push(c)
 byCat.set(c.category, list)
 }
 return [...byCat.entries()]
 }, [catalog, search])

 function refetch() {
 void queryClient.invalidateQueries({ queryKey: ['integrations'] })
 }

 async function handleToggle(entry: CatalogEntry, next: boolean) {
 setTogglingService(entry.service)
 try {
 await jsonFetch('/api/integrations', {
 method: 'PUT',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ service: entry.service, enabled: next }),
 })
 refetch()
 toast({ title: next ? 'Key enabled' : 'Key disabled', description: `${entry.name} is now ${next ? 'resolvable' : 'paused'} server-side.` })
 } catch (e) {
 toast({ title: 'Could not update key', description: e instanceof Error ? e.message : 'Try again.', variant: 'destructive' })
 } finally {
 setTogglingService(null)
 }
 }

 async function handleSave() {
 if (!editing) return
 const value = editValue.trim()
 const label = editLabel.trim()
 if (!value && !label) {
 toast({ title: 'Nothing to save', description: 'Paste a key or edit the label first.', variant: 'destructive' })
 return
 }
 try {
 await jsonFetch('/api/integrations', {
 method: 'PUT',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({
 service: editing.service,
 ...(value ? { value } : {}),
 ...(editLabel.trim() ? { label: label } : { label: null }),
 }),
 })
 refetch()
 toast({ title: 'Key saved', description: `${editing.name} updates server-side immediately (no redeploy).` })
 setEditing(null)
 } catch (e) {
 toast({ title: 'Could not save key', description: e instanceof Error ? e.message : 'Try again.', variant: 'destructive' })
 }
 }

 async function handleRemove(service: string, name: string) {
 try {
 await jsonFetch(`/api/integrations?service=${encodeURIComponent(service)}`, { method: 'DELETE' })
 refetch()
 toast({ title: 'Stored key removed', description: `${name} now resolves from its env var only (or not at all).` })
 setEditing(null)
 } catch (e) {
 toast({ title: 'Could not remove key', description: e instanceof Error ? e.message : 'Try again.', variant: 'destructive' })
 }
 }

 async function handleTest(entry: CatalogEntry) {
 setTests((t) => ({ ...t, [entry.service]: { phase: 'loading' } }))
 try {
 const data = await jsonFetch<{ ok: boolean | null; status: number; detail: string }>('/api/integrations/test', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ service: entry.service }),
 })
 setTests((t) => ({ ...t, [entry.service]: { phase: 'done', ...data } }))
 } catch (e) {
 setTests((t) => ({
 ...t,
 [entry.service]: { phase: 'done', ok: false, status: 0, detail: e instanceof Error ? e.message : 'Test failed' },
 }))
 }
 }

 async function handleBulkSave() {
 setBulkBusy(true)
 setBulkReport(null)
 try {
 const data = await jsonFetch<{
 ok: boolean
 saved: { service: string; name: string; maskedValue: string }[]
 failed: { service: string; error: string }[]
 unknownLines: string[]
 message: string
 }>('/api/integrations/bulk', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ text: bulkText }),
 })
 setBulkReport(data)
 refetch()
 toast({
 title: data.ok ? `Saved ${data.saved.length} key(s)` : 'Nothing saved',
 description: data.message,
 variant: data.ok ? 'default' : 'destructive',
 })
 } catch (e) {
 toast({ title: 'Bulk paste failed', description: e instanceof Error ? e.message : 'Try again.', variant: 'destructive' })
 } finally {
 setBulkBusy(false)
 }
 }

 function openEdit(entry: CatalogEntry) {
 const row = rowByService.get(entry.service)
 setEditing(entry)
 setEditValue('')
 setEditLabel(row?.label ?? '')
 }

 // ---------- gates ----------

 if (status === 'loading') {
 return (
 <div className="flex-1 flex items-center justify-center p-6">
 <div className="flex items-center gap-2 text-sm text-muted-foreground">
 <Loader2 className="h-4 w-4 animate-spin" /> Loading session…
 </div>
 </div>
 )
 }

 if (!isAdmin) {
 return (
 <div className="flex-1 flex items-center justify-center p-6">
 <Card className="max-w-md w-full">
 <CardHeader className="pb-2">
 <CardTitle className="text-base flex items-center gap-2">
 <ShieldCheck className="h-4 w-4 text-primary" /> Integrations are restricted to administrators
 </CardTitle>
 <CardDescription>
 The Key Vault holds live API keys for weather, basemaps, hazards and AI providers. Only owner-level admin
 accounts can view or edit it.
 </CardDescription>
 </CardHeader>
 <CardContent>
 {!session?.user ? (
 <Button onClick={() => setAuthOpen(true)} className="w-full">
 Sign in
 </Button>
 ) : (
 <p className="text-sm text-muted-foreground">
 You are signed in as <span className="font-medium">{session.user.name ?? session.user.email}</span> with
 role <Badge variant="secondary" className="text-[10px] capitalize">{session.user.role ?? 'student'}</Badge>, ask
 the owner to promote this account to admin.
 </p>
 )}
 </CardContent>
 </Card>
 </div>
 )
 }

 if (query.isError) {
 return (
 <div className="flex-1 flex items-center justify-center p-6">
 <Card className="max-w-md w-full">
 <CardHeader className="pb-2">
 <CardTitle className="text-base text-destructive">Key Vault unavailable</CardTitle>
 <CardDescription>{query.error instanceof Error ? query.error.message : 'Could not load integrations.'}</CardDescription>
 </CardHeader>
 <CardContent>
 <Button variant="outline" onClick={refetch} className="w-full">
 Retry
 </Button>
 </CardContent>
 </Card>
 </div>
 )
 }

 if (query.isLoading) {
 return (
 <div className="flex-1 flex items-center justify-center p-6">
 <div className="flex items-center gap-2 text-sm text-muted-foreground">
 <Loader2 className="h-4 w-4 animate-spin" /> Loading vault…
 </div>
 </div>
 )
 }

 // ---------- admin panel ----------

 return (
 <div className="flex-1 flex flex-col min-h-0 pb-6">
 {/* header */}
 <div className="px-4 pt-2 space-y-3">
 <div className="flex items-center gap-2">
 <KeyRound className="h-5 w-5 text-primary" />
 <h2 className="text-lg font-semibold tracking-tight">Key Vault</h2>
 <Badge variant="secondary" className="text-[10px]">
 admin only
 </Badge>
 <span className="ml-auto text-xs text-muted-foreground">
 {resolvedCount}/{catalog.length} services resolving
 {query.dataUpdatedAt ? ` · as of ${new Date(query.dataUpdatedAt).toLocaleTimeString()}` : ''}
 </span>
 <Button
 variant="ghost"
 size="sm"
 className="h-7 w-7 p-0"
 onClick={refetch}
 aria-label="Refresh key resolution status"
 >
 <RefreshCw className="h-3 w-3" />
 </Button>
 <Button variant="outline" size="sm" className="gap-1.5" onClick={() => { setBulkOpen(true); setBulkReport(null) }}>
 <ClipboardPaste className="h-3.5 w-3.5" /> Bulk paste
 </Button>
 </div>
 <Card className="border-amber-600/30 bg-amber-500/5">
 <CardContent className="p-4">
 <p className="text-xs leading-relaxed text-foreground/80">
 <span className="font-medium">How this works :</span> paste your API keys here instead of sending them in
 chat. Keys are stored in the production database (Supabase Postgres) and are visible only to admins; they
 are masked in listings (first 6 + last 4 characters). The Test button performs a real provider ping with
 the resolved key. Server features check the matching env var first, then fall back to your stored key, so a
 saved key takes effect immediately, no redeploy. For v1 the value is stored as-is in the private database
 (no extra encryption layer); the database credentials are already owner-controlled.
 </p>
 </CardContent>
 </Card>
 <Card>
 <CardHeader className="pb-1">
 <CardTitle className="flex items-center gap-2 text-sm">
 <ShieldCheck className="h-4 w-4 text-primary" /> Client-side key status (read-only)
 </CardTitle>
 <CardDescription className="text-xs">
 Resolution chips for the three client-safe surfaces, checked against the existing public endpoints
 /api/health (env only) and /api/config/public (env or enabled vault row). This panel renders
 ok/missing only, never a key value.
 </CardDescription>
 </CardHeader>
 <CardContent className="space-y-2">
 {pubKeys.error && <p className="text-xs text-destructive">Status check failed: {pubKeys.error}</p>}
 {PUBLIC_KEY_ROWS.map((row) => (
 <div key={row.id} className="flex items-center gap-2">
 <span className="w-28 shrink-0 text-xs font-medium">{row.label}</span>
 <span className="hidden flex-1 truncate text-[11px] text-muted-foreground sm:inline">{row.hint}</span>
 <PublicKeyChip env={pubKeys.env[row.id]} resolved={pubKeys.resolved[row.id]} />
 <Button
 variant="outline"
 size="sm"
 className="h-7 shrink-0"
 onClick={() => void checkPublicKeys()}
 disabled={pubKeys.loading}
 aria-label={`Re-check ${row.label} key status`}
 >
 {pubKeys.loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <FlaskConical className="h-3 w-3" />} Test
 </Button>
 </div>
 ))}
 <p className="text-[10px] text-muted-foreground">
 {pubKeys.checkedAt
 ? `checked ${new Date(pubKeys.checkedAt).toLocaleTimeString()}`
 : 'not checked yet'}
 {pubKeys.loading ? ' · checking…' : ''}
 </p>
 </CardContent>
 </Card>
 <div className="relative">
 <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden />
 <Input
 value={search}
 onChange={(e) => setSearch(e.target.value)}
 placeholder="Search services (name, id or category)…"
 aria-label="Search integrations"
 className="pl-8"
 />
 </div>
 </div>

 {/* grouped list, long content scrolls inside this area */}
 <div className="flex-1 min-h-0 mt-3 px-4">
 <div className="max-h-full overflow-y-auto scroll-slim pr-1 space-y-4" role="list" aria-label="Integration services">
 {groups.length === 0 && (
 <p className="text-sm text-muted-foreground py-6 text-center">
 No services match “{search.trim()}”.
 </p>
 )}
 {groups.map(([category, entries]) => (
 <section key={category} aria-label={`${category} services`}>
 <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5 px-0.5">
 {category}
 </h3>
 <div className="space-y-2">
 {entries.map((entry) => {
 const row = rowByService.get(entry.service)
 const source = resolution[entry.service] ?? 'missing'
 const test = tests[entry.service]
 return (
 <div
 key={entry.service}
 role="listitem"
 className="rounded-lg border bg-card p-4 flex flex-col gap-2"
 >
 <div className="flex flex-col sm:flex-row sm:items-center gap-2">
 <div className="min-w-0 flex-1">
 <div className="flex items-center gap-2 flex-wrap">
 <span className="text-sm font-medium">{entry.name}</span>
 <Badge variant="outline" className="text-[10px] text-muted-foreground">
 {entry.category}
 </Badge>
 <SourceBadge source={source} envVar={entry.envVar} />
 {entry.clientSide && (
 <Badge variant="outline" className="text-[10px] text-muted-foreground">
 client-safe
 </Badge>
 )}
 </div>
 <p className="text-xs text-muted-foreground mt-1">{entry.freeTier}</p>
 {row && (
 <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1.5 flex-wrap">
 <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground/80">
 {row.maskedValue}
 </code>
 {row.label && <span className="truncate max-w-[260px]">({row.label})</span>}
 {!row.enabled && (
 <Badge variant="outline" className="text-[10px] text-amber-700 dark:text-amber-400 border-amber-600/40">
 paused
 </Badge>
 )}
 </p>
 )}
 </div>
 <div className="flex items-center gap-1.5 shrink-0">
 <span className="inline-flex items-center gap-1.5 px-1" title={row ? (row.enabled ? 'Stored key enabled' : 'Stored key paused') : 'No stored key, env var only'}>
 <Switch
 checked={row ? row.enabled : false}
 disabled={!row || togglingService === entry.service}
 onCheckedChange={(v) => void handleToggle(entry, v)}
 aria-label={`${row && row.enabled ? 'Disable' : 'Enable'} stored key for ${entry.name}`}
 />
 </span>
 <Button variant="outline" size="sm" onClick={() => openEdit(entry)} aria-label={`Edit key for ${entry.name}`}>
 <Pencil className="h-3.5 w-3.5" /> Edit
 </Button>
 <Button variant="outline" size="sm" onClick={() => void handleTest(entry)} aria-label={`Test key for ${entry.name}`}>
 {test?.phase === 'loading' ? (
 <Loader2 className="h-3.5 w-3.5 animate-spin" />
 ) : (
 <FlaskConical className="h-3.5 w-3.5" />
 )}
 Test
 </Button>
 <a
 href={entry.docsUrl}
 target="_blank"
 rel="noreferrer"
 aria-label={`${entry.name} signup / docs`}
 className="inline-flex h-9 w-9 items-center justify-center rounded-md border bg-background text-muted-foreground transition-colors hover:text-foreground hover:bg-accent"
 >
 <ExternalLink className="h-3.5 w-3.5" />
 </a>
 </div>
 </div>
 {test && test.phase === 'done' && (
 <div className="rounded-md border bg-muted/40 px-3 py-2 flex items-start gap-2">
 <TestBadge test={test} />
 <span className="text-xs text-muted-foreground break-words min-w-0">{test.detail}</span>
 </div>
 )}
 {!test && source === 'missing' && (
 <p className="text-[11px] text-muted-foreground">
 No key yet, paste one via Edit, or set {entry.envVar ?? 'an env var'} in the deployment
 environment.
 </p>
 )}
 </div>
 )
 })}
 </div>
 </section>
 ))}
 </div>
 </div>

 {/* team roles (Phase 5) */}
 <Card>
 <CardHeader className="pb-1">
 <CardTitle className="flex items-center gap-2 text-sm">
 <Users className="h-4 w-4 text-primary" /> Team roles
 <Badge variant="outline" className="text-[10px]">
 {teamUsers ? `${teamUsers.length} accounts` : 'loading'}
 </Badge>
 </CardTitle>
 <CardDescription className="text-xs">
 student, teacher, professional and admin. Bootstrap path: put an email in the ADMIN_EMAILS
 environment variable, sign in once with it, and it becomes admin automatically; every other
 role change happens here. Self-demotion is blocked so the panel cannot be locked out.
 </CardDescription>
 </CardHeader>
 <CardContent className="space-y-2">
 {teamErr && <p className="text-xs text-destructive">{teamErr}</p>}
 {!teamUsers && !teamErr && (
 <p className="text-xs text-muted-foreground flex items-center gap-1.5">
 <Loader2 className="h-3 w-3 animate-spin" /> loading accounts
 </p>
 )}
 {teamUsers?.length === 0 && (
 <p className="text-xs text-muted-foreground">No accounts exist yet.</p>
 )}
 {teamUsers && teamUsers.length > 0 && (
 <div className="max-h-64 overflow-y-auto scroll-slim space-y-1.5 pr-1">
 {teamUsers.map((u) => (
 <div key={u.id} className="flex flex-wrap items-center gap-2 rounded-lg border px-2.5 py-2">
 <div className="min-w-0 flex-1">
 <p className="text-xs font-medium truncate">{u.name ?? u.email?.split('@')[0] ?? 'account'}</p>
 <p className="text-[10px] text-muted-foreground truncate">{u.email ?? 'no email'}</p>
 </div>
 <Select
 value={u.role}
 onValueChange={(v) => void setRole(u, v)}
 disabled={teamBusy === u.id}
 >
 <SelectTrigger className="h-7 w-[140px] text-xs" aria-label={`Role for ${u.email ?? u.id}`}>
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="student">student</SelectItem>
 <SelectItem value="teacher">teacher</SelectItem>
 <SelectItem value="professional">professional</SelectItem>
 <SelectItem value="admin">admin</SelectItem>
 </SelectContent>
 </Select>
 {teamBusy === u.id && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
 </div>
 ))}
 </div>
 )}
 </CardContent>
 </Card>

 {/* bulk paste dialog */}
 <Dialog open={bulkOpen} onOpenChange={(v) => { setBulkOpen(v); if (!v) setBulkReport(null) }}>
 <DialogContent className="sm:max-w-2xl">
 <DialogHeader>
 <DialogTitle className="flex items-center gap-2">
 <ClipboardPaste className="h-4 w-4 text-primary" /> Bulk paste API keys
 </DialogTitle>
 <DialogDescription>
 Paste the whole batch from your notes/chat, provider names next to keys (e.g. "tavily api key : tvly-…", "NASA FIRMS … MAP KEY: …", "Tomorrow.io api key: …"). Each match is saved and goes live immediately.
 </DialogDescription>
 </DialogHeader>
 <div className="space-y-3 py-1">
 <Textarea
 value={bulkText}
 onChange={(e) => setBulkText(e.target.value)}
 placeholder={`tavily api key : tvly-xxxxxxxx\nNASA FIRMS MAP KEY: c57a…\ntomorrow io api key : 5GkP…\nmaptiler api key : JVLO…`}
 className="min-h-[180px] font-mono text-xs"
 aria-label="Bulk key paste area"
 />
 {bulkReport && (
 <div className="rounded-lg border bg-muted/40 p-3 space-y-2 max-h-56 overflow-y-auto scroll-slim">
 <p className="text-xs font-medium">{bulkReport.message}</p>
 {bulkReport.saved.length > 0 && (
 <div className="flex flex-wrap gap-1.5">
 {bulkReport.saved.map((s) => (
 <Badge key={s.service} variant="outline" className="text-[10px] gap-1 border-emerald-600/40 text-emerald-700 dark:text-emerald-400">
 <CheckCircle2 className="h-3 w-3" /> {s.name} {s.maskedValue}
 </Badge>
 ))}
 </div>
 )}
 {bulkReport.failed.length > 0 && (
 <div className="text-[11px] text-destructive">
 {bulkReport.failed.map((f) => (
 <p key={f.service}>{f.service}: {f.error}</p>
 ))}
 </div>
 )}
 {bulkReport.unknownLines.length > 0 && (
 <div className="text-[11px] text-muted-foreground">
 <p className="font-medium mb-1">Not recognized ({bulkReport.unknownLines.length}):</p>
 {bulkReport.unknownLines.map((l, i) => (
 <p key={i} className="truncate">{l}</p>
 ))}
 </div>
 )}
 </div>
 )}
 </div>
 <DialogFooter>
 <Button variant="outline" onClick={() => setBulkOpen(false)}>Close</Button>
 <Button onClick={() => void handleBulkSave()} disabled={bulkBusy || bulkText.trim().length < 10}>
 {bulkBusy && <Loader2 className="h-4 w-4 animate-spin" />} Parse & save
 </Button>
 </DialogFooter>
 </DialogContent>
 </Dialog>

 {/* edit dialog */}
 <Dialog open={editing !== null} onOpenChange={(v) => !v && setEditing(null)}>
 <DialogContent className="sm:max-w-lg">
 <DialogHeader>
 <DialogTitle className="flex items-center gap-2">
 <KeyRound className="h-4 w-4 text-primary" /> Edit key, {editing?.name}
 </DialogTitle>
 <DialogDescription>
 {editing?.envVar
 ? `Server resolution checks env var ${editing.envVar} first; this stored key is used when that env var is absent.`
 : 'No env var is wired for this service in code, the stored key is the only resolution path.'}
 </DialogDescription>
 </DialogHeader>
 <div className="space-y-3 py-1">
 {rowByService.get(editing?.service ?? '') && (
 <p className="text-xs text-muted-foreground">
 Stored value: <code className="rounded bg-muted px-1.5 py-0.5 font-mono">{rowByService.get(editing!.service)!.maskedValue}</code>
 </p>
 )}
 <div className="space-y-1.5">
 <Label htmlFor="kv-value">API key / token</Label>
 <Input
 id="kv-value"
 type="password"
 autoComplete="off"
 placeholder={editing?.envVar ? `${editing.envVar} value` : 'Paste the key from the provider dashboard'}
 value={editValue}
 onChange={(e) => setEditValue(e.target.value)}
 />
 <p className="text-[11px] text-muted-foreground">
 Leave empty to keep the current value{editing?.testHint ? `, ${editing.testHint}` : ''}
 </p>
 </div>
 <div className="space-y-1.5">
 <Label htmlFor="kv-label">Label (optional owner note)</Label>
 <Input
 id="kv-label"
 placeholder="e.g. personal account, billing alert set"
 value={editLabel}
 onChange={(e) => setEditLabel(e.target.value)}
 maxLength={200}
 />
 </div>
 </div>
 <DialogFooter className="sm:justify-between gap-2">
 {rowByService.get(editing?.service ?? '') ? (
 <Button
 variant="ghost"
 onClick={() => editing && void handleRemove(editing.service, editing.name)}
 className="text-destructive hover:text-destructive"
 >
 <Trash2 className="h-3.5 w-3.5" /> Remove stored key
 </Button>
 ) : (
 <span />
 )}
 <div className="flex gap-2">
 <Button variant="outline" onClick={() => setEditing(null)}>
 Cancel
 </Button>
 <Button onClick={() => void handleSave()} disabled={editValue.trim().length === 0 && editLabel.trim().length === 0}>
 Save
 </Button>
 </div>
 </DialogFooter>
 </DialogContent>
 </Dialog>
 </div>
 )
}
