import { NextRequest, NextResponse } from "next/server";
import { rateLimit, sweepIfNeeded } from "@/lib/api-guard";
import type { CyberSection, HazardItem, HazardKind, KevEntry } from "@/components/earth/earth-watch-types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Earth Watch, live hazard event aggregation, ALL keyless feeds.
 *
 * Sources (fetched independently; one failing source never breaks the others):
 * - USGS Earthquake Hazards Program: M2.5+ events, past 24h (GeoJSON)
 * - GDACS (EC JRC): volcanoes, cyclones, floods, wildfires, droughts (GeoJSON)
 * - CISA KEV: known exploited vulnerabilities (cyber: NOT geo-tagged)
 *
 * Honesty rules: per-source 12s timeout, failures surface in `sourceErrors`,
 * we only 502 when every source failed. 10-minute server-side cache keeps us
 * well inside each feed's fair-use expectations.
 */

const CACHE_TTL = 10 * 60 * 1000;
const SOURCE_TIMEOUT_MS = 12_000;

const VOLCANO_PREDICTABILITY_NOTE =
 "Volcanic eruptions cannot be reliably predicted. Watch shows real-time alert levels and last activity, links to Smithsonian GVP + USGS Volcano Hazards for monitoring.";

const ATTRIBUTION = {
 usgs: "USGS Earthquake Hazards Program",
 gdacs: "GDACS (European Commission JRC)",
 kev: "CISA Known Exploited Vulnerabilities (KEV) catalog",
};

const GDACS_KIND_BY_CODE: Record<string, HazardKind> = {
 VO: "volcano",
 TC: "cyclone",
 FL: "flood",
 WF: "wildfire",
 DR: "drought",
};
const GDACS_CODES = Object.keys(GDACS_KIND_BY_CODE);

// module-level cache (same pattern as geocode/dem routes)
const cache = new Map<string, { t: number; data: unknown }>();

interface UsgsFeature {
 id?: string;
 properties?: {
 mag?: number | null;
 place?: string | null;
 time?: number | null;
 url?: string | null;
 } | null;
 geometry?: { coordinates?: number[] } | null;
}

interface GdacsFeature {
 id?: string | number;
 properties?: Record<string, unknown> | null;
 geometry?: { type?: string; coordinates?: unknown } | null;
}
/** fetch with an explicit AbortController timeout, so one slow feed cannot stall the route */
async function fetchWithTimeout(url: string, timeoutMs = SOURCE_TIMEOUT_MS): Promise<Response> {
 const controller = new AbortController();
 const timer = setTimeout(() => controller.abort(), timeoutMs);
 try {
 return await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
 } finally {
 clearTimeout(timer);
 }
}

function asFiniteNumber(v: unknown): number | undefined {
 return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

/** GDACS geometry may be Point, Polygon/MultiPolygon (event area / cyclone track) or LineString.
 * Points are used as-is; other shapes yield a rough centroid of their first ring/line. */
function gdacsLonLat(geom: GdacsFeature["geometry"]): { lat: number; lon: number } | null {
 if (!geom || !Array.isArray(geom.coordinates)) return null;
 const isPair = (p: unknown): p is number[] =>
 Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
 const flatRing = (ring: unknown): number[][] | null =>
 Array.isArray(ring) && ring.every(isPair) ? (ring as number[][]) : null;
 let pts: number[][] | null = null;
 if (geom.type === "Point") {
 if (!isPair(geom.coordinates)) return null;
 pts = [geom.coordinates as number[]];
 } else if (geom.type === "LineString") {
 pts = flatRing(geom.coordinates);
 } else if (geom.type === "Polygon" && Array.isArray(geom.coordinates)) {
 pts = flatRing((geom.coordinates as unknown[])[0]);
 } else if (geom.type === "MultiPolygon" && Array.isArray(geom.coordinates)) {
 const firstPoly = (geom.coordinates as unknown[])[0];
 if (Array.isArray(firstPoly)) pts = flatRing(firstPoly[0]);
 }
 if (!pts || pts.length === 0) return null;
 let sLat = 0;
 let sLon = 0;
 for (const p of pts) {
 sLon += p[0];
 sLat += p[1];
 }
 const lon = sLon / pts.length;
 const lat = sLat / pts.length;
 if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
 return { lat, lon };
}

/** GDACS dates vary (iso3date, fromdate, sometimes epoch); parse defensively */
function parseEpoch(...candidates: unknown[]): number | undefined {
 for (const c of candidates) {
 if (typeof c === "number" && Number.isFinite(c) && c > 0) return c;
 if (typeof c === "string" && c.trim()) {
 const t = Date.parse(c.trim());
 if (Number.isFinite(t)) return t;
 }
 }
 return undefined;
}

function str(v: unknown): string | undefined {
 return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

/** GDACS ids can be numbers or strings, normalize */
function idStr(v: unknown): string | undefined {
 if (typeof v === "number" && Number.isFinite(v)) return String(v);
 return str(v);
}

async function fetchUsgsQuakes(): Promise<HazardItem[]> {
 const res = await fetchWithTimeout(
 "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson"
 );
 if (!res.ok) throw new Error(`usgs feed HTTP ${res.status}`);
 const json = (await res.json()) as { features?: UsgsFeature[] };
 const features = Array.isArray(json.features) ? json.features : [];
 const items: HazardItem[] = [];
 for (const f of features) {
 const coords = f.geometry?.coordinates;
 const lon = asFiniteNumber(coords?.[0]);
 const lat = asFiniteNumber(coords?.[1]);
 const depthKm = asFiniteNumber(coords?.[2]);
 if (lat === undefined || lon === undefined) continue;
 const mag = asFiniteNumber(f.properties?.mag) ?? undefined;
 const title = str(f.properties?.place) ?? `M ${mag?.toFixed(1) ?? "?"} earthquake`;
 items.push({
 id: `usgs-${str(f.id) ?? `${lat},${lon},${f.properties?.time ?? ""}`}`,
 kind: "earthquake",
 title,
 place: str(f.properties?.place),
 lat,
 lon,
 magnitude: mag,
 depthKm,
 time: typeof f.properties?.time === "number" ? f.properties.time : undefined,
 url: str(f.properties?.url) ?? "https://earthquake.usgs.gov/earthquakes/map/",
 });
 }
 return items;
}

async function fetchGdacsType(code: string): Promise<GdacsFeature[]> {
 // The historical geteventlist/geojson endpoint now 404s; the live API serves
 // GeoJSON per event type at geteventlist/MAP?eventtype={VO|TC|FL|WF|DR}
 const res = await fetchWithTimeout(
 `https://www.gdacs.org/gdacsapi/api/events/geteventlist/MAP?eventtype=${code}`
 );
 if (!res.ok) throw new Error(`gdacs ${code} HTTP ${res.status}`);
 const json = (await res.json()) as { features?: GdacsFeature[] };
 return Array.isArray(json.features) ? json.features : [];
}

async function fetchGdacsEvents(): Promise<HazardItem[]> {
 // one request per event type; a failing type never kills the others
 const settled = await Promise.allSettled(
 GDACS_CODES.map(async (code) => ({ code, features: await fetchGdacsType(code) }))
 );
 const ok = settled.filter(
 (r): r is PromiseFulfilledResult<{ code: string; features: GdacsFeature[] }> =>
 r.status === "fulfilled"
 );
 if (ok.length === 0) {
 const msgs = settled
 .filter((r): r is PromiseRejectedResult => r.status === "rejected")
 .map((r) => (r.reason instanceof Error ? r.reason.message : String(r.reason)));
 throw new Error(msgs.join("; "));
 }
 const items: HazardItem[] = [];
 // dedup: GDACS MAP emits the same event both as Point and as area/track polygons
 const byKey = new Map<string, HazardItem>();
 for (const r of ok) {
 const { code, features } = r.value;
 for (const f of features) {
 const props = (f.properties ?? {}) as Record<string, unknown>;
 const kind = GDACS_KIND_BY_CODE[code];
 const isPoint = f.geometry?.type === "Point";
 const ll = gdacsLonLat(f.geometry);
 if (!kind || !ll) continue;

 const title = str(props.eventname) ?? str(props.name) ?? `${kind} event`;
 const alertRaw = str(props.alertlevel);
 const alertLevel = alertRaw ? alertRaw.toUpperCase() : undefined;

 let url = "https://www.gdacs.org";
 let reportUrl: string | undefined;
 const rawUrl: unknown = props.url;
 if (typeof rawUrl === "string" && rawUrl.trim()) {
 url = rawUrl.trim();
 } else if (rawUrl && typeof rawUrl === "object") {
 const rep = (rawUrl as { report?: unknown }).report;
 if (typeof rep === "string" && rep.trim()) reportUrl = rep.trim();
 }

 const episodeId = idStr(props.episodeid);
 const id = `gdacs-${idStr(props.eventid) ?? (f.id !== undefined ? String(f.id) : `${kind}-${ll.lat},${ll.lon}`)}${episodeId ? `-${episodeId}` : ""}`;
 const item: HazardItem = {
 id,
 kind,
 title,
 country: str(props.country),
 lat: ll.lat,
 lon: ll.lon,
 time: parseEpoch(props.iso3date, props.fromdate),
 url,
 reportUrl,
 alertLevel,
 severityText:
 str(props.severitytext) ??
 str((props.severitydata as { severitytext?: unknown } | undefined)?.severitytext),
 };
 const prev = byKey.get(id);
 // prefer the authoritative Point feature over a polygon centroid
 if (!prev || (isPoint && prev)) byKey.set(id, item);
 }
 }
 items.push(...byKey.values());
 return items;
}

async function fetchCisaKev(): Promise<CyberSection> {
 const res = await fetchWithTimeout(
 "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json"
 );
 if (!res.ok) throw new Error(`cisa kev HTTP ${res.status}`);
 const json = (await res.json()) as {
 dateReleased?: string;
 vulnerabilities?: Array<Record<string, unknown>>;
 };
 const vulns = Array.isArray(json.vulnerabilities) ? json.vulnerabilities : [];
 const mapped: KevEntry[] = vulns
 .map((v) => ({
 cveID: str(v.cveID) ?? "",
 vendorProject: str(v.vendorProject) ?? "",
 product: str(v.product) ?? "",
 dateAdded: str(v.dateAdded) ?? "",
 shortDescription: str(v.shortDescription) ?? "",
 knownRansomwareUse: v.knownRansomwareUse === true,
 }))
 .filter((v) => v.cveID);
 // dateAdded is ISO-ish (YYYY-MM-DD); sort desc defensively by parse-then-string compare
 mapped.sort((a, b) => {
 const ta = Date.parse(a.dateAdded);
 const tb = Date.parse(b.dateAdded);
 if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return tb - ta;
 return b.dateAdded.localeCompare(a.dateAdded);
 });
 return { total: vulns.length, dateReleased: str(json.dateReleased), recent: mapped.slice(0, 8) };
}

function filterByKinds(items: HazardItem[], kindsParam: string | null): HazardItem[] {
 if (!kindsParam) return items;
 const wanted = new Set(
 kindsParam
 .split(",")
 .map((k) => k.trim().toLowerCase())
 .filter(Boolean)
 );
 if (wanted.size === 0) return items;
 return items.filter((it) => wanted.has(it.kind));
}

export async function GET(req: NextRequest) {
 const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
 sweepIfNeeded();
 if (!rateLimit(`watch-events:${ip}`, 30, 60_000).ok) {
 return NextResponse.json({ error: "rate limited" }, { status: 429 });
 }

 const kindsParam = req.nextUrl.searchParams.get("kinds");
 const cacheKey = `watch-events:${kindsParam ?? ""}`;
 const hit = cache.get(cacheKey);
 if (hit && Date.now() - hit.t < CACHE_TTL) {
 return NextResponse.json(hit.data);
 }

 const sourceErrors: string[] = [];
 let usgs: HazardItem[] = [];
 let gdacs: HazardItem[] = [];
 let cyber: CyberSection = { unavailable: true };

 await Promise.all([
 fetchUsgsQuakes()
 .then((items) => {
 usgs = items;
 })
 .catch((e: unknown) => {
 sourceErrors.push(`usgs: ${e instanceof Error ? e.message : String(e)}`);
 }),
 fetchGdacsEvents()
 .then((items) => {
 gdacs = items;
 })
 .catch((e: unknown) => {
 sourceErrors.push(`gdacs: ${e instanceof Error ? e.message : String(e)}`);
 }),
 fetchCisaKev()
 .then((section) => {
 cyber = section;
 })
 .catch((e: unknown) => {
 sourceErrors.push(`cisa-kev: ${e instanceof Error ? e.message : String(e)}`);
 }),
 ]);

 // succeed if at least one source worked; honest 502 only when all are down
 if (usgs.length === 0 && gdacs.length === 0 && cyber.unavailable) {
 return NextResponse.json(
 {
 error: "all live hazard feeds failed",
 sourceErrors,
 fetchedAt: Date.now(),
 },
 { status: 502 }
 );
 }

 const data = {
 items: filterByKinds([...usgs, ...gdacs], kindsParam),
 cyber,
 sourceErrors,
 fetchedAt: Date.now(),
 volcanoPredictabilityNote: VOLCANO_PREDICTABILITY_NOTE,
 attribution: ATTRIBUTION,
 };
 cache.set(cacheKey, { t: Date.now(), data });
 return NextResponse.json(data);
}
