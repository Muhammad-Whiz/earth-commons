import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { rateLimit, sweepIfNeeded } from "@/lib/api-guard";
import type { LibraryItem, LibrarySearchResponse } from "@/components/earth/earth-library-types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Earth Library, open-access scholarly literature search (keyless, free APIs).
 *
 * Aggregates three honest, open sources in parallel:
 * - OpenAlex https://api.openalex.org/works (search index of 250M+ works)
 * - DOAJ https://doaj.org/api/search/articles (curated open-access journals)
 * - Crossref https://api.crossref.org/works (DOI registration agency metadata)
 *
 * Each source is fetched with its own try/catch and a 10 s timeout. A slow or
 * failing source is skipped and reported in `sourceErrors`, the request never
 * fails wholesale as long as at least one source answered. Results are merged
 * and deduplicated by normalized DOI (falling back to normalized title for
 * DOI-less records). Module-level cache: 10-minute TTL per query triple.
 */

const PAGE_SIZE = 20;
const UPSTREAM_TIMEOUT_MS = 10_000;
const MAILTO = "muhammadwhizz@gmail.com";
const USER_AGENT = "EARTH-COMMONS/0.1 (educational GIS platform; contact: muhammadwhizz@gmail.com)";

const ATTRIBUTION = {
 openalex: "OpenAlex (openalex.org)",
 doaj: "DOAJ (doaj.org)",
 crossref: "Crossref (crossref.org)",
} as const;

const SOURCE_LABELS: Record<"openalex" | "doaj" | "crossref", string> = {
 openalex: "OpenAlex",
 doaj: "DOAJ",
 crossref: "Crossref",
};

const QuerySchema = z.object({
 q: z.string().trim().min(2, "query too short, enter at least 2 characters").max(200, "query too long: 200 characters max"),
 source: z.enum(["all", "openalex", "doaj", "crossref"]).default("all"),
 page: z.coerce.number().int("page must be an integer").min(1, "page must be >= 1").default(1),
});

// ---------- in-memory cache (same pattern as geocode / DEM routes) ----------

const cache = new Map<string, { t: number; data: unknown }>();
const CACHE_TTL = 10 * 60 * 1000;
const CACHE_MAX = 60;

// ---------- generic upstream fetch: read text first, then JSON.parse ----------

async function fetchUpstreamJson(url: string, timeoutMs = UPSTREAM_TIMEOUT_MS): Promise<unknown> {
 const ctrl = new AbortController();
 const timer = setTimeout(() => ctrl.abort(), timeoutMs);
 try {
 const res = await fetch(url, {
 signal: ctrl.signal,
 headers: { Accept: "application/json", "User-Agent": USER_AGENT },
 });
 if (!res.ok) throw new Error(`HTTP ${res.status}`);
 const text = await res.text();
 try {
 return JSON.parse(text) as unknown;
 } catch {
 // upstream sometimes answers with plain text / HTML error pages, surface honestly
 throw new Error(`non-JSON response: ${text.slice(0, 100).replace(/\s+/g, " ")}`);
 }
 } finally {
 clearTimeout(timer);
 }
}

// ---------- normalization helpers ----------

/** "https://doi.org/10.1234/x" -> "10.1234/x"; also tolerates doi: prefixes */
function normDoi(doi: string | undefined): string | undefined {
 if (!doi) return undefined;
 const d = doi
 .trim()
 .toLowerCase()
 .replace(/^https?:\/\/(dx\.)?doi\.org\//, "")
 .replace(/^doi:\s*/, "");
 return d || undefined;
}

function normTitle(t: string): string {
 return t.trim().toLowerCase().replace(/\s+/g, " ");
}

function parseYear(v: unknown): number | undefined {
 if (typeof v === "number" && v >= 1400 && v <= 2200) return v;
 if (typeof v === "string") {
 const m = v.match(/\b(1[4-9]\d{2}|20\d{2}|21\d{2})\b/);
 if (m) return Number(m[1]);
 }
 return undefined;
}

/** reconstruct an ordered abstract string from OpenAlex's word -> positions map */
function invertAbstract(inv: Record<string, number[]> | undefined | null): string | undefined {
 if (!inv || typeof inv !== "object") return undefined;
 const words: string[] = [];
 for (const [word, positions] of Object.entries(inv)) {
 if (!Array.isArray(positions)) continue;
 for (const i of positions) {
 if (typeof i === "number" && i >= 0) words[i] = word;
 }
 }
 const text = words.filter(Boolean).join(" ").trim();
 return text || undefined;
}

/** strip JATS/HTML tags from Crossref abstracts and decode the usual entities */
function stripJats(s: string | undefined): string | undefined {
 if (!s) return undefined;
 const cleaned = s
 .replace(/<[^>]+>/g, " ")
 .replace(/&lt;/g, "<")
 .replace(/&gt;/g, ">")
 .replace(/&quot;/g, '"')
 .replace(/&#39;/g, "'")
 .replace(/&nbsp;/g, " ")
 .replace(/&amp;/g, "&")
 .replace(/\s+/g, " ")
 .trim();
 return cleaned || undefined;
}

/** first occurrence wins; DOI-less items dedupe on normalized title */
function dedupeItems(items: LibraryItem[]): LibraryItem[] {
 const seen = new Set<string>();
 const out: LibraryItem[] = [];
 for (const it of items) {
 const key = normDoi(it.doi) ?? `t:${normTitle(it.title)}`;
 if (seen.has(key)) continue;
 seen.add(key);
 out.push(it);
 }
 return out;
}

// ---------- upstream response types (minimal, only fields we consume) ----------

interface OpenAlexWork {
 id?: string;
 display_name?: string;
 publication_year?: number;
 doi?: string | null;
 authorships?: Array<{ author?: { display_name?: string } }>;
 primary_location?: {
 landing_page_url?: string | null;
 source?: { display_name?: string | null } | null;
 } | null;
 best_oa_location?: { pdf_url?: string | null } | null;
 open_access?: { oa_url?: string | null } | null;
 cited_by_count?: number;
 abstract_inverted_index?: Record<string, number[]> | null;
 topics?: Array<{ display_name?: string }>;
}

interface OpenAlexResponse {
 meta?: { count?: number };
 results?: OpenAlexWork[];
}

interface DoajArticle {
 id?: string;
 bibjson?: {
 title?: string;
 abstract?: string;
 year?: string;
 issued?: string;
 keywords?: string[];
 author?: Array<{ name?: string }>;
 journal?: { title?: string };
 identifier?: Array<{ type?: string; id?: string }>;
 link?: Array<{ type?: string; url?: string }>;
 };
}

interface DoajResponse {
 total?: number;
 results?: DoajArticle[];
}

interface CrossrefItem {
 title?: string[];
 author?: Array<{ given?: string; family?: string; name?: string }>;
 issued?: { "date-parts"?: number[][] };
 "container-title"?: string[];
 DOI?: string;
 abstract?: string;
 "is-referenced-by-count"?: number;
 URL?: string;
}

interface CrossrefResponse {
 message?: { "total-results"?: number; items?: CrossrefItem[] };
}

interface SourceResult {
 items: LibraryItem[];
 total?: number;
}

// ---------- per-source mappers ----------

function mapOpenAlex(w: OpenAlexWork): LibraryItem | null {
 if (!w.display_name) return null;
 const shortId =
 typeof w.id === "string" ? w.id.replace(/^https?:\/\/openalex\.org\//, "") || w.id : undefined;
 return {
 id: shortId ?? normDoi(w.doi ?? undefined) ?? `openalex-${normTitle(w.display_name).slice(0, 40)}`,
 source: "openalex",
 title: w.display_name,
 authors: (w.authorships ?? [])
 .map((a) => a.author?.display_name)
 .filter((n): n is string => Boolean(n)),
 year: typeof w.publication_year === "number" ? w.publication_year : undefined,
 venue: w.primary_location?.source?.display_name ?? undefined,
 doi: w.doi ?? undefined,
 url: w.primary_location?.landing_page_url ?? undefined,
 pdfUrl: w.best_oa_location?.pdf_url ?? w.open_access?.oa_url ?? undefined,
 citations: typeof w.cited_by_count === "number" ? w.cited_by_count : undefined,
 abstract: invertAbstract(w.abstract_inverted_index),
 topics: (w.topics ?? [])
 .map((t) => t.display_name)
 .filter((t): t is string => Boolean(t))
 .slice(0, 3),
 };
}

function mapDoaj(r: DoajArticle, idx: number): LibraryItem | null {
 const b = r.bibjson;
 if (!b?.title) return null;
 const doi = b.identifier?.find((i) => (i.type ?? "").toLowerCase() === "doi")?.id;
 const fulltext = b.link?.find((l) => (l.type ?? "").toLowerCase() === "fulltext")?.url;
 // DOAJ repeats author names across affiliations, collapse exact duplicates, keep order
 const authors: string[] = [];
 for (const n of b.author ?? []) {
 if (n.name && !authors.includes(n.name)) authors.push(n.name);
 }
 return {
 id: r.id ?? (doi ? `doaj-doi-${doi}` : `doaj-${idx}-${normTitle(b.title).slice(0, 40)}`),
 source: "doaj",
 title: b.title,
 authors,
 year: parseYear(b.year ?? b.issued),
 venue: b.journal?.title ?? undefined,
 doi,
 url: b.link?.[0]?.url,
 pdfUrl: fulltext,
 citations: undefined,
 abstract: stripJats(b.abstract),
 topics: (b.keywords ?? []).filter(Boolean).slice(0, 3),
 };
}

function mapCrossref(it: CrossrefItem): LibraryItem | null {
 const title = it.title?.[0];
 if (!title) return null;
 const doi = it.DOI ?? undefined;
 return {
 id: doi ?? `crossref-${normTitle(title).slice(0, 40)}`,
 source: "crossref",
 title,
 authors: (it.author ?? [])
 .map((a) => a.name ?? [a.given, a.family].filter(Boolean).join(" "))
 .filter((n): n is string => Boolean(n)),
 year: parseYear(it.issued?.["date-parts"]?.[0]?.[0]),
 venue: it["container-title"]?.[0] ?? undefined,
 doi,
 url: it.URL ?? (doi ? `https://doi.org/${doi}` : undefined),
 citations: typeof it["is-referenced-by-count"] === "number" ? it["is-referenced-by-count"] : undefined,
 abstract: stripJats(it.abstract),
 topics: [],
 };
}

// ---------- per-source fetchers (each throws; caller catches) ----------

async function fetchOpenAlex(q: string, page: number): Promise<SourceResult> {
 const url =
 `https://api.openalex.org/works?search=${encodeURIComponent(q)}` +
 `&per-page=${PAGE_SIZE}&page=${page}&mailto=${MAILTO}`;
 const data = (await fetchUpstreamJson(url)) as OpenAlexResponse;
 const results = Array.isArray(data?.results) ? data.results : [];
 return {
 items: results.map(mapOpenAlex).filter((i): i is LibraryItem => i !== null),
 total: typeof data?.meta?.count === "number" ? data.meta.count : undefined,
 };
}

async function fetchDoaj(q: string, page: number): Promise<SourceResult> {
 const url =
 `https://doaj.org/api/search/articles/${encodeURIComponent(q)}` +
 `?page=${page}&pageSize=${PAGE_SIZE}`;
 const data = (await fetchUpstreamJson(url)) as DoajResponse;
 const results = Array.isArray(data?.results) ? data.results : [];
 return {
 items: results.map(mapDoaj).filter((i): i is LibraryItem => i !== null),
 total: typeof data?.total === "number" ? data.total : undefined,
 };
}

async function fetchCrossref(q: string, page: number): Promise<SourceResult> {
 const offset = (page - 1) * PAGE_SIZE;
 const url =
 `https://api.crossref.org/works?query=${encodeURIComponent(q)}` +
 `&rows=${PAGE_SIZE}&offset=${offset}` +
 `&select=title,author,issued,container-title,DOI,abstract,is-referenced-by-count,URL` +
 `&mailto=${MAILTO}`;
 const data = (await fetchUpstreamJson(url)) as CrossrefResponse;
 const items = Array.isArray(data?.message?.items) ? data.message.items : [];
 return {
 items: items.map(mapCrossref).filter((i): i is LibraryItem => i !== null),
 total: typeof data?.message?.["total-results"] === "number" ? data.message["total-results"] : undefined,
 };
}

const FETCHERS: Record<"openalex" | "doaj" | "crossref", (q: string, page: number) => Promise<SourceResult>> = {
 openalex: fetchOpenAlex,
 doaj: fetchDoaj,
 crossref: fetchCrossref,
};

// ---------- route handler ----------

export async function GET(req: NextRequest) {
 const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
 if (!rateLimit(`library:${ip}`, 30, 60_000).ok) {
 return NextResponse.json({ error: "rate limited" }, { status: 429 });
 }

 const sp = req.nextUrl.searchParams;
 const parsed = QuerySchema.safeParse({
 q: sp.get("q") ?? undefined,
 source: sp.get("source") ?? undefined,
 page: sp.get("page") ?? undefined,
 });
 if (!parsed.success) {
 return NextResponse.json(
 { error: parsed.error.issues[0]?.message ?? "invalid params" },
 { status: 400 }
 );
 }
 const { q, source, page } = parsed.data;

 const cacheKey = `${q}|${source}|${page}`;
 const hit = cache.get(cacheKey);
 if (hit && Date.now() - hit.t < CACHE_TTL) {
 return NextResponse.json(hit.data);
 }

 const wanted = (source === "all" ? ["openalex", "doaj", "crossref"] : [source]) as Array<
 "openalex" | "doaj" | "crossref"
 >;

 // fire all requested sources in parallel; each failure is contained and reported
 const settled = await Promise.all(
 wanted.map(async (src) => {
 try {
 return { src, result: await FETCHERS[src](q, page), error: null as string | null };
 } catch (e) {
 const msg = String(e instanceof Error ? e.message : e).slice(0, 120);
 return { src, result: null as SourceResult | null, error: msg };
 }
 })
 );

 const totals: { openalex?: number; doaj?: number; crossref?: number } = {};
 const sourceErrors: string[] = [];
 const collected: LibraryItem[] = [];

 for (const s of settled) {
 if (s.result) {
 collected.push(...s.result.items);
 if (typeof s.result.total === "number") totals[s.src] = s.result.total;
 } else {
 sourceErrors.push(SOURCE_LABELS[s.src]);
 }
 }

 // honest failure: only 502 when every requested source failed
 if (collected.length === 0 && sourceErrors.length === wanted.length) {
 return NextResponse.json(
 {
 error: "all requested literature sources failed",
 detail: `Tried: ${sourceErrors.join(", ")}`,
 hint: "The upstream academic APIs may be temporarily unreachable from this network, try again shortly.",
 },
 { status: 502 }
 );
 }

 const data: LibrarySearchResponse = {
 items: dedupeItems(collected),
 page,
 pageSize: PAGE_SIZE,
 totals,
 sourceErrors,
 fetchedAt: new Date().toISOString(),
 attribution: ATTRIBUTION,
 };

 if (cache.size >= CACHE_MAX) cache.clear();
 cache.set(cacheKey, { t: Date.now(), data });

 sweepIfNeeded();
 return NextResponse.json(data);
}
