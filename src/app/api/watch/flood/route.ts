import dns from "node:dns";
import net from "node:net";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { rateLimit, sweepIfNeeded } from "@/lib/api-guard";
import type { FloodDay, FloodResponse } from "@/components/earth/earth-watch-types";

// flood-api.open-meteo.com is dual-stack; some sandbox runtimes try IPv6 first and
// time out (ETIMEDOUT) before falling back. Prefer IPv4 for this process
// (same note as the rain route).
dns.setDefaultResultOrder("ipv4first");
// Node >=20.12 enables fetch "autoSelectFamily" (happy-eyeballs) with a ~250 ms
// per-attempt timeout; this host needs ~250-300 ms to accept TCP, so the v4 attempt
// can "time out", the v6 fallback is unreachable (ENETUNREACH) and fetch surfaces
// ETIMEDOUT. Disable it so the ipv4first order is followed to completion.
net.setDefaultAutoSelectFamily(false);

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Earth Watch: GloFAS river-discharge outlook, ALL keyless.
 *
 * - Open-Meteo Flood API (Copernicus GloFAS downstream): 30-day daily river
 * discharge plus the ensemble mean / max / min. This is a hydrological model
 * ensemble, a SCREENING TOOL, never an official flood warning. flaggedDays
 * are computed honestly here: discharge > 1.3 x ensemble mean for that day.
 *
 * Honesty:
 * - GloFAS JSON errors carry a human-readable `reason` → surfaced verbatim.
 * - Cells with no river at all come back with every discharge value `null` →
 * we return `{ noRiverData: true }` instead of pretending.
 * - Success is cached 30 min keyed by a 0.5°-rounded coordinate grid.
 */

const CACHE_TTL = 30 * 60 * 1000;
const SOURCE_TIMEOUT_MS = 12_000;

const RIVER_NOTE =
 "GloFAS river discharge ensemble forecast, screening tool only, NOT an official flood warning";
const ATTRIBUTION = "Copernicus GloFAS via Open-Meteo Flood API";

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

async function fetchFlood(lat: number, lon: number): Promise<Omit<FloodResponse, "fetchedAt">> {
 const url =
 `https://flood-api.open-meteo.com/v1/flood?latitude=${lat}&longitude=${lon}` +
 "&daily=river_discharge,river_discharge_mean,river_discharge_max,river_discharge_min&forecast_days=30";
 const res = await fetchWithTimeout(url);
 const json = (await res.json().catch(() => null)) as {
 error?: boolean;
 reason?: string;
 daily?: {
 time?: unknown[];
 river_discharge?: unknown[];
 river_discharge_mean?: unknown[];
 river_discharge_max?: unknown[];
 river_discharge_min?: unknown[];
 };
 } | null;
 if (!res.ok || !json || json.error) {
 const reason = str(json?.reason) ?? `GloFAS flood API HTTP ${res.status}`;
 const err = new Error(reason) as Error & { floodApiReason?: string };
 err.floodApiReason = reason;
 throw err;
 }

 const dates = Array.isArray(json.daily?.time) ? (json.daily?.time as unknown[]) : [];
 const dis = Array.isArray(json.daily?.river_discharge) ? (json.daily?.river_discharge as unknown[]) : [];
 const means = Array.isArray(json.daily?.river_discharge_mean)
 ? (json.daily?.river_discharge_mean as unknown[])
 : [];
 const maxs = Array.isArray(json.daily?.river_discharge_max) ? (json.daily?.river_discharge_max as unknown[]) : [];
 const mins = Array.isArray(json.daily?.river_discharge_min) ? (json.daily?.river_discharge_min as unknown[]) : [];

 const daily: FloodDay[] = [];
 for (let i = 0; i < dates.length && daily.length < 30; i++) {
 const date = typeof dates[i] === "string" ? (dates[i] as string) : undefined;
 if (!date) continue;
 daily.push({
 date,
 discharge: numOrNull(dis[i]),
 mean: numOrNull(means[i]),
 max: numOrNull(maxs[i]),
 min: numOrNull(mins[i]),
 });
 }
 if (daily.length === 0) {
 throw new Error("GloFAS flood API returned no daily rows");
 }

 // honest no-river state: every discharge value is null → there is no modeled river here
 const noRiverData = daily.every((d) => d.discharge === null);
 if (noRiverData) {
 return { daily: [], flaggedDays: [], noRiverData: true, riverNote: RIVER_NOTE, attribution: ATTRIBUTION };
 }

 // flagged = modeled discharge exceeds 1.3 x the ensemble mean for that day
 // (computed only where both values are finite, no fabrication)
 const flaggedDays: number[] = [];
 for (let i = 0; i < daily.length; i++) {
 const d = daily[i];
 if (d.discharge !== null && d.mean !== null && d.discharge > 1.3 * d.mean) {
 flaggedDays.push(i);
 }
 }

 return { daily, flaggedDays, riverNote: RIVER_NOTE, attribution: ATTRIBUTION };
}

export async function GET(req: NextRequest) {
 const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
 sweepIfNeeded();
 if (!rateLimit(`watch-flood:${ip}`, 30, 60_000).ok) {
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

 // cache keyed by 0.5° grid so nearby queries share entries (30 min TTL)
 const key = `watch-flood:${(Math.round(lat * 2) / 2).toFixed(1)},${(Math.round(lon * 2) / 2).toFixed(1)}`;
 const hit = cache.get(key);
 if (hit && Date.now() - hit.t < CACHE_TTL) {
 return NextResponse.json(hit.data);
 }

 try {
 const data = await fetchFlood(lat, lon);
 const payload = { ...data, fetchedAt: Date.now() };
 cache.set(key, { t: Date.now(), data: payload });
 return NextResponse.json(payload);
 } catch (e) {
 const floodApiReason = (e as { floodApiReason?: string })?.floodApiReason;
 return NextResponse.json(
 { error: floodApiReason ?? errText(e), fetchedAt: Date.now(), attribution: ATTRIBUTION },
 { status: 502 }
 );
 }
}
