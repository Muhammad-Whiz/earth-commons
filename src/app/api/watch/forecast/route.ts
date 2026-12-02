import dns from "node:dns";
import net from "node:net";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { rateLimit, sweepIfNeeded } from "@/lib/api-guard";
import type { ForecastDay, ForecastHour, ForecastResponse } from "@/components/earth/earth-watch-types";

// api.open-meteo.com is dual-stack; some sandbox runtimes try IPv6 first and
// time out (ETIMEDOUT) before falling back. Prefer IPv4 for this process.
dns.setDefaultResultOrder("ipv4first");
// Node >=20.12 enables fetch "autoSelectFamily" (happy-eyeballs) with a ~250 ms
// per-attempt timeout; if the v4 handshake exceeds it and v6 is unreachable the
// request fails as ETIMEDOUT. Disable it so the ipv4first order is followed.
net.setDefaultAutoSelectFamily(false);

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Earth Watch: 16-day model weather outlook, ALL keyless.
 *
 * - Open-Meteo forecast API: daily precipitation sum / probability / tmax / tmin /
 * weather code for 16 days, plus hourly precipitation + probability for the
 * "next 12 hours" strip. This is a numerical model blend (ECMWF/GFS), not an
 * observation, the UI must keep it labeled as a model forecast.
 *
 * Honesty: Open-Meteo returns JSON errors with a human-readable `reason`; we pass
 * it through verbatim in `error` with HTTP 502. Success responses are cached
 * 15 min keyed by a 0.5°-rounded coordinate grid so nearby queries share entries
 * and the free tier stays safe.
 */

const CACHE_TTL = 15 * 60 * 1000;
const SOURCE_TIMEOUT_MS = 10_000;

const ATTRIBUTION = "Open-Meteo (ECMWF/GFS blend)";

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

/** finite number → number; anything else (incl. Open-Meteo `null` gaps) → null */
function numOrNull(v: unknown): number | null {
 return typeof v === "number" && Number.isFinite(v) ? v : null;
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

async function fetchForecast(lat: number, lon: number): Promise<Omit<ForecastResponse, "fetchedAt">> {
 const url =
 `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
 "&daily=precipitation_sum,precipitation_probability_max,temperature_2m_max,temperature_2m_min,weather_code" +
 "&hourly=precipitation,precipitation_probability&forecast_days=16&timezone=auto";
 const res = await fetchWithTimeout(url);
 // Open-Meteo returns JSON errors with a human-readable `reason`, surface verbatim
 const json = (await res.json().catch(() => null)) as {
 error?: boolean;
 reason?: string;
 daily?: {
 time?: unknown[];
 precipitation_sum?: unknown[];
 precipitation_probability_max?: unknown[];
 temperature_2m_max?: unknown[];
 temperature_2m_min?: unknown[];
 weather_code?: unknown[];
 };
 hourly?: { time?: unknown[]; precipitation?: unknown[]; precipitation_probability?: unknown[] };
 timezone?: unknown;
 } | null;
 if (!res.ok || !json || json.error) {
 const reason = str(json?.reason) ?? `Open-Meteo HTTP ${res.status}`;
 const err = new Error(reason) as Error & { openMeteoReason?: string };
 err.openMeteoReason = reason;
 throw err;
 }

 const dates = Array.isArray(json.daily?.time) ? (json.daily?.time as unknown[]) : [];
 const sums = Array.isArray(json.daily?.precipitation_sum) ? (json.daily?.precipitation_sum as unknown[]) : [];
 const probs = Array.isArray(json.daily?.precipitation_probability_max)
 ? (json.daily?.precipitation_probability_max as unknown[])
 : [];
 const tMaxs = Array.isArray(json.daily?.temperature_2m_max) ? (json.daily?.temperature_2m_max as unknown[]) : [];
 const tMins = Array.isArray(json.daily?.temperature_2m_min) ? (json.daily?.temperature_2m_min as unknown[]) : [];
 const codes = Array.isArray(json.daily?.weather_code) ? (json.daily?.weather_code as unknown[]) : [];

 const daily: ForecastDay[] = [];
 for (let i = 0; i < dates.length && daily.length < 16; i++) {
 const date = typeof dates[i] === "string" ? (dates[i] as string) : undefined;
 if (!date) continue;
 daily.push({
 date,
 precipMm: numOrNull(sums[i]) ?? 0,
 precipProb: numOrNull(probs[i]),
 tMax: numOrNull(tMaxs[i]),
 tMin: numOrNull(tMins[i]),
 weatherCode: numOrNull(codes[i]) ?? -1,
 });
 }

 // hourly, align to the current local hour so "next 12 h" really is next 12 h
 const times = Array.isArray(json.hourly?.time) ? (json.hourly?.time as unknown[]) : [];
 const hourMms = Array.isArray(json.hourly?.precipitation) ? (json.hourly?.precipitation as unknown[]) : [];
 const hourProbs = Array.isArray(json.hourly?.precipitation_probability)
 ? (json.hourly?.precipitation_probability as unknown[])
 : [];
 let startIdx = times.findIndex((t) => {
 const ts = Date.parse(typeof t === "string" ? t : "");
 return Number.isFinite(ts) && ts >= Date.now() - 3600_000;
 });
 if (startIdx < 0) startIdx = 0;
 const next12h: ForecastHour[] = [];
 for (let i = startIdx; i < times.length && next12h.length < 12; i++) {
 const time = typeof times[i] === "string" ? (times[i] as string) : undefined;
 if (!time) continue;
 next12h.push({ time, mm: numOrNull(hourMms[i]) ?? 0, prob: numOrNull(hourProbs[i]) });
 }

 if (daily.length === 0) {
 throw new Error("Open-Meteo returned no daily forecast rows");
 }
 return {
 daily,
 next12h,
 timezone: str(json.timezone) ?? "UTC",
 attribution: ATTRIBUTION,
 };
}

export async function GET(req: NextRequest) {
 const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
 sweepIfNeeded();
 if (!rateLimit(`watch-forecast:${ip}`, 30, 60_000).ok) {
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

 // cache keyed by 0.5° grid so nearby queries share entries (15 min TTL)
 const key = `watch-forecast:${(Math.round(lat * 2) / 2).toFixed(1)},${(Math.round(lon * 2) / 2).toFixed(1)}`;
 const hit = cache.get(key);
 if (hit && Date.now() - hit.t < CACHE_TTL) {
 return NextResponse.json(hit.data);
 }

 try {
 const data = await fetchForecast(lat, lon);
 const payload = { ...data, fetchedAt: Date.now() };
 cache.set(key, { t: Date.now(), data: payload });
 return NextResponse.json(payload);
 } catch (e) {
 // honest verbatim error (Open-Meteo `reason`, timeout, or HTTP status)
 const openMeteoReason = (e as { openMeteoReason?: string })?.openMeteoReason;
 return NextResponse.json(
 { error: openMeteoReason ?? errText(e), fetchedAt: Date.now(), attribution: ATTRIBUTION },
 { status: 502 }
 );
 }
}
