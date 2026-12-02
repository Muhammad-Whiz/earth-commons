'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
 Database, ExternalLink, Search, ShieldCheck, AlertTriangle,
 CircleHelp, Star, Globe2, Satellite, CloudRain, Mountain, Users, Landmark, Building2,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'

// ---------- types ----------

interface Dataset {
 id: string
 slug: string
 title: string
 geomType?: string | null
 description?: string | null
 tags: string[]
 liveInApp: boolean
}

interface Source {
 id: string
 slug: string
 title: string
 provider: string
 officialUrl: string
 licenseName: string
 attributionText: string
 category: string
 recommendation: string
 notes?: string | null
 status: string
 datasets: Dataset[]
}

interface CatalogueResponse {
 sources: Source[]
 totals: { sources: number; datasets: number; live: number }
}

const CATEGORIES: { id: string; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
 { id: 'all', label: 'All', icon: Globe2 },
 { id: 'open_geodata', label: 'Open geodata', icon: Database },
 { id: 'satellite', label: 'Satellite & EO', icon: Satellite },
 { id: 'climate', label: 'Climate & environment', icon: CloudRain },
 { id: 'hazards', label: 'Geology & hazards', icon: Mountain },
 { id: 'population', label: 'Population & development', icon: Users },
 { id: 'historical', label: 'Historical maps', icon: Landmark },
 { id: 'services', label: 'Commercial services', icon: Building2 },
]

const RECO: Record<string, { label: string; cls: string; icon: React.ComponentType<{ className?: string }> }> = {
 adopt: { label: 'ADOPT', cls: 'bg-green-100 text-green-800 border-green-300 dark:bg-green-950/60 dark:text-green-300 dark:border-green-800', icon: ShieldCheck },
 investigate: { label: 'INVESTIGATE', cls: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800', icon: CircleHelp },
 avoid: { label: 'AVOID', cls: 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800', icon: AlertTriangle },
 optional: { label: 'OPTIONAL', cls: 'bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800', icon: Star },
}

const GEOM: Record<string, string> = {
 point: 'point', line: 'line', polygon: 'polygon', raster: 'raster', table: 'table',
}

function SourceCard({ s }: { s: Source }) {
 const [open, setOpen] = useState(false)
 const reco = RECO[s.recommendation] ?? RECO.investigate
 const RecoIcon = reco.icon
 return (
 <Card className="overflow-hidden">
 <CardHeader className="pb-2">
 <CardTitle className="text-sm flex flex-wrap items-center gap-2">
 <span>{s.title}</span>
 <Badge variant="outline" className={`text-[10px] px-1.5 ${reco.cls}`}>
 <RecoIcon className="h-3 w-3" /> {reco.label}
 </Badge>
 <span className="text-xs text-muted-foreground font-normal">{s.provider}</span>
 <span className="ml-auto flex items-center gap-1">
 {s.datasets.some((d) => d.liveInApp) && (
 <Badge className="text-[10px] bg-primary/15 text-primary border-primary/30 hover:bg-primary/15" variant="outline">
 live in app
 </Badge>
 )}
 </span>
 </CardTitle>
 </CardHeader>
 <CardContent className="space-y-2.5">
 <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
 <Badge variant="secondary" className="text-[10px]">{s.licenseName}</Badge>
 <a
 href={s.officialUrl}
 target="_blank"
 rel="noreferrer"
 className="inline-flex items-center gap-1 hover:text-foreground underline underline-offset-2"
 >
 official site <ExternalLink className="h-3 w-3" />
 </a>
 <span className="font-mono text-[10px]">attribution: {s.attributionText}</span>
 </div>

 {s.datasets.length > 0 && (
 <div className="flex flex-wrap gap-1.5">
 {s.datasets.map((d) => (
 <Badge
 key={d.id}
 variant={d.liveInApp ? 'default' : 'outline'}
 className="text-[10px] gap-1 font-normal"
 title={d.description ?? undefined}
 >
 {d.geomType && <span className="font-mono opacity-70">{GEOM[d.geomType] ?? d.geomType}</span>}
 {d.title}
 {d.liveInApp && <span className="ml-0.5 h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />}
 </Badge>
 ))}
 </div>
 )}

 <Button variant="ghost" size="sm" className="h-6 px-2 text-xs text-muted-foreground" onClick={() => setOpen(!open)}>
 {open ? 'Hide verified facts' : 'Verified facts & licence notes'}
 </Button>
 {open && (
 <div className="text-xs text-muted-foreground space-y-2">
 <Separator />
 <p className="leading-relaxed">{s.notes}</p>
 <p className="font-mono text-[10px]">status: {s.status} · category: {s.category} · register verified 2026-11-20</p>
 </div>
 )}
 </CardContent>
 </Card>
 )
}

export function LibraryView() {
 const [category, setCategory] = useState('all')
 const [q, setQ] = useState('')

 const { data, isLoading, isError } = useQuery<CatalogueResponse>({
 queryKey: ['catalogue', category],
 queryFn: async () => {
 const r = await fetch(`/api/catalogue?category=${category}`)
 if (!r.ok) throw new Error('catalogue request failed')
 return r.json()
 },
 })

 const sources = (data?.sources ?? []).filter((s) => {
 if (!q.trim()) return true
 const needle = q.toLowerCase()
 return (
 s.title.toLowerCase().includes(needle) ||
 s.provider.toLowerCase().includes(needle) ||
 s.notes?.toLowerCase().includes(needle) ||
 s.datasets.some((d) => d.title.toLowerCase().includes(needle) || d.tags.some((t) => t.includes(needle)))
 )
 })

 return (
 <div className="flex-1 min-h-0 flex flex-col">
 <div className="px-4 pb-2 space-y-2">
 <p className="text-sm text-muted-foreground max-w-3xl">
 The Data Library mirrors our <span className="text-foreground font-medium">verified research register</span>:
 every provider with its real licence, required attribution and our integration recommendation. Entries marked{' '}
 <span className="inline-flex items-center gap-1 text-primary font-medium">live in app</span> load real data
 inside EARTH COMMONS today; the rest are next in the roadmap, not faked.
 </p>
 <div className="flex flex-wrap items-center gap-2">
 {CATEGORIES.map((c) => {
 const Icon = c.icon
 return (
 <button
 key={c.id}
 onClick={() => setCategory(c.id)}
 className={`inline-flex items-center gap-1.5 text-xs rounded-full border px-3 py-1.5 transition-colors ${
 category === c.id ? 'bg-primary text-primary-foreground border-primary' : 'hover:bg-accent'
 }`}
 >
 <Icon className="h-3.5 w-3.5" /> {c.label}
 </button>
 )
 })}
 <div className="relative ml-auto w-full sm:w-64">
 <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
 <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search catalogue…" className="h-8 pl-8 text-xs" />
 </div>
 </div>
 {data && (
 <p className="text-xs text-muted-foreground">
 {data.totals.sources} providers · {data.totals.datasets} datasets · {data.totals.live} live in app
 </p>
 )}
 </div>

 <ScrollArea className="flex-1 min-h-0 px-4 pb-4">
 {isLoading ? (
 <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
 {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
 </div>
 ) : isError ? (
 <Card className="border-dashed">
 <CardContent className="py-10 text-center text-sm text-muted-foreground">
 <AlertTriangle className="h-6 w-6 mx-auto mb-2 text-destructive" />
 Could not load the catalogue, try refreshing.
 </CardContent>
 </Card>
 ) : sources.length === 0 ? (
 <Card className="border-dashed">
 <CardContent className="py-10 text-center text-sm text-muted-foreground">
 Nothing matches &ldquo;{q}&rdquo; in this category.
 </CardContent>
 </Card>
 ) : (
 <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pb-6">
 {sources.map((s) => <SourceCard key={s.id} s={s} />)}
 </div>
 )}
 </ScrollArea>
 </div>
 )
}

