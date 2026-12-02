'use client';

// Geo News: search news by place, hazards tagged by headline keywords (Phase 3).
// Integration: render <GeoNewsView /> from src/app/page.tsx for the GEO NEWS department.
// Honesty rules: real Nominatim + GDELT data only, failures surface verbatim,
// the hazard summary is media frequency (not ground truth) and says so, and
// stories are pinned at place level because GDELT has no per-article coordinates.
import 'maplibre-gl/dist/maplibre-gl.css';

import { useEffect, useRef, useState } from 'react';
import type {
 GeoJSONSource,
 Map as MaplibreMap,
 StyleSpecification,
} from 'maplibre-gl';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import {
 Download,
 Copy,
 ExternalLink,
 Loader2,
 MapPin,
 Newspaper,
 RefreshCw,
 Search,
 TriangleAlert,
} from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { copyText } from '@/lib/clipboard';

// ---------------------------------------------------------------- types

export interface GeoNewsItem {
 title: string;
 url: string;
 domain?: string;
 date?: string;
 tag: string;
}

export interface GeoNewsData {
 place: {
  name: string;
  lat: number | null;
  lon: number | null;
  country: string | null;
  state: string | null;
  city: string | null;
  source: string;
 };
 window: string | null;
 items: GeoNewsItem[];
 summary: {
  counts: Record<string, number>;
  total: number;
  biggestThreat: string | null;
  note: string;
 };
 sourceErrors: string[];
 fetchedAt: number;
 attribution: Record<string, string>;
}

// ---------------------------------------------------------------- constants

const EXAMPLES = ['Karachi', 'Punjab', 'Jakarta', 'California'] as const;

const WORLD_CENTER: [number, number] = [45, 20]; // [lng, lat], world view until a place resolves
const WORLD_ZOOM = 1.6;
const PLACE_ZOOM = 4;

const OSM_ATTR =
 '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';

// keyless OSM raster style, same minimal pattern as the Earth Watch map
function newsStyle(): StyleSpecification {
 return {
  version: 8,
  glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
  sources: {
   osm: {
    type: 'raster',
    tiles: ['https://a.tile.openstreetmap.org/{z}/{x}/{y}.png'],
    tileSize: 256,
    maxzoom: 19,
    attribution: OSM_ATTR,
   },
  },
  layers: [{ id: 'bg-osm', type: 'raster', source: 'osm' }],
 }
}

const EMPTY_FC: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }

const TAG_BADGE: Record<string, string> = {
 flood: 'bg-sky-600/15 text-sky-700 dark:text-sky-400 border-sky-600/40',
 quake: 'bg-amber-600/15 text-amber-700 dark:text-amber-400 border-amber-600/40',
 storm: 'bg-indigo-600/15 text-indigo-700 dark:text-indigo-400 border-indigo-600/40',
 fire: 'bg-orange-600/15 text-orange-700 dark:text-orange-400 border-orange-600/40',
 drought: 'bg-yellow-700/15 text-yellow-800 dark:text-yellow-400 border-yellow-700/40',
 landslide: 'bg-stone-600/15 text-stone-700 dark:text-stone-400 border-stone-600/40',
 conflict: 'bg-red-600/15 text-red-700 dark:text-red-400 border-red-600/40',
 infrastructure: 'bg-slate-600/15 text-slate-700 dark:text-slate-400 border-slate-600/40',
 policy: 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 border-emerald-600/40',
 general: 'bg-muted text-muted-foreground border-border',
}

const amberAlertClass = 'border-amber-500/50 bg-amber-500/10 text-amber-900 dark:text-amber-200'

// ---------------------------------------------------------------- helpers

function dateOnly(iso: string | undefined): string {
 if (!iso) return 'date unknown'
 const t = Date.parse(iso)
 if (!Number.isFinite(t)) return iso
 return new Date(t).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' })
}

function clockTime(ts: number): string {
 return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

/** Export the story list as a real Markdown file, client-side, no fake data. */
function exportMarkdown(d: GeoNewsData): void {
 // strip characters that break Markdown links, keep the headline readable
 const escMd = (s: string) => s.replace(/[[\]()\\`>]/g, ' ').replace(/\s+/g, ' ').trim()
 const coords =
  d.place.lat != null && d.place.lon != null
   ? ` (${d.place.lat.toFixed(4)}, ${d.place.lon.toFixed(4)})`
   : ''
 const lines: string[] = []
 lines.push(`# Geo News: ${escMd(d.place.name)}`)
 lines.push('')
 lines.push(`Place: ${escMd(d.place.name)}${coords} | resolved by ${escMd(d.place.source)}`)
 lines.push(`Window searched: ${d.window ? `freshest GDELT window with articles: ${d.window}` : 'no window returned articles'}`)
 lines.push(`Fetched: ${new Date(d.fetchedAt).toISOString()}`)
 lines.push('')
 lines.push(`Stories: ${d.summary.total} | Biggest current threat: ${d.summary.biggestThreat ?? 'none detected'}`)
 if (d.sourceErrors.length) {
  lines.push('')
  lines.push('Source errors (verbatim):')
  for (const e of d.sourceErrors) lines.push(`- ${e}`)
 }
 lines.push('')
 lines.push('Note: hazard tags and the biggest current threat are computed from headline keyword frequency: media frequency, not ground truth. Stories are tagged at place level; GDELT has no per-article coordinates.')
 lines.push('')
 for (const it of d.items) {
  lines.push(`- [${escMd(it.title)}](${it.url})`)
  lines.push(`  - ${it.domain ?? 'domain unknown'} | ${it.date ?? 'date unknown'} | tag: ${it.tag}`)
 }
 lines.push('')
 lines.push(`Sources: ${Object.values(d.attribution).join(' | ')}.`)
 const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' })
 const url = URL.createObjectURL(blob)
 const a = document.createElement('a')
 a.href = url
 const slug = d.place.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'place'
 a.download = `geo-news-${slug}.md`
 a.click()
 URL.revokeObjectURL(url)
}

/**
 * Copy a numbered Markdown citation list of the loaded stories, exactly as
 * displayed (title, source, date, url). Built for students citing news in
 * assignments: every line comes from the feed response, nothing is invented.
 */
async function copyCitations(d: GeoNewsData): Promise<boolean> {
 const lines: string[] = []
 lines.push(`# Geo News citations: ${d.place.name}`)
 lines.push('')
 lines.push(`Fetched: ${new Date(d.fetchedAt).toISOString()}`)
 lines.push('')
 d.items.forEach((it, i) => {
  const t = it.date ? Date.parse(it.date) : NaN
  const date = Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : 'date unknown'
  lines.push(`[${i + 1}] ${it.title}. ${it.domain ?? 'domain unknown'}. ${date}. ${it.url}`)
 })
 lines.push('')
 lines.push(`Sources: ${Object.values(d.attribution).join(' | ')}.`)
 return copyText(lines.join('\n'))
}

// ---------------------------------------------------------------- component

export function GeoNewsView() {
 const containerRef = useRef<HTMLDivElement | null>(null)
 const mapRef = useRef<MaplibreMap | null>(null)
 const maplibreRef = useRef<typeof import('maplibre-gl') | null>(null)
 const [mapReady, setMapReady] = useState(false)

 const [input, setInput] = useState('')
 const [q, setQ] = useState('')

 const { data, isPending, isFetching, error, refetch } = useQuery<GeoNewsData>({
  // TanStack Query, exactly like the Place Intel panel: 5 min staleTime
  queryKey: ['geo-news', q],
  enabled: q.length > 0,
  staleTime: 5 * 60_000,
  retry: 1,
  queryFn: async () => {
   const r = await fetch(`/api/news-geo?q=${encodeURIComponent(q)}`)
   const body = (await r.json()) as GeoNewsData & { error?: string }
   if (!r.ok) throw new Error(body?.error ?? `news-geo HTTP ${r.status}`)
   return body
  },
 })

 const submitSearch = (value: string) => {
  const v = value.trim()
  if (!v) return
  setInput(v)
  setQ(v)
 }

 // ---- mini-map lifecycle (same pattern as Earth Watch / Atlas) ----

 useEffect(() => {
  let cancelled = false
  let map: MaplibreMap | null = null
  ;(async () => {
   const mod = await import('maplibre-gl')
   const maplibregl = ((mod as unknown as { default?: typeof mod }).default ?? mod) as typeof mod
   maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs')
   if (cancelled || !containerRef.current) return
   maplibreRef.current = maplibregl
   map = new maplibregl.Map({
    container: containerRef.current,
    style: newsStyle(),
    center: WORLD_CENTER,
    zoom: WORLD_ZOOM,
    attributionControl: { compact: true },
   })
   mapRef.current = map
   map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
   map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right')
   map.on('load', () => {
    if (cancelled || !map) return
    // single place pin: GDELT has no per-article coordinates, the resolved
    // place is the honest extent of the mapping
    map.addSource('geo-news-place', { type: 'geojson', data: EMPTY_FC })
    map.addLayer({
     id: 'layer-place-pin',
     type: 'circle',
     source: 'geo-news-place',
     paint: {
      'circle-radius': 9,
      'circle-color': '#0f6e52',
      'circle-opacity': 0.85,
      'circle-stroke-width': 2,
      'circle-stroke-color': '#ffffff',
     },
    })
    setMapReady(true)
   })
  })()
  return () => {
   cancelled = true
   map?.remove()
   mapRef.current = null
   setMapReady(false)
  }
 }, [])

 // move the pin + camera when a new place resolves (zoom 4, per spec)
 const placeLat = data?.place.lat ?? null
 const placeLon = data?.place.lon ?? null
 const placeName = data?.place.name ?? ''
 useEffect(() => {
  const map = mapRef.current
  if (!map || !mapReady) return
  const src = map.getSource('geo-news-place') as GeoJSONSource | undefined
  if (!src) return
  if (placeLat == null || placeLon == null) {
   src.setData(EMPTY_FC)
   return
  }
  src.setData({
   type: 'FeatureCollection',
   features: [
    {
     type: 'Feature',
     geometry: { type: 'Point', coordinates: [placeLon, placeLat] },
     properties: { name: placeName },
    },
   ],
  })
  map.flyTo({ center: [placeLon, placeLat], zoom: PLACE_ZOOM, duration: 1600 })
 }, [mapReady, placeLat, placeLon, placeName])

 // ---- derived render state ----

 const hasData = !!data
 const items = data?.items ?? []
 const countEntries = hasData
  ? Object.entries(data.summary.counts)
    .filter(([, c]) => c > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  : []
 const biggestCount = data?.summary.biggestThreat != null ? (data.summary.counts[data.summary.biggestThreat] ?? 0) : 0

 // ---------------------------------------------------------------- render

 return (
  <div className="flex h-full min-h-0 flex-1 flex-col gap-3 p-4">
   {/* header */}
   <div className="flex items-start justify-between gap-2 pb-1">
    <div className="min-w-0">
     <h2 className="flex items-center gap-1.5 text-sm font-semibold">
      <Newspaper className="h-4 w-4 text-primary" /> Geo News: hazard-aware place search
     </h2>
     <p className="truncate text-[11px] text-muted-foreground">
      Any country, state, city or village. Place resolved by OpenStreetMap Nominatim, headlines by GDELT DOC 2.0.
     </p>
    </div>
    {hasData && (
     <Button
      variant="outline"
      size="sm"
      className="h-7 shrink-0 px-2 text-[11px]"
      onClick={() => exportMarkdown(data)}
     >
      <Download className="h-3 w-3" /> Export story list (Markdown)
     </Button>
    )}
   </div>

   {/* search row + example chips */}
   <form
    className="flex items-center gap-2"
    onSubmit={(e) => {
     e.preventDefault()
     submitSearch(input)
    }}
   >
    <Input
     value={input}
     onChange={(e) => setInput(e.target.value)}
     placeholder="Search a place: Karachi, Punjab, Jakarta, California..."
     className="h-8 flex-1 text-xs"
     maxLength={100}
     aria-label="Place name to search news for"
    />
    <Button type="submit" size="sm" className="h-8 shrink-0" disabled={isFetching || input.trim().length === 0}>
     {isFetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />} Search
    </Button>
    <Button
     type="button"
     variant="outline"
     size="sm"
     className="h-8 shrink-0 px-2"
     aria-label="Refresh current search"
     disabled={!q || isFetching}
     onClick={() => void refetch()}
    >
     <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
    </Button>
   </form>
   <div className="flex flex-wrap items-center gap-1.5">
    <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Examples:</span>
    {EXAMPLES.map((ex) => (
     <Button key={ex} variant="outline" size="sm" className="h-6 px-2 text-[11px]" onClick={() => submitSearch(ex)}>
      {ex}
     </Button>
    ))}
    {q && isFetching && (
     <span className="ml-auto flex items-center gap-1.5 text-[10px] text-muted-foreground">
      <Loader2 className="h-3 w-3 animate-spin" /> querying Nominatim + GDELT (freshness ladder, up to a minute when a place is quiet)
     </span>
    )}
   </div>

   {/* summary strip: hazard frequency, labeled honestly */}
   {hasData && data.summary.total > 0 && (
    <div className="rounded-lg border bg-card/60 p-3">
     <div className="flex flex-wrap items-center gap-2">
      {countEntries.map(([tag, count]) => (
       <div key={tag} className="min-w-[74px] rounded-md border px-2.5 py-1.5">
        <p className="tnum text-base font-semibold leading-none">{count}</p>
        <p className="pt-1 text-[10px] uppercase tracking-wide text-muted-foreground">{tag}</p>
       </div>
      ))}
     </div>
     <p className="pt-2 text-xs">
      {data.summary.biggestThreat ? (
       <>
        Biggest current threat: <span className="font-semibold">{data.summary.biggestThreat}</span>
        <span className="tnum"> ({biggestCount} of {data.summary.total} stories)</span>
       </>
      ) : (
       'No specific hazard dominates the current coverage.'
      )}
     </p>
     <p className="pt-1 text-[10px] leading-relaxed text-muted-foreground">{data.summary.note}</p>
    </div>
   )}

   {/* query-level error (network / 4xx): upstream text stays verbatim in sourceErrors below */}
   {error && (
    <Alert className={amberAlertClass}>
     <TriangleAlert className="h-4 w-4" />
     <AlertDescription className="text-xs">
      Geo News request failed: {(error as Error).message}
     </AlertDescription>
    </Alert>
   )}

   {/* body: stories left, mini-map right (stacked on mobile) */}
   <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
    {/* story list */}
    <div className="scroll-slim min-h-[280px] flex-1 overflow-y-auto pr-1 lg:min-h-0">
     {isFetching && (
      <div className="space-y-2" aria-live="polite">
       <Skeleton className="h-16 w-full" />
       <Skeleton className="h-16 w-full" />
       <Skeleton className="h-16 w-full" />
      </div>
     )}
     {!isFetching && !error && hasData && items.length === 0 && (
      <Alert className={amberAlertClass}>
       <TriangleAlert className="h-4 w-4" />
       <AlertDescription className="space-y-1.5 text-xs">
        <p>No stories returned for &ldquo;{q}&rdquo;. Nothing is invented to fill this space.</p>
        <p className="text-[11px]">
         Freshness ladder searched: GDELT 24h, then 72h, then 7d (stops early when articles are found), across the name variants of the place.
        </p>
        {data.sourceErrors.length > 0 && (
         <div>
          <p className="font-medium">Upstream responses, verbatim:</p>
          <ul className="mt-1 list-disc pl-4">
           {data.sourceErrors.map((err, i) => (
            <li key={i}>{err}</li>
           ))}
          </ul>
         </div>
        )}
       </AlertDescription>
      </Alert>
     )}
     {!isFetching && !error && !hasData && (
      <div className="rounded-lg border border-dashed p-6 text-center">
       <Newspaper className="mx-auto h-8 w-8 text-muted-foreground/50" />
       <p className="pt-2 text-sm">Search a place to load its live headlines.</p>
       <p className="text-[11px] text-muted-foreground">
        Real GDELT coverage only: if a place is quiet or an upstream source fails, the response says so verbatim.
       </p>
      </div>
     )}
     {!isFetching && items.length > 0 && (
      <div className="space-y-2">
       <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-muted-foreground">
         {items.length} stories, newest first{data?.window ? ` | GDELT window: ${data.window}` : ''}
        </p>
        <Button
         variant="outline"
         size="sm"
         className="h-6 shrink-0 px-2 text-[11px]"
         disabled={items.length === 0}
         aria-label="Copy a numbered Markdown citation list of the loaded stories"
         onClick={() => {
          if (!data) return
          void copyCitations(data).then((ok) => {
           if (ok) {
            toast({
             title: 'Citations copied',
             description: `Markdown list with ${items.length} numbered citation(s) is on your clipboard.`,
            })
           } else {
            toast({
             title: 'Copy failed',
             description: 'The clipboard is unavailable in this browser context.',
             variant: 'destructive',
            })
           }
          })
         }}
        >
         <Copy className="h-3 w-3" /> Copy citations
        </Button>
       </div>
       {items.map((n, i) => (
        <a
         key={`${n.url}-${i}`}
         href={n.url}
         target="_blank"
         rel="noreferrer"
         className="block rounded-lg border p-3 transition-colors hover:bg-accent/50"
        >
         <div className="flex items-start justify-between gap-2">
          <span className="text-sm font-medium leading-snug">{n.title}</span>
          <Badge variant="outline" className={`shrink-0 text-[10px] ${TAG_BADGE[n.tag] ?? TAG_BADGE.general}`}>
           {n.tag}
          </Badge>
         </div>
         <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
          <span className="truncate">{n.domain ?? 'domain unknown'}</span>
          <span>· {dateOnly(n.date)}</span>
          <ExternalLink className="ml-auto h-3 w-3 shrink-0" />
         </div>
        </a>
       ))}
       {hasData && data.sourceErrors.length > 0 && (
        <p className="text-[10px] leading-relaxed text-muted-foreground">
         Source notes (surfaced honestly, not hidden): {data.sourceErrors.join(' · ')}
        </p>
       )}
      </div>
     )}
    </div>

    {/* mini-map column */}
    <aside className="flex min-h-[300px] flex-col lg:min-h-0 lg:w-[400px] lg:border-l lg:pl-4">
     <div className="flex items-center gap-1.5 pb-2 text-[11px] text-muted-foreground">
      <MapPin className="h-3.5 w-3.5" />
      <span className="truncate">
       {placeName
        ? `${placeName}${data?.place.country ? `, ${data.place.country}` : ''}`
        : 'no place resolved yet'}
      </span>
      {placeLat != null && placeLon != null && (
       <span className="tnum shrink-0">{placeLat.toFixed(4)}, {placeLon.toFixed(4)}</span>
      )}
     </div>
     <div className="relative min-h-[220px] flex-1 overflow-hidden rounded-xl border bg-muted">
      <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} aria-label="Geo news place map" role="application" />
      {!mapReady && (
       <div className="absolute left-2 top-2 z-10">
        <Badge variant="secondary" className="gap-1">
         <Loader2 className="h-3 w-3 animate-spin" /> initializing map
        </Badge>
       </div>
      )}
     </div>
     <p className="pt-2 text-[10px] leading-relaxed text-muted-foreground">
      Stories are tagged at place level (GDELT has no per-article coordinates): the pin marks the resolved place only.
      {placeLat == null && hasData && ' No coordinates resolved for this place, so the map has no pin.'}
     </p>
     {hasData && (
      <p className="pt-1 text-[10px] leading-relaxed text-muted-foreground">
       Place source: {data.place.source} | fetched {clockTime(data.fetchedAt)}
       {isFetching ? ' | refreshing...' : ''}
      </p>
     )}
     <p className="mt-auto pt-2 text-[11px] text-muted-foreground">
      Live data: OpenStreetMap Nominatim (geocoding) · GDELT DOC 2.0 (news) · map tiles © OpenStreetMap contributors
     </p>
    </aside>
   </div>
  </div>
 )
}
