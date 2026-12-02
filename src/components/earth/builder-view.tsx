'use client'

import 'maplibre-gl/dist/maplibre-gl.css'
import type { StyleSpecification } from 'maplibre-gl'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import * as turf from '@turf/turf'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ShareLinkButton } from '@/components/earth/share-button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Slider } from '@/components/ui/slider'
import { Separator } from '@/components/ui/separator'
import {
 Hammer, CircleDot, Undo2, X, Search, MapPin, Download, Save,
 TriangleAlert, Trash2, FolderOpen, RefreshCw, ShieldAlert, Copy,
} from 'lucide-react'
import { useUI } from '@/lib/store'
import { toast } from '@/hooks/use-toast'

// ---------- types ----------

type LngLat = [number, number]

interface SiteRow {
 id: string
 name: string
 ring: string
 areaKm2: number
 perimeterKm: number
 bufferKm: number
 weights: string
 projectId: string | null
 updatedAt: string
}

interface ProjectRow {
 id: string
 title: string
 kind: string
}

type WeightKey = 'settlement_access' | 'population_reach' | 'area_capacity' | 'compactness'

const WEIGHT_LABELS: Record<WeightKey, string> = {
 settlement_access: 'Settlement access',
 population_reach: 'Population reach',
 area_capacity: 'Area capacity',
 compactness: 'Shape compactness',
}

const DEFAULT_WEIGHTS: Record<WeightKey, number> = {
 settlement_access: 3,
 population_reach: 3,
 area_capacity: 2,
 compactness: 2,
}

const REVIEW_BANNER = [
 '============================================================',
 ' REQUIRES PROFESSIONAL ENGINEERING REVIEW',
 '============================================================',
 'Earth Builder outputs are transparent, screening-level MCDA',
 'indicators computed from coarse Natural Earth 1:110m geometry',
 'and settlement data. They are NOT suitability certifications,',
 'engineering decisions, land-use approvals or hazard',
 'assessments. Terrain, geotechnics, land tenure, environmental',
 'constraints and local regulations are NOT included.',
 '============================================================',
].join('\n')

// ---------- map type ----------

type MapLike = {
 remove: () => void
 on: (ev: string, fn: (e: unknown) => void) => void
 getLayer: (id: string) => unknown
 getSource: (id: string) => { setData: (d: unknown) => void } | undefined
 getCanvas: () => { style: { cursor: string } }
 flyTo: (opts: { center: [number, number]; zoom?: number }) => void
 fitBounds: (
 b: [[number, number], [number, number]],
 opts?: { padding?: number; maxZoom?: number; duration?: number }
 ) => void
 addControl: (c: unknown, position?: string) => void
 doubleClickZoom: { disable: () => void; enable: () => void }
}

function buildStyle(): StyleSpecification {
 return {
 version: 8 as const,
 glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
 sources: {
 osm: {
 type: 'raster' as const,
 tiles: ['https://a.tile.openstreetmap.org/{z}/{x}/{y}.png'],
 tileSize: 256,
 maxzoom: 19,
 attribution:
 '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
 },
 builder: { type: 'geojson' as const, data: turf.featureCollection([]) },
 },
 layers: [
 { id: 'bg-osm', type: 'raster' as const, source: 'osm' },
 {
 id: 'buffer-fill',
 type: 'fill' as const,
 source: 'builder',
 filter: ['==', ['get', 'kind'], 'buffer'],
 paint: { 'fill-color': '#b4632c', 'fill-opacity': 0.08 },
 },
 {
 id: 'buffer-line',
 type: 'line' as const,
 source: 'builder',
 filter: ['==', ['get', 'kind'], 'buffer'],
 paint: { 'line-color': '#b4632c', 'line-width': 2, 'line-dasharray': [2, 2] },
 },
 {
 id: 'zone-fill',
 type: 'fill' as const,
 source: 'builder',
 filter: ['==', ['get', 'kind'], 'zone'],
 paint: { 'fill-color': '#3f7d4e', 'fill-opacity': 0.18 },
 },
 {
 id: 'zone-outline',
 type: 'line' as const,
 source: 'builder',
 filter: ['==', ['get', 'kind'], 'zone'],
 paint: { 'line-color': '#2f5e3c', 'line-width': 2.5 },
 },
 {
 id: 'draft-fill',
 type: 'fill' as const,
 source: 'builder',
 filter: ['==', ['get', 'kind'], 'draft'],
 paint: { 'fill-color': '#c2410c', 'fill-opacity': 0.10 },
 },
 {
 id: 'draft-line',
 type: 'line' as const,
 source: 'builder',
 filter: ['==', ['get', 'kind'], 'draft'],
 paint: { 'line-color': '#c2410c', 'line-width': 2 },
 },
 {
 id: 'vertex-dot',
 type: 'circle' as const,
 source: 'builder',
 filter: ['==', ['get', 'kind'], 'vertex'],
 paint: {
 'circle-radius': 5,
 'circle-color': '#c2410c',
 'circle-stroke-width': 2,
 'circle-stroke-color': '#ffffff',
 },
 },
 {
 id: 'centroid-dot',
 type: 'circle' as const,
 source: 'builder',
 filter: ['==', ['get', 'kind'], 'centroid'],
 paint: {
 'circle-radius': 6,
 'circle-color': '#2f5e3c',
 'circle-stroke-width': 2,
 'circle-stroke-color': '#ffffff',
 },
 },
 ],
 }
}

// ---------- MCDA ----------

interface FactorResult {
 key: WeightKey
 raw: string
 formula: string
 score: number
 weight: number
 contribution: number
}

interface McdaResult {
 factors: FactorResult[]
 suitability: number | null
 nearestCity: string
 nearestCityKm: number
 popInBuffer: number
 areaKm2: number
 perimeterKm: number
 compactness: number
 country: string | null
 continent: string | null
 bufferAreaKm2: number
}

function computeMcda(
 ring: LngLat[],
 bufferKm: number,
 weights: Record<WeightKey, number>,
 places: GeoJSON.FeatureCollection<GeoJSON.Point> | null,
 countries: GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon> | null
): McdaResult | null {
 if (ring.length < 3) return null
 const closed = [...ring, ring[0]]
 const poly = turf.polygon([closed])
 const areaKm2 = turf.area(poly) / 1e6
 const perimeterKm = turf.length(poly, { units: 'kilometers' })
 const compactness = perimeterKm > 0 ? (4 * Math.PI * areaKm2) / (perimeterKm * perimeterKm) : 0
 const centroid = turf.pointOnFeature(poly)

 let country: string | null = null
 let continent: string | null = null
 if (countries) {
 for (const f of countries.features) {
 if (turf.booleanPointInPolygon(centroid, f)) {
 country = (f.properties?.ADMIN as string) ?? null
 continent = (f.properties?.CONTINENT as string) ?? null
 break
 }
 }
 }

 let nearestCity = ':'
 let nearestCityKm = 0
 let popInBuffer = 0
 if (places && places.features.length > 0) {
 const np = turf.nearestPoint(centroid, places)
 nearestCity = (np.properties?.NAME as string) ?? ':'
 nearestCityKm = np.properties?.distanceKM ?? turf.distance(centroid, np)
 for (const f of places.features) {
 const d = turf.distance(centroid, f)
 if (d <= bufferKm) {
 const pop = Number(f.properties?.POP_MAX ?? 0)
 if (!Number.isNaN(pop)) popInBuffer += pop
 }
 }
 }

 const bufferAreaKm2 = bufferKm > 0 ? Math.PI * bufferKm * bufferKm : 0

 const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
 const sAccess = clamp01(1 - nearestCityKm / 1000)
 const sPop = clamp01(Math.log10(1 + popInBuffer) / 7.5)
 const sArea = clamp01(Math.log10(1 + areaKm2) / 3.5)
 const sCompact = clamp01(compactness)

 const factors: FactorResult[] = [
 {
 key: 'settlement_access',
 raw: `${nearestCityKm.toFixed(0)} km to ${nearestCity}`,
 formula: 's = max(0, 1 − d/1000)',
 score: sAccess,
 weight: weights.settlement_access,
 contribution: 0,
 },
 {
 key: 'population_reach',
 raw: `${popInBuffer.toLocaleString('en-US')} people within ${bufferKm} km (POP_MAX sum)`,
 formula: 's = min(log10(1+N)/7.5, 1)',
 score: sPop,
 weight: weights.population_reach,
 contribution: 0,
 },
 {
 key: 'area_capacity',
 raw: `${areaKm2.toFixed(1)} km² site area`,
 formula: 's = min(log10(1+A)/3.5, 1)',
 score: sArea,
 weight: weights.area_capacity,
 contribution: 0,
 },
 {
 key: 'compactness',
 raw: `4πA/P² = ${compactness.toFixed(3)}`,
 formula: 's = min(4πA/P², 1)',
 score: sCompact,
 weight: weights.compactness,
 contribution: 0,
 },
 ]

 const wSum = factors.reduce((a, f) => a + f.weight, 0)
 if (wSum > 0) {
 for (const f of factors) f.contribution = (f.weight * f.score) / wSum
 }
 const suitability = wSum > 0 ? factors.reduce((a, f) => a + f.contribution, 0) * 100 : null

 return {
 factors,
 suitability,
 nearestCity,
 nearestCityKm,
 popInBuffer,
 areaKm2,
 perimeterKm,
 compactness,
 country,
 continent,
 bufferAreaKm2,
 }
}

// ---------- component ----------

export function BuilderView() {
 const { status } = useSession()
 const setAuthOpen = useUI((s) => s.setAuthOpen)

 const containerRef = useRef<HTMLDivElement | null>(null)
 const mapRef = useRef<MapLike | null>(null)
 const placesRef = useRef<GeoJSON.FeatureCollection<GeoJSON.Point> | null>(null)
 const countriesRef = useRef<GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon> | null>(null)

 const [mapReady, setMapReady] = useState(false)
 const [mode, setMode] = useState<'idle' | 'sketch'>('idle')
 const [draft, setDraft] = useState<LngLat[]>([])
 const [zone, setZone] = useState<LngLat[] | null>(null)
 const [bufferKm, setBufferKm] = useState(10)
 const [showBuffer, setShowBuffer] = useState(true)
 const [weights, setWeights] = useState<Record<WeightKey, number>>({ ...DEFAULT_WEIGHTS })
 const [siteName, setSiteName] = useState('')
 const [currentSiteId, setCurrentSiteId] = useState<string | null>(null)
 const [sites, setSites] = useState<SiteRow[]>([])
 const [sitesMsg, setSitesMsg] = useState<string | null>(null)
 const [projects, setProjects] = useState<ProjectRow[]>([])
 const [searchQ, setSearchQ] = useState('')
 const [searchResults, setSearchResults] = useState<{ name: string; lat: number; lon: number }[] | null>(null)
 const [searching, setSearching] = useState(false)

 // load reference data once
 useEffect(() => {
 fetch('/data/ne_110m_populated_places.geojson')
 .then((r) => r.json())
 .then((d) => (placesRef.current = d))
 .catch(() => (placesRef.current = null))
 fetch('/data/ne_110m_countries.geojson')
 .then((r) => r.json())
 .then((d) => (countriesRef.current = d))
 .catch(() => (countriesRef.current = null))
 }, [])

 // init map once
 useEffect(() => {
 let cancelled = false
 let map: MapLike | null = null
 ;(async () => {
 const mod = await import('maplibre-gl')
 const maplibregl = ((mod as unknown as { default?: typeof mod }).default ?? mod) as typeof mod
 maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs')
 if (cancelled || !containerRef.current) return
 map = new maplibregl.Map({
 container: containerRef.current,
 style: buildStyle(),
 center: [67.0, 25.5],
 zoom: 2.4,
 attributionControl: { compact: true },
 }) as unknown as MapLike
 mapRef.current = map
 map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
 map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left')
 map.on('load', () => setMapReady(true))
 map.on('click', (e: unknown) => {
 const ev = e as { lngLat: { lng: number; lat: number } }
 if (useUI.getState().activeDept !== 'builder') return
 setDraft((d) => {
 if (modeRef.current !== 'sketch') return d
 if (d.length >= 300) return d
 const p: LngLat = [
 Math.round(ev.lngLat.lng * 1e6) / 1e6,
 Math.round(ev.lngLat.lat * 1e6) / 1e6,
 ]
 return [...d, p]
 })
 })
 map.on('dblclick', () => {
 if (modeRef.current === 'sketch') finishRef.current()
 })
 })()
 return () => {
 cancelled = true
 if (map) map.remove()
 mapRef.current = null
 }
 }, [])

 // mode refs for stable map handlers
 const modeRef = useRef(mode)
 modeRef.current = mode
 const draftRef = useRef(draft)
 draftRef.current = draft

 const finishSketch = useCallback(() => {
 const d = draftRef.current
 if (d.length < 3) return
 setZone(d)
 setDraft([])
 setMode('idle')
 const map = mapRef.current
 if (map) map.doubleClickZoom.enable()
 }, [])
 const finishRef = useRef(finishSketch)
 finishRef.current = finishSketch

 const startSketch = () => {
 setMode('sketch')
 setZone(null)
 setCurrentSiteId(null)
 const map = mapRef.current
 if (map) {
 map.doubleClickZoom.disable()
 map.getCanvas().style.cursor = 'crosshair'
 }
 }
 const cancelSketch = () => {
 setDraft([])
 setMode('idle')
 const map = mapRef.current
 if (map) {
 map.doubleClickZoom.enable()
 map.getCanvas().style.cursor = ''
 }
 }
 const undoVertex = () => setDraft((d) => d.slice(0, -1))

 useEffect(() => {
 if (mode !== 'sketch') return
 const onKey = (e: KeyboardEvent) => {
 if (e.key === 'Escape') cancelSketch()
 if (e.key === 'Enter') finishRef.current()
 }
 window.addEventListener('keydown', onKey)
 return () => window.removeEventListener('keydown', onKey)
 }, [mode])

 // cursor cleanup when leaving sketch mode
 useEffect(() => {
 if (mode !== 'sketch') {
 const map = mapRef.current
 if (map) map.getCanvas().style.cursor = ''
 }
 }, [mode])

 // render geometry into the map
 const ringFeatures = useMemo(() => {
 const feats: GeoJSON.Feature[] = []
 if (zone && zone.length >= 3) {
 feats.push(
 turf.feature(
 { type: 'Polygon', coordinates: [[...zone, zone[0]]] },
 { kind: 'zone' }
 ) as unknown as GeoJSON.Feature
 )
 const c = turf.pointOnFeature(turf.polygon([[...zone, zone[0]]]))
 feats.push(
 turf.feature(
 { type: 'Point', coordinates: c.geometry.coordinates },
 { kind: 'centroid' }
 ) as unknown as GeoJSON.Feature
 )
 if (showBuffer && bufferKm > 0) {
 const buf = turf.buffer(turf.polygon([[...zone, zone[0]]]), bufferKm, {
 units: 'kilometers',
 })
 if (buf) {
 feats.push(
 turf.feature(buf.geometry, { kind: 'buffer' }) as unknown as GeoJSON.Feature
 )
 }
 }
 }
 if (draft.length > 0) {
 for (const v of draft) {
 feats.push(
 turf.feature({ type: 'Point', coordinates: v }, { kind: 'vertex' }) as unknown as GeoJSON.Feature
 )
 }
 const lineCoords = draft.length >= 3 ? [...draft, draft[0]] : draft
 feats.push(
 turf.feature(
 { type: 'Polygon', coordinates: [lineCoords] },
 { kind: 'draft' }
 ) as unknown as GeoJSON.Feature
 )
 }
 return turf.featureCollection(feats)
 }, [zone, draft, bufferKm, showBuffer])

 useEffect(() => {
 if (!mapReady) return
 const src = mapRef.current?.getSource('builder')
 if (src) src.setData(ringFeatures)
 }, [mapReady, ringFeatures])

 // live draft stats
 const draftStats = useMemo(() => {
 if (draft.length < 2) return null
 const line = turf.lineString(draft)
 return {
 lengthKm: turf.length(line, { units: 'kilometers' }),
 closingKm: draft.length >= 3
 ? turf.distance(draft[draft.length - 1], draft[0])
 : 0,
 areaKm2: draft.length >= 3
 ? turf.area(turf.polygon([[...draft, draft[0]]])) / 1e6
 : 0,
 }
 }, [draft])

 // MCDA
 const mcda = useMemo(
 () => computeMcda(zone ?? [], showBuffer ? bufferKm : 0, weights, placesRef.current, countriesRef.current),
 [zone, bufferKm, showBuffer, weights, mapReady]
 )

 // sites list
 const loadSites = useCallback(async () => {
 setSitesMsg(null)
 const r = await fetch('/api/builder/sites')
 if (r.status === 401) {
 setSites([])
 return
 }
 if (!r.ok) {
 setSitesMsg('Could not load saved sites.')
 return
 }
 const d = (await r.json()) as { sites: SiteRow[] }
 setSites(d.sites)
 }, [])

 useEffect(() => {
 if (status === 'authenticated') void loadSites()
 if (status === 'unauthenticated') setSites([])
 }, [status, loadSites])

 // user's projects (for linking builder sites into a project)
 const loadProjects = useCallback(async () => {
 const r = await fetch('/api/workspace/projects')
 if (!r.ok) return
 const d = (await r.json()) as { projects: ProjectRow[] }
 setProjects(d.projects)
 }, [])

 useEffect(() => {
 if (status === 'authenticated') void loadProjects()
 if (status === 'unauthenticated') setProjects([])
 }, [status, loadProjects])

 // debounced autosave of weights/buffer for a saved site
 const patchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
 useEffect(() => {
 if (!currentSiteId || !zone) return
 if (patchTimer.current) clearTimeout(patchTimer.current)
 patchTimer.current = setTimeout(() => {
 void (async () => {
 const r = await fetch(`/api/builder/sites/${currentSiteId}`, {
 method: 'PATCH',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({
 bufferKm,
 weights,
 ...(zone ? { ring: zone, areaKm2: mcda?.areaKm2 ?? 0, perimeterKm: mcda?.perimeterKm ?? 0 } : {}),
 }),
 })
 if (r.ok) void loadSites()
 })()
 }, 800)
 return () => {
 if (patchTimer.current) clearTimeout(patchTimer.current)
 }
 }, [weights, bufferKm, currentSiteId])

 const saveSite = async () => {
 if (!zone) return
 if (!siteName.trim()) {
 setSitesMsg('Give the site a name first.')
 return
 }
 if (mcda && mcda.areaKm2 > 1_000_000) {
 setSitesMsg(
 `Site too large for screening analysis (${Math.round(mcda.areaKm2).toLocaleString('en-US')} km², cap is 1,000,000 km²). Zoom in and sketch a smaller area.`
 )
 return
 }
 if (status !== 'authenticated') {
 setAuthOpen(true)
 return
 }
 setSitesMsg(null)
 const r = await fetch('/api/builder/sites', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({
 name: siteName.trim(),
 ring: zone,
 areaKm2: mcda?.areaKm2 ?? 0,
 perimeterKm: mcda?.perimeterKm ?? 0,
 bufferKm,
 weights,
 }),
 })
 const d = (await r.json().catch(() => ({}))) as { site?: SiteRow; error?: string }
 if (!r.ok) {
 setSitesMsg(
 r.status === 400 && d.error?.includes('Too big')
 ? 'Site too large for screening analysis (cap is 1,000,000 km²). Zoom in and sketch a smaller area.'
 : `Save failed: ${d.error ?? 'unknown error'}`
 )
 return
 }
 setSitesMsg(`Saved "${siteName.trim()}" to your account.`)
 setCurrentSiteId(d.site?.id ?? null)
 void loadSites()
 }

 const openSite = (s: SiteRow) => {
 try {
 const ring = JSON.parse(s.ring) as LngLat[]
 const w = { ...DEFAULT_WEIGHTS, ...(JSON.parse(s.weights) as Record<WeightKey, number>) }
 setZone(ring)
 setWeights(w)
 setBufferKm(s.bufferKm)
 setShowBuffer(true)
 setSiteName(s.name)
 setCurrentSiteId(s.id)
 setSitesMsg(null)
 const map = mapRef.current
 if (map && ring.length >= 3) {
 const poly = turf.polygon([[...ring, ring[0]]])
 const b = turf.bbox(poly) as [number, number, number, number]
 map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 60, maxZoom: 12, duration: 1200 })
 }
 } catch {
 setSitesMsg('Site geometry unreadable.')
 }
 }

 const deleteSite = async (id: string) => {
 const r = await fetch(`/api/builder/sites/${id}`, { method: 'DELETE' })
 if (r.ok) {
 if (currentSiteId === id) setCurrentSiteId(null)
 void loadSites()
 }
 }

 // link / unlink a saved site to one of the user's workspace projects
 const linkSite = async (id: string, projectId: string) => {
 const r = await fetch(`/api/builder/sites/${id}`, {
 method: 'PATCH',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ projectId: projectId || null }),
 })
 if (r.ok) {
 void loadSites()
 setSitesMsg(projectId ? 'Site linked to project.' : 'Site unlinked.')
 } else {
 const d = (await r.json().catch(() => null)) as { error?: string } | null
 setSitesMsg(d?.error ?? 'Could not link the site.')
 }
 }

 // search (Nominatim via our rate-limited API route)
 const doSearch = async () => {
 const q = searchQ.trim()
 if (!q) return
 setSearching(true)
 setSearchResults(null)
 try {
 const r = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`)
 if (!r.ok) throw new Error('search failed')
 const d = (await r.json()) as { results: { name: string; lat: number; lon: number }[] }
 setSearchResults(d.results)
 } catch {
 setSearchResults([])
 } finally {
 setSearching(false)
 }
 }

 const flyToResult = (lat: number, lon: number) => {
 mapRef.current?.flyTo({ center: [lon, lat], zoom: 9 })
 setSearchResults(null)
 }

 // exports, every export carries the mandatory review banner
 const exportGeoJson = () => {
 if (!zone || !mcda) return
 const closed = [...zone, zone[0]]
 const feats: unknown[] = [
 {
 type: 'Feature',
 properties: {
 kind: 'site_zone',
 name: siteName || 'Untitled site',
 area_km2: mcda.areaKm2,
 perimeter_km: mcda.perimeterKm,
 compactness_4piA_over_P2: mcda.compactness,
 nearest_city: mcda.nearestCity,
 nearest_city_km: mcda.nearestCityKm,
 population_within_buffer: mcda.popInBuffer,
 buffer_km: showBuffer ? bufferKm : 0,
 mcda_weights: weights,
 mcda_suitability_pct: mcda.suitability,
 mcda_method: 'weighted linear sum: S = sum(w_i * s_i)/sum(w_i)',
 country: mcda.country,
 continent: mcda.continent,
 data_sources: 'Natural Earth 1:110m (public domain); OpenStreetMap basemap (ODbL)',
 generated_utc: new Date().toISOString(),
 review_banner: REVIEW_BANNER,
 },
 geometry: { type: 'Polygon', coordinates: [closed] },
 },
 ]
 if (showBuffer && bufferKm > 0) {
 const buf = turf.buffer(turf.polygon([closed]), bufferKm, { units: 'kilometers' })
 if (buf) {
 feats.push({
 type: 'Feature',
 properties: { kind: 'influence_buffer', radius_km: bufferKm, review_banner: REVIEW_BANNER },
 geometry: buf.geometry,
 })
 }
 }
 const fc = { type: 'FeatureCollection', features: feats }
 const blob = new Blob([JSON.stringify(fc, null, 2)], { type: 'application/geo+json' })
 triggerDownload(blob, `earth-builder-${slug(siteName) || 'site'}.geojson`)
 }

 // clipboard write with the same honest fallback the library view uses
 const copySummary = async () => {
 if (!zone || !mcda) return
 const md = buildScreeningSummary(siteName, mcda, showBuffer ? bufferKm : 0, showBuffer)
 const ok = await copyText(md)
 if (ok) {
 toast({
 title: 'Screening summary copied',
 description: 'Markdown summary with the review disclaimer is on your clipboard.',
 })
 } else {
 toast({
 title: 'Copy failed',
 description: 'Clipboard unavailable in this browser, use the Report (.md) export instead.',
 })
 }
 }

 const exportReport = () => {
 if (!mcda) return
 const rows = mcda.factors
 .map(
 (f) =>
 `| ${WEIGHT_LABELS[f.key]} | ${f.raw} | ${f.formula} | ${f.score.toFixed(3)} | ${f.weight} | ${(f.contribution * 100).toFixed(1)}% |`
 )
 .join('\n')
 const md = [
 REVIEW_BANNER,
 '',
 `# Earth Builder site report, ${siteName || 'Untitled site'}`,
 '',
 `Generated: ${new Date().toISOString()}`,
 `Location context: ${mcda.country ?? 'International waters / no country match (1:110m resolution)'}${mcda.continent ? `, ${mcda.continent}` : ''}`,
 '',
 '## Geometry (Turf.js geodesic computations)',
 `- Site area: ${mcda.areaKm2.toFixed(2)} km²`,
 `- Perimeter: ${mcda.perimeterKm.toFixed(2)} km`,
 `- Compactness (Polsby-Popper 4πA/P²): ${mcda.compactness.toFixed(3)}`,
 `- Influence buffer: ${showBuffer && bufferKm > 0 ? `${bufferKm} km (area ≈ ${mcda.bufferAreaKm2.toFixed(0)} km²)` : 'off'}`,
 '',
 '## MCDA suitability, transparent formula',
 '',
 'S = Σ(wᵢ × sᵢ) / Σwᵢ × 100 (weights wᵢ are yours, 0–5; factor scores sᵢ are normalized 0–1)',
 '',
 `**Suitability: ${mcda.suitability === null ? 'undefined, all weights are zero' : mcda.suitability.toFixed(1) + ' / 100'}**`,
 '',
 '| Factor | Raw value | Normalization | Score (0-1) | Weight | Contribution |',
 '|---|---|---|---|---|---|',
 rows,
 '',
 '## Data sources & licenses',
 '- Natural Earth 1:110m Admin-0 countries + Populated Places (public domain, https://www.naturalearthdata.com), coarse resolution; nearest-city and population-reach factors inherit that coarseness.',
 '- OpenStreetMap raster basemap © OpenStreetMap contributors (ODbL), sketching context only.',
 '- Geometry math: Turf.js (geodesic).',
 '',
 '## What this analysis does NOT include',
 'Terrain/slope, geotechnics, hydrology, land cover, land tenure, environmental protection status, hazard exposure, local zoning and building regulations. Any of these can dominate a real siting decision.',
 '',
 '## Mandatory notice',
 'This output REQUIRES PROFESSIONAL ENGINEERING REVIEW before any real-world use. Earth Builder is a transparent screening aid, not an authority.',
 '',
 ].join('\n')
 const blob = new Blob([md], { type: 'text/markdown' })
 triggerDownload(blob, `earth-builder-${slug(siteName) || 'site'}-report.md`)
 }

 const scoreColor = (s: number | null) => {
 if (s === null) return 'bg-muted'
 if (s >= 66) return 'bg-primary'
 if (s >= 33) return 'bg-amber-500'
 return 'bg-rose-500'
 }

 return (
 <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
 {/* MAP */}
 <div className="relative flex-1 min-h-[340px] lg:min-h-0">
 <div ref={containerRef} className="maplibregl-map-root" style={{ position: 'absolute', inset: 0 }} aria-label="Earth Builder sketch map" />
 {/* floating toolbar */}
 <div className="absolute top-3 left-3 z-10 flex flex-wrap gap-2">
 {mode === 'idle' && !zone && (
 <Button size="sm" onClick={startSketch} className="shadow-md">
 <CircleDot className="h-4 w-4 mr-1" /> Sketch zone
 </Button>
 )}
 {mode === 'sketch' && (
 <>
 <Button size="sm" onClick={finishSketch} disabled={draft.length < 3} className="shadow-md">
 Finish ({draft.length})
 </Button>
 <Button size="sm" variant="secondary" onClick={undoVertex} disabled={draft.length === 0} className="shadow-md">
 <Undo2 className="h-4 w-4 mr-1" /> Undo
 </Button>
 <Button size="sm" variant="outline" onClick={cancelSketch} className="shadow-md bg-background">
 <X className="h-4 w-4 mr-1" /> Cancel
 </Button>
 </>
 )}
 {zone && (
 <>
 <Button size="sm" variant="secondary" onClick={startSketch} className="shadow-md bg-background">
 <RefreshCw className="h-4 w-4 mr-1" /> Re-sketch
 </Button>
 {showBuffer && bufferKm > 0 && (
 <Badge variant="outline" className="bg-background shadow-md">
 buffer {bufferKm} km
 </Badge>
 )}
 </>
 )}
 </div>
 {mode === 'sketch' && draftStats && (
 <div className="absolute bottom-3 left-3 z-10 rounded-md border bg-background/95 backdrop-blur px-3 py-2 text-xs shadow-md">
 <span className="font-medium">{draftStats.lengthKm.toFixed(1)} km</span> drawn
 {draft.length >= 3 && (
 <>
 {' · '}closing edge {draftStats.closingKm.toFixed(1)} km · live area{' '}
 <span className="font-medium">{draftStats.areaKm2.toFixed(1)} km²</span>
 </>
 )}
 <span className="text-muted-foreground"> · click to add vertices, Enter to finish, Esc to cancel</span>
 </div>
 )}
 {!mapReady && (
 <div className="absolute inset-0 flex items-center justify-center bg-background/60">
 <span className="text-sm text-muted-foreground">Loading sketch map…</span>
 </div>
 )}
 </div>

 {/* SIDEBAR */}
 <aside className="w-full lg:w-[400px] shrink-0 border-t lg:border-t-0 lg:border-l overflow-y-auto scroll-slim max-h-[46vh] lg:max-h-none">
 <div className="p-3 space-y-3">
 <Card>
 <CardHeader className="pb-2">
 <CardTitle className="flex items-center gap-2 text-sm">
 <Hammer className="h-4 w-4 text-primary" /> Earth Builder v1
 <Badge variant="secondary" className="ml-auto">screening aid</Badge>
 </CardTitle>
 </CardHeader>
 <CardContent className="text-xs text-muted-foreground space-y-2">
 <p>
 Sketch a site polygon, set an influence buffer, and score it with a
 fully transparent MCDA (every raw value, normalization formula and
 weight is shown). 100% client-side on real Natural Earth data.
 </p>
 <p className="flex gap-1.5 rounded-md border border-amber-600/40 bg-amber-500/10 p-2 text-amber-900 dark:text-amber-200">
 <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
 <span>
 Outputs are screening indicators, not engineering decisions, every
 export carries a mandatory professional-review banner.
 </span>
 </p>
 </CardContent>
 </Card>

 {/* search */}
 <Card>
 <CardHeader className="pb-2">
 <CardTitle className="text-sm">Find an area</CardTitle>
 </CardHeader>
 <CardContent className="space-y-2">
 <div className="flex gap-2">
 <Input
 value={searchQ}
 onChange={(e) => setSearchQ(e.target.value)}
 onKeyDown={(e) => e.key === 'Enter' && void doSearch()}
 placeholder="City, region, landmark…"
 aria-label="Search location"
 />
 <Button size="sm" variant="secondary" onClick={() => void doSearch()} disabled={searching}>
 <Search className="h-4 w-4" />
 </Button>
 </div>
 {searching && <p className="text-xs text-muted-foreground">Searching Nominatim…</p>}
 {searchResults && searchResults.length === 0 && (
 <p className="text-xs text-muted-foreground">No matches.</p>
 )}
 {searchResults && searchResults.length > 0 && (
 <ul className="text-xs divide-y rounded-md border max-h-40 overflow-y-auto scroll-slim">
 {searchResults.map((r, i) => (
 <li key={i}>
 <button
 className="w-full text-left px-2 py-1.5 hover:bg-accent flex items-start gap-2"
 onClick={() => flyToResult(r.lat, r.lon)}
 >
 <MapPin className="h-3.5 w-3.5 mt-0.5 shrink-0 text-primary" />
 <span className="line-clamp-2">{r.name}</span>
 </button>
 </li>
 ))}
 </ul>
 )}
 <p className="text-[10px] text-muted-foreground">Search © OpenStreetMap Nominatim (keyless, fair-use rate limited)</p>
 </CardContent>
 </Card>

 {/* site + scoring */}
 {zone && mcda ? (
 <Card>
 <CardHeader className="pb-2">
 <CardTitle className="text-sm">Site assessment</CardTitle>
 </CardHeader>
 <CardContent className="space-y-3">
 <div className="grid grid-cols-2 gap-2 text-xs">
 <Stat label="Area" value={`${mcda.areaKm2.toFixed(1)} km²`} />
 <Stat label="Perimeter" value={`${mcda.perimeterKm.toFixed(1)} km`} />
 <Stat label="Country (1:110m)" value={mcda.country ?? ':'} />
 <Stat label="Nearest city (NE 110m)" value={`${mcda.nearestCity} · ${mcda.nearestCityKm.toFixed(0)} km`} />
 <Stat label={`Population ≤ ${bufferKm} km`} value={mcda.popInBuffer.toLocaleString('en-US')} />
 <Stat label="Compactness" value={mcda.compactness.toFixed(3)} />
 </div>

 <Separator />

 <div className="space-y-3">
 <div className="flex items-center justify-between text-xs">
 <span className="font-medium">Influence buffer (km)</span>
 <span className="font-mono">{bufferKm}</span>
 </div>
 <Slider
 value={[bufferKm]}
 min={0}
 max={200}
 step={1}
 onValueChange={(v) => setBufferKm(v[0] ?? 0)}
 aria-label="Influence buffer kilometers"
 />
 <label className="flex items-center gap-2 text-xs">
 <input
 type="checkbox"
 checked={showBuffer}
 onChange={(e) => setShowBuffer(e.target.checked)}
 className="accent-[#2f5e3c]"
 />
 Show buffer on map and include population reach
 </label>
 </div>

 <Separator />

 <div className="space-y-3">
 {mcda.factors.map((f) => (
 <div key={f.key} className="space-y-1">
 <div className="flex items-center justify-between text-xs">
 <span className="font-medium">{WEIGHT_LABELS[f.key]}</span>
 <span className="font-mono">{f.score.toFixed(2)}</span>
 </div>
 <Slider
 value={[weights[f.key]]}
 min={0}
 max={5}
 step={0.5}
 onValueChange={(v) =>
 setWeights((w) => ({ ...w, [f.key]: v[0] ?? 0 }))
 }
 aria-label={`${WEIGHT_LABELS[f.key]} weight`}
 />
 <div className="flex items-center justify-between text-[10px] text-muted-foreground">
 <span>{f.raw}</span>
 <span className="font-mono">w={f.weight}</span>
 </div>
 <p className="text-[10px] font-mono text-muted-foreground">{f.formula}</p>
 </div>
 ))}
 </div>

 <Separator />

 <div className="space-y-1.5">
 <div className="flex items-baseline justify-between">
 <span className="text-xs font-medium">Suitability: S = Σ(w·s)/Σw × 100</span>
 <span className="text-lg font-semibold tabular-nums">
 {mcda.suitability === null ? ':' : mcda.suitability.toFixed(1)}
 </span>
 </div>
 <div className="h-2.5 rounded-full bg-muted overflow-hidden">
 <div
 className={`h-full transition-all ${scoreColor(mcda.suitability)}`}
 style={{ width: `${mcda.suitability ?? 0}%` }}
 />
 </div>
 {mcda.suitability === null && (
 <p className="text-[10px] text-amber-700 dark:text-amber-300">
 All weights are zero, set at least one weight above 0 to score.
 </p>
 )}
 </div>

 <Separator />

 <div className="space-y-2">
 <Input
 value={siteName}
 onChange={(e) => setSiteName(e.target.value)}
 placeholder="Site name (e.g. Gwadar east industrial)"
 aria-label="Site name"
 maxLength={120}
 />
 <div className="flex flex-wrap gap-2">
 <Button size="sm" onClick={() => void saveSite()}>
 <Save className="h-4 w-4 mr-1" />
 {currentSiteId ? 'Save as new' : 'Save site'}
 </Button>
 <Button size="sm" variant="secondary" onClick={exportGeoJson} disabled={!zone}>
 <Download className="h-4 w-4 mr-1" /> GeoJSON
 </Button>
 <Button size="sm" variant="secondary" onClick={exportReport} disabled={!zone}>
 <Download className="h-4 w-4 mr-1" /> Report (.md)
 </Button>
 <Button
 size="sm"
 variant="secondary"
 onClick={() => void copySummary()}
 disabled={!zone || !mcda}
 aria-label="Copy screening summary (Markdown)"
 >
 <Copy className="h-4 w-4 mr-1" /> Copy screening summary (Markdown)
 </Button>
 {status === 'authenticated' && currentSiteId && mcda ? (
 <ShareLinkButton
 kind="builder_screening"
 label="Share public link"
 buildPayload={() => ({
 siteId: currentSiteId,
 bufferKm,
 showBuffer,
 populationWithinBuffer: mcda.popInBuffer,
 factors: mcda.factors.map((f) => ({
 key: f.key,
 score: f.score,
 weight: f.weight,
 raw: f.raw,
 })),
 })}
 />
 ) : null}
 </div>
 {sitesMsg && <p className="text-xs text-muted-foreground">{sitesMsg}</p>}
 {status !== 'authenticated' && (
 <button
 className="text-xs text-primary underline underline-offset-2"
 onClick={() => setAuthOpen(true)}
 >
 Sign in to save sites across sessions
 </button>
 )}
 </div>
 </CardContent>
 </Card>
 ) : (
 <Card>
 <CardHeader className="pb-2">
 <CardTitle className="text-sm">No site yet</CardTitle>
 </CardHeader>
 <CardContent className="text-xs text-muted-foreground">
 Click <strong>Sketch zone</strong> on the map, place at least 3
 vertices, then press <strong>Finish</strong> (or Enter). The assessment
 panel with the transparent MCDA appears here.
 </CardContent>
 </Card>
 )}

 {/* saved sites */}
 {status === 'authenticated' && (
 <Card>
 <CardHeader className="pb-2">
 <CardTitle className="flex items-center gap-2 text-sm">
 <FolderOpen className="h-4 w-4 text-primary" /> Saved sites
 <Badge variant="outline" className="ml-auto">{sites.length}</Badge>
 </CardTitle>
 </CardHeader>
 <CardContent>
 {sites.length === 0 ? (
 <p className="text-xs text-muted-foreground">
 Nothing saved yet. Saved sites persist in the platform database.
 </p>
 ) : (
 <ul className="space-y-1.5">
 {sites.map((s) => {
 const linked = projects.find((p) => p.id === s.projectId)
 return (
 <li key={s.id} className="space-y-1">
 <div className="flex items-center gap-2 text-xs">
 <button
 className="flex-1 text-left rounded-md border px-2 py-1.5 hover:bg-accent truncate"
 onClick={() => openSite(s)}
 title={s.name}
 >
 <span className="font-medium">{s.name}</span>
 <span className="text-muted-foreground"> · {s.areaKm2.toFixed(0)} km²</span>
 </button>
 <Button size="icon" variant="ghost" aria-label={`Delete ${s.name}`} onClick={() => void deleteSite(s.id)}>
 <Trash2 className="h-3.5 w-3.5 text-destructive" />
 </Button>
 </div>
 <select
 aria-label={`Project for ${s.name}`}
 className="w-full rounded-md border bg-background px-2 py-1 text-[11px] text-muted-foreground"
 value={s.projectId ?? ''}
 onChange={(e) => void linkSite(s.id, e.target.value)}
 >
 <option value="">Not linked to a project</option>
 {projects.map((p) => (
 <option key={p.id} value={p.id}>
 {p.title} ({p.kind})
 </option>
 ))}
 </select>
 {linked && (
 <p className="text-[10px] text-muted-foreground">
 Part of “{linked.title}”, aggregate stats (name, area, buffer) appear on its public shelf entry if the project is published.
 </p>
 )}
 </li>
 )
 })}
 </ul>
 )}
 </CardContent>
 </Card>
 )}

 {/* honesty footer */}
 <Card className="border-amber-600/40">
 <CardContent className="pt-4 text-xs text-muted-foreground space-y-1.5">
 <p className="flex gap-1.5 font-medium text-foreground">
 <TriangleAlert className="h-4 w-4 shrink-0 text-amber-600" />
 Honest limits of v1
 </p>
 <p>
 Factors use Natural Earth 1:110m (public domain), nearest-city and
 population figures inherit that coarse resolution. Terrain, hazards,
 land tenure, environmental constraints and local regulations are NOT
 modeled. Suitability is a weighted linear MCDA you control, it is a
 calculator, not an opinion.
 </p>
 <p className="text-[10px]">
 Geometry: Turf.js geodesic math. Basemap © OpenStreetMap contributors (ODbL).
 </p>
 </CardContent>
 </Card>
 </div>
 </aside>
 </div>
 )
}

// ---------- small helpers ----------

function Stat({ label, value }: { label: string; value: string }) {
 return (
 <div className="rounded-md border px-2 py-1.5">
 <p className="text-[10px] text-muted-foreground">{label}</p>
 <p className="font-medium truncate" title={value}>{value}</p>
 </div>
 )
}

function slug(s: string): string {
 return s
 .trim()
 .toLowerCase()
 .replace(/[^a-z0-9]+/g, '-')
 .replace(/^-+|-+$/g, '')
 .slice(0, 60)
}

function triggerDownload(blob: Blob, filename: string) {
 const url = URL.createObjectURL(blob)
 const a = document.createElement('a')
 a.href = url
 a.download = filename
 document.body.appendChild(a)
 a.click()
 a.remove()
 URL.revokeObjectURL(url)
}

/** plain-text screening summary in Markdown: site identity, geometry, buffer
 * and the transparent MCDA factor table, closed by the same mandatory
 * professional-review disclaimer every other export carries */
function buildScreeningSummary(
 siteName: string,
 mcda: McdaResult,
 bufferKm: number,
 bufferOn: boolean
): string {
 const rows = mcda.factors
 .map(
 (f) =>
 `| ${WEIGHT_LABELS[f.key]} | ${f.raw} | ${f.score.toFixed(3)} | ${f.weight} | ${(f.contribution * 100).toFixed(1)}% |`
 )
 .join('\n')
 return [
 REVIEW_BANNER,
 '',
 `# Earth Builder screening summary, ${siteName || 'Untitled site'}`,
 '',
 `Generated: ${new Date().toISOString()}`,
 `Location context: ${mcda.country ?? 'International waters / no country match (1:110m resolution)'}${mcda.continent ? `, ${mcda.continent}` : ''}`,
 '',
 `- Site name: ${siteName || 'Untitled site'}`,
 `- Site area: ${mcda.areaKm2.toFixed(2)} km²`,
 `- Influence buffer: ${bufferOn && bufferKm > 0 ? `${bufferKm} km (area ≈ ${mcda.bufferAreaKm2.toFixed(0)} km²)` : 'off'}`,
 `- Suitability: ${mcda.suitability === null ? 'undefined, all weights are zero' : `${mcda.suitability.toFixed(1)} / 100`}`,
 '',
 '| Factor | Raw value | Normalized (0-1) | Weight | Contribution |',
 '|---|---|---|---|---|',
 rows,
 '',
 'MCDA method: weighted linear sum, S = Σ(wᵢ × sᵢ) / Σwᵢ × 100 (weights 0-5, factor scores normalized 0-1).',
 '',
 'Mandatory notice: this output REQUIRES PROFESSIONAL ENGINEERING REVIEW before any real-world use. Earth Builder is a transparent screening aid, not an authority.',
 '',
 ].join('\n')
}

async function copyText(text: string): Promise<boolean> {
 try {
 await navigator.clipboard.writeText(text)
 return true
 } catch {
 // clipboard API can be unavailable (permissions / insecure context), honest fallback
 try {
 const ta = document.createElement('textarea')
 ta.value = text
 ta.style.position = 'fixed'
 ta.style.opacity = '0'
 document.body.appendChild(ta)
 ta.select()
 const ok = document.execCommand('copy')
 document.body.removeChild(ta)
 return ok
 } catch {
 return false
 }
 }
}
