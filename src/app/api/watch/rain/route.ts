import dns from "node:dns";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { rateLimit, sweepIfNeeded } from "@/lib/api-guard";
import type { RadarSection, RainHour, RainSection } from "@/components/earth/earth-watch-types";

// api.rainviewer.com is dual-stack; some sandbox runtimes try IPv6 first and
// time out (ETIMEDOUT) before falling back. Prefer IPv4 for this process.
dns.setDefaultResultOrder("ipv4first");

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Earth Watch, precipitation nowcast + live rain radar passthrough, ALL keyless.
 *
 * - Open-Meteo forecast API: current precipitation + hourly precipitation (2 days)
 * - RainViewer public weather-maps: latest radar frame paths. The CLIENT builds
 * tile URLs as `${host}${path}/256/{z}/{x}/{y}/2/1_1.png`, we only pass through
 * host + frames so frame freshness is controlled by re-fetching, not by us.
 *
 * Honesty: if Open-Meteo returns an error (e.g. 'Daily API request limit exceeded')
 * we surface the message verbatim in `openMeteoError` and still return radar data
 * if it worked (and vice-versa via `radarError`). 502 only when BOTH failed.
 * Cache is keyed by 0.5°-rounded coords, a 10-min TTL keeps Open-Meteo free tier safe.
 */

const CACHE_TTL = 10 * 60 * 1000;
const SOURCE_TIMEOUT_MS = 12_000;

const ATTRIBUTION = {
 openmeteo: "Open-Meteo",
 rainviewer: "RainViewer",
};

const QuerySchema = z.object({
 lat: z.coerce.number().min(-90).max(90),
 lon: z.coerce.number().min(-180).max(180),
});

const cache = new Map<string, { t: number; data: unknown }>();

async function fetchWithTimeout(url: string, timeoutMs = SOURCE_TIMEOUT_MS): Promise<Response> {
 const controller = new AbortController();
 const timer = setTimeout(() => controller.abort(), timeoutMs);
 try {
 return await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
 } finally {
 clearTimeout(timer);
 }
}

function str(v: unknown): string | undefined {
 return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

function num(v: unknown): number | undefined {
 return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

async function fetchOpenMeteo(lat: number, lon: number): Promise<RainSection> {
 const url =
 `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
 "&current=precipitation,weather_code&hourly=precipitation&forecast_days=2&timezone=auto";
 const res = await fetchWithTimeout(url);
 // Open-Meteo returns JSON errors with a human-readable `reason`, pass it through verbatim
 const json = (await res.json().catch(() => null)) as {
 error?: boolean;
 reason?: string;
 current?: { precipitation?: unknown; weather_code?: unknown };
 hourly?: { time?: unknown[]; precipitation?: unknown[] };
 timezone?: unknown;
 } | null;
 if (!res.ok || !json || json.error) {
 const reason = str(json?.reason) ?? `Open-Meteo HTTP ${res.status}`;
 const err = new Error(reason) as Error & { openMeteoReason?: string };
 err.openMeteoReason = reason;
 throw err;
 }
 const times = Array.isArray(json.hourly?.time) ? (json.hourly?.time as unknown[]) : [];
 const mms = Array.isArray(json.hourly?.precipitation)
 ? (json.hourly?.precipitation as unknown[])
 : [];
 // align to the current local hour so "next 24h" really is next 24h
 let startIdx = times.findIndex((t) => {
 const ts = Date.parse(typeof t === "string" ? t : "");
 return Number.isFinite(ts) && ts >= Date.now() - 3600_000;
 });
 if (startIdx < 0) startIdx = 0;
 const next24h: RainHour[] = [];
 for (let i = startIdx; i < times.length && next24h.length < 24; i++) {
 const time = typeof times[i] === "string" ? (times[i] as string) : undefined;
 const mm = num(mms[i]);
 if (!time || mm === undefined) continue;
 next24h.push({ time, mm });
 }
 const precipitationMm = num(json.current?.precipitation) ?? 0;
 const weatherCode = num(json.current?.weather_code) ?? -1;
 return {
 current: { precipitationMm, weatherCode },
 next24h,
 timezone: str(json.timezone) ?? "UTC",
 };
}

function errText(e: unknown): string {
 if (e instanceof Error) {
 const cause = (e as Error & { cause?: unknown }).cause;
 const causeCode =
 cause && typeof cause === "object"
 ? ((cause as { code?: string }).code ?? (cause as { message?: string }).message)
 : undefined;
 return causeCode ? `${e.message} (${causeCode})` : e.message;
 }
 return String(e);
}

async function fetchRainViewer(): Promise<RadarSection> {
 const res = await fetchWithTimeout("https://api.rainviewer.com/public/weather-maps.json");
 if (!res.ok) throw new Error(`RainViewer HTTP ${res.status}`);
 const json = (await res.json()) as {
 host?: unknown;
 generated?: unknown;
 radar?: {
 past?: Array<{ time?: unknown; path?: unknown }>;
 nowcast?: Array<{ time?: unknown; path?: unknown }>;
 };
 };
 const host = str(json.host) ?? "https://tilecache.rainviewer.com";
 const frame = (f: { time?: unknown; path?: unknown } | undefined) => {
 const time = num(f?.time);
 const path = str(f?.path);
 return time !== undefined && path ? { time, path } : null;
 };
 const pastRaw = Array.isArray(json.radar?.past) ? (json.radar?.past as NonNullable<typeof json.radar>["past"]) : [];
 const nowcastRaw = Array.isArray(json.radar?.nowcast)
 ? (json.radar?.nowcast as NonNullable<typeof json.radar>["nowcast"])
 : [];
 // last 9 observed frames ≈ 2.5 h of history, rich animation without
 // hammering tile downloads (only the visible frame's tiles ever load)
 const past = (pastRaw ?? []).map(frame).filter((f): f is { time: number; path: string } => f !== null).slice(-9);
 const nowcast = (nowcastRaw ?? []).map(frame).filter((f): f is { time: number; path: string } => f !== null);
 if (past.length === 0 && nowcast.length === 0) {
 throw new Error("RainViewer returned no usable radar frames");
 }
 return {
 host,
 generated: num(json.generated),
 past,
 nowcast,
 };
}

export async function GET(req: NextRequest) {
 const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
 sweepIfNeeded();
 if (!rateLimit(`watch-rain:${ip}`, 30, 60_000).ok) {
 return NextResponse.json({ error: "rate limited" }, { status: 429 });
 }

 const parsed = QuerySchema.safeParse({
 lat: req.nextUrl.searchParams.get("lat") ?? NaN,
 lon: req.nextUrl.searchParams.get("lon") ?? NaN,
 });
 if (!parsed.success) {
 return NextResponse.json(
 { error: parsed.error.issues[0]?.message ?? "invalid coordinates" },
 { status: 400 }
 );
 }
 const { lat, lon } = parsed.data;

 // cache keyed by 0.5° grid so nearby queries share entries
 const key = `watch-rain:${(Math.round(lat * 2) / 2).toFixed(1)},${(Math.round(lon * 2) / 2).toFixed(1)}`;
 const hit = cache.get(key);
 if (hit && Date.now() - hit.t < CACHE_TTL) {
 return NextResponse.json(hit.data);
 }

 let rain: RainSection | null = null;
 let radar: RadarSection | null = null;
 let openMeteoError: string | undefined;
 let radarError: string | undefined;

 await Promise.all([
 fetchOpenMeteo(lat, lon)
 .then((r) => {
 rain = r;
 })
 .catch((e: unknown) => {
 // surface Open-Meteo's own message verbatim (e.g. daily quota exceeded)
 openMeteoError =
 (e as { openMeteoReason?: string })?.openMeteoReason ??
 (e instanceof Error ? e.message : String(e));
 }),
 fetchRainViewer()
 .then((r) => {
 radar = r;
 })
 .catch((e: unknown) => {
 radarError = errText(e);
 }),
 ]);

 if (!rain && !radar) {
 return NextResponse.json(
 { rain: null, radar: null, openMeteoError, radarError, fetchedAt: Date.now() },
 { status: 502 }
 );
 }

 const data = {
 rain,
 radar,
 ...(openMeteoError ? { openMeteoError } : {}),
 ...(radarError ? { radarError } : {}),
 fetchedAt: Date.now(),
 attribution: ATTRIBUTION,
 };
 cache.set(key, { t: Date.now(), data });
 return NextResponse.json(data);
}
