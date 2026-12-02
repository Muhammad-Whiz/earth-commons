import { NextRequest, NextResponse } from "next/server";
import dns from "node:dns";
import https from "node:https";
import { rateLimit, sweepIfNeeded } from "@/lib/api-guard";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

dns.setDefaultResultOrder("ipv4first");

/**
 * Some hosts publish several A records where one is unreachable from certain
 * networks (verified 2026-11-21: api.adsb.lol served 185.233.105.52 which
 * black-holes from our egress while 159.195.81.163 works). When a plain fetch
 * fails at the connect layer, resolve fresh A records over DNS-over-HTTPS and
 * issue the request with SNI/Host pinned to the real hostname. Never fakes
 * data, only transport-level resilience.
 */

const ADSB_HOST = "api.adsb.lol";

async function dohResolveA(host: string): Promise<string[]> {
 const controller = new AbortController();
 const timer = setTimeout(() => controller.abort(), 8000);
 try {
 const res = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(host)}&type=A`, {
 signal: controller.signal,
 headers: { Accept: "application/json" },
 });
 const json = (await res.json().catch(() => null)) as {
 Answer?: Array<{ type?: number; data?: string }>;
 } | null;
 return (json?.Answer ?? [])
 .filter((a) => a.type === 1 && typeof a.data === "string" && /^\d+\.\d+\.\d+\.\d+$/.test(a.data))
 .map((a) => a.data as string);
 } catch {
 return [];
 } finally {
 clearTimeout(timer);
 }
}

function httpsGetJson(ip: string, host: string, path: string, timeoutMs: number): Promise<{ status: number | undefined; body: string }> {
 return new Promise((resolve, reject) => {
 const req = https.request(
 {
 host: ip,
 servername: host,
 path,
 method: "GET",
 headers: { Host: host, Accept: "application/json" },
 timeout: timeoutMs,
 },
 (res) => {
 let body = "";
 res.on("data", (c) => (body += c));
 res.on("end", () => resolve({ status: res.statusCode, body }));
 },
 );
 req.on("error", reject);
 req.on("timeout", () => req.destroy(new Error(`connect timeout to ${ip}`)));
 req.end();
 });
}

/** Plain fetch first; on transport failure, DoH + pinned-IP https attempts. */
async function fetchAdsb(path: string, timeoutMs: number): Promise<Response> {
 try {
 return await fetch(`https://${ADSB_HOST}${path}`, {
 signal: AbortSignal.timeout(timeoutMs),
 headers: { Accept: "application/json" },
 });
 } catch {
 const ips = await dohResolveA(ADSB_HOST);
 let lastErr: unknown = new Error("all adsb.lol ingress IPs failed");
 for (const ip of ips.slice(0, 3)) {
 try {
 const { status, body } = await httpsGetJson(ip, ADSB_HOST, path, timeoutMs);
 return new Response(body, { status: status ?? 502, headers: { "Content-Type": "application/json" } });
 } catch (e) {
 lastErr = e;
 }
 }
 throw lastErr;
 }
}

/**
 * Time Machine: LIVE aircraft positions from the adsb.lol v2 REST API
 * (keyless, community ADS-B receiver network, https://adsb.lol).
 *
 * GET /api/watch/aircraft?lat=..&lon=..&dist=.. (dist nm, max 250)
 *
 * Returns one Feature per aircraft currently in the queried radius, with
 * callsign, altitude, ground speed, track and aircraft type when the receiver
 * network reports them. Empty areas are an honest empty FeatureCollection:
 * the feed is real ADS-B, so coverage follows community receivers.
 *
 * 10-second server cache keyed by rounded center keeps polling clients fair
 * to the upstream (their API guidance); errors surface verbatim.
 */

const SOURCE_TIMEOUT_MS = 12_000;
const CACHE_TTL_MS = 10_000;
const MAX_DIST_NM = 250;

interface AircraftFeature {
 type: "Feature";
 id: string;
 geometry: { type: "Point"; coordinates: [number, number] };
 properties: {
 callsign?: string;
 registration?: string;
 type?: string;
 altitudeFt?: number | null;
 groundSpeedKt?: number | null;
 trackDeg?: number | null;
 seenSec?: number | null;
 };
}

interface AircraftResponse {
 type: "FeatureCollection";
 features: AircraftFeature[];
 count: number;
 fetchedAt: number;
 attribution: string;
 coverageNote: string;
 error?: string;
}

const ATTRIBUTION =
 '<a href="https://adsb.lol" target="_blank" rel="noreferrer">adsb.lol</a> community ADS-B network';

const COVERAGE_NOTE =
 "Live aircraft from the adsb.lol community receiver network, real ADS-B positions, so coverage follows where receivers are. Empty sky is an honest empty set, never simulated traffic.";

const cache = new Map<string, { at: number; data: AircraftResponse }>();

function numOrNull(v: unknown): number | null {
 if (typeof v === "number" && Number.isFinite(v)) return v;
 if (typeof v === "string") {
 const n = Number(v);
 if (Number.isFinite(n)) return n;
 }
 return null;
}

function str(v: unknown): string | undefined {
 return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

export async function GET(req: NextRequest) {
 sweepIfNeeded();
 const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
 if (!rateLimit(`aircraft:${ip}`, 90, 60_000).ok) {
 return NextResponse.json({ error: "rate limited" }, { status: 429 });
 }

 const lat = Number(req.nextUrl.searchParams.get("lat"));
 const lon = Number(req.nextUrl.searchParams.get("lon"));
 let dist = Number(req.nextUrl.searchParams.get("dist") ?? 250);
 if (!Number.isFinite(dist) || dist <= 0) dist = MAX_DIST_NM;
 dist = Math.min(dist, MAX_DIST_NM);
 if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
 return NextResponse.json({ error: "lat and lon must be valid coordinates" }, { status: 400 });
 }

 const cacheKey = `${lat.toFixed(1)},${lon.toFixed(1)},${Math.round(dist / 25)}`;
 const hit = cache.get(cacheKey);
 if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
 return NextResponse.json(hit.data);
 }

 const controller = new AbortController();
 const timer = setTimeout(() => controller.abort(), SOURCE_TIMEOUT_MS + 15_000);
 try {
 const path = `/v2/lat/${lat.toFixed(4)}/lon/${lon.toFixed(4)}/dist/${Math.round(dist)}`;
 const res = await fetchAdsb(path, SOURCE_TIMEOUT_MS);
 if (!res.ok) throw new Error(`HTTP ${res.status}`);
 const json = (await res.json().catch(() => null)) as {
 ac?: Array<Record<string, unknown>>;
 msg?: string;
 } | null;
 if (!json || json.msg !== "No error") throw new Error(`adsb.lol: ${json?.msg ?? "unexpected response"}`);
 const features: AircraftFeature[] = [];
 for (const a of Array.isArray(json.ac) ? json.ac : []) {
 const la = numOrNull(a.lat);
 const lo = numOrNull(a.lon);
 const hex = str(a.hex);
 if (la === null || lo === null || !hex) continue;
 features.push({
 type: "Feature",
 id: `adsb:${hex}`,
 geometry: { type: "Point", coordinates: [lo, la] },
 properties: {
 callsign: str(a.flight)?.trim() || str(a.r)?.trim(),
 registration: str(a.r),
 type: str(a.t),
 altitudeFt: numOrNull(a.alt_baro) === null ? numOrNull(a.alt_geom) : numOrNull(a.alt_baro),
 groundSpeedKt: numOrNull(a.gs),
 trackDeg: numOrNull(a.track),
 seenSec: numOrNull(a.seen),
 },
 });
 }
 const data: AircraftResponse = {
 type: "FeatureCollection",
 features,
 count: features.length,
 fetchedAt: Date.now(),
 attribution: ATTRIBUTION,
 coverageNote: COVERAGE_NOTE,
 };
 cache.set(cacheKey, { at: Date.now(), data });
 if (cache.size > 64) {
 // keep the map bounded: drop the oldest entry
 const first = cache.keys().next().value;
 if (first) cache.delete(first);
 }
 return NextResponse.json(data);
 } catch (e) {
 const data: AircraftResponse = {
 type: "FeatureCollection",
 features: [],
 count: 0,
 fetchedAt: Date.now(),
 attribution: ATTRIBUTION,
 coverageNote: COVERAGE_NOTE,
 error:
 e instanceof Error
 ? e.name === "AbortError"
 ? `timeout after ${SOURCE_TIMEOUT_MS / 1000}s`
 : e.message
 : String(e),
 };
 return NextResponse.json(data);
 } finally {
 clearTimeout(timer);
 }
}
