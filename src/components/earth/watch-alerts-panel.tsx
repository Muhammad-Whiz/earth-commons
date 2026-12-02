'use client'

/**
 * V3 Phase 9: the alert rules dashboard, the 9th Earth Watch tab.
 *
 * Create / pause / edit / delete rules, run an on-demand evaluation against
 * the real feeds, inspect trigger history with the verbatim feed values that
 * fired each rule, and manage the push subscription this device uses to
 * receive the digest. Every state is honest: unsupported push says so,
 * feed errors surface verbatim, dedup means one trigger per rule per feed
 * item ever.
 */

import { useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import {
 BellRing, BellOff, Bell, Loader2, Plus, Pencil, Trash2, ChevronDown, ChevronUp,
 ExternalLink, History, Zap, CirclePause, CirclePlay, Globe, Crosshair,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import {
 Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
 AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
 AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { toast } from '@/hooks/use-toast'
import { useUI } from '@/lib/store'
import {
 currentPushState, pushSupported, subscribeToPush, type PushState,
} from '@/lib/push-client'

// ---------- types ----------

interface RuleTrigger {
 id: string
 itemKey: string
 source: string
 kind: string
 title: string
 detail: Record<string, unknown>
 pushedAt: string | null
 createdAt: string
}

interface Rule {
 id: string
 name: string
 kinds: string[]
 minMagnitude: number | null
 stormWindKt: number | null
 alertLevels: string[]
 watchLat: number | null
 watchLon: number | null
 radiusKm: number | null
 floodFlagged: boolean
 paused: boolean
 lastTriggeredAt: string | null
 createdAt: string
 triggerCount: number
}

interface EvalSummary {
 rulesEvaluated: number
 rulesTriggered: number
 triggersCreated: number
 usersNotified: number
 pushesSent: number
 pushFailed: number
 feedItemsConsidered: number
 floodPointsChecked: number
 pushConfigured: boolean
 pushMissing: string[]
 sourceErrors: string[]
 errors: string[]
}

const KINDS = ['earthquake', 'volcano', 'flood', 'wildfire', 'cyclone', 'drought'] as const

const amberAlertClass = 'border-amber-500/50 bg-amber-500/10 text-amber-900 dark:text-amber-200'

interface RuleForm {
 name: string
 kinds: string[]
 minMagnitude: string // '' = unset
 stormWindKt: string
 alertLevels: string[]
 useArea: boolean
 watchLat: string
 watchLon: string
 radiusKm: string
 floodFlagged: boolean
 paused: boolean
}

const emptyForm: RuleForm = {
 name: '',
 kinds: [],
 minMagnitude: '',
 stormWindKt: '',
 alertLevels: [],
 useArea: false,
 watchLat: '',
 watchLon: '',
 radiusKm: '500',
 floodFlagged: false,
 paused: false,
}

function formFromRule(r: Rule): RuleForm {
 return {
  name: r.name,
  kinds: [...r.kinds],
  minMagnitude: r.minMagnitude != null ? String(r.minMagnitude) : '',
  stormWindKt: r.stormWindKt != null ? String(r.stormWindKt) : '',
  alertLevels: [...r.alertLevels],
  useArea: r.watchLat != null && r.watchLon != null,
  watchLat: r.watchLat != null ? String(r.watchLat) : '',
  watchLon: r.watchLon != null ? String(r.watchLon) : '',
  radiusKm: r.radiusKm != null ? String(r.radiusKm) : '500',
  floodFlagged: r.floodFlagged,
  paused: r.paused,
 }
}

function bodyFromForm(f: RuleForm): Record<string, unknown> {
 const num = (s: string): number | null => {
  const t = s.trim()
  if (!t) return null
  const v = Number(t)
  return Number.isFinite(v) ? v : null
 }
 return {
  name: f.name.trim(),
  kinds: f.kinds,
  minMagnitude: num(f.minMagnitude),
  stormWindKt: num(f.stormWindKt),
  alertLevels: f.alertLevels,
  watchLat: f.useArea ? num(f.watchLat) : null,
  watchLon: f.useArea ? num(f.watchLon) : null,
  radiusKm: f.useArea ? num(f.radiusKm) : null,
  floodFlagged: f.floodFlagged,
  paused: f.paused,
 }
}

function describeRule(r: Rule): string[] {
 const bits: string[] = []
 bits.push(r.kinds.length === 0 ? 'all hazard kinds' : r.kinds.join(', '))
 if (r.minMagnitude != null) bits.push(`M >= ${r.minMagnitude}`)
 if (r.stormWindKt != null) bits.push(`storm wind >= ${r.stormWindKt} kt`)
 if (r.alertLevels.length > 0) bits.push(`GDACS ${r.alertLevels.join('/')}`)
 if (r.watchLat != null && r.watchLon != null) {
  bits.push(r.radiusKm != null ? `within ${r.radiusKm} km of ${r.watchLat.toFixed(2)}, ${r.watchLon.toFixed(2)}` : `watch point ${r.watchLat.toFixed(2)}, ${r.watchLon.toFixed(2)}`)
 }
 if (r.floodFlagged) bits.push('GloFAS flagged river discharge at watch point')
 return bits
}

// ---------------------------------------------------------------- component

export function WatchAlertsPanel() {
 const { data: session } = useSession()
 const qc = useQueryClient()
 const mapCenter = useUI((s) => s.mapCenter)

 const [dialogOpen, setDialogOpen] = useState(false)
 const [editing, setEditing] = useState<Rule | null>(null)
 const [form, setForm] = useState<RuleForm>(emptyForm)
 const [confirmDelete, setConfirmDelete] = useState<Rule | null>(null)
 const [expanded, setExpanded] = useState<string | null>(null)
 const [evaluating, setEvaluating] = useState(false)
 const [evalSummary, setEvalSummary] = useState<EvalSummary | null>(null)
 const [pushState, setPushState] = useState<PushState>('default')
 const [pushBusy, setPushBusy] = useState(false)

 const signedIn = Boolean(session?.user)

 useEffect(() => {
  currentPushState().then(setPushState)
 }, [])

 const rulesQ = useQuery({
  queryKey: ['alert-rules'],
  queryFn: async () => {
   const res = await fetch('/api/alerts/rules')
   if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `HTTP ${res.status}`)
   return (await res.json()) as { rules: Rule[] }
  },
  enabled: signedIn,
 })

 const triggersQ = useQuery({
  queryKey: ['alert-triggers', expanded],
  queryFn: async () => {
   const res = await fetch(`/api/alerts/rules/${expanded}/triggers`)
   if (!res.ok) throw new Error(`HTTP ${res.status}`)
   return (await res.json()) as { triggers: RuleTrigger[] }
  },
  enabled: Boolean(signedIn && expanded),
 })

 const saveMut = useMutation({
  mutationFn: async () => {
   const body = bodyFromForm(form)
   const res = editing
    ? await fetch(`/api/alerts/rules/${editing.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
     })
    : await fetch('/api/alerts/rules', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
     })
   const data = await res.json().catch(() => ({}))
   if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
   return data
  },
  onSuccess: () => {
   qc.invalidateQueries({ queryKey: ['alert-rules'] })
   setDialogOpen(false)
   toast({ description: editing ? 'Rule updated' : 'Rule created' })
  },
  onError: (e: Error) => toast({ description: e.message, variant: 'destructive' }),
 })

 const togglePauseMut = useMutation({
  mutationFn: async (r: Rule) => {
   const body = bodyFromForm(formFromRule(r)) as Record<string, unknown>
   body.paused = !r.paused
   const res = await fetch(`/api/alerts/rules/${r.id}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
   })
   if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `HTTP ${res.status}`)
  },
  onSuccess: () => qc.invalidateQueries({ queryKey: ['alert-rules'] }),
  onError: (e: Error) => toast({ description: e.message, variant: 'destructive' }),
 })

 const deleteMut = useMutation({
  mutationFn: async (id: string) => {
   const res = await fetch(`/api/alerts/rules/${id}`, { method: 'DELETE' })
   if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `HTTP ${res.status}`)
  },
  onSuccess: () => {
   qc.invalidateQueries({ queryKey: ['alert-rules'] })
   setConfirmDelete(null)
   if (expanded && expanded === confirmDelete?.id) setExpanded(null)
   toast({ description: 'Rule deleted' })
  },
  onError: (e: Error) => toast({ description: e.message, variant: 'destructive' }),
 })

 const openCreate = () => {
  setEditing(null)
  setForm({ ...emptyForm, watchLat: mapCenter.lat.toFixed(4), watchLon: mapCenter.lng.toFixed(4) })
  setDialogOpen(true)
 }

 const openEdit = (r: Rule) => {
  setEditing(r)
  setForm(formFromRule(r))
  setDialogOpen(true)
 }

 const useMapCenter = () => {
  setForm((f) => ({ ...f, useArea: true, watchLat: mapCenter.lat.toFixed(4), watchLon: mapCenter.lng.toFixed(4) }))
 }

 const runEvaluation = async () => {
  setEvaluating(true)
  try {
   const res = await fetch('/api/alerts/evaluate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mine: true }),
   })
   const data = await res.json()
   if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
   setEvalSummary(data as EvalSummary)
   qc.invalidateQueries({ queryKey: ['alert-rules'] })
   if (expanded) qc.invalidateQueries({ queryKey: ['alert-triggers', expanded] })
  } catch (e) {
   toast({ description: e instanceof Error ? e.message : 'Evaluation failed', variant: 'destructive' })
  } finally {
   setEvaluating(false)
  }
 }

 const enablePush = async () => {
  setPushBusy(true)
  const r = await subscribeToPush()
  setPushBusy(false)
  if (r.ok) {
   setPushState('subscribed')
   toast({ description: 'This device will receive alert pushes' })
  } else {
   toast({ description: r.error ?? 'Push setup failed', variant: 'destructive' })
  }
 }

 const rules = rulesQ.data?.rules ?? []
 const activeCount = useMemo(() => rules.filter((r) => !r.paused).length, [rules])

 // ---------------------------------------------------------------- render

 if (!signedIn) {
  return (
   <div className="space-y-3">
    <Alert>
     <Bell className="h-4 w-4" />
     <AlertDescription className="text-xs">
      Sign in to create personal alert rules. A rule watches the live hazard feeds (USGS, GDACS, NOAA
      storms, GloFAS) and sends one web push per new match, deduplicated per event.
     </AlertDescription>
    </Alert>
   </div>
  )
 }

 return (
  <div className="space-y-3">
   {/* header actions */}
   <div className="flex flex-wrap items-center gap-2">
    <Button size="sm" onClick={openCreate} className="h-8">
     <Plus className="h-3.5 w-3.5" /> New rule
    </Button>
    <Button size="sm" variant="outline" onClick={runEvaluation} disabled={evaluating || activeCount === 0} className="h-8">
     {evaluating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
     Check my rules now
    </Button>
    {pushState === 'subscribed' ? (
     <Badge variant="default" className="gap-1 bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 border border-emerald-600/40">
      <BellRing className="h-3 w-3" /> push on
     </Badge>
    ) : pushState === 'unsupported' ? (
     <Badge variant="outline" className="gap-1">
      <BellOff className="h-3 w-3" /> push unsupported in this browser
     </Badge>
    ) : (
     <Button size="sm" variant="outline" onClick={enablePush} disabled={pushBusy} className="h-8">
      {pushBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bell className="h-3.5 w-3.5" />}
      Enable push on this device
     </Button>
    )}
    {pushState === 'denied' && (
     <Badge variant="outline" className="gap-1 border-amber-500/40 text-amber-700 dark:text-amber-400">
      <BellOff className="h-3 w-3" /> notifications blocked in browser settings
     </Badge>
    )}
   </div>

   {/* last evaluation summary, verbatim */}
   {evalSummary && (
    <Alert className={evalSummary.sourceErrors.length > 0 ? amberAlertClass : undefined}>
     <Zap className="h-4 w-4" />
     <AlertDescription className="text-xs space-y-1">
      <p>
       Evaluated {evalSummary.rulesEvaluated} rule{evalSummary.rulesEvaluated === 1 ? '' : 's'} against{' '}
       {evalSummary.feedItemsConsidered} live feed items: {evalSummary.triggersCreated} new trigger
       {evalSummary.triggersCreated === 1 ? '' : 's'}, {evalSummary.pushesSent} push
       {evalSummary.pushesSent === 1 ? '' : 'es'} sent
       {evalSummary.floodPointsChecked > 0 ? `, ${evalSummary.floodPointsChecked} flood point${evalSummary.floodPointsChecked === 1 ? '' : 's'} checked` : ''}.
      </p>
      {!evalSummary.pushConfigured && (
       <p className="text-amber-700 dark:text-amber-400">
        Push not configured on this deployment (missing: {evalSummary.pushMissing.join(', ')}). Triggers are
        still recorded and visible in history.
       </p>
      )}
      {evalSummary.sourceErrors.length > 0 && (
       <ul className="mt-1 list-disc pl-4">
        {evalSummary.sourceErrors.map((err, i) => (
         <li key={i}>{err}</li>
        ))}
       </ul>
      )}
     </AlertDescription>
    </Alert>
   )}

   {/* rules list */}
   {rulesQ.isLoading ? (
    <>
     <Skeleton className="h-20 w-full" />
     <Skeleton className="h-20 w-full" />
    </>
   ) : rulesQ.isError ? (
    <Alert className={amberAlertClass}>
     <AlertDescription className="text-xs">Could not load rules: {(rulesQ.error as Error).message}</AlertDescription>
    </Alert>
   ) : rules.length === 0 ? (
    <Alert>
     <Bell className="h-4 w-4" />
     <AlertDescription className="text-xs">
      No rules yet. A rule matches live hazard events by kind, magnitude, storm wind, GDACS alert level,
      a radius around a point, or GloFAS flood flags. Evaluation runs with the cron refresh loop and on
      demand via Check my rules now.
     </AlertDescription>
    </Alert>
   ) : (
    <div className="space-y-2">
     {rules.map((r) => (
      <Card key={r.id} className="py-3">
       <CardContent className="space-y-2 px-3">
        <div className="flex items-start justify-between gap-2">
         <div className="min-w-0">
          <div className="flex items-center gap-2">
           <p className="truncate text-sm font-medium">{r.name}</p>
           {r.paused ? (
            <Badge variant="outline" className="shrink-0 border-amber-500/40 text-amber-700 dark:text-amber-400">
             paused
            </Badge>
           ) : (
            <Badge variant="outline" className="shrink-0 border-emerald-600/40 text-emerald-700 dark:text-emerald-400">
             active
            </Badge>
           )}
          </div>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
           {describeRule(r).join(' | ')}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
           {r.triggerCount} trigger{r.triggerCount === 1 ? '' : 's'} total
           {r.lastTriggeredAt ? ` | last fired ${format(new Date(r.lastTriggeredAt), 'MMM d, HH:mm')}` : ' | never fired yet'}
          </p>
         </div>
         <div className="flex shrink-0 items-center gap-1">
          <Button
           variant="ghost" size="icon" className="h-7 w-7" aria-label={r.paused ? 'Resume rule' : 'Pause rule'}
           onClick={() => togglePauseMut.mutate(r)}
          >
           {r.paused ? <CirclePlay className="h-4 w-4" /> : <CirclePause className="h-4 w-4" />}
          </Button>
          <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Edit rule" onClick={() => openEdit(r)}>
           <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
           variant="ghost" size="icon" className="h-7 w-7 text-destructive" aria-label="Delete rule"
           onClick={() => setConfirmDelete(r)}
          >
           <Trash2 className="h-3.5 w-3.5" />
          </Button>
          <Button
           variant="ghost" size="icon" className="h-7 w-7" aria-label="Toggle trigger history"
           onClick={() => setExpanded(expanded === r.id ? null : r.id)}
          >
           {expanded === r.id ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </Button>
         </div>
        </div>

        {/* trigger history */}
        {expanded === r.id && (
         <div className="space-y-2 border-t pt-2">
          <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
           <History className="h-3 w-3" /> Last triggers (verbatim feed values)
          </p>
          {triggersQ.isLoading ? (
           <Skeleton className="h-12 w-full" />
          ) : triggersQ.isError ? (
           <p className="text-[11px] text-destructive">History failed: {(triggersQ.error as Error).message}</p>
          ) : (triggersQ.data?.triggers ?? []).length === 0 ? (
           <p className="text-[11px] text-muted-foreground">
            No triggers yet. The rule fires when a live feed item matches, one trigger per event ever.
           </p>
          ) : (
           <div className="space-y-1.5">
            {(triggersQ.data?.triggers ?? []).map((t) => (
             <div key={t.id} className="rounded-md border p-2 text-[11px]">
              <div className="flex items-center justify-between gap-2">
               <p className="min-w-0 truncate font-medium">{t.title}</p>
               <Badge variant="secondary" className="shrink-0 text-[10px]">{t.source}</Badge>
              </div>
              <p className="mt-0.5 text-muted-foreground">
               fired {format(new Date(t.createdAt), 'MMM d, HH:mm')}
               {t.pushedAt ? ' | push delivered' : ' | push not sent (device off or push unconfigured)'}
              </p>
              <p className="mt-0.5 text-muted-foreground">
               {t.detail.magnitude != null && <>M {String(t.detail.magnitude)} | </>}
               {t.detail.alertLevel != null && <>level {String(t.detail.alertLevel)} | </>}
               {t.detail.intensityKt != null && <>wind {String(t.detail.intensityKt)} kt | </>}
               {t.detail.classification != null && <>{String(t.detail.classification)} | </>}
               {t.detail.severityText != null && <>{String(t.detail.severityText)} | </>}
               {t.detail.lat != null && t.detail.lon != null && (
                <>{Number(t.detail.lat).toFixed(2)}, {Number(t.detail.lon).toFixed(2)} | </>
               )}
               {t.detail.flaggedDays != null && Array.isArray(t.detail.flaggedDays) && (
                <>flagged days: {(t.detail.flaggedDays as string[]).join(', ')} | </>
               )}
               {t.detail.time != null ? String(t.detail.time) : 'event time unknown'}
              </p>
              {typeof t.detail.url === 'string' && t.detail.url && (
               <a
                href={t.detail.url} target="_blank" rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 font-medium underline"
               >
                open source report <ExternalLink className="h-3 w-3" />
               </a>
              )}
             </div>
            ))}
           </div>
          )}
         </div>
        )}
       </CardContent>
      </Card>
     ))}
    </div>
   )}

   {/* create / edit dialog */}
   <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
    <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
     <DialogHeader>
      <DialogTitle>{editing ? 'Edit alert rule' : 'New alert rule'}</DialogTitle>
      <DialogDescription className="text-xs">
       The rule runs against the live USGS, GDACS, NOAA storm and GloFAS feeds every cron refresh, and
       on demand from Check my rules now.
      </DialogDescription>
     </DialogHeader>
     <div className="space-y-3 py-1">
      <div className="space-y-1">
       <Label htmlFor="rule-name" className="text-xs">Rule name</Label>
       <Input
        id="rule-name" value={form.name} placeholder="e.g. Strong quakes near Karachi"
        onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} maxLength={100}
       />
      </div>

      <div className="space-y-1.5">
       <Label className="text-xs">Hazard kinds (none checked = all kinds)</Label>
       <div className="flex flex-wrap gap-x-4 gap-y-2">
        {KINDS.map((k) => (
         <label key={k} className="flex items-center gap-1.5 text-xs capitalize">
          <Checkbox
           checked={form.kinds.includes(k)}
           onCheckedChange={(v) =>
            setForm((f) => ({
             ...f,
             kinds: v ? [...f.kinds, k] : f.kinds.filter((x) => x !== k),
            }))
           }
          />
          {k}
         </label>
        ))}
       </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
       <div className="space-y-1">
        <Label htmlFor="rule-mag" className="text-xs">Earthquake M at least</Label>
        <Input
         id="rule-mag" type="number" step="0.1" min="0" max="10" placeholder="any magnitude"
         value={form.minMagnitude} onChange={(e) => setForm((f) => ({ ...f, minMagnitude: e.target.value }))}
        />
       </div>
       <div className="space-y-1">
        <Label htmlFor="rule-wind" className="text-xs">Storm wind at least (kt)</Label>
        <Input
         id="rule-wind" type="number" step="1" min="10" max="200" placeholder="any intensity"
         value={form.stormWindKt} onChange={(e) => setForm((f) => ({ ...f, stormWindKt: e.target.value }))}
        />
       </div>
      </div>

      <div className="space-y-1.5">
       <Label className="text-xs">GDACS alert levels (none checked = any level; quakes have no level)</Label>
       <div className="flex gap-6">
        {(['RED', 'ORANGE'] as const).map((lvl) => (
         <label key={lvl} className="flex items-center gap-1.5 text-xs">
          <Checkbox
           checked={form.alertLevels.includes(lvl)}
           onCheckedChange={(v) =>
            setForm((f) => ({
             ...f,
             alertLevels: v ? [...f.alertLevels, lvl] : f.alertLevels.filter((x) => x !== lvl),
            }))
           }
          />
          {lvl}
         </label>
        ))}
       </div>
      </div>

      <div className="space-y-2 rounded-md border p-2.5">
       <div className="flex items-center justify-between">
        <Label className="flex items-center gap-1.5 text-xs">
         <Crosshair className="h-3.5 w-3.5" /> Limit to a watch area
        </Label>
        <Switch checked={form.useArea} onCheckedChange={(v) => setForm((f) => ({ ...f, useArea: v }))} />
       </div>
       {form.useArea && (
        <div className="space-y-2">
         <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
           <Label htmlFor="rule-lat" className="text-xs">Latitude</Label>
           <Input
            id="rule-lat" type="number" step="0.0001" min="-90" max="90" value={form.watchLat}
            onChange={(e) => setForm((f) => ({ ...f, watchLat: e.target.value }))}
           />
          </div>
          <div className="space-y-1">
           <Label htmlFor="rule-lon" className="text-xs">Longitude</Label>
           <Input
            id="rule-lon" type="number" step="0.0001" min="-180" max="180" value={form.watchLon}
            onChange={(e) => setForm((f) => ({ ...f, watchLon: e.target.value }))}
           />
          </div>
         </div>
         <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
           <Label htmlFor="rule-radius" className="text-xs">Radius (km, 1-5000)</Label>
           <Input
            id="rule-radius" type="number" step="1" min="1" max="5000" value={form.radiusKm}
            onChange={(e) => setForm((f) => ({ ...f, radiusKm: e.target.value }))}
           />
          </div>
          <div className="flex items-end">
           <Button type="button" variant="outline" size="sm" className="h-9 w-full" onClick={useMapCenter}>
            <Globe className="h-3.5 w-3.5" /> Use current map view
           </Button>
          </div>
         </div>
        </div>
       )}
      </div>

      <div className="flex items-center justify-between rounded-md border p-2.5">
       <Label className="flex items-center gap-1.5 text-xs">
        Flood check (GloFAS flagged discharge at the watch point)
       </Label>
       <Switch
        checked={form.floodFlagged}
        onCheckedChange={(v) => setForm((f) => ({ ...f, floodFlagged: v }))}
        disabled={!form.useArea}
       />
      </div>
      {form.floodFlagged && !form.useArea && (
       <p className="text-[11px] text-amber-700 dark:text-amber-400">
        The flood check needs a watch area with a latitude and longitude.
       </p>
      )}

      <div className="flex items-center justify-between rounded-md border p-2.5">
       <Label className="text-xs">Paused (rule stays saved but never fires)</Label>
       <Switch checked={form.paused} onCheckedChange={(v) => setForm((f) => ({ ...f, paused: v }))} />
      </div>
     </div>
     <DialogFooter>
      <Button variant="outline" size="sm" onClick={() => setDialogOpen(false)}>Cancel</Button>
      <Button
       size="sm" onClick={() => saveMut.mutate()} disabled={!form.name.trim() || saveMut.isPending}
      >
       {saveMut.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
       {editing ? 'Save changes' : 'Create rule'}
      </Button>
     </DialogFooter>
    </DialogContent>
   </Dialog>

   {/* delete confirm */}
   <AlertDialog open={Boolean(confirmDelete)} onOpenChange={(v) => !v && setConfirmDelete(null)}>
    <AlertDialogContent>
     <AlertDialogHeader>
      <AlertDialogTitle>Delete rule?</AlertDialogTitle>
      <AlertDialogDescription>
       {confirmDelete?.name} and its trigger history will be permanently deleted.
      </AlertDialogDescription>
     </AlertDialogHeader>
     <AlertDialogFooter>
      <AlertDialogCancel>Cancel</AlertDialogCancel>
      <AlertDialogAction onClick={() => confirmDelete && deleteMut.mutate(confirmDelete.id)}>
       Delete
      </AlertDialogAction>
     </AlertDialogFooter>
    </AlertDialogContent>
   </AlertDialog>
  </div>
 )
}
