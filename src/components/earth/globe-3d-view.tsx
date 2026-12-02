'use client'

// Earth 3D: CesiumJS globe (Phase 7, visually upgraded).
// Runs keyless: Esri World Imagery tiles + ArcGIS World Elevation terrain (both
// free public services, attributed in the status card). Day/night lighting and
// ground atmosphere are on. The Cesium ion token (Key Vault) still auto-upgrades
// geocoder + buildings the moment it returns.
//
// Loader note: CesiumJS is loaded from its own pre-bundled build in /cesium
// (copied from node_modules by scripts/cesium-assets.mjs on postinstall) via a
// script tag; bundling the npm ESM through Turbopack breaks on its worker graph.
import { useEffect, useRef, useState } from 'react'
import type * as CesiumTypes from 'cesium'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Loader2,
  Mountain,
  MountainSnow,
  MapPin,
  Satellite,
  Map as MapIcon,
  Globe2,
  SunMedium,
  Check,
  Copy,
} from 'lucide-react'
import { useUI } from '@/lib/store'
import { initCesiumGlobe, setGlobeImagery, type GlobeInitResult } from '@/lib/cesium-globe'

type CesiumGlobal = typeof import('cesium')

type ImageryKind = 'satellite' | 'street' | 'bluemarble'

type CameraReading = { lat: number; lon: number; heightKm: number }

// camera readout + display format: lat/lon 4 dp, height in km with 1 decimal
function formatCameraReadout(c: CameraReading): string {
  return `${c.lat.toFixed(4)}, ${c.lon.toFixed(4)}, ${c.heightKm.toFixed(1)} km`
}

const IMAGERY_OPTIONS: { id: ImageryKind; label: string; icon: React.ReactNode }[] = [
  { id: 'satellite', label: 'Satellite', icon: <Satellite className="h-3.5 w-3.5" /> },
  { id: 'street', label: 'Streets', icon: <MapIcon className="h-3.5 w-3.5" /> },
  { id: 'bluemarble', label: 'Blue Marble', icon: <Globe2 className="h-3.5 w-3.5" /> },
]

export function Globe3DView() {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const viewerRef = useRef<InstanceType<CesiumGlobal['Viewer']> | null>(null)
  const cesiumRef = useRef<CesiumGlobal | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [terrainState, setTerrainState] = useState<'ready' | 'unavailable' | null>(null)
  const [renderUnavailable, setRenderUnavailable] = useState(false)
  const [lighting, setLighting] = useState(false)
  const [imagery, setImagery] = useState<ImageryKind>('satellite')
  // camera position readout (controls overlay): postRender writes into the span
  // ref, throttled to ~4/s, so flying the globe never re-renders React
  const camReadoutRef = useRef<HTMLSpanElement | null>(null)
  const lastCamRef = useRef<CameraReading | null>(null)
  const camThrottleRef = useRef(Number.NEGATIVE_INFINITY)
  const postRenderRemoveRef = useRef<(() => void) | null>(null)
  const camCopiedTimerRef = useRef<number | null>(null)
  const [camCopied, setCamCopied] = useState(false)
  const mapCenter = useUI((s) => s.mapCenter)
  const pendingFlyTo = useUI((s) => s.pendingFlyTo)

  useEffect(() => {
    let cancelled = false
    let result: GlobeInitResult | null = null

    async function init() {
      try {
        result = await initCesiumGlobe(containerRef.current as HTMLElement, {
          sceneModePicker: true,
          infoBox: true,
          navigationHelpButton: true,
          onTerrain: (t) => setTerrainState(t),
          onRenderUnavailable: () => setRenderUnavailable(true),
        })
        if (cancelled) {
          result.viewer.destroy()
          return
        }
        viewerRef.current = result.viewer
        cesiumRef.current = result.Cesium
        // camera position readout: postRender fires every frame, so guard to
        // ~4 updates/s and paint the span ref directly (no React state churn)
        const globeViewer = result.viewer
        const globeCesium = result.Cesium
        postRenderRemoveRef.current = globeViewer.scene.postRender.addEventListener(() => {
          const now = performance.now()
          if (now - camThrottleRef.current < 250) return
          camThrottleRef.current = now
          try {
            const carto = globeViewer.camera.positionCartographic
            const reading: CameraReading = {
              lat: globeCesium.Math.toDegrees(carto.latitude),
              lon: globeCesium.Math.toDegrees(carto.longitude),
              heightKm: carto.height / 1000,
            }
            lastCamRef.current = reading
            const el = camReadoutRef.current
            if (el) el.textContent = formatCameraReadout(reading)
          } catch {
            // viewer tearing down mid-frame: degrade silently
          }
        })
        // start over the shared 2D viewport
        result.viewer.camera.flyTo({
          destination: result.Cesium.Cartesian3.fromDegrees(
            mapCenter.lng,
            mapCenter.lat,
            8_000_000
          ),
          duration: 0,
        })
        setStatus('ready')
      } catch (e) {
        console.error('[globe3d] init failed:', e)
        if (!cancelled) {
          setErrorMsg(e instanceof Error ? e.message.slice(0, 200) : 'Unknown error')
          setStatus('error')
        }
      }
    }

    init()
    return () => {
      cancelled = true
      postRenderRemoveRef.current?.()
      postRenderRemoveRef.current = null
      if (camCopiedTimerRef.current !== null) {
        window.clearTimeout(camCopiedTimerRef.current)
        camCopiedTimerRef.current = null
      }
      result?.viewer.destroy()
      viewerRef.current = null
    }
  }, [])

  // fly when Intelligence/other departments request it
  useEffect(() => {
    const viewer = viewerRef.current
    const Cesium = cesiumRef.current
    if (!viewer || !Cesium || !pendingFlyTo) return
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(
        pendingFlyTo.lng,
        pendingFlyTo.lat,
        Math.max(200_000, 40_000_000 / Math.pow(2, pendingFlyTo.zoom ?? 6))
      ),
      duration: 2,
    })
    useUI.getState().clearPendingFlyTo()
  }, [pendingFlyTo, status])

  // ---- imagery switching (all keyless, real services)
  const switchImagery = (kind: ImageryKind) => {
    const viewer = viewerRef.current
    const Cesium = cesiumRef.current
    if (!viewer || !Cesium) return
    if (setGlobeImagery(viewer, Cesium, kind)) setImagery(kind)
  }

  // ---- day/night terminator toggle
  const toggleLighting = () => {
    const viewer = viewerRef.current
    if (!viewer) return
    const next = !lighting
    viewer.scene.globe.enableLighting = next
    setLighting(next)
  }

  // ---- camera readout copy: "lat, lon, heightKm" exactly as read
  const copyCamera = async () => {
    const c = lastCamRef.current
    if (!c || !viewerRef.current || viewerRef.current.isDestroyed?.()) return
    const text = `${c.lat.toFixed(4)}, ${c.lon.toFixed(4)}, ${c.heightKm.toFixed(1)}`
    try {
      await navigator.clipboard.writeText(text)
      setCamCopied(true)
      if (camCopiedTimerRef.current !== null) window.clearTimeout(camCopiedTimerRef.current)
      camCopiedTimerRef.current = window.setTimeout(() => setCamCopied(false), 2000)
    } catch {
      // clipboard unavailable: degrade silently, the readout stays usable on screen
    }
  }

  // ---- fly-through tours: scripted camera sequences with narration (real coordinates)
  const [tourName, setTourName] = useState<string | null>(null)
  const [tourNarration, setTourNarration] = useState<string | null>(null)
  const tourTimersRef = useRef<number[]>([])

  const TOURS: {
    name: string
    steps: { lon: number; lat: number; height: number; heading: number; pitch: number; say: string; holdMs: number }[]
  }[] = [
    {
      name: 'Everest fly-through',
      steps: [
        { lon: 86.925, lat: 27.94, height: 24_000, heading: 0, pitch: -25, say: 'Approaching the Khumbu valley. Mount Everest (8,849 m) sits on the Nepal-China border.', holdMs: 5200 },
        { lon: 86.925, lat: 27.9881, height: 12_000, heading: 35, pitch: -35, say: 'The summit pyramid. First surveyed as Peak XV in 1856; named after Sir George Everest in 1865.', holdMs: 5200 },
        { lon: 86.85, lat: 28.0, height: 9_000, heading: 120, pitch: -20, say: 'Looking back across the Mahalangur Himal: Lhotse (8,516 m) is the fourth-highest mountain on Earth.', holdMs: 5200 },
      ],
    },
    {
      name: 'Grand Canyon fly-through',
      steps: [
        { lon: -112.1, lat: 36.0, height: 18_000, heading: 0, pitch: -30, say: 'The Grand Canyon: 446 km of the Colorado River carved through Proterozoic-to-Permian rock.', holdMs: 5200 },
        { lon: -112.1, lat: 36.1, height: 8_000, heading: 90, pitch: -40, say: 'Up to 1.8 km deep and up to 29 km wide. The exposed rock records nearly 2 billion years of Earth history.', holdMs: 5200 },
        { lon: -111.8, lat: 36.2, height: 14_000, heading: 200, pitch: -25, say: 'The canyon became a national park in 1919. With keyless global terrain on, the relief you see is real elevation data.', holdMs: 5200 },
      ],
    },
    {
      name: 'Mount Fuji fly-through',
      steps: [
        { lon: 138.7274, lat: 35.3, height: 16_000, heading: 0, pitch: -30, say: 'Mount Fuji (3,776 m), Japans highest peak: an active stratovolcano last erupting in 1707 (Hoei eruption).', holdMs: 5200 },
        { lon: 138.7274, lat: 35.3606, height: 8_500, heading: 45, pitch: -35, say: 'The symmetrical cone is sacred in Shinto belief; climbers have summited here for centuries.', holdMs: 5200 },
        { lon: 138.6, lat: 35.4, height: 12_000, heading: 250, pitch: -20, say: 'Lake Kawaguchi and the Fuji Five Lakes region, formed by past lava flows damming the valleys.', holdMs: 5200 },
      ],
    },
  ]

  const runTour = (t: (typeof TOURS)[number]) => {
    const viewer = viewerRef.current
    const Cesium = cesiumRef.current
    if (!viewer || !Cesium || viewer.isDestroyed?.()) return
    tourTimersRef.current.forEach((id) => clearTimeout(id))
    tourTimersRef.current = []
    setTourName(t.name)
    let delay = 0
    for (const st of t.steps) {
      const timer = window.setTimeout(() => {
        setTourNarration(st.say)
        viewer.camera.flyTo({
          destination: Cesium.Cartesian3.fromDegrees(st.lon, st.lat, st.height),
          orientation: {
            heading: Cesium.Math.toRadians(st.heading),
            pitch: Cesium.Math.toRadians(st.pitch),
            roll: 0,
          },
          duration: 4,
        })
      }, delay)
      delay += st.holdMs
      tourTimersRef.current.push(timer)
    }
    const end = window.setTimeout(() => setTourNarration(null), delay + 1000)
    tourTimersRef.current.push(end)
  }

  useEffect(() => {
    return () => {
      tourTimersRef.current.forEach((id) => clearTimeout(id))
    }
  }, [])

  return (
    <div className="flex-1 flex flex-col min-h-0 px-2 sm:px-4 pb-4 gap-3 lg:flex-row">
      <div className="flex-1 min-h-0 relative rounded-xl overflow-hidden border bg-muted shadow-sm">
        <div ref={containerRef} className="absolute inset-0" />
        {status === 'loading' && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading CesiumJS globe…
          </div>
        )}
        {status === 'error' && (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-destructive">
            Cesium failed to load: {errorMsg}
          </div>
        )}
        {status === 'ready' && (
          <div className="absolute top-2 left-2 flex flex-wrap gap-1.5 max-w-[calc(100%-1rem)]">
            {IMAGERY_OPTIONS.map((o) => (
              <Button
                key={o.id}
                size="sm"
                variant={imagery === o.id ? 'default' : 'outline'}
                className="h-7 px-2.5 text-xs bg-background/85 backdrop-blur"
                onClick={() => switchImagery(o.id)}
                aria-pressed={imagery === o.id}
              >
                {o.icon} {o.label}
              </Button>
            ))}
            <Button
              size="sm"
              variant={lighting ? 'default' : 'outline'}
              className="h-7 px-2.5 text-xs bg-background/85 backdrop-blur"
              onClick={toggleLighting}
              aria-pressed={lighting}
            >
              <SunMedium className="h-3.5 w-3.5" /> Day/Night
            </Button>
            <div className="flex items-center gap-1 rounded-lg border bg-background/85 backdrop-blur px-1.5 py-1 shadow-sm">
              <span
                ref={camReadoutRef}
                aria-label="Camera position: latitude, longitude, height in kilometers"
                className="px-0.5 font-mono text-[10px] tnum text-muted-foreground"
              >
                camera position pending
              </span>
              <Button
                size="sm"
                variant="ghost"
                className="h-5 w-5 p-0"
                onClick={() => void copyCamera()}
                aria-label="Copy camera position"
              >
                {camCopied ? <Check className="h-3 w-3 text-primary" /> : <Copy className="h-3 w-3" />}
              </Button>
            </div>
          </div>
        )}
        {status === 'ready' && renderUnavailable && (
          <div className="absolute inset-x-4 bottom-4">
            <div className="rounded-xl border bg-background/95 backdrop-blur px-3 py-2 text-xs text-muted-foreground shadow-sm">
              <span className="font-medium text-foreground">3D globe notice:</span> this device cannot rasterize the Cesium globe surface (software GPU or blocked WebGL). The controls still work; on a hardware-accelerated browser the globe renders with satellite imagery and terrain.
            </div>
          </div>
        )}
      </div>

      <aside className="w-full lg:w-72 shrink-0 space-y-3">
        <Card className="rounded-xl">
          <CardHeader className="pb-1">
            <CardTitle className="text-sm">Earth 3D, honest status</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-muted-foreground">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1">
                <Satellite className="h-3 w-3" /> Satellite imagery
              </span>
              <Badge variant="default">LIVE, keyless</Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1">
                <MountainSnow className="h-3 w-3" /> Global terrain
              </span>
              {terrainState === 'ready' ? (
                <Badge variant="default">LIVE, keyless</Badge>
              ) : terrainState === 'unavailable' ? (
                <Badge variant="outline">ArcGIS unreachable, ellipsoid</Badge>
              ) : (
                <Badge variant="outline">checking…</Badge>
              )}
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="shrink-0">Globe rasterization</span>
              {renderUnavailable ? (
                <Badge variant="outline" className="text-right leading-tight">
                  software GPU on this device
                </Badge>
              ) : (
                <Badge variant="default">LIVE</Badge>
              )}
            </div>
            <div className="flex items-center justify-between">
              <span>OSM buildings / ion geocoder</span>
              <Badge variant="outline">needs ion token</Badge>
            </div>
            <p>
              The globe runs fully keyless: Esri World Imagery + ArcGIS elevation
              (both attributed), day-night lighting on. When the Cesium ion token is
              re-added to the environment, OSM buildings and the ion geocoder switch
              on automatically, no code change needed.
            </p>
          </CardContent>
        </Card>
        <Card className="rounded-xl">
          <CardHeader className="pb-1">
            <CardTitle className="text-sm flex items-center gap-1">
              <Mountain className="h-4 w-4 text-primary" /> Try it
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground space-y-1.5">
            <p className="flex items-start gap-1.5">
              <MapPin className="h-3 w-3 mt-0.5 shrink-0" />
              Ask Earth Intelligence for a place and press View on map, the globe flies
              there too when you are in this department.
            </p>
            <p>
              Drag to rotate; scroll to zoom; right-drag or ctrl-drag to tilt and see
              real relief on Everest, Fuji and the Grand Canyon.
            </p>
          </CardContent>
        </Card>
        <Card className="rounded-xl">
          <CardHeader className="pb-1">
            <CardTitle className="text-sm flex items-center gap-1">
              <Mountain className="h-4 w-4 text-primary" /> Fly-through tours
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {TOURS.map((t) => (
              <Button
                key={t.name}
                size="sm"
                variant={tourName === t.name ? 'default' : 'outline'}
                className="w-full justify-start text-xs"
                onClick={() => runTour(t)}
              >
                {t.name}
              </Button>
            ))}
            {tourNarration && (
              <p
                className="text-xs text-muted-foreground rounded-lg border p-2 bg-muted/40"
                role="status"
              >
                {tourNarration}
              </p>
            )}
          </CardContent>
        </Card>
      </aside>
    </div>
  )
}
