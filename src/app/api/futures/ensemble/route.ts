import dns from "node:dns";
import net from "node:net";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { rateLimit, sweepIfNeeded } from "@/lib/api-guard";
import { getApiKey } from "@/lib/keys";
import type { EnsembleDay, EnsembleResponse, EnsembleSource } from "@/components/earth/futures-types";

// Dual-stack hosts (Open-Meteo, Visual Crossing, ...) can hang the sandbox's
// IPv6-first resolution, and Node >=20.12 additionally races attempts with a
// ~250 ms happy-eyeballs timeout (see watch/forecast for the full story).
// Prefer IPv4 and disable auto-select so the 10 s per-source timeout is the
// only deadline that matters.
dns.setDefaultResultOrder("ipv4first");
net.setDefaultAutoSelectFamily(false);

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Earth Futures, multi-model rainfall forecast ensemble.
 *
 * Six independent numerical weather models are asked IN PARALLEL for daily
 * precipitation at one point:
 *
 * - openmeteo (keyless) Open-Meteo forecast API: ECMWF/GFS blend
 * - visualcrossing (key) Visual Crossing timeline API
 * - tomorrow_io (key) Tomorrow.io v4 forecast, 1d timestep
 * - weatherapi_com (key) WeatherAPI.com forecast.json, 14 days
 * - pirateweather (key) Pirate Weather (Dark-Sky shaped), SI units
 * - meteosource (key) Meteosource point API, daily section
 *
 * Honesty rules:
 * - one failing source NEVER fails the request: its verbatim-ish error is
 * reported in sources[].error (truncated to ~160 chars) and HTTP stays 200.
 * Even "all six failed" is a 200 with every error listed, nothing invented.
 * - consensus mean / spread / agreement are computed ONLY where at least two
 * models returned data for that date, and are null otherwise.
 * - keys resolve server-side via getApiKey (env var first, then Key Vault DB
 * row) and NEVER appear anywhere in the response.
 * - Meteosource's response shape is undocumented for our purposes: if it does
 * not match, that source is skipped honestly, not guessed.
 * - successful responses (≥1 model ok) are cached 15 min keyed by a 0.5°-
 * rounded grid so nearby queries share entries and free tiers stay safe.
 */

const CACHE_TTL = 15 * 60 * 1000;
const SOURCE_TIMEOUT_MS = 10_000;
const WINDOW_DAYS = 16;

const NOTE =
 "Numerical weather model forecasts, not observations. Wide spread = low confidence. Rainfall agreement is computed only where at least two models returned data.";

const NO_KEY_ERROR = "no key configured (owner adds it in the Key Vault)";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const QuerySchema = z.object({
 lat: z.coerce.number().min(-90).max(90),
 lon: z.coerce.number().min(-180).max(180),
});

const cache = new Map<string, { t: number; data: unknown }>();

/** One source's daily precipitation: YYYY-MM-DD → mm (already filtered to the window). */
type DayMap = Map<string, number>;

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

/** finite number → number; anything else (incl. upstream `null` gaps) → null */
function numOrNull(v: unknown): number | null {
 return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** strict YYYY-MM-DD guard, everything else is an honest absence */
function asDate(v: unknown): string | undefined {
 return typeof v === "string" && DATE_RE.test(v) ? v : undefined;
}

function dateFromEpochSeconds(t: unknown): string | undefined {
 if (typeof t !== "number" || !Number.isFinite(t)) return undefined;
 return new Date(t * 1000).toISOString().slice(0, 10);
}

function round1(v: number): number {
 return Math.round(v * 10) / 10;
}

function trunc(s: string): string {
 return s.length > 160 ? `${s.slice(0, 157)}...` : s;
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

/** Best-effort verbatim message out of an upstream JSON error body. */
function extractApiError(json: unknown): string | undefined {
 if (!json || typeof json !== "object") return undefined;
 const o = json as Record<string, unknown>;
 const direct = [o.reason, o.message, o.detail, o.description].find(
 (v): v is string => typeof v === "string" && v.trim().length > 0
 );
 if (direct) return direct.trim();
 if (typeof o.error === "string" && o.error.trim()) return o.error.trim();
 if (o.error && typeof o.error === "object") {
 const e = o.error as Record<string, unknown>;
 const m = [e.message, e.code, e.status].find(
 (v): v is string => typeof v === "string" && v.trim().length > 0
 );
 if (m) return m.trim();
 }
 if (o.data && typeof o.data === "object") {
 const d = (o.data as Record<string, unknown>).error;
 if (typeof d === "string" && d.trim()) return d.trim();
 if (d && typeof d === "object") {
 const e = d as Record<string, unknown>;
 const m = [e.message, e.code].find(
 (v): v is string => typeof v === "string" && v.trim().length > 0
 );
 if (m) return m.trim();
 }
 }
 return undefined;
}

/** Union calendar is bounded to today (UTC) .. today+15, "up to 16 days from today". */
function inWindow(date: string): boolean {
 const now = Date.now();
 const start = new Date(now).toISOString().slice(0, 10);
 const end = new Date(now + (WINDOW_DAYS - 1) * 86400000).toISOString().slice(0, 10);
 return date >= start && date <= end;
}

// ---------- per-source fetchers (each returns an in-window DayMap or throws) ----------

async function fetchOpenMeteo(lat: number, lon: number): Promise<DayMap> {
 const url =
 `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
 "&daily=precipitation_sum,precipitation_probability_max&forecast_days=16&timezone=auto";
 const res = await fetchWithTimeout(url);
 const json = (await res.json().catch(() => null)) as {
 error?: boolean;
 reason?: string;
 daily?: { time?: unknown[]; precipitation_sum?: unknown[] };
 } | null;
 // Open-Meteo returns JSON errors with a human-readable `reason`, pass it through
 if (!res.ok || !json || json.error) {
 throw new Error(str(json?.reason) ?? `Open-Meteo HTTP ${res.status}`);
 }
 const times = Array.isArray(json.daily?.time) ? (json.daily?.time as unknown[]) : [];
 const sums = Array.isArray(json.daily?.precipitation_sum) ? (json.daily?.precipitation_sum as unknown[]) : [];
 const map: DayMap = new Map();
 for (let i = 0; i < times.length; i++) {
 const date = asDate(times[i]);
 const mm = numOrNull(sums[i]);
 if (date && mm !== null && inWindow(date)) map.set(date, mm);
 }
 if (map.size === 0) throw new Error("Open-Meteo returned no daily precipitation rows in the 16-day window");
 return map;
}

async function fetchVisualCrossing(lat: number, lon: number): Promise<DayMap> {
 const key = await getApiKey("visualcrossing");
 if (!key) throw new Error(NO_KEY_ERROR);
 const url =
 `https://weather.visualcrossing.com/VisualCrossingWebServices/rest/services/timeline/${lat},${lon}` +
 `?unitGroup=metric&include=days&key=${encodeURIComponent(key)}&contentType=json`;
 const res = await fetchWithTimeout(url);
 const json = (await res.json().catch(() => null)) as { days?: unknown[] } | null;
 if (!res.ok || !json) {
 throw new Error(extractApiError(json) ?? `Visual Crossing HTTP ${res.status}`);
 }
 const rows = Array.isArray(json.days) ? (json.days as unknown[]) : [];
 const map: DayMap = new Map();
 for (const row of rows) {
 const d = row as { datetime?: unknown; precip?: unknown };
 const date = asDate(d.datetime);
 const mm = numOrNull(d.precip);
 if (date && mm !== null && inWindow(date)) map.set(date, mm);
 }
 if (map.size === 0) throw new Error("Visual Crossing returned no daily precipitation rows in the 16-day window");
 return map;
}

async function fetchTomorrowIo(lat: number, lon: number): Promise<DayMap> {
 const key = await getApiKey("tomorrow_io");
 if (!key) throw new Error(NO_KEY_ERROR);
 const url =
 `https://api.tomorrow.io/v4/weather/forecast?location=${lat},${lon}` +
 `&timesteps=1d&units=metric&apikey=${encodeURIComponent(key)}`;
 const res = await fetchWithTimeout(url);
 const json = (await res.json().catch(() => null)) as {
 data?: { timelines?: unknown };
 timelines?: unknown;
 } | null;
 if (!res.ok) throw new Error(extractApiError(json) ?? `Tomorrow.io HTTP ${res.status}`);
 // observed shapes: { timelines: { daily: [...] } } (v4 today) and the documented
 // { data: { timelines: [{ timestep: "1d", values: [...] }] } }, handle both
 const timelines = json?.data?.timelines ?? json?.timelines;
 let rows: unknown[] = [];
 if (Array.isArray(timelines)) {
 const list = timelines as { timestep?: unknown; values?: unknown }[];
 const daily = list.find((t) => t.timestep === "daily") ?? list.find((t) => t.timestep === "1d") ?? list[0];
 if (daily && Array.isArray(daily.values)) rows = daily.values as unknown[];
 } else if (timelines && typeof timelines === "object") {
 const obj = timelines as Record<string, unknown>;
 const daily = obj.daily ?? obj["1d"];
 if (Array.isArray(daily)) rows = daily as unknown[];
 }
 if (rows.length === 0) throw new Error("Tomorrow.io response shape not recognized (no daily timeline)");
 const map: DayMap = new Map();
 for (const row of rows) {
 const r = row as { time?: unknown; values?: Record<string, unknown> };
 const date = asDate(typeof r.time === "string" ? r.time.slice(0, 10) : undefined);
 // spec'd precipitationAvg is absent on some plan/param combos, the day's
 // rainAccumulationSum (mm) is the honest analogue of precipitation_sum
 const mm = numOrNull(r.values?.precipitationAvg) ?? numOrNull(r.values?.rainAccumulationSum);
 if (date && mm !== null && inWindow(date)) map.set(date, mm);
 }
 if (map.size === 0) throw new Error("Tomorrow.io returned no daily precipitation rows in the 16-day window");
 return map;
}

async function fetchWeatherApiCom(lat: number, lon: number): Promise<DayMap> {
 const key = await getApiKey("weatherapi_com");
 if (!key) throw new Error(NO_KEY_ERROR);
 const url = `https://api.weatherapi.com/v1/forecast.json?key=${encodeURIComponent(key)}&q=${lat},${lon}&days=14`;
 const res = await fetchWithTimeout(url);
 const json = (await res.json().catch(() => null)) as {
 forecast?: { forecastday?: unknown[] };
 } | null;
 if (!res.ok || !json) throw new Error(extractApiError(json) ?? `WeatherAPI.com HTTP ${res.status}`);
 const rows = Array.isArray(json.forecast?.forecastday) ? (json.forecast.forecastday as unknown[]) : [];
 const map: DayMap = new Map();
 for (const row of rows) {
 const d = row as { date?: unknown; day?: { precip_mm?: unknown; totalprecip_mm?: unknown } };
 const date = asDate(d.date);
 // forecast.json names it totalprecip_mm (precip_mm kept as spec'd fallback)
 const mm = numOrNull(d.day?.precip_mm) ?? numOrNull(d.day?.totalprecip_mm);
 if (date && mm !== null && inWindow(date)) map.set(date, mm);
 }
 if (map.size === 0) throw new Error("WeatherAPI.com returned no daily precipitation rows in the 14-day window");
 return map;
}

async function fetchPirateWeather(lat: number, lon: number): Promise<DayMap> {
 const key = await getApiKey("pirateweather");
 if (!key) throw new Error(NO_KEY_ERROR);
 const url = `https://api.pirateweather.net/forecast/${encodeURIComponent(key)}/${lat},${lon}?units=si`;
 const res = await fetchWithTimeout(url);
 const json = (await res.json().catch(() => null)) as { daily?: { data?: unknown[] } } | null;
 if (!res.ok || !json) throw new Error(extractApiError(json) ?? `Pirate Weather HTTP ${res.status}`);
 const rows = Array.isArray(json.daily?.data) ? (json.daily.data as unknown[]) : [];
 const map: DayMap = new Map();
 for (const row of rows) {
 const d = row as { time?: unknown; precipAccumulation?: unknown };
 const date = dateFromEpochSeconds(d.time); // epoch SECONDS
 const mm = numOrNull(d.precipAccumulation);
 if (date && mm !== null && inWindow(date)) map.set(date, mm);
 }
 if (map.size === 0) throw new Error("Pirate Weather returned no daily precipitation rows in the 16-day window");
 return map;
}

async function fetchMeteosource(lat: number, lon: number): Promise<DayMap> {
 const key = await getApiKey("meteosource");
 if (!key) throw new Error(NO_KEY_ERROR);
 const suffix = `?key=${encodeURIComponent(key)}&lat=${lat}&lon=${lon}&sections=daily`;
 // the legacy /point path 404s at nginx for current keys, fall back to the
 // live /flexi/point endpoint so upstream errors surface verbatim and honest
 const res1 = await fetchWithTimeout(`https://www.meteosource.com/api/v1/point${suffix}`);
 let json = (await res1.json().catch(() => null)) as unknown;
 let res = res1;
 if (!res1.ok) {
 res = await fetchWithTimeout(`https://www.meteosource.com/api/v1/flexi/point${suffix}`);
 json = (await res.json().catch(() => null)) as unknown;
 if (!res.ok) throw new Error(extractApiError(json) ?? `Meteosource HTTP ${res.status}`);
 }
 // Shape is not documented for the daily section, parse defensively or skip honestly.
 const daily = (json as { daily?: { data?: unknown } } | null)?.daily;
 const rows = daily && Array.isArray(daily.data) ? (daily.data as unknown[]) : null;
 if (!rows) throw new Error("response shape not recognized (honest skip)");
 const map: DayMap = new Map();
 for (const row of rows) {
 const d = row as {
 day?: unknown;
 all_day?: Record<string, unknown>;
 precipitation_total?: unknown;
 precipitation?: unknown;
 };
 const date = asDate(d.day);
 const mm =
 numOrNull(d.all_day?.precipitation_total) ??
 numOrNull(d.all_day?.precipitation) ??
 numOrNull(d.precipitation_total) ??
 numOrNull(d.precipitation);
 if (date && mm !== null && inWindow(date)) map.set(date, mm);
 }
 if (map.size === 0) throw new Error("Meteosource returned no daily precipitation rows in the 16-day window");
 return map;
}

// ---------- ensemble assembly ----------

interface SourceDef {
 id: string;
 label: string;
 keyless: boolean;
 attribution: string;
 fetch: (lat: number, lon: number) => Promise<DayMap>;
}

const SOURCES: SourceDef[] = [
 {
 id: "openmeteo",
 label: "Open-Meteo (ECMWF/GFS blend)",
 keyless: true,
 attribution: "Open-Meteo (ECMWF/GFS blend)",
 fetch: fetchOpenMeteo,
 },
 { id: "visualcrossing", label: "Visual Crossing", keyless: false, attribution: "Visual Crossing", fetch: fetchVisualCrossing },
 { id: "tomorrow_io", label: "Tomorrow.io", keyless: false, attribution: "Tomorrow.io", fetch: fetchTomorrowIo },
 { id: "weatherapi_com", label: "WeatherAPI.com", keyless: false, attribution: "WeatherAPI.com", fetch: fetchWeatherApiCom },
 { id: "pirateweather", label: "Pirate Weather", keyless: false, attribution: "Pirate Weather", fetch: fetchPirateWeather },
 { id: "meteosource", label: "Meteosource", keyless: false, attribution: "Meteosource", fetch: fetchMeteosource },
];

/**
 * Never throws: every source failure is recorded per-source, so the whole
 * request degrades honestly instead of failing.
 */
async function runEnsemble(lat: number, lon: number): Promise<Omit<EnsembleResponse, "fetchedAt" | "lat" | "lon">> {
 const settled = await Promise.allSettled(SOURCES.map((s) => s.fetch(lat, lon)));

 const maps = new Map<string, DayMap>();
 const sources: EnsembleSource[] = SOURCES.map((def, i) => {
 const out = settled[i];
 if (out.status === "fulfilled") {
 maps.set(def.id, out.value);
 return {
 id: def.id,
 label: def.label,
 ok: true,
 days: out.value.size,
 keyless: def.keyless,
 attribution: def.attribution,
 };
 }
 maps.set(def.id, new Map());
 return {
 id: def.id,
 label: def.label,
 ok: false,
 days: 0,
 keyless: def.keyless,
 attribution: def.attribution,
 error: trunc(errText(out.reason)),
 };
 });

 // union calendar of every in-window date at least one model reported
 const dates = new Set<string>();
 for (const m of maps.values()) {
 for (const d of m.keys()) dates.add(d);
 }

 const days: EnsembleDay[] = [...dates].sort().map((date) => {
 const values: Record<string, number | null> = {};
 for (const def of SOURCES) {
 const v = maps.get(def.id)?.get(date);
 values[def.id] = v === undefined ? null : v;
 }
 const vals = Object.values(values).filter((v): v is number => v !== null);
 let mean: number | null = null;
 let spread: number | null = null;
 let agree: EnsembleDay["agree"] = null;
 if (vals.length >= 2) {
 mean = round1(vals.reduce((a, b) => a + b, 0) / vals.length);
 spread = round1(Math.max(...vals) - Math.min(...vals));
 agree = spread <= 2 ? "high" : spread <= 5 ? "medium" : "low";
 }
 return { date, values, mean, spread, agree };
 });

 const modelsCount = sources.filter((s) => s.ok).length;
 return { days, sources, modelsCount, note: NOTE };
}

export async function GET(req: NextRequest) {
 const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
 sweepIfNeeded();
 if (!rateLimit(`futures-ensemble:${ip}`, 30, 60_000).ok) {
 return NextResponse.json({ error: "rate limited" }, { status: 429 });
 }

 const parsed = QuerySchema.safeParse({
 lat: req.nextUrl.searchParams.get("lat") ?? NaN,
 lon: req.nextUrl.searchParams.get("lon") ?? NaN,
 });
 if (!parsed.success) {
 // only bad coordinates (or rate limiting) fail the request
 return NextResponse.json(
 { error: parsed.error.issues[0]?.message ?? "invalid coordinates" },
 { status: 400 }
 );
 }
 const { lat, lon } = parsed.data;

 // cache keyed by 0.5° grid so nearby queries share entries (15 min TTL)
 const key = `futures-ensemble:${(Math.round(lat * 2) / 2).toFixed(1)},${(Math.round(lon * 2) / 2).toFixed(1)}`;
 const hit = cache.get(key);
 if (hit && Date.now() - hit.t < CACHE_TTL) {
 return NextResponse.json(hit.data);
 }

 const data = await runEnsemble(lat, lon);
 const payload: EnsembleResponse = { lat, lon, ...data, fetchedAt: Date.now() };
 // cache only honest successes (≥1 model ok); an all-fail response stays
 // uncached so a transient upstream outage is retried, not frozen for 15 min
 if (data.modelsCount > 0) {
 cache.set(key, { t: Date.now(), data: payload });
 }
 return NextResponse.json(payload);
}
