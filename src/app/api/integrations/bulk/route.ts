import dns from "node:dns";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { db } from "@/lib/db";
import { rateLimit, sweepIfNeeded } from "@/lib/api-guard";
import { CATALOG_SERVICES } from "@/lib/integrations-catalog";
import { invalidateKeyCache } from "@/lib/keys";

// Key Vault bulk paste, the owner pastes a whole chat batch of keys
// (mixed provider names, urls and tokens) and this parser matches each
// key-like token to the closest preceding provider alias, then upserts
// everything into the IntegrationKey table. Report shows exactly what was
// saved (masked) and which lines were not understood, honest by design.
dns.setDefaultResultOrder("ipv4first");

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const BulkSchema = z.object({ text: z.string().min(10).max(60_000) });

/** Provider aliases → service id. Order matters (longer/most-specific first). */
const ALIASES: Array<{ service: string; name: string; re: RegExp }> = [
 { service: "visualcrossing", name: "Visual Crossing", re: /visual\s*crossing/i },
 { service: "weatherapi_com", name: "WeatherAPI.com", re: /weatherapi/i },
 { service: "accuweather", name: "AccuWeather", re: /accuweather/i },
 { service: "openweather", name: "OpenWeatherMap", re: /openweather/i },
 { service: "pirateweather", name: "Pirate Weather", re: /pirate\s*weather/i },
 { service: "meteosource", name: "Meteosource", re: /meteo\s*source/i },
 { service: "tomorrow_io", name: "Tomorrow.io", re: /tom.{0,4}row(\.?\s*io)?|tomorrow\.?io/i },
 { service: "newsapi", name: "NewsAPI.org", re: /newsapi/i },
 { service: "currents", name: "Currents API", re: /currents?\s+api|current\s+api\s*key/i },
 { service: "mediastack", name: "Mediastack", re: /mediastack|api\s*layer/i },
 { service: "earthdata", name: "NASA Earthdata", re: /earth\s*data|earthdata/i },
 { service: "firms", name: "NASA FIRMS", re: /firms|map\s*key/i },
 { service: "otx", name: "AlienVault OTX", re: /otx|alien\s*vault/i },
 { service: "shodan", name: "Shodan", re: /shodan/i },
 { service: "tavily", name: "Tavily", re: /tav(ily)?|tvly-/i },
 { service: "exa", name: "Exa", re: /\bexa\b/i },
 { service: "jina", name: "Jina AI", re: /jina/i },
 { service: "xai", name: "xAI (Grok)", re: /xai|grok/i },
 { service: "cohere", name: "Cohere", re: /cohere/i },
 { service: "openrouter", name: "OpenRouter", re: /openrouter/i },
 { service: "gemini", name: "Google Gemini", re: /gemini/i },
 { service: "axforge", name: "AxForge", re: /axforge/i },
 { service: "maptiler", name: "MapTiler", re: /maptiler/i },
 { service: "cesium_ion", name: "Cesium ion", re: /cesium/i },
 { service: "stadia", name: "Stadia Maps", re: /stadia/i },
 { service: "geoapify", name: "Geoapify", re: /geoapify/i },
 { service: "tomtom", name: "TomTom", re: /tomtom/i },
 { service: "mapillary", name: "Mapillary", re: /mapillary|maoillary/i },
 { service: "opentopography", name: "OpenTopography", re: /open\s*topography|opentopography/i },
 { service: "opencellid", name: "OpenCelliD", re: /open\s*cell|opencellid/i },
 { service: "globalforestwatch", name: "Global Fishing Watch / GFW", re: /global\s*fishing\s*watch|globalforestwatch|gfw\b/i },
 { service: "us_census", name: "US Census", re: /census/i },
 { service: "foursquare", name: "Foursquare", re: /foursquare/i },
 { service: "opentripmap", name: "OpenTripMap", re: /opentripmap/i },
 { service: "nrel", name: "NREL", re: /\bnrel\b/i },
 { service: "openaq", name: "OpenAQ", re: /openaq/i },
 { service: "semantic_scholar", name: "Semantic Scholar", re: /semantic\s*scholar/i },
];

/** Key-like token patterns (most specific first). */
const TOKEN_RE =
 /(tvly-[A-Za-z0-9_-]{10,}|xai-[A-Za-z0-9_-]{10,}|jina_[A-Za-z0-9_-]{10,}|orx-[A-Za-z0-9_-]{10,}|MLY\|[0-9]+\|[A-Za-z0-9_-]{10,}|pk\.[A-Za-z0-9_.-]{10,}|zpka_[A-Za-z0-9_-]{10,}|eyJ[A-Za-z0-9_-]{30,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|[0-9a-f]{64}|[0-9a-f]{40}|[0-9a-f]{32}|[A-Za-z0-9]{8}-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{12}|[A-Za-z0-9_-]{24,80})/g;

function mask(v: string): string {
 if (v.length <= 14) return "••••••••";
 return `${v.slice(0, 6)}…${v.slice(-4)}`;
}

interface ParsedHit {
 service: string;
 name: string;
 value: string;
 line: string;
}

function parseBatch(text: string): { hits: ParsedHit[]; unknownLines: string[] } {
 const lines = text.split(/\r?\n/);
 // absolute positions of each line start for nearest-alias lookup
 let pos = 0;
 const lineStarts: number[] = lines.map((l) => {
 const start = pos;
 pos += l.length + 1;
 return start;
 });

 const hits: ParsedHit[] = [];
 const unknownLines: string[] = [];
 const takenByService = new Set<string>();

 TOKEN_RE.lastIndex = 0;
 let m: RegExpExecArray | null;
 while ((m = TOKEN_RE.exec(text)) !== null) {
 const token = m[0];
 const tokenPos = m.index;
 const tokenLineIdx = lineStarts.findIndex(
 (s, i) => tokenPos >= s && tokenPos < (lineStarts[i + 1] ?? Number.MAX_SAFE_INTEGER),
 );
 if (tokenLineIdx < 0) continue;
 const tokenCol = tokenPos - lineStarts[tokenLineIdx];
 const isPrefixed = /^(tvly-|xai-|orx-|jina_|zpka_|pk\.|MLY\||eyJ)/.test(token);
 if (!isPrefixed) {
 // generic token: only accept when a "key/api/token" word appears shortly
 // before it on the same line (avoids grabbing random long words/URL paths)
 const line = lines[tokenLineIdx] ?? "";
 const before = line.slice(Math.max(0, tokenCol - 40), tokenCol);
 if (!/\b(key|api|token)\b/i.test(before)) continue;
 }
 // find the nearest alias match on this line, then up to 3 lines above
 let chosen: { service: string; name: string; distance: number } | null = null;
 for (let back = 0; back <= 3 && tokenLineIdx - back >= 0; back++) {
 const line = lines[tokenLineIdx - back] ?? "";
 const upTo = back === 0 ? tokenCol : line.length;
 const context = line.slice(0, upTo);
 for (const alias of ALIASES) {
 const am = alias.re.exec(context);
 if (am) {
 const distance = back * 1000 + (upTo - (am.index ?? 0));
 if (!chosen || distance < chosen.distance) {
 chosen = { service: alias.service, name: alias.name, distance };
 }
 }
 }
 if (chosen) break; // nearest line wins
 }
 if (chosen && CATALOG_SERVICES.includes(chosen.service) && !takenByService.has(chosen.service)) {
 takenByService.add(chosen.service);
 hits.push({
 service: chosen.service,
 name: chosen.name,
 value: token,
 line: (lines[tokenLineIdx] ?? "").trim().slice(0, 120),
 });
 }
 }

 for (const raw of lines) {
 const line = raw.trim();
 if (line.length < 3) continue;
 TOKEN_RE.lastIndex = 0;
 const looksLikeKeyLine = TOKEN_RE.test(line);
 TOKEN_RE.lastIndex = 0;
 const hasAlias = ALIASES.some((a) => a.re.test(line));
 if (!hasAlias && looksLikeKeyLine) unknownLines.push(line.slice(0, 140));
 }

 return { hits, unknownLines };
}

export async function POST(req: NextRequest) {
 sweepIfNeeded();
 const session = await getServerSession(authOptions);
 const user = session?.user as { id?: string; role?: string; email?: string } | undefined;
 if (!user || user.role !== "admin") {
 return NextResponse.json(
 { error: "Bulk paste is restricted to administrators." },
 { status: 403 }
 );
 }
 if (!rateLimit(`integrations:bulk:${user.id ?? "admin"}`, 10, 60_000).ok) {
 return NextResponse.json({ error: "Too many requests" }, { status: 429 });
 }

 const parsed = BulkSchema.safeParse(await req.json().catch(() => null));
 if (!parsed.success) {
 return NextResponse.json({ error: "Paste the key batch text (min 10 chars)" }, { status: 400 });
 }

 const { hits, unknownLines } = parseBatch(parsed.data.text);
 if (hits.length === 0) {
 return NextResponse.json({
 ok: false,
 saved: [],
 unknownLines: unknownLines.slice(0, 20),
 message:
 "No keys recognized, the parser matches provider names (e.g. 'tavily api key : tvly-…') with key-like tokens. Check the aliases and try again.",
 });
 }

 const updatedBy = user.email ?? user.id ?? "admin";
 const label = "owner bulk-paste";
 const saved: Array<{ service: string; name: string; maskedValue: string }> = [];
 const failed: Array<{ service: string; error: string }> = [];

 for (const hit of hits) {
 try {
 await db.integrationKey.upsert({
 where: { service: hit.service },
 create: { service: hit.service, value: hit.value, label, enabled: true, updatedBy },
 update: { value: hit.value, label, enabled: true, updatedBy },
 });
 invalidateKeyCache(hit.service);
 saved.push({ service: hit.service, name: hit.name, maskedValue: mask(hit.value) });
 } catch (e) {
 failed.push({ service: hit.service, error: e instanceof Error ? e.message : "write failed" });
 }
 }

 return NextResponse.json({
 ok: saved.length > 0,
 saved,
 failed,
 unknownLines: unknownLines.slice(0, 20),
 message: `Saved ${saved.length} key(s) to the Key Vault. They are live immediately (env var first, then these rows).${unknownLines.length ? ` ${unknownLines.length} line(s) not recognized, listed for review.` : ""}`,
 });
}
