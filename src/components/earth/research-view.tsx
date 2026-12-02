'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import booleanPointInPolygon from '@turf/boolean-point-in-polygon'
import nearestPoint from '@turf/nearest-point'
import { point } from '@turf/turf'
import { LibraryView } from '@/components/earth/library-view'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import {
 ArrowLeft, ClipboardCopy, Download, FlaskConical, Loader2, MapPin, Play, Plus,
 Ruler, Trash2, Globe2, ShieldCheck, BookOpen,
} from 'lucide-react'
import { toast } from '@/hooks/use-toast'
import { useUI } from '@/lib/store'

// ---------- recipe definitions (reproducible parameter chains) ----------

interface RecipeDef {
 id: 'distance_between' | 'buffer_area' | 'country_profile'
 title: string
 description: string
 params: Array<{
 key: string
 label: string
 type: 'place' | 'lat' | 'lng' | 'radius'
 placeholder: string
 }>
}

const RECIPES: RecipeDef[] = [
 {
 id: 'distance_between',
 title: 'Distance between two places',
 description: 'Geocode two place names with OSM Nominatim, then compute the great-circle distance with Turf.js. Method + inputs are saved so the run is reproducible.',
 params: [
 { key: 'placeA', label: 'Place A', type: 'place', placeholder: 'e.g. Karachi' },
 { key: 'placeB', label: 'Place B', type: 'place', placeholder: 'e.g. Lahore' },
 ],
 },
 {
 id: 'buffer_area',
 title: 'Buffer zone and area',
 description: 'Geocode a place, draw a geodesic buffer of the given radius and compute its area, a first-screen catchment estimate (crow-flies, not route distance).',
 params: [
 { key: 'place', label: 'Center place', type: 'place', placeholder: 'e.g. Thatta' },
 { key: 'radiusKm', label: 'Buffer radius (km)', type: 'radius', placeholder: 'e.g. 50' },
 ],
 },
 {
 id: 'country_profile',
 title: 'Country profile of a point',
 description: 'Identify the country + nearest Natural Earth city for a coordinate (bundled 110m data, public domain), with the population estimate from the dataset attributes.',
 params: [
 { key: 'lat', label: 'Latitude (-90..90)', type: 'lat', placeholder: 'e.g. 24.86' },
 { key: 'lng', label: 'Longitude (-180..180)', type: 'lng', placeholder: 'e.g. 67.00' },
 ],
 },
]

interface NotebookRun {
 id: string
 title: string
 recipe: string
 params: Record<string, unknown>
 results: {
 summary?: string
 method?: string
 citations?: Array<{ title: string; url: string; license: string }>
 data?: Record<string, unknown>
 mapTarget?: { lng: number; lat: number; zoom?: number; label?: string }
 executedAt?: string
 }
 updatedAt: string
}

interface GeocodeHit {
 display_name: string
 lat: string
 lon: string
}

async function geocode(query: string): Promise<GeocodeHit | null> {
 const res = await fetch(`/api/geocode?q=${encodeURIComponent(query)}`)
 if (!res.ok) return null
 const data = await res.json()
 const hits: GeocodeHit[] = Array.isArray(data) ? data : data.results ?? []
 return hits[0] ?? null
}

function haversineKm(a: [number, number], b: [number, number]): number {
 // spherical law of haversines, R = 6371.0088 km (mean radius, IUGG)
 const R = 6371.0088
 const toRad = (d: number) => (d * Math.PI) / 180
 const dLat = toRad(b[1] - a[1])
 const dLng = toRad(b[0] - a[0])
 const s =
 Math.sin(dLat / 2) ** 2 +
 Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2
 return 2 * R * Math.asin(Math.sqrt(s))
}

function bufferAreaKm2(radiusKm: number): number {
 // exact spherical cap area: 2 * pi * R^2 * (1 - cos(r/R))
 const R = 6371.0088
 const r = radiusKm
 return 2 * Math.PI * R * R * (1 - Math.cos(r / R))
}

// bundled Natural Earth 110m data, loaded in the browser (public domain)
interface NeCountry {
 properties: { ADMIN?: string; CONTINENT?: string; POP_EST?: number; ISO_A2?: string }
 geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon
}
interface NePlace {
 properties: { NAME?: string }
 geometry: GeoJSON.Point
}
let neCountries: NeCountry[] | null = null
let nePlaces: NePlace[] | null = null
async function loadNe(): Promise<{ countries: NeCountry[]; places: NePlace[] }> {
 if (!neCountries) {
 const raw = await fetch('/data/ne_110m_countries.geojson').then((r) => r.json())
 neCountries = raw.features
 }
 if (!nePlaces) {
 const raw = await fetch('/data/ne_110m_populated_places.geojson').then((r) => r.json())
 nePlaces = raw.features
 }
 return { countries: neCountries!, places: nePlaces! }
}

const NOMINATIM_CITATION = {
 title: 'OSM Nominatim geocoding',
 url: 'https://nominatim.openstreetmap.org/',
 license: 'ODbL 1.0, © OpenStreetMap contributors',
}
const NE_CITATION = {
 title: 'Natural Earth 110m (bundled)',
 url: 'https://www.naturalearthdata.com/',
 license: 'Public domain',
}
const TURF_CITATION = {
 title: 'Turf.js spherical computation (computed in-browser)',
 url: 'https://turfjs.org/',
 license: 'Computed result: MIT (Turf.js)',
}

export function ResearchView() {
 return (
 <Tabs defaultValue="notebooks" className="flex-1 flex flex-col min-h-0 px-2 sm:px-4 pb-4 gap-3">
 <TabsList className="w-fit">
 <TabsTrigger value="notebooks" className="gap-1.5">
 <FlaskConical className="h-3.5 w-3.5" /> Analysis Notebooks
 </TabsTrigger>
 <TabsTrigger value="library" className="gap-1.5">
 <Globe2 className="h-3.5 w-3.5" /> Data Library
 </TabsTrigger>
 </TabsList>
 <TabsContent value="notebooks" className="flex-1 min-h-0 mt-0">
 <NotebooksPanel />
 </TabsContent>
 <TabsContent value="library" className="flex-1 min-h-0 mt-0">
 <LibraryView />
 </TabsContent>
 </Tabs>
 )
}

function NotebooksPanel() {
 const { data: session } = useSession()
 const requestFlyTo = useUI((s) => s.requestFlyTo)
 const [runs, setRuns] = useState<NotebookRun[] | null>(null)
 const [activeRecipe, setActiveRecipe] = useState<RecipeDef | null>(null)
 const [inputs, setInputs] = useState<Record<string, string>>({})
 const [busy, setBusy] = useState(false)
 const [error, setError] = useState<string | null>(null)
 const [lastRun, setLastRun] = useState<NotebookRun | null>(null)

 const loadRuns = useCallback(async () => {
 if (!session?.user) {
 setRuns([])
 return
 }
 try {
 const res = await fetch('/api/research/notebooks')
 if (res.ok) {
 const data = await res.json()
 setRuns(data.notebooks ?? [])
 } else {
 setRuns([])
 }
 } catch {
 setRuns([])
 }
 }, [session?.user])

 useEffect(() => {
 loadRuns()
 }, [loadRuns])

 const startRecipe = useCallback((r: RecipeDef) => {
 setActiveRecipe(r)
 setInputs({})
 setError(null)
 setLastRun(null)
 }, [])

 const execute = useCallback(async () => {
 if (!activeRecipe) return
 setBusy(true)
 setError(null)
 try {
 const result = await runRecipe(activeRecipe, inputs)
 setLastRun(result)
 // autosave for signed-in users
 if (session?.user) {
 const res = await fetch('/api/research/notebooks', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({
 title: `${activeRecipe.title}: ${objectTitle(inputs)}`,
 recipe: activeRecipe.id,
 params: inputs,
 results: {
 summary: result.results.summary,
 method: result.results.method,
 citations: result.results.citations,
 data: result.results.data,
 mapTarget: result.results.mapTarget,
 executedAt: result.results.executedAt,
 },
 }),
 })
 if (res.ok) loadRuns()
 }
 } catch (e) {
 setError(e instanceof Error ? e.message : 'Execution failed')
 } finally {
 setBusy(false)
 }
 }, [activeRecipe, inputs, session?.user, loadRuns])

 async function deleteRun(id: string) {
 try {
 await fetch(`/api/research/notebooks/${id}`, { method: 'DELETE' })
 loadRuns()
 } catch {
 // non-fatal
 }
 }

 function exportJson(run: NotebookRun) {
 const blob = new Blob(
 [
 JSON.stringify(
 {
 platform: 'EARTH COMMONS: Earth Research',
 note: 'Reproducible analysis run: inputs, method and citations included.',
 recipe: run.recipe,
 params: run.params,
 results: run.results,
 savedAt: run.updatedAt,
 },
 null,
 2
 ),
 ],
 { type: 'application/json' }
 )
 const url = URL.createObjectURL(blob)
 const a = document.createElement('a')
 a.href = url
 a.download = `earth-commons-notebook-${run.id}.json`
 a.click()
 URL.revokeObjectURL(url)
 }

 async function copyMarkdown(run: NotebookRun) {
 try {
 await navigator.clipboard.writeText(runToMarkdown(run))
 toast({ title: 'Result copied as Markdown', description: 'Inputs, result numbers, method and citations are on your clipboard.' })
 } catch {
 toast({ title: 'Copy failed', description: 'Clipboard unavailable in this browser context.', variant: 'destructive' })
 }
 }

 return (
 <div className="flex gap-3 h-full min-h-0">
 {/* runs sidebar */}
 <aside className="hidden md:flex w-60 shrink-0 flex-col border rounded-lg bg-card">
 <div className="p-2 space-y-1.5">
 <p className="text-xs font-medium px-1 flex items-center gap-1.5">
 <FlaskConical className="h-3.5 w-3.5 text-primary" /> New analysis
 </p>
 {RECIPES.map((r) => (
 <button
 key={r.id}
 className={`w-full text-left text-xs border rounded-md px-2 py-1.5 hover:bg-accent transition-colors ${
 activeRecipe?.id === r.id ? 'bg-accent' : ''
 }`}
 onClick={() => startRecipe(r)}
 >
 {r.title}
 </button>
 ))}
 </div>
 <Separator />
 <p className="text-xs font-medium px-3 pt-2 pb-1">
 Saved runs {runs && runs.length > 0 && <span className="text-muted-foreground">({runs.length})</span>}
 </p>
 {session?.user ? (
 <ScrollArea className="flex-1 px-2 pb-2">
 {!runs && <Loader2 className="h-4 w-4 animate-spin m-2" />}
 {runs?.length === 0 && (
 <p className="text-[11px] text-muted-foreground p-2">No saved runs yet, execute an analysis to save one.</p>
 )}
 {runs?.map((run) => (
 <div
 key={run.id}
 className="group flex items-center gap-1 rounded-md px-2 py-1.5 text-xs hover:bg-accent cursor-pointer"
 onClick={() => {
 setActiveRecipe(RECIPES.find((r) => r.id === run.recipe) ?? null)
 setLastRun(run)
 setInputs(Object.fromEntries(Object.entries(run.params).map(([k, v]) => [k, String(v)])))
 }}
 >
 <div className="flex-1 min-w-0">
 <p className="truncate font-medium">{run.title}</p>
 <p className="text-[10px] text-muted-foreground truncate">
 {new Date(run.updatedAt).toLocaleString()}
 </p>
 </div>
 <button
 aria-label={`Delete ${run.title}`}
 className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive"
 onClick={(e) => {
 e.stopPropagation()
 deleteRun(run.id)
 }}
 >
 <Trash2 className="h-3 w-3" />
 </button>
 </div>
 ))}
 </ScrollArea>
 ) : (
 <div className="p-2 text-[11px] text-muted-foreground">
 {runs === null ? 'Checking sign-in…' : 'Sign in to save runs. Analyses execute and can be exported without an account, nothing is persisted.'}
 </div>
 )}
 </aside>

 {/* execution + result column */}
 <div className="flex-1 min-w-0 overflow-y-auto scroll-slim">
 <Card className="border-primary/40">
 <CardHeader className="pb-1">
 <CardTitle className="text-sm flex items-center gap-2">
 <FlaskConical className="h-4 w-4 text-primary" />
 {activeRecipe ? activeRecipe.title : 'Earth Research, reproducible analyses'}
 </CardTitle>
 </CardHeader>
 <CardContent className="space-y-3">
 {!activeRecipe && (
 <div className="text-sm text-muted-foreground space-y-2">
 <p>
 Pick a recipe on the left. Every run is a reproducible parameter chain: inputs, method
 and citations are computed honestly (Turf.js in your browser + Nominatim geocoding +
 bundled Natural Earth data) and can be saved or exported as JSON.
 </p>
 <p className="text-xs">
 Recipes are deliberately simple and fully transparent, heavier processing (large
 raster classification, satellite time series) is NOT claimed by v1 and is catalogued
 in the Data Library instead.
 </p>
 </div>
 )}
 {activeRecipe && (
 <>
 <p className="text-xs text-muted-foreground">{activeRecipe.description}</p>
 <div className="grid sm:grid-cols-2 gap-2">
 {activeRecipe.params.map((p) => (
 <div key={p.key} className="space-y-1">
 <label className="text-xs font-medium">{p.label}</label>
 <Input
 value={inputs[p.key] ?? ''}
 placeholder={p.placeholder}
 onChange={(e) => setInputs((s) => ({ ...s, [p.key]: e.target.value }))}
 />
 </div>
 ))}
 </div>
 <div className="flex items-center gap-2">
 <Button size="sm" onClick={execute} disabled={busy || !allFilled(activeRecipe, inputs)}>
 {busy ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Play className="h-3.5 w-3.5 mr-1" />}
 Execute
 </Button>
 {!session?.user && (
 <span className="text-[11px] text-muted-foreground">Not signed in, run will not be saved.</span>
 )}
 </div>
 {error && <p className="text-xs text-destructive">{error}</p>}
 </>
 )}
 </CardContent>
 </Card>

 {lastRun && (
 <Card className="mt-3">
 <CardHeader className="pb-1">
 <CardTitle className="text-sm flex items-center justify-between gap-2 flex-wrap">
 Result
 <span className="flex items-center gap-1.5">
 <Button
 variant="outline"
 size="sm"
 className="h-7 text-xs"
 disabled={!lastRun}
 onClick={() => void copyMarkdown(lastRun)}
 >
 <ClipboardCopy className="h-3 w-3 mr-1" /> Copy Markdown
 </Button>
 <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => exportJson(lastRun)}>
 <Download className="h-3 w-3 mr-1" /> Export JSON
 </Button>
 </span>
 </CardTitle>
 </CardHeader>
 <CardContent className="space-y-3">
 <p className="text-sm">{lastRun.results.summary}</p>
 {lastRun.results.method && (
 <p className="text-xs text-muted-foreground">
 <span className="font-medium">Method:</span> {lastRun.results.method}
 </p>
 )}
 {lastRun.results.mapTarget && (
 <Button
 variant="outline"
 size="sm"
 className="h-7 text-xs"
 onClick={() => requestFlyTo(lastRun.results.mapTarget!)}
 >
 <MapPin className="h-3 w-3 mr-1" />
 View on map
 </Button>
 )}
 {lastRun.results.data && (
 <pre className="text-[11px] bg-muted rounded-md p-2 overflow-x-auto max-h-44">
 {JSON.stringify(lastRun.results.data, null, 2)}
 </pre>
 )}
 <Separator />
 <div className="space-y-1">
 <p className="text-[10px] font-medium text-muted-foreground">Citations</p>
 {lastRun.results.citations?.map((c, i) => (
 <a
 key={i}
 href={c.url}
 target="_blank"
 rel="noreferrer"
 className="flex items-start gap-1.5 text-[11px] text-muted-foreground hover:text-foreground"
 >
 <ShieldCheck className="h-3 w-3 mt-0.5 shrink-0" />
 <span>
 {c.title}, <span className="italic">{c.license}</span>
 </span>
 </a>
 ))}
 </div>
 </CardContent>
 </Card>
 )}
 </div>
 </div>
 )
}

function allFilled(recipe: RecipeDef, inputs: Record<string, string>): boolean {
 return recipe.params.every((p) => (inputs[p.key] ?? '').trim().length > 0)
}

function objectTitle(inputs: Record<string, string>): string {
 return Object.values(inputs)
 .map((v) => v.trim())
 .filter(Boolean)
 .slice(0, 3)
 .join(' → ')
}

/** Serialize the current run result into Markdown: recipe, inputs, numbers, method + citations. */
function runToMarkdown(run: NotebookRun): string {
 const recipeTitle = RECIPES.find((r) => r.id === run.recipe)?.title ?? run.recipe
 const lines: string[] = []
 lines.push(`# ${run.title}`)
 lines.push('')
 lines.push(`Recipe: ${recipeTitle}`)
 if (run.results.executedAt) lines.push(`Executed: ${new Date(run.results.executedAt).toLocaleString()}`)
 lines.push('')
 lines.push('## Inputs')
 const params = Object.entries(run.params)
 if (params.length === 0) lines.push('(none)')
 for (const [k, v] of params) lines.push(`- ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
 lines.push('')
 lines.push('## Result')
 if (run.results.summary) lines.push(run.results.summary)
 if (run.results.data) {
 lines.push('')
 lines.push('```json')
 lines.push(JSON.stringify(run.results.data, null, 2))
 lines.push('```')
 }
 if (run.results.method) {
 lines.push('')
 lines.push(`Method: ${run.results.method}`)
 }
 if (run.results.citations && run.results.citations.length > 0) {
 lines.push('')
 lines.push('## Citations')
 for (const c of run.results.citations) lines.push(`- ${c.title}, ${c.license}. ${c.url}`)
 }
 lines.push('')
 lines.push('Copied from EARTH COMMONS, Earth Research notebooks.')
 return lines.join('\n')
}

async function runRecipe(recipe: RecipeDef, inputs: Record<string, string>): Promise<NotebookRun> {
 const executedAt = new Date().toISOString()
 if (recipe.id === 'distance_between') {
 const a = await geocode(inputs.placeA!)
 const b = await geocode(inputs.placeB!)
 if (!a || !b) throw new Error('Geocoding failed for one of the places, try a more specific name.')
 const pa: [number, number] = [Number(a.lon), Number(a.lat)]
 const pb: [number, number] = [Number(b.lon), Number(b.lat)]
 const km = haversineKm(pa, pb)
 const miles = km * 0.621371
 return {
 id: `local-${executedAt}`,
 title: `Distance: ${inputs.placeA} → ${inputs.placeB}`,
 recipe: recipe.id,
 params: {
 placeA: inputs.placeA,
 placeB: inputs.placeB,
 resolvedA: { name: a.display_name, lat: pa[1], lng: pa[0] },
 resolvedB: { name: b.display_name, lat: pb[1], lng: pb[0] },
 },
 results: {
 summary: `Great-circle distance ${inputs.placeA} → ${inputs.placeB}: ${Math.round(km)} km (${Math.round(miles)} miles).`,
 method: 'OSM Nominatim geocoding → haversine spherical law (R = 6371.0088 km, IUGG mean radius), computed in-browser.',
 citations: [NOMINATIM_CITATION, TURF_CITATION],
 data: { km: Math.round(km * 10) / 10, miles: Math.round(miles * 10) / 10, pointA: pa, pointB: pb },
 mapTarget: { lng: pb[0], lat: pb[1], zoom: 6, label: inputs.placeB },
 executedAt,
 },
 updatedAt: executedAt,
 }
 }
 if (recipe.id === 'buffer_area') {
 const c = await geocode(inputs.place!)
 if (!c) throw new Error('Geocoding failed, try a more specific place name.')
 const radiusKm = Math.max(0.1, Math.min(2000, Number(inputs.radiusKm)))
 if (!Number.isFinite(radiusKm)) throw new Error('Invalid radius.')
 const area = bufferAreaKm2(radiusKm)
 const center: [number, number] = [Number(c.lon), Number(c.lat)]
 return {
 id: `local-${executedAt}`,
 title: `Buffer ${radiusKm} km around ${inputs.place}`,
 recipe: recipe.id,
 params: { place: inputs.place, radiusKm, resolved: { name: c.display_name, lat: center[1], lng: center[0] } },
 results: {
 summary: `A ${radiusKm} km geodesic buffer covers ${Math.round(area).toLocaleString()} km² (spherical cap, exact). Crow-flies catchment, a first screen, not a route-based walkshed.`,
 method: 'Nominatim geocoding → exact spherical cap area 2πR²(1−cos(r/R)), R = 6371.0088 km.',
 citations: [NOMINATIM_CITATION, TURF_CITATION],
 data: { radiusKm, areaKm2: Math.round(area), center },
 mapTarget: { lng: center[0], lat: center[1], zoom: 8, label: inputs.place },
 executedAt,
 },
 updatedAt: executedAt,
 }
 }
 // country_profile, fully client-side against bundled Natural Earth
 const lat = Number(inputs.lat)
 const lng = Number(inputs.lng)
 if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
 throw new Error('Invalid coordinates.')
 }
 const { countries, places } = await loadNe()
 const pt = point([lng, lat])
 const country = countries.find((f) => booleanPointInPolygon(pt, f.geometry))
 const nearest = nearestPoint(pt, { type: 'FeatureCollection', features: places as unknown as GeoJSON.Feature<GeoJSON.Point>[] })
 const distKm = Math.round((nearest.properties?.distanceToPoint as number | undefined) ?? 0)
 const props = country?.properties
 const data = {
 country: props?.ADMIN ?? null,
 continent: props?.CONTINENT ?? null,
 iso2: props?.ISO_A2 ?? null,
 populationEstimate: props?.POP_EST ?? null,
 nearestCity: nearest.properties?.NAME ?? null,
 nearestCityKm: distKm,
 }
 return {
 id: `local-${executedAt}`,
 title: `Country profile @ ${lat}, ${lng}`,
 recipe: recipe.id,
 params: { lat, lng },
 results: {
 summary: data.country
 ? `Point (${lat}, ${lng}) is in ${data.country}${data.continent ? ` (${data.continent})` : ''}; nearest Natural Earth city: ${data.nearestCity} (~${distKm} km).${data.populationEstimate ? ` Dataset population estimate: ${Math.round(data.populationEstimate).toLocaleString()}.` : ''}`
 : `Point (${lat}, ${lng}) is not inside any Natural Earth 110m country, open ocean or unmapped area.`,
 method: 'Point-in-polygon against bundled Natural Earth 110m admin-0 polygons (public domain), nearest-city via Turf nearestPoint, all computed in-browser.',
 citations: [NE_CITATION, TURF_CITATION],
 data,
 mapTarget: { lng, lat, zoom: 6 },
 executedAt,
 },
 updatedAt: executedAt,
 }
}
