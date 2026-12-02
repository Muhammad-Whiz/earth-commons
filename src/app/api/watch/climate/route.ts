import dns from "node:dns";
import net from "node:net";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { rateLimit, sweepIfNeeded } from "@/lib/api-guard";
import type { ClimateResponse, ClimateYearPoint } from "@/components/earth/earth-watch-types";

// climate-api.open-meteo.com is dual-stack; some sandbox runtimes try IPv6 first and
// time out (ETIMEDOUT) before falling back. Prefer IPv4 for this process
// (same note as the rain route).
dns.setDefaultResultOrder("ipv4first");
// Node >=20.12 enables fetch "autoSelectFamily" (happy-eyeballs) with a ~250 ms
// per-attempt timeout; this host needs ~300 ms to accept TCP, so the v4 attempt
// "times out", the v6 fallback is unreachable (ENETUNREACH) and fetch surfaces
// ETIMEDOUT. Disable it so the ipv4first order is followed to completion.
net.setDefaultAutoSelectFamily(false);

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Earth Watch: CMIP6 climate projection 1950–2050, ALL keyless.
 *
 * - Open-Meteo Climate API (CMIP6 HighResMIP): daily temperature_2m_mean and
 * precipitation_sum for the single model MRI-AGCM3-2-S across its full
 * 1950-2050 run. NOTE: the deployed climate API does NOT support `monthly=`
 * aggregation or the model name MRI_AGCM4_2_0 (both rejected/ignored), so we
 * fetch DAILY values and downsample server-side to yearly means/totals:
 * the client receives ~101 points, not the ~850 KB daily payload.
 *
 * Computation (all honest, from the daily series):
 * - baseline = mean annual temperature / mean annual precipitation total, 1991-2020
 * - proj = the same statistics for 2031-2040 and 2041-2050, plus deltas
 * - series = one {year, tempC, precipMm} point per year with data
 *
 * This is a MODEL PROJECTION of a single climate model, not a forecast of any
 * individual year, the UI must keep that label. Results are cached 24 h
 * (climate barely changes day to day) keyed by a 0.5°-rounded coordinate grid.
 */

const CACHE_TTL = 24 * 60 * 60 * 1000;
// the 1950-2050 daily payload is ~850 KB and slow, allow a generous timeout
const SOURCE_TIMEOUT_MS = 30_000;

const MODEL_NOTE =
 "CMIP6 HighResMIP model MRI-AGCM3-2-S, single-model 1950-2050 run, a projection, not a forecast of any single year";
const ATTRIBUTION = "Open-Meteo Climate API (CMIP6)";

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

interface YearAccum {
 tempSum: number;
 tempCount: number;
 precipSum: number;
 precipCount: number;
}

async function fetchClimate(lat: number, lon: number): Promise<Omit<ClimateResponse, "fetchedAt">> {
 const url =
 `https://climate-api.open-meteo.com/v1/climate?latitude=${lat}&longitude=${lon}` +
 "&start_date=1950-01-01&end_date=2050-12-31&models=MRI_AGCM3_2_S&daily=temperature_2m_mean,precipitation_sum";
 const res = await fetchWithTimeout(url);
 const json = (await res.json().catch(() => null)) as {
 error?: boolean;
 reason?: string;
 daily?: { time?: unknown[]; temperature_2m_mean?: unknown[]; precipitation_sum?: unknown[] };
 } | null;
 if (!res.ok || !json || json.error) {
 const reason = str(json?.reason) ?? `Open-Meteo Climate API HTTP ${res.status}`;
 const err = new Error(reason) as Error & { climateApiReason?: string };
 err.climateApiReason = reason;
 throw err;
 }

 const dates = Array.isArray(json.daily?.time) ? (json.daily?.time as unknown[]) : [];
 const temps = Array.isArray(json.daily?.temperature_2m_mean)
 ? (json.daily?.temperature_2m_mean as unknown[])
 : [];
 const precips = Array.isArray(json.daily?.precipitation_sum)
 ? (json.daily?.precipitation_sum as unknown[])
 : [];
 if (dates.length === 0) {
 throw new Error("Open-Meteo Climate API returned no daily rows");
 }

 // downsample daily → yearly (mean temperature, total precipitation) server-side
 const byYear = new Map<number, YearAccum>();
 for (let i = 0; i < dates.length; i++) {
 const ds = typeof dates[i] === "string" ? (dates[i] as string) : undefined;
 if (!ds || ds.length < 4) continue;
 const year = Number.parseInt(ds.slice(0, 4), 10);
 if (!Number.isFinite(year)) continue;
 const t = numOrNull(temps[i]);
 const p = numOrNull(precips[i]);
 if (t === null && p === null) continue;
 let acc = byYear.get(year);
 if (!acc) {
 acc = { tempSum: 0, tempCount: 0, precipSum: 0, precipCount: 0 };
 byYear.set(year, acc);
 }
 if (t !== null) {
 acc.tempSum += t;
 acc.tempCount += 1;
 }
 if (p !== null) {
 acc.precipSum += p;
 acc.precipCount += 1;
 }
 }

 // one point per year that actually has data (honest gaps stay gaps)
 const series: ClimateYearPoint[] = [...byYear.entries()]
 .filter(([, acc]) => acc.tempCount > 0 || acc.precipCount > 0)
 .sort((a, b) => a[0] - b[0])
 .map(([year, acc]) => ({
 year,
 tempC: acc.tempCount > 0 ? r2(acc.tempSum / acc.tempCount) : null,
 precipMm: acc.precipCount > 0 ? r1(acc.precipSum) : null,
 }));
 if (series.length === 0) {
 throw new Error("Open-Meteo Climate API returned rows but no usable yearly data");
 }

 const meanOf = (from: number, to: number, key: "tempC" | "precipMm"): number | null => {
 const vals = series.filter((p) => p.year >= from && p.year <= to && p[key] !== null).map((p) => p[key] as number);
 if (vals.length === 0) return null;
 return vals.reduce((s, v) => s + v, 0) / vals.length;
 };

 const baseTemp = meanOf(1991, 2020, "tempC");
 const basePrecip = meanOf(1991, 2020, "precipMm");
 if (baseTemp === null || basePrecip === null) {
 throw new Error("Baseline period 1991-2020 has no data in the model series");
 }

 const period = (from: number, to: number, label: string) => {
 const tempC = meanOf(from, to, "tempC");
 const precipMm = meanOf(from, to, "precipMm");
 return {
 period: label,
 tempC: tempC !== null ? r2(tempC) : null,
 precipMm: precipMm !== null ? r1(precipMm) : null,
 dTempC: tempC !== null ? r2(tempC - baseTemp) : null,
 dPrecipPct: precipMm !== null ? r1(((precipMm - basePrecip) / basePrecip) * 100) : null,
 };
 };

 return {
 baseline: { tempC: r2(baseTemp), precipMm: r1(basePrecip) },
 proj: [period(2031, 2040, "2031\u20132040"), period(2041, 2050, "2041\u20132050")],
 series,
 modelNote: MODEL_NOTE,
 attribution: ATTRIBUTION,
 };
}

export async function GET(req: NextRequest) {
 const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
 sweepIfNeeded();
 if (!rateLimit(`watch-climate:${ip}`, 20, 60_000).ok) {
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

 // cache keyed by 0.5° grid, 24 h TTL, climate projections barely change
 const key = `watch-climate:${(Math.round(lat * 2) / 2).toFixed(1)},${(Math.round(lon * 2) / 2).toFixed(1)}`;
 const hit = cache.get(key);
 if (hit && Date.now() - hit.t < CACHE_TTL) {
 return NextResponse.json(hit.data);
 }

 try {
 const data = await fetchClimate(lat, lon);
 const payload = { ...data, fetchedAt: Date.now() };
 cache.set(key, { t: Date.now(), data: payload });
 return NextResponse.json(payload);
 } catch (e) {
 const climateApiReason = (e as { climateApiReason?: string })?.climateApiReason;
 return NextResponse.json(
 { error: climateApiReason ?? errText(e), fetchedAt: Date.now(), attribution: ATTRIBUTION },
 { status: 502 }
 );
 }
}
