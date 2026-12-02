import dns from "node:dns";
import { NextRequest, NextResponse } from 'next/server'
import { getApiKey } from '@/lib/keys'

dns.setDefaultResultOrder("ipv4first");

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// Reverse geocoder: Geoapify (owner key) first, OSM Nominatim fallback.
const cache = new Map<string, { t: number; data: unknown }>()
const CACHE_TTL = 5 * 60 * 1000

interface ReverseResult {
 display: string | null
 country?: string
 city?: string
 source: string
}

async function geoapifyReverse(lat: number, lon: number): Promise<ReverseResult | null> {
 const key = await getApiKey('geoapify')
 if (!key) return null
 const url = new URL('https://api.geoapify.com/v1/geocode/reverse')
 url.searchParams.set('lat', String(lat))
 url.searchParams.set('lon', String(lon))
 url.searchParams.set('apiKey', key)
 const res = await fetch(url, { signal: AbortSignal.timeout(10_000) })
 if (!res.ok) throw new Error(`geoapify ${res.status}`)
 const raw = (await res.json()) as {
 features?: Array<{
 properties?: {
 formatted?: string
 country?: string
 city?: string
 town?: string
 village?: string
 state?: string
 }
 }>
 }
 const p = raw.features?.[0]?.properties
 if (!p) return { display: null, source: 'Geoapify' }
 return {
 display: p.formatted ?? null,
 country: p.country,
 city: p.city ?? p.town ?? p.village ?? p.state,
 source: 'Geoapify',
 }
}

async function nominatimReverse(lat: number, lon: number): Promise<ReverseResult> {
 const url = new URL('https://nominatim.openstreetmap.org/reverse')
 url.searchParams.set('lat', String(lat))
 url.searchParams.set('lon', String(lon))
 url.searchParams.set('format', 'jsonv2')
 url.searchParams.set('zoom', '10')
 const res = await fetch(url, {
 headers: {
 'User-Agent': 'EARTH-COMMONS/0.1 (educational GIS platform; contact: muhammadwhizz@gmail.com)',
 'Accept-Language': 'en',
 },
 signal: AbortSignal.timeout(10_000),
 })
 if (!res.ok) throw new Error(`nominatim ${res.status}`)
 const raw = (await res.json()) as {
 display_name?: string
 name?: string
 address?: Record<string, string>
 error?: string
 }
 return {
 display: raw.display_name ?? raw.name ?? null,
 country: raw.address?.country,
 city: raw.address?.city ?? raw.address?.town ?? raw.address?.village ?? raw.address?.state,
 source: 'OpenStreetMap Nominatim',
 }
}

export async function GET(req: NextRequest) {
 const lat = parseFloat(req.nextUrl.searchParams.get('lat') ?? '')
 const lon = parseFloat(req.nextUrl.searchParams.get('lon') ?? '')
 if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
 return NextResponse.json({ error: 'invalid coordinates' }, { status: 400 })
 }

 const key = `reverse:${lat.toFixed(4)},${lon.toFixed(4)}`
 const cached = cache.get(key)
 if (cached && Date.now() - cached.t < CACHE_TTL) {
 return NextResponse.json(cached.data)
 }

 const errors: string[] = []

 try {
 const data = await geoapifyReverse(lat, lon)
 if (data) {
 cache.set(key, { t: Date.now(), data })
 return NextResponse.json(data)
 }
 } catch (e) {
 errors.push(`geoapify: ${e instanceof Error ? e.message : 'failed'}`)
 }

 try {
 const data = await nominatimReverse(lat, lon)
 cache.set(key, { t: Date.now(), data })
 return NextResponse.json(data)
 } catch (e) {
 errors.push(`nominatim: ${e instanceof Error ? e.message : 'failed'}`)
 return NextResponse.json(
 { error: 'reverse geocoding unavailable', detail: errors.join(' | ') },
 { status: 502 }
 )
 }
}
