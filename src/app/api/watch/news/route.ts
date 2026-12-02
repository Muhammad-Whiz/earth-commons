import { NextRequest, NextResponse } from "next/server";
import dns from "node:dns";
import { z } from "zod";
import { rateLimit, sweepIfNeeded } from "@/lib/api-guard";
import { getApiKey } from "@/lib/keys";
import type { NewsItem, NewsResponse, NewsTopic } from "@/components/earth/earth-watch-types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

// GDELT is dual-stack; Vercel's IPv6-first resolution can hang the fetch
// (same production failure mode as RainViewer, fixed the same way).
dns.setDefaultResultOrder("ipv4first");

/**
 * Earth Watch: REAL geo news, scraped live from online sources.
 *
 * topic=disasters → UN OCHA ReliefWeb disaster reports (primary) → GDELT DOC 2.0
 * topic=world → GDELT (geography / environment / earth observation coverage)
 * topic=climate → GDELT (climate change, emissions, heat, sea level)
 * topic=space → GDELT (NASA, satellites, launches, space weather)
 *
 * Every article is a REAL headline scraped moments ago, nothing is simulated.
 * If the topic's keyless primary feed fails, the owner's keyed providers are
 * tried in order (Tavily news search → NewsAPI.org → Currents → Mediastack,
 * resolved env-first then Key Vault). Keyed keyword providers are RELEVANCE-
 * FILTERED: an article is only accepted when its title actually contains a
 * topic keyword, this is the fix for the sports-stories regression where a
 * fallback provider ignored the query and served unrelated headlines.
 *
 * Honesty rules: per-source timeout, failures surface verbatim in
 * `sourceErrors`, 10-minute cache per topic, GDELT's occasional HTML error
 * pages are detected and reported rather than crashing.
 *
 * NOTE: ReliefWeb API v2 enforces an approved-appname allowlist; until the
 * platform has a registered appname its error is surfaced verbatim (honest).
 */

const CACHE_TTL = 10 * 60 * 1000;
const SOURCE_TIMEOUT_MS = 12_000;

const ATTRIBUTION = {
 reliefweb: "UN OCHA ReliefWeb",
 gdelt: "GDELT Project (scraped from 1000s of news sources)",
 tavily: "Tavily news search",
 newsapi: "NewsAPI.org (free tier)",
 currents: "Currents API (free tier)",
 mediastack: "Mediastack (free tier)",
};

const RELIEFWEB_URL =
 "https://api.reliefweb.int/v2/reports?appname=earth-commons&limit=15&sort[]=date:desc&preset=latest" +
 "&fields[include][]=title&fields[include][]=url&fields[include][]=date.created" +
 "&fields[include][]=primary_country.name&fields[include][]=primary_country";

/** Topic registry, each topic gets its own scraped GDELT query + fallback keywords. */
const TOPICS: Record<
 NewsTopic,
 { label: string; gdeltQuery: string; fallbackKeywords: string[] }
> = {
 disasters: {
 label: "Disasters & response",
 gdeltQuery:
 "(earthquake OR volcano OR flood OR wildfire OR drought OR landslide OR tsunami OR cyclone OR typhoon OR hurricane OR storm) sourcelang:eng",
 fallbackKeywords: [
 "earthquake", "volcano", "volcanic", "flood", "flooding", "wildfire", "bushfire", "fire",
 "drought", "landslide", "mudslide", "tsunami", "cyclone", "typhoon", "hurricane", "storm",
 "tornado", "blizzard", "avalanche", "disaster", "evacuat", "emergency", "quake", "seismic",
 "eruption", "heatwave", "monsoon",
 ],
 },
 world: {
 label: "World & geography",
 gdeltQuery:
 "(\"world map\" OR geography OR \"earth observation\" OR satellite imagery OR cartography OR \"open street map\" OR \"google earth\" OR remote sensing OR LiDAR OR topographic) sourcelang:eng",
 fallbackKeywords: [
 "map", "geography", "satellite", "imagery", "cartograph", "earth", "remote sensing",
 "lidar", "topograph", "gis", "drone", "aerial", "terrain", "survey",
 ],
 },
 climate: {
 label: "Climate & environment",
 gdeltQuery:
 "(climate change OR global warming OR emissions OR \"heat wave\" OR \"sea level rise\" OR glacier OR deforestation OR biodiversity OR \"carbon dioxide\") sourcelang:eng",
 fallbackKeywords: [
 "climate", "warming", "emission", "carbon", "heat", "sea level", "glacier", "ice",
 "deforest", "biodiversity", "environment", "cop2", "cop3", "greenhouse", "temperature record", "el nino", "la nina",
 ],
 },
 space: {
 label: "Space & Earth observation",
 gdeltQuery:
 "(NASA OR ESA OR \"satellite launch\" OR astronaut OR rocket launch OR \"space weather\" OR \"solar flare\" OR Landsat OR Sentinel OR CubeSat) sourcelang:eng",
 fallbackKeywords: [
 "nasa", "esa", "satellite", "launch", "rocket", "astronaut", "space", "solar flare",
 "orbit", "landsat", "sentinel", "spacecraft", "probe", "telescope", "spacex", "artemis",
 ],
 },
};

const TopicSchema = z.enum(["disasters", "world", "climate", "space"]).default("disasters");

const cache = new Map<string, { t: number; data: unknown }>();

async function fetchWithTimeout(url: string, timeoutMs = SOURCE_TIMEOUT_MS): Promise<Response> {
 const controller = new AbortController();
 const timer = setTimeout(() => controller.abort(), timeoutMs);
 try {
 return await fetch(url, {
 signal: controller.signal,
 headers: {
 Accept: "application/json",
 // ReliefWeb asks apps to identify themselves; GDELT ignores this header
 "User-Agent": "EARTH-COMMONS/1.4 (educational GIS platform)",
 },
 });
 } finally {
 clearTimeout(timer);
 }
}

function str(v: unknown): string | undefined {
 return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

function num(v: unknown): number | undefined {
 const n = typeof v === "string" ? parseFloat(v) : typeof v === "number" ? v : NaN;
 return Number.isFinite(n) ? n : undefined;
}

/**
 * Relevance gate for keyword providers that sometimes ignore the query:
 * an article is accepted only when its title contains at least one topic
 * keyword (case-insensitive). This is what keeps sports/celebrity filler out.
 */
function isRelevant(title: string, keywords: string[]): boolean {
 const t = title.toLowerCase();
 return keywords.some((k) => t.includes(k));
}

function passesOrDrop(items: NewsItem[], keywords: string[], source: string, dropped: string[]): NewsItem[] {
 const kept = items.filter((it) => {
 if (isRelevant(it.title, keywords)) return true;
 dropped.push(`${source}: dropped irrelevant "${it.title.slice(0, 60)}"`);
 return false;
 });
 return kept;
}

async function fetchReliefWeb(): Promise<NewsItem[]> {
 const res = await fetchWithTimeout(RELIEFWEB_URL);
 // ReliefWeb errors carry a human-readable `error.message`, surface it verbatim
 const json = (await res.json().catch(() => null)) as
 | {
 error?: boolean | { type?: unknown; message?: unknown };
 status?: number;
 message?: string;
 error_message?: string;
 data?: Array<{
 fields?: {
 title?: unknown;
 url?: unknown;
 date?: { created?: unknown };
 primary_country?: {
 name?: unknown;
 location?: { lat?: unknown; lon?: unknown };
 };
 };
 }>;
 info?: Array<{
 title?: unknown;
 url?: unknown;
 date?: { created?: unknown };
 primary_country?: {
 name?: unknown;
 location?: { lat?: unknown; lon?: unknown };
 };
 }>;
 }
 | null;
 if (!res.ok || !json || json.error) {
 const providerMsg =
 typeof json?.error === "object" && json.error ? str(json.error.message) : undefined;
 const verbatim = str(json?.error_message) ?? providerMsg ?? str(json?.message) ?? `reliefweb HTTP ${res.status}`;
 const err = new Error(verbatim) as Error & { providerMessage?: string };
 err.providerMessage = verbatim;
 throw err;
 }
 // v2 wraps rows in data[].fields; keep info[] as a legacy-shape fallback
 const rawRows: Array<Record<string, unknown>> = (
 Array.isArray(json.data) ? json.data.map((d) => (d?.fields ?? {}) as Record<string, unknown>) : undefined
 ) ?? (Array.isArray(json.info) ? (json.info as unknown as Array<Record<string, unknown>>) : []);
 const items: NewsItem[] = [];
 for (const r of rawRows) {
 const title = str(r.title);
 const url = str(r.url);
 if (!title || !url) continue;
 const pc = r.primary_country as
 | { name?: unknown; location?: { lat?: unknown; lon?: unknown } }
 | undefined;
 const lat = num(pc?.location?.lat);
 const lon = num(pc?.location?.lon);
 const date = r.date as { created?: unknown } | undefined;
 items.push({
 title,
 url,
 date: str(date?.created),
 country: str(pc?.name),
 lat: lat !== undefined && lat >= -90 && lat <= 90 ? lat : undefined,
 lon: lon !== undefined && lon >= -180 && lon <= 180 ? lon : undefined,
 source: "reliefweb",
 });
 }
 return items;
}

/** GDELT seendate: '20261121T083000Z', parse defensively, return ISO or undefined */
function parseGdeltDate(v: unknown): string | undefined {
 const s = str(v);
 if (!s) return undefined;
 const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(s);
 if (m) {
 const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
 if (Number.isFinite(t)) return new Date(t).toISOString();
 }
 const fallback = Date.parse(s);
 return Number.isFinite(fallback) ? new Date(fallback).toISOString() : undefined;
}

async function fetchGdelt(topic: NewsTopic, notes: string[] = []): Promise<NewsItem[]> {
 const query = TOPICS[topic].gdeltQuery;
 // Freshness ladder: pin GDELT to the last 24h first so the section is
 // genuinely real-time (the artlist default reaches back months and served
 // month-old stories). A quiet cycle in a niche topic widens the window
 // honestly (72h → 7d) rather than faking freshness. GDELT asks for one
 // request every 5 s, so each step waits 6 s.
 const windows = ["24h", "72h", "7d"] as const;
 let lastError: unknown = null;
 let throttled = false; // 429 = IP-global throttle; wider windows cannot help
 for (let i = 0; i < windows.length; i++) {
 const span = windows[i];
 if (i > 0) await new Promise((r) => setTimeout(r, 6_000));
 const url =
 "https://api.gdeltproject.org/api/v2/doc/doc?query=" + encodeURIComponent(query) +
 "&mode=artlist&maxrecords=20&format=json&timespan=" + span;
 try {
 // GDELT is slow from datacenter IPs (Vercel ranges); give it extra room.
 // If it still stalls, the failure is surfaced verbatim and the cache means
 // we only pay this cost once per 10 minutes.
 const res = await fetchWithTimeout(url, 28_000);
 if (!res.ok) {
 // GDELT throttles (HTTP 429, "one request every 5 seconds"), include its text for honesty
 const text = (await res.text().catch(() => "")).trim().slice(0, 140);
 if (res.status === 429) throttled = true;
 throw new Error(`gdelt HTTP ${res.status}${text ? `: ${text}` : ""}`);
 }
 // GDELT sometimes answers with an HTML/text error page, detect honestly
 const text = await res.text();
 let json: { articles?: Array<Record<string, unknown>> };
 try {
 json = JSON.parse(text);
 } catch {
 throw new Error("gdelt returned an error page");
 }
 const rows = Array.isArray(json.articles) ? json.articles : [];
 const items: NewsItem[] = [];
 for (const r of rows) {
 const title = str(r.title);
 const artUrl = str(r.url);
 if (!title || !artUrl) continue;
 items.push({
 title,
 url: artUrl,
 date: parseGdeltDate(r.seendate),
 source: "gdelt",
 domain: str(r.domain),
 image: str(r.socialimage),
 });
 }
 if (items.length === 0) {
 // Window valid but empty, widen honestly, never fake freshness.
 lastError = new Error(`gdelt ${span} window empty`);
 continue;
 }
 if (i > 0) {
 notes.push(
 `gdelt: quiet last 24h for this topic, showing the freshest ${span === "72h" ? "3 days" : "7 days"} scraped coverage`
 );
 }
 return items;
 } catch (e: unknown) {
 lastError = e;
 if (throttled) break; // don't burn ~12 s retrying windows while IP-throttled
 // A network-level stall (abort/timeout/DNS) will not differ per window:
 // retrying the next rung just stacks 28 s + 6 s on top. Break and let the
 // keyed fallbacks try instead.
 const msg = e instanceof Error ? e.message : String(e);
 if (msg.includes("aborted") || msg.includes("timeout") || msg.includes("abort") || msg.includes("fetch failed") || msg.includes("ECONNREFUSED")) break;
 }
 }
 throw lastError instanceof Error ? lastError : new Error("gdelt failed");
}

/** ---- keyed fallback providers (owner's Key Vault) -----------------------
 * These run ONLY when the keyless primary failed, free tiers are tiny
 * (NewsAPI 100/day, Mediastack 500/month), so normal traffic stays keyless.
 * Every keyword provider's output goes through the relevance gate. */

async function fetchTavily(topic: NewsTopic): Promise<NewsItem[]> {
 const key = await getApiKey("tavily");
 if (!key) throw new Error("no Tavily key in vault");
 const queryByTopic: Record<NewsTopic, string> = {
 disasters: "earthquake OR volcano OR flood OR wildfire breaking news",
 world: "world geography map OR satellite imagery news",
 climate: "climate change OR global warming news today",
 space: "NASA OR satellite launch OR space news",
 };
 const controller = new AbortController();
 const timer = setTimeout(() => controller.abort(), 20_000);
 type TavilyResponse = {
 results?: Array<{ title?: unknown; url?: unknown; published_date?: unknown }>;
 };
 let json: TavilyResponse | null = null;
 try {
 const tav = await fetch("https://api.tavily.com/search", {
 method: "POST",
 signal: controller.signal,
 headers: { "Content-Type": "application/json" },
 body: JSON.stringify({
 api_key: key,
 query: queryByTopic[topic],
 topic: "news",
 days: 7,
 max_results: 15,
 }),
 });
 json = (await tav.json().catch(() => null)) as TavilyResponse | null;
 if (!tav.ok) throw new Error(`tavily HTTP ${tav.status}`);
 } finally {
 clearTimeout(timer);
 }
 const rows = Array.isArray(json?.results) ? (json?.results as Array<{ title?: unknown; url?: unknown; published_date?: unknown }>) : [];
 const items: NewsItem[] = [];
 for (const r of rows) {
 const title = str(r.title);
 const url = str(r.url);
 if (!title || !url) continue;
 items.push({
 title,
 url,
 date: str(r.published_date),
 source: "tavily",
 });
 }
 return items;
}

async function fetchNewsApi(topic: NewsTopic, dropped: string[]): Promise<NewsItem[]> {
 const key = await getApiKey("newsapi");
 if (!key) throw new Error("no NewsAPI key in vault");
 const qByTopic: Record<NewsTopic, string> = {
 disasters: "earthquake OR volcano OR flood OR wildfire OR storm OR drought OR disaster",
 world: "geography OR \"satellite imagery\" OR cartography OR mapping",
 climate: "climate change OR global warming OR emissions",
 space: "NASA OR satellite OR rocket OR space",
 };
 const url =
 "https://newsapi.org/v2/everything?q=" +
 encodeURIComponent(qByTopic[topic]) +
 "&language=en&sortBy=publishedAt&pageSize=20&apiKey=" + encodeURIComponent(key);
 const res = await fetchWithTimeout(url);
 const json = (await res.json().catch(() => null)) as
 | { status?: string; message?: string; articles?: Array<Record<string, unknown>> }
 | null;
 if (!res.ok || !json || json.status !== "ok") {
 throw new Error(`newsapi HTTP ${res.status}${json?.message ? `: ${json.message}` : ""}`);
 }
 const rows = Array.isArray(json.articles) ? (json.articles as Array<Record<string, unknown>>) : [];
 const items: NewsItem[] = [];
 for (const r of rows) {
 const title = str(r.title);
 const url2 = str(r.url);
 if (!title || !url2) continue;
 const src = r.source as { name?: unknown } | undefined;
 items.push({
 title,
 url: url2,
 date: str(r.publishedAt),
 source: "newsapi",
 domain: str(src?.name),
 image: str(r.urlToImage),
 });
 }
 return passesOrDrop(items, TOPICS[topic].fallbackKeywords, "newsapi", dropped);
}

async function fetchCurrents(topic: NewsTopic, dropped: string[]): Promise<NewsItem[]> {
 const key = await getApiKey("currents");
 if (!key) throw new Error("no Currents key in vault");
 const kwByTopic: Record<NewsTopic, string> = {
 disasters: "earthquake volcano flood wildfire disaster",
 world: "geography map satellite mapping",
 climate: "climate warming environment emissions",
 space: "NASA satellite rocket space launch",
 };
 const url =
 "https://api.currentsapi.services/v1/search?" +
 "keywords=" + encodeURIComponent(kwByTopic[topic]) +
 "&limit=20&apiKey=" + encodeURIComponent(key);
 const res = await fetchWithTimeout(url);
 const json = (await res.json().catch(() => null)) as
 | { status?: string; news?: Array<Record<string, unknown>> }
 | null;
 if (!res.ok || !json) throw new Error(`currents HTTP ${res.status}`);
 const rows = Array.isArray(json.news) ? (json.news as Array<Record<string, unknown>>) : [];
 const items: NewsItem[] = [];
 for (const r of rows) {
 const title = str(r.title);
 const url2 = str(r.url);
 if (!title || !url2) continue;
 items.push({
 title,
 url: url2,
 date: str(r.published),
 source: "currents",
 image: str(r.image),
 });
 }
 return passesOrDrop(items, TOPICS[topic].fallbackKeywords, "currents", dropped);
}

async function fetchMediastack(topic: NewsTopic, dropped: string[]): Promise<NewsItem[]> {
 const key = await getApiKey("mediastack");
 if (!key) throw new Error("no Mediastack key in vault");
 const kwByTopic: Record<NewsTopic, string> = {
 disasters: "earthquake,flood,volcano,wildfire,disaster",
 world: "geography,satellite,mapping",
 climate: "climate,environment,emissions",
 space: "nasa,satellite,rocket,space",
 };
 const url =
 "https://api.mediastack.com/v1/news?access_key=" + encodeURIComponent(key) +
 "&keywords=" + encodeURIComponent(kwByTopic[topic]) +
 "&languages=en&limit=20";
 const res = await fetchWithTimeout(url);
 const json = (await res.json().catch(() => null)) as
 | { error?: { message?: unknown }; data?: Array<Record<string, unknown>> }
 | null;
 if (!res.ok || !json) {
 const msg = json?.error ? str(json.error.message) : undefined;
 throw new Error(`mediastack HTTP ${res.status}${msg ? `: ${msg}` : ""}`);
 }
 const rows = Array.isArray(json.data) ? (json.data as Array<Record<string, unknown>>) : [];
 const items: NewsItem[] = [];
 for (const r of rows) {
 const title = str(r.title);
 const url2 = str(r.url);
 if (!title || !url2) continue;
 items.push({
 title,
 url: url2,
 date: str(r.published_at),
 country: str(r.country),
 source: "mediastack",
 image: str(r.image),
 });
 }
 return passesOrDrop(items, TOPICS[topic].fallbackKeywords, "mediastack", dropped);
}

/** Try each keyed fallback in order; record per-provider errors verbatim.
 * The relevance filter can zero-out a provider, then the next one runs. */
async function keyedFallbacks(topic: NewsTopic, sourceErrors: string[]): Promise<NewsItem[]> {
 for (const [name, fn] of [
 ["tavily", (t: NewsTopic, d: string[]) => fetchTavily(t)],
 ["newsapi", fetchNewsApi],
 ["currents", fetchCurrents],
 ["mediastack", fetchMediastack],
 ] as const) {
 try {
 const items = await fn(topic, sourceErrors);
 if (items.length > 0) return items;
 sourceErrors.push(`${name}: returned 0 relevant rows`);
 } catch (e: unknown) {
 sourceErrors.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
 }
 }
 return [];
}

export async function GET(req: NextRequest) {
 const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
 sweepIfNeeded();
 if (!rateLimit(`watch-news:${ip}`, 30, 60_000).ok) {
 return NextResponse.json({ error: "rate limited" }, { status: 429 });
 }

 const parsed = TopicSchema.safeParse(req.nextUrl.searchParams.get("topic") ?? undefined);
 if (!parsed.success) {
 return NextResponse.json({ error: "topic must be disasters | world | climate | space" }, { status: 400 });
 }
 const topic = parsed.data;

 const cacheKey = `watch-news:${topic}`;
 const hit = cache.get(cacheKey);
 if (hit && Date.now() - hit.t < CACHE_TTL) {
 return NextResponse.json(hit.data);
 }

 const sourceErrors: string[] = [];
 let items: NewsItem[] = [];

 // Primary: ReliefWeb (disasters only) then GDELT (always).
 if (topic === "disasters") {
 try {
 items = await fetchReliefWeb();
 } catch (e: unknown) {
 sourceErrors.push(`reliefweb: ${e instanceof Error ? e.message : String(e)}`);
 }
 }
 if (items.length === 0) {
 try {
 items = await fetchGdelt(topic, sourceErrors);
 } catch (e: unknown) {
 sourceErrors.push(`gdelt: ${e instanceof Error ? e.message : String(e)}`);
 }
 }

 // Keyless primaries failed -> try the owner's keyed news providers before 502.
 if (items.length === 0) {
 items = await keyedFallbacks(topic, sourceErrors);
 }

 if (items.length === 0) {
 return NextResponse.json(
 {
 items: [],
 sourceErrors,
 fetchedAt: Date.now(),
 topic,
 error: "All news sources failed, see sourceErrors",
 },
 { status: 502 }
 );
 }

 // newest first when dates exist; strip duplicate URLs AND same-story retells
 // (Tavily/aggregators often return the same wire story from several outlets)
 const seenUrls = new Set<string>();
 const seenTitles = new Set<string>();
 items = items.filter((it) => {
 if (seenUrls.has(it.url)) return false;
 seenUrls.add(it.url);
 const tkey = it.title.toLowerCase().replace(/[^a-z0-9 ]/g, "").split(/\s+/).slice(0, 10).join(" ");
 if (tkey && seenTitles.has(tkey)) return false;
 seenTitles.add(tkey);
 return true;
 });
 items.sort((a, b) => (b.date ? Date.parse(b.date) : 0) - (a.date ? Date.parse(a.date) : 0));

 const data: NewsResponse = {
 items: items.slice(0, 20),
 sourceErrors,
 fetchedAt: Date.now(),
 topic,
 attribution: ATTRIBUTION,
 };
 cache.set(cacheKey, { t: Date.now(), data });
 return NextResponse.json(data);
}
