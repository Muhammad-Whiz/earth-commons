import { NextRequest, NextResponse } from "next/server";
import dns from "node:dns";
import { rateLimit, sweepIfNeeded } from "@/lib/api-guard";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// The train feeds are dual-stack; Vercel's IPv6-first resolution can hang the
// fetch (same production failure mode as GDELT/RainViewer, fixed the same way).
dns.setDefaultResultOrder("ipv4first");

/**
 * Time Machine: LIVE train positions proxy (keyless public feeds).
 *
 * NOTE on history: the previous sources (v6.db.transport.rest DB radar +
 * railway.digitraffic.fi) had their DNS records REMOVED upstream (verified via
 * Cloudflare DoH on 2026-11-21, no A/AAAA for either host), so they are dead.
 * Replaced with the two live public feeds:
 * - VBB Berlin-Brandenburg radar (v6.vbb.transport.rest /radar): live
 * positions of trains currently moving in the queried bbox.
 * - Fintraffic Digitraffic railway GraphQL (rata.digitraffic.fi): live
 * positions of every currently-running train in Finland, refreshed
 * upstream every few seconds.
 *
 * Honesty rules: per-source timeout, failures surface verbatim in `sources`,
 * response only 502s when BOTH feeds failed. Short shared cache (5 s) keyed by
 * rounded bbox keeps polling clients fair to the upstreams.
 */

const SOURCE_TIMEOUT_MS = 12_000;
const CACHE_TTL_MS = 5_000;

/** One retry on failure, both upstreams occasionally drop the first request
 * (transient DNS/TLS reset); a single retry removes the spurious 502s without
 * meaningfully delaying the response (second attempt starts immediately). */
async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
 try {
 return await fn();
 } catch (e) {
 if (e instanceof Error && e.name === "AbortError") throw e; // a real timeout will just time out again
 return await fn();
 }
}

interface TrainFeature {
 type: "Feature";
 id: string;
 geometry: { type: "Point"; coordinates: [number, number] };
 properties: {
 feed: "vbb-radar" | "digitraffic-fi";
 name: string;
 line?: string;
 operator?: string;
 destination?: string;
 speedKmh?: number | null;
 updatedAt?: string;
 };
}

interface SourceStatus {
 ok: boolean;
 count: number;
 label: string;
 error?: string;
}

interface TrainsResponse {
 type: "FeatureCollection";
 features: TrainFeature[];
 sources: { vbbRadar: SourceStatus; digitrafficFi: SourceStatus };
 fetchedAt: number;
 attribution: { vbbRadar: string; digitrafficFi: string };
 coverageNote: string;
}

const ATTRIBUTION = {
 vbbRadar: "VBB Berlin-Brandenburg open radar (v6.vbb.transport.rest)",
 digitrafficFi: "Fintraffic Digitraffic railway GraphQL (CC-BY-4.0)",
};

const COVERAGE_NOTE =
 "Live feeds cover Finland (every currently-running train, country-wide) and Berlin-Brandenburg (VBB radar). Other regions have no free public live-train feed yet, recorded honestly, no simulated trains are shown.";

const cache = new Map<string, { at: number; data: TrainsResponse }>();

async function fetchWithTimeout(url: string, timeoutMs = SOURCE_TIMEOUT_MS, init?: RequestInit): Promise<Response> {
 const controller = new AbortController();
 const timer = setTimeout(() => controller.abort(), timeoutMs);
 try {
 // NOTE: no custom User-Agent: Digitraffic's WAF 403s requests carrying one
 // (verified 2026-11-21: custom UA -> 403, default runtime UA -> 200).
 // Their official identification is the Digitraffic-User header instead.
 return await fetch(url, {
 signal: controller.signal,
 headers: {
 Accept: "application/json",
 ...(init?.headers ?? {}),
 },
 ...init,
 });
 } finally {
 clearTimeout(timer);
 }
}

function finiteOrNull(v: unknown): number | null {
 return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function str(v: unknown): string | undefined {
 if (typeof v === "string" && v.trim()) return v.trim();
 if (v && typeof v === "object") {
 const o = v as Record<string, unknown>;
 if (typeof o.name === "string" && o.name.trim()) return o.name.trim();
 }
 return undefined;
}

function makeFeature(
 feed: "vbb-radar" | "digitraffic-fi",
 id: string,
 lon: number,
 lat: number,
 props: Omit<TrainFeature["properties"], "feed">,
): TrainFeature {
 return {
 type: "Feature",
 id: `${feed === "vbb-radar" ? "vbb" : "fi"}:${id}`,
 geometry: { type: "Point", coordinates: [lon, lat] },
 properties: { feed, ...props },
 };
}

/** VBB radar movement -> normalized TrainFeature. */
function normalizeVbbMovement(m: unknown): TrainFeature | null {
 const mv = m as {
 tripId?: unknown;
 direction?: unknown;
 location?: { latitude?: unknown; longitude?: unknown } | null;
 line?: { name?: unknown; productName?: unknown } | null;
 } | null;
 const lat = mv?.location?.latitude;
 const lon = mv?.location?.longitude;
 if (typeof lat !== "number" || typeof lon !== "number") return null;
 const id = typeof mv?.tripId === "string" ? mv.tripId : `${lon},${lat}`;
 const lineName = str(mv?.line?.name);
 const product = str(mv?.line?.productName);
 // avoid "ICE ICE 1205" when the line name already starts with the product
 const label =
 lineName && product && lineName.startsWith(product) ? lineName : [product, lineName].filter(Boolean).join(" ") || "Train";
 return makeFeature("vbb-radar", id, lon, lat, {
 name: label,
 line: lineName,
 destination: str(mv?.direction),
 speedKmh: null,
 });
}

/** Digitraffic GraphQL train row -> normalized TrainFeature. */
function normalizeFiRow(row: unknown): TrainFeature | null {
 const t = row as {
 trainNumber?: unknown;
 departureDate?: unknown;
 trainType?: { name?: unknown } | null;
 operator?: { name?: unknown } | null;
 trainLocations?: Array<{ speed?: unknown; timestamp?: unknown; location?: unknown }> | null;
 } | null;
 const loc = t?.trainLocations?.[0];
 if (!loc) return null;
 const coords = loc.location;
 if (
 !Array.isArray(coords) ||
 typeof coords[0] !== "number" ||
 typeof coords[1] !== "number"
 ) {
 return null;
 }
 const id = `${String(t?.departureDate ?? "")}/${String(t?.trainNumber ?? "")}`;
 const typeName = str(t?.trainType?.name) ?? "Train";
 const ts = typeof loc.timestamp === "string" ? loc.timestamp : undefined;
 return makeFeature("digitraffic-fi", id, coords[0] as number, coords[1] as number, {
 name: `${typeName} ${t?.trainNumber ?? ""}`.trim(),
 operator: str(t?.operator?.name),
 speedKmh: finiteOrNull(loc.speed),
 updatedAt: ts,
 });
}

export async function GET(req: NextRequest) {
 sweepIfNeeded();
 const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
 const rl = rateLimit(`trains:${ip}`, 60, 60_000);
 if (!rl.ok) {
 return NextResponse.json(
 { error: `rate limited, retry in ${rl.retryAfterSec}s` },
 { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
 );
 }

 // bbox = w,s,e,n (client sends map bounds); normalized for upstream + cache
 const bboxRaw = req.nextUrl.searchParams.get("bbox") ?? "";
 const parts = bboxRaw.split(",").map((x) => Number(x));
 let bbox: [number, number, number, number] | null =
 parts.length === 4 && parts.every((n) => Number.isFinite(n))
 ? [parts[0], parts[1], parts[2], parts[3]]
 : null;
 if (bbox) {
 const w = Math.min(bbox[0], bbox[2]);
 const e = Math.max(bbox[0], bbox[2]);
 const s = Math.min(bbox[1], bbox[3]);
 const n = Math.max(bbox[1], bbox[3]);
 bbox = [w, s, e, n];
 }

 const bboxKey = bbox ? bbox.map((v) => v.toFixed(1)).join(",") : "world";
 const hit = cache.get(bboxKey);
 if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
 return NextResponse.json(hit.data);
 }

 let vbbStatus: SourceStatus = {
 ok: false,
 count: 0,
 label: "VBB radar (Berlin-Brandenburg)",
 error: bbox ? undefined : "no bbox provided, pan/zoom the map and retry",
 };
 let fiStatus: SourceStatus = { ok: false, count: 0, label: "Digitraffic (Finland)" };
 const features: TrainFeature[] = [];

 const vbbJob = (async () => {
 if (!bbox) return;
 const url =
 `https://v6.vbb.transport.rest/radar?north=${bbox[3].toFixed(5)}&west=${bbox[0].toFixed(5)}` +
 `&south=${bbox[1].toFixed(5)}&east=${bbox[2].toFixed(5)}&results=200`;
 const res = await withRetry(() => fetchWithTimeout(url));
 const json = (await res.json().catch(() => null)) as { movements?: unknown[] } | null;
 if (!res.ok) throw new Error(`HTTP ${res.status}${json ? "" : ""}`);
 const list = Array.isArray(json?.movements) ? (json!.movements as unknown[]) : [];
 let count = 0;
 for (const m of list) {
 const t = normalizeVbbMovement(m);
 if (t) {
 features.push(t);
 count++;
 }
 }
 vbbStatus = { ok: true, count, label: "VBB radar (Berlin-Brandenburg)" };
 })();

 const fiJob = (async () => {
 const query = {
 query:
 "{ currentlyRunningTrains { trainNumber departureDate trainType { name } " +
 "operator { name } trainLocations(where: {speed: {greaterThan: 0}}, " +
 "orderBy: {timestamp: DESCENDING}, take: 1) { speed timestamp location } } }",
 };
 const res = await withRetry(() =>
 fetchWithTimeout("https://rata.digitraffic.fi/api/v2/graphql/graphql", SOURCE_TIMEOUT_MS, {
 method: "POST",
 headers: { "Content-Type": "application/json", "Digitraffic-User": "EarthCommons/1.0" },
 body: JSON.stringify(query),
 }),
 );
 const json = (await res.json().catch(() => null)) as {
 data?: { currentlyRunningTrains?: unknown[] };
 } | null;
 if (!res.ok) throw new Error(`HTTP ${res.status}`);
 const rows = Array.isArray(json?.data?.currentlyRunningTrains)
 ? (json!.data!.currentlyRunningTrains as unknown[])
 : [];
 let count = 0;
 for (const row of rows) {
 const t = normalizeFiRow(row);
 if (t) {
 features.push(t);
 count++;
 }
 }
 fiStatus = { ok: true, count, label: "Digitraffic (Finland)" };
 })();

 const errors: string[] = [];
 await Promise.all([
 vbbJob.catch((e) => {
 errors.push(`vbb-radar: ${e instanceof Error ? e.message : String(e)}`);
 }),
 fiJob.catch((e) => {
 errors.push(`digitraffic-fi: ${e instanceof Error ? e.message : String(e)}`);
 }),
 ]);

 if (errors.length === 2) {
 return NextResponse.json(
 { error: `both live-train feeds failed, ${errors.join("; ")}` },
 { status: 502 },
 );
 }
 if (errors.length) {
 const vbbErr = errors.find((e) => e.startsWith("vbb-radar"));
 const fiErr = errors.find((e) => e.startsWith("digitraffic"));
 if (vbbErr) vbbStatus.error = vbbErr.replace("vbb-radar: ", "");
 if (fiErr) fiStatus.error = fiErr.replace("digitraffic-fi: ", "");
 }

 const data: TrainsResponse = {
 type: "FeatureCollection",
 features,
 sources: { vbbRadar: vbbStatus, digitrafficFi: fiStatus },
 fetchedAt: Date.now(),
 attribution: ATTRIBUTION,
 coverageNote: COVERAGE_NOTE,
 };
 cache.set(bboxKey, { at: Date.now(), data });
 return NextResponse.json(data);
}
