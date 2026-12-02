'use client'

// Earth Atlas: Layers drawer.
// Right-side sheet: searchable base-map radio cards + overlay rows grouped by
// Weather / Hazards / Infrastructure / Terrain, with LIVE badges, honest error
// chips, opacity sliders, and the animated rain-radar transport.

import { useMemo, useState } from 'react'
import {
 Sheet,
 SheetContent,
 SheetDescription,
 SheetHeader,
 SheetTitle,
} from '@/components/ui/sheet'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { Slider } from '@/components/ui/slider'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import {
 Tooltip,
 TooltipContent,
 TooltipProvider,
 TooltipTrigger,
} from '@/components/ui/tooltip'
import {
 Loader2,
 Layers,
 Pause,
 Play,
 RefreshCw,
 Search,
 TriangleAlert,
 KeyRound,
 ShieldCheck,
 Trash2,
} from 'lucide-react'
import {
 BASEMAPS,
 BASEMAP_GROUPS,
 OVERLAYS,
 OVERLAY_GROUPS,
 type BasemapDef,
 type OverlayDef,
 type TileKeys,
} from './atlas-layers'
import { type AtlasDatasetLayer } from '@/lib/store'
import { useUI } from '@/lib/store'

export interface RainPanelState {
 /** animation frames (epoch seconds) or null while not fetched */
 frames: number[] | null
 frameIndex: number
 playing: boolean
 loading: boolean
}

export interface AtlasLayerPanelProps {
 open: boolean
 onOpenChange: (open: boolean) => void
 basemapId: string
 onSelectBasemap: (id: string) => void
 /** client-safe tile keys (maptiler/stadia/geoapify/tomtom/openweather/firms/mapillary) */
 tileKeys: TileKeys
 overlayEnabled: Record<string, boolean>
 overlayOpacity: Record<string, number>
 overlayError: Record<string, string>
 onToggleOverlay: (id: string, on: boolean) => void
 onOpacityChange: (id: string, value: number) => void
 rain: RainPanelState
 onRainFrameIndex: (index: number) => void
 onRainPlayPause: () => void
 onRainRefresh: () => void
 /** V3 Phase 11: uploaded datasets currently rendered as Atlas layers */
 datasets?: AtlasDatasetLayer[]
 onToggleDataset?: (id: string) => void
 onRemoveDataset?: (id: string) => void
}

function matches(def: { label: string; note: string; group: string }, q: string): boolean {
 if (!q) return true
 const needle = q.toLowerCase()
 return (
 def.label.toLowerCase().includes(needle) ||
 def.note.toLowerCase().includes(needle) ||
 def.group.toLowerCase().includes(needle)
 )
}

function LiveBadge({ live }: { live: boolean }) {
 return live ? (
 <Badge className="bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 border border-emerald-600/40 px-1.5 py-0 text-[10px] font-semibold tracking-wide">
 LIVE
 </Badge>
 ) : (
 <Badge variant="outline" className="px-1.5 py-0 text-[10px] font-medium tracking-wide text-muted-foreground">
 STATIC
 </Badge>
 )
}

function ErrorChip({ message }: { message: string }) {
 return (
 <TooltipProvider delayDuration={150}>
 <Tooltip>
 <TooltipTrigger asChild>
 <Badge variant="destructive" className="gap-1 px-1.5 py-0 text-[10px] font-semibold">
 <TriangleAlert className="h-3 w-3" /> tiles failing
 </Badge>
 </TooltipTrigger>
 <TooltipContent side="top" className="max-w-[240px] text-xs">
 {message}
 </TooltipContent>
 </Tooltip>
 </TooltipProvider>
 )
}

function LegendDots({ legend }: { legend: NonNullable<OverlayDef['legend']> }) {
 return (
 <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
 {legend.map((l) => (
 <span key={l.label} className="flex items-center gap-1 text-[10px] text-muted-foreground">
 <span aria-hidden className="h-2 w-2 rounded-full border border-black/10" style={{ backgroundColor: l.color }} />
 {l.label}
 </span>
 ))}
 </span>
 )
}

export function AtlasLayerPanel(props: AtlasLayerPanelProps) {
 const {
 open,
 onOpenChange,
 basemapId,
 onSelectBasemap,
 tileKeys,
 overlayEnabled,
 overlayOpacity,
 overlayError,
 onToggleOverlay,
 onOpacityChange,
 rain,
 onRainFrameIndex,
 onRainPlayPause,
 onRainRefresh,
 datasets,
 onToggleDataset,
 onRemoveDataset,
 } = props

 const [query, setQuery] = useState('')
 const setDept = useUI((s) => s.setDept)

 const basemaps = useMemo(() => BASEMAPS.filter((b) => matches(b, query)), [query])
 const overlays = useMemo(() => OVERLAYS.filter((o) => matches(o, query)), [query])

 const liveCount = OVERLAYS.filter((o) => o.live && overlayEnabled[o.id]).length

 const renderBasemapCard = (b: BasemapDef) => {
 const needsKey = !!b.keyProvider && !tileKeys[b.keyProvider]
 const selected = basemapId === b.id
 const card = (
 <button
 type="button"
 disabled={needsKey}
 onClick={() => onSelectBasemap(b.id)}
 aria-pressed={selected}
 className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors min-h-[44px] ${
 selected
 ? 'border-primary bg-primary/10'
 : needsKey
 ? 'border-dashed opacity-60'
 : 'hover:bg-accent'
 }`}
 >
 <span
 aria-hidden
 className="h-4 w-4 shrink-0 rounded-full border border-black/15 dark:border-white/20"
 style={{ backgroundColor: b.dot }}
 />
 <span className="min-w-0 flex-1">
 <span className="flex items-center gap-1.5 text-sm font-medium leading-tight">
 {b.label}
 </span>
 <span className="block truncate text-[11px] text-muted-foreground">{b.note}</span>
 </span>
 {selected && <Badge className="bg-primary text-primary-foreground px-1.5 py-0 text-[10px]">active</Badge>}
 </button>
 )
 if (!needsKey) return <div key={b.id}>{card}</div>
 return (
 <TooltipProvider key={b.id} delayDuration={150}>
 <Tooltip>
 <TooltipTrigger asChild>
 <div>{card}</div>
 </TooltipTrigger>
 <TooltipContent side="top" className="max-w-[260px] text-xs flex items-center gap-1.5">
 <KeyRound className="h-3 w-3 shrink-0" />
 add key in the Key Vault (admin) or re-paste env
 </TooltipContent>
 </Tooltip>
 </TooltipProvider>
 )
 }

 const renderOverlayRow = (o: OverlayDef) => {
 const enabled = !!overlayEnabled[o.id]
 const opacity = overlayOpacity[o.id] ?? o.defaultOpacity
 const error = overlayError[o.id]
 const needsKey = !!o.keyProvider && !tileKeys[o.keyProvider]
 return (
 <div key={o.id} className={`rounded-lg border px-3 py-2.5 ${enabled ? 'bg-accent/40' : ''}`}>
 <div className="flex items-center gap-2.5">
 <Switch
 checked={enabled}
 onCheckedChange={(v) => onToggleOverlay(o.id, v)}
 aria-label={`Toggle ${o.label}`}
 />
 <span
 aria-hidden
 className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/10"
 style={{ backgroundColor: o.dot }}
 />
 <div className="min-w-0 flex-1">
 <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium leading-tight">
 {o.label} <LiveBadge live={o.live} />
 {needsKey && (
 <TooltipProvider delayDuration={150}>
 <Tooltip>
 <TooltipTrigger asChild>
 <Badge variant="outline" className="gap-1 border-amber-600/40 bg-amber-500/10 px-1.5 py-0 text-[10px] text-amber-700 dark:text-amber-400">
 <KeyRound className="h-3 w-3" /> needs key
 </Badge>
 </TooltipTrigger>
 <TooltipContent side="top" className="max-w-[240px] text-xs flex items-center gap-1.5">
 <KeyRound className="h-3 w-3 shrink-0" />
 add the key in the Key Vault (admin), it activates instantly, no redeploy
 </TooltipContent>
 </Tooltip>
 </TooltipProvider>
 )}
 {o.id === 'rain' && rain.loading && enabled && (
 <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />
 )}
 </div>
 <div className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{o.note}</div>
 {o.legend && (
 <div className="mt-1">
 <LegendDots legend={o.legend} />
 </div>
 )}
 <div className="mt-0.5 text-[10px] leading-snug text-muted-foreground/80" dangerouslySetInnerHTML={{ __html: o.attribution }} />
 </div>
 </div>

 {error && (
 <div className="mt-2">
 <ErrorChip message={error} />
 </div>
 )}

 {/* rain radar transport */}
 {o.id === 'rain' && enabled && (
 <div className="mt-2.5 space-y-2">
 <div className="flex items-center gap-2">
 <Button
 variant="outline"
 size="icon"
 className="h-9 w-9 shrink-0"
 onClick={onRainPlayPause}
 disabled={!rain.frames}
 aria-label={rain.playing ? 'Pause radar animation' : 'Play radar animation'}
 >
 {rain.playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
 </Button>
 <Slider
 className="flex-1"
 min={0}
 max={Math.max(0, (rain.frames?.length ?? 1) - 1)}
 step={1}
 value={[Math.min(rain.frameIndex, Math.max(0, (rain.frames?.length ?? 1) - 1))]}
 onValueChange={(v) => onRainFrameIndex(v[0] ?? 0)}
 disabled={!rain.frames}
 aria-label="Radar frame"
 />
 <span className="w-[70px] shrink-0 text-right font-mono text-[11px] text-muted-foreground">
 {rain.frames && rain.frames[rain.frameIndex]
 ? new Date(rain.frames[rain.frameIndex] * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
 : '--:--'}
 </span>
 <Button
 variant="ghost"
 size="icon"
 className="h-9 w-9 shrink-0"
 onClick={onRainRefresh}
 aria-label="Refresh radar frames"
 >
 <RefreshCw className="h-4 w-4" />
 </Button>
 </div>
 {rain.frames && (
 <p className="text-[10px] text-muted-foreground">
 {rain.frameIndex + 1}/{rain.frames.length} frames · 400 ms interval · latest frame = nowcast edge
 </p>
 )}
 </div>
 )}

 {/* opacity slider (raster + events + rain overlays) */}
 {enabled && o.kind !== 'reference' && (
 <div className="mt-2.5 flex items-center gap-3">
 <span className="text-[11px] text-muted-foreground">opacity</span>
 <Slider
 className="flex-1"
 min={0.05}
 max={1}
 step={0.05}
 value={[opacity]}
 onValueChange={(v) => onOpacityChange(o.id, v[0] ?? o.defaultOpacity)}
 aria-label={`${o.label} opacity`}
 />
 <span className="w-9 text-right font-mono text-[11px] text-muted-foreground">
 {Math.round(opacity * 100)}%
 </span>
 </div>
 )}
 </div>
 )
 }

 return (
 <Sheet open={open} onOpenChange={onOpenChange}>
 <SheetContent
 side="right"
 className="w-full gap-0 p-0 sm:max-w-[340px] lg:w-[340px]"
 >
 <SheetHeader className="border-b pb-3">
 <SheetTitle className="flex items-center gap-2 text-base">
 <Layers className="h-4 w-4 text-primary" /> Layers
 </SheetTitle>
 <SheetDescription className="text-xs">
 Base maps + live overlays. Every feed is attributed on the map.
 </SheetDescription>
 <div className="relative pt-1">
 <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
 <Input
 value={query}
 onChange={(e) => setQuery(e.target.value)}
 placeholder="Filter layers..."
 className="h-9 pl-8"
 aria-label="Filter layers"
 />
 </div>
 </SheetHeader>

 <div className="scroll-slim flex-1 overflow-y-auto px-4 py-3" style={{ maxHeight: 'calc(100vh - 190px)' }}>
 {/* BASE MAPS */}
 <section aria-label="Base maps" className="space-y-2">
 <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Base maps</h3>
 {BASEMAP_GROUPS.map((group) => {
 const items = basemaps.filter((b) => b.group === group)
 if (items.length === 0) return null
 return (
 <div key={group} className="space-y-1.5">
 <div className="pt-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground/70">
 {group}
 </div>
 {items.map(renderBasemapCard)}
 </div>
 )
 })}
 {basemaps.length === 0 && (
 <p className="py-2 text-xs text-muted-foreground">No base maps match “{query}”.</p>
 )}
 </section>

 <Separator className="my-4" />

 {/* OVERLAYS */}
 <section aria-label="Overlays" className="space-y-2">
 <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Overlays</h3>
 {OVERLAY_GROUPS.map((group) => {
 const items = overlays.filter((o) => o.group === group)
 if (items.length === 0) return null
 return (
 <div key={group} className="space-y-1.5">
 <div className="pt-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground/70">
 {group}
 </div>
 {items.map(renderOverlayRow)}
 </div>
 )
 })}
 {overlays.length === 0 && (
 <p className="py-2 text-xs text-muted-foreground">No overlays match “{query}”.</p>
 )}
 </section>

 {/* V3 PHASE 11: UPLOADED DATASETS */}
 {datasets && datasets.length > 0 && (
 <section aria-label="Uploaded datasets" className="space-y-2">
 <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">My datasets</h3>
 <p className="text-[10px] text-muted-foreground">
 Uploaded in Workspace, click a feature for its properties. Manage uploads in the Workspace Datasets tab.
 </p>
 {datasets.map((ds, i) => (
 <div key={ds.id} className="flex items-center gap-2 rounded-lg border px-3 py-2">
 <span
 aria-hidden
 className="h-3 w-3 shrink-0 rounded-full"
 style={{ backgroundColor: ['#0ea5e9', '#f97316', '#8b5cf6', '#10b981', '#ef4444', '#eab308'][i % 6] }}
 />
 <div className="min-w-0 flex-1">
 <p className="truncate text-xs font-medium">{ds.name}</p>
 <p className="text-[10px] text-muted-foreground">{ds.fc.features.length} features</p>
 </div>
 <Switch
 checked={ds.visible}
 onCheckedChange={() => onToggleDataset?.(ds.id)}
 aria-label={`Toggle dataset ${ds.name}`}
 />
 <Button
 variant="ghost"
 size="icon"
 className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
 aria-label={`Remove dataset layer ${ds.name}`}
 onClick={() => onRemoveDataset?.(ds.id)}
 >
 <Trash2 className="h-3.5 w-3.5" />
 </Button>
 </div>
 ))}
 </section>
 )}
 </div>

 {/* FOOTER */}
 <div className="border-t px-4 py-2.5">
 <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
 <span>
 {liveCount > 0 ? `${liveCount} live layer${liveCount === 1 ? '' : 's'} active` : 'No live layers active'} · all feeds attributed on-map
 </span>
 <Button
 variant="ghost"
 size="sm"
 className="h-8 shrink-0 gap-1 px-2 text-[11px]"
 onClick={() => setDept('coverage')}
 >
 <ShieldCheck className="h-3 w-3" /> Build Status
 </Button>
 </div>
 </div>
 </SheetContent>
 </Sheet>
 )
}
