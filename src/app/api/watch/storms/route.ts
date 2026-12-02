import { NextRequest, NextResponse } from "next/server";
import dns from "node:dns";
import { rateLimit, sweepIfNeeded } from "@/lib/api-guard";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// NOAA endpoints are dual-stack; IPv4-first avoids the Vercel IPv6 hang mode.
dns.setDefaultResultOrder("ipv4first");

/**
 * Time Machine / Earth Watch: LIVE tropical cyclones from NOAA NHC
 * (keyless public feed, https://www.nhc.noaa.gov/CurrentStorms.json).
 *
 * Returns one Feature per active storm: a current-position point carrying
 * intensity/pressure/movement, plus the last known position so the client can
 * draw a motion trail. When no storm is active anywhere the response is an
 * honest empty set with `activeStorms: 0`, no simulated storms are invented.
 *
 * 5-minute server cache; per-source timeout; errors surfaced verbatim.
 */

const SOURCE_TIMEOUT_MS = 12_000;
const CACHE_TTL_MS = 5 * 60 * 1000;

interface StormFeature {
 type: "Feature";
 geometry: { type: "Point"; coordinates: [number, number] };
 properties: {
 id: string;
 name: string;
 classification: string; // HU | TS | TD | PTC | STD ...
 intensityKt?: number | null;
 pressureMb?: number | null;
 movementDir?: string | null;
 movementSpeedKt?: number | null;
 lastUpdate?: string;
 /** previous fix, when the feed exposes one, client draws the motion trail */
 prevLat?: number | null;
 prevLon?: number | null;
 url: string;
 };
}

interface StormsResponse {
 type: "FeatureCollection";
 features: StormFeature[];
 activeStorms: number;
 fetchedAt: number;
 attribution: string;
 coverageNote: string;
 error?: string;
}

const ATTRIBUTION =
 "NOAA National Hurricane Center: CurrentStorms.json (public domain)";

const COVERAGE_NOTE =
 "Live Atlantic/East-Pacific tropical cyclones from NOAA NHC. No active storms means exactly that, nothing is simulated.";

const cache: { at: number; data: StormsResponse } | null = null;
const cacheRef: { current: { at: number; data: StormsResponse } | null } = { current: cache };

function num(v: unknown): number | null {
 return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function str(v: unknown): string | undefined {
 return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

export async function GET(req: NextRequest) {
 sweepIfNeeded();
 const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
 if (!rateLimit(`storms:${ip}`, 30, 60_000).ok) {
 return NextResponse.json({ error: "rate limited" }, { status: 429 });
 }
 const hit = cacheRef.current;
 if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
 return NextResponse.json(hit.data);
 }

 const controller = new AbortController();
 const timer = setTimeout(() => controller.abort(), SOURCE_TIMEOUT_MS);
 try {
 const res = await fetch("https://www.nhc.noaa.gov/CurrentStorms.json", {
 signal: controller.signal,
 headers: { Accept: "application/json" },
 });
 if (!res.ok) throw new Error(`HTTP ${res.status}`);
 const json = (await res.json().catch(() => null)) as {
 activeStorms?: Array<Record<string, unknown>>;
 } | null;
 const raw = Array.isArray(json?.activeStorms) ? json!.activeStorms : [];
 const features: StormFeature[] = [];
 for (const s of raw) {
 const lat = num(s.latitudeNumeric);
 const lon = num(s.longitudeNumeric);
 const id = str(s.stormId) ?? str(s.binNumber) ?? (lat !== null && lon !== null ? `${lat},${lon}` : undefined);
 if (lat === null || lon === null || !id) continue;
 const advisory = s.publicAdvisory as { url?: unknown } | undefined;
 features.push({
 type: "Feature",
 geometry: { type: "Point", coordinates: [lon, lat] },
 properties: {
 id,
 name: str(s.stormName) ?? "Unnamed storm",
 classification: str(s.stormClassification) ?? "UNK",
 intensityKt: num(s.intensity),
 pressureMb: num(s.pressure),
 movementDir: str(s.movementDir),
 movementSpeedKt: num(s.movementSpeed),
 lastUpdate: str(s.lastUpdate),
 prevLat: num(s.lastUpdateLatitudeNumeric) ?? num(s.initialLatitudeNumeric),
 prevLon: num(s.lastUpdateLongitudeNumeric) ?? num(s.initialLongitudeNumeric),
 url: str(advisory?.url) ?? `https://www.nhc.noaa.gov/#${id}`,
 },
 });
 }
 const data: StormsResponse = {
 type: "FeatureCollection",
 features,
 activeStorms: features.length,
 fetchedAt: Date.now(),
 attribution: ATTRIBUTION,
 coverageNote: COVERAGE_NOTE,
 };
 cacheRef.current = { at: Date.now(), data };
 return NextResponse.json(data);
 } catch (e) {
 const data: StormsResponse = {
 type: "FeatureCollection",
 features: [],
 activeStorms: 0,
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
 // do not cache failures, the next request retries
 return NextResponse.json(data);
 } finally {
 clearTimeout(timer);
 }
}
