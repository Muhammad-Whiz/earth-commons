// EARTH COMMONS: Earth Intelligence whitelisted tool layer (server-only).
//
// Ground rules (build plan §1.7): the AI can only act through this whitelisted,
// READ-ONLY tool set. No arbitrary code execution, no writes, no user data
// mutation. Every tool returns real data from a real source and carries a
// citation object (title / url / license) that the chat route turns into the
// enforced citation list on the answer.
import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import nearestPoint from "@turf/nearest-point";
import { point, lineString, length } from "@turf/turf";
import { db } from "@/lib/db";
import { getApiKey } from "@/lib/keys";

let countries: GeoJSON.Feature[] | null = null;
let places: GeoJSON.Feature[] | null = null;

function loadCountries(): GeoJSON.Feature[] {
 if (!countries) {
 const raw = JSON.parse(
 readFileSync(path.join(process.cwd(), "public/data/ne_110m_countries.geojson"), "utf8")
 ) as GeoJSON.FeatureCollection;
 countries = raw.features;
 }
 return countries;
}


function loadPlaces(): GeoJSON.Feature[] {
 if (!places) {
 const raw = JSON.parse(
 readFileSync(path.join(process.cwd(), "public/data/ne_110m_populated_places.geojson"), "utf8")
 ) as GeoJSON.FeatureCollection;
 places = raw.features;
 }
 return places;
}

// ---------- Citation shape ----------

export interface ToolSource {
 n: number; // filled by the chat route
 title: string;
 url: string;
 license: string;
}

export interface ToolResult {
 ok: boolean;
 summary: string; // compact text fed back to the model
 data?: unknown; // structured payload for the model + UI
 sources: Omit<ToolSource, "n">[];
 /** map actions the UI may offer (fly the Atlas to a coordinate) */
 mapTarget?: { lng: number; lat: number; zoom?: number; label?: string };
}

export interface ToolDef {
 name: string;
 description: string;
 parameters: {
 type: "object";
 properties: Record<string, unknown>;
 required: string[];
 };
 run: (args: unknown) => Promise<ToolResult>;
}

const NOMINATIM_UA =
 "EARTH-COMMONS/0.1 (educational GIS platform; contact: muhammadwhizz@gmail.com)";

async function nominatim(endpoint: "search" | "reverse", params: Record<string, string>) {
 const url = new URL(`https://nominatim.openstreetmap.org/${endpoint}`);
 for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
 url.searchParams.set("format", "jsonv2");
 const res = await fetch(url, {
 headers: { "User-Agent": NOMINATIM_UA, "Accept-Language": "en" },
 signal: AbortSignal.timeout(10_000),
 });
 if (!res.ok) throw new Error(`Nominatim ${res.status}`);
 return res.json();
}

const OSM_SOURCE = {
 title: "OpenStreetMap Nominatim",
 url: "https://nominatim.openstreetmap.org/",
 license: "ODbL 1.0, © OpenStreetMap contributors",
};
const NE_SOURCE = {
 title: "Natural Earth 110m (bundled)",
 url: "https://www.naturalearthdata.com/",
 license: "Public domain",
};

const lngLat = z.number().min(-180).max(180);
const latOnly = z.number().min(-90).max(90);

// ---------- 1. geocode_place ----------

const GeocodeArgs = z.object({ query: z.string().trim().min(2).max(100) });

const geocodePlace: ToolDef = {
 name: "geocode_place",
 description:
 "Find real-world places by name (countries, cities, landmarks, addresses). Returns matched places with coordinates from OpenStreetMap Nominatim. Use before flying the map or identifying a location.",
 parameters: {
 type: "object",
 properties: {
 query: { type: "string", description: "Place name, e.g. 'Karachi' or 'Sahara Desert'" },
 },
 required: ["query"],
 },
 run: async (args) => {
 const { query } = GeocodeArgs.parse(args);
 const results = (await nominatim("search", {
 q: query,
 limit: "5",
 addressdetails: "0",
 })) as Array<{ display_name: string; lat: string; lon: string; type: string }>;
 if (!results.length) {
 return {
 ok: false,
 summary: `No place found for "${query}" in OpenStreetMap Nominatim.`,
 sources: [OSM_SOURCE],
 };
 }
 const top = results.slice(0, 5).map((r) => ({
 name: r.display_name,
 lat: Number(r.lat),
 lng: Number(r.lon),
 type: r.type,
 }));
 const best = top[0];
 return {
 ok: true,
 summary: `Found ${top.length} match(es) for "${query}". Best match: ${best.name} (lat ${best.lat}, lng ${best.lng}, type ${best.type}).`,
 data: top,
 sources: [OSM_SOURCE],
 mapTarget: { lng: best.lng, lat: best.lat, zoom: 6, label: best.name.split(",")[0] },
 };
 },
};

// ---------- 2. reverse_geocode ----------

const ReverseArgs = z.object({ lat: latOnly, lng: lngLat });

const reverseGeocode: ToolDef = {
 name: "reverse_geocode",
 description:
 "Given latitude/longitude, return the nearest address/place name from OpenStreetMap Nominatim.",
 parameters: {
 type: "object",
 properties: {
 lat: { type: "number", description: "Latitude -90..90" },
 lng: { type: "number", description: "Longitude -180..180" },
 },
 required: ["lat", "lng"],
 },
 run: async (args) => {
 const { lat, lng } = ReverseArgs.parse(args);
 const r = (await nominatim("reverse", { lat: String(lat), lon: String(lng) })) as {
 display_name?: string;
 error?: string;
 lat?: string;
 lon?: string;
 };
 if (r.error || !r.display_name) {
 return {
 ok: false,
 summary: `Nominatim found no address for (${lat}, ${lng}), possibly open ocean or remote area.`,
 sources: [OSM_SOURCE],
 };
 }
 return {
 ok: true,
 summary: `Nearest address to (${lat}, ${lng}): ${r.display_name}`,
 data: { display_name: r.display_name, lat: Number(r.lat), lng: Number(r.lon) },
 sources: [OSM_SOURCE],
 mapTarget: r.lat && r.lon ? { lng: Number(r.lon), lat: Number(r.lat), zoom: 9 } : undefined,
 };
 },
};

// ---------- 3. identify_location (Natural Earth point-in-polygon + nearest city) ----------

const IdentifyArgs = z.object({ lat: latOnly, lng: lngLat });

const identifyLocation: ToolDef = {
 name: "identify_location",
 description:
 "Which country and nearest major city is a point in? Uses bundled Natural Earth 110m data (offline, public domain).",
 parameters: {
 type: "object",
 properties: {
 lat: { type: "number", description: "Latitude -90..90" },
 lng: { type: "number", description: "Longitude -180..180" },
 },
 required: ["lat", "lng"],
 },
 run: async (args) => {
 const { lat, lng } = IdentifyArgs.parse(args);
 const pt = point([lng, lat]);
 const country = loadCountries().find((f) =>
 booleanPointInPolygon(pt, f as Parameters<typeof booleanPointInPolygon>[1])
 );
 const placeFeats = loadPlaces();
 const nearest = nearestPoint(pt, {
 type: "FeatureCollection",
 features: placeFeats as unknown as GeoJSON.Feature<GeoJSON.Point>[],
 });
 const distKm = (nearest.properties?.distanceToPoint as number | undefined) ?? 0;
 const props = (country?.properties ?? {}) as {
 ADMIN?: string;
 CONTINENT?: string;
 POP_EST?: number;
 ISO_A2?: string;
 };
 const result = {
 country: props.ADMIN ?? null,
 continent: props.CONTINENT ?? null,
 iso2: props.ISO_A2 ?? null,
 populationEstimate: props.POP_EST ?? null,
 nearestCity: nearest.properties?.NAME ?? null,
 nearestCityKm: Math.round(distKm),
 };
 return {
 ok: true,
 summary: result.country
 ? `Point (${lat}, ${lng}) is in ${result.country} (${result.continent}, ISO ${result.iso2}), nearest Natural Earth city: ${result.nearestCity} (~${result.nearestCityKm} km).`
 : `Point (${lat}, ${lng}) is not inside any Natural Earth 110m country polygon, open ocean or unmapped area. Nearest city: ${result.nearestCity} (~${result.nearestCityKm} km).`,
 data: result,
 sources: [NE_SOURCE],
 mapTarget: { lng, lat, zoom: 6 },
 };
 },
};

// ---------- 4. measure_distance (Turf, computed, not a data source) ----------

const MeasureArgs = z.object({
 points: z.array(z.tuple([lngLat, latOnly])).min(2).max(10),
 unit: z.enum(["kilometers", "miles"]).default("kilometers"),
});

const measureDistance: ToolDef = {
 name: "measure_distance",
 description:
 "Compute the great-circle length along a sequence of 2-10 [lng, lat] waypoints (real spherical computation with Turf.js, no data source needed).",
 parameters: {
 type: "object",
 properties: {
 points: {
 type: "array",
 items: { type: "array", items: { type: "number" }, minItems: 2, maxItems: 2 },
 description: "Waypoints as [lng, lat] pairs, 2-10 of them, in travel order",
 },
 unit: { type: "string", enum: ["kilometers", "miles"], description: "default kilometers" },
 },
 required: ["points"],
 },
 run: async (args) => {
 const { points, unit } = MeasureArgs.parse(args);
 const line = lineString(points);
 const km = length(line, { units: "kilometers" });
 const value = unit === "miles" ? km * 0.621371 : km;
 const legs = points.slice(1).map((p, i) => {
 const leg = length(lineString([points[i], p]), { units: "kilometers" });
 return { from: points[i], to: p, km: Math.round(leg * 100) / 100 };
 });
 return {
 ok: true,
 summary: `Measured path over ${points.length} waypoints: ${Math.round(value * 100) / 100} ${unit} (spherical computation, Turf.js).`,
 data: { distance: Math.round(value * 100) / 100, unit, legs, waypointCount: points.length },
 sources: [
 {
 title: "Turf.js spherical computation (computed live, no external data)",
 url: "https://turfjs.org/",
 license: "Computed result: MIT (Turf.js)",
 },
 ],
 };
 },
};

// ---------- 5. search_data_catalogue ----------

const CatalogueArgs = z.object({ query: z.string().trim().min(1).max(80) });

const searchCatalogue: ToolDef = {
 name: "search_data_catalogue",
 description:
 "Search the EARTH COMMONS Data Library catalogue of real geodata providers and datasets (license, attribution, whether each is live in the app). Use when the user asks what data exists or what can be loaded.",
 parameters: {
 type: "object",
 properties: {
 query: { type: "string", description: "e.g. 'population', 'satellite', 'OSM', 'historical maps'" },
 },
 required: ["query"],
 },
 run: async (args) => {
 const { query } = CatalogueArgs.parse(args);
 const q = query.toLowerCase();
 const sources = await db.dataSource.findMany({
 include: { datasets: true },
 orderBy: { title: "asc" },
 });
 const hits = sources
 .filter(
 (s) =>
 s.title.toLowerCase().includes(q) ||
 s.provider.toLowerCase().includes(q) ||
 s.notes?.toLowerCase().includes(q) ||
 s.datasets.some(
 (d) => d.title.toLowerCase().includes(q) || d.tags.toLowerCase().includes(q)
 )
 )
 .slice(0, 6)
 .map((s) => ({
 source: s.title,
 provider: s.provider,
 license: s.licenseName,
 recommendation: s.recommendation,
 officialUrl: s.officialUrl,
 datasets: s.datasets.map((d) => ({
 title: d.title,
 liveInApp: d.liveInApp,
 geomType: d.geomType,
 })),
 }));
 if (!hits.length) {
 return {
 ok: false,
 summary: `No catalogue entries match "${query}". The catalogue holds ${sources.length} verified sources.`,
 sources: [
 {
 title: "EARTH COMMONS Data Library catalogue (in-app register)",
 url: "https://github.com/Muhammad-Whiz/earth-commons",
 license: "Register compiled from verified public sources",
 },
 ],
 };
 }
 return {
 ok: true,
 summary: `${hits.length} catalogue source(s) match "${query}": ${hits
 .map(
 (h) => `${h.source} (${h.license}${h.datasets.some((d) => d.liveInApp) ? ", live in app" : ""})`
 )
 .join("; ")}.`,
 data: hits,
 sources: hits.map((h) => ({
 title: `${h.source}, official site`,
 url: h.officialUrl,
 license: h.license,
 })),
 };
 },
};

// ---------- 6. list_map_layers ----------

const MAP_LAYERS = [
 { id: "osm", name: "OpenStreetMap raster", kind: "basemap", license: "ODbL 1.0, © OpenStreetMap contributors", live: true },
 { id: "gibs_bluemarble", name: "NASA GIBS Blue Marble", kind: "basemap", license: "NASA EOSDIS GIBS (public, keyless)", live: true },
 { id: "gibs_viirs", name: "NASA GIBS VIIRS true color (daily)", kind: "basemap", license: "NASA EOSDIS GIBS (public, keyless)", live: true },
 { id: "maptiler_streets", name: "MapTiler Streets (vector)", kind: "basemap", license: "MapTiler terms, needs key (key currently not configured)", live: false },
 { id: "maptiler_satellite", name: "MapTiler Satellite", kind: "basemap", license: "MapTiler terms, needs key (key currently not configured)", live: false },
 { id: "ne_countries", name: "Natural Earth countries (110m)", kind: "overlay", license: "Public domain", live: true },
 { id: "ne_populated_places", name: "Natural Earth populated places (110m)", kind: "overlay", license: "Public domain", live: true },
];

const listMapLayers: ToolDef = {
 name: "list_map_layers",
 description:
 "List the map layers currently available inside EARTH COMMONS Earth Atlas with their license/attribution status (what is live now vs needs a key).",
 parameters: { type: "object", properties: {}, required: [] },
 run: async () => ({
 ok: true,
 summary: `In-app layers: ${MAP_LAYERS.map((l) => `${l.name}${l.live ? "" : " (needs key)"}`).join("; ")}.`,
 data: MAP_LAYERS,
 sources: [
 {
 title: "EARTH COMMONS layer registry (in-app, attributed)",
 url: "https://github.com/Muhammad-Whiz/earth-commons",
 license: "Attributions per layer as listed",
 },
 ],
 }),
};

// ---------- 7. get_current_weather (honest gate: needs key) ----------

const WeatherArgs = z.object({ lat: latOnly, lng: lngLat });

const getCurrentWeather: ToolDef = {
 name: "get_current_weather",
 description:
 "Current weather observation for a coordinate from OpenWeatherMap. Only available when an OpenWeatherMap key is configured (env or Key Vault), otherwise returns an honest 'not configured' result.",
 parameters: {
 type: "object",
 properties: {
 lat: { type: "number", description: "Latitude -90..90" },
 lng: { type: "number", description: "Longitude -180..180" },
 },
 required: ["lat", "lng"],
 },
 run: async (args) => {
 const { lat, lng } = WeatherArgs.parse(args);
 const key = await getApiKey("openweather");
 if (!key) {
 return {
 ok: false,
 summary:
 "Weather tool not configured: the OpenWeatherMap API key is missing in this environment. Say this honestly and suggest the user re-add the key.",
 sources: [],
 };
 }
 const res = await fetch(
 `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lng}&appid=${key}&units=metric`,
 { signal: AbortSignal.timeout(10_000) }
 );
 if (!res.ok) {
 return {
 ok: false,
 summary: `OpenWeatherMap request failed (${res.status}).`,
 sources: [],
 };
 }
 const w = (await res.json()) as {
 name?: string;
 main?: { temp?: number; humidity?: number };
 weather?: Array<{ description?: string }>;
 wind?: { speed?: number };
 };
 return {
 ok: true,
 summary: `Weather at (${lat}, ${lng}) [${w.name ?? "unknown place"}]: ${w.weather?.[0]?.description ?? "?"}, ${w.main?.temp ?? "?"}°C, humidity ${w.main?.humidity ?? "?"}%, wind ${w.wind?.speed ?? "?"} m/s.`,
 data: w,
 sources: [
 { title: "OpenWeatherMap current weather", url: "https://openweathermap.org/current", license: "OpenWeatherMap terms (free tier)" },
 ],
 mapTarget: { lng, lat, zoom: 8 },
 };
 },
};

// ---------- 8. web_search (Tavily primary, Exa fallback) ----------

const WebSearchArgs = z.object({ query: z.string().trim().min(2).max(200) });

async function tavilySearch(query: string) {
 const key = await getApiKey("tavily");
 if (!key) throw new Error("tavily key not configured");
 const res = await fetch("https://api.tavily.com/search", {
 method: "POST",
 headers: { "Content-Type": "application/json" },
 body: JSON.stringify({ api_key: key, query, max_results: 5, search_depth: "basic" }),
 signal: AbortSignal.timeout(12_000),
 });
 if (!res.ok) throw new Error(`Tavily HTTP ${res.status}`);
 const json = (await res.json()) as {
 results?: Array<{ title?: string; url?: string; content?: string }>;
 };
 return (json.results ?? []).slice(0, 5);
}

async function exaSearch(query: string) {
 const key = await getApiKey("exa");
 if (!key) throw new Error("exa key not configured");
 const res = await fetch("https://api.exa.ai/search", {
 method: "POST",
 headers: { "Content-Type": "application/json", "x-api-key": key },
 body: JSON.stringify({ query, numResults: 5 }),
 signal: AbortSignal.timeout(12_000),
 });
 if (!res.ok) throw new Error(`Exa HTTP ${res.status}`);
 const json = (await res.json()) as {
 results?: Array<{ title?: string; url?: string; text?: string }>;
 };
 return (json.results ?? []).slice(0, 5);
}

const webSearch: ToolDef = {
 name: "web_search",
 description:
 "Live web search (Tavily, Exa fallback) for current real-world information the built-in tools cannot provide, recent news, volcano activity updates, events after your knowledge cutoff. Always cite the returned sources. Use sparingly and only when genuinely needed.",
 parameters: {
 type: "object",
 properties: {
 query: { type: "string", description: "Search query, e.g. 'Kilauea eruption update this week'" },
 },
 required: ["query"],
 },
 run: async (args) => {
 const { query } = WebSearchArgs.parse(args);
 const attempts: string[] = [];
 let provider = "";
 let results: Array<{ title?: string; url?: string; content?: string; text?: string }> = [];
 try {
 results = await tavilySearch(query);
 provider = "Tavily";
 } catch (e) {
 attempts.push(`tavily: ${e instanceof Error ? e.message : "failed"}`);
 }
 if (!results.length) {
 try {
 results = await exaSearch(query);
 provider = "Exa";
 } catch (e) {
 attempts.push(`exa: ${e instanceof Error ? e.message : "failed"}`);
 }
 }
 if (!results.length) {
 return {
 ok: false,
 summary: `Web search unavailable (${attempts.join("; ")}). Say this honestly and answer from your own knowledge, clearly marked as possibly outdated.`,
 sources: [],
 };
 }
 const lines = results.map((r, i) => {
 const snippet = (r.content ?? r.text ?? "").replace(/\s+/g, " ").slice(0, 220);
 return `[${i + 1}] ${r.title ?? "untitled"}, ${snippet}`;
 });
 return {
 ok: true,
 summary: `Web search (${provider}) for "${query}" returned ${results.length} result(s):\n${lines.join("\n")}`,
 data: results,
 sources: results
 .filter((r) => r.url)
 .map((r) => ({
 title: r.title ?? "web result",
 url: r.url!,
 license: `Web result via ${provider} search (copyright of cited page)`,
 })),
 };
 },
};

// ---------- 9. read_url (Jina reader) ----------

const ReadUrlArgs = z.object({
 url: z.string().trim().url().max(500),
});

const readUrl: ToolDef = {
 name: "read_url",
 description:
 "Read the main text content of a web page URL (via Jina AI reader, markdown). Use after web_search when a result clearly contains the needed facts. Only read public pages; never invent content.",
 parameters: {
 type: "object",
 properties: {
 url: { type: "string", description: "Absolute http(s) URL to read" },
 },
 required: ["url"],
 },
 run: async (args) => {
 const { url } = ReadUrlArgs.parse(args);
 const key = await getApiKey("jina");
 const headers: Record<string, string> = { Accept: "text/plain" };
 if (key) headers.Authorization = `Bearer ${key}`;
 const res = await fetch(`https://r.jina.ai/${url}`, {
 headers,
 signal: AbortSignal.timeout(15_000),
 });
 if (!res.ok) {
 return {
 ok: false,
 summary: `Reader failed for ${url} (HTTP ${res.status}). Tell the user honestly.`,
 sources: [],
 };
 }
 const text = (await res.text()).replace(/\s+\n/g, "\n").slice(0, 4000);
 if (!text.trim()) {
 return { ok: false, summary: `Reader returned empty content for ${url}.`, sources: [] };
 }
 return {
 ok: true,
 summary: `Content of ${url} (first part, ${text.length} chars kept):\n${text}`,
 data: { url, chars: text.length },
 sources: [{ title: `Page content: ${url}`, url, license: "Content of the cited page (read via Jina AI Reader)" }],
 };
 },
};

// ---------- Registry ----------

export const TOOLS: ToolDef[] = [
 geocodePlace,
 reverseGeocode,
 identifyLocation,
 measureDistance,
 searchCatalogue,
 listMapLayers,
 getCurrentWeather,
 webSearch,
 readUrl,
];

export function toolDefsForProvider() {
 return TOOLS.map((t) => ({
 type: "function" as const,
 function: {
 name: t.name,
 description: t.description,
 parameters: t.parameters,
 },
 }));
}

export async function executeTool(name: string, rawArgs: unknown): Promise<ToolResult> {
 const tool = TOOLS.find((t) => t.name === name);
 if (!tool) {
 return {
 ok: false,
 summary: `Tool "${name}" is not in the whitelist. Available: ${TOOLS.map((t) => t.name).join(", ")}.`,
 sources: [],
 };
 }
 try {
 return await tool.run(rawArgs);
 } catch (e) {
 return {
 ok: false,
 summary: `Tool ${name} failed: ${e instanceof Error ? e.message.slice(0, 200) : "unknown error"}.`,
 sources: [],
 };
 }
}
