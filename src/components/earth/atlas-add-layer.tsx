'use client'

// Phase 11 parity tool: add your own raster layers (XYZ tiles, WMS GetMap,
// TileJSON) to the live Earth Atlas. Honest by design:
// - every failure is shown verbatim in an amber alert (no silent fallbacks)
// - CORS: WebGL raster tiles require CORS headers from the tile server; if the
//   server does not send them the tiles cannot render and we say so
// - custom layers are view-only; verify the license before redistribution

import { useCallback, useEffect, useState } from 'react'
import type { LayerSpecification, Map as MaplibreMap, RasterSourceSpecification } from 'maplibre-gl'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
 Dialog,
 DialogContent,
 DialogDescription,
 DialogHeader,
 DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
 Select,
 SelectContent,
 SelectItem,
 SelectTrigger,
 SelectValue,
} from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { Loader2, Plus, Trash2 } from 'lucide-react'

export type CustomLayerKind = 'xyz' | 'wms' | 'tilejson'

const KIND_LABEL: Record<CustomLayerKind, string> = {
 xyz: 'XYZ tiles',
 wms: 'WMS',
 tilejson: 'TileJSON',
}

const DEFAULT_ATTRIBUTION = 'custom layer (verify license before redistribution)'

interface AddedCustomLayer {
 sourceId: string
 layerId: string
 name: string
 kind: CustomLayerKind
 tileUrl: string
 attribution: string
 opacity: number
 error: string | null
}

function slugify(s: string): string {
 return (
 s
 .toLowerCase()
 .replace(/[^a-z0-9]+/g, '-')
 .replace(/^-+|-+$/g, '')
 .slice(0, 28) || 'layer'
 )
}

/** Unique source/layer ids derived from the slug (never clobber existing). */
function nextCustomIds(map: MaplibreMap, base: string): { sourceId: string; layerId: string } {
 let n = 1
 let sourceId = `custom-${base}`
 while (map.getSource(sourceId)) {
 n += 1
 sourceId = `custom-${base}-${n}`
 }
 return { sourceId, layerId: `${sourceId}-layer` }
}

/** Build the WMS 1.1.1 GetMap template; MapLibre expands {bbox-epsg-3857}. */
function buildWmsTileUrl(baseUrl: string, layers: string): string {
 const sep = baseUrl.includes('?') ? '&' : '?'
 return (
 `${baseUrl}${sep}service=WMS&version=1.1.1&request=GetMap` +
 `&layers=${encodeURIComponent(layers)}&styles=&format=image/png&transparent=true` +
 `&width=256&height=256&srs=EPSG:3857&bbox={bbox-epsg-3857}`
 )
}

interface AtlasAddLayerProps {
 map: MaplibreMap | null
 open: boolean
 onOpenChange: (open: boolean) => void
}

export function AtlasAddLayer({ map, open, onOpenChange }: AtlasAddLayerProps) {
 const [kind, setKind] = useState<CustomLayerKind>('xyz')
 const [url, setUrl] = useState('')
 const [name, setName] = useState('')
 const [attribution, setAttribution] = useState('')
 const [error, setError] = useState<string | null>(null)
 const [busy, setBusy] = useState(false)
 const [layers, setLayers] = useState<AddedCustomLayer[]>([])

 // surface tile errors for our sources verbatim, throttled per source
 useEffect(() => {
 if (!map || !open) return
 const loose = map as unknown as {
 on: (type: string, handler: (e: unknown) => void) => void
 off: (type: string, handler: (e: unknown) => void) => void
 }
 const handler = (e: unknown) => {
 const srcId = (e as { sourceId?: string }).sourceId
 if (!srcId || !srcId.startsWith('custom-')) return
 const msg = ((e as { error?: { message?: string } }).error?.message ?? 'tile request failed').slice(0, 220)
 setLayers((prev) => prev.map((l) => (l.sourceId === srcId ? { ...l, error: msg } : l)))
 }
 loose.on('error', handler)
 return () => loose.off('error', handler)
 }, [map, open])

 const resetForm = useCallback(() => {
 setUrl('')
 setName('')
 setAttribution('')
 setError(null)
 }, [])

 const handleOpacity = useCallback(
 (sourceId: string, value: number) => {
 setLayers((prev) => prev.map((l) => (l.sourceId === sourceId ? { ...l, opacity: value } : l)))
 if (map) {
 const layer = layers.find((l) => l.sourceId === sourceId)
 if (layer && map.getLayer(layer.layerId)) {
 map.setPaintProperty(layer.layerId, 'raster-opacity', value)
 }
 }
 },
 [map, layers],
 )

 const handleRemove = useCallback(
 (sourceId: string) => {
 if (map) {
 const layer = layers.find((l) => l.sourceId === sourceId)
 try {
 if (layer && map.getLayer(layer.layerId)) map.removeLayer(layer.layerId)
 if (map.getSource(sourceId)) map.removeSource(sourceId)
 } catch (err) {
 setError(err instanceof Error ? err.message : String(err))
 }
 }
 setLayers((prev) => prev.filter((l) => l.sourceId !== sourceId))
 },
 [map, layers],
 )

 const handleAdd = useCallback(async () => {
 setError(null)
 if (!map) {
 setError('Map not ready yet. Wait for the atlas to finish loading and try again.')
 return
 }
 const rawUrl = url.trim()
 if (!/^https?:\/\//i.test(rawUrl)) {
 setError('URL must start with http:// or https://')
 return
 }

 const displayName = name.trim()
 let tileUrl = rawUrl
 let finalName = displayName || KIND_LABEL[kind]
 let finalAttribution = attribution.trim() || DEFAULT_ATTRIBUTION
 let minzoom: number | undefined
 let maxzoom: number | undefined

 if (kind === 'xyz') {
 if (!/\{z\}/i.test(rawUrl) || !/\{x\}/i.test(rawUrl) || !/\{y\}/i.test(rawUrl)) {
 setError('XYZ template must contain {z}, {x} and {y} placeholders, e.g. https://example.org/{z}/{x}/{y}.png')
 return
 }
 tileUrl = rawUrl
 }

 if (kind === 'wms') {
 if (!displayName) {
 setError('WMS needs a layer name: it is used as the GetMap layers parameter and the display name.')
 return
 }
 tileUrl = buildWmsTileUrl(rawUrl, displayName)
 }

 if (kind === 'tilejson') {
 setBusy(true)
 try {
 const controller = new AbortController()
 const timer = setTimeout(() => controller.abort(), 10000)
 const res = await fetch(rawUrl, { signal: controller.signal })
 clearTimeout(timer)
 if (!res.ok) {
 throw new Error(`TileJSON fetch failed with HTTP ${res.status} ${res.statusText}`)
 }
 const json = (await res.json()) as {
 tiles?: unknown
 attribution?: unknown
 name?: unknown
 minzoom?: unknown
 maxzoom?: unknown
 }
 const tiles = Array.isArray(json.tiles)
 ? json.tiles.filter((t): t is string => typeof t === 'string' && /^https?:\/\//i.test(t))
 : []
 if (tiles.length === 0) {
 throw new Error('TileJSON contains no usable "tiles" array (http(s) URLs expected).')
 }
 tileUrl = tiles[0]
 if (typeof json.name === 'string' && json.name.trim()) finalName = displayName || json.name.trim()
 if (typeof json.attribution === 'string' && json.attribution.trim() && !attribution.trim()) {
 finalAttribution = json.attribution.trim()
 }
 if (typeof json.minzoom === 'number') minzoom = json.minzoom
 if (typeof json.maxzoom === 'number') maxzoom = json.maxzoom
 } catch (err) {
 const msg =
 err instanceof DOMException && err.name === 'AbortError'
 ? 'TileJSON fetch timed out after 10 s (AbortError: signal timed out). Check the URL and CORS headers.'
 : err instanceof Error
 ? err.message
 : String(err)
 setError(msg)
 setBusy(false)
 return
 }
 setBusy(false)
 }

 // register on the map (measure layers stay on top)
 const { sourceId, layerId } = nextCustomIds(map, slugify(finalName))
 try {
 const sourceSpec: RasterSourceSpecification = {
 type: 'raster',
 tiles: [tileUrl],
 tileSize: 256,
 attribution: finalAttribution,
 }
 if (minzoom !== undefined) sourceSpec.minzoom = minzoom
 if (maxzoom !== undefined) sourceSpec.maxzoom = maxzoom
 map.addSource(sourceId, sourceSpec)
 const beforeId = map.getLayer('measure-line-layer') ? 'measure-line-layer' : undefined
 map.addLayer(
 {
 id: layerId,
 type: 'raster',
 source: sourceId,
 } as LayerSpecification,
 beforeId,
 )
 setLayers((prev) => [
 ...prev,
 {
 sourceId,
 layerId,
 name: finalName,
 kind,
 tileUrl,
 attribution: finalAttribution,
 opacity: 1,
 error: null,
 },
 ])
 resetForm()
 } catch (err) {
 setError(err instanceof Error ? err.message : String(err))
 }
 }, [map, url, name, attribution, kind, resetForm])

 return (
 <Dialog open={open} onOpenChange={onOpenChange}>
 <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-[460px]">
 <DialogHeader>
 <DialogTitle className="flex items-center gap-2 text-base">
 <Plus className="h-4 w-4 text-primary" /> Add layer
 </DialogTitle>
 <DialogDescription className="text-xs">
 Point your own raster source at the atlas: XYZ tiles, a WMS 1.1.1 GetMap endpoint, or a TileJSON manifest.
 </DialogDescription>
 </DialogHeader>

 <div className="space-y-3">
 <div className="grid gap-1.5">
 <Label htmlFor="ec-add-layer-kind" className="text-xs">
 Source type
 </Label>
 <Select value={kind} onValueChange={(v) => setKind(v as CustomLayerKind)}>
 <SelectTrigger id="ec-add-layer-kind" className="h-9" aria-label="Source type">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="xyz">XYZ tiles</SelectItem>
 <SelectItem value="wms">WMS</SelectItem>
 <SelectItem value="tilejson">TileJSON</SelectItem>
 </SelectContent>
 </Select>
 </div>

 <div className="grid gap-1.5">
 <Label htmlFor="ec-add-layer-url" className="text-xs">
 {kind === 'xyz' ? 'Tile URL template' : kind === 'wms' ? 'WMS base URL' : 'TileJSON URL'}
 </Label>
 <Input
 id="ec-add-layer-url"
 value={url}
 onChange={(e) => setUrl(e.target.value)}
 placeholder={
 kind === 'xyz'
 ? 'https://tile.opentopomap.org/{z}/{x}/{y}.png'
 : kind === 'wms'
 ? 'https://example.org/geoserver/wms'
 : 'https://example.org/style/tiles.json'
 }
 className="h-9"
 aria-label="Layer URL"
 />
 </div>

 <div className="grid gap-1.5">
 <Label htmlFor="ec-add-layer-name" className="text-xs">
 Layer name{kind === 'wms' ? ' (used as GetMap layers parameter)' : ' (optional)'}
 </Label>
 <Input
 id="ec-add-layer-name"
 value={name}
 onChange={(e) => setName(e.target.value)}
 placeholder={kind === 'wms' ? 'workspace:layername' : 'OpenTopoMap'}
 className="h-9"
 aria-label="Layer name"
 />
 </div>

 <div className="grid gap-1.5">
 <Label htmlFor="ec-add-layer-attr" className="text-xs">
 Attribution (optional)
 </Label>
 <Input
 id="ec-add-layer-attr"
 value={attribution}
 onChange={(e) => setAttribution(e.target.value)}
 placeholder={DEFAULT_ATTRIBUTION}
 className="h-9"
 aria-label="Attribution"
 />
 </div>

 {error && (
 <Alert variant="destructive" className="border-amber-600/50 bg-amber-500/10 text-amber-900 dark:text-amber-300 [&>svg]:text-amber-600">
 <AlertTitle className="text-xs font-semibold">Could not add layer (verbatim error)</AlertTitle>
 <AlertDescription className="text-xs break-all">{error}</AlertDescription>
 </Alert>
 )}

 <Button onClick={() => void handleAdd()} disabled={busy} className="h-9 w-full gap-2" aria-label="Add layer to map">
 {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
 {busy ? 'Fetching TileJSON...' : 'Add layer to map'}
 </Button>

 <p className="text-[11px] leading-snug text-muted-foreground">
 Honest limits: WebGL raster tiles require CORS headers from the tile server. If the server does not send
 them, tiles cannot render (the map error chip will show the verbatim failure, check the console too).
 Custom layers are view-only; verify the license before redistribution.
 </p>
 </div>

 <div className="mt-2 border-t pt-3">
 <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
 Custom layers ({layers.length})
 </h3>
 {layers.length === 0 ? (
 <p className="pt-2 text-xs text-muted-foreground">No custom layers yet.</p>
 ) : (
 <ul className="space-y-2 pt-2">
 {layers.map((l) => (
 <li key={l.sourceId} className="rounded-lg border px-3 py-2">
 <div className="flex items-center gap-2">
 <span className="min-w-0 flex-1 truncate text-sm font-medium">{l.name}</span>
 <span className="shrink-0 rounded border px-1 py-0.5 text-[10px] uppercase text-muted-foreground">
 {KIND_LABEL[l.kind]}
 </span>
 <Button
 variant="ghost"
 size="sm"
 className="h-7 gap-1 px-2 text-[11px] text-destructive hover:text-destructive"
 onClick={() => handleRemove(l.sourceId)}
 aria-label={`Remove layer ${l.name}`}
 >
 <Trash2 className="h-3 w-3" /> remove
 </Button>
 </div>
 <div className="flex items-center gap-2 pt-1.5">
 <span className="text-[10px] uppercase tracking-wide text-muted-foreground">opacity</span>
 <Slider
 value={[l.opacity]}
 min={0}
 max={1}
 step={0.05}
 onValueChange={(v) => handleOpacity(l.sourceId, v[0] ?? 1)}
 className="flex-1"
 aria-label={`Opacity for ${l.name}`}
 />
 <span className="w-9 text-right font-mono text-[10px] text-muted-foreground">{Math.round(l.opacity * 100)}%</span>
 </div>
 {l.error && (
 <p className="pt-1.5 text-[11px] leading-snug text-amber-700 dark:text-amber-400">
 tiles failing: {l.error}
 </p>
 )}
 <p className="truncate pt-1 text-[10px] text-muted-foreground" title={l.tileUrl}>
 {l.tileUrl}
 </p>
 <p className="truncate pt-0.5 text-[10px] text-muted-foreground" title={l.attribution}>
 &copy; {l.attribution}
 </p>
 </li>
 ))}
 </ul>
 )}
 </div>
 </DialogContent>
 </Dialog>
 )
}
