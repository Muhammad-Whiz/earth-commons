// Earth Watch, live planet monitoring: volcanoes, earthquakes, storms/floods/wildfires, cyber (CISA KEV), rain radar, geo news.
// Integration: render <EarthWatchView /> from src/app/page.tsx for dept id 'watch'.
// NOTE for integrator: add https://tilecache.rainviewer.com to next.config.ts CSP img-src + connect-src for the radar tiles.
'use client'

import 'maplibre-gl/dist/maplibre-gl.css'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
 GeoJSONSource,
 Map as MaplibreMap,
 MapLayerMouseEvent,
 Popup as MaplibrePopup,
 StyleSpecification,
} from 'maplibre-gl'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { Input } from '@/components/ui/input'
import {
 Select,
 SelectContent,
 SelectItem,
 SelectTrigger,
 SelectValue,
} from '@/components/ui/select'
import {
 Tooltip,
 TooltipContent,
 TooltipProvider,
 TooltipTrigger,
} from '@/components/ui/tooltip'
import {
 Activity,
 CloudRain,
 Droplets,
 ExternalLink,
 Flame,
 Loader2,
 MapPin,
 Mountain,
 Newspaper,
 RefreshCw,
 ShieldAlert,
 Sprout,
 Thermometer,
 TriangleAlert,
 Waves,
 Wind,
} from 'lucide-react'
import type {
 ClimateResponse,
 ClimateYearPoint,
 EventsResponse,
 FloodDay,
 FloodResponse,
 ForecastResponse,
 HazardItem,
 HazardKind,
 NewsResponse,
 NewsTopic,
 RainResponse,
} from './earth-watch-types'
import { WatchAlertsPanel } from './watch-alerts-panel'

const INITIAL_CENTER: [number, number] = [45, 15] // [lng, lat], world view
const INITIAL_ZOOM = 1.6

const OSM_ATTR =
 '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'

const KIND_ORDER: HazardKind[] = ['drought', 'flood', 'wildfire', 'cyclone', 'earthquake', 'volcano']

const KIND_META: Record<HazardKind, { label: string; color: string }> = {
 earthquake: { label: 'Earthquakes', color: '#f59e0b' },
 volcano: { label: 'Volcanoes', color: '#dc2626' },
 flood: { label: 'Floods', color: '#f97316' },
 wildfire: { label: 'Wildfires', color: '#ea580c' },
 cyclone: { label: 'Cyclones', color: '#dc2626' },
 drought: { label: 'Droughts', color: '#a16207' },
}

const FALLBACK_VOLCANO_NOTE =
 'Volcanic eruptions cannot be reliably predicted. Watch shows real-time alert levels and last activity, links to Smithsonian GVP + USGS Volcano Hazards for monitoring.'

// ---------------------------------------------------------------- helpers

function escapeHtml(s: string): string {
 return s
 .replace(/&/g, '&amp;')
 .replace(/</g, '&lt;')
 .replace(/>/g, '&gt;')
 .replace(/"/g, '&quot;')
 .replace(/'/g, '&#39;')
}

function timeAgo(ts: number | undefined): string {
 if (ts === undefined || !Number.isFinite(ts)) return 'time unknown'
 const diff = Date.now() - ts
 if (diff < -60_000) return 'scheduled' // future-dated GDACS entries
 if (diff < 60_000) return 'just now'
 const m = Math.floor(diff / 60_000)
 if (m < 60) return `${m} min ago`
 const h = Math.floor(m / 60)
 if (h < 24) return `${h} h ago`
 return `${Math.floor(h / 24)} d ago`
}

function clockTime(ts: number | undefined): string {
 if (ts === undefined || !Number.isFinite(ts)) return ':'
 return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function dateOnly(iso: string | undefined): string {
 if (!iso) return 'date unknown'
 const t = Date.parse(iso)
 if (!Number.isFinite(t)) return iso
 return new Date(t).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' })
}

function weatherText(code: number): string {
 if (code < 0) return 'weather code unavailable'
 if (code === 0) return 'Clear sky'
 if (code === 1) return 'Mainly clear'
 if (code === 2) return 'Partly cloudy'
 if (code === 3) return 'Overcast'
 if (code === 45 || code === 48) return 'Fog'
 if (code >= 51 && code <= 55) return 'Drizzle'
 if (code === 56 || code === 57) return 'Freezing drizzle'
 if (code >= 61 && code <= 65) return 'Rain'
 if (code === 66 || code === 67) return 'Freezing rain'
 if (code >= 71 && code <= 77) return 'Snow'
 if (code >= 80 && code <= 82) return 'Rain showers'
 if (code === 85 || code === 86) return 'Snow showers'
 if (code === 95) return 'Thunderstorm'
 if (code === 96 || code === 99) return 'Thunderstorm with hail'
 return `WMO code ${code}`
}

function alertBadgeClass(level: string | undefined): string {
 switch (level) {
 case 'RED':
 return 'bg-red-600/15 text-red-700 dark:text-red-400 border-red-600/40'
 case 'ORANGE':
 return 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/40'
 case 'GREEN':
 return 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 border-emerald-600/40'
 default:
 return ''
 }
}

function itemSubtitle(item: HazardItem): string {
 const bits: string[] = []
 if (item.place) bits.push(item.place)
 else if (item.country) bits.push(item.country)
 if (item.country && item.place) bits.push(item.country)
 return bits.join(' · ')
}

// ---------------------------------------------------------------- NEW-since-last-look
// Seen hazard ids persist in localStorage (capped at 2000). A feed entry whose id is
// not in the seen set gets a NEW badge until it has been on screen for 8 seconds or
// the user clicks Refresh. When storage is unavailable everything counts as seen:
// guessing what is new would be fabrication.

const WATCH_SEEN_KEY = 'ec-watch-seen'
const WATCH_SEEN_CAP = 2000

interface WatchSeenState {
 ids: Set<string>
 storageOk: boolean
}

function readWatchSeen(): WatchSeenState {
 try {
  const raw = window.localStorage.getItem(WATCH_SEEN_KEY)
  if (!raw) return { ids: new Set(), storageOk: true }
  const parsed: unknown = JSON.parse(raw)
  const ids = new Set<string>()
  if (Array.isArray(parsed)) {
   for (const v of parsed) if (typeof v === 'string') ids.add(v)
  }
  return { ids, storageOk: true }
 } catch {
  return { ids: new Set(), storageOk: false }
 }
}

// ---------------------------------------------------------------- map style + layers

function watchStyle(): StyleSpecification {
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

const SOURCE_BY_KIND: Record<HazardKind, string> = {
 earthquake: 'watch-earthquake',
 volcano: 'watch-volcano',
 flood: 'watch-flood',
 wildfire: 'watch-wildfire',
 cyclone: 'watch-cyclone',
 drought: 'watch-drought',
}

const POPUP_LAYERS = [
 'layer-earthquake',
 'layer-volcano-ring',
 'layer-volcano-core',
 'layer-flood',
 'layer-wildfire',
 'layer-cyclone',
 'layer-drought',
]

function addHazardSourcesAndLayers(map: MaplibreMap): void {
 for (const kind of KIND_ORDER) {
 map.addSource(SOURCE_BY_KIND[kind], {
 type: 'geojson',
 data: { type: 'FeatureCollection', features: [] },
 })
 }
 const stroke = { 'circle-stroke-width': 1, 'circle-stroke-color': '#ffffff' }

 map.addLayer({
 id: 'layer-drought',
 type: 'circle',
 source: SOURCE_BY_KIND.drought,
 paint: {
 'circle-radius': 6,
 'circle-color': '#a16207',
 'circle-opacity': 0.35,
 'circle-stroke-width': 1.5,
 'circle-stroke-color': '#a16207',
 },
 })
 map.addLayer({
 id: 'layer-flood',
 type: 'circle',
 source: SOURCE_BY_KIND.flood,
 paint: { 'circle-radius': 6, 'circle-color': '#f97316', 'circle-opacity': 0.85, ...stroke },
 })
 map.addLayer({
 id: 'layer-wildfire',
 type: 'circle',
 source: SOURCE_BY_KIND.wildfire,
 paint: { 'circle-radius': 6, 'circle-color': '#ea580c', 'circle-opacity': 0.85, ...stroke },
 })
 map.addLayer({
 id: 'layer-cyclone',
 type: 'circle',
 source: SOURCE_BY_KIND.cyclone,
 paint: {
 'circle-radius': 9,
 'circle-color': '#dc2626',
 'circle-opacity': 0.12,
 'circle-stroke-width': 2.5,
 'circle-stroke-color': '#dc2626',
 },
 })
 map.addLayer({
 id: 'layer-earthquake',
 type: 'circle',
 source: SOURCE_BY_KIND.earthquake,
 paint: {
 'circle-radius': [
 'interpolate',
 ['linear'],
 ['get', 'magnitude'],
 2.5, 4,
 5, 7,
 8, 11,
 ],
 'circle-color': [
 'interpolate',
 ['linear'],
 ['get', 'magnitude'],
 2.5, '#f59e0b',
 5, '#f97316',
 7, '#dc2626',
 ],
 'circle-opacity': 0.9,
 ...stroke,
 },
 })
 map.addLayer({
 id: 'layer-volcano-ring',
 type: 'circle',
 source: SOURCE_BY_KIND.volcano,
 paint: {
 'circle-radius': 8,
 'circle-color': '#dc2626',
 'circle-opacity': 0.4,
 'circle-stroke-width': 2.5,
 'circle-stroke-color': '#dc2626',
 },
 })
 map.addLayer({
 id: 'layer-volcano-core',
 type: 'circle',
 source: SOURCE_BY_KIND.volcano,
 paint: { 'circle-radius': 2.5, 'circle-color': '#dc2626', 'circle-opacity': 1 },
 })
}

function popupHtml(item: HazardItem): string {
 const lines: string[] = []
 lines.push(`<strong>${escapeHtml(item.title)}</strong>`)
 const bits: string[] = []
 if (item.magnitude !== undefined) bits.push(`M ${item.magnitude.toFixed(1)}`)
 if (item.depthKm !== undefined) bits.push(`${Math.round(item.depthKm)} km deep`)
 if (item.alertLevel) bits.push(`alert ${escapeHtml(item.alertLevel)}`)
 if (item.severityText) bits.push(escapeHtml(item.severityText))
 if (bits.length) lines.push(escapeHtml(bits.join(' · ')))
 const sub = itemSubtitle(item)
 if (sub) lines.push(escapeHtml(sub))
 lines.push(escapeHtml(timeAgo(item.time)))
 const links = [`<a href="${escapeHtml(item.url)}" target="_blank" rel="noreferrer">Details</a>`]
 if (item.reportUrl) {
 links.push(`<a href="${escapeHtml(item.reportUrl)}" target="_blank" rel="noreferrer">GDACS report</a>`)
 }
 lines.push(links.join(' · '))
 return `<div style="font-size:12px;line-height:1.45">${lines.join('<br/>')}</div>`
}

function bindPopupHandlers(map: MaplibreMap, maplibregl: typeof import('maplibre-gl'), popupRef: { current: MaplibrePopup | null }): void {
 const openPopup = (item: HazardItem) => {
 if (popupRef.current) {
 popupRef.current.remove()
 popupRef.current = null
 }
 popupRef.current = new maplibregl.Popup({ offset: 10, maxWidth: '260px' })
 .setLngLat([item.lon, item.lat])
 .setHTML(popupHtml(item))
 .addTo(map)
 }
 for (const layerId of POPUP_LAYERS) {
 map.on('click', layerId, (e: MapLayerMouseEvent) => {
 const props = e.features?.[0]?.properties as (HazardItem & Record<string, unknown>) | undefined
 if (!props || props.lon === undefined || props.lat === undefined) return
 openPopup(props as unknown as HazardItem)
 })
 map.on('mouseenter', layerId, () => {
 map.getCanvas().style.cursor = 'pointer'
 })
 map.on('mouseleave', layerId, () => {
 map.getCanvas().style.cursor = ''
 })
 }
}

function latestRadarPath(rain: RainResponse | null): string | undefined {
 const past = rain?.radar?.past ?? []
 const nowcast = rain?.radar?.nowcast ?? []
 return past[past.length - 1]?.path ?? nowcast[nowcast.length - 1]?.path
}

// ---------------------------------------------------------------- model outlook helpers (task 4-c)
// 16-day forecast / GloFAS flood / CMIP6 climate, all MODEL OUTPUTS, honestly labeled.

/** Shared coordinate controls for the model-outlook tabs: map center + manual lat/lon fallback. */
function CoordControls({
 coords,
 loading,
 onUseMap,
 onManual,
}: {
 coords: { lat: number; lon: number } | null
 loading: boolean
 onUseMap: () => void
 onManual: (lat: number, lon: number) => void
}) {
 const [latIn, setLatIn] = useState('')
 const [lonIn, setLonIn] = useState('')
 const [invalid, setInvalid] = useState(false)
 const submit = () => {
 const la = Number.parseFloat(latIn.trim())
 const lo = Number.parseFloat(lonIn.trim())
 if (!Number.isFinite(la) || !Number.isFinite(lo) || la < -90 || la > 90 || lo < -180 || lo > 180) {
 setInvalid(true)
 return
 }
 setInvalid(false)
 onManual(la, lo)
 }
 return (
 <div className="space-y-1.5">
 <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
 <span>
 {coords ? `sampled at ${coords.lat.toFixed(2)}, ${coords.lon.toFixed(2)}` : 'no location sampled yet'}
 </span>
 <Button variant="outline" size="sm" className="h-7 shrink-0 px-2 text-[11px]" onClick={onUseMap} disabled={loading}>
 Use current map view
 </Button>
 </div>
 <div className="flex items-center gap-1.5">
 <Input
 value={latIn}
 onChange={(e) => {
 setLatIn(e.target.value)
 setInvalid(false)
 }}
 onKeyDown={(e) => e.key === 'Enter' && submit()}
 placeholder="lat"
 inputMode="decimal"
 aria-label="Latitude for model outlook"
 className="h-7 flex-1 text-[11px]"
 />
 <Input
 value={lonIn}
 onChange={(e) => {
 setLonIn(e.target.value)
 setInvalid(false)
 }}
 onKeyDown={(e) => e.key === 'Enter' && submit()}
 placeholder="lon"
 inputMode="decimal"
 aria-label="Longitude for model outlook"
 className="h-7 flex-1 text-[11px]"
 />
 <Button variant="outline" size="sm" className="h-7 shrink-0 px-2 text-[11px]" onClick={submit} disabled={loading}>
 Fetch
 </Button>
 </div>
 {invalid && (
 <p className="text-[11px] text-destructive">Enter decimal degrees, lat −90…90, lon −180…180.</p>
 )}
 </div>
 )
}

/** 30-day GloFAS discharge: bars = daily discharge, light band = ensemble min–max, amber = flagged. */
function FloodChart({ days, flagged, scaleMax }: { days: FloodDay[]; flagged: Set<number>; scaleMax: number }) {
 const pct = (v: number) => Math.max(1.5, Math.min(100, (v / scaleMax) * 100))
 return (
 <div>
 <div className="relative h-28">
 <div className="absolute inset-0 flex gap-[2px]">
 {days.map((d, i) => {
 const isFlag = flagged.has(i)
 const bandBottom = d.min !== null ? pct(d.min) : null
 const bandTop = d.max !== null ? pct(d.max) : null
 const bandH = bandBottom !== null && bandTop !== null ? Math.max(1, bandTop - bandBottom) : null
 const parts: string[] = [d.date]
 if (d.discharge !== null) parts.push(`discharge ${d.discharge} m³/s`)
 else parts.push('discharge n/a')
 if (d.mean !== null) parts.push(`ensemble mean ${d.mean}`)
 if (d.max !== null && d.min !== null) parts.push(`band ${d.min}–${d.max}`)
 if (isFlag) parts.push('above typical')
 return (
 <div key={d.date} className="relative h-full min-w-[3px] flex-1" title={parts.join(' · ')}>
 {bandH !== null && bandBottom !== null && (
 <div
 aria-hidden
 className="absolute w-full rounded-sm bg-emerald-500/15"
 style={{ bottom: `${bandBottom}%`, height: `${bandH}%` }}
 />
 )}
 {d.discharge !== null && (
 <div
 aria-hidden
 className={`absolute bottom-0 w-full rounded-sm ${isFlag ? 'bg-amber-500/90' : 'bg-emerald-500/80'}`}
 style={{ height: `${pct(d.discharge)}%` }}
 />
 )}
 </div>
 )
 })}
 </div>
 </div>
 <div className="flex justify-between text-[10px] text-muted-foreground">
 <span>{days[0]?.date.slice(5)}</span>
 <span>30-day river discharge (m³/s)</span>
 <span>{days[days.length - 1]?.date.slice(5)}</span>
 </div>
 </div>
 )
}

/** Yearly mean temperature as a compact amber SVG sparkline (futures-view line idiom). */
function ClimateTempSpark({ points }: { points: ClimateYearPoint[] }) {
 const chart = useMemo(() => {
 const pts = points.filter((p): p is ClimateYearPoint & { tempC: number } => p.tempC !== null)
 if (pts.length < 2) return null
 const min = Math.min(...pts.map((p) => p.tempC))
 const max = Math.max(...pts.map((p) => p.tempC))
 const span = max - min || 1
 const y0 = pts[0].year
 const y1 = pts[pts.length - 1].year
 const yr = y1 - y0 || 1
 return {
 d: pts
 .map((p, i) => `${i === 0 ? 'M' : 'L'}${(((p.year - y0) / yr) * 300).toFixed(1)},${(40 - ((p.tempC - min) / span) * 34).toFixed(1)}`)
 .join(' '),
 min,
 max,
 }
 }, [points])
 if (!chart) return <p className="text-[11px] text-muted-foreground">No temperature data in this window.</p>
 return (
 <div>
 <svg viewBox="0 0 300 40" className="h-12 w-full" aria-label="Yearly mean temperature, model projection">
 <path d={chart.d} fill="none" stroke="#f59e0b" strokeWidth="1.5" />
 </svg>
 <div className="flex justify-between text-[10px] text-muted-foreground">
 <span>{points[0]?.year}</span>
 <span>
 {chart.min.toFixed(1)}–{chart.max.toFixed(1)} °C
 </span>
 <span>{points[points.length - 1]?.year}</span>
 </div>
 </div>
 )
}

/** Yearly precipitation total as compact emerald SVG bars (futures-view histogram idiom). */
function ClimatePrecipBars({ points }: { points: ClimateYearPoint[] }) {
 const bins = useMemo(() => {
 const pts = points.filter((p): p is ClimateYearPoint & { precipMm: number } => p.precipMm !== null)
 const max = Math.max(1, ...pts.map((p) => p.precipMm))
 return { pts, max }
 }, [points])
 if (bins.pts.length === 0)
 return <p className="text-[11px] text-muted-foreground">No precipitation data in this window.</p>
 return (
 <div>
 <svg
 viewBox={`0 0 ${bins.pts.length * 3} 40`}
 className="h-12 w-full"
 aria-label="Yearly precipitation total, model projection"
 preserveAspectRatio="none"
 >
 {bins.pts.map((p, i) => (
 <rect
 key={p.year}
 x={i * 3 + 0.5}
 y={40 - (p.precipMm / bins.max) * 37}
 width={2}
 height={Math.max(0.5, (p.precipMm / bins.max) * 37)}
 fill="#10b981"
 opacity={0.8}
 >
 <title>{`${p.year}: ${p.precipMm} mm`}</title>
 </rect>
 ))}
 </svg>
 <div className="flex justify-between text-[10px] text-muted-foreground">
 <span>{points[0]?.year}</span>
 <span>peak {Math.round(bins.max)} mm/yr</span>
 <span>{points[points.length - 1]?.year}</span>
 </div>
 </div>
 )
}

// ---------------------------------------------------------------- component

export function EarthWatchView() {
 const containerRef = useRef<HTMLDivElement | null>(null)
 const mapRef = useRef<MaplibreMap | null>(null)
 const maplibreRef = useRef<typeof import('maplibre-gl') | null>(null)
 const popupRef = useRef<MaplibrePopup | null>(null)
 const radarPathRef = useRef<string | null>(null)

 const [mapReady, setMapReady] = useState(false)
 const [events, setEvents] = useState<EventsResponse | null>(null)
 const [eventsLoading, setEventsLoading] = useState(true)
 const [eventsError, setEventsError] = useState<string | null>(null)

 const [rain, setRain] = useState<RainResponse | null>(null)
 const [rainLoading, setRainLoading] = useState(true)
 const [rainCoords, setRainCoords] = useState<{ lat: number; lon: number } | null>(null)
 const [rainNetError, setRainNetError] = useState<string | null>(null)
 const [radarOn, setRadarOn] = useState(false)

 // model outlooks (task 4-c): 16-day forecast, GloFAS flood, CMIP6 climate
 const [forecast, setForecast] = useState<ForecastResponse | null>(null)
 const [forecastLoading, setForecastLoading] = useState(false)

 const [flood, setFlood] = useState<FloodResponse | null>(null)
 const [floodLoading, setFloodLoading] = useState(false)
 const [floodCoords, setFloodCoords] = useState<{ lat: number; lon: number } | null>(null)
 const [floodTried, setFloodTried] = useState(false)

 const [climate, setClimate] = useState<ClimateResponse | null>(null)
 const [climateLoading, setClimateLoading] = useState(false)
 const [climateCoords, setClimateCoords] = useState<{ lat: number; lon: number } | null>(null)
 const [climateTried, setClimateTried] = useState(false)
 const [climateWindow, setClimateWindow] = useState('1950-2050')

 const [tab, setTab] = useState('volcanoes')
 const [newsTopic, setNewsTopic] = useState<NewsTopic>('disasters')
 const [newsByTopic, setNewsByTopic] = useState<Partial<Record<NewsTopic, NewsResponse>>>({})
 const [newsRefreshedAt, setNewsRefreshedAt] = useState<number | null>(null)
 const [newsLoading, setNewsLoading] = useState(false)
 const [newsError, setNewsError] = useState<string | null>(null)

 // NEW-since-last-look: seen ids load once at mount; before that nothing is flagged
 // (the feed has not rendered yet), and without storage nothing is ever flagged.
 const [seen, setSeen] = useState<WatchSeenState>({ ids: new Set(), storageOk: true })

 useEffect(() => {
  setSeen(readWatchSeen())
 }, [])

 /** Fold the currently displayed ids into the seen set and persist them (capped). */
 const markSeen = useCallback((items: HazardItem[]) => {
  if (!items.length) return
  setSeen((prev) => {
   if (!prev.storageOk) return prev
   const merged = new Set(prev.ids)
   for (const it of items) merged.add(it.id)
   const arr = [...merged]
   if (arr.length > WATCH_SEEN_CAP) arr.splice(0, arr.length - WATCH_SEEN_CAP)
   try {
    window.localStorage.setItem(WATCH_SEEN_KEY, JSON.stringify(arr))
   } catch {
    // write failed (quota or storage disabled): stop flagging NEW for this session
    return { ids: new Set(arr), storageOk: false }
   }
   return { ids: new Set(arr), storageOk: true }
  })
 }, [])

 // ---- data fetchers ------------------------------------------------

 const fetchEvents = useCallback(async () => {
 setEventsLoading(true)
 try {
 const res = await fetch('/api/watch/events')
 const body = (await res.json()) as EventsResponse & { error?: string }
 if (!res.ok) throw new Error(body?.error ?? `events API HTTP ${res.status}`)
 setEvents(body)
 setEventsError(null)
 } catch (e) {
 setEventsError(e instanceof Error ? e.message : String(e))
 } finally {
 setEventsLoading(false)
 }
 }, [])

 const fetchRain = useCallback(async (lat: number, lon: number) => {
 setRainLoading(true)
 setRainCoords({ lat, lon })
 try {
 const res = await fetch(`/api/watch/rain?lat=${lat}&lon=${lon}`)
 const body = (await res.json()) as RainResponse & { error?: string }
 if (!res.ok && !body?.rain && !body?.radar) {
 throw new Error(body?.error ?? `rain API HTTP ${res.status}`)
 }
 setRain(body)
 setRainNetError(null)
 } catch (e) {
 setRainNetError(e instanceof Error ? e.message : String(e))
 } finally {
 setRainLoading(false)
 }
 }, [])

 // 16-day model outlook, same coords as the rain nowcast, separate keyless endpoint
 const fetchForecast = useCallback(async (lat: number, lon: number) => {
 setForecastLoading(true)
 try {
 const res = await fetch(`/api/watch/forecast?lat=${lat}&lon=${lon}`)
 const body = (await res.json()) as ForecastResponse & { error?: string }
 if (!res.ok) throw new Error(body?.error ?? `forecast API HTTP ${res.status}`)
 setForecast(body)
 } catch (e) {
 // honest verbatim error, kept in the response field so the UI can show it
 setForecast({
 daily: [],
 next12h: [],
 timezone: '',
 attribution: 'Open-Meteo (ECMWF/GFS blend)',
 fetchedAt: Date.now(),
 error: e instanceof Error ? e.message : String(e),
 })
 } finally {
 setForecastLoading(false)
 }
 }, [])

 const fetchRainAndForecast = useCallback(
 (lat: number, lon: number) => {
 fetchRain(lat, lon)
 fetchForecast(lat, lon)
 },
 [fetchRain, fetchForecast]
 )

 const fetchFlood = useCallback(async (lat: number, lon: number) => {
 setFloodLoading(true)
 setFloodCoords({ lat, lon })
 try {
 const res = await fetch(`/api/watch/flood?lat=${lat}&lon=${lon}`)
 const body = (await res.json()) as FloodResponse & { error?: string }
 if (!res.ok) throw new Error(body?.error ?? `flood API HTTP ${res.status}`)
 setFlood(body)
 } catch (e) {
 setFlood({
 daily: [],
 flaggedDays: [],
 riverNote: '',
 attribution: 'Copernicus GloFAS via Open-Meteo Flood API',
 fetchedAt: Date.now(),
 error: e instanceof Error ? e.message : String(e),
 })
 } finally {
 setFloodLoading(false)
 }
 }, [])

 const fetchClimate = useCallback(async (lat: number, lon: number) => {
 setClimateLoading(true)
 setClimateCoords({ lat, lon })
 try {
 const res = await fetch(`/api/watch/climate?lat=${lat}&lon=${lon}`)
 const body = (await res.json()) as ClimateResponse & { error?: string }
 if (!res.ok) throw new Error(body?.error ?? `climate API HTTP ${res.status}`)
 setClimate(body)
 } catch (e) {
 setClimate({
 baseline: { tempC: 0, precipMm: 0 },
 proj: [],
 series: [],
 modelNote: '',
 attribution: 'Open-Meteo Climate API (CMIP6)',
 fetchedAt: Date.now(),
 error: e instanceof Error ? e.message : String(e),
 })
 } finally {
 setClimateLoading(false)
 }
 }, [])

 const fetchNews = useCallback(async (topic: NewsTopic) => {
 setNewsLoading(true)
 setNewsError(null)
 try {
 // cache-buster: the client always wants the freshest scraped headlines
 const res = await fetch(`/api/watch/news?topic=${topic}&t=${Math.floor(Date.now() / 90_000)}`)
 const body = (await res.json()) as NewsResponse & { error?: string }
 if (!res.ok) throw new Error(body?.sourceErrors?.join('; ') ?? body?.error ?? `news API HTTP ${res.status}`)
 setNewsByTopic((prev) => ({ ...prev, [topic]: body }))
 setNewsRefreshedAt(Date.now())
 } catch (e) {
 setNewsError(e instanceof Error ? e.message : String(e))
 } finally {
 setNewsLoading(false)
 }
 }, [])

 // ---- map lifecycle ------------------------------------------------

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
 style: watchStyle(),
 center: INITIAL_CENTER,
 zoom: INITIAL_ZOOM,
 attributionControl: { compact: true },
 })
 mapRef.current = map
 map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
 map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right')
 map.on('load', () => {
 if (cancelled || !map) return
 addHazardSourcesAndLayers(map)
 bindPopupHandlers(map, maplibregl, popupRef)
 setMapReady(true)
 })
 })()
 return () => {
 cancelled = true
 if (popupRef.current) {
 popupRef.current.remove()
 popupRef.current = null
 }
 map?.remove()
 mapRef.current = null
 setMapReady(false)
 }
 }, [])

 // push fetched events into the map sources
 useEffect(() => {
 const map = mapRef.current
 if (!map || !mapReady) return
 const items = events?.items ?? []
 for (const kind of KIND_ORDER) {
 const src = map.getSource(SOURCE_BY_KIND[kind]) as GeoJSONSource | undefined
 if (!src) continue
 const feats = items
 .filter((i) => i.kind === kind)
 .map((i) => ({
 type: 'Feature' as const,
 geometry: { type: 'Point' as const, coordinates: [i.lon, i.lat] },
 properties: { ...i },
 }))
 src.setData({ type: 'FeatureCollection', features: feats })
 }
 }, [events, mapReady])

 // rain radar raster overlay
 useEffect(() => {
 const map = mapRef.current
 const maplibregl = maplibreRef.current
 if (!map || !mapReady || !maplibregl) return
 const path = latestRadarPath(rain)
 if (radarOn && rain?.radar && path) {
 if (radarPathRef.current !== path) {
 // frame changed, rebuild the raster source (tiles are baked into the source)
 if (map.getLayer('layer-radar')) map.removeLayer('layer-radar')
 if (map.getSource('watch-radar')) map.removeSource('watch-radar')
 map.addSource('watch-radar', {
 type: 'raster',
 tiles: [`${rain.radar.host}${path}/256/{z}/{x}/{y}/2/1_1.png`],
 tileSize: 256,
 attribution:
 '<a href="https://www.rainviewer.com" target="_blank" rel="noreferrer">RainViewer</a>',
 })
 map.addLayer({
 id: 'layer-radar',
 type: 'raster',
 source: 'watch-radar',
 paint: { 'raster-opacity': 0.55 },
 })
 radarPathRef.current = path
 }
 map.setLayoutProperty('layer-radar', 'visibility', 'visible')
 } else if (map.getLayer('layer-radar')) {
 map.setLayoutProperty('layer-radar', 'visibility', 'none')
 }
 }, [radarOn, rain, mapReady])

 // ---- initial loads ------------------------------------------------

 useEffect(() => {
 fetchEvents()
 fetchRainAndForecast(INITIAL_CENTER[1], INITIAL_CENTER[0])
 }, [fetchEvents, fetchRainAndForecast])

 useEffect(() => {
 if (tab !== 'news') return
 if (newsByTopic[newsTopic] || newsLoading) return
 fetchNews(newsTopic)
 }, [tab, newsTopic, newsByTopic, newsLoading, fetchNews])

 // LIVE news, auto-refresh the visible topic every 90 s while the tab is open
 useEffect(() => {
 if (tab !== 'news') return
 const id = setInterval(() => {
 if (!newsLoading) fetchNews(newsTopic)
 }, 90_000)
 return () => clearInterval(id)
 }, [tab, newsTopic, newsLoading, fetchNews])

 // lazy-load model outlooks the first time their tab opens (map center coords)
 useEffect(() => {
 if (tab !== 'flood' || floodTried || floodLoading) return
 setFloodTried(true)
 const c = mapRef.current?.getCenter()
 if (c) fetchFlood(c.lat, c.lng)
 }, [tab, floodTried, floodLoading, fetchFlood])

 useEffect(() => {
 if (tab !== 'climate' || climateTried || climateLoading) return
 setClimateTried(true)
 const c = mapRef.current?.getCenter()
 if (c) fetchClimate(c.lat, c.lng)
 }, [tab, climateTried, climateLoading, fetchClimate])

 // ---- derived lists ------------------------------------------------

 const volcanoes = useMemo(
 () => (events?.items ?? []).filter((i) => i.kind === 'volcano'),
 [events]
 )
 const quakes = useMemo(
 () =>
 (events?.items ?? [])
 .filter((i) => i.kind === 'earthquake')
 .sort((a, b) => (b.magnitude ?? 0) - (a.magnitude ?? 0)),
 [events]
 )
 const stormGroups = useMemo(
 () =>
 (
 [
 { kind: 'flood' as const, icon: Waves, label: 'Floods' },
 { kind: 'cyclone' as const, icon: Wind, label: 'Cyclones' },
 { kind: 'wildfire' as const, icon: Flame, label: 'Wildfires' },
 { kind: 'drought' as const, icon: Sprout, label: 'Droughts' },
 ] as const
 ).map((g) => ({
 ...g,
 items: (events?.items ?? []).filter((i) => i.kind === g.kind),
 })),
 [events]
 )

 // feed entries never recorded as seen get the NEW badge (no-op without storage)
 const newIds = useMemo(() => {
 if (!seen.storageOk) return new Set<string>()
 const out = new Set<string>()
 for (const it of events?.items ?? []) if (!seen.ids.has(it.id)) out.add(it.id)
 return out
 }, [events, seen])

 // after 8 seconds on screen the visible ids count as seen; Refresh clicks mark them earlier
 useEffect(() => {
 const items = events?.items ?? []
 if (items.length === 0) return
 const t = setTimeout(() => markSeen(items), 8000)
 return () => clearTimeout(t)
 }, [events, markSeen])

 const flyToItem = useCallback((item: HazardItem) => {
 mapRef.current?.flyTo({ center: [item.lon, item.lat], zoom: 5 })
 }, [])

 const handleRefresh = useCallback(() => {
 // the ids on screen now count as seen before the refetch replaces them
 if (events?.items.length) markSeen(events.items)
 fetchEvents()
 const c = mapRef.current?.getCenter()
 if (rainCoords) fetchRainAndForecast(rainCoords.lat, rainCoords.lon)
 else if (c) fetchRainAndForecast(c.lat, c.lng)
 if (floodCoords) fetchFlood(floodCoords.lat, floodCoords.lon)
 if (climateCoords) fetchClimate(climateCoords.lat, climateCoords.lon)
 }, [events, markSeen, fetchEvents, fetchRainAndForecast, fetchFlood, fetchClimate, rainCoords, floodCoords, climateCoords])

 const useMapViewForRain = useCallback(() => {
 const c = mapRef.current?.getCenter()
 if (c) fetchRainAndForecast(c.lat, c.lng)
 }, [fetchRainAndForecast])

 const useMapViewForFlood = useCallback(() => {
 const c = mapRef.current?.getCenter()
 if (c) fetchFlood(c.lat, c.lng)
 }, [fetchFlood])

 const useMapViewForClimate = useCallback(() => {
 const c = mapRef.current?.getCenter()
 if (c) fetchClimate(c.lat, c.lng)
 }, [fetchClimate])

 const radarAvailable = Boolean(rain?.radar)
 const cyber = events?.cyber
 const cisaError = events?.sourceErrors.find((s) => s.startsWith('cisa'))
 const rainMaxMm = rain?.rain ? Math.max(0.5, ...rain.rain.next24h.map((x) => x.mm)) : 1

 // model-outlook derived scales
 const forecastMaxMm = forecast?.daily.length
 ? Math.max(0.5, ...forecast.daily.map((d) => d.precipMm))
 : 1
 const next12hMaxMm = forecast?.next12h.length
 ? Math.max(0.5, ...forecast.next12h.map((h) => h.mm))
 : 1
 const floodFlaggedSet = useMemo(() => new Set(flood?.flaggedDays ?? []), [flood])
 const floodScaleMax = useMemo(() => {
 const vals: number[] = []
 for (const d of flood?.daily ?? []) {
 if (d.discharge !== null) vals.push(d.discharge)
 if (d.max !== null) vals.push(d.max)
 }
 return Math.max(0.1, ...vals) * 1.08
 }, [flood])
 const climateWindowed = useMemo(() => {
 if (!climate) return []
 const [from, to] = climateWindow.split('-').map((n) => Number.parseInt(n, 10))
 if (!Number.isFinite(from) || !Number.isFinite(to)) return climate.series
 return climate.series.filter((p) => p.year >= from && p.year <= to)
 }, [climate, climateWindow])

 // ---- small render helpers -----------------------------------------

 const hazardCard = (item: HazardItem, opts?: { showMag?: boolean }) => (
 <div
 key={item.id}
 className="cursor-pointer rounded-lg border p-3 space-y-1 transition-colors hover:bg-accent/50"
 onMouseEnter={() => flyToItem(item)}
 onClick={() => flyToItem(item)}
 >
 <div className="flex items-start justify-between gap-2">
 <span className="text-sm font-medium leading-snug">
 {opts?.showMag && item.magnitude !== undefined
 ? `M ${item.magnitude.toFixed(1)}, ${item.title}`
 : item.title}
 </span>
 <span className="flex shrink-0 items-center gap-1">
 {newIds.has(item.id) && (
 <Badge
 className="bg-primary px-1.5 py-0 text-[10px] text-primary-foreground"
 title="First time this entry appeared in your feed"
 >
 NEW
 </Badge>
 )}
 {item.alertLevel ? (
 <Badge variant="outline" className={`shrink-0 ${alertBadgeClass(item.alertLevel)}`}>
 {item.alertLevel}
 </Badge>
 ) : null}
 </span>
 </div>
 <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
 {itemSubtitle(item) && (
 <span className="inline-flex items-center gap-1">
 <MapPin className="h-3 w-3" /> {itemSubtitle(item)}
 </span>
 )}
 {opts?.showMag && item.depthKm !== undefined && <span>{Math.round(item.depthKm)} km deep</span>}
 <span>{timeAgo(item.time)}</span>
 {item.severityText && <span>severity {item.severityText}</span>}
 </div>
 <a
 href={item.reportUrl ?? item.url}
 target="_blank"
 rel="noreferrer"
 className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
 onClick={(e) => e.stopPropagation()}
 >
 {item.reportUrl ? 'GDACS report' : 'Details'} <ExternalLink className="h-3 w-3" />
 </a>
 </div>
 )

 const amberAlertClass = 'border-amber-500/50 bg-amber-500/10 text-amber-900 dark:text-amber-200'

 // ---------------------------------------------------------------- render

 return (
 <div className="flex h-full min-h-0 flex-1 flex-col gap-4 p-4 lg:flex-row">
 {/* MAP AREA */}
 <div className="relative min-h-[280px] flex-1 overflow-hidden rounded-xl border bg-muted lg:min-h-0">
 <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} aria-label="Live hazard map" role="application" />
 {!mapReady && (
 <div className="absolute top-2 left-2 z-10">
 <Badge variant="secondary" className="gap-1">
 <Loader2 className="h-3 w-3 animate-spin" /> initializing map
 </Badge>
 </div>
 )}
 {/* LEGEND */}
 <div className="absolute bottom-3 left-3 z-10 max-w-[210px] rounded-lg border bg-card/90 p-2.5 text-xs shadow-sm backdrop-blur">
 <p className="mb-1.5 font-semibold">Legend, live hazards</p>
 <ul className="space-y-1">
 {KIND_ORDER.map((kind) => {
 const meta = KIND_META[kind]
 const outlined = kind === 'cyclone' || kind === 'drought'
 return (
 <li key={kind} className="flex items-center gap-2">
 <span
 aria-hidden
 className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
 style={{
 backgroundColor: outlined ? 'transparent' : meta.color,
 border: outlined ? `2px solid ${meta.color}` : 'none',
 }}
 />
 <span className="text-muted-foreground">
 {meta.label}
 {kind === 'earthquake' ? ' (amber → red, size ∝ M)' : ''}
 </span>
 </li>
 )
 })}
 {radarOn && radarAvailable && (
 <li className="flex items-center gap-2">
 <span aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500/60" />
 <span className="text-muted-foreground">Rain radar (RainViewer)</span>
 </li>
 )}
 </ul>
 </div>
 </div>

 {/* FEED PANEL */}
 <aside className="flex min-h-0 w-full flex-col border-t pt-4 lg:w-[380px] lg:border-t-0 lg:border-l lg:pl-4">
 {/* header row */}
 <div className="flex items-center justify-between gap-2 pb-3">
 <div className="min-w-0">
 <h2 className="flex items-center gap-1.5 text-sm font-semibold">
 <Activity className="h-4 w-4 text-primary" /> Live hazard monitor
 </h2>
 <p className="truncate text-[11px] text-muted-foreground">
 {events
 ? `${events.items.length} active hazards · fetched ${clockTime(events.fetchedAt)}`
 : 'fetching live feeds…'}
 </p>
 </div>
 <Button variant="outline" size="sm" onClick={handleRefresh} disabled={eventsLoading} className="shrink-0">
 {eventsLoading ? (
 <Loader2 className="h-3.5 w-3.5 animate-spin" />
 ) : (
 <RefreshCw className="h-3.5 w-3.5" />
 )}
 Refresh
 </Button>
 </div>

 {/* honest error banners */}
 <div className="space-y-2 pb-3">
 {eventsError && (
 <Alert className={amberAlertClass}>
 <TriangleAlert className="h-4 w-4" />
 <AlertDescription className="text-xs">
 Could not load hazard feeds: {eventsError}. The sources may be down or rate-limited, try Refresh.
 </AlertDescription>
 </Alert>
 )}
 {!eventsError && events && events.sourceErrors.length > 0 && (
 <Alert className={amberAlertClass}>
 <TriangleAlert className="h-4 w-4" />
 <AlertDescription className="text-xs">
 <p className="font-medium">Some feeds failed (rest shown from live data):</p>
 <ul className="mt-1 list-disc pl-4">
 {events.sourceErrors.map((err, i) => (
 <li key={i}>{err}</li>
 ))}
 </ul>
 </AlertDescription>
 </Alert>
 )}
 </div>

 {/* tabs */}
 <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
 <TabsList className="grid h-auto w-full grid-cols-3 gap-1">
 <TabsTrigger value="volcanoes" className="text-[11px] px-2">Volcanoes</TabsTrigger>
 <TabsTrigger value="quakes" className="text-[11px] px-2">Earthquakes</TabsTrigger>
 <TabsTrigger value="storms" className="text-[11px] px-2">Storms &amp; Floods</TabsTrigger>
 <TabsTrigger value="cyber" className="text-[11px] px-2">Cyber</TabsTrigger>
 <TabsTrigger value="rain" className="text-[11px] px-2">Rain</TabsTrigger>
 <TabsTrigger value="flood" className="text-[11px] px-2">Flood</TabsTrigger>
 <TabsTrigger value="climate" className="text-[11px] px-2">Climate</TabsTrigger>
 <TabsTrigger value="news" className="text-[11px] px-2">News</TabsTrigger>
 <TabsTrigger value="alerts" className="text-[11px] px-2">Alerts</TabsTrigger>
 </TabsList>

 <div className="scroll-slim min-h-0 flex-1 overflow-y-auto pt-3 pr-1 pb-2">
 {/* VOLCANOES */}
 <TabsContent value="volcanoes" className="mt-0 space-y-3">
 {eventsLoading && !events ? (
 <>
 <Skeleton className="h-20 w-full" />
 <Skeleton className="h-20 w-full" />
 </>
 ) : volcanoes.length === 0 ? (
 <p className="text-sm text-muted-foreground">
 No active GDACS volcano alerts right now.
 </p>
 ) : (
 <div className="space-y-2">{volcanoes.map((v) => hazardCard(v))}</div>
 )}
 <Alert className={amberAlertClass}>
 <Mountain className="h-4 w-4" />
 <AlertDescription className="text-xs space-y-1.5">
 <p>{events?.volcanoPredictabilityNote ?? FALLBACK_VOLCANO_NOTE}</p>
 <p className="flex flex-wrap gap-x-3 gap-y-1">
 <a href="https://volcano.si.edu" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium underline">
 Smithsonian GVP <ExternalLink className="h-3 w-3" />
 </a>
 <a href="https://volcanoes.usgs.gov" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium underline">
 USGS Volcano Hazards <ExternalLink className="h-3 w-3" />
 </a>
 </p>
 </AlertDescription>
 </Alert>
 </TabsContent>

 {/* EARTHQUAKES */}
 <TabsContent value="quakes" className="mt-0 space-y-2">
 <p className="text-[11px] text-muted-foreground">
 USGS M2.5+ events, past 24 hours, strongest first.
 </p>
 {eventsLoading && !events ? (
 <>
 <Skeleton className="h-20 w-full" />
 <Skeleton className="h-20 w-full" />
 </>
 ) : quakes.length === 0 ? (
 <p className="text-sm text-muted-foreground">No M2.5+ quakes in the feed right now.</p>
 ) : (
 <div className="space-y-2">{quakes.map((q) => hazardCard(q, { showMag: true }))}</div>
 )}
 </TabsContent>

 {/* STORMS & FLOODS */}
 <TabsContent value="storms" className="mt-0 space-y-4">
 {eventsLoading && !events ? (
 <Skeleton className="h-24 w-full" />
 ) : (
 stormGroups.map((g) => {
 const Icon = g.icon
 return (
 <div key={g.kind} className="space-y-2">
 <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
 <Icon className="h-3.5 w-3.5" /> {g.label} ({g.items.length})
 </div>
 {g.items.length === 0 ? (
 <p className="text-xs text-muted-foreground">none active</p>
 ) : (
 <div className="space-y-2">{g.items.map((it) => hazardCard(it))}</div>
 )}
 </div>
 )
 })
 )}
 </TabsContent>

 {/* CYBER */}
 <TabsContent value="cyber" className="mt-0 space-y-3">
 <Alert className={amberAlertClass}>
 <ShieldAlert className="h-4 w-4" />
 <AlertDescription className="text-xs">
 Live geo-tagged attack maps require proprietary threat feeds. We show the authoritative free
 feed (CISA KEV). Adding AlienVault OTX will layer country-tagged indicators.
 </AlertDescription>
 </Alert>
 {cyber && 'unavailable' in cyber ? (
 <Alert className={amberAlertClass}>
 <TriangleAlert className="h-4 w-4" />
 <AlertDescription className="text-xs">
 CISA KEV feed unavailable right now{cisaError ? `, ${cisaError}` : ''}. Try Refresh.
 </AlertDescription>
 </Alert>
 ) : cyber ? (
 <>
 <div className="rounded-lg border p-3">
 <div className="flex items-baseline gap-2">
 <span className="text-2xl font-semibold">{cyber.total}</span>
 <span className="text-xs text-muted-foreground">known exploited vulnerabilities</span>
 </div>
 {cyber.dateReleased && (
 <p className="mt-1 text-[11px] text-muted-foreground">
 catalog released {cyber.dateReleased ?? 'date unknown'} · cisa.gov/known-exploited-vulnerabilities-catalog
 </p>
 )}
 </div>
 <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
 Recently added
 </p>
 <div className="scroll-slim max-h-72 divide-y overflow-y-auto rounded-lg border">
 {cyber.recent.map((k) => (
 <div key={k.cveID} className="space-y-0.5 p-2.5">
 <div className="flex items-center justify-between gap-2">
 <span className="font-mono text-xs font-medium">{k.cveID}</span>
 {k.knownRansomwareUse && (
 <Badge variant="destructive" className="text-[10px]">ransomware</Badge>
 )}
 </div>
 <div className="text-[11px] text-muted-foreground">
 {k.vendorProject} · {k.product} · added {k.dateAdded}
 </div>
 {k.shortDescription && (
 <p className="line-clamp-2 text-[11px] text-muted-foreground">{k.shortDescription}</p>
 )}
 </div>
 ))}
 </div>
 </>
 ) : (
 <Skeleton className="h-24 w-full" />
 )}
 </TabsContent>

 {/* RAIN */}
 <TabsContent value="rain" className="mt-0 space-y-3">
 {rainLoading && !rain ? (
 <>
 <Skeleton className="h-24 w-full" />
 <Skeleton className="h-16 w-full" />
 </>
 ) : rain?.rain ? (
 <div className="space-y-3">
 <div className="space-y-2 rounded-lg border p-3">
 <div className="flex items-baseline gap-2">
 <CloudRain className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
 <span className="text-2xl font-semibold">{rain.rain.current.precipitationMm}</span>
 <span className="text-xs text-muted-foreground">mm, current precipitation</span>
 </div>
 <p className="text-xs">{weatherText(rain.rain.current.weatherCode)}</p>
 <div className="flex h-16 items-end gap-[2px] pt-1">
 {rain.rain.next24h.map((h) => {
 const pct = Math.max(4, Math.round((h.mm / rainMaxMm) * 100))
 return (
 <div
 key={h.time}
 title={`${h.time}: ${h.mm} mm`}
 className="min-w-[3px] flex-1 rounded-sm bg-emerald-500/80"
 style={{ height: `${pct}%` }}
 />
 )
 })}
 </div>
 <div className="flex justify-between text-[10px] text-muted-foreground">
 <span>now</span>
 <span>next 24 h precipitation (Open-Meteo, {rain.rain.timezone})</span>
 <span>+24 h</span>
 </div>
 </div>
 {/* 16-day MODEL outlook (task 4-c), a model forecast, not a prophecy */}
 <div className="space-y-2 rounded-lg border p-3">
 <div className="flex items-baseline justify-between gap-2">
 <p className="text-sm font-medium">16-day outlook</p>
 <span className="text-[10px] text-muted-foreground">Model forecast, updates continuously</span>
 </div>
 {forecastLoading && !forecast ? (
 <Skeleton className="h-24 w-full" />
 ) : forecast && !forecast.error && forecast.daily.length > 0 ? (
 <>
 <div className="flex h-16 items-end gap-[2px] pt-1">
 {forecast.daily.map((d) => {
 const pct = Math.max(4, Math.round((d.precipMm / forecastMaxMm) * 100))
 const title = `${d.date}: ${d.precipMm} mm · ${
 d.precipProb === null ? 'prob n/a' : `${d.precipProb}%`
 } · ${d.tMin ?? ':'}–${d.tMax ?? ':'} °C · ${weatherText(d.weatherCode)}`
 return (
 <div
 key={d.date}
 title={title}
 className={`min-w-[3px] flex-1 rounded-sm ${
 d.precipMm > 0 ? 'bg-emerald-500/80' : 'bg-emerald-500/20'
 }`}
 style={{ height: `${pct}%` }}
 />
 )
 })}
 </div>
 <div className="flex gap-[2px]">
 {forecast.daily.map((d) => (
 <div key={d.date} className="min-w-[3px] flex-1 text-center">
 <div className="text-[9px] leading-tight text-muted-foreground">
 {d.precipProb === null ? ':' : `${d.precipProb}%`}
 </div>
 <div className="text-[8px] leading-tight text-muted-foreground/80">
 {d.tMin !== null && d.tMax !== null ? `${Math.round(d.tMin)}/${Math.round(d.tMax)}` : ':'}
 </div>
 </div>
 ))}
 </div>
 <p className="text-[10px] text-muted-foreground">
 Bars: daily precipitation (mm) · text: rain chance % and tmin/tmax °C · Open-Meteo model blend ({forecast.timezone})
 </p>
 </>
 ) : forecast?.error ? (
 <Alert className={amberAlertClass}>
 <TriangleAlert className="h-4 w-4" />
 <AlertDescription className="text-xs">Forecast model says: {forecast.error}</AlertDescription>
 </Alert>
 ) : (
 <Skeleton className="h-24 w-full" />
 )}
 </div>
 {/* next 12 hours, hourly model strip (task 4-c) */}
 {forecast && !forecast.error && forecast.next12h.length > 0 && (
 <div className="space-y-2 rounded-lg border p-3">
 <div className="flex items-baseline justify-between gap-2">
 <p className="flex items-center gap-1.5 text-sm font-medium">
 <Droplets className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> Next 12 hours
 </p>
 <span className="text-[10px] text-muted-foreground">hourly model precipitation</span>
 </div>
 <div className="flex h-14 items-end gap-[2px] pt-1">
 {forecast.next12h.map((h) => {
 const pct = Math.max(4, Math.round((h.mm / next12hMaxMm) * 100))
 return (
 <div
 key={h.time}
 title={`${h.time}: ${h.mm} mm · ${h.prob === null ? 'prob n/a' : `${h.prob}%`}`}
 className={`min-w-[3px] flex-1 rounded-sm ${h.mm > 0 ? 'bg-emerald-500/80' : 'bg-emerald-500/20'}`}
 style={{ height: `${pct}%` }}
 />
 )
 })}
 </div>
 <div className="flex justify-between text-[10px] text-muted-foreground">
 <span>{forecast.next12h[0]?.time.slice(11, 16)}</span>
 <span>now → +12 h (mm)</span>
 <span>{forecast.next12h[forecast.next12h.length - 1]?.time.slice(11, 16)}</span>
 </div>
 </div>
 )}
 {rain.openMeteoError && (
 <Alert className={amberAlertClass}>
 <TriangleAlert className="h-4 w-4" />
 <AlertDescription className="text-xs">
 Open-Meteo says: {rain.openMeteoError}
 </AlertDescription>
 </Alert>
 )}
 <div className="space-y-2 rounded-lg border p-3">
 <div className="flex items-center justify-between gap-2">
 <div className="flex items-center gap-1.5 text-sm font-medium">
 Rain radar overlay
 </div>
 <TooltipProvider delayDuration={150}>
 <Tooltip>
 <TooltipTrigger asChild>
 <span>
 <Switch
 checked={radarOn}
 onCheckedChange={setRadarOn}
 disabled={!radarAvailable}
 aria-label="Toggle rain radar overlay"
 />
 </span>
 </TooltipTrigger>
 <TooltipContent>
 {!rainNetError && !rain.radar && rainLoading
 ? 'loading radar…'
 : rain.radarError
 ? `radar unavailable: ${rain.radarError}`
 : rainNetError
 ? `radar unavailable: ${rainNetError}`
 : 'toggle live radar tiles'}
 </TooltipContent>
 </Tooltip>
 </TooltipProvider>
 </div>
 <p className="text-[11px] text-muted-foreground">
 {rain.radar
 ? `Radar frames available: ${rain.radar.past.length} past + ${rain.radar.nowcast.length} nowcast, updated ${clockTime(rain.fetchedAt)}`
 : rainNetError
 ? `Radar unavailable: ${rainNetError}`
 : rain.radarError
 ? `Radar unavailable: ${rain.radarError}`
 : 'no radar data'}
 </p>
 </div>
 </div>
 ) : (
 <Alert className={amberAlertClass}>
 <TriangleAlert className="h-4 w-4" />
 <AlertDescription className="text-xs">
 {rain?.openMeteoError ?? rainNetError ?? 'Rain data unavailable.'}
 </AlertDescription>
 </Alert>
 )}
 <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
 <span>
 {rainCoords
 ? `sampled at ${rainCoords.lat.toFixed(2)}, ${rainCoords.lon.toFixed(2)}`
 : 'no location sampled yet'}
 </span>
 <Button variant="outline" size="sm" className="h-7 px-2 text-[11px]" onClick={useMapViewForRain}>
 Use current map view
 </Button>
 </div>
 </TabsContent>

 {/* FLOOD: GloFAS river discharge model outlook (task 4-c) */}
 <TabsContent value="flood" className="mt-0 space-y-3">
 <CoordControls coords={floodCoords} loading={floodLoading} onUseMap={useMapViewForFlood} onManual={(lat, lon) => fetchFlood(lat, lon)} />
 {floodLoading && !flood ? (
 <Skeleton className="h-28 w-full" />
 ) : flood?.error ? (
 <Alert className={amberAlertClass}>
 <TriangleAlert className="h-4 w-4" />
 <AlertDescription className="text-xs">
 GloFAS flood API says: {flood.error}
 </AlertDescription>
 </Alert>
 ) : flood?.noRiverData ? (
 <Alert className={amberAlertClass}>
 <Waves className="h-4 w-4" />
 <AlertDescription className="text-xs">
 This location has no river in the GloFAS model, try a coastal-inland point or a major river
 basin.
 </AlertDescription>
 </Alert>
 ) : flood && flood.daily.length > 0 ? (
 <>
 <div className="space-y-2 rounded-lg border p-3">
 <div className="flex items-baseline justify-between gap-2">
 <p className="flex items-center gap-1.5 text-sm font-medium">
 <Waves className="h-4 w-4 text-emerald-600 dark:text-emerald-400" /> 30-day river discharge
 </p>
 <span className="text-[10px] text-muted-foreground">Model outlook, screening only</span>
 </div>
 <FloodChart days={flood.daily} flagged={floodFlaggedSet} scaleMax={floodScaleMax} />
 <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
 <span className="inline-flex items-center gap-1">
 <span aria-hidden className="inline-block h-2 w-2 rounded-sm bg-emerald-500/80" /> daily discharge
 </span>
 <span className="inline-flex items-center gap-1">
 <span aria-hidden className="inline-block h-2 w-2 rounded-sm bg-emerald-500/20" /> ensemble min–max band
 </span>
 <span className="inline-flex items-center gap-1">
 <span aria-hidden className="inline-block h-2 w-2 rounded-sm bg-amber-500/90" /> flagged
 </span>
 </div>
 {flood.flaggedDays.length > 0 ? (
 <div className="flex flex-wrap items-center gap-1.5">
 <span className="text-[11px] font-medium">Flagged days ({flood.flaggedDays.length}):</span>
 {flood.flaggedDays.map((i) => (
 <Badge
 key={i}
 variant="outline"
 className="border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-700 dark:text-amber-400"
 >
 {flood.daily[i]?.date.slice(5)} · above typical
 </Badge>
 ))}
 </div>
 ) : (
 <p className="text-[11px] text-muted-foreground">
 No day exceeds 1.3× the ensemble mean, nothing flagged above typical in this window.
 </p>
 )}
 </div>
 <Alert className={amberAlertClass}>
 <TriangleAlert className="h-4 w-4" />
 <AlertDescription className="text-xs">{flood.riverNote}</AlertDescription>
 </Alert>
 <p className="text-[11px] text-muted-foreground">Source: {flood.attribution}</p>
 </>
 ) : (
 <Skeleton className="h-28 w-full" />
 )}
 </TabsContent>

 {/* CLIMATE: CMIP6 projection 1950–2050 (task 4-c) */}
 <TabsContent value="climate" className="mt-0 space-y-3">
 <div className="flex items-center justify-between gap-2">
 <Select value={climateWindow} onValueChange={setClimateWindow}>
 <SelectTrigger className="h-7 w-[170px] text-[11px]" aria-label="Climate series year range">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="1950-2050">1950–2050 (full run)</SelectItem>
 <SelectItem value="1950-1990">1950–1990</SelectItem>
 <SelectItem value="1991-2020">1991–2020 (baseline era)</SelectItem>
 <SelectItem value="2021-2050">2021–2050</SelectItem>
 </SelectContent>
 </Select>
 <span className="truncate text-[11px] text-muted-foreground">
 {climateCoords ? `${climateCoords.lat.toFixed(2)}, ${climateCoords.lon.toFixed(2)}` : 'no location yet'}
 </span>
 </div>
 <CoordControls coords={climateCoords} loading={climateLoading} onUseMap={useMapViewForClimate} onManual={(lat, lon) => fetchClimate(lat, lon)} />
 {climateLoading && !climate ? (
 <>
 <Skeleton className="h-16 w-full" />
 <Skeleton className="h-16 w-full" />
 </>
 ) : climate?.error ? (
 <Alert className={amberAlertClass}>
 <TriangleAlert className="h-4 w-4" />
 <AlertDescription className="text-xs">
 Climate model API says: {climate.error}
 </AlertDescription>
 </Alert>
 ) : climate && climate.series.length > 0 ? (
 <>
 <div className="space-y-3 rounded-lg border p-3">
 <div>
 <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
 <Thermometer className="h-3 w-3" /> Temperature, yearly mean (°C)
 </p>
 <ClimateTempSpark points={climateWindowed} />
 </div>
 <div>
 <p className="mb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
 Precipitation, yearly total (mm)
 </p>
 <ClimatePrecipBars points={climateWindowed} />
 </div>
 <p className="text-[10px] text-muted-foreground">
 Amber line: modeled temperature · green bars: modeled rainfall · window {climateWindowed[0]?.year}–
 {climateWindowed[climateWindowed.length - 1]?.year}
 </p>
 </div>
 <div className="rounded-lg border p-3">
 <p className="text-[11px] text-muted-foreground">1991–2020 model baseline</p>
 <p className="text-sm font-semibold">
 {climate.baseline.tempC} °C · {climate.baseline.precipMm} mm/yr
 </p>
 </div>
 {climate.proj.map((p) => (
 <div key={p.period} className="grid grid-cols-2 gap-2 rounded-lg border p-3">
 <div>
 <p className="text-[11px] text-muted-foreground">{p.period} temperature</p>
 <p className="text-lg font-semibold text-amber-700 dark:text-amber-400">
 {p.dTempC === null ? ':' : `${p.dTempC >= 0 ? '+' : ''}${p.dTempC} °C`}
 </p>
 <p className="text-[10px] text-muted-foreground">
 vs baseline ({p.tempC !== null ? `${p.tempC} °C` : ':'})
 </p>
 </div>
 <div>
 <p className="text-[11px] text-muted-foreground">{p.period} rainfall</p>
 <p className="text-lg font-semibold text-emerald-700 dark:text-emerald-400">
 {p.dPrecipPct === null ? ':' : `${p.dPrecipPct >= 0 ? '+' : ''}${p.dPrecipPct}%`}
 </p>
 <p className="text-[10px] text-muted-foreground">
 vs baseline ({p.precipMm !== null ? `${p.precipMm} mm/yr` : ':'})
 </p>
 </div>
 </div>
 ))}
 <Alert className={amberAlertClass}>
 <TriangleAlert className="h-4 w-4" />
 <AlertDescription className="text-xs">{climate.modelNote}</AlertDescription>
 </Alert>
 <p className="text-[11px] text-muted-foreground">Source: {climate.attribution}</p>
 </>
 ) : (
 <p className="text-sm text-muted-foreground">
 No climate projection loaded yet, use the map view or enter coordinates above.
 </p>
 )}
 </TabsContent>

 {/* NEWS */}
 <TabsContent value="news" className="mt-0 space-y-3">
 <div className="flex flex-wrap items-center gap-1.5">
 {(
 [
 ['disasters', 'Disasters'],
 ['world', 'World & Geo'],
 ['climate', 'Climate'],
 ['space', 'Space'],
 ] as [NewsTopic, string][]
 ).map(([id, label]) => (
 <Button
 key={id}
 size="sm"
 variant={newsTopic === id ? 'default' : 'outline'}
 className="h-7 px-2.5 text-[11px]"
 onClick={() => setNewsTopic(id)}
 >
 {label}
 </Button>
 ))}
 <span className="ml-auto flex items-center gap-1.5 text-[10px] text-muted-foreground">
 <span className="relative flex h-2 w-2" aria-hidden="true">
 <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-60" />
 <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600" />
 </span>
 LIVE · scraped online
 {newsRefreshedAt && <span>· {timeAgo(newsRefreshedAt)}</span>}
 </span>
 <Button
 size="sm"
 variant="ghost"
 className="h-7 w-7 p-0"
 aria-label="Refresh news now"
 onClick={() => fetchNews(newsTopic)}
 >
 <RefreshCw className={`h-3 w-3 ${newsLoading ? 'animate-spin' : ''}`} />
 </Button>
 </div>
 {newsError && (
 <Alert className={amberAlertClass}>
 <TriangleAlert className="h-4 w-4" />
 <AlertDescription className="text-xs">
 News feed unavailable: {newsError}
 </AlertDescription>
 </Alert>
 )}
 {newsLoading && !newsByTopic[newsTopic] ? (
 <>
 <Skeleton className="h-16 w-full" />
 <Skeleton className="h-16 w-full" />
 </>
 ) : (
 <div className="scroll-slim max-h-[460px] space-y-2 overflow-y-auto pr-1">
 {(newsByTopic[newsTopic]?.items ?? []).map((n, i) => (
 <a
 key={`${n.url}-${i}`}
 href={n.url}
 target="_blank"
 rel="noreferrer"
 className="flex gap-3 rounded-lg border p-3 transition-colors hover:bg-accent/50"
 >
 {n.image ? (
 <img
 src={n.image}
 alt=""
 loading="lazy"
 referrerPolicy="no-referrer"
 className="h-16 w-24 shrink-0 rounded-md border object-cover"
 onError={(ev) => {
 // broken hotlink, hide the box rather than show a broken image
 (ev.currentTarget as HTMLImageElement).style.display = 'none'
 }}
 />
 ) : (
 <div className="flex h-16 w-24 shrink-0 items-center justify-center rounded-md border bg-muted/40">
 <Newspaper className="h-5 w-5 text-muted-foreground/60" />
 </div>
 )}
 <div className="min-w-0 flex-1 space-y-1">
 <div className="line-clamp-2 text-sm font-medium leading-snug">{n.title}</div>
 <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
 <span className="truncate">
 {n.source === 'gdelt'
 ? n.domain ?? 'GDELT'
 : n.source === 'reliefweb'
 ? `ReliefWeb${n.country ? ` · ${n.country}` : ''}`
 : n.source === 'tavily'
 ? 'Tavily'
 : n.source === 'newsapi'
 ? 'NewsAPI.org'
 : n.source === 'currents'
 ? 'Currents'
 : n.source === 'mediastack'
 ? 'Mediastack'
 : n.source}
 </span>
 <span>· {n.date ? timeAgo(Date.parse(n.date)) : 'date unknown'}</span>
 <ExternalLink className="ml-auto h-3 w-3 shrink-0" />
 </div>
 </div>
 </a>
 ))}
 {!newsLoading && (newsByTopic[newsTopic]?.items ?? []).length === 0 && !newsError && (
 <p className="text-sm text-muted-foreground">No articles returned by the feed.</p>
 )}
 {(newsByTopic[newsTopic]?.sourceErrors ?? []).length > 0 && (
 <p className="text-[10px] leading-relaxed text-muted-foreground">
 Source notes (surfaced honestly, not hidden): {newsByTopic[newsTopic]?.sourceErrors.join(' · ')}
 </p>
 )}
 </div>
 )}
 </TabsContent>

 {/* ALERT RULES (V3 Phase 9) */}
 <TabsContent value="alerts" className="mt-0 space-y-3">
 <WatchAlertsPanel />
 </TabsContent>
 </div>
 </Tabs>

 {/* attribution */}
 <p className="mt-auto pt-2 text-[11px] text-muted-foreground">
 Live data: USGS · GDACS · CISA KEV · Open-Meteo · RainViewer · GloFAS · CMIP6 · ReliefWeb · GDELT
 </p>
 </aside>
 </div>
 )
}
