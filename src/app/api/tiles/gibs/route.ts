import { NextRequest, NextResponse } from 'next/server'
import sharp from 'sharp'

// Server-side tile proxy for NASA EOSDIS GIBS WMTS.
//
// Why it exists: GIBS serves true-color imagery as 4:2:0 chroma-subsampled
// baseline JPEGs. Some decode paths (software rasterizers, certain GPU driver
// stacks) garble those tiles into black diagonal wedges even though the bytes
// are valid. Re-encoding to 4:4:4 chroma server-side removes the artifact on
// every device without touching the data itself.
//
// Honesty rules: this is a pure re-encode of the exact upstream tile. No
// caching of stale content beyond the documented windows, no invented tiles:
// upstream failures pass through as 502 so the client's underlay shows.

export const dynamic = 'force-dynamic'
export const maxDuration = 30

const GIBS_BASE = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857'

/** strict layer whitelist: id -> upstream endpoint, matrix set, source format */
const LAYERS: Record<string, { endpoint: 'best' | 'nrt'; matrix: string; ext: 'jpeg' | 'png'; noTime?: boolean }> = {
  modis_terra: { endpoint: 'best', matrix: 'GoogleMapsCompatible_Level9', ext: 'jpeg' },
  viirs_snpp: { endpoint: 'best', matrix: 'GoogleMapsCompatible_Level9', ext: 'jpeg' },
  viirs_noaa20: { endpoint: 'nrt', matrix: 'GoogleMapsCompatible_Level9', ext: 'jpeg' },
  modis_lst: { endpoint: 'best', matrix: 'GoogleMapsCompatible_Level7', ext: 'png' },
  cloud_fraction: { endpoint: 'best', matrix: 'GoogleMapsCompatible_Level6', ext: 'png' },
  goes_fire: { endpoint: 'best', matrix: 'GoogleMapsCompatible_Level7', ext: 'png' },
  blue_marble: { endpoint: 'best', matrix: 'GoogleMapsCompatible_Level8', ext: 'jpeg', noTime: true },
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** tiles from the last N days can still be corrected upstream: shorter cache */
const RECENT_MS = 3 * 86_400_000

function intParam(v: string | null): number | null {
  if (v === null || !/^\d{1,3}$/.test(v)) return null
  const n = Number(v)
  return Number.isSafeInteger(n) ? n : null
}

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams
  const layerId = p.get('layer') ?? ''
  const cfg = LAYERS[layerId]
  if (!cfg) {
    return NextResponse.json({ error: `unknown layer ${layerId}` }, { status: 400 })
  }

  const z = intParam(p.get('z'))
  const x = intParam(p.get('x'))
  const y = intParam(p.get('y'))
  if (z === null || x === null || y === null || z > 9) {
    return NextResponse.json({ error: 'invalid tile coordinates' }, { status: 400 })
  }
  const n = 1 << z
  if (x >= n || y >= n) {
    return NextResponse.json({ error: 'tile outside matrix' }, { status: 400 })
  }

  let date = ''
  if (cfg.noTime) {
    date = 'default'
  } else {
    const d = p.get('date') ?? ''
    if (!DATE_RE.test(d)) {
      return NextResponse.json({ error: 'date must be YYYY-MM-DD' }, { status: 400 })
    }
    date = d
  }

  const upstream = `${GIBS_BASE}/${cfg.endpoint}/${layerUpstreamPath(layerId)}/default/${date}/${cfg.matrix}/${z}/${y}/${x}.${cfg.ext}`

  let body: ArrayBuffer
  try {
    const res = await fetch(upstream, { signal: AbortSignal.timeout(12_000) })
    if (!res.ok) {
      return new NextResponse(null, { status: 502 })
    }
    body = await res.arrayBuffer()
  } catch {
    return new NextResponse(null, { status: 502 })
  }

  // re-encode: jpeg sources become 4:4:4 (no more decode artifacts), png
  // overlays keep their alpha untouched
  let out: Buffer
  try {
    if (cfg.ext === 'jpeg') {
      out = await sharp(Buffer.from(body)).jpeg({ quality: 90, chromaSubsampling: '4:4:4' }).toBuffer()
    } else {
      out = await sharp(Buffer.from(body)).png().toBuffer()
    }
  } catch {
    // un-decodable upstream payload (rare error blobs): pass through as failure
    return new NextResponse(null, { status: 502 })
  }

  const age = cfg.noTime ? Infinity : Date.now() - new Date(`${date}T00:00:00Z`).getTime()
  const cache = cfg.noTime || age > RECENT_MS
    ? 'public, max-age=86400, s-maxage=2592000, immutable'
    : 'public, max-age=3600, s-maxage=86400'

  return new NextResponse(new Uint8Array(out), {
    status: 200,
    headers: {
      'Content-Type': cfg.ext === 'jpeg' ? 'image/jpeg' : 'image/png',
      'Cache-Control': cache,
      'X-Data-Source': 'NASA EOSDIS GIBS (re-encoded proxy)',
    },
  })
}

/** client layer id -> upstream GIBS layer name */
function layerUpstreamPath(id: string): string {
  switch (id) {
    case 'modis_terra': return 'MODIS_Terra_CorrectedReflectance_TrueColor'
    case 'viirs_snpp': return 'VIIRS_SNPP_CorrectedReflectance_TrueColor'
    case 'viirs_noaa20': return 'VIIRS_NOAA20_CorrectedReflectance_TrueColor_v2.1_NRT'
    case 'modis_lst': return 'MODIS_Terra_Land_Surface_Temp_Day'
    case 'cloud_fraction': return 'MODIS_Terra_Cloud_Fraction_Day'
    case 'goes_fire': return 'GOES-East_ABI_FireTemp'
    case 'blue_marble': return 'BlueMarble_NextGeneration'
    default: return id
  }
}
