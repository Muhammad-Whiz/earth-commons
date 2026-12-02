import dns from "node:dns";
import net from "node:net";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { rateLimit, sweepIfNeeded } from "@/lib/api-guard";
import { getSharedCache, putSharedCache } from "@/lib/source-cache";

// archive-api.open-meteo.com is dual-stack; some sandbox runtimes try IPv6 first
// and time out (ETIMEDOUT) before falling back. Prefer IPv4 for this process
// (same preamble as the rain and climate routes).
dns.setDefaultResultOrder("ipv4first");
net.setDefaultAutoSelectFamily(false);

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * V3 Phase 11 data depth: HISTORICAL time series from the Open-Meteo Archive
 * API (ERA5 / ERA5-Land reanalysis, keyless, real). This is the instrument-era
 * record: what the weather actually was, not a model projection (the CMIP6
 * projection stays in /api/watch/climate, the two are different products).
 *
 * Upstream contract (probed live 2026-11-25): the archive API no longer returns
 * ANY rows for `monthly=` aggregation (verified for multiple cities and window
 * lengths), while `daily=` still works. So the route makes ONE upstream call
 * with daily=temperature_2m_mean,precipitation_sum and aggregates to monthly
 * values server-side (temp = monthly mean of daily means, precip = monthly sum).
 * The response carries the joined monthly series plus honest summary statistics
 * computed here (half-window means, extremes, change) so the UI never has to
 * recompute or fudge.
 *
 * Cached 24 h keyed by a 0.5-degree grid + window; upstream errors surface
 * verbatim as HTTP 502 with the Open-Meteo reason strings.
 */

const CACHE_TTL = 24 * 60 * 60 * 1000;
const SOURCE_TIMEOUT_MS = 20_000;
const ATTRIBUTION = "Open-Meteo Archive API (ERA5 / ERA5-Land reanalysis)";
const NOTE =
 "Historical reanalysis (ERA5 / ERA5-Land), a gridded reconstruction of the past, not station observations and not a forecast. Monthly values aggregated here from daily ERA5 rows: temperature is the month's mean of daily means, precipitation is the month's total.";

const QuerySchema = z.object({
 lat: z.coerce.number().min(-90).max(90),
 lon: z.coerce.number().min(-180).max(180),
 years: z.coerce.number().int().min(5).max(50).default(30),
});

const cache = new Map<string, { t: number; data: unknown }>();
const CACHE_MAX = 200;

function sweepCache(): void {
 if (cache.size <= CACHE_MAX) return;
 const now = Date.now();
 for (const [k, v] of cache) if (now - v.t > CACHE_TTL) cache.delete(k);
 if (cache.size > CACHE_MAX) {
 // still too big after TTL sweep: drop the oldest entries
 const keys = [...cache.keys()].slice(0, cache.size - CACHE_MAX);
 for (const k of keys) cache.delete(k);
 }
}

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

const r2 = (v: number): number => Math.round(v * 100) / 100;
const r1 = (v: number): number => Math.round(v * 10) / 10;

export interface ArchiveMonth {
 date: string;
 tempC: number | null;
 precipMm: number | null;
}

export interface ArchiveStats {
 months: number;
 avgTempC: number | null;
 avgPrecipMm: number | null;
 firstHalfAvgTempC: number | null;
 lastHalfAvgTempC: number | null;
 tempChangeC: number | null;
 firstHalfAvgPrecipMm: number | null;
 lastHalfAvgPrecipMm: number | null;
 precipChangePct: number | null;
 warmestMonth: { date: string; tempC: number } | null;
 coldestMonth: { date: string; tempC: number } | null;
 wettestMonth: { date: string; precipMm: number } | null;
 driestMonth: { date: string; precipMm: number } | null;
}

async function fetchArchive(lat: number, lon: number, years: number): Promise<{
 lat: number;
 lon: number;
 years: number;
 start: string;
 end: string;
 monthly: ArchiveMonth[];
 stats: ArchiveStats;
 note: string;
 attribution: string;
}> {
 // archive data ends yesterday (the current month is incomplete upstream)
 const end = new Date(Date.now() - 86_400_000);
 const endStr = end.toISOString().slice(0, 10);
 const startStr = `${end.getUTCFullYear() - years}-01-01`;
 const url =
 `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}` +
 `&start_date=${startStr}&end_date=${endStr}&timezone=UTC` +
 `&daily=temperature_2m_mean,precipitation_sum`;

 // ONE upstream call: the archive API no longer returns monthly= rows at all
 // (probed 2026-11-25, several cities and windows), daily is the working
 // contract; both series are aggregated to months here.
 const json = (await (async () => {
 const res = await fetchWithTimeout(url);
 const body = (await res.json().catch(() => null)) as {
 error?: boolean;
 reason?: string;
 daily?: { time?: unknown[]; temperature_2m_mean?: unknown[]; precipitation_sum?: unknown[] };
 } | null;
 if (!res.ok || !body || body.error) {
 const reason = str(body?.reason) ?? `Open-Meteo Archive API HTTP ${res.status}`;
 const err = new Error(reason) as Error & { archiveApiReason?: string };
 err.archiveApiReason = reason;
 throw err;
 }
 return body;
 })()) as { daily?: { time?: unknown[]; temperature_2m_mean?: unknown[]; precipitation_sum?: unknown[] } };

 const d = json.daily ?? {};
 const dDates = Array.isArray(d.time) ? (d.time as unknown[]) : [];
 const dTemp = Array.isArray(d.temperature_2m_mean) ? (d.temperature_2m_mean as unknown[]) : [];
 const dPrec = Array.isArray(d.precipitation_sum) ? (d.precipitation_sum as unknown[]) : [];

 // aggregate daily rows into YYYY-MM: temp mean, precip sum (honest: a value
 // is only present if at least one daily row contributed)
 const byMonth = new Map<string, { tSum: number; tN: number; pSum: number; pN: number }>();
 for (let i = 0; i < dDates.length; i++) {
 const ds = typeof dDates[i] === "string" ? (dDates[i] as string) : undefined;
 if (!ds || ds.length < 7) continue;
 const monthKey = ds.slice(0, 7);
 const acc = byMonth.get(monthKey) ?? { tSum: 0, tN: 0, pSum: 0, pN: 0 };
 const tv = numOrNull(dTemp[i]);
 const pv = numOrNull(dPrec[i]);
 if (tv !== null) {
 acc.tSum += tv;
 acc.tN += 1;
 }
 if (pv !== null) {
 acc.pSum += pv;
 acc.pN += 1;
 }
 byMonth.set(monthKey, acc);
 }
 if (byMonth.size === 0) {
 throw new Error("Open-Meteo Archive API returned no usable daily rows for this window");
 }

 const monthly: ArchiveMonth[] = [...byMonth.entries()]
 .sort((a, b) => (a[0] < b[0] ? -1 : 1))
 .map(([monthKey, acc]) => ({
 date: `${monthKey}-01`,
 tempC: acc.tN > 0 ? r2(acc.tSum / acc.tN) : null,
 precipMm: acc.pN > 0 ? r1(acc.pSum) : null,
 }));

 // ---- honest summary statistics from the real series ----
 const mean = (vals: number[]): number | null => (vals.length === 0 ? null : vals.reduce((s, v) => s + v, 0) / vals.length);
 const tempVals = monthly.map((x) => x.tempC).filter((v): v is number => v !== null);
 const precVals = monthly.map((x) => x.precipMm).filter((v): v is number => v !== null);
 const half = Math.floor(monthly.length / 2);
 const firstHalf = monthly.slice(0, half);
 const lastHalf = monthly.slice(monthly.length - half);
 const fhTemp = mean(firstHalf.map((x) => x.tempC).filter((v): v is number => v !== null));
 const lhTemp = mean(lastHalf.map((x) => x.tempC).filter((v): v is number => v !== null));
 const fhPrec = mean(firstHalf.map((x) => x.precipMm).filter((v): v is number => v !== null));
 const lhPrec = mean(lastHalf.map((x) => x.precipMm).filter((v): v is number => v !== null));
 const withTemp = monthly.filter((x) => x.tempC !== null);
 const withPrec = monthly.filter((x) => x.precipMm !== null);
 const warmest = withTemp.reduce<ArchiveMonth | null>((best, x) => (!best || (x.tempC as number) > (best.tempC as number) ? x : best), null);
 const coldest = withTemp.reduce<ArchiveMonth | null>((best, x) => (!best || (x.tempC as number) < (best.tempC as number) ? x : best), null);
 const wettest = withPrec.reduce<ArchiveMonth | null>((best, x) => (!best || (x.precipMm as number) > (best.precipMm as number) ? x : best), null);
 const driest = withPrec.reduce<ArchiveMonth | null>((best, x) => (!best || (x.precipMm as number) < (best.precipMm as number) ? x : best), null);

 const stats: ArchiveStats = {
 months: monthly.length,
 avgTempC: mean(tempVals) !== null ? r2(mean(tempVals) as number) : null,
 avgPrecipMm: mean(precVals) !== null ? r1(mean(precVals) as number) : null,
 firstHalfAvgTempC: fhTemp !== null ? r2(fhTemp) : null,
 lastHalfAvgTempC: lhTemp !== null ? r2(lhTemp) : null,
 tempChangeC: fhTemp !== null && lhTemp !== null ? r2(lhTemp - fhTemp) : null,
 firstHalfAvgPrecipMm: fhPrec !== null ? r1(fhPrec) : null,
 lastHalfAvgPrecipMm: lhPrec !== null ? r1(lhPrec) : null,
 precipChangePct: fhPrec !== null && lhPrec !== null && fhPrec > 0 ? r1(((lhPrec - fhPrec) / fhPrec) * 100) : null,
 warmestMonth: warmest ? { date: warmest.date, tempC: r2(warmest.tempC as number) } : null,
 coldestMonth: coldest ? { date: coldest.date, tempC: r2(coldest.tempC as number) } : null,
 wettestMonth: wettest ? { date: wettest.date, precipMm: r1(wettest.precipMm as number) } : null,
 driestMonth: driest ? { date: driest.date, precipMm: r1(driest.precipMm as number) } : null,
 };

 return {
 lat,
 lon,
 years,
 start: startStr,
 end: endStr,
 monthly,
 stats,
 note: NOTE,
 attribution: ATTRIBUTION,
 };
}

export async function GET(req: NextRequest) {
 const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
 sweepIfNeeded();
 if (!rateLimit(`watch-archive:${ip}`, 30, 60_000).ok) {
 return NextResponse.json({ error: "rate limited" }, { status: 429 });
 }

 const parsed = QuerySchema.safeParse({
 lat: req.nextUrl.searchParams.get("lat") ?? NaN,
 lon: req.nextUrl.searchParams.get("lon") ?? NaN,
 years: req.nextUrl.searchParams.get("years") ?? 30,
 });
 if (!parsed.success) {
 return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "invalid coordinates" }, { status: 400 });
 }
 const { lat, lon, years } = parsed.data;

 // cache keyed by 0.5-degree grid + window, 24 h TTL (the archive never changes)
 // L1 in-process for this instance, L2 shared SourceCache for all instances
 // (serverless instances do not share memory; without L2 every cold instance
 // burned an Open-Meteo free-tier request per cell, which exhausted the daily
 // quota observed live 2026-11-25)
 const gridLat = (Math.round(lat * 2) / 2).toFixed(1);
 const gridLon = (Math.round(lon * 2) / 2).toFixed(1);
 const key = `watch-archive:v1:${gridLat},${gridLon},${years}`;
 const hit = cache.get(key);
 if (hit && Date.now() - hit.t < CACHE_TTL) {
 return NextResponse.json(hit.data);
 }
 sweepCache();
 const shared = await getSharedCache<{ fetchedAt: number }>(key);
 if (shared) {
 return NextResponse.json(shared.data);
 }

 try {
 const data = await fetchArchive(lat, lon, years);
 const payload = { ...data, fetchedAt: Date.now() };
 cache.set(key, { t: Date.now(), data: payload });
 await putSharedCache(key, payload, CACHE_TTL);
 return NextResponse.json(payload);
 } catch (e) {
 const archiveApiReason = (e as { archiveApiReason?: string })?.archiveApiReason;
 return NextResponse.json(
 { error: archiveApiReason ?? errText(e), fetchedAt: Date.now(), attribution: ATTRIBUTION },
 { status: 502 },
 );
 }
}
