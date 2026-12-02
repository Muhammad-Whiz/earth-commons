'use client'

// Earth Time Machine v2, satellite-era time engine + LIVE nowcast + LIVE trains.
//
// 1. TIME ENGINE (real observations, keyless): NASA GIBS daily imagery
// - MODIS Terra true color since 2002-02-24
// - VIIRS SNPP true color since 2015-11-24 (upstream archive FROZEN after
// 2026-04-27, recent dates 404 upstream, surfaced honestly)
// - VIIRS NOAA-20 v2.1 NRT, the LIVE daily mosaic, rolling ~70-day window
// Date slider + day animation (speed control) + era jump chips + two-date
// compare with opacity blend.
// 2. LIVE NOW (real-time, no fake data): animated RainViewer radar frames
// (via the /api/watch/rain server proxy), USGS + GDACS hazard events
// (via /api/watch/events), NASA FIRMS VIIRS fire WMS when the MAP_KEY
// resolves from /api/config/public.
// 3. LIVE TRAINS (real-time, keyless public feeds via /api/timemachine/trains):
// Deutsche Bahn open radar (Central Europe) + Fintraffic Digitraffic
// (Finland), real trains moving right now, with motion trails and click
// popups. Feeds that fail surface verbatim; nothing simulated.
// 4. Historical map scan overlay (MapWarper, user-supplied public-domain ID)
// with strict "original map scan" typology labels.
import {
 useCallback,
 useEffect,
 useRef,
 useState,
 type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Map as MLMap, Popup as MLPopup } from 'maplibre-gl'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Slider } from '@/components/ui/slider'
import { Label } from '@/components/ui/label'
import {
 Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
 Pause,
 Play,
 Layers,
 Info,
 ScanSearch,
 Radio,
 TrainFront,
 Gauge,
 Loader2,
 Plane,
 Tornado,
 History,
 Thermometer,
} from 'lucide-react'
import { GDACS_COLORS } from './atlas-layers'
import type { EventsResponse, HazardItem } from './earth-watch-types'

const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best'
const GIBS_NRT = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/nrt'
const MAPWARPER_ATTR =
 '<a href="https://mapwarper.net" target="_blank" rel="noreferrer">MapWarper</a> (georeferenced public-domain scans)'
const FIRMS_ATTR =
 '<a href="https://firms.modaps.eosdis.nasa.gov/" target="_blank" rel="noreferrer">NASA FIRMS</a> VIIRS active fires (past 24 h)'
const EVENTS_ATTR =
 '<a href="https://earthquake.usgs.gov" target="_blank" rel="noreferrer">USGS</a> + <a href="https://www.gdacs.org" target="_blank" rel="noreferrer">GDACS</a>'
const RAIN_ATTR = '<a href="https://www.rainviewer.com" target="_blank" rel="noreferrer">RainViewer</a>'

const OSM_ATTR =
 '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
const ESRI_ATTR = 'Tiles &copy; Esri: Source: Esri, Maxar, Earthstar Geographics'
const GIBS_ATTR =
 'Imagery courtesy <a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noreferrer">NASA EOSDIS GIBS</a>'
const TRAINS_ATTR = 'VBB Berlin-Brandenburg open radar + Fintraffic Digitraffic (CC-BY-4.0)'
const AIRCRAFT_ATTR = '<a href="https://adsb.lol" target="_blank" rel="noreferrer">adsb.lol</a> community ADS-B network'
const STORMS_ATTR = '<a href="https://www.nhc.noaa.gov" target="_blank" rel="noreferrer">NOAA NHC</a> active tropical cyclones (public domain)'

interface Sensor {
 id: string
 name: string
 layer: string
 /** base for the tile URL, `best` archive snapshot vs `nrt` near-real-time */
 base: string
 matrix: string
 minDate: string
 /** upstream archive end (frozen sensors); null = runs to yesterday */
 maxDate: string | null
 typology: string
 note: string
 live?: boolean
}

const NRT_WINDOW_DAYS = 70

function yesterdayUTC(): string {
 return new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)
}
/** MODIS Terra serves through the GIBS archive endpoint where the newest days
 * fill in over roughly two to three days; yesterday can be partially tiled
 * (black wedges). Three days back is reliably complete upstream. */
function archiveSafeDate(): string {
 return new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10)
}
function nrtMinDate(): string {
 return new Date(Date.now() - NRT_WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10)
}

const SENSORS: Sensor[] = [
 {
 id: 'viirs_noaa20',
 name: 'VIIRS NOAA-20: LIVE daily (last ~70 days)',
 layer: 'VIIRS_NOAA20_CorrectedReflectance_TrueColor_v2.1_NRT',
 base: GIBS_NRT,
 matrix: 'GoogleMapsCompatible_Level9',
 minDate: nrtMinDate(),
 maxDate: null,
 typology: 'SATELLITE OBSERVATION, near-real-time, one day',
 note: 'Default sensor: the 3,060 km swath covers the whole equatorial belt every day, so the daily mosaic is complete. Rolling ~70-day upstream window; yesterday is the newest complete day. For deeper history switch to MODIS Terra.',
 live: true,
 },
 {
 id: 'modis_terra',
 name: 'MODIS Terra, true color (2002 → today)',
 layer: 'MODIS_Terra_CorrectedReflectance_TrueColor',
 base: GIBS,
 matrix: 'GoogleMapsCompatible_Level9',
 minDate: '2002-02-24',
 maxDate: null,
 typology: 'SATELLITE OBSERVATION, original sensor data, one day',
 note: 'The full Terra archive: 24 years of daily Earth observations. The 2,330 km swath leaves real between-orbit gaps near the equator on every single day; they are sensor geometry, not a defect, and incomplete recent days step the view back automatically. For complete daily coverage use VIIRS NOAA-20.',
 },
 {
 id: 'viirs_snpp',
 name: 'VIIRS SNPP, true color (2015 → Apr 2026)',
 layer: 'VIIRS_SNPP_CorrectedReflectance_TrueColor',
 base: GIBS,
 matrix: 'GoogleMapsCompatible_Level9',
 minDate: '2015-11-24',
 maxDate: '2026-04-27',
 typology: 'SATELLITE OBSERVATION, original sensor data, one day',
 note: 'Higher resolution than MODIS. Upstream froze this archive snapshot on 2026-04-27, later dates 404 upstream and are disabled here honestly. For recent days use the NOAA-20 live sensor.',
 },
]

const ERA_CHIPS: { label: string; date: string }[] = [
 { label: '2002', date: '2002-03-01' },
 { label: '2008', date: '2008-05-12' },
 { label: '2012', date: '2012-10-29' },
 { label: '2015', date: '2015-11-24' },
 { label: '2020', date: '2020-06-15' },
 { label: '2024', date: '2024-06-15' },
 { label: 'Latest', date: yesterdayUTC() },
]

const SPEEDS: { label: string; ms: number }[] = [
 { label: 'Slow', ms: 1600 },
 { label: 'Normal', ms: 900 },
 { label: 'Fast', ms: 400 },
]

interface TrainSourceStatus {
 ok: boolean
 count: number
 label: string
 error?: string
}

interface TrainsData {
 type: 'FeatureCollection'
 features: {
 type: 'Feature'
 id: string
 geometry: { type: 'Point'; coordinates: [number, number] }
 properties: {
 feed: 'vbb-radar' | 'digitraffic-fi'
 name: string
 line?: string
 operator?: string
 destination?: string
 speedKmh?: number | null
 updatedAt?: string
 }
 }[]
 sources: { vbbRadar: TrainSourceStatus; digitrafficFi: TrainSourceStatus }
 fetchedAt: number
 coverageNote: string
 error?: string
}

interface AircraftData {
 type: 'FeatureCollection'
 features: {
 type: 'Feature'
 id: string
 geometry: { type: 'Point'; coordinates: [number, number] }
 properties: {
 callsign?: string
 registration?: string
 type?: string
 altitudeFt?: number | null
 groundSpeedKt?: number | null
 trackDeg?: number | null
 }
 }[]
 count: number
 fetchedAt: number
 coverageNote: string
 error?: string
}

interface StormsData {
 type: 'FeatureCollection'
 features: {
 type: 'Feature'
 geometry: { type: 'Point'; coordinates: [number, number] }
 properties: {
 id: string
 name: string
 classification: string
 intensityKt?: number | null
 pressureMb?: number | null
 movementDir?: string | null
 movementSpeedKt?: number | null
 lastUpdate?: string
 prevLat?: number | null
 prevLon?: number | null
 url: string
 }
 }[]
 activeStorms: number
 fetchedAt: number
 coverageNote: string
 error?: string
}

// V3 Phase 11: Open-Meteo Archive API response (/api/watch/archive)
interface ArchiveResponse {
 lat: number
 lon: number
 years: number
 start: string
 end: string
 monthly: { date: string; tempC: number | null; precipMm: number | null }[]
 stats: {
 months: number
 avgTempC: number | null
 avgPrecipMm: number | null
 firstHalfAvgTempC: number | null
 lastHalfAvgTempC: number | null
 tempChangeC: number | null
 firstHalfAvgPrecipMm: number | null
 lastHalfAvgPrecipMm: number | null
 precipChangePct: number | null
 warmestMonth: { date: string; tempC: number } | null
 coldestMonth: { date: string; tempC: number } | null
 wettestMonth: { date: string; precipMm: number } | null
 driestMonth: { date: string; precipMm: number } | null
 }
 note: string
 attribution: string
 fetchedAt: number
}

function clampDate(d: string, min: string, max: string): string {
 return d < min ? min : d > max ? max : d
}
function addDays(iso: string, n: number): string {
 const t = new Date(iso + 'T00:00:00Z').getTime() + n * 86_400_000
 return new Date(t).toISOString().slice(0, 10)
}

function gibsTiles(sensor: Sensor, date: string): string[] {
 // canonical GIBS WMTS REST order: /{Layer}/default/{Time}/{TileMatrixSet}/{z}/{y}/{x}
 // served through /api/tiles/gibs: a pure re-encode proxy (4:4:4 chroma) that
 // removes the black-wedge decode artifact on software rasterizers; data stays
 // NASA GIBS, attribution unchanged, upstream failures surface as tile errors
 return [`/api/tiles/gibs?layer=${sensor.id}&date=${date}&z={z}&x={x}&y={y}`]
}

function escapeHtml(s: string): string {
 return s
 .replace(/&/g, '&amp;')
 .replace(/</g, '&lt;')
 .replace(/>/g, '&gt;')
 .replace(/"/g, '&quot;')
 .replace(/'/g, '&#39;')
}

/** layers that must always render ABOVE the GIBS date layer (checked in order)
 * NOTE: this must mirror the actual init order, train layers are created
 * BEFORE the event layers in the load handler. */
const ABOVE_DATE_IDS = [
 'gibs-compare',
 'mapwarper-scan',
 'rain-frame-0',
 'ov-firms',
 'train-trails',
 'train-dots',
 'ev-quakes-dot',
 'ev-gdacs-volcano',
]

/** maplibre throws when beforeId does not exist, resolve to undefined then */
function anchorIfExists(map: MLMap, id?: string): string | undefined {
 if (id && map.getLayer(id)) return id
 return undefined
}

/** first existing id from a candidate list (or undefined to append on top) */
function firstExistingLayer(map: MLMap, ids: string[]): string | undefined {
 for (const id of ids) if (map.getLayer(id)) return id
 return undefined
}

export function TimeMachineView() {
 const containerRef = useRef<HTMLDivElement | null>(null)
 const mapRef = useRef<MLMap | null>(null)
 const maplibreRef = useRef<typeof import('maplibre-gl') | null>(null)
 const popupRef = useRef<MLPopup | null>(null)
 const prevTrainPos = useRef<Map<string, [number, number]>>(new Map())

 const [sensor, setSensor] = useState<Sensor>(SENSORS[0])
 const [date, setDate] = useState<string>(() => new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10))
 /** honest chip: the view stepped the date back because upstream tiles were incomplete */
 const [dateAutoNote, setDateAutoNote] = useState<string | null>(null)
 const [playing, setPlaying] = useState(false)
 // smoothness engine: two render slots + a preloaded source cache + fade state
 const slotRef = useRef<'a' | 'b'>('a')
 const fadeRafRef = useRef<number | null>(null)
 /** tile-error tracker for the incomplete-day auto-step (one listener at a time) */
 const errCountRef = useRef<{ src: string; n: number; at: number; stepped: boolean } | null>(null)
 const errOffRef = useRef<(() => void) | null>(null)
 const autoStepRef = useRef(0)
 const fadeDoneRef = useRef(true)
 const fadeNewRef = useRef<string | null>(null) // layer fading IN
 const fadeOldRef = useRef<string | null>(null) // layer fading OUT (pending removal)
 const prewarmedRef = useRef<Set<string>>(new Set()) // keys whose tiles are already in the browser cache
 const [buffering, setBuffering] = useState(false)
 const [speedMs, setSpeedMs] = useState(900)
 const [compareDate, setCompareDate] = useState<string | null>(null)
 const [compareOpacity, setCompareOpacity] = useState(0.7)
 const [osmVisible, setOsmVisible] = useState(false)
 const [esriVisible, setEsriVisible] = useState(false)
 const [scanId, setScanId] = useState('')
 const [scanOpacity, setScanOpacity] = useState(0.6)
 const [ready, setReady] = useState(false)

 // LIVE NOW
 const [radarOn, setRadarOn] = useState(false)
 const [radarData, setRadarData] = useState<{ host: string; frames: { time: number; path: string }[] } | null>(null)
 const [radarErr, setRadarErr] = useState<string | null>(null)
 const [radarFrame, setRadarFrame] = useState(0)
 const [eventsOn, setEventsOn] = useState(false)
 const [events, setEvents] = useState<HazardItem[] | null>(null)
 const [eventsErr, setEventsErr] = useState<string | null>(null)
 const [firmsOn, setFirmsOn] = useState(false)
 const [firmsKey, setFirmsKey] = useState<string | null>(null)

 // LIVE TRAINS
 const [trainsOn, setTrainsOn] = useState(false)
 const [trains, setTrains] = useState<TrainsData | null>(null)
 const [trainsErr, setTrainsErr] = useState<string | null>(null)
 const [trainsLoading, setTrainsLoading] = useState(false)

 // LIVE AIRCRAFT
 const [planesOn, setPlanesOn] = useState(false)
 const [planes, setPlanes] = useState<AircraftData | null>(null)
 const [planesErr, setPlanesErr] = useState<string | null>(null)
 const [planesLoading, setPlanesLoading] = useState(false)

 // LIVE STORMS
 const [stormsOn, setStormsOn] = useState(false)
 const [storms, setStorms] = useState<StormsData | null>(null)
 const [stormsErr, setStormsErr] = useState<string | null>(null)

 // PAST CLIMATE (V3 Phase 11): Open-Meteo archive, the real ERA5 record
 const [histLat, setHistLat] = useState('25.5')
 const [histLon, setHistLon] = useState('67.0')
 const [histYears, setHistYears] = useState<'10' | '30' | '50'>('30')
 const [histData, setHistData] = useState<ArchiveResponse | null>(null)
 const [histErr, setHistErr] = useState<string | null>(null)
 const [histLoading, setHistLoading] = useState(false)

 // quake sequence trail (drawn while hazard events are on)
 const [quakeTrailOn, setQuakeTrailOn] = useState(true)

 const sensorMaxDate = sensor.maxDate ?? yesterdayUTC()

 // ---- map init (once) ----
 useEffect(() => {
 let cancelled = false
 async function init() {
 const mod = await import('maplibre-gl')
 const maplibregl = ((mod as unknown as { default?: typeof mod }).default ?? mod) as typeof mod
 maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs')
 if (cancelled || !containerRef.current) return
 maplibreRef.current = maplibregl
 const map = new maplibregl.Map({
 container: containerRef.current,
 style: {
 version: 8,
 glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
 sources: {
 osmref: {
 type: 'raster',
 tiles: ['https://a.tile.openstreetmap.org/{z}/{x}/{y}.png', 'https://b.tile.openstreetmap.org/{z}/{x}/{y}.png'],
 tileSize: 256,
 maxzoom: 19,
 attribution: OSM_ATTR,
 },
 esri: {
 type: 'raster',
 tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
 tileSize: 256,
 maxzoom: 19,
 attribution: ESRI_ATTR,
 },
 },
 layers: [
 { id: 'bg', type: 'background', paint: { 'background-color': '#0b0e14' } },
 // Worldview-style underlay: modern Esri imagery always beneath the daily
 // GIBS layer. Where the sensor mosaic has a gap (or a device fails to
 // composite the tile), the modern reference shows instead of black holes.
 // Same cached source as the toggleable reference layer, no extra requests.
 { id: 'gibs-underlay', type: 'raster', source: 'esri', paint: { 'raster-opacity': 1 } },
 { id: 'esri-layer', type: 'raster', source: 'esri', paint: { 'raster-opacity': 0 } },
 { id: 'osmref-layer', type: 'raster', source: 'osmref', paint: { 'raster-opacity': 0 } },
 ],
 },
 center: [67.0, 25.5],
 zoom: 2.6,
 attributionControl: { compact: true },
 })
 mapRef.current = map
 // debug/testing hook: lets browser automation and QA scripts drive the map
 ;(window as unknown as Record<string, unknown>).__ecTMMap = map
 popupRef.current = new maplibregl.Popup({ className: 'ec-popup', closeButton: true, maxWidth: '280px' })
 // the map container can mount before the flex layout settles (height 0 at
 // init): ResizeObserver repaints whenever its real size arrives/changes
 const ro = new ResizeObserver(() => map.resize())
 ro.observe(containerRef.current)
 map.on('load', () => {
 // trains sources (empty until first poll)
 map.addSource('train-trails', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
 map.addSource('train-dots', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
 map.addLayer({
 id: 'train-trails',
 type: 'line',
 source: 'train-trails',
 layout: { visibility: 'none' },
 paint: {
 'line-color': ['match', ['get', 'feed'], 'vbb-radar', '#e11d48', 'digitraffic-fi', '#0ea5a4', '#888888'],
 'line-width': 1.6,
 'line-opacity': 0.75,
 },
 })
 map.addLayer({
 id: 'train-dots',
 type: 'circle',
 source: 'train-dots',
 layout: { visibility: 'none' },
 paint: {
 'circle-radius': 6,
 'circle-color': ['match', ['get', 'feed'], 'vbb-radar', '#e11d48', 'digitraffic-fi', '#0ea5a4', '#888888'],
 'circle-opacity': 0.95,
 'circle-stroke-width': 1.8,
 'circle-stroke-color': '#111827',
 },
 })
 // events sources (empty until fetched)
 map.addSource('ev-quakes', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
 map.addSource('ev-gdacs', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
 map.addLayer({
 id: 'ev-quakes-dot',
 type: 'circle',
 source: 'ev-quakes',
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
 })
 const gdacsKinds = ['volcano', 'flood', 'cyclone', 'wildfire', 'drought']
 for (const kind of gdacsKinds) {
 map.addLayer({
 id: `ev-gdacs-${kind}`,
 type: 'circle',
 source: 'ev-gdacs',
 filter: ['==', ['get', 'kind'], kind],
 layout: { visibility: 'none' },
 paint: {
 'circle-radius': 7,
 'circle-color': GDACS_COLORS[kind] ?? '#dc2626',
 'circle-opacity': 0.5,
 'circle-stroke-width': 2,
 'circle-stroke-color': GDACS_COLORS[kind] ?? '#dc2626',
 },
 })
 }
 // quake sequence trail (amber dashed polyline through the day's quakes, time-ordered)
 map.addSource('quake-trail', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
 map.addLayer({
 id: 'quake-trail',
 type: 'line',
 source: 'quake-trail',
 layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
 paint: {
 'line-color': '#f59e0b',
 'line-width': 1.5,
 'line-opacity': 0.55,
 'line-dasharray': [2, 2],
 },
 })
 // live aircraft (adsb.lol)
 map.addSource('plane-dots', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
 map.addLayer({
 id: 'plane-dots',
 type: 'circle',
 source: 'plane-dots',
 layout: { visibility: 'none' },
 paint: {
 'circle-radius': 4.5,
 'circle-color': '#14b8a6',
 'circle-opacity': 0.95,
 'circle-stroke-width': 1,
 'circle-stroke-color': '#0f172a',
 },
 })
 // live tropical cyclones (NOAA NHC), motion trail + current position
 map.addSource('storm-trails', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
 map.addSource('storm-dots', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
 map.addLayer({
 id: 'storm-trails',
 type: 'line',
 source: 'storm-trails',
 layout: { visibility: 'none' },
 paint: { 'line-color': '#e11d48', 'line-width': 2.2, 'line-opacity': 0.7 },
 })
 map.addLayer({
 id: 'storm-dots',
 type: 'circle',
 source: 'storm-dots',
 layout: { visibility: 'none' },
 paint: {
 'circle-radius': 8,
 'circle-color': '#e11d48',
 'circle-opacity': 0.85,
 'circle-stroke-width': 2,
 'circle-stroke-color': '#fecdd3',
 },
 })
 setReady(true)
 })

 // train click popup
 map.on('click', 'train-dots', (e) => {
 const f = e.features?.[0]
 if (!f) return
 const p = (f.properties ?? {}) as Record<string, unknown>
 const feed = p.feed === 'vbb-radar' ? 'VBB radar (Berlin-Brandenburg)' : p.feed === 'digitraffic-fi' ? 'Digitraffic (Finland)' : String(p.feed ?? '')
 const speed = typeof p.speedKmh === 'number' && Number.isFinite(p.speedKmh) ? `${Math.round(p.speedKmh)} km/h reported` : null
 const html = `
 <div style="font-weight:600;margin-bottom:2px">${escapeHtml(String(p.name ?? 'Train'))}</div>
 <div style="color:var(--muted-foreground);font-size:11px;line-height:1.5">
 ${escapeHtml(feed)}${p.line ? ` · line ${escapeHtml(String(p.line))}` : ''}<br/>
 ${p.operator ? `${escapeHtml(String(p.operator))}<br/>` : ''}
 ${p.destination ? `to ${escapeHtml(String(p.destination))}<br/>` : ''}
 ${speed ? `${speed}<br/>` : ''}
 LIVE position, moved by the operator's real-time feed.
 </div>`
 popupRef.current?.setLngLat((f.geometry as unknown as { coordinates: [number, number] }).coordinates).setHTML(html).addTo(map)
 })
 map.on('mouseenter', 'train-dots', () => (map.getCanvas().style.cursor = 'pointer'))
 map.on('mouseleave', 'train-dots', () => (map.getCanvas().style.cursor = ''))

 // aircraft click popup
 map.on('click', 'plane-dots', (e) => {
 const f = e.features?.[0]
 if (!f) return
 const p = (f.properties ?? {}) as Record<string, unknown>
 const alt = typeof p.altitudeFt === 'number' && Number.isFinite(p.altitudeFt) ? `${Math.round(p.altitudeFt)} ft` : 'altitude unknown'
 const gs = typeof p.groundSpeedKt === 'number' && Number.isFinite(p.groundSpeedKt) ? `${Math.round(p.groundSpeedKt)} kt ground speed` : null
 const html = `
 <div style="font-weight:600;margin-bottom:2px">${escapeHtml(String(p.callsign ?? p.registration ?? 'Aircraft'))}</div>
 <div style="color:var(--muted-foreground);font-size:11px;line-height:1.5">
 ${p.registration ? `${escapeHtml(String(p.registration))}${p.type ? ` · ${escapeHtml(String(p.type))}` : ''}<br/>` : ''}
 ${alt}<br/>
 ${gs ? `${gs}<br/>` : ''}
 LIVE ADS-B position, adsb.lol community receiver network.
 </div>`
 popupRef.current?.setLngLat((f.geometry as unknown as { coordinates: [number, number] }).coordinates).setHTML(html).addTo(map)
 })
 map.on('mouseenter', 'plane-dots', () => (map.getCanvas().style.cursor = 'pointer'))
 map.on('mouseleave', 'plane-dots', () => (map.getCanvas().style.cursor = ''))

 // storm click popup
 map.on('click', 'storm-dots', (e) => {
 const f = e.features?.[0]
 if (!f) return
 const p = (f.properties ?? {}) as Record<string, unknown>
 const wind = typeof p.intensityKt === 'number' && Number.isFinite(p.intensityKt) ? `${Math.round(p.intensityKt)} kt sustained wind` : 'wind unknown'
 const pres = typeof p.pressureMb === 'number' && Number.isFinite(p.pressureMb) ? `${Math.round(p.pressureMb)} hPa` : null
 const mv = [p.movementDir, p.movementSpeedKt].filter(Boolean).join(' @ ') || 'movement unknown'
 const html = `
 <div style="font-weight:600;margin-bottom:2px">${escapeHtml(String(p.name ?? 'Storm'))} <span style="font-weight:400">(${escapeHtml(String(p.classification ?? ''))})</span></div>
 <div style="color:var(--muted-foreground);font-size:11px;line-height:1.5">
 ${wind}<br/>
 ${pres ? `${pres}<br/>` : ''}
 Moving ${escapeHtml(String(mv))}<br/>
 LIVE NOAA NHC fix${p.lastUpdate ? ` · ${escapeHtml(String(p.lastUpdate))}` : ''}<br/>
 <a href="${escapeHtml(String(p.url ?? 'https://www.nhc.noaa.gov'))}" target="_blank" rel="noreferrer">Public advisory ↗</a>
 </div>`
 popupRef.current?.setLngLat((f.geometry as unknown as { coordinates: [number, number] }).coordinates).setHTML(html).addTo(map)
 })
 map.on('mouseenter', 'storm-dots', () => (map.getCanvas().style.cursor = 'pointer'))
 map.on('mouseleave', 'storm-dots', () => (map.getCanvas().style.cursor = ''))
 }
 init()
 return () => {
 cancelled = true
 mapRef.current?.remove()
 mapRef.current = null
 prevTrainPos.current.clear()
 // ResizeObserver GCs with the map
 }
 }, [])

 /** first existing layer id that must stay above the GIBS date layer */
 const firstOverlayId = useCallback((): string | undefined => {
 const map = mapRef.current
 if (!map) return undefined
 return firstExistingLayer(map, ABOVE_DATE_IDS)
 }, [])

 // deterministic state before every swap: kill the running fade, land it instantly
 const finalizeFade = useCallback((map: MLMap) => {
 if (fadeRafRef.current != null) {
 cancelAnimationFrame(fadeRafRef.current)
 fadeRafRef.current = null
 }
 if (!fadeDoneRef.current) {
 const incoming = fadeNewRef.current
 const outgoing = fadeOldRef.current
 if (incoming && map.getLayer(incoming)) map.setPaintProperty(incoming, 'raster-opacity', 1)
 if (outgoing && map.getLayer(outgoing)) {
 map.removeLayer(outgoing)
 const outSrc = outgoing.replace('gibs-date-slot', 'gibs-date-src')
 if (map.getSource(outSrc)) map.removeSource(outSrc)
 }
 if (incoming) slotRef.current = incoming.endsWith('-a') ? 'a' : 'b'
 fadeNewRef.current = null
 fadeOldRef.current = null
 fadeDoneRef.current = true
 setBuffering(false)
 }
 }, [])

 // ---- primary GIBS date layer: two-slot pre-buffer + crossfade (Worldview technique)
 // The old single-layer version removed and re-added the layer on every day change,
 // which blanked the frame until tiles loaded (the flicker this department shipped with).
 // Now: the incoming day mounts in the OTHER slot with opacity 0, tiles load while the
 // current day stays fully visible, then a rAF crossfade swaps them and the old slot is
 // torn down. A small cache of preloaded sources keeps scrubbing instant.
 useEffect(() => {
 const map = mapRef.current
 if (!map || !ready) return
 finalizeFade(map)
 const day = clampDate(date, sensor.minDate, sensorMaxDate)
 const key = `${sensor.id}|${day}`
 const above = firstOverlayId()

 const swapSlots = () => {
 slotRef.current = slotRef.current === 'a' ? 'b' : 'a'
 }

 const fadeAndSwap = (newLayerId: string, oldLayerId: string | null, instant: boolean) => {
 fadeNewRef.current = newLayerId
 fadeOldRef.current = oldLayerId
 if (instant || !oldLayerId || !map.getLayer(oldLayerId)) {
 if (oldLayerId && map.getLayer(oldLayerId)) map.setPaintProperty(oldLayerId, 'raster-opacity', 0)
 map.setPaintProperty(newLayerId, 'raster-opacity', 1)
 if (oldLayerId && map.getLayer(oldLayerId)) {
 map.removeLayer(oldLayerId)
 const oldSrc = oldLayerId.replace('gibs-date-slot', 'gibs-date-src')
 if (map.getSource(oldSrc)) map.removeSource(oldSrc)
 }
 swapSlots()
 fadeNewRef.current = null
 fadeOldRef.current = null
 fadeDoneRef.current = true
 setBuffering(false)
 return
 }
 const t0 = performance.now()
 const D = 250
 const step = (t: number) => {
 const p = Math.min(1, (t - t0) / D)
 const e = p * p * (3 - 2 * p) // smoothstep
 if (map.getLayer(newLayerId)) map.setPaintProperty(newLayerId, 'raster-opacity', e)
 if (oldLayerId && map.getLayer(oldLayerId)) map.setPaintProperty(oldLayerId, 'raster-opacity', 1 - e)
 if (p < 1) {
 fadeRafRef.current = requestAnimationFrame(step)
 } else {
 fadeRafRef.current = null
 if (oldLayerId && map.getLayer(oldLayerId)) {
 map.removeLayer(oldLayerId)
 const oldSrc = oldLayerId.replace('gibs-date-slot', 'gibs-date-src')
 if (map.getSource(oldSrc)) map.removeSource(oldSrc)
 }
 swapSlots()
 fadeNewRef.current = null
 fadeOldRef.current = null
 fadeDoneRef.current = true
 setBuffering(false)
 }
 }
 fadeRafRef.current = requestAnimationFrame(step)
 }

 const mountDay = (slot: 'a' | 'b', opacity: number) => {
 const srcId = `gibs-date-src-${slot}`
 const layerId = `gibs-date-slot-${slot}`
 if (map.getLayer(layerId)) map.removeLayer(layerId)
 if (map.getSource(srcId)) map.removeSource(srcId)
 errOffRef.current?.()
 errOffRef.current = null
 map.addSource(srcId, {
 type: 'raster',
 tiles: gibsTiles(sensor, day),
 tileSize: 256,
 maxzoom: 9,
 attribution: GIBS_ATTR,
 })
 // incomplete-day detector: recent archive days can be partially tiled
 // (black wedges upstream). Count source tile errors; too many, too fast
 // -> step the date back one day automatically, honestly noted. Bounded:
 // never steps below minDate + 7 days and at most 4 times in a row.
 errCountRef.current = { src: srcId, n: 0, at: 0, stepped: false }
 const onTileErr = (e: { sourceId?: string; error?: { name?: string; message?: string } | Error }) => {
 const s = errCountRef.current
 if (!s || e.sourceId !== s.src || s.stepped) return
 s.n += 1
 if (s.n === 1) s.at = Date.now()
 if (s.n >= 4 && Date.now() - s.at < 3000) {
 s.stepped = true
 const min = new Date(sensor.minDate + 'T00:00:00Z').getTime()
 const prev = new Date(day + 'T00:00:00Z').getTime()
 if (prev - 86_400_000 >= min + 7 * 86_400_000 && autoStepRef.current < 4) {
 autoStepRef.current += 1
 setDateAutoNote(
 `${day} is not fully tiled upstream yet, stepped back to ${addDays(day, -1)}`
 )
 setDate(addDays(day, -1))
 }
 }
 }
 map.on('error', onTileErr)
 errOffRef.current = () => map.off('error', onTileErr)
 map.addLayer({ id: layerId, type: 'raster', source: srcId, paint: { 'raster-opacity': opacity } }, anchorIfExists(map, above))
 return { srcId, layerId }
 }

 const oldLayerId = `gibs-date-slot-${slotRef.current}`
 const hadOld = map.getLayer(oldLayerId)

 // prewarmed keys (seen before): tiles are in the browser HTTP cache, fade without waiting
 const target = slotRef.current === 'a' ? 'b' : 'a'
 const tSrc = `gibs-date-src-${target}`
 const tLayer = `gibs-date-slot-${target}`
 if (map.getLayer(tLayer)) map.removeLayer(tLayer)
 if (map.getSource(tSrc)) map.removeSource(tSrc)
 const { srcId } = mountDay(target, 0)
 const prewarmed = prewarmedRef.current.has(key)

 if (prewarmed) {
 prewarmedRef.current.delete(key)
 fadeAndSwap(tLayer, hadOld ? oldLayerId : null, !hadOld)
 return
 }

 fadeDoneRef.current = false
 setBuffering(true)

 let settled = false
 const finish = () => {
 if (settled) return
 settled = true
 map.off('sourcedata', onSourceData)
 prewarmedRef.current.add(key)
 // keep the set bounded: scrubbing through a year adds ~365 keys, cap at 90
 while (prewarmedRef.current.size > 90) {
 const firstKey = prewarmedRef.current.values().next().value as string
 prewarmedRef.current.delete(firstKey)
 }
 fadeAndSwap(tLayer, hadOld ? oldLayerId : null, !hadOld)
 }
 const onSourceData = (e: { sourceId?: string; isSourceLoaded?: boolean }) => {
 if (e.sourceId === srcId && e.isSourceLoaded) finish()
 }
 map.on('sourcedata', onSourceData)
 // hard timeout: never keep the previous frame hostage to a stuck tile
 const timeout = setTimeout(finish, 8000)
 return () => {
 map.off('sourcedata', onSourceData)
 clearTimeout(timeout)
 }
 }, [ready, sensor, date, sensorMaxDate, firstOverlayId, finalizeFade])

 // cleanup fades + cached sources when leaving the department
 useEffect(() => {
 return () => {
 if (fadeRafRef.current != null) cancelAnimationFrame(fadeRafRef.current)
 fadeNewRef.current = null
 fadeOldRef.current = null
 prewarmedRef.current.clear()
 errOffRef.current?.()
 errOffRef.current = null
 }
 }, [])

 // ---- compare layer (second date, opacity blend) ----
 useEffect(() => {
 const map = mapRef.current
 if (!map || !ready) return
 const id = 'gibs-compare'
 if (map.getLayer(id)) map.removeLayer(id)
 if (map.getSource(id)) map.removeSource(id)
 if (!compareDate) return
 map.addSource(id, {
 type: 'raster',
 tiles: gibsTiles(sensor, clampDate(compareDate, sensor.minDate, sensorMaxDate)),
 tileSize: 256,
 maxzoom: 9,
 attribution: GIBS_ATTR,
 })
 map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': compareOpacity } }, 'modern-esri')
 }, [ready, sensor, compareDate, sensorMaxDate])

 useEffect(() => {
 const map = mapRef.current
 if (!map || !ready) return
 if (map.getLayer('gibs-compare')) map.setPaintProperty('gibs-compare', 'raster-opacity', compareOpacity)
 }, [compareOpacity, ready])

 // ---- modern reference toggles ----
 useEffect(() => {
 const map = mapRef.current
 if (!map || !ready) return
 map.setPaintProperty('osmref-layer', 'raster-opacity', osmVisible ? 0.75 : 0)
 map.setPaintProperty('esri-layer', 'raster-opacity', esriVisible ? 0.9 : 0)
 }, [osmVisible, esriVisible, ready])

 // ---- mapwarper scan overlay ----
 useEffect(() => {
 const map = mapRef.current
 if (!map || !ready) return
 const id = 'mapwarper-scan'
 if (map.getLayer(id)) map.removeLayer(id)
 if (map.getSource(id)) map.removeSource(id)
 if (!scanId.trim() || !/^\d+$/.test(scanId.trim())) return
 map.addSource(id, {
 type: 'raster',
 tiles: [`https://mapwarper.net/maps/tile/${scanId.trim()}/{z}/{x}/{y}.png`],
 tileSize: 256,
 maxzoom: 19,
 attribution: MAPWARPER_ATTR,
 })
 map.addLayer(
 { id, type: 'raster', source: id, paint: { 'raster-opacity': scanOpacity } },
 anchorIfExists(map, firstExistingLayer(map, ['rain-frame-0', 'ov-firms', 'ev-quakes-dot'])),
 )
 }, [ready, scanId])

 useEffect(() => {
 const map = mapRef.current
 if (!map || !ready) return
 if (map.getLayer('mapwarper-scan')) map.setPaintProperty('mapwarper-scan', 'raster-opacity', scanOpacity)
 }, [scanOpacity, ready])

 // ---- animation (speed-aware) ----
 useEffect(() => {
 if (!playing) return
 const t = setInterval(() => {
 // buffer-aware playback: if the previous day fade has not finished, hold the
 // current frame instead of stacking unloaded days (no more blank flashes)
 if (!fadeDoneRef.current) return
 setDate((d) => {
 const next = addDays(clampDate(d, sensor.minDate, sensorMaxDate), 1)
 return next > sensorMaxDate ? sensor.minDate : next
 })
 }, speedMs)
 return () => clearInterval(t)
 }, [playing, speedMs, sensor, sensorMaxDate])

 const switchSensor = useCallback((s: Sensor) => {
 setSensor(s)
 setDate((d) => clampDate(d, s.minDate, s.maxDate ?? yesterdayUTC()))
 setCompareDate((c) => (c ? clampDate(c, s.minDate, s.maxDate ?? yesterdayUTC()) : c))
 }, [])

/** manual one-day step, reuses the same clamping and honest auto-note reset
 * as the observation-date input so every date change goes through one path */
 const stepDay = useCallback(
 (n: number) => {
 setDate((d) => clampDate(addDays(d, n), sensor.minDate, sensorMaxDate))
 setDateAutoNote(null)
 autoStepRef.current = 0
 },
 [sensor.minDate, sensorMaxDate],
 )

 // keyboard playback on the view container: Space toggles playback, left/right
 // arrows step the observation date one day. Inputs, textareas, selects and
 // contentEditable targets keep native typing/stepping, and a focused button
 // keeps its own Space activation (no double toggle).
 const handleViewKeyDown = useCallback(
 (e: ReactKeyboardEvent<HTMLDivElement>) => {
 const el = e.target as HTMLElement | null
 const tag = el?.tagName ?? ''
 if (el && (el.isContentEditable || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT')) return
 if (e.key === ' ') {
 if (tag === 'BUTTON') return
 e.preventDefault()
 setPlaying((p) => !p)
 } else if (e.key === 'ArrowLeft') {
 e.preventDefault()
 stepDay(-1)
 } else if (e.key === 'ArrowRight') {
 e.preventDefault()
 stepDay(1)
 }
 },
 [stepDay],
 )

 const jumpEra = useCallback(
 (eraDate: string) => {
 const target = SENSORS.find((s) => eraDate >= s.minDate && eraDate <= (s.maxDate ?? yesterdayUTC()))
 if (target) {
 setSensor(target)
 setDate(clampDate(eraDate, target.minDate, target.maxDate ?? yesterdayUTC()))
 } else {
 // date outside every sensor window -> nearest lower sensor (MODIS covers 2002→today)
 setSensor(SENSORS[0])
 setDate(clampDate(eraDate, SENSORS[0].minDate, yesterdayUTC()))
 }
 },
 [],
 )

 // ------------------------------------------------------------------
 // LIVE NOW, radar
 // ------------------------------------------------------------------
 useEffect(() => {
 if (!radarOn) {
 setRadarData(null)
 setRadarErr(null)
 return
 }
 let cancelled = false
 async function load() {
 try {
 const c = mapRef.current?.getCenter()
 const res = await fetch(`/api/watch/rain?lat=${(c?.lat ?? 25).toFixed(2)}&lon=${(c?.lng ?? 67).toFixed(2)}`)
 if (!res.ok) throw new Error(`/api/watch/rain HTTP ${res.status}`)
 const d = (await res.json()) as {
 radar?: { host: string; past?: { time: number; path: string }[]; nowcast?: { time: number; path: string }[] } | null
 radarError?: string
 }
 if (cancelled) return
 if (!d.radar?.host) throw new Error(d.radarError ?? 'RainViewer unavailable')
 const frames = [...(d.radar.past ?? []), ...(d.radar.nowcast ?? [])]
 if (frames.length === 0) throw new Error('RainViewer returned no frames')
 setRadarData({ host: d.radar.host, frames })
 setRadarFrame(Math.max(0, (d.radar.past?.length ?? 1) - 1)) // latest observed frame
 setRadarErr(null)
 } catch (e) {
 if (!cancelled) {
 setRadarData(null)
 setRadarErr(e instanceof Error ? e.message : String(e))
 console.warn('radar:', e instanceof Error ? e.message : e)
 }
 }
 }
 load()
 const t = setInterval(load, 10 * 60 * 1000)
 return () => {
 cancelled = true
 clearInterval(t)
 }
 }, [radarOn])

 // radar frames: rebuild all frame layers when data changes (raster tiles are
 // not mutable in maplibre, remove + re-add anchored below events/trains)
 useEffect(() => {
 const map = mapRef.current
 if (!map || !ready || !radarData) return
 const above = firstExistingLayer(map, ['ov-firms', 'ev-quakes-dot', 'ev-gdacs-volcano', 'train-trails', 'train-dots'])
 for (let i = 0; i < 64; i++) {
 const id = `rain-frame-${i}`
 const srcId = `${id}-src`
 if (map.getLayer(id)) map.removeLayer(id)
 if (map.getSource(srcId)) map.removeSource(srcId)
 }
 for (let i = 0; i < radarData.frames.length; i++) {
 const id = `rain-frame-${i}`
 const srcId = `${id}-src`
 const tiles = [`${radarData.host}${radarData.frames[i].path}/256/{z}/{x}/{y}/2/1_1.png`]
 map.addSource(srcId, { type: 'raster', tiles, tileSize: 256, maxzoom: 7, attribution: RAIN_ATTR })
 map.addLayer({ id, type: 'raster', source: srcId, paint: { 'raster-opacity': 0 } }, anchorIfExists(map, above))
 }
 }, [ready, radarData])

 // radar animation loop
 useEffect(() => {
 const map = mapRef.current
 if (!map || !ready) return
 if (!radarOn || !radarData) return
 const n = radarData.frames.length
 let idx = radarFrame
 let raf: number | null = null
 const fadeTo = (from: number, to: number) => {
 if (raf != null) cancelAnimationFrame(raf)
 const t0 = performance.now()
 const D = 300
 const step = (t: number) => {
 const p = Math.min(1, (t - t0) / D)
 const e = p * p * (3 - 2 * p)
 for (let j = 0; j < n; j++) {
 const id = `rain-frame-${j}`
 if (!map.getLayer(id)) continue
 if (j === from) map.setPaintProperty(id, 'raster-opacity', 0.55 * (1 - e))
 else if (j === to) map.setPaintProperty(id, 'raster-opacity', 0.55 * e)
 else map.setPaintProperty(id, 'raster-opacity', 0)
 }
 if (p < 1) raf = requestAnimationFrame(step)
 else raf = null
 }
 raf = requestAnimationFrame(step)
 }
 for (let j = 0; j < n; j++) {
 const id = `rain-frame-${j}`
 if (map.getLayer(id)) map.setPaintProperty(id, 'raster-opacity', j === idx ? 0.55 : 0)
 }
 const t = setInterval(() => {
 const from = idx
 idx = (idx + 1) % n
 setRadarFrame(idx)
 fadeTo(from, idx)
 }, 800)
 return () => {
 clearInterval(t)
 for (let j = 0; j < n; j++) {
 const id = `rain-frame-${j}`
 if (map.getLayer(id)) map.setPaintProperty(id, 'raster-opacity', 0)
 }
 }
 }, [ready, radarOn, radarData])

 // ------------------------------------------------------------------
 // LIVE NOW: FIRMS key + fires overlay
 // ------------------------------------------------------------------
 useEffect(() => {
 let cancelled = false
 fetch('/api/config/public')
 .then((r) => r.json())
 .then((d: { firmsMapKey?: string | null }) => {
 if (!cancelled && typeof d.firmsMapKey === 'string' && d.firmsMapKey.trim()) setFirmsKey(d.firmsMapKey.trim())
 })
 .catch(() => {})
 return () => {
 cancelled = true
 }
 }, [])

 useEffect(() => {
 const map = mapRef.current
 if (!map || !ready) return
 const id = 'ov-firms'
 if (map.getLayer(id)) map.removeLayer(id)
 if (map.getSource(id)) map.removeSource(id)
 if (!firmsOn || !firmsKey) return
 // FIRMS NRT WMS always serves the latest 24h, no TIME parameter needed
 map.addSource(id, {
 type: 'raster',
 tiles: [
 `https://firms.modaps.eosdis.nasa.gov/mapserver/wms/fires/${encodeURIComponent(firmsKey)}?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=VIIRS_SNPP_NRT_24h%2CVIIRS_NOAA20_NRT_24h&STYLES=&FORMAT=image%2Fpng&TRANSPARENT=true&SRS=EPSG%3A3857&WIDTH=256&HEIGHT=256&BBOX={bbox-epsg-3857}`,
 ],
 tileSize: 256,
 attribution: FIRMS_ATTR,
 })
 map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': 0.85 } }, anchorIfExists(map, 'ev-quakes-dot'))
 }, [ready, firmsOn, firmsKey])

 // ------------------------------------------------------------------
 // LIVE NOW, hazard events (USGS + GDACS via /api/watch/events)
 // ------------------------------------------------------------------
 useEffect(() => {
 if (!eventsOn) {
 setEvents(null)
 setEventsErr(null)
 return
 }
 let cancelled = false
 async function load() {
 try {
 const res = await fetch('/api/watch/events')
 if (!res.ok) throw new Error(`/api/watch/events HTTP ${res.status}`)
 const d = (await res.json()) as EventsResponse
 if (cancelled) return
 setEvents(d.items ?? [])
 setEventsErr(d.sourceErrors?.length ? d.sourceErrors.join(' | ') : null)
 } catch (e) {
 if (!cancelled) {
 setEvents([])
 setEventsErr(e instanceof Error ? e.message : String(e))
 }
 }
 }
 load()
 const t = setInterval(load, 5 * 60 * 1000)
 return () => {
 cancelled = true
 clearInterval(t)
 }
 }, [eventsOn])

 // plot events when fetched or toggled
 useEffect(() => {
 const map = mapRef.current
 if (!map || !ready) return
 const quakes = (events ?? []).filter((h) => h.kind === 'earthquake')
 const gdacs = (events ?? []).filter((h) => h.kind !== 'earthquake')
 const qFc: GeoJSON.FeatureCollection = {
 type: 'FeatureCollection',
 features: quakes.map((h) => ({
 type: 'Feature',
 id: h.id,
 geometry: { type: 'Point', coordinates: [h.lon, h.lat] },
 properties: { magnitude: h.magnitude ?? 2.5, title: h.title, url: h.url },
 })),
 }
 const gFc: GeoJSON.FeatureCollection = {
 type: 'FeatureCollection',
 features: gdacs.map((h) => ({
 type: 'Feature',
 id: h.id,
 geometry: { type: 'Point', coordinates: [h.lon, h.lat] },
 properties: { kind: h.kind, title: h.title, alertLevel: h.alertLevel ?? '' },
 })),
 }
 ;(map.getSource('ev-quakes') as { setData: (d: GeoJSON.FeatureCollection) => void } | undefined)?.setData(qFc)
 ;(map.getSource('ev-gdacs') as { setData: (d: GeoJSON.FeatureCollection) => void } | undefined)?.setData(gFc)
 for (const id of ['ev-quakes-dot', ...['volcano', 'flood', 'cyclone', 'wildfire', 'drought'].map((k) => `ev-gdacs-${k}`)]) {
 if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', eventsOn && events ? 'visible' : 'none')
 }
 }, [ready, events, eventsOn])

 // ------------------------------------------------------------------
 // LIVE TRAINS, poll /api/timemachine/trains with the current bbox
 // ------------------------------------------------------------------
 const pollTrains = useCallback(async () => {
 const map = mapRef.current
 if (!map) return
 if (map.getZoom() < 4) {
 setTrainsErr('Zoom in to at least z4 to query live trains (feeds are regional, not global).')
 return
 }
 const b = map.getBounds()
 const bbox = `${b.getWest().toFixed(2)},${b.getSouth().toFixed(2)},${b.getEast().toFixed(2)},${b.getNorth().toFixed(2)}`
 setTrainsLoading(true)
 try {
 const res = await fetch(`/api/timemachine/trains?bbox=${encodeURIComponent(bbox)}`)
 const d = (await res.json()) as TrainsData & { error?: string }
 if (!res.ok) throw new Error(d.error ?? `HTTP ${res.status}`)
 setTrains(d)
 setTrainsErr(null)
 } catch (e) {
 setTrainsErr(e instanceof Error ? e.message : String(e))
 } finally {
 setTrainsLoading(false)
 }
 }, [])

 useEffect(() => {
 const map = mapRef.current
 if (!map || !ready) return
 const vis = trainsOn ? 'visible' : 'none'
 for (const id of ['train-trails', 'train-dots']) {
 if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis)
 }
 if (!trainsOn) {
 // clear + reset trail memory so a re-enable starts clean
 prevTrainPos.current.clear()
 ;(map.getSource('train-dots') as { setData: (d: GeoJSON.FeatureCollection) => void } | undefined)?.setData({
 type: 'FeatureCollection',
 features: [],
 })
 ;(map.getSource('train-trails') as { setData: (d: GeoJSON.FeatureCollection) => void } | undefined)?.setData({
 type: 'FeatureCollection',
 features: [],
 })
 setTrains(null)
 setTrainsErr(null)
 return
 }
 pollTrains()
 const t = setInterval(pollTrains, 6000)
 return () => clearInterval(t)
 }, [ready, trainsOn, pollTrains])

 // render trains + trails when data arrives
 useEffect(() => {
 const map = mapRef.current
 if (!map || !ready || !trains) return
 const prev = prevTrainPos.current
 const trails: GeoJSON.Feature[] = []
 const dots: GeoJSON.Feature[] = []
 for (const f of trains.features) {
 const [lon, lat] = f.geometry.coordinates
 dots.push({
 type: 'Feature',
 id: f.id,
 geometry: { type: 'Point', coordinates: [lon, lat] },
 properties: { ...f.properties },
 })
 const before = prev.get(f.id)
 if (before && (Math.abs(before[0] - lon) > 0.0001 || Math.abs(before[1] - lat) > 0.0001)) {
 trails.push({
 type: 'Feature',
 properties: { feed: f.properties.feed },
 geometry: { type: 'LineString', coordinates: [before, [lon, lat]] },
 })
 }
 prev.set(f.id, [lon, lat])
 }
 // keep the memory bounded
 if (prev.size > 4000) prev.clear()
 ;(map.getSource('train-dots') as { setData: (d: GeoJSON.FeatureCollection) => void } | undefined)?.setData({
 type: 'FeatureCollection',
 features: dots,
 })
 ;(map.getSource('train-trails') as { setData: (d: GeoJSON.FeatureCollection) => void } | undefined)?.setData({
 type: 'FeatureCollection',
 features: trails,
 })
 }, [ready, trains])

 // ------------------------------------------------------------------
 // LIVE AIRCRAFT, poll /api/watch/aircraft with the current map center
 // ------------------------------------------------------------------
 const pollPlanes = useCallback(async () => {
 const map = mapRef.current
 if (!map) return
 const c = map.getCenter()
 const zoom = map.getZoom()
 const dist = zoom < 3 ? 250 : zoom < 5 ? 150 : 80
 setPlanesLoading(true)
 try {
 const res = await fetch(`/api/watch/aircraft?lat=${c.lat.toFixed(3)}&lon=${c.lng.toFixed(3)}&dist=${dist}`)
 const d = (await res.json()) as AircraftData & { error?: string }
 setPlanes(d) // adsb.lol errors ride in-body (honest empty set)
 setPlanesErr(d.error ?? null)
 } catch (e) {
 setPlanesErr(e instanceof Error ? e.message : String(e))
 } finally {
 setPlanesLoading(false)
 }
 }, [])

 useEffect(() => {
 const map = mapRef.current
 if (!map || !ready) return
 const vis = planesOn ? 'visible' : 'none'
 if (map.getLayer('plane-dots')) map.setLayoutProperty('plane-dots', 'visibility', vis)
 if (!planesOn) {
 ;(map.getSource('plane-dots') as { setData: (d: GeoJSON.FeatureCollection) => void } | undefined)?.setData({ type: 'FeatureCollection', features: [] })
 setPlanes(null)
 setPlanesErr(null)
 return
 }
 pollPlanes()
 const t = setInterval(pollPlanes, 8000)
 return () => clearInterval(t)
 }, [ready, planesOn, pollPlanes])

 // plot planes when data arrives
 useEffect(() => {
 const map = mapRef.current
 if (!map || !ready || !planes) return
 const fc: GeoJSON.FeatureCollection = {
 type: 'FeatureCollection',
 features: planes.features.map((f) => ({
 type: 'Feature' as const,
 id: f.id,
 geometry: f.geometry,
 properties: { ...f.properties },
 })),
 }
 ;(map.getSource('plane-dots') as { setData: (d: GeoJSON.FeatureCollection) => void } | undefined)?.setData(fc)
 }, [ready, planes])

 // ------------------------------------------------------------------
 // LIVE STORMS, poll /api/watch/storms (NOAA NHC), draw position + motion trail
 // ------------------------------------------------------------------
 useEffect(() => {
 const map = mapRef.current
 if (!map || !ready) return
 const vis = stormsOn ? 'visible' : 'none'
 for (const id of ['storm-dots', 'storm-trails']) {
 if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', vis)
 }
 if (!stormsOn) {
 for (const src of ['storm-dots', 'storm-trails']) {
 ;(map.getSource(src) as { setData: (d: GeoJSON.FeatureCollection) => void } | undefined)?.setData({ type: 'FeatureCollection', features: [] })
 }
 setStorms(null)
 setStormsErr(null)
 return
 }
 let cancelled = false
 async function load() {
 try {
 const res = await fetch('/api/watch/storms')
 const d = (await res.json()) as StormsData & { error?: string }
 if (cancelled) return
 setStorms(d)
 setStormsErr(d.error ?? null)
 } catch (e) {
 if (!cancelled) setStormsErr(e instanceof Error ? e.message : String(e))
 }
 }
 load()
 const t = setInterval(load, 5 * 60 * 1000)
 return () => {
 cancelled = true
 clearInterval(t)
 }
 }, [ready, stormsOn])

 // V3 Phase 11: load the historical ERA5 record on demand
 const loadHistory = useCallback(async () => {
 setHistLoading(true)
 setHistErr(null)
 try {
 const la = Number(histLat)
 const lo = Number(histLon)
 if (!Number.isFinite(la) || la < -90 || la > 90) throw new Error(`Invalid latitude "${histLat}" (need -90..90)`)
 if (!Number.isFinite(lo) || lo < -180 || lo > 180) throw new Error(`Invalid longitude "${histLon}" (need -180..180)`)
 const res = await fetch(`/api/watch/archive?lat=${la}&lon=${lo}&years=${histYears}`)
 const d = (await res.json().catch(() => null)) as (ArchiveResponse & { error?: string }) | null
 if (!res.ok || !d) throw new Error(d?.error ?? `/api/watch/archive HTTP ${res.status}`)
 setHistData(d)
 } catch (e) {
 setHistData(null)
 setHistErr(e instanceof Error ? e.message : String(e))
 } finally {
 setHistLoading(false)
 }
 }, [histLat, histLon, histYears])

 // plot storms + motion trails when data arrives
 useEffect(() => {
 const map = mapRef.current
 if (!map || !ready || !storms) return
 const dots: GeoJSON.Feature[] = []
 const trails: GeoJSON.Feature[] = []
 for (const f of storms.features) {
 dots.push({
 type: 'Feature',
 geometry: f.geometry,
 properties: { ...f.properties },
 })
 const prevLat = f.properties.prevLat
 const prevLon = f.properties.prevLon
 if (typeof prevLat === 'number' && typeof prevLon === 'number' && Number.isFinite(prevLat) && Number.isFinite(prevLon)) {
 const [lon, lat] = f.geometry.coordinates
 if (Math.abs(prevLon - lon) > 0.001 || Math.abs(prevLat - lat) > 0.001) {
 trails.push({
 type: 'Feature',
 properties: { id: f.properties.id },
 geometry: { type: 'LineString', coordinates: [[prevLon, prevLat], [lon, lat]] },
 })
 }
 }
 }
 ;(map.getSource('storm-dots') as { setData: (d: GeoJSON.FeatureCollection) => void } | undefined)?.setData({ type: 'FeatureCollection', features: dots })
 ;(map.getSource('storm-trails') as { setData: (d: GeoJSON.FeatureCollection) => void } | undefined)?.setData({ type: 'FeatureCollection', features: trails })
 }, [ready, storms])

 // quake sequence trail, connect the day's quakes in time order
 useEffect(() => {
 const map = mapRef.current
 if (!map || !ready) return
 const show = eventsOn && quakeTrailOn && !!events && events.some((h) => h.kind === 'earthquake')
 if (map.getLayer('quake-trail')) map.setLayoutProperty('quake-trail', 'visibility', show ? 'visible' : 'none')
 if (!show) return
 const quakes = (events ?? [])
 .filter((h) => h.kind === 'earthquake')
 .sort((a, b) => (a.time ?? 0) - (b.time ?? 0))
 const fc: GeoJSON.FeatureCollection = {
 type: 'FeatureCollection',
 features:
 quakes.length >= 2
 ? [
 {
 type: 'Feature',
 properties: {},
 geometry: { type: 'LineString', coordinates: quakes.map((h) => [h.lon, h.lat]) },
 },
 ]
 : [],
 }
 ;(map.getSource('quake-trail') as { setData: (d: GeoJSON.FeatureCollection) => void } | undefined)?.setData(fc)
 }, [ready, events, eventsOn, quakeTrailOn])

 // ------------------------------------------------------------------
 const liveStatus = (s?: TrainSourceStatus) =>
 s ? (s.ok ? `${s.count} live` : s.error ? `failed, ${s.error}` : 'not fetched') : 'not fetched'

 const trainsTotal = trains?.features.length ?? 0

 return (
 <div
 className="flex-1 flex flex-col min-h-0 px-2 sm:px-4 pb-4 gap-3 lg:flex-row"
 onKeyDown={handleViewKeyDown}
 >
 <div className="flex-1 min-h-0 relative rounded-lg overflow-hidden border bg-muted">
 <div className="absolute inset-0">
 {/* NOTE: inline style on purpose, maplibre-gl.css sets `.maplibregl-map { position: relative }`
 unlayered, which beats Tailwind's layered `absolute` utility */}
 <div
 ref={containerRef}
 style={{ position: 'absolute', inset: 0 }}
 role="application"
 aria-label="Interactive Earth time machine, satellite era imagery with live layers"
 />
 </div>
 {!ready && (
 <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
 Loading Time Machine…
 </div>
 )}
 {(radarOn || eventsOn || firmsOn || trainsOn || planesOn || stormsOn) && (
 <div className="absolute top-2 left-2 flex items-center gap-1.5 rounded-md bg-background/85 border px-2 py-1 text-[11px] font-medium shadow-sm backdrop-blur">
 <span className="relative flex h-2 w-2">
 <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-70" />
 <span className="relative inline-flex rounded-full h-2 w-2 bg-red-600" />
 </span>
 LIVE
 {radarOn && radarData ? <span className="text-muted-foreground">· radar frame {radarFrame + 1}/{radarData.frames.length}</span> : null}
 {eventsOn && events ? <span className="text-muted-foreground">· {events.length} events</span> : null}
 {trainsOn ? <span className="text-muted-foreground">· {trainsLoading ? <Loader2 className="inline h-3 w-3 animate-spin" /> : `${trainsTotal} trains`}</span> : null}
 {planesOn ? <span className="text-muted-foreground">· {planesLoading ? <Loader2 className="inline h-3 w-3 animate-spin" /> : `${planes?.count ?? 0} aircraft`}</span> : null}
 {stormsOn ? <span className="text-muted-foreground">· {storms?.activeStorms ?? 0} storms</span> : null}
 </div>
 )}
 </div>

 <aside className="w-full lg:w-80 shrink-0 space-y-3 overflow-y-auto scroll-slim">
 <Card>
 <CardHeader className="pb-1">
 <CardTitle className="text-sm flex items-center gap-2">
 <Layers className="h-4 w-4 text-primary" /> Satellite era, daily imagery
 </CardTitle>
 </CardHeader>
 <CardContent className="space-y-3">
 <div className="space-y-1.5">
 {SENSORS.map((s) => (
 <button
 key={s.id}
 onClick={() => switchSensor(s)}
 className={`w-full text-left text-xs border rounded-md px-2 py-1.5 hover:bg-accent transition-colors flex items-center justify-between gap-2 ${
 sensor.id === s.id ? 'bg-accent border-primary/50' : ''
 }`}
 >
 <span>{s.name}</span>
 {s.live && (
 <Badge className="shrink-0" variant="destructive" title="near-real-time upstream feed">
 LIVE
 </Badge>
 )}
 </button>
 ))}
 </div>
 <div className="flex flex-wrap gap-1">
 {ERA_CHIPS.map((chip) => (
 <Button key={chip.label} size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={() => jumpEra(chip.date)}>
 {chip.label}
 </Button>
 ))}
 </div>
 <div className="space-y-1">
 <Label className="text-xs">Observation date</Label>
 {dateAutoNote && (
 <button
 type="button"
 onClick={() => {
 setDateAutoNote(null)
 autoStepRef.current = 0
 }}
 className="flex w-full items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-left text-[11px] leading-snug text-amber-700 dark:text-amber-400"
 title="Dismiss"
 >
 <span>{dateAutoNote}</span>
 <span aria-hidden className="shrink-0 font-medium">dismiss</span>
 </button>
 )}
 <Input
 type="date"
 value={date}
 min={sensor.minDate}
 max={sensorMaxDate}
 onChange={(e) => {
 setDate(clampDate(e.target.value, sensor.minDate, sensorMaxDate))
 setDateAutoNote(null)
 autoStepRef.current = 0
 }}
 />
 <input
 type="range"
 className="w-full accent-primary"
 value={new Date(date + 'T00:00:00Z').getTime()}
 min={new Date(sensor.minDate + 'T00:00:00Z').getTime()}
 max={new Date(sensorMaxDate + 'T00:00:00Z').getTime()}
 step={86_400_000}
 onChange={(e) => setDate(new Date(Number(e.target.value)).toISOString().slice(0, 10))}
 />
 <div className="flex items-center gap-2 flex-wrap">
 {buffering && (
 <Badge variant="outline" className="h-6 gap-1 text-[10px]">
 <Loader2 className="h-3 w-3 animate-spin" /> buffering next day
 </Badge>
 )}
 <Button size="sm" variant="outline" onClick={() => setPlaying((p) => !p)}>
 {playing ? <Pause className="h-3.5 w-3.5 mr-1" /> : <Play className="h-3.5 w-3.5 mr-1" />}
 {playing ? 'Pause' : 'Animate days'}
 </Button>
 <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
 <Gauge className="h-3 w-3" />
 {SPEEDS.map((s) => (
 <button
 key={s.ms}
 onClick={() => setSpeedMs(s.ms)}
 className={`px-1.5 py-0.5 rounded border text-[10px] ${speedMs === s.ms ? 'bg-accent border-primary/50' : 'hover:bg-accent/60'}`}
 >
 {s.label}
 </button>
 ))}
 {/* honest label, the actual interval the animation timer uses per day */}
 <span
 className="text-[10px] font-mono"
 aria-label={`Playback speed, one day per ${(speedMs / 1000).toFixed(1)} seconds`}
 >
 1 day / {(speedMs / 1000).toFixed(1)} s
 </span>
 </span>
 <span className="text-xs text-muted-foreground font-mono">{date}</span>
 </div>
 <p className="text-[10px] text-muted-foreground">Space = play/pause, arrows = step day</p>
 </div>
 <div className="space-y-1">
 <Label className="text-xs flex items-center gap-1">
 <ScanSearch className="h-3 w-3" /> Compare with a second date (opacity blend)
 </Label>
 {compareDate === null ? (
 <Button size="sm" variant="outline" onClick={() => setCompareDate(addDays(date, -365))}>
 Enable compare (1 year earlier)
 </Button>
 ) : (
 <div className="space-y-1.5">
 <Input
 type="date"
 value={compareDate}
 min={sensor.minDate}
 max={sensorMaxDate}
 onChange={(e) => setCompareDate(clampDate(e.target.value, sensor.minDate, sensorMaxDate))}
 />
 <Slider
 value={[compareOpacity]}
 min={0}
 max={1}
 step={0.05}
 onValueChange={(v) => setCompareOpacity(v[0])}
 />
 <Button size="sm" variant="ghost" onClick={() => setCompareDate(null)}>
 Disable compare
 </Button>
 </div>
 )}
 </div>
 <div className="flex items-center justify-between">
 <span className="text-xs text-muted-foreground">Modern reference (Esri satellite)</span>
 <Button size="sm" variant={esriVisible ? 'default' : 'outline'} onClick={() => setEsriVisible((v) => !v)}>
 {esriVisible ? 'Visible' : 'Hidden'}
 </Button>
 </div>
 <div className="flex items-center justify-between">
 <span className="text-xs text-muted-foreground">Modern reference (OSM)</span>
 <Button size="sm" variant={osmVisible ? 'default' : 'outline'} onClick={() => setOsmVisible((v) => !v)}>
 {osmVisible ? 'Visible' : 'Hidden'}
 </Button>
 </div>
 </CardContent>
 </Card>

 {/* V3 PHASE 11: PAST CLIMATE, the real ERA5 instrument-era record */}
 <Card className="border-amber-900/40">
 <CardHeader className="pb-1">
 <CardTitle className="text-sm flex items-center gap-2">
 <History className="h-4 w-4 text-amber-500" /> Past climate, recorded history
 </CardTitle>
 </CardHeader>
 <CardContent className="space-y-2.5 text-xs">
 <p className="text-[10px] text-muted-foreground">
 Open-Meteo Archive API (ERA5 / ERA5-Land reanalysis): what the weather actually was at a point, month by month, back to 5-50 years. This is the measured record, unlike the satellite imagery above which is a separate observation stream.
 </p>
 <div className="flex items-end gap-1.5">
 <div className="space-y-0.5">
 <Label className="text-[10px] text-muted-foreground">lat</Label>
 <Input className="h-7 w-20 text-xs" value={histLat} onChange={(e) => setHistLat(e.target.value)} aria-label="Historical record latitude" />
 </div>
 <div className="space-y-0.5">
 <Label className="text-[10px] text-muted-foreground">lon</Label>
 <Input className="h-7 w-20 text-xs" value={histLon} onChange={(e) => setHistLon(e.target.value)} aria-label="Historical record longitude" />
 </div>
 <div className="space-y-0.5">
 <Label className="text-[10px] text-muted-foreground">window</Label>
 <Select value={histYears} onValueChange={(v) => setHistYears(v as '10' | '30' | '50')}>
 <SelectTrigger className="h-7 w-16 text-xs" aria-label="Archive window length">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="10">10 yr</SelectItem>
 <SelectItem value="30">30 yr</SelectItem>
 <SelectItem value="50">50 yr</SelectItem>
 </SelectContent>
 </Select>
 </div>
 <Button
 size="sm"
 variant="outline"
 className="h-7 gap-1"
 onClick={() => {
 const c = mapRef.current?.getCenter()
 if (c) {
 setHistLat(c.lat.toFixed(2))
 setHistLon(c.lng.toFixed(2))
 }
 }}
 aria-label="Use the current map view coordinates"
 >
 <ScanSearch className="h-3 w-3" /> view
 </Button>
 <Button size="sm" className="h-7 gap-1" onClick={() => void loadHistory()} disabled={histLoading} aria-label="Load the historical climate record">
 {histLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Thermometer className="h-3 w-3" />} load
 </Button>
 </div>
 {histErr && <p className="text-[11px] text-amber-600 break-words">{histErr}</p>}
 {histData && histData.stats.months > 0 && (() => {
 const temps = histData.monthly.map((m) => m.tempC).filter((v): v is number => v !== null)
 const prec = histData.monthly.map((m) => m.precipMm ?? 0)
 const tMin = Math.min(...temps)
 const tMax = Math.max(...temps)
 const pMax = Math.max(...prec, 1)
 const W = 300
 const H = 54
 const tPts = temps.map((v, i) => `${(i / Math.max(1, temps.length - 1)) * W},${H - ((v - tMin) / (tMax - tMin || 1)) * (H - 4) - 2}`).join(' ')
 const barW = W / Math.max(1, prec.length)
 const pPath = prec.map((v, i) => `M${(i * barW + barW / 2).toFixed(2)},${H} L${(i * barW + barW / 2).toFixed(2)},${(H - (v / pMax) * (H - 4)).toFixed(2)}`).join(' ')
 const s = histData.stats
 const sign = (v: number | null) => (v === null ? '' : v >= 0 ? '+' : '')
 return (
 <div className="space-y-2">
 <div>
 <div className="flex items-center justify-between">
 <span className="text-[10px] text-muted-foreground">Monthly mean temperature (C)</span>
 <span className="text-[10px] text-muted-foreground">{tMin} to {tMax}</span>
 </div>
 <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-12 mt-0.5" preserveAspectRatio="none" role="img" aria-label="Monthly mean temperature series">
 <polyline points={tPts} fill="none" stroke="#f97316" strokeWidth="1.6" />
 </svg>
 </div>
 <div>
 <div className="flex items-center justify-between">
 <span className="text-[10px] text-muted-foreground">Monthly precipitation (mm)</span>
 <span className="text-[10px] text-muted-foreground">max {pMax.toFixed(0)}</span>
 </div>
 <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-12 mt-0.5" preserveAspectRatio="none" role="img" aria-label="Monthly precipitation series">
 <path d={pPath} stroke="#0ea5e9" strokeWidth="0.8" fill="none" />
 </svg>
 </div>
 <div className="rounded-md border bg-muted/40 px-2 py-1.5 space-y-0.5 text-[10px]">
 <div>{s.months} months, {histData.start.slice(0, 7)} to {histData.end.slice(0, 7)} · avg {s.avgTempC ?? 'n/a'} C, {s.avgPrecipMm ?? 'n/a'} mm/month</div>
 <div>
 First half vs second half: {sign(s.tempChangeC)}{s.tempChangeC ?? 'n/a'} C temperature, {sign(s.precipChangePct)}{s.precipChangePct ?? 'n/a'}% precipitation
 </div>
 <div>
 Warmest {s.warmestMonth ? `${s.warmestMonth.date.slice(0, 7)} (${s.warmestMonth.tempC} C)` : 'n/a'} · coldest {s.coldestMonth ? `${s.coldestMonth.date.slice(0, 7)} (${s.coldestMonth.tempC} C)` : 'n/a'} · wettest {s.wettestMonth ? `${s.wettestMonth.date.slice(0, 7)} (${s.wettestMonth.precipMm} mm)` : 'n/a'}
 </div>
 </div>
 <p className="text-[10px] text-muted-foreground">{histData.note}</p>
 <p className="text-[10px] text-muted-foreground">Fetched {new Date(histData.fetchedAt).toLocaleTimeString()} · {histData.attribution}</p>
 </div>
 )
 })()}
 </CardContent>
 </Card>

 <Card className="border-red-900/40">
 <CardHeader className="pb-1">
 <CardTitle className="text-sm flex items-center gap-2">
 <Radio className="h-4 w-4 text-red-500" /> LIVE NOW, real-time Earth
 <span className="relative flex h-2 w-2 ml-auto">
 <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-70" />
 <span className="relative inline-flex rounded-full h-2 w-2 bg-red-600" />
 </span>
 </CardTitle>
 </CardHeader>
 <CardContent className="space-y-2.5 text-xs">
 <div className="flex items-center justify-between">
 <div>
 <div className="font-medium">Rain radar (animated)</div>
 <div className="text-[10px] text-muted-foreground">RainViewer past frames + nowcast, animating</div>
 </div>
 <Button size="sm" variant={radarOn ? 'default' : 'outline'} onClick={() => setRadarOn((v) => !v)}>
 {radarOn ? 'On' : 'Off'}
 </Button>
 </div>
 {radarOn && radarErr && <p className="text-[10px] text-amber-600">Radar failed: {radarErr}</p>}
 {radarOn && !radarData && !radarErr && <p className="text-[10px] text-amber-600">Radar frames loading…</p>}
 <div className="flex items-center justify-between">
 <div>
 <div className="font-medium">Hazard events</div>
 <div className="text-[10px] text-muted-foreground">USGS earthquakes + GDACS alerts, 5-min refresh</div>
 </div>
 <Button size="sm" variant={eventsOn ? 'default' : 'outline'} onClick={() => setEventsOn((v) => !v)}>
 {eventsOn ? 'On' : 'Off'}
 </Button>
 </div>
 {eventsOn && eventsErr && <p className="text-[10px] text-amber-600">Partial: {eventsErr}</p>}
 {eventsOn && (
 <div className="flex items-center justify-between rounded-md border border-amber-900/40 bg-amber-950/10 px-2 py-1.5">
 <div>
 <div className="font-medium">Quake sequence trail</div>
 <div className="text-[10px] text-muted-foreground">Dashed amber line through today's quakes in time order</div>
 </div>
 <Button size="sm" variant={quakeTrailOn ? 'default' : 'outline'} onClick={() => setQuakeTrailOn((v) => !v)}>
 {quakeTrailOn ? 'On' : 'Off'}
 </Button>
 </div>
 )}
 <div className="flex items-center justify-between">
 <div>
 <div className="font-medium">Active fires (FIRMS VIIRS)</div>
 <div className="text-[10px] text-muted-foreground">
 {firmsKey ? 'Past-24h hotspots, NASA FIRMS WMS (key resolved)' : 'Needs NASA FIRMS MAP_KEY, not resolved'}
 </div>
 </div>
 <Button size="sm" variant={firmsOn && firmsKey ? 'default' : 'outline'} disabled={!firmsKey} onClick={() => setFirmsOn((v) => !v)}>
 {firmsOn && firmsKey ? 'On' : 'Off'}
 </Button>
 </div>
 <div className="flex items-center justify-between">
 <div>
 <div className="font-medium flex items-center gap-1"><Plane className="h-3 w-3" /> Live aircraft</div>
 <div className="text-[10px] text-muted-foreground">adsb.lol ADS-B · 8 s refresh · radius follows zoom</div>
 </div>
 <Button size="sm" variant={planesOn ? 'default' : 'outline'} onClick={() => setPlanesOn((v) => !v)}>
 {planesOn ? 'On' : 'Off'}
 </Button>
 </div>
 {planesOn && (
 <div className="rounded-md border bg-muted/40 px-2 py-1.5 space-y-0.5 text-[10px] text-muted-foreground">
 <div>{planesLoading ? 'Polling…' : `${planes?.count ?? 0} aircraft in view`}</div>
 {planesErr && <div className="text-amber-600">{planesErr}</div>}
 <div>{planes?.coverageNote ?? 'Real ADS-B, coverage follows community receivers. Empty sky is honest, never simulated.'}</div>
 </div>
 )}
 <div className="flex items-center justify-between">
 <div>
 <div className="font-medium flex items-center gap-1"><Tornado className="h-3 w-3" /> Tropical cyclones</div>
 <div className="text-[10px] text-muted-foreground">NOAA NHC live fixes · motion trail · 5-min refresh</div>
 </div>
 <Button size="sm" variant={stormsOn ? 'default' : 'outline'} onClick={() => setStormsOn((v) => !v)}>
 {stormsOn ? 'On' : 'Off'}
 </Button>
 </div>
 {stormsOn && (
 <div className="rounded-md border bg-muted/40 px-2 py-1.5 space-y-0.5 text-[10px] text-muted-foreground">
 <div>{`${storms?.activeStorms ?? 0} active storm(s) worldwide right now`}</div>
 {stormsErr && <div className="text-amber-600">{stormsErr}</div>}
 <div>{storms?.coverageNote ?? 'No active storms means exactly that, nothing is simulated.'}</div>
 </div>
 )}
 <p className="text-[10px] text-muted-foreground">
 Every LIVE layer is a real upstream feed. If a feed fails, its error is shown verbatim, nothing is simulated.
 </p>
 </CardContent>
 </Card>

 <Card className="border-rose-900/40">
 <CardHeader className="pb-1">
 <CardTitle className="text-sm flex items-center gap-2">
 <TrainFront className="h-4 w-4 text-rose-500" /> Live trains, moving right now
 </CardTitle>
 </CardHeader>
 <CardContent className="space-y-2.5 text-xs">
 <div className="flex items-center justify-between">
 <div>
 <div className="font-medium">Show live trains</div>
 <div className="text-[10px] text-muted-foreground">
 VBB radar (Berlin-Brandenburg) + Fintraffic Digitraffic (Finland) · 6 s refresh
 </div>
 </div>
 <Button size="sm" variant={trainsOn ? 'default' : 'outline'} onClick={() => setTrainsOn((v) => !v)}>
 {trainsOn ? 'On' : 'Off'}
 </Button>
 </div>
 {trainsOn && (
 <div className="rounded-md border bg-muted/40 px-2 py-1.5 space-y-0.5 text-[10px] text-muted-foreground">
 <div>
 <span className="text-rose-500 font-medium">●</span> VBB radar (Berlin-Brandenburg): {liveStatus(trains?.sources.vbbRadar)}
 </div>
 <div>
 <span className="text-teal-500 font-medium">●</span> Digitraffic (Finland): {liveStatus(trains?.sources.digitrafficFi)}
 </div>
 <div>Updated: {trains ? new Date(trains.fetchedAt).toLocaleTimeString() : ':'}</div>
 {trainsErr && <div className="text-amber-600">{trainsErr}</div>}
 <div className="pt-0.5">Click a train dot for its live identity, line and speed. Short colored trails show the last movement segment.</div>
 </div>
 )}
 <p className="text-[10px] text-muted-foreground">{(trains?.coverageNote ?? 'Feeds are regional: Central Europe + Finland. Nothing is simulated, if a feed is down the status says so.')}</p>
 </CardContent>
 </Card>

 <Card className="border-primary/40">
 <CardHeader className="pb-1">
 <CardTitle className="text-sm flex items-center gap-2">
 <Info className="h-4 w-4 text-primary" /> Layer typology (strict)
 </CardTitle>
 </CardHeader>
 <CardContent className="space-y-2 text-xs text-muted-foreground">
 <p>
 <Badge variant="default" className="mr-1">SATELLITE OBSERVATION</Badge>
 {sensor.typology}, {sensor.note}
 </p>
 <p>
 <Badge variant="secondary" className="mr-1">ORIGINAL MAP SCAN</Badge>
 Georeferenced scans of public-domain historical maps (below) are shown as scanned
 originals, they carry their era&rsquo;s errors, edges and politics. Nothing here is
 presented as a modern reconstruction.
 </p>
 <p>
 <Badge variant="outline" className="mr-1">LIVE FEEDS</Badge>
 Radar, hazard events, fire hotspots, aircraft, tropical cyclones and train positions are real-time
 upstream data with per-source status. Attribution: {EVENTS_ATTR} · {RAIN_ATTR} · {FIRMS_ATTR} · {TRAINS_ATTR} · {AIRCRAFT_ATTR} · {STORMS_ATTR}.
 </p>
 </CardContent>
 </Card>

 <Card>
 <CardHeader className="pb-1">
 <CardTitle className="text-sm">Historical map scan overlay (advanced)</CardTitle>
 </CardHeader>
 <CardContent className="space-y-2 text-xs text-muted-foreground">
 <p>
 Browse the public-domain collections (e.g. mapwarper.net, community-georeferenced
 scans of the David Rumsey collection), pick a map, paste its numeric ID. Its
 georeferenced tiles overlay here with strict &ldquo;original map scan&rdquo; labelling.
 </p>
 <Input
 placeholder="MapWarper map ID, e.g. 21153"
 value={scanId}
 onChange={(e) => setScanId(e.target.value.replace(/[^\d]/g, ''))}
 />
 {scanId && (
 <Slider
 value={[scanOpacity]}
 min={0}
 max={1}
 step={0.05}
 onValueChange={(v) => setScanOpacity(v[0])}
 />
 )}
 <p className="text-[10px]">
 Verify the scan&rsquo;s licence before reuse, most Rumsey scans are public domain,
 but each map must be checked individually.
 </p>
 </CardContent>
 </Card>
 </aside>
 </div>
 )
}
