import { NextRequest, NextResponse } from 'next/server'
import sharp from 'sharp'
import { rateLimit } from '@/lib/api-guard'
import { getSharedCache, putSharedCache } from '@/lib/source-cache'

// Real archive pixel probe: fetches the actual NASA EOSDIS GIBS tile that
// covers a point for a date, decodes it server-side and returns the exact
// pixel color under the coordinates. Phase 11 shipped honest archive deep
// links (Copernicus Browser / NASA Worldview) because "no fake pixel hosting
// claims"; this is the real read behind those links where GIBS serves tiles.
// Nothing invented: upstream statuses pass through verbatim, no-data pixels
// are reported as no-data (never zeroed), and every heuristic is labeled as
// a heuristic.

export const dynamic = 'force-dynamic'
export const maxDuration = 30

const GIBS_BASE = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857'
const TILE_PX = 256
const TILE_ZOOM = 9

type LayerDef = {
  id: string
  title: string
  sensor: string
  gibsLayer: string
  endpoint: 'best' | 'nrt'
  matrix: string
  ext: 'jpeg' | 'png'
  minDate: string
  maxDaysAgo: number | null // null: as old as minDate
  defaultDaysAgo: number // default probe date (best archive fills dates with a lag: measured 404 within the last 4-6 days)
  ndvi: boolean
}

/** strict layer whitelist; ids and upstream paths mirror the tile proxy + Time Machine */
const LAYERS: Record<string, LayerDef> = {
  'modis-terra-true': {
    id: 'modis-terra-true',
    title: 'MODIS Terra corrected reflectance true color',
    sensor: 'MODIS (Terra)',
    gibsLayer: 'MODIS_Terra_CorrectedReflectance_TrueColor',
    endpoint: 'best',
    matrix: 'GoogleMapsCompatible_Level9',
    ext: 'jpeg',
    minDate: '2002-03-01',
    maxDaysAgo: null,
    defaultDaysAgo: 7,
    ndvi: false,
  },
  'modis-terra-721': {
    id: 'modis-terra-721',
    title: 'MODIS Terra corrected reflectance bands 7-2-1 (false color)',
    sensor: 'MODIS (Terra)',
    gibsLayer: 'MODIS_Terra_CorrectedReflectance_Bands721',
    endpoint: 'best',
    matrix: 'GoogleMapsCompatible_Level9',
    ext: 'jpeg',
    minDate: '2002-03-01',
    maxDaysAgo: null,
    defaultDaysAgo: 7,
    ndvi: true,
  },
  'viirs-noaa20-true': {
    id: 'viirs-noaa20-true',
    title: 'VIIRS NOAA-20 corrected reflectance true color (NRT)',
    sensor: 'VIIRS (NOAA-20)',
    gibsLayer: 'VIIRS_NOAA20_CorrectedReflectance_TrueColor_v2.1_NRT',
    endpoint: 'nrt',
    matrix: 'GoogleMapsCompatible_Level9',
    ext: 'jpeg',
    minDate: '2018-01-05',
    maxDaysAgo: 90,
    defaultDaysAgo: 1,
    ndvi: false,
  },
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10)
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 86_400_000)
}

function lonToTileX(lon: number, z: number): number {
  return ((lon + 180) / 360) * (1 << z)
}

function latToTileY(lat: number, z: number): number {
  const rad = (lat * Math.PI) / 180
  return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * (1 << z)
}

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  const rl = rateLimit(`archive-pixel:${ip}`, 30, 60000)
  if (!rl.ok) {
    return NextResponse.json(
      { error: `rate limit exceeded (30/min), retry after ${rl.retryAfterSec}s` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec ?? 60) } },
    )
  }

  const lat = Number(p.get('lat'))
  const lon = Number(p.get('lon'))
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return NextResponse.json({ error: 'lat/lon required and within range' }, { status: 400 })
  }

  const layerKey = p.get('layer') ?? 'modis-terra-721'
  const layer = LAYERS[layerKey]
  if (!layer) {
    return NextResponse.json(
      { error: `unknown layer ${layerKey}; available: ${Object.keys(LAYERS).join(', ')}` },
      { status: 400 },
    )
  }

  const todayIso = toIsoDate(new Date())
  const yesterdayIso = toIsoDate(new Date(Date.now() - 86_400_000))
  const date = p.get('date') || toIsoDate(new Date(Date.now() - layer.defaultDaysAgo * 86_400_000))
  if (!DATE_RE.test(date) || !Number.isFinite(Date.parse(date))) {
    return NextResponse.json({ error: 'date must be YYYY-MM-DD' }, { status: 400 })
  }
  if (date >= todayIso) {
    return NextResponse.json(
      { error: `date ${date} is not probeable yet: today's global mosaics are not complete; probe ${yesterdayIso} or earlier` },
      { status: 400 },
    )
  }
  if (date < layer.minDate) {
    return NextResponse.json(
      { error: `date ${date} is before this sensor's coverage start ${layer.minDate} (${layer.sensor})` },
      { status: 400 },
    )
  }
  const ageDays = daysBetween(date, todayIso)
  if (layer.maxDaysAgo !== null && ageDays > layer.maxDaysAgo) {
    return NextResponse.json(
      { error: `date ${date} is outside the NRT window (${layer.maxDaysAgo} days); use a MODIS Terra layer for older dates` },
      { status: 400 },
    )
  }

  const cacheKey = `archive-pixel:v1:${layer.id}:${date}:${TILE_ZOOM}:${lat.toFixed(4)}:${lon.toFixed(4)}`
  const cached = await getSharedCache(cacheKey)
  if (cached) {
    return NextResponse.json({ ...(cached.data as Record<string, unknown>), cached: true })
  }

  const xf = lonToTileX(lon, TILE_ZOOM)
  const yf = latToTileY(lat, TILE_ZOOM)
  const tx = Math.min(2 ** TILE_ZOOM - 1, Math.max(0, Math.floor(xf)))
  const ty = Math.min(2 ** TILE_ZOOM - 1, Math.max(0, Math.floor(yf)))
  const px = Math.min(TILE_PX - 1, Math.floor((xf - tx) * TILE_PX))
  const py = Math.min(TILE_PX - 1, Math.floor((yf - ty) * TILE_PX))

  const upstream = `${GIBS_BASE}/${layer.endpoint}/${layer.gibsLayer}/default/${date}/${layer.matrix}/${TILE_ZOOM}/${ty}/${tx}.${layer.ext}`

  const t0 = Date.now()
  let status = 0
  let tile: Buffer | null = null
  let upstreamError: string | null = null
  try {
    const res = await fetch(upstream, { signal: AbortSignal.timeout(12_000) })
    status = res.status
    if (res.ok) {
      tile = Buffer.from(await res.arrayBuffer())
    } else if (res.status === 404) {
      upstreamError =
        `GIBS returned 404 for ${date}: the date is outside the published range for this layer or the tile is not produced`
      if (layer.endpoint === 'best' && ageDays <= 7) {
        upstreamError +=
          ' (the best archive typically fills a date within about a week: try an earlier date, or the VIIRS NOAA-20 NRT layer for imagery from the last few days)'
      }
    } else {
      upstreamError = `GIBS returned HTTP ${res.status} verbatim for this tile`
    }
  } catch (err) {
    status = 0
    upstreamError = `GIBS fetch failed: ${(err as Error).message}`
  }
  const latencyMs = Date.now() - t0

  const base = {
    lat,
    lon,
    date,
    layer: layer.id,
    layerTitle: layer.title,
    sensor: layer.sensor,
    tileZoom: TILE_ZOOM,
    resolutionNote: `tile zoom ${TILE_ZOOM} is about 300 m per pixel at the equator (native sensor resolution: ${layer.id === 'viirs-noaa20-true' ? '375 m VIIRS' : '250 m MODIS'}); the pixel covers a wider footprint at higher latitudes`,
    tile: { z: TILE_ZOOM, x: tx, y: ty },
    upstream: { status, latencyMs },
    fetchedAt: Date.now(),
  }

  if (!tile) {
    const payload = { ...base, available: false, reason: upstreamError, rgb: null, alpha: null, ndvi: null, qualityNotes: [] as string[], cached: false }
    if (status === 404 || status === 204) {
      // honest negative that is stable: cache it so repeat clicks are fast
      await putSharedCache(cacheKey, payload, ageDays > 3 ? 86_400_000 : 3_600_000)
    }
    return NextResponse.json(payload, { status: 200 })
  }

  let raw: { data: Buffer; info: sharp.OutputInfo }
  try {
    raw = await sharp(tile).raw().toBuffer({ resolveWithObject: true })
  } catch (err) {
    const payload = { ...base, available: false, reason: `tile decode failed: ${(err as Error).message}`, rgb: null, alpha: null, ndvi: null, qualityNotes: [] as string[], cached: false }
    return NextResponse.json(payload, { status: 200 })
  }

  const ch = raw.info.channels
  const w = raw.info.width
  const idx = (py * w + px) * ch
  const r = raw.data[idx] ?? 0
  const g = raw.data[idx + 1] ?? 0
  const b = raw.data[idx + 2] ?? 0
  const alpha = ch === 4 ? (raw.data[idx + 3] ?? 255) : null

  const qualityNotes: string[] = []
  if (alpha === 0) {
    const payload = { ...base, available: false, reason: 'no data at this pixel (transparent tile area: no overpass or no coverage for this date)', rgb: null, alpha, ndvi: null, qualityNotes, cached: false }
    await putSharedCache(cacheKey, payload, ageDays > 3 ? 86_400_000 : 3_600_000)
    return NextResponse.json(payload, { status: 200 })
  }
  if (r < 8 && g < 8 && b < 8) {
    qualityNotes.push('near-black pixel: polar night, no overpass today, or fill value; treat as no data')
  }
  if (r > 235 && g > 235 && b > 235) {
    qualityNotes.push('near-white pixel: clouds likely (heuristic); any reading is not meaningful under cloud')
  }
  if (b > r && b > g && b > 60) {
    qualityNotes.push('blue-dominant pixel: open water likely (heuristic); vegetation indices are not meaningful over water')
  }

  let ndvi: number | null = null
  if (layer.ndvi) {
    const nir = g // bands 7-2-1 composite renders near infrared into the green channel
    const red = b // ...and the red band into the blue channel
    if (nir + red > 0) {
      ndvi = Math.round(((nir - red) / (nir + red)) * 1000) / 1000
    }
  }

  const payload = {
    ...base,
    available: true,
    rgb: [r, g, b],
    alpha,
    ndvi,
    ndviFormula: layer.ndvi
      ? 'NDVI = (NIR - Red) / (NIR + Red) derived from the MODIS bands 7-2-1 false-color composite (near infrared is rendered as the green channel, red as the blue channel). Only meaningful for cloud-free land pixels.'
      : null,
    qualityNotes,
    cached: false,
  }
  await putSharedCache(cacheKey, payload, ageDays > 3 ? 86_400_000 : 3_600_000)
  return NextResponse.json(payload)
}
