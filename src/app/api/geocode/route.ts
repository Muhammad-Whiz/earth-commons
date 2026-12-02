import dns from "node:dns";
import { NextRequest, NextResponse } from 'next/server'
import { getApiKey } from '@/lib/keys'

dns.setDefaultResultOrder("ipv4first");

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// Geocoder proxy with a resilient two-provider chain:
// 1. Geoapify (owner key via Key Vault / env), reliable, 3k credits/day free
// 2. OSM Nominatim (keyless, fair-use), fallback when the key is missing or fails
// Results are normalized to {name, lat, lon, type} + honest `source`.
const cache = new Map<string, { t: number; data: unknown }>()
const hits = new Map<string, { count: number; window: number }>()
const CACHE_TTL = 5 * 60 * 1000
const RATE_LIMIT = 60
const RATE_WINDOW = 60 * 1000

function rateLimited(ip: string): boolean {
 const now = Date.now()
 const rec = hits.get(ip)
 if (!rec || now - rec.window > RATE_WINDOW) {
 hits.set(ip, { count: 1, window: now })
 return false
 }
 rec.count += 1
 return rec.count > RATE_LIMIT
}

interface GeoResult {
 name: string
 lat: number
 lon: number
 type: string
}

async function geoapifySearch(q: string): Promise<GeoResult[] | null> {
 const key = await getApiKey('geoapify')
 if (!key) return null
 const url = new URL('https://api.geoapify.com/v1/geocode/search')
 url.searchParams.set('text', q)
 url.searchParams.set('limit', '8')
 url.searchParams.set('apiKey', key)
 const res = await fetch(url, { signal: AbortSignal.timeout(10_000) })
 if (!res.ok) throw new Error(`geoapify ${res.status}`)
 const raw = (await res.json()) as {
 features?: Array<{
 properties?: {
 name?: string
 formatted?: string
 lat?: number
 lon?: number
 result_type?: string
 street?: string
 city?: string
 state?: string
 country?: string
 }
 }>
 }
 return (raw.features ?? [])
 .map((f) => {
 const p = f.properties ?? {}
 const name =
 p.formatted ??
 [p.name, p.street, p.city, p.state, p.country].filter(Boolean).join(', ')
 return {
 name: name || 'unknown place',
 lat: typeof p.lat === 'number' ? p.lat : NaN,
 lon: typeof p.lon === 'number' ? p.lon : NaN,
 type: p.result_type ?? 'place',
 }
 })
 .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lon))
}

async function nominatimSearch(q: string): Promise<GeoResult[]> {
 const url = new URL('https://nominatim.openstreetmap.org/search')
 url.searchParams.set('q', q)
 url.searchParams.set('format', 'jsonv2')
 url.searchParams.set('limit', '8')
 url.searchParams.set('addressdetails', '0')
 const res = await fetch(url, {
 headers: {
 'User-Agent': 'EARTH-COMMONS/0.1 (educational GIS platform; contact: muhammadwhizz@gmail.com)',
 'Accept-Language': 'en',
 },
 signal: AbortSignal.timeout(10_000),
 })
 if (!res.ok) throw new Error(`nominatim ${res.status}`)
 const raw = (await res.json()) as Array<{ display_name: string; lat: string; lon: string; type: string }>
 return raw.map((r) => ({
 name: r.display_name,
 lat: parseFloat(r.lat),
 lon: parseFloat(r.lon),
 type: r.type,
 }))
}

export async function GET(req: NextRequest) {
 const ip = req.headers.get('x-forwarded-for')?.split(',')[0] ?? 'local'
 if (rateLimited(ip)) {
 return NextResponse.json({ error: 'rate limited' }, { status: 429 })
 }

 const q = req.nextUrl.searchParams.get('q')?.trim() ?? ''
 if (!q || q.length > 100) {
 return NextResponse.json({ error: 'invalid query' }, { status: 400 })
 }

 const key = `geocode:${q}`
 const cached = cache.get(key)
 if (cached && Date.now() - cached.t < CACHE_TTL) {
 return NextResponse.json(cached.data)
 }

 const errors: string[] = []

 // 1) Geoapify (owner key), skip silently when no key is configured
 try {
 const results = await geoapifySearch(q)
 if (results) {
 const data = { results, source: 'Geoapify' }
 if (results.length > 0) {
 cache.set(key, { t: Date.now(), data })
 return NextResponse.json(data)
 }
 errors.push('geoapify: 0 results')
 }
 } catch (e) {
 errors.push(`geoapify: ${e instanceof Error ? e.message : 'failed'}`)
 }

 // 2) Nominatim fallback
 try {
 const results = await nominatimSearch(q)
 const data = { results, source: 'OpenStreetMap Nominatim' }
 if (results.length > 0) {
 cache.set(key, { t: Date.now(), data })
 }
 return NextResponse.json(data)
 } catch (e) {
 errors.push(`nominatim: ${e instanceof Error ? e.message : 'failed'}`)
 return NextResponse.json(
 { error: 'geocoding unavailable', detail: errors.join(' | ') },
 { status: 502 }
 )
 }
}
