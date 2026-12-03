'use client'

// Earth Atlas, premium live map (task 4-b overhaul + 2026-11-21 key-injection pass).
//
// This view owns its MapLibre map directly. Everything is driven by the catalog in atlas-layers.ts:
// - 21 basemaps in 6 groups, keyless ones register immediately, key-backed
// ones (MapTiler / Stadia / Geoapify / TomTom) register once /api/config/public
// serves the key (env var first, then admin Key Vault, no redeploy needed)
// - live overlays: animated RainViewer radar, OpenWeatherMap live tiles
// (precipitation / clouds / temperature / wind / pressure / snow), NASA FIRMS
// VIIRS fire WMS, GIBS cloud cover + GOES fire temperature, USGS/GDACS hazard
// feed, OSM infrastructure raster overlays, Esri world hillshade, Mapillary
// street-photo dots
// - volcano spotlight: one-click fly-to for 12 famous volcanoes (GDACS auto-on)
// - kept features: Nominatim search, identify popups, geodesic measure,
// save-place, Natural Earth reference layers, compact attribution
//
// Errors are surfaced honestly per layer (red chips); nothing fakes data.

import 'maplibre-gl/dist/maplibre-gl.css'
import '@geoman-io/maplibre-geoman-free/dist/maplibre-geoman.css'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTheme } from 'next-themes'
// per-package turf imports instead of the whole monolith: the atlas uses two
// real turf operations plus trivial GeoJSON feature constructors, and the
// full @turf/turf barrel was the largest single cost in the landing chunk
import booleanPointInPolygon from '@turf/boolean-point-in-polygon'
import { length as turfLength } from '@turf/length'
import type {
 GeoJSONSource,
 LayerSpecification,
 Map as MaplibreMap,
 MapLayerMouseEvent,
 Popup as MaplibrePopup,
 SourceSpecification,
 StyleSpecification,
} from 'maplibre-gl'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
 Tooltip,
 TooltipContent,
 TooltipProvider,
 TooltipTrigger,
} from '@/components/ui/tooltip'
import { useToast } from '@/hooks/use-toast'
import {
 Layers,
 Layers2,
 Search,
 Loader2,
 MapPin,
 Mountain,
 Printer,
 Crosshair,
 Ruler,
 Trash2,
 Plus,
 Minus,
 LocateFixed,
 Maximize,
 Minimize,
 ShieldCheck,
 TriangleAlert,
 X,
 Check,
 Copy,
} from 'lucide-react'
import { useUI } from '@/lib/store'
import { useSession } from 'next-auth/react'
import { AtlasLayerPanel, type RainPanelState } from './atlas-layer-panel'
import { PlaceIntelPanel } from './place-intel-panel'
import { AtlasAddLayer } from './atlas-add-layer'
import { AtlasPrintStudio } from './atlas-print-studio'
import { setupGeoman } from './atlas-geoman'
import {
 AtlasPinsControl, PinTitleDialog, PinThreadDialog,
 type CollabPin, type CollabProjectLite,
} from './atlas-collab-pins'
import {
 BASEMAPS,
 BASEMAP_STORAGE_KEY,
 GDACS_COLORS,
 OVERLAYS,
 THEME_DEFAULT_BASEMAP,
 VOLCANO_SPOTS,
 basemapById,
 overlayById,
 yesterdayUTC,
 type TileKeys,
} from './atlas-layers'
import type { EventsResponse, HazardItem, RainResponse } from './earth-watch-types'

const INITIAL_CENTER: [number, number] = [45, 20]
const INITIAL_ZOOM = 2.1

const GDACS_KINDS = ['volcano', 'flood', 'cyclone', 'wildfire', 'drought'] as const

const RAIN_REFRESH_MS = 10 * 60 * 1000
const EVENTS_REFRESH_MS = 5 * 60 * 1000

// base circle opacities (events overlays multiply them by the user's opacity)
const EVENT_BASE_OPACITY: Record<string, number> = {
 'ov-quakes-dot': 0.9,
 'ov-gdacs-volcano': 0.4,
 'ov-gdacs-flood': 0.85,
 'ov-gdacs-cyclone': 0.12,
 'ov-gdacs-wildfire': 0.85,
 'ov-gdacs-drought': 0.35,
}

const EMPTY_FC: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }

// ------------------------------------------------------------------ style

function buildAtlasStyle(initialBasemap: string, keys: TileKeys): StyleSpecification {
 const sources: Record<string, SourceSpecification> = {}
 const layers: LayerSpecification[] = []

 // keyless basemaps register immediately; key-backed ones register when the
 // key resolved (config fetched BEFORE the map is created, see the init effect)
 for (const b of BASEMAPS) {
 const keyForBase = b.keyProvider ? keys[b.keyProvider] : undefined
 const tiles = b.tiles ?? (b.keyProvider && b.tilesWithKey && keyForBase ? b.tilesWithKey(keyForBase) : null)
 if (!tiles) continue
 sources[`bm-${b.id}`] = {
 type: 'raster',
 tiles,
 tileSize: 256,
 maxzoom: b.maxZoom,
 attribution: b.attribution,
 }
 layers.push({
 id: `bg-${b.id}`,
 type: 'raster',
 source: `bm-${b.id}`,
 layout: { visibility: b.id === initialBasemap ? 'visible' : 'none' },
 } as LayerSpecification)
 }

 // Natural Earth reference layers (kept from v1)
 sources['ne_countries'] = { type: 'geojson', data: '/data/ne_110m_countries.geojson' }
 sources['ne_places'] = { type: 'geojson', data: '/data/ne_110m_populated_places.geojson' }
 layers.push(
 {
 id: 'ref-countries-fill',
 type: 'fill',
 source: 'ne_countries',
 paint: { 'fill-color': '#3f7d4e', 'fill-opacity': 0.08 },
 } as LayerSpecification,
 {
 id: 'ref-countries-line',
 type: 'line',
 source: 'ne_countries',
 paint: { 'line-color': '#2f5e3c', 'line-width': 1, 'line-opacity': 0.7 },
 } as LayerSpecification,
 {
 id: 'ref-places-dot',
 type: 'circle',
 source: 'ne_places',
 paint: {
 'circle-radius': 4,
 'circle-color': '#b4632c',
 'circle-stroke-width': 1,
 'circle-stroke-color': '#ffffff',
 },
 } as LayerSpecification,
 )

 // raster overlays (order = stacking: infra under weather under hazards).
 // Key-backed overlays (OpenWeatherMap tiles, FIRMS fire WMS) register only
 // when their key resolved; the panel marks them honestly otherwise.
 const date = yesterdayUTC()
 for (const o of OVERLAYS) {
 if (o.kind !== 'raster') continue
 const keyForOverlay = o.keyProvider ? keys[o.keyProvider] : undefined
 const tiles = o.tiles
 ? o.tiles(date)
 : o.keyProvider && o.tilesWithKey && keyForOverlay
 ? o.tilesWithKey(keyForOverlay)
 : null
 if (!tiles) continue
 sources[`ov-${o.id}`] = {
 type: 'raster',
 tiles,
 tileSize: 256,
 maxzoom: o.maxZoom ?? 19,
 attribution: o.attribution,
 }
 layers.push({
 id: `ov-${o.id}`,
 type: 'raster',
 source: `ov-${o.id}`,
 layout: { visibility: 'none' },
 paint: { 'raster-opacity': o.defaultOpacity },
 } as LayerSpecification)
 }

 // Mapillary street-photo dots (fed on demand when the overlay is enabled)
 sources['ov-mapillary'] = { type: 'geojson', data: EMPTY_FC }
 layers.push({
 id: 'ov-mapillary-dot',
 type: 'circle',
 source: 'ov-mapillary',
 layout: { visibility: 'none' },
 paint: {
 'circle-radius': 6,
 'circle-color': '#059669',
 'circle-opacity': 0.85,
 'circle-stroke-width': 1.5,
 'circle-stroke-color': '#ffffff',
 },
 } as LayerSpecification)

 // hazard event sources (fed by /api/watch/events)
 sources['ov-quakes'] = { type: 'geojson', data: EMPTY_FC }
 layers.push({
 id: 'ov-quakes-dot',
 type: 'circle',
 source: 'ov-quakes',
 layout: { visibility: 'none' },
 paint: {
 'circle-radius': [
 'interpolate',
 ['linear'],
 ['coalesce', ['get', 'magnitude'], 2.5],
 2.5, 4,
 5, 7,
 8, 11,
 ],
 'circle-color': [
 'interpolate',
 ['linear'],
 ['coalesce', ['get', 'magnitude'], 2.5],
 2.5, '#f59e0b',
 5, '#f97316',
 7, '#dc2626',
 ],
 'circle-opacity': 0.9,
 'circle-stroke-width': 1,
 'circle-stroke-color': '#ffffff',
 },
 } as LayerSpecification)

 sources['ov-gdacs'] = { type: 'geojson', data: EMPTY_FC }
 const whiteStroke = { 'circle-stroke-width': 1, 'circle-stroke-color': '#ffffff' }
 const gdacsPaint: Record<string, Record<string, unknown>> = {
 volcano: { 'circle-radius': 8, 'circle-color': '#dc2626', 'circle-opacity': 0.4, 'circle-stroke-width': 2.5, 'circle-stroke-color': '#dc2626' },
 flood: { 'circle-radius': 6, 'circle-color': '#f97316', 'circle-opacity': 0.85, ...whiteStroke },
 cyclone: { 'circle-radius': 9, 'circle-color': '#e11d48', 'circle-opacity': 0.12, 'circle-stroke-width': 2.5, 'circle-stroke-color': '#e11d48' },
 wildfire: { 'circle-radius': 6, 'circle-color': '#ea580c', 'circle-opacity': 0.85, ...whiteStroke },
 drought: { 'circle-radius': 6, 'circle-color': '#a16207', 'circle-opacity': 0.35, 'circle-stroke-width': 1.5, 'circle-stroke-color': '#a16207' },
 }
 for (const kind of GDACS_KINDS) {
 layers.push({
 id: `ov-gdacs-${kind}`,
 type: 'circle',
 source: 'ov-gdacs',
 filter: ['==', ['get', 'kind'], kind],
 layout: { visibility: 'none' },
 paint: gdacsPaint[kind],
 } as LayerSpecification)
 }

 // measure layers on top
 sources['measure_points'] = { type: 'geojson', data: EMPTY_FC }
 sources['measure_line'] = { type: 'geojson', data: EMPTY_FC }
 layers.push(
 {
 id: 'measure-line-layer',
 type: 'line',
 source: 'measure_line',
 paint: { 'line-color': '#c2410c', 'line-width': 2.5 },
 } as LayerSpecification,
 {
 id: 'measure-point-layer',
 type: 'circle',
 source: 'measure_points',
 paint: {
 'circle-radius': 5,
 'circle-color': '#c2410c',
 'circle-stroke-width': 2,
 'circle-stroke-color': '#ffffff',
 },
 } as LayerSpecification,
 )

 return {
 version: 8,
 glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
 sources,
 layers,
 } as StyleSpecification
}

// ------------------------------------------------------------------ helpers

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
 if (diff < -60_000) return 'scheduled'
 if (diff < 60_000) return 'just now'
 const m = Math.floor(diff / 60_000)
 if (m < 60) return `${m} min ago`
 const h = Math.floor(m / 60)
 if (h < 24) return `${h} h ago`
 return `${Math.floor(h / 24)} d ago`
}

function storedBasemapId(): string | null {
 try {
 return localStorage.getItem(BASEMAP_STORAGE_KEY)
 } catch {
 return null
 }
}

// ---- cursor coordinate readout (map status area) ---------------------------

type CursorCoords = { lat: number; lng: number }

function pad2(n: number): string {
 return String(n).padStart(2, '0')
}

// degrees-minutes-seconds with hemisphere letter; negative input maps to S/W
// (also guards the 60s -> next minute and 60m -> next degree rollover)
function toDMS(value: number, posHemi: 'N' | 'E', negHemi: 'S' | 'W'): string {
 const hemi = value < 0 ? negHemi : posHemi
 const abs = Math.abs(value)
 const deg = Math.floor(abs)
 const minFloat = (abs - deg) * 60
 const min = Math.floor(minFloat)
 let sec = Math.round((minFloat - min) * 60)
 let minOut = min
 let degOut = deg
 if (sec === 60) {
 sec = 0
 minOut += 1
 }
 if (minOut === 60) {
 minOut = 0
 degOut += 1
 }
 return `${degOut}° ${pad2(minOut)}' ${pad2(sec)}" ${hemi}`
}

// readout + clipboard format: decimal 4 dp or DMS, hemisphere letters always on
function formatCursorCoords(c: CursorCoords, dms: boolean): string {
 const lat = dms ? toDMS(c.lat, 'N', 'S') : `${Math.abs(c.lat).toFixed(4)}° ${c.lat < 0 ? 'S' : 'N'}`
 const lng = dms ? toDMS(c.lng, 'E', 'W') : `${Math.abs(c.lng).toFixed(4)}° ${c.lng < 0 ? 'W' : 'E'}`
 return `${lat}, ${lng}`
}

function initialBasemapId(keys: TileKeys): string {
 const stored = storedBasemapId()
 const def = stored ? basemapById(stored) : undefined
 if (def && (def.tiles || (def.keyProvider && keys[def.keyProvider]))) return stored as string
 const dark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
 if (dark) return keys.stadia ? THEME_DEFAULT_BASEMAP.dark : THEME_DEFAULT_BASEMAP.darkKeyless
 return THEME_DEFAULT_BASEMAP.light
}

/** Client-safe tile keys: /api/config/public (env var first, then Key Vault). */
async function fetchTileKeys(): Promise<TileKeys> {
 const envFallback: TileKeys = {
 maptiler: (process.env.NEXT_PUBLIC_MAPTILER_KEY || '').trim() || undefined,
 stadia: (process.env.NEXT_PUBLIC_STADIA_API_KEY || '').trim() || undefined,
 geoapify: (process.env.NEXT_PUBLIC_GEOAPIFY_API_KEY || '').trim() || undefined,
 tomtom: (process.env.NEXT_PUBLIC_TOMTOM_API_KEY || '').trim() || undefined,
 openweather: (process.env.NEXT_PUBLIC_OPENWEATHER_API_KEY || '').trim() || undefined,
 firms: (process.env.NEXT_PUBLIC_FIRMS_MAP_KEY || '').trim() || undefined,
 mapillary: (process.env.NEXT_PUBLIC_MAPILLARY_TOKEN || '').trim() || undefined,
 }
 try {
 const res = await fetch('/api/config/public')
 if (!res.ok) return envFallback
 const d = (await res.json()) as Record<string, unknown>
 const pick = (k: string): string | undefined => (typeof d[k] === 'string' && (d[k] as string).trim() ? (d[k] as string).trim() : undefined)
 return {
 maptiler: pick('maptilerKey') ?? envFallback.maptiler,
 stadia: pick('stadiaKey') ?? envFallback.stadia,
 geoapify: pick('geoapifyKey') ?? envFallback.geoapify,
 tomtom: pick('tomtomKey') ?? envFallback.tomtom,
 openweather: pick('openweatherKey') ?? envFallback.openweather,
 firms: pick('firmsMapKey') ?? envFallback.firms,
 mapillary: pick('mapillaryToken') ?? envFallback.mapillary,
 }
 } catch {
 return envFallback
 }
}

// popup + control CSS, earth palette, dark-mode aware
const ATLAS_CSS = `
.ec-popup .maplibregl-popup-content {
 background: var(--card);
 color: var(--card-foreground);
 border: 1px solid var(--border);
 border-radius: 12px;
 box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18);
 padding: 10px 13px;
 max-width: 300px;
 font-size: 12.5px;
 line-height: 1.45;
}
.ec-popup .maplibregl-popup-close-button {
 color: var(--muted-foreground);
 font-size: 16px;
 padding: 4px 8px;
}
.ec-popup .maplibregl-popup-close-button:hover { background: transparent; color: var(--foreground); }
.ec-popup .maplibregl-popup-anchor-bottom .maplibregl-popup-tip { border-top-color: var(--card); }
.ec-popup .maplibregl-popup-anchor-top .maplibregl-popup-tip { border-bottom-color: var(--card); }
.ec-popup .maplibregl-popup-anchor-left .maplibregl-popup-tip { border-right-color: var(--card); }
.ec-popup .maplibregl-popup-anchor-right .maplibregl-popup-tip { border-left-color: var(--card); }
.ec-popup a { color: var(--primary); font-weight: 500; }
.ec-ident-title { font-weight: 600; font-size: 13px; }
.ec-ident-sub { color: var(--muted-foreground); font-size: 11px; margin-top: 2px; }
.ec-ident-coords { font-family: var(--font-mono-src), ui-monospace, monospace; color: var(--muted-foreground); font-size: 11px; margin-top: 2px; }
.ec-save-btn {
 margin-top: 9px; width: 100%; padding: 7px 10px; border-radius: 8px;
 border: 1px solid var(--border); background: var(--secondary); color: var(--secondary-foreground);
 font-size: 12px; cursor: pointer; display: flex; align-items: center; gap: 6px; justify-content: center;
 min-height: 36px;
}
.ec-save-btn:hover { background: var(--accent); }
.maplibregl-ctrl-scale {
 background: rgba(255, 255, 255, 0.8); border-color: rgba(0, 0, 0, 0.3);
 color: #1c2a20; font-weight: 500; font-size: 10px; border-radius: 4px;
}
.dark .maplibregl-ctrl-scale {
 background: rgba(10, 16, 12, 0.6); border-color: rgba(255, 255, 255, 0.3); color: #d9e4dc;
}
.maplibregl-ctrl-attrib.maplibregl-compact {
 background: rgba(255, 255, 255, 0.78); border-radius: 8px 0 0 0;
}
.dark .maplibregl-ctrl-attrib.maplibregl-compact { background: rgba(10, 16, 12, 0.6); }
.maplibregl-ctrl-attrib a { color: var(--primary); }
.maplibregl-ctrl-attrib.maplibregl-compact-show .maplibregl-ctrl-attrib-button { color: var(--foreground); }
`

interface SearchResult {
 name: string
 lat: number
 lon: number
 type: string
}

// ------------------------------------------------------------------ component

export function AtlasView() {
 const containerRef = useRef<HTMLDivElement | null>(null)
 const mapWrapRef = useRef<HTMLDivElement | null>(null)
 const mapRef = useRef<MaplibreMap | null>(null)
 const maplibreRef = useRef<typeof import('maplibre-gl') | null>(null)
 // map click handlers are bound once, route through refs so they always
 // call the latest callbacks (e.g. after countries cache loads)
 const openIdentifyRef = useRef<(lng: number, lat: number) => void>(() => {})
 const openHazardPopupRef = useRef<(item: HazardItem) => void>(() => {})
 const identifyPopupRef = useRef<MaplibrePopup | null>(null)
 const hazardPopupRef = useRef<MaplibrePopup | null>(null)
 const datasetPopupRef = useRef<MaplibrePopup | null>(null)
 const identifySeqRef = useRef(0)
 const builtRainSigRef = useRef<string | null>(null)
 const errThrottleRef = useRef<Map<string, number>>(new Map())
 const explicitBasemapRef = useRef(false)
 const mapillaryFetchedAtRef = useRef(0)
 // live cursor coordinate readout (status area): mousemove writes into the
 // span ref via rAF so map panning never triggers React re-renders
 const cursorSpanRef = useRef<HTMLSpanElement | null>(null)
 const lastCursorRef = useRef<CursorCoords | null>(null)
 const cursorRafRef = useRef<number | null>(null)
 const cursorDmsRef = useRef(false)
 const coordsCopiedTimerRef = useRef<number | null>(null)
 // basemap auto-fallback: active-id mirror + one-shot-per-source guard + late-bound applyBasemap
 const basemapIdRef = useRef<string>('osm')
 const basemapFallbackTriedRef = useRef<Set<string>>(new Set())
 const applyBasemapRef = useRef<(id: string, persist: boolean) => void>(() => {})

 const { resolvedTheme } = useTheme()
 const { toast } = useToast()

 // ---- shared state
 const measureMode = useUI((s) => s.measureMode)
 const setMeasureMode = useUI((s) => s.setMeasureMode)
 const measurePoints = useUI((s) => s.measurePoints)
 const clearMeasure = useUI((s) => s.clearMeasure)
 const pendingFlyTo = useUI((s) => s.pendingFlyTo)
 // V3 Phase 11: uploaded datasets rendered as map layers
 const atlasDatasets = useUI((s) => s.atlasDatasets)
 const pendingDatasetFit = useUI((s) => s.pendingDatasetFit)

 // ---- atlas-local state
 const [basemap, setBasemapState] = useState<string>('osm')
 const [mapReadyState, setMapReadyState] = useState(false)
 const [panelOpen, setPanelOpen] = useState(false)
        const [intelPoint, setIntelPoint] = useState<{ lng: number; lat: number } | null>(null)
 const [tileKeys, setTileKeys] = useState<TileKeys>({})
 const [basemapError, setBasemapError] = useState<string | null>(null)
 const [cursorDms, setCursorDms] = useState(false)
 const [coordsCopied, setCoordsCopied] = useState(false)
 const [overlayEnabled, setOverlayEnabled] = useState<Record<string, boolean>>({
 ne_countries: true,
 ne_places: true,
 // live rain radar ships ON, real-time precipitation is the headline layer
 // (owner mandate: the map opens with actual animated radar, not a toggle hunt)
 rain: true,
 })
 const [overlayOpacity, setOverlayOpacity] = useState<Record<string, number>>(() =>
 Object.fromEntries(OVERLAYS.map((o) => [o.id, o.defaultOpacity])),
 )
 const [overlayError, setOverlayError] = useState<Record<string, string>>({})

 // search
 const [query, setQuery] = useState('')
 const [results, setResults] = useState<SearchResult[]>([])
 const [searching, setSearching] = useState(false)

 // countries cache for identify
 const [countriesFc, setCountriesFc] = useState<GeoJSON.FeatureCollection | null>(null)

 // live data
 const [eventsData, setEventsData] = useState<HazardItem[] | null>(null)
 const [eventsLoading, setEventsLoading] = useState(false)
 const eventsRequestedRef = useRef(false)
 const [rainData, setRainData] = useState<{ host: string; frames: { time: number; path: string }[] } | null>(null)
 const [rainLoading, setRainLoading] = useState(false)
 const [rainFrameIndex, setRainFrameIndex] = useState(0)
 const [rainPlaying, setRainPlaying] = useState(true)
 const rainRequestedRef = useRef(false)

 // fullscreen
 const [isFullscreen, setIsFullscreen] = useState(false)
 // phase 11 parity tools: custom add-layer + print studio
 const [addLayerOpen, setAddLayerOpen] = useState(false)
 const [printOpen, setPrintOpen] = useState(false)
 const geomanDisposeRef = useRef<(() => void) | null>(null)

 // ---- collab pins (V3 Phase 10)
 const { data: session } = useSession()
 const pendingAnnotation = useUI((s) => s.pendingAnnotation)
 const clearPendingAnnotation = useUI((s) => s.clearPendingAnnotation)
 const atlasPinProjectId = useUI((s) => s.atlasPinProjectId)
 const setAtlasPinProject = useUI((s) => s.setAtlasPinProject)
 const [collabProjects, setCollabProjects] = useState<CollabProjectLite[]>([])
 const [collabPins, setCollabPins] = useState<CollabPin[]>([])
 const collabPinsRef = useRef<CollabPin[]>([])
 const [pinThreadOpen, setPinThreadOpen] = useState<string | null>(null)
 const openPinThreadRef = useRef<(id: string) => void>(() => {})

 // cache Natural Earth countries for point-in-polygon identify
 useEffect(() => {
 fetch('/data/ne_110m_countries.geojson')
 .then((r) => r.json())
 .then((fc) => setCountriesFc(fc))
 .catch(() => setCountriesFc(null))
 }, [])

 // collab projects the signed-in user belongs to (for the pins control)
 useEffect(() => {
 if (!session?.user) {
 setCollabProjects([])
 return
 }
 fetch('/api/collab/projects')
 .then((r) => (r.ok ? r.json() : null))
 .then((d) => setCollabProjects((d?.projects ?? []) as CollabProjectLite[]))
 .catch(() => setCollabProjects([]))
 }, [session])

 // fetch pins for the selected project + honest 5 s polling while selected
 const fetchCollabPins = useCallback(async () => {
 if (!atlasPinProjectId) return
 try {
 const res = await fetch(`/api/collab/projects/${atlasPinProjectId}/annotations`)
 if (!res.ok) return
 const data = (await res.json()) as { annotations: CollabPin[] }
 collabPinsRef.current = data.annotations ?? []
 setCollabPins(collabPinsRef.current)
 } catch {
 // transient network error, the poll retries
 }
 }, [atlasPinProjectId])

 useEffect(() => {
 if (!atlasPinProjectId) {
 setCollabPins([])
 collabPinsRef.current = []
 return
 }
 void fetchCollabPins()
 const t = setInterval(() => void fetchCollabPins(), 5000)
 return () => clearInterval(t)
 }, [atlasPinProjectId, fetchCollabPins])

 openPinThreadRef.current = (id: string) => {
 if (collabPinsRef.current.some((p) => p.id === id)) setPinThreadOpen(id)
 }

 // push the pin features into the map source whenever they refresh
 useEffect(() => {
 const map = mapRef.current
 if (!map || !mapReadyState) return
 const src = map.getSource('collab-pins-src') as GeoJSONSource | undefined
 if (!src) return
 src.setData({
 type: 'FeatureCollection',
 features: collabPins.map((p) => ({
 type: 'Feature',
 geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
 properties: { id: p.id, title: p.title, status: p.status },
 })),
 })
 }, [collabPins, mapReadyState])

 // V3 Phase 11: uploaded dataset layers (CSV/GeoJSON) - add source + geometry-typed
 // sublayers, keep visibility in sync with the store, remove what the store dropped,
 // and open a properties popup when a dataset feature is clicked.
 useEffect(() => {
 const map = mapRef.current
 const maplibregl = maplibreRef.current
 if (!map || !mapReadyState) return
 const DATASET_COLORS = ['#0ea5e9', '#f97316', '#8b5cf6', '#10b981', '#ef4444', '#eab308']
 const SUB_LAYERS = ['fill', 'outline', 'line', 'circle'] as const
 const liveIds = new Set<string>()
 for (let i = 0; i < atlasDatasets.length; i++) {
 const ds = atlasDatasets[i]
 liveIds.add(ds.id)
 const srcId = `dataset-${ds.id}`
 if (!map.getSource(srcId)) {
 map.addSource(srcId, { type: 'geojson', data: ds.fc as unknown as GeoJSON.FeatureCollection })
 const geomTypes = new Set<string>()
 for (const f of ds.fc.features) if (f.geometry && typeof f.geometry.type === 'string') geomTypes.add(f.geometry.type)
 const has = (...types: string[]) => [...geomTypes].some((t) => types.includes(t))
 const color = DATASET_COLORS[i % DATASET_COLORS.length]
 if (has('Polygon', 'MultiPolygon')) {
 map.addLayer({ id: `${srcId}-fill`, type: 'fill', source: srcId, paint: { 'fill-color': color, 'fill-opacity': 0.22 } } as LayerSpecification)
 map.addLayer({ id: `${srcId}-outline`, type: 'line', source: srcId, paint: { 'line-color': color, 'line-width': 2 } } as LayerSpecification)
 }
 if (has('LineString', 'MultiLineString')) {
 map.addLayer({ id: `${srcId}-line`, type: 'line', source: srcId, paint: { 'line-color': color, 'line-width': 3 } } as LayerSpecification)
 }
 if (has('Point', 'MultiPoint')) {
 map.addLayer({ id: `${srcId}-circle`, type: 'circle', source: srcId, paint: { 'circle-radius': 6, 'circle-color': color, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5 } } as LayerSpecification)
 }
 // one properties popup per dataset feature click
 for (const sub of SUB_LAYERS) {
 const layerId = `${srcId}-${sub}`
 if (!map.getLayer(layerId)) continue
 map.on('click', layerId, (e: MapLayerMouseEvent) => {
 const ui = useUI.getState()
 if (ui.measureMode || ui.pendingAnnotation) return
 const f = e.features?.[0]
 if (!f) return
 const props = (f.properties ?? {}) as Record<string, unknown>
 const entries = Object.entries(props)
 .filter(([k, v]) => k !== 'datasetId' && v !== undefined && v !== null && String(v).trim() !== '')
 .slice(0, 12)
 const html =
 `<div><div class="ec-ident-title">${escapeHtml(ds.name)}</div>` +
 (entries.length
 ? `<table style="margin-top:4px;font-size:11px">${entries
 .map(([k, v]) => `<tr><td style="color:var(--muted-foreground);padding-right:8px">${escapeHtml(k)}</td><td>${escapeHtml(String(v))}</td></tr>`)
 .join('')}</table>`
 : '<div class="ec-ident-sub">feature has no properties</div>') +
 `<div class="ec-ident-sub">uploaded dataset feature</div></div>`
 datasetPopupRef.current?.remove()
 datasetPopupRef.current = new maplibregl!.Popup({ className: 'ec-popup', offset: 10, maxWidth: '280px' })
 .setLngLat(e.lngLat)
 .setHTML(html)
 .addTo(map)
 })
 }
 }
 // visibility follows the store toggle
 const vis = ds.visible ? 'visible' : 'none'
 for (const sub of SUB_LAYERS) {
 const layerId = `${srcId}-${sub}`
 if (map.getLayer(layerId)) map.setLayoutProperty(layerId, 'visibility', vis)
 }
 }
 // remove layers/sources of datasets dropped from the store (deleted or unloaded)
 const styleLayerIds = (map.getStyle().layers ?? []).map((l) => l.id)
 for (const layerId of styleLayerIds) {
 if (!layerId.startsWith('dataset-')) continue
 const rest = layerId.slice('dataset-'.length)
 const dsId = rest.replace(/-(fill|outline|line|circle)$/, '')
 if (!liveIds.has(dsId)) {
 try {
 map.removeLayer(layerId)
 } catch {
 // layer already gone, nothing to do
 }
 }
 }
 const allSources = Object.keys((map.getStyle().sources ?? {}) as Record<string, unknown>)
 for (const srcId of allSources) {
 if (!srcId.startsWith('dataset-')) continue
 const dsId = srcId.slice('dataset-'.length)
 if (!liveIds.has(dsId)) {
 try {
 map.removeSource(srcId)
 } catch {
 // source already gone
 }
 }
 }
 }, [atlasDatasets, mapReadyState])

 // V3 Phase 11: fly to a freshly opened dataset's bbox ("View in Atlas" handoff)
 useEffect(() => {
 if (!mapReadyState || !pendingDatasetFit) return
 const map = mapRef.current
 if (!map) return
 const ds = atlasDatasets.find((d) => d.id === pendingDatasetFit)
 if (!ds) {
 useUI.getState().clearDatasetFit()
 return
 }
 let minX = Infinity
 let minY = Infinity
 let maxX = -Infinity
 let maxY = -Infinity
 const visit = (c: unknown): void => {
 if (!Array.isArray(c)) return
 if (typeof c[0] === 'number' && typeof c[1] === 'number') {
 const [lng, lat] = c as [number, number]
 if (lng < minX) minX = lng
 if (lat < minY) minY = lat
 if (lng > maxX) maxX = lng
 if (lat > maxY) maxY = lat
 return
 }
 for (const child of c) visit(child)
 }
 for (const f of ds.fc.features) visit(f.geometry?.coordinates)
 if (minX !== Infinity) {
 map.fitBounds(
 [
 [minX, minY],
 [maxX, maxY],
 ],
 { padding: 60, maxZoom: 12, duration: 800 },
 )
 }
 useUI.getState().clearDatasetFit()
 }, [mapReadyState, pendingDatasetFit, atlasDatasets])

 // ---- measure length
 const measureLength = useMemo(() => {
 if (measurePoints.length < 2) return null
 const line: GeoJSON.Feature<GeoJSON.LineString> = {
 type: 'Feature',
 geometry: { type: 'LineString', coordinates: measurePoints },
 properties: null,
 }
 return turfLength(line, { units: 'kilometers' }).toFixed(1)
 }, [measurePoints])

 // ---- map lifecycle -------------------------------------------------------

 useEffect(() => {
 let cancelled = false
 let map: MaplibreMap | null = null
 ;(async () => {
 const mod = await import('maplibre-gl')
 const maplibregl = ((mod as unknown as { default?: typeof mod }).default ?? mod) as typeof mod
 maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs')

 // client-safe keys BEFORE style build so key-backed basemaps/overlays register
 const keys = await fetchTileKeys()
 if (cancelled || !containerRef.current) return
 setTileKeys(keys)
 maplibreRef.current = maplibregl

 const initialId = initialBasemapId(keys)
 setBasemapState(initialId)
 basemapIdRef.current = initialId

 // TBT deep fix: yield to browser idle before the heavy map construction
 // (style parse + GL context + worker boot) so the deferred work lands after
 // hydration settles instead of chaining into the load-window long tasks.
 // Capped so the map always appears even when the main thread stays busy.
 await new Promise<void>((resolve) => {
 if (typeof requestIdleCallback === 'function') requestIdleCallback(() => resolve(), { timeout: 800 })
 else setTimeout(resolve, 150)
 })
 if (cancelled || !containerRef.current) return

 map = new maplibregl.Map({
 container: containerRef.current,
 style: buildAtlasStyle(initialId, keys),
 center: INITIAL_CENTER,
 zoom: INITIAL_ZOOM,
 attributionControl: { compact: true },
 })
 mapRef.current = map

 map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left')

 // cursor coordinate readout: store the latest position, paint it on the next
 // animation frame into the span ref (cheap, no React state per mousemove)
 map.on('mousemove', (e) => {
 lastCursorRef.current = { lat: e.lngLat.lat, lng: e.lngLat.lng }
 if (cursorRafRef.current !== null) return
 cursorRafRef.current = requestAnimationFrame(() => {
 cursorRafRef.current = null
 const el = cursorSpanRef.current
 const c = lastCursorRef.current
 if (el && c) el.textContent = formatCursorCoords(c, cursorDmsRef.current)
 })
 })
 map.on('mouseout', () => {
 // keep the last readout visible while the pointer rests on the copy button
 if (cursorRafRef.current !== null) {
 cancelAnimationFrame(cursorRafRef.current)
 cursorRafRef.current = null
 }
 })

 // geoman draw toolbar (phase 11 parity): fully isolated, a failure degrades
 // to no toolbar and never breaks the atlas init. TBT step 2: the ~670 KB
 // geoman bundle now arrives only after the map has fully loaded AND the main
 // thread next goes idle, so its eval can never chain into hydration or map
 // creation; the idle cap keeps the toolbar appearing within about 2.5 s of
 // map load even on a busy main thread.
 const scheduleGeoman = () => {
 if (cancelled || !mapRef.current || mapRef.current !== map) return
 setupGeoman(map, toast).then((dispose) => {
 geomanDisposeRef.current = dispose
 }).catch(() => {})
 }
 const scheduleGeomanOnIdle = () => {
 if (typeof requestIdleCallback === 'function') {
 requestIdleCallback(scheduleGeoman, { timeout: 2500 })
 } else {
 setTimeout(scheduleGeoman, 300)
 }
 }

 map.on('load', () => {
 if (cancelled || !map) return
 // debug/verification hook (also used by automated browser tests)
 ;(window as unknown as Record<string, unknown>).__ecMap = map
 useUI.getState().setMapReady(true)
 setMapReadyState(true)

 // V3 Phase 10: collab pins layer (data synced from the React effect below)
 map.addSource('collab-pins-src', { type: 'geojson', data: EMPTY_FC })
 map.addLayer({
 id: 'collab-pins-dot',
 type: 'circle',
 source: 'collab-pins-src',
 paint: {
 'circle-radius': 9,
 'circle-color': ['match', ['get', 'status'], 'resolved', '#059669', '#d97706'],
 'circle-stroke-color': '#ffffff',
 'circle-stroke-width': 2,
 },
 } as LayerSpecification)

 map.on('click', 'collab-pins-dot', (e: MapLayerMouseEvent) => {
 if (useUI.getState().measureMode || useUI.getState().pendingAnnotation) return
 const id = e.features?.[0]?.properties?.id
 if (typeof id === 'string') openPinThreadRef.current(id)
 })
 map.on('mouseenter', 'collab-pins-dot', () => {
 if (map) map.getCanvas().style.cursor = 'pointer'
 })
 map.on('mouseleave', 'collab-pins-dot', () => {
 if (map) map.getCanvas().style.cursor = useUI.getState().pendingAnnotation || useUI.getState().measureMode ? 'crosshair' : ''
 })
 })

 // geoman starts strictly after the map's own load event: style parse, GL
 // context boot and first render are done by then
 map.on('load', scheduleGeomanOnIdle)

 map.on('moveend', () => {
 const c = map!.getCenter()
 useUI.getState().setMapCenter({ lng: c.lng, lat: c.lat, zoom: map!.getZoom() })
 // Mapillary photo dots refresh with the viewport (throttled to 1 per 12 s)
 if (useMapillaryRef.current) {
 const now = Date.now()
 if (now - mapillaryFetchedAtRef.current > 12_000) {
 mapillaryFetchedAtRef.current = now
 void fetchMapillaryRef.current()
 }
 }
 })

 // honest per-source error chips
 map.on('error', (e: unknown) => {
 const err = e as { sourceId?: string; error?: { message?: string; status?: number } }
 const srcId = err.sourceId
 if (!srcId) return
 const status = err.error?.status
 const message = (err.error?.message ?? 'tile request failed').slice(0, 160)
 const ovMatch = /^ov-(.+)$/.exec(srcId)
 if (ovMatch) {
 const id = ovMatch[1]
 if (id === 'quakes' || id === 'gdacs') return // same-origin geojson, handled at fetch
 if (status === 404) return // GIBS serves 404 for empty tiles, not a failure
 const now = Date.now()
 if (now - (errThrottleRef.current.get(id) ?? 0) > 3000) {
 errThrottleRef.current.set(id, now)
 setOverlayError((prev) => ({ ...prev, [id]: message }))
 }
 return
 }
 const bmMatch = /^bm-(.+)$/.exec(srcId)
 if (bmMatch && status !== 404) {
 const now = Date.now()
 if (now - (errThrottleRef.current.get(srcId) ?? 0) > 3000) {
 errThrottleRef.current.set(srcId, now)
 const failedId = bmMatch[1]
 const failedLabel = basemapById(failedId)?.label ?? failedId
 setBasemapError(`${failedLabel}: ${message}`)
 // AUTO-FALLBACK: if the ACTIVE basemap's tiles are failing (expired key,
 // domain not allow-listed, provider outage), switch to a keyless basemap
 // once per source and tell the user honestly. This is the fix for the
 // 'API key required / blank map' failure mode, the map never stays dead.
 if (
 basemapIdRef.current === failedId &&
 !basemapFallbackTriedRef.current.has(failedId)
 ) {
 basemapFallbackTriedRef.current.add(failedId)
 const keyless = resolvedTheme === 'dark' ? 'esri_imagery' : 'osm'
 if (keyless !== failedId) {
 applyBasemapRef.current(keyless, false)
 toast({
 title: 'Basemap tiles failing, auto-switched',
 description: `${failedLabel} tiles failed (${message}). Switched to the keyless ${basemapById(keyless)?.label ?? keyless} basemap; you can pick another in the layers panel.`,
 })
 }
 }
 }
 }
 })

 // map click: pin-drop mode takes priority, then measure, then hazard features, then identify
 map.on('click', (e: MapLayerMouseEvent) => {
 const ui = useUI.getState()
 if (ui.pendingAnnotation) {
 // V3 Phase 10: drop-pin mode consumes the click, the title dialog opens
 ui.setPendingAnnotationCoords(e.lngLat.lng, e.lngLat.lat)
 return
 }
 if (ui.measureMode) {
 ui.addMeasurePoint([e.lngLat.lng, e.lngLat.lat])
 return
 }
 const pinLayers = map!.getLayer('collab-pins-dot') ? ['collab-pins-dot'] : []
 if (pinLayers.length > 0) {
 const pinHit = map!.queryRenderedFeatures(e.point, { layers: pinLayers })
 if (pinHit.length > 0) return // collab pin handler owns this click
 }
 // V3 Phase 11: dataset feature layers own their clicks (properties popup)
 const datasetLayers = (map!.getStyle().layers ?? []).map((l) => l.id).filter((id) => id.startsWith('dataset-'))
 if (datasetLayers.length > 0) {
 const dsHit = map!.queryRenderedFeatures(e.point, { layers: datasetLayers })
 if (dsHit.length > 0) return // dataset popup handler owns this click
 }
 const hazardLayers = ['ov-quakes-dot', ...GDACS_KINDS.map((k) => `ov-gdacs-${k}`)].filter((id) =>
 map!.getLayer(id),
 )
 if (hazardLayers.length > 0) {
 const hit = map!.queryRenderedFeatures(e.point, { layers: hazardLayers })
 if (hit.length > 0) return // hazard popup handler owns this click
 }
 openIdentifyRef.current(e.lngLat.lng, e.lngLat.lat)
 setIntelPoint({ lng: e.lngLat.lng, lat: e.lngLat.lat })
 })

 // hazard popups
 const popupLayers = ['ov-quakes-dot', 'ov-mapillary-dot', ...GDACS_KINDS.map((k) => `ov-gdacs-${k}`)]
 for (const layerId of popupLayers) {
 if (layerId === 'ov-mapillary-dot') {
 map.on('click', layerId, (e: MapLayerMouseEvent) => {
 if (useUI.getState().measureMode) return
 const f = e.features?.[0]
 const props = (f?.properties ?? {}) as Record<string, unknown>
 const thumb = typeof props.thumb === 'string' ? props.thumb : null
 const mapillaryId = typeof props.mid === 'string' ? props.mid : null
 if (!thumb && !mapillaryId) return
 const coords = f ? (f.geometry.type === 'Point' ? (f.geometry.coordinates as [number, number]) : null) : null
 if (!coords) return
 hazardPopupRef.current?.remove()
 const popup = new maplibregl.Popup({ className: 'ec-popup', offset: 10, maxWidth: '260px' })
 .setLngLat(coords)
 .setHTML(
 `<div>` +
 `<div class="ec-ident-title">Street photo</div>` +
 (thumb
 ? `<img src="${escapeHtml(thumb)}" alt="Mapillary street-level photo" style="width:100%;border-radius:8px;margin-top:6px" loading="lazy" />`
 : '') +
 `<div class="ec-ident-sub">&copy; Mapillary contributors (CC-BY-SA)</div>` +
 (mapillaryId
 ? `<div style="margin-top:4px"><a href="https://www.mapillary.com/app/?pKey=${escapeHtml(mapillaryId)}" target="_blank" rel="noreferrer">Open in Mapillary</a></div>`
 : '') +
 `</div>`,
 )
 .addTo(map!)
 hazardPopupRef.current = popup
 })
 } else {
 map.on('click', layerId, (e: MapLayerMouseEvent) => {
 if (useUI.getState().measureMode) return
 const props = e.features?.[0]?.properties as (HazardItem & Record<string, unknown>) | undefined
 if (!props || props.lat === undefined || props.lon === undefined) return
 openHazardPopupRef.current(props as unknown as HazardItem)
 })
 }
 map.on('mouseenter', layerId, () => {
 if (map) map.getCanvas().style.cursor = 'pointer'
 })
 map.on('mouseleave', layerId, () => {
 if (map) map.getCanvas().style.cursor = useUI.getState().measureMode ? 'crosshair' : ''
 })
 }
 })()

 return () => {
 cancelled = true
 geomanDisposeRef.current?.()
 geomanDisposeRef.current = null
 identifyPopupRef.current?.remove()
 identifyPopupRef.current = null
 hazardPopupRef.current?.remove()
 hazardPopupRef.current = null
 if (cursorRafRef.current !== null) {
 cancelAnimationFrame(cursorRafRef.current)
 cursorRafRef.current = null
 }
 if (coordsCopiedTimerRef.current !== null) {
 window.clearTimeout(coordsCopiedTimerRef.current)
 coordsCopiedTimerRef.current = null
 }
 map?.remove()
 mapRef.current = null
 setMapReadyState(false)
 useUI.getState().setMapReady(false)
 }

 }, [])

 // ---- identify popup ------------------------------------------------------

 const openIdentify = useCallback(async (lng: number, lat: number) => {
 const map = mapRef.current
 const maplibregl = maplibreRef.current
 if (!map || !maplibregl) return

 identifyPopupRef.current?.remove()
 identifyPopupRef.current = null
 useUI.getState().setIdentified({ lng, lat, loading: true })
 const seq = ++identifySeqRef.current

 const popup = new maplibregl.Popup({ className: 'ec-popup', offset: 14, maxWidth: '300px' })
 .setLngLat([lng, lat])
 .setHTML(
 `<div><div class="ec-ident-title">Identifying&hellip;</div>` +
 `<div class="ec-ident-coords">${lat.toFixed(4)}, ${lng.toFixed(4)}</div>` +
 `<div style="margin-top:6px"><span class="ec-ident-sub">reverse geocode in flight</span></div></div>`,
 )
 .addTo(map)
 identifyPopupRef.current = popup

 // country via Natural Earth point-in-polygon (cached)
 let country: string | undefined
 if (countriesFc) {
 try {
 const pt: GeoJSON.Feature<GeoJSON.Point> = {
 type: 'Feature',
 geometry: { type: 'Point', coordinates: [lng, lat] },
 properties: null,
 }
 const hit = countriesFc.features.find((f) =>
 booleanPointInPolygon(
 pt,
 f as unknown as GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>,
 ),
 )
 if (hit) {
 const props = hit.properties as Record<string, unknown>
 country = (props['ADMIN'] ?? props['NAME'] ?? undefined) as string | undefined
 }
 } catch {
 /* geometry edge cases, country stays undefined, honest */
 }
 }

 let display: string | undefined
 let city: string | undefined
 try {
 const res = await fetch(`/api/reverse?lat=${lat}&lon=${lng}`)
 const data = (await res.json()) as { display_name?: string; country?: string; city?: string }
 if (identifySeqRef.current !== seq) return // superseded by a newer click
 display = data.display_name
 city = data.city
 country = country ?? data.country
 } catch {
 if (identifySeqRef.current !== seq) return
 }

 useUI.getState().setIdentified({ lng, lat, loading: false, display, country, city })
 const saveLabel = display?.split(',')[0] || country || 'Unnamed point'
 popup.setHTML(
 `<div>` +
 (country ? `<div class="ec-ident-title">${escapeHtml(country)}</div>` : '') +
 (display ? `<div class="ec-ident-sub">${escapeHtml(display)}</div>` : '') +
 (city ? `<div class="ec-ident-sub">near ${escapeHtml(city)}</div>` : '') +
 `<div class="ec-ident-coords">${lat.toFixed(4)}, ${lng.toFixed(4)}</div>` +
 `<button class="ec-save-btn" data-ec-save="1">Save place to Workspace</button>` +
 `</div>`,
 )
 popup.getElement()?.querySelector('[data-ec-save]')?.addEventListener('click', () => {
 useUI.getState().requestSavePlace({ lng, lat, label: saveLabel })
 })
 }, [countriesFc])

 const openHazardPopup = useCallback((item: HazardItem) => {
 const map = mapRef.current
 const maplibregl = maplibreRef.current
 if (!map || !maplibregl) return
 hazardPopupRef.current?.remove()
 hazardPopupRef.current = null

 const color = item.kind === 'earthquake' ? '#f59e0b' : (GDACS_COLORS[item.kind] ?? '#dc2626')
 const bits: string[] = []
 if (item.magnitude !== undefined) bits.push(`M ${item.magnitude.toFixed(1)}`)
 if (item.depthKm !== undefined) bits.push(`${Math.round(item.depthKm)} km deep`)
 if (item.alertLevel) bits.push(`alert ${escapeHtml(item.alertLevel)}`)
 if (item.severityText) bits.push(escapeHtml(item.severityText))
 const sub = [item.place, item.country].filter(Boolean).join(' · ')

 const popup = new maplibregl.Popup({ className: 'ec-popup', offset: 10, maxWidth: '300px' })
 .setLngLat([item.lon, item.lat])
 .setHTML(
 `<div>` +
 `<div style="display:flex;align-items:center;gap:6px">` +
 `<span aria-hidden="true" style="width:9px;height:9px;border-radius:9999px;background:${color};border:1px solid rgba(0,0,0,0.25);display:inline-block"></span>` +
 `<strong>${escapeHtml(item.title)}</strong></div>` +
 (bits.length ? `<div class="ec-ident-sub">${bits.join(' · ')}</div>` : '') +
 (sub ? `<div class="ec-ident-sub">${escapeHtml(sub)}</div>` : '') +
 `<div class="ec-ident-coords">${escapeHtml(timeAgo(item.time))} · ${escapeHtml(item.kind)}</div>` +
 `<div style="margin-top:6px"><a href="${escapeHtml(item.url)}" target="_blank" rel="noreferrer">Details</a>` +
 (item.reportUrl ? ` · <a href="${escapeHtml(item.reportUrl)}" target="_blank" rel="noreferrer">GDACS report</a>` : '') +
 `</div></div>`,
 )
 .addTo(map)
 hazardPopupRef.current = popup
 }, [])

 // keep the once-bound map click handlers pointing at the latest callbacks
 useEffect(() => {
 openIdentifyRef.current = openIdentify
 openHazardPopupRef.current = openHazardPopup
 }, [openIdentify, openHazardPopup])

 // ---- Mapillary street-photo overlay -------------------------------------

 const fetchMapillaryRef = useRef<() => Promise<void>>(async () => {})
 const useMapillaryRef = useRef(false)

 const fetchMapillary = useCallback(async () => {
 const map = mapRef.current
 const token = tileKeys.mapillary
 if (!map || !token) return
 useMapillaryRef.current = true
 // Mapillary's graph API caps the bbox at exactly 0.01 sq degrees, a 0.1°
 // box float-rounds just over it ("area is too large… got 0.010"), so use a
 // 0.049° half-span (0.0096 sq deg) and require city-level zoom.
 const zoom = map.getZoom()
 if (zoom < 9) {
 const src = map.getSource('ov-mapillary') as GeoJSONSource | undefined
 src?.setData(EMPTY_FC)
 const now = Date.now()
 if (now - (errThrottleRef.current.get('mapillary-zoom') ?? 0) > 15_000) {
 errThrottleRef.current.set('mapillary-zoom', now)
 setOverlayError((prev) => ({ ...prev, mapillary: 'Zoom in to city level (z9+) to load street photos.' }))
 }
 return
 }
 const c = map.getCenter()
 const w = (c.lng - 0.049).toFixed(4)
 const s = (c.lat - 0.049).toFixed(4)
 const e = (c.lng + 0.049).toFixed(4)
 const n = (c.lat + 0.049).toFixed(4)
 try {
 const res = await fetch(
 `https://graph.mapillary.com/images?access_token=${encodeURIComponent(token)}&bbox=${w},${s},${e},${n}&fields=id,geometry,thumb_256_url&limit=300`,
 )
 if (!res.ok) throw new Error(`Mapillary API HTTP ${res.status}`)
 const json = (await res.json()) as { data?: Array<{ id: string; geometry?: { coordinates?: [number, number] }; thumb_256_url?: string }> }
 const src = map.getSource('ov-mapillary') as GeoJSONSource | undefined
 if (!src) return
 src.setData({
 type: 'FeatureCollection',
 features: (json.data ?? [])
 .filter((d) => Array.isArray(d.geometry?.coordinates))
 .map((d) => ({
 type: 'Feature' as const,
 geometry: { type: 'Point' as const, coordinates: d.geometry!.coordinates! },
 properties: { mid: d.id, thumb: d.thumb_256_url ?? null },
 })),
 })
 setOverlayError((prev) => {
 const next = { ...prev }
 delete next.mapillary
 return next
 })
 } catch (err) {
 const msg = err instanceof Error ? err.message : String(err)
 setOverlayError((prev) => ({ ...prev, mapillary: `Mapillary failed: ${msg}` }))
 }
 }, [tileKeys.mapillary])

 useEffect(() => {
 fetchMapillaryRef.current = fetchMapillary
 }, [fetchMapillary])

 // ---- basemap switching ---------------------------------------------------

 const applyBasemap = useCallback(
 (id: string, persist: boolean) => {
 const map = mapRef.current
 const def = basemapById(id)
 if (!map || !def) return
 if (def.keyProvider && def.tilesWithKey) {
 const key = tileKeys[def.keyProvider]
 if (!key) return // greyed in the panel; guard here too
 const srcId = `bm-${id}`
 if (!map.getSource(srcId)) {
 map.addSource(srcId, {
 type: 'raster',
 tiles: def.tilesWithKey(key),
 tileSize: 256,
 maxzoom: def.maxZoom,
 attribution: def.attribution,
 } as SourceSpecification)
 map.addLayer({
 id: `bg-${id}`,
 type: 'raster',
 source: srcId,
 layout: { visibility: 'none' },
 } as LayerSpecification)
 }
 }
 for (const b of BASEMAPS) {
 const layerId = `bg-${b.id}`
 if (map.getLayer(layerId)) {
 map.setLayoutProperty(layerId, 'visibility', b.id === id ? 'visible' : 'none')
 }
 }
 setBasemapState(id)
 basemapIdRef.current = id
 setBasemapError(null) // stale failure of a previous basemap must not linger
 if (persist) {
 explicitBasemapRef.current = true
 try {
 localStorage.setItem(BASEMAP_STORAGE_KEY, id)
 } catch {
 /* private mode, session-only choice */
 }
 }
 },
 [tileKeys],
 )

 const handleSelectBasemap = useCallback(
 (id: string) => applyBasemap(id, true),
 [applyBasemap],
 )

 // keep the init-effect error handler able to call the latest applyBasemap
 useEffect(() => {
 applyBasemapRef.current = applyBasemap
 }, [applyBasemap])

 // follow the app theme until the user picks explicitly
 useEffect(() => {
 if (explicitBasemapRef.current || !resolvedTheme) return
 const want =
 resolvedTheme === 'dark'
 ? tileKeys.stadia
 ? THEME_DEFAULT_BASEMAP.dark
 : THEME_DEFAULT_BASEMAP.darkKeyless
 : THEME_DEFAULT_BASEMAP.light
 if (want !== basemap) applyBasemap(want, false)
 }, [resolvedTheme, basemap, applyBasemap, tileKeys])

 // ---- overlay toggles / opacity ------------------------------------------

 const handleToggleOverlay = useCallback((id: string, on: boolean) => {
 setOverlayEnabled((prev) => ({ ...prev, [id]: on }))
 if (id === 'rain' && on) {
 if (!rainData && !rainRequestedRef.current) void fetchRadar()
 return
 }
 if ((id === 'quakes' || id === 'gdacs') && on && !eventsRequestedRef.current) {
 void fetchEvents()
 }
 if (id === 'mapillary' && on) {
 if (tileKeys.mapillary) {
 mapillaryFetchedAtRef.current = Date.now()
 void fetchMapillary()
 } else {
 setOverlayError((prev) => ({
 ...prev,
 mapillary: 'No Mapillary token resolved, add one in the Key Vault (admin) to enable street photos.',
 }))
 }
 }
 }, [rainData, tileKeys.mapillary, fetchMapillary])

 const handleOpacityChange = useCallback((id: string, value: number) => {
 setOverlayOpacity((prev) => ({ ...prev, [id]: value }))
 }, [])

 // apply visibility for non-rain overlays
 useEffect(() => {
 const map = mapRef.current
 if (!map || !mapReadyState) return
 for (const o of OVERLAYS) {
 if (o.kind === 'rain') continue // rain frames handled separately
 const visible = !!overlayEnabled[o.id]
 const layerIds =
 o.kind === 'raster'
 ? [`ov-${o.id}`]
 : o.kind === 'mapillary'
 ? ['ov-mapillary-dot']
 : o.kind === 'reference'
 ? o.id === 'ne_countries'
 ? ['ref-countries-fill', 'ref-countries-line']
 : ['ref-places-dot']
 : o.id === 'quakes'
 ? ['ov-quakes-dot']
 : o.id === 'gdacs'
 ? GDACS_KINDS.map((k) => `ov-gdacs-${k}`)
 : []
 for (const lid of layerIds) {
 if (map.getLayer(lid)) map.setLayoutProperty(lid, 'visibility', visible ? 'visible' : 'none')
 }
 }
 }, [overlayEnabled, mapReadyState])

 // apply opacity for raster + events overlays
 useEffect(() => {
 const map = mapRef.current
 if (!map || !mapReadyState) return
 for (const o of OVERLAYS) {
 const v = overlayOpacity[o.id]
 if (v === undefined) continue
 if (o.kind === 'raster') {
 const lid = `ov-${o.id}`
 if (map.getLayer(lid)) map.setPaintProperty(lid, 'raster-opacity', v)
 } else if (o.kind === 'mapillary') {
 if (map.getLayer('ov-mapillary-dot')) {
 map.setPaintProperty('ov-mapillary-dot', 'circle-opacity', 0.85 * v)
 map.setPaintProperty('ov-mapillary-dot', 'circle-stroke-opacity', v)
 }
 } else if (o.kind === 'events') {
 const lids = o.id === 'quakes' ? ['ov-quakes-dot'] : GDACS_KINDS.map((k) => `ov-gdacs-${k}`)
 for (const lid of lids) {
 if (!map.getLayer(lid)) continue
 const base = EVENT_BASE_OPACITY[lid] ?? 0.9
 map.setPaintProperty(lid, 'circle-opacity', base * v)
 map.setPaintProperty(lid, 'circle-stroke-opacity', v)
 }
 }
 }
 }, [overlayOpacity, mapReadyState])

 // ---- events feed (USGS + GDACS via server proxy) --------------------------

 const fetchEvents = useCallback(async () => {
 eventsRequestedRef.current = true // guard against double-fetch from toggle + effect
 setEventsLoading(true)
 try {
 const res = await fetch('/api/watch/events')
 const body = (await res.json()) as EventsResponse & { error?: string }
 if (!res.ok) throw new Error(body?.error ?? `events API HTTP ${res.status}`)
 setEventsData(body.items ?? [])
 setOverlayError((prev) => {
 const next = { ...prev }
 delete next.quakes
 delete next.gdacs
 return next
 })
 } catch (e) {
 const msg = e instanceof Error ? e.message : String(e)
 setOverlayError((prev) => ({
 ...prev,
 quakes: `USGS feed failed: ${msg}`,
 gdacs: `GDACS feed failed: ${msg}`,
 }))
 } finally {
 setEventsLoading(false)
 }
 }, [])

 useEffect(() => {
 const map = mapRef.current
 if (!map || !mapReadyState || !eventsData) return
 const fc = (items: HazardItem[]) => ({
 type: 'FeatureCollection' as const,
 features: items.map((i) => ({
 type: 'Feature' as const,
 geometry: { type: 'Point' as const, coordinates: [i.lon, i.lat] },
 properties: { ...i },
 })),
 })
 const qSrc = map.getSource('ov-quakes') as GeoJSONSource | undefined
 const gSrc = map.getSource('ov-gdacs') as GeoJSONSource | undefined
 qSrc?.setData(fc(eventsData.filter((i) => i.kind === 'earthquake')))
 gSrc?.setData(fc(eventsData.filter((i) => i.kind !== 'earthquake')))
 }, [eventsData, mapReadyState])

 // auto-refresh events while any events overlay is on
 useEffect(() => {
 const anyEvents = overlayEnabled['quakes'] || overlayEnabled['gdacs']
 if (!anyEvents) return
 if (!eventsRequestedRef.current) {
 eventsRequestedRef.current = true
 void fetchEvents()
 }
 const t = setInterval(() => void fetchEvents(), EVENTS_REFRESH_MS)
 return () => clearInterval(t)
 }, [overlayEnabled, fetchEvents])

 // ---- rain radar (RainViewer via server proxy) ------------------------------

 const fetchRadar = useCallback(async () => {
 const map = mapRef.current
 const c = map ? map.getCenter() : { lat: INITIAL_CENTER[1], lng: INITIAL_CENTER[0] }
 rainRequestedRef.current = true // gates the 10-min auto-refresh + dedupes startup/toggle
 setRainLoading(true)
 try {
 const res = await fetch(`/api/watch/rain?lat=${c.lat.toFixed(2)}&lon=${c.lng.toFixed(2)}`)
 const body = (await res.json()) as RainResponse & { error?: string }
 const radar = body?.radar
 const frames = [...(radar?.past ?? []), ...(radar?.nowcast ?? [])]
 if (!radar || frames.length === 0) {
 throw new Error(body?.radarError ?? body?.error ?? 'no radar frames available')
 }
 setRainData({ host: radar.host, frames })
 setRainFrameIndex(Math.max(0, (radar.past?.length ?? 1) - 1)) // latest observed frame
 setOverlayError((prev) => {
 const next = { ...prev }
 delete next.rain
 return next
 })
 } catch (e) {
 const msg = e instanceof Error ? e.message : String(e)
 setOverlayError((prev) => ({ ...prev, rain: `Radar unavailable: ${msg}` }))
 } finally {
 setRainLoading(false)
 }
 }, [])

 // build/refresh one raster source per frame (tiles only fetched when visible)
 useEffect(() => {
 const map = mapRef.current
 if (!map || !mapReadyState || !rainData) return
 const sig = rainData.host + '|' + rainData.frames.map((f) => f.path).join(',')
 if (builtRainSigRef.current === sig) return
 for (let i = 0; i < 64; i++) {
 if (map.getLayer(`rain-f${i}`)) map.removeLayer(`rain-f${i}`)
 if (map.getSource(`rain-src-${i}`)) map.removeSource(`rain-src-${i}`)
 }
 const rainAttr = overlayById('rain')?.attribution ?? 'RainViewer'
 rainData.frames.forEach((f, i) => {
 map.addSource(`rain-src-${i}`, {
 type: 'raster',
 tiles: [`${rainData.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`],
 tileSize: 256,
 // RainViewer serves the literal "Zoom Level Not Supported" tile above z7;
 // capping maxzoom makes MapLibre overzoom the last real tiles instead.
 maxzoom: 7,
 attribution: rainAttr,
 } as SourceSpecification)
 map.addLayer({
 id: `rain-f${i}`,
 type: 'raster',
 source: `rain-src-${i}`,
 layout: { visibility: 'none' },
 paint: { 'raster-opacity': overlayOpacity['rain'] ?? 0.55 },
 } as LayerSpecification)
 })
 builtRainSigRef.current = sig

 }, [rainData, mapReadyState])

 // frame visibility + opacity
 useEffect(() => {
 const map = mapRef.current
 if (!map || !rainData) return
 rainData.frames.forEach((_, i) => {
 const lid = `rain-f${i}`
 if (!map.getLayer(lid)) return
 const visible = overlayEnabled['rain'] && i === rainFrameIndex
 map.setLayoutProperty(lid, 'visibility', visible ? 'visible' : 'none')
 if (visible) map.setPaintProperty(lid, 'raster-opacity', overlayOpacity['rain'] ?? 0.55)
 })
 }, [rainFrameIndex, rainData, overlayEnabled, overlayOpacity])

 // 400 ms animation loop
 useEffect(() => {
 if (!rainPlaying || !rainData || !overlayEnabled['rain']) return
 const t = setInterval(() => {
 setRainFrameIndex((i) => (i + 1) % rainData.frames.length)
 }, 400)
 return () => clearInterval(t)
 }, [rainPlaying, rainData, overlayEnabled])

 // startup fetch, rain ships enabled, so pull real radar frames as soon as the
 // map exists (handleToggleOverlay only fires on user-initiated toggles)
 useEffect(() => {
 if (!mapReadyState || !overlayEnabled['rain']) return
 if (rainData || rainRequestedRef.current) return
 void fetchRadar()
 }, [mapReadyState, overlayEnabled, rainData, fetchRadar])

 // auto-refresh radar while enabled (rainRequestedRef is set inside fetchRadar,
 // so the interval engages after the first real fetch and re-arms on its deps)
 useEffect(() => {
 if (!overlayEnabled['rain'] || !rainRequestedRef.current) return
 const t = setInterval(() => void fetchRadar(), RAIN_REFRESH_MS)
 return () => clearInterval(t)
 }, [overlayEnabled, rainData, fetchRadar])

 const handleRainFrameIndex = useCallback((i: number) => {
 setRainPlaying(false)
 setRainFrameIndex(i)
 }, [])

 const handleRainPlayPause = useCallback(() => setRainPlaying((p) => !p), [])

 const handleRainRefresh = useCallback(() => void fetchRadar(), [fetchRadar])

 // ---- measure render -------------------------------------------------------

 useEffect(() => {
 const map = mapRef.current
 if (!map || !mapReadyState) return
 const ptsSrc = map.getSource('measure_points') as GeoJSONSource | undefined
 const lineSrc = map.getSource('measure_line') as GeoJSONSource | undefined
 if (!ptsSrc || !lineSrc) return
 ptsSrc.setData({
 type: 'FeatureCollection',
 features: measurePoints.map(
 (p): GeoJSON.Feature<GeoJSON.Point> => ({
 type: 'Feature',
 geometry: { type: 'Point', coordinates: p },
 properties: null,
 }),
 ),
 })
 lineSrc.setData(
 measurePoints.length >= 2
 ? {
 type: 'FeatureCollection',
 features: [
 {
 type: 'Feature',
 geometry: { type: 'LineString', coordinates: measurePoints },
 properties: null,
 } as GeoJSON.Feature<GeoJSON.LineString>,
 ],
 }
 : EMPTY_FC,
 )
 }, [measurePoints, mapReadyState])

 useEffect(() => {
 const map = mapRef.current
 if (!map) return
 map.getCanvas().style.cursor = measureMode || pendingAnnotation ? 'crosshair' : ''
 }, [measureMode, pendingAnnotation, mapReadyState])

 // ---- cross-view fly-to ------------------------------------------------------

 useEffect(() => {
 const handler = (e: Event) => {
 const map = mapRef.current
 if (!map) return
 const d = (e as CustomEvent).detail as { lng: number; lat: number; zoom?: number }
 map.flyTo({ center: [d.lng, d.lat], zoom: d.zoom ?? 6 })
 }
 window.addEventListener('ec:flyto', handler)
 return () => window.removeEventListener('ec:flyto', handler)
 }, [])

 useEffect(() => {
 if (!mapReadyState || !pendingFlyTo) return
 mapRef.current?.flyTo({
 center: [pendingFlyTo.lng, pendingFlyTo.lat],
 zoom: pendingFlyTo.zoom ?? 6,
 })
 useUI.getState().clearPendingFlyTo()
 }, [mapReadyState, pendingFlyTo])

 // ---- fullscreen -------------------------------------------------------------

 useEffect(() => {
 const handler = () => setIsFullscreen(!!document.fullscreenElement)
 document.addEventListener('fullscreenchange', handler)
 return () => document.removeEventListener('fullscreenchange', handler)
 }, [])

 const toggleFullscreen = useCallback(() => {
 const el = mapWrapRef.current
 if (!el) return
 if (document.fullscreenElement) {
 void document.exitFullscreen().catch(() => {})
 } else {
 el.requestFullscreen?.().catch(() => {
 toast({ title: 'Fullscreen blocked', description: 'The browser refused fullscreen for this page.', variant: 'destructive' })
 })
 }
 }, [toast])

 const geolocate = useCallback(() => {
 if (!('geolocation' in navigator)) {
 toast({ title: 'Geolocation unavailable', description: 'This browser does not expose the Geolocation API.', variant: 'destructive' })
 return
 }
 navigator.geolocation.getCurrentPosition(
 (pos) => {
 mapRef.current?.flyTo({ center: [pos.coords.longitude, pos.coords.latitude], zoom: 12 })
 },
 (err) => {
 toast({
 title: 'Location failed',
 description: err.message || 'Permission denied or unavailable.',
 variant: 'destructive',
 })
 },
 { enableHighAccuracy: true, timeout: 10_000 },
 )
 }, [toast])

 // ---- cursor coordinate readout controls ----------------------------------

 const toggleCursorFormat = useCallback(() => {
 const next = !cursorDmsRef.current
 cursorDmsRef.current = next
 setCursorDms(next)
 // repaint immediately in the new format, no mouse move required
 const el = cursorSpanRef.current
 const c = lastCursorRef.current
 if (el && c) el.textContent = formatCursorCoords(c, next)
 }, [])

 const copyCursorCoords = useCallback(async () => {
 const c = lastCursorRef.current
 if (!c) {
 toast({
 title: 'No coordinates yet',
 description: 'Move the cursor over the map first, then copy.',
 })
 return
 }
 const text = formatCursorCoords(c, cursorDmsRef.current)
 try {
 await navigator.clipboard.writeText(text)
 toast({ title: 'Coordinates copied', description: text })
 setCoordsCopied(true)
 if (coordsCopiedTimerRef.current !== null) window.clearTimeout(coordsCopiedTimerRef.current)
 coordsCopiedTimerRef.current = window.setTimeout(() => setCoordsCopied(false), 2000)
 } catch {
 toast({
 title: 'Copy failed',
 description: 'The clipboard is unavailable in this browser.',
 variant: 'destructive',
 })
 }
 }, [toast])

 // ---- search -----------------------------------------------------------------

 const doSearch = useCallback(async () => {
 const q = query.trim()
 if (!q) return
 setSearching(true)
 setResults([])
 try {
 const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`)
 const data = await res.json()
 setResults(Array.isArray(data.results) ? data.results : [])
 } catch {
 setResults([])
 } finally {
 setSearching(false)
 }
 }, [query])

 const flyToResult = useCallback((r: SearchResult) => {
 mapRef.current?.flyTo({ center: [r.lon, r.lat], zoom: 6 })
 }, [])

 // ---- derived ----------------------------------------------------------------

 const liveCount = useMemo(
 () => OVERLAYS.filter((o) => o.live && overlayEnabled[o.id]).length,
 [overlayEnabled],
 )

 const rainPanel: RainPanelState = useMemo(
 () => ({
 frames: rainData ? rainData.frames.map((f) => f.time) : null,
 frameIndex: rainFrameIndex,
 playing: rainPlaying,
 loading: rainLoading,
 }),
 [rainData, rainFrameIndex, rainPlaying, rainLoading],
 )

 const measureBadge = useMemo(() => {
 if (measurePoints.length === 0) return 'Click the map to add points'
 if (measurePoints.length === 1) return 'Add at least one more point'
 return `${measurePoints.length} points, ${measureLength} km total`
 }, [measurePoints, measureLength])

 // ------------------------------------------------------------------ render

 return (
 <div className="relative flex-1 min-h-0">
 <div ref={mapWrapRef} className="absolute inset-0 bg-muted">
 {/* NOTE: inline style on purpose, maplibre-gl.css sets `.maplibregl-map { position: relative }`
 unlayered, which beats Tailwind's layered `absolute` utility */}
 <div
 ref={containerRef}
 style={{ position: 'absolute', inset: 0 }}
 role="application"
 aria-label="Interactive world map with live layers"
 />
 </div>

 <style dangerouslySetInnerHTML={{ __html: ATLAS_CSS }} />

 {/* MAP STATUS AREA: live cursor coordinates. Click the readout to switch
 decimal / DMS format; the copy button copies exactly what is shown. Sits
 bottom-right, above the compact attribution: bottom-left is taken by the
 geoman toolbar and the scale control. */}
 <div className="absolute bottom-9 right-3 z-10 flex items-center gap-1.5">
 <button
 type="button"
 onClick={toggleCursorFormat}
 aria-label="Cursor coordinates, click to switch format"
 title="Click to switch decimal / DMS format"
 className="pointer-events-auto rounded-lg border bg-card/90 px-2 py-1 shadow-md backdrop-blur transition-colors hover:bg-accent"
 >
 <span ref={cursorSpanRef} className="font-mono text-[10px] tnum text-muted-foreground">
 move the cursor over the map
 </span>
 <span className="ml-1 rounded border border-border/60 bg-muted/60 px-1 text-[9px] font-medium text-muted-foreground">
 {cursorDms ? 'DMS' : 'DD'}
 </span>
 </button>
 <Button
 variant="outline"
 size="icon"
 className="h-7 w-7 rounded-lg border bg-card/90 shadow-md backdrop-blur"
 onClick={() => void copyCursorCoords()}
 aria-label="Copy cursor coordinates"
 >
 {coordsCopied ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
 </Button>
 </div>

 {/* loading overlay */}
 {!mapReadyState && (
 <div className="absolute inset-0 z-20 flex items-center justify-center bg-background/70 backdrop-blur-sm">
 <div className="flex flex-col items-center gap-3">
 <Loader2 className="h-8 w-8 animate-spin text-primary" />
 <p className="text-sm text-muted-foreground">Loading Earth Atlas&hellip;</p>
 <Skeleton className="h-3 w-40" />
 </div>
 </div>
 )}

 {/* SEARCH + VOLCANO SPOTLIGHT, top-left floating stack */}
 <div className="absolute left-3 top-3 z-10 flex w-[min(340px,calc(100vw-4.75rem))] flex-col gap-2 sm:w-[min(340px,calc(100vw-1.5rem))]">
 <div className="rounded-xl border bg-card/90 shadow-lg backdrop-blur">
 <div className="flex gap-2 p-2.5">
 <Input
 value={query}
 onChange={(e) => setQuery(e.target.value)}
 placeholder="City, mountain, river, country..."
 onKeyDown={(e) => {
 if (e.key === 'Enter') void doSearch()
 }}
 aria-label="Search places"
 className="h-10"
 />
 <Button size="icon" className="h-10 w-10 shrink-0" onClick={() => void doSearch()} disabled={searching} aria-label="Run search">
 {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
 </Button>
 </div>
 {results.length > 0 && (
 <div className="scroll-slim max-h-52 overflow-y-auto border-t">
 {results.map((r, i) => (
 <button
 key={i}
 onClick={() => flyToResult(r)}
 className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm hover:bg-accent"
 >
 <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
 <span className="truncate">{r.name}</span>
 </button>
 ))}
 </div>
 )}
 <div className="flex items-center justify-between gap-2 px-3 py-1.5">
 <span className="text-[10px] text-muted-foreground">
 Powered by OSM Nominatim (keyless, fair-use)
 </span>
 <Button
 variant="ghost"
 size="sm"
 className="h-7 gap-1 px-1.5 text-[10px] text-muted-foreground"
 onClick={() => useUI.getState().setDept('coverage')}
 >
 <ShieldCheck className="h-3 w-3" /> Build Status
 </Button>
 </div>
 </div>

 {/* volcano spotlight, one-click fly-to, GDACS auto-on, honest note */}
 <div className="rounded-xl border bg-card/90 shadow-lg backdrop-blur">
 <div className="flex items-center gap-2 px-3 pt-2.5">
 <Mountain className="h-3.5 w-3.5 text-[#dc2626]" aria-hidden />
 <span className="text-xs font-semibold">Volcano spotlight</span>
 <span className="ml-auto text-[10px] text-muted-foreground">monitoring, not prediction</span>
 </div>
 <div className="flex flex-wrap gap-1.5 px-3 py-2.5">
 {VOLCANO_SPOTS.map((v) => (
 <button
 key={v.id}
 onClick={() => {
 mapRef.current?.flyTo({ center: [v.lng, v.lat], zoom: v.zoom })
 if (!overlayEnabled['gdacs'] && !eventsRequestedRef.current) {
 handleToggleOverlay('gdacs', true)
 } else {
 setOverlayEnabled((prev) => ({ ...prev, gdacs: true }))
 }
 toast({
 title: `${v.name}, ${v.region}`,
 description: v.note,
 })
 }}
 className="rounded-full border border-[#dc2626]/30 bg-[#dc2626]/5 px-2.5 py-1 text-[11px] font-medium text-[#dc2626] transition-colors hover:bg-[#dc2626]/15"
 aria-label={`Fly to ${v.name}, ${v.region} volcano`}
 >
 {v.name}
 </button>
 ))}
 </div>
 <div className="border-t px-3 py-1.5 text-[10px] leading-snug text-muted-foreground">
 Red GDACS circles = official volcano alerts for the area. Eruptions cannot be predicted, this is live monitoring.
 </div>
 </div>
 </div>

 {/* CONTROL STACK, top-right */}
 <TooltipProvider delayDuration={200}>
 <div className="absolute right-3 top-3 z-10 flex flex-col items-end gap-1.5">
 <Tooltip>
 <TooltipTrigger asChild>
 <Button
 onClick={() => setPanelOpen(true)}
 className="h-11 gap-2 rounded-xl border bg-card/90 px-3 shadow-md backdrop-blur hover:bg-accent"
 aria-label="Open layers panel"
 aria-haspopup="dialog"
 >
 <Layers className="h-4 w-4 text-primary" />
 <span className="hidden sm:inline">Layers</span>
 <Badge
 className={`px-1.5 py-0 text-[10px] ${liveCount > 0 ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 border border-emerald-600/40' : 'bg-muted text-muted-foreground'}`}
 >
 {liveCount} live
 </Badge>
 </Button>
 </TooltipTrigger>
 <TooltipContent side="left">Layers &amp; live overlays</TooltipContent>
 </Tooltip>

 <Tooltip>
 <TooltipTrigger asChild>
 <Button
 onClick={() => setMeasureMode(!measureMode)}
 variant={measureMode ? 'default' : 'outline'}
 className="h-11 w-11 rounded-xl border bg-card/90 shadow-md backdrop-blur"
 aria-pressed={measureMode}
 aria-label="Toggle measure mode"
 >
 <Ruler className="h-4 w-4" />
 </Button>
 </TooltipTrigger>
 <TooltipContent side="left">Measure distance</TooltipContent>
 </Tooltip>

 <Tooltip>
 <TooltipTrigger asChild>
 <Button
 onClick={toggleFullscreen}
 variant="outline"
 className="h-11 w-11 rounded-xl border bg-card/90 shadow-md backdrop-blur"
 aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
 >
 {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
 </Button>
 </TooltipTrigger>
 <TooltipContent side="left">Fullscreen</TooltipContent>
 </Tooltip>

 {/* phase 11 parity tools: add custom raster layers + print studio */}
 <Button
 onClick={() => setAddLayerOpen(true)}
 variant="outline"
 className="h-11 w-11 rounded-xl border bg-card/90 shadow-md backdrop-blur"
 aria-label="Add layer"
 >
 <Layers2 className="h-4 w-4" />
 </Button>

 {/* V3 Phase 10: collab project pins control (signed-in only) */}
 {session?.user && (
 <AtlasPinsControl
 projects={collabProjects}
 selectedId={atlasPinProjectId}
 onSelect={(id) => {
 setAtlasPinProject(id)
 }}
 pinCount={collabPins.length}
onDropPin={() => { if (atlasPinProjectId) useUI.getState().requestDropPin(atlasPinProjectId) }}
 />
 )}
 <Button
 onClick={() => setPrintOpen(true)}
 variant="outline"
 className="h-11 w-11 rounded-xl border bg-card/90 shadow-md backdrop-blur"
 aria-label="Print studio"
 >
 <Printer className="h-4 w-4" />
 </Button>

 <div className="flex flex-col overflow-hidden rounded-xl border bg-card/90 shadow-md backdrop-blur">
 <Tooltip>
 <TooltipTrigger asChild>
 <Button
 variant="ghost"
 className="h-11 w-11 rounded-none"
 onClick={() => mapRef.current?.zoomIn()}
 aria-label="Zoom in"
 >
 <Plus className="h-4 w-4" />
 </Button>
 </TooltipTrigger>
 <TooltipContent side="left">Zoom in</TooltipContent>
 </Tooltip>
 <Tooltip>
 <TooltipTrigger asChild>
 <Button
 variant="ghost"
 className="h-11 w-11 rounded-none border-t"
 onClick={() => mapRef.current?.zoomOut()}
 aria-label="Zoom out"
 >
 <Minus className="h-4 w-4" />
 </Button>
 </TooltipTrigger>
 <TooltipContent side="left">Zoom out</TooltipContent>
 </Tooltip>
 <Tooltip>
 <TooltipTrigger asChild>
 <Button
 variant="ghost"
 className="h-11 w-11 rounded-none border-t"
 onClick={geolocate}
 aria-label="Zoom to my location"
 >
 <LocateFixed className="h-4 w-4" />
 </Button>
 </TooltipTrigger>
 <TooltipContent side="left">My location</TooltipContent>
 </Tooltip>
 </div>
 </div>
 </TooltipProvider>

 {/* TOP-CENTER chips: measure + basemap errors */}
 <div className="pointer-events-none absolute left-1/2 top-3 z-10 flex w-[min(560px,calc(100vw-1.5rem))] -translate-x-1/2 flex-col items-center gap-2">
 {pendingAnnotation && pendingAnnotation.lng == null && (
 <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-amber-500/50 bg-card/95 px-3 py-2 shadow-lg backdrop-blur">
 <Crosshair className="h-3.5 w-3.5 text-amber-600" />
 <span className="text-xs font-medium">Click the map to drop the pin</span>
 <Button variant="outline" size="sm" className="h-7 px-2 text-[11px]" onClick={clearPendingAnnotation}>
 cancel
 </Button>
 </div>
 )}
 {measureMode && (
 <div className="pointer-events-auto flex items-center gap-2 rounded-xl border bg-card/95 px-3 py-2 shadow-lg backdrop-blur">
 <Ruler className="h-3.5 w-3.5 text-primary" />
 <span className="text-xs font-medium">{measureBadge}</span>
 <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-[11px]" onClick={clearMeasure} aria-label="Clear measurement">
 <Trash2 className="h-3 w-3" /> clear
 </Button>
 <Button variant="outline" size="sm" className="h-7 px-2 text-[11px]" onClick={() => setMeasureMode(false)}>
 done
 </Button>
 </div>
 )}
 {basemapError && (
 <div className="pointer-events-auto flex max-w-full items-center gap-2 rounded-xl border border-destructive/50 bg-card/95 px-3 py-1.5 shadow-lg backdrop-blur">
 <TriangleAlert className="h-3.5 w-3.5 shrink-0 text-destructive" />
 <span className="truncate text-[11px] text-muted-foreground" title={basemapError}>
 basemap tiles failing: {basemapError}
 </span>
 <button
 onClick={() => setBasemapError(null)}
 aria-label="Dismiss basemap error"
 className="rounded p-0.5 hover:bg-accent"
 >
 <X className="h-3 w-3" />
 </button>
 </div>
 )}
 {eventsLoading && (
 <div className="pointer-events-auto flex items-center gap-2 rounded-xl border bg-card/95 px-3 py-1.5 shadow-lg backdrop-blur">
 <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
 <span className="text-[11px] text-muted-foreground">refreshing hazard feed&hellip;</span>
 </div>
 )}
 </div>

 {/* LAYERS PANEL */}
 <AtlasLayerPanel
 open={panelOpen}
 onOpenChange={setPanelOpen}
 basemapId={basemap}
 onSelectBasemap={handleSelectBasemap}
 tileKeys={tileKeys}
 overlayEnabled={overlayEnabled}
 overlayOpacity={overlayOpacity}
 overlayError={overlayError}
 onToggleOverlay={handleToggleOverlay}
 onOpacityChange={handleOpacityChange}
 rain={rainPanel}
 onRainFrameIndex={handleRainFrameIndex}
 onRainPlayPause={handleRainPlayPause}
 onRainRefresh={handleRainRefresh}
 datasets={atlasDatasets}
 onToggleDataset={(id) => useUI.getState().toggleAtlasDataset(id)}
 onRemoveDataset={(id) => useUI.getState().removeAtlasDataset(id)}
 />

 {/* PLACE INTEL: prediction-grade briefing for the last clicked point */}
 <PlaceIntelPanel point={intelPoint} onClose={() => setIntelPoint(null)} />

 {/* V3 Phase 10: collab pin dialogs */}
 {pendingAnnotation && pendingAnnotation.lng != null && pendingAnnotation.lat != null && (
 <PinTitleDialog
 lng={pendingAnnotation.lng}
 lat={pendingAnnotation.lat}
 projectId={pendingAnnotation.projectId}
 projects={collabProjects}
 onCreated={() => {
 clearPendingAnnotation()
 void fetchCollabPins()
 }}
 onCancel={clearPendingAnnotation}
 />
 )}
 {pinThreadOpen && atlasPinProjectId && (
 <PinThreadDialog
 pinId={pinThreadOpen}
 projectId={atlasPinProjectId}
 projects={collabProjects}
 onClose={() => setPinThreadOpen(null)}
 onChanged={() => void fetchCollabPins()}
 />
 )}

 {/* PHASE 11 PARITY TOOLS: custom add-layer + print studio */}
 <AtlasAddLayer map={mapReadyState ? mapRef.current : null} open={addLayerOpen} onOpenChange={setAddLayerOpen} />
 <AtlasPrintStudio map={mapReadyState ? mapRef.current : null} open={printOpen} onOpenChange={setPrintOpen} />
 </div>
 )
}
