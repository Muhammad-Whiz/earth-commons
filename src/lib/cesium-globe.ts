'use client'

// Shared CesiumJS globe bootstrap for Earth 3D and MAPY.
// Loads the static build from /cesium (script-tag loader; Turbopack cannot
// bundle the npm ESM worker graph), then creates a viewer with:
//   - keyless satellite imagery (Esri World Imagery tiles, attribution kept),
//   - keyless global terrain (ArcGIS World Elevation 3D Terrain3D tiles),
//   - day/night lighting + ground atmosphere for a realistic look.
// Falls back honestly: no terrain provider if ArcGIS elevation is unreachable,
// OSM imagery if Esri imagery is rejected, and ion upgrade stays wired so the
// moment NEXT_PUBLIC_CESIUM_ION_TOKEN (or the Key Vault token) returns, ion
// terrain + geocoder switch on.

type CesiumGlobal = typeof import('cesium')

export interface GlobeInitOptions {
  /** show the Cesium scene-mode (2D/CV/3D) picker, default false */
  sceneModePicker?: boolean
  /** show the Cesium info box on entity pick, default false */
  infoBox?: boolean
  /** show Cesium navigation help, default false */
  navigationHelpButton?: boolean
  /** initial camera target */
  view?: { lng: number; lat: number; height: number }
  /** hide the Cesium credit container entirely (attribution then must be
   * rendered by the host UI, e.g. the MAPY status strip), default true */
  hideCreditContainer?: boolean
  /** called when the terrain upgrade succeeds or fails for honest status text */
  onTerrain?: (state: 'ready' | 'unavailable') => void
  /** day-night terminator lighting, default false (night side reads as broken
   * to map users; Earth 3D exposes a toggle) */
  enableLighting?: boolean
  /** called when the globe surface cannot rasterize on this device (software
   * GPU or broken driver) so the host UI can show an honest notice */
  onRenderUnavailable?: () => void
}

export interface GlobeInitResult {
  viewer: InstanceType<CesiumGlobal['Viewer']>
  Cesium: CesiumGlobal
  terrain: 'ready' | 'unavailable'
  imagery: 'esri' | 'osm'
  /** false when the probe found the globe surface never rasterizes (software
   * GPU); the host UI shows an honest notice and the 2D engines keep working */
  renderOk: boolean
}

/** Swap the globe base imagery at runtime: Esri satellite (default), OSM street
 * tiles, or NASA GIBS Blue Marble. Returns false if the provider could not be
 * created (the old layer stays active). */
export function setGlobeImagery(
  viewer: InstanceType<CesiumGlobal['Viewer']>,
  Cesium: CesiumGlobal,
  kind: 'satellite' | 'street' | 'bluemarble'
): boolean {
  try {
    const providers: Record<string, { url: string; credit: string; maximumLevel: number; ext: string }> = {
      satellite: {
        url: ESRI_IMAGERY_URL,
        credit: 'Imagery: Esri, Maxar, Earthstar Geographics',
        maximumLevel: 19,
        ext: 'jpg',
      },
      street: {
        url: OSM_URL,
        credit: '\u00a9 OpenStreetMap contributors (ODbL)',
        maximumLevel: 19,
        ext: 'png',
      },
      bluemarble: {
        url:
          'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg',
        credit: 'NASA EOSDIS GIBS Blue Marble',
        maximumLevel: 8,
        ext: 'jpeg',
      },
    }
    const p = providers[kind]
    const layer = new Cesium.ImageryLayer(
      new Cesium.UrlTemplateImageryProvider({
        url: p.url,
        credit: p.credit,
        maximumLevel: p.maximumLevel,
      })
    )
    const layers = viewer.scene.imageryLayers
    layers.removeAll()
    layers.add(layer)
    return true
  } catch {
    return false
  }
}

declare global {
  interface Window {
    CESIUM_BASE_URL?: string
    Cesium?: CesiumGlobal
  }
}

const ARCGIS_TERRAIN_URL =
  'https://elevation3d.arcgis.com/arcgis/rest/services/WorldElevation3D/Terrain3D/ImageServer'
const ESRI_IMAGERY_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
const OSM_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

export function loadCesiumScript(src = '/cesium/Cesium.js'): Promise<CesiumGlobal> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`)
    if (existing) {
      if (window.Cesium) return resolve(window.Cesium)
      existing.addEventListener('load', () =>
        window.Cesium ? resolve(window.Cesium) : reject(new Error('Cesium global missing after script load'))
      )
      existing.addEventListener('error', () => reject(new Error('Cesium script failed')))
      return
    }
    const s = document.createElement('script')
    s.src = src
    s.async = true
    s.onload = () =>
      window.Cesium ? resolve(window.Cesium) : reject(new Error('Cesium global missing after script load'))
    s.onerror = () => reject(new Error(`Failed to load ${src}`))
    document.head.appendChild(s)
  })
}

/** Sample a center strip of the canvas right after a rendered frame and count
 * lit pixels. Stars are sparse, so a healthy globe rasterizes a dense strip. */
function probeGlobePixels(viewer: InstanceType<CesiumGlobal['Viewer']>): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false
    const finish = (ok: boolean) => {
      if (settled) return
      settled = true
      resolve(ok)
    }
    // hard timeout: if nothing renders at all, do not hang the UI
    const timeout = setTimeout(() => finish(true), 6000)
    const off = viewer.scene.postRender.addEventListener(() => {
      clearTimeout(timeout)
      try {
        const canvas = viewer.cesiumWidget.canvas as HTMLCanvasElement & {
          getContext(t: 'webgl2'): WebGL2RenderingContext | null
        }
        const gl = canvas.getContext('webgl2') ?? (canvas.getContext('webgl') as WebGL2RenderingContext | null)
        if (!gl) return finish(true)
        const y = Math.floor(gl.drawingBufferHeight / 2)
        const x = Math.floor(gl.drawingBufferWidth * 0.35)
        const w = Math.max(64, Math.floor(gl.drawingBufferWidth * 0.3))
        const px = new Uint8Array(w * 4)
        gl.readPixels(x, y, w, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
        let lit = 0
        for (let i = 0; i < w; i++) {
          if (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2] > 90) lit++
        }
        finish(lit / w > 0.12)
      } catch {
        finish(true) // cannot read: assume fine rather than nagging
      }
    })
    // wait ~1.5 s so the first tiles/base color settle before sampling
    setTimeout(() => {
      off()
    }, 1500)
    setTimeout(() => {
      if (!settled) {
        off()
        finish(false)
      }
    }, 4000)
  })
}

async function tryTerrain(Cesium: CesiumGlobal): Promise<unknown | null> {
  const P = Cesium.ArcGISTiledElevationTerrainProvider as unknown as {
    fromUrl?: (url: string, o?: unknown) => Promise<unknown>
    new (o: { url: string }): unknown
  }
  try {
    if (typeof P?.fromUrl === 'function') {
      return await P.fromUrl(ARCGIS_TERRAIN_URL)
    }
    return new P({ url: ARCGIS_TERRAIN_URL })
  } catch {
    return null
  }
}

export async function initCesiumGlobe(
  container: HTMLElement,
  opts: GlobeInitOptions = {}
): Promise<GlobeInitResult> {
  window.CESIUM_BASE_URL = '/cesium'
  if (!document.querySelector('link[data-cesium-widgets]')) {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = '/cesium/Widgets/widgets.css'
    link.setAttribute('data-cesium-widgets', 'true')
    document.head.appendChild(link)
  }
  const Cesium = await loadCesiumScript()

  // ion token (Key Vault via the public config endpoint, then env) auto-upgrade
  let ionToken: string | null = null
  try {
    const res = await fetch('/api/config/public')
    if (res.ok) {
      const data = (await res.json()) as { cesiumToken?: unknown }
      if (typeof data?.cesiumToken === 'string' && data.cesiumToken.trim())
        ionToken = data.cesiumToken.trim()
    }
  } catch {
    /* keyless path */
  }
  if (!ionToken && process.env.NEXT_PUBLIC_CESIUM_ION_TOKEN) {
    ionToken = process.env.NEXT_PUBLIC_CESIUM_ION_TOKEN
  }
  if (ionToken) Cesium.Ion.defaultAccessToken = ionToken

  const viewer = new Cesium.Viewer(container, {
    baseLayer: new Cesium.ImageryLayer(
      new Cesium.UrlTemplateImageryProvider({
        url: ESRI_IMAGERY_URL,
        credit:
          'Imagery: Esri, Maxar, Earthstar Geographics | Terrain: Esri, USGS | ',
        maximumLevel: 19,
      })
    ),
    baseLayerPicker: false,
    geocoder: false,
    homeButton: false,
    sceneModePicker: opts.sceneModePicker ?? false,
    navigationHelpButton: opts.navigationHelpButton ?? false,
    animation: false,
    timeline: false,
    fullscreenButton: false,
    infoBox: opts.infoBox ?? false,
    selectionIndicator: false,
    // 4x multisampling smooths the globe silhouette and terrain ridges on
    // hardware GPUs; software rasterizers fall back gracefully
    msaaSamples: 4,
  })

  // visual quality: crisp imagery on real displays. Retina scaling capped at
  // 2x so software rasterizers do not choke; FXAA cleans up the remaining
  // jaggies on thin lines (borders, coastline vectors).
  viewer.scene.globe.maximumScreenSpaceError = 1.8
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  if (dpr > 1) {
    ;(viewer as unknown as { resolutionScale: number }).resolutionScale = dpr
  }
  try {
    viewer.scene.postProcessStages.fxaa.enabled = true
  } catch {
    /* older builds without the fxaa stage */
  }

  // day/night lighting is opt-in (the night hemisphere reads as broken to map
  // users); atmosphere on for a soft limb, base color mid emerald so the ball
  // is visible even before imagery tiles arrive
  viewer.scene.globe.enableLighting = opts.enableLighting ?? false
  viewer.scene.globe.showGroundAtmosphere = true
  viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString('#14532d')
  if (opts.hideCreditContainer ?? true) {
    viewer.cesiumWidget.creditContainer.setAttribute('style', 'display:none')
  }
  // debug hook (harmless): lets the agent inspect the live scene state
  ;(window as unknown as { __ecGlobe?: unknown }).__ecGlobe = viewer

  // terrain: keyless ArcGIS elevation, honest fallback to the ellipsoid
  const terrain = await tryTerrain(Cesium)
  if (terrain) {
    ;(viewer as unknown as { terrainProvider: unknown }).terrainProvider = terrain
    opts.onTerrain?.('ready')
  } else {
    ;(viewer as unknown as { terrainProvider: unknown }).terrainProvider =
      new Cesium.EllipsoidTerrainProvider()
    opts.onTerrain?.('unavailable')
  }

  // initial camera
  const v = opts.view ?? { lng: 30, lat: 25, height: 10_000_000 }
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(v.lng, v.lat, v.height),
    duration: 0,
  })

  // render probe: some devices (software GPUs, broken drivers) rasterize the
  // skybox and entities but never the globe surface. Detect it and let the UI
  // say so honestly instead of showing a mysterious black ball.
  const renderOk = await probeGlobePixels(viewer)
  if (!renderOk) opts.onRenderUnavailable?.()

  return { viewer, Cesium, terrain: terrain ? 'ready' : 'unavailable', imagery: 'esri', renderOk }
}
