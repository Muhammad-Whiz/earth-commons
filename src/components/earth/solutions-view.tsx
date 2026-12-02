// Earth Solutions: 40 GIS industry verticals catalog. Integration: render <SolutionsView /> from src/app/page.tsx for dept id 'solutions'.
'use client'

import { useMemo, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
 ExternalLink,
 MapPin,
 Search,
 Ambulance,
 Boxes,
 Building2,
 BusFront,
 CloudRain,
 CloudSun,
 Crosshair,
 DoorOpen,
 Droplets,
 Flame,
 Fuel,
 HardHat,
 HeartPulse,
 House,
 LandPlot,
 Landmark,
 Leaf,
 MapPinned,
 PawPrint,
 Pickaxe,
 Plane,
 RadioTower,
 Recycle,
 Satellite,
 Scroll,
 Shield,
 Ship,
 Siren,
 Sprout,
 Store,
 TreeDeciduous,
 TreePine,
 Tractor,
 TrafficCone,
 Truck,
 Umbrella,
 Users,
 Waves,
 Wind,
 Zap,
 type LucideIcon,
} from 'lucide-react'
import {
 CATEGORIES,
 INDUSTRIES,
 type Industry,
 type PlatformStatus,
} from '@/lib/solutions-data'
import { ShareLinkButton } from '@/components/earth/share-button'
import { cn } from '@/lib/utils'

// Compile-time icon validation: every `icon` name in solutions-data.ts must
// resolve to a real lucide-react export here (plus a runtime guard fallback).
const ICONS: Record<string, LucideIcon> = {
 Building2,
 TrafficCone,
 BusFront,
 Droplets,
 Zap,
 RadioTower,
 Fuel,
 Wind,
 HardHat,
 Plane,
 Leaf,
 TreePine,
 Waves,
 CloudSun,
 Pickaxe,
 Ship,
 Tractor,
 PawPrint,
 Recycle,
 Sprout,
 Siren,
 CloudRain,
 Flame,
 Shield,
 Ambulance,
 Crosshair,
 LandPlot,
 Users,
 HeartPulse,
 TreeDeciduous,
 House,
 Store,
 Truck,
 Umbrella,
 Landmark,
 Scroll,
 MapPinned,
 Satellite,
 Boxes,
 DoorOpen,
}

function getIcon(name: string): LucideIcon {
 return ICONS[name] ?? MapPin
}

function StatusBadge({ status }: { status: PlatformStatus }) {
 if (status === 'live') {
 return (
 <Badge className="border-transparent bg-emerald-600 text-white hover:bg-emerald-600">
 LIVE
 </Badge>
 )
 }
 if (status === 'partial') {
 return (
 <Badge className="border-transparent bg-amber-500 text-amber-950 hover:bg-amber-500">
 PARTIAL
 </Badge>
 )
 }
 return <Badge variant="outline">NEXT</Badge>
}

export function SolutionsView() {
 const [query, setQuery] = useState('')
 const [category, setCategory] = useState<'All' | Industry['category']>('All')

 const counts = useMemo(() => {
 const byCategory: Record<string, number> = { All: INDUSTRIES.length }
 for (const c of CATEGORIES) byCategory[c] = 0
 for (const i of INDUSTRIES) byCategory[i.category] += 1
 const live = INDUSTRIES.filter((i) => i.platform.status === 'live').length
 const partial = INDUSTRIES.filter((i) => i.platform.status === 'partial').length
 const next = INDUSTRIES.filter((i) => i.platform.status === 'next').length
 return { byCategory, live, partial, next }
 }, [])

 const filtered = useMemo(() => {
 const q = query.trim().toLowerCase()
 return INDUSTRIES.filter((i) => {
 const inCategory = category === 'All' || i.category === category
 if (!inCategory) return false
 if (!q) return true
 return `${i.name} ${i.blurb}`.toLowerCase().includes(q)
 })
 }, [query, category])

 return (
 <div className="flex-1 min-h-0 overflow-y-auto scroll-slim p-4">
 <div className="max-w-6xl mx-auto space-y-5">
 {/* HEADER */}
 <section aria-label="Earth Solutions header">
 <h2 className="text-xl font-semibold">Earth Solutions: 40 industries, one platform</h2>
 <p className="text-sm text-muted-foreground mt-1">
 Each vertical maps to what is live today and the free/open stack it will run on:
 nothing here is faked.
 </p>
 </section>

 {/* CONTROLS */}
 <div className="space-y-3">
 <div className="relative max-w-xl">
 <Search
 className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
 aria-hidden
 />
 <Input
 type="search"
 value={query}
 onChange={(e) => setQuery(e.target.value)}
 placeholder="Search industries, name or what GIS does there..."
 className="pl-8"
 aria-label="Search industries by name or description"
 />
 </div>
 <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by category">
 {(['All', ...CATEGORIES] as const).map((c) => {
 const active = category === c
 return (
 <button
 key={c}
 type="button"
 onClick={() => setCategory(c)}
 aria-pressed={active}
 className={cn(
 'rounded-full border px-3 py-1 text-xs transition-colors min-h-[28px]',
 active
 ? 'bg-primary text-primary-foreground border-transparent'
 : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
 )}
 >
 {c}
 <span className="ml-1 opacity-70">{counts.byCategory[c] ?? 0}</span>
 </button>
 )
 })}
 </div>
 </div>

 {/* STATS ROW */}
 <div
 className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground"
 role="status"
 >
 <span className="font-medium text-foreground">{INDUSTRIES.length} industries</span>
 <span className="flex items-center gap-1.5">
 <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden />
 {counts.live} live
 </span>
 <span className="flex items-center gap-1.5">
 <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden />
 {counts.partial} partial
 </span>
 <span className="flex items-center gap-1.5">
 <span className="h-2 w-2 rounded-full border border-muted-foreground" aria-hidden />
 {counts.next} next
 </span>
 <span>
 showing {filtered.length} of {INDUSTRIES.length}
 </span>
 </div>

 {/* CARD GRID */}
 {filtered.length === 0 ? (
 <div className="rounded-lg border border-dashed p-8 text-center">
 <p className="text-sm text-muted-foreground">
 No industries match, try a different term or clear the filters.
 </p>
 <button
 type="button"
 onClick={() => {
 setQuery('')
 setCategory('All')
 }}
 className="mt-3 text-xs font-medium underline underline-offset-4 hover:text-foreground"
 >
 Clear search and filters
 </button>
 </div>
 ) : (
 <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
 {filtered.map((ind) => {
 const Icon = getIcon(ind.icon)
 return (
 <Card key={ind.id} className="flex flex-col gap-0">
 <CardHeader className="pb-2">
 <div className="flex items-start justify-between gap-2">
 <div className="flex items-center gap-2 min-w-0">
 <span
 className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary"
 aria-hidden
 >
 <Icon className="h-4 w-4" />
 </span>
 <CardTitle className="text-sm leading-tight">{ind.name}</CardTitle>
 </div>
 <StatusBadge status={ind.platform.status} />
 </div>
 <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground/80 pt-1">
 {ind.category}
 </p>
 </CardHeader>
 <CardContent className="flex flex-1 flex-col gap-2.5">
 <p className="text-xs text-muted-foreground">{ind.blurb}</p>
 <div className="rounded-md border bg-muted/30 p-2.5 space-y-1">
 <p className="text-[11px] font-medium">
 <span className="sr-only">Served by: </span>via {ind.platform.via}
 </p>
 <p className="text-[11px] text-muted-foreground">{ind.platform.note}</p>
 </div>
 <div className="mt-auto flex flex-col gap-2">
 <div className="flex flex-wrap gap-1.5" aria-label={`Tools for ${ind.name}`}>
 {ind.tools.map((t) => (
 <a
 key={t.url}
 href={t.url}
 target="_blank"
 rel="noreferrer"
 className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
 >
 {t.name}
 <ExternalLink className="h-3 w-3" aria-hidden />
 </a>
 ))}
 </div>
 <div>
 <ShareLinkButton
 kind="solutions_dossier"
 label={`Share ${ind.name} dossier`}
 buildPayload={() => ({ industryId: ind.id })}
 />
 </div>
 </div>
 </CardContent>
 </Card>
 )
 })}
 </div>
 )}

 {/* LEGEND / HONESTY FOOTER */}
 <p className="text-[11px] text-muted-foreground">
 How to read this: <span className="font-medium text-foreground">LIVE</span> = a named
 department serves this vertical today ·{' '}
 <span className="font-medium text-foreground">PARTIAL</span> = a real capability runs
 today and the linked free/open stack completes it ·{' '}
 <span className="font-medium text-foreground">NEXT</span> = planned, with the free/open
 tools already linked. All external tools are free or freemium at their official domains.
 No capability on this page is faked.
 </p>
 </div>
 </div>
 )
}
