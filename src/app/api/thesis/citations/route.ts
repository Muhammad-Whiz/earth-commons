import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { rateLimit, sweepIfNeeded } from "@/lib/api-guard";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Thesis citation engine (Phase 6). Real scholarly metadata only, fetched
 * live from two open keyless APIs:
 * - OpenAlex https://api.openalex.org/works (search index of 250M+ works)
 * - Crossref https://api.crossref.org/works (DOI registration agency metadata)
 *
 * Patterns and honesty rules follow /api/library/articles: each source has its
 * own try/catch and timeout, a failing source is skipped and its VERBATIM
 * error is reported in `sourceErrors`, and the request never fails wholesale
 * while at least one source answered. Results are merged and deduplicated by
 * normalized DOI (falling back to normalized title for DOI-less records).
 * Module-level cache: 30-minute TTL per query. Nothing is invented here: a
 * paper either comes back from the API or it does not appear.
 */

const PAGE_SIZE = 10;
const UPSTREAM_TIMEOUT_MS = 10_000;
const MAILTO = "earthcommons@example.org";
const USER_AGENT = "EARTH-COMMONS/0.1 (thesis citation engine; educational; contact: earthcommons@example.org)";

const ATTRIBUTION = {
  openalex: "OpenAlex (openalex.org)",
  crossref: "Crossref (crossref.org)",
} as const;

const QuerySchema = z.object({
  q: z.string().trim().min(3, "query too short, enter at least 3 characters").max(200, "query too long: 200 characters max"),
});

// ---------- shapes ----------

export interface CitationItem {
  title: string;
  authors: string[];
  year?: number;
  doi?: string;
  url?: string;
  venue?: string;
  source: "openalex" | "crossref";
}

export interface CitationSearchResponse {
  items: CitationItem[];
  sourceErrors: string[];
  attribution: typeof ATTRIBUTION;
  fetchedAt: string;
}

// ---------- in-memory cache (same pattern as the library route) ----------

const cache = new Map<string, { t: number; data: CitationSearchResponse }>();
const CACHE_TTL = 30 * 60 * 1000; // 30 minutes
const CACHE_MAX = 80;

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

/** first occurrence wins; DOI-less items dedupe on normalized title */
function dedupeItems(items: CitationItem[]): CitationItem[] {
  const seen = new Set<string>();
  const out: CitationItem[] = [];
  for (const it of items) {
    const doi = normDoi(it.doi);
    const key = doi ?? `t:${normTitle(it.title)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...it, doi: doi ?? it.doi });
  }
  return out;
}

// ---------- upstream response types (minimal, only fields we consume) ----------

interface OpenAlexWork {
  display_name?: string;
  publication_year?: number;
  doi?: string | null;
  authorships?: Array<{ author?: { display_name?: string } }>;
  primary_location?: {
    landing_page_url?: string | null;
    source?: { display_name?: string | null } | null;
  } | null;
}

interface OpenAlexResponse {
  results?: OpenAlexWork[];
}

interface CrossrefItem {
  title?: string[];
  author?: Array<{ given?: string; family?: string; name?: string }>;
  issued?: { "date-parts"?: number[][] };
  DOI?: string;
  URL?: string;
  "container-title"?: string[];
}

interface CrossrefResponse {
  message?: { items?: CrossrefItem[] };
}

// ---------- per-source mappers ----------

function mapOpenAlex(w: OpenAlexWork): CitationItem | null {
  if (!w.display_name) return null;
  const doi = normDoi(w.doi ?? undefined);
  return {
    title: w.display_name,
    authors: (w.authorships ?? [])
      .map((a) => a.author?.display_name)
      .filter((n): n is string => Boolean(n)),
    year: typeof w.publication_year === "number" ? w.publication_year : undefined,
    doi,
    // real publisher link first (DOI resolver), OpenAlex landing page as fallback
    url: doi ? `https://doi.org/${doi}` : w.primary_location?.landing_page_url ?? undefined,
    venue: w.primary_location?.source?.display_name ?? undefined,
    source: "openalex",
  };
}

function mapCrossref(it: CrossrefItem): CitationItem | null {
  const title = it.title?.[0];
  if (!title) return null;
  const doi = normDoi(it.DOI);
  return {
    title,
    authors: (it.author ?? [])
      .map((a) => a.name ?? [a.given, a.family].filter(Boolean).join(" "))
      .filter((n): n is string => Boolean(n)),
    year: parseYear(it.issued?.["date-parts"]?.[0]?.[0]),
    doi,
    url: it.URL ?? (doi ? `https://doi.org/${doi}` : undefined),
    venue: it["container-title"]?.[0] ?? undefined,
    source: "crossref",
  };
}

// ---------- per-source fetchers (each throws; caller catches verbatim) ----------

async function fetchOpenAlex(q: string): Promise<CitationItem[]> {
  const url =
    `https://api.openalex.org/works?search=${encodeURIComponent(q)}` +
    `&per_page=${PAGE_SIZE}&mailto=${MAILTO}`;
  const data = (await fetchUpstreamJson(url)) as OpenAlexResponse;
  const results = Array.isArray(data?.results) ? data.results : [];
  return results.map(mapOpenAlex).filter((i): i is CitationItem => i !== null);
}

async function fetchCrossref(q: string): Promise<CitationItem[]> {
  const url =
    `https://api.crossref.org/works?query=${encodeURIComponent(q)}` +
    `&rows=${PAGE_SIZE}` +
    `&select=title,author,issued,DOI,URL,container-title` +
    `&mailto=${MAILTO}`;
  const data = (await fetchUpstreamJson(url)) as CrossrefResponse;
  const items = Array.isArray(data?.message?.items) ? data.message.items : [];
  return items.map(mapCrossref).filter((i): i is CitationItem => i !== null);
}

// ---------- route handler ----------

export async function GET(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
  if (!rateLimit(`thesis-citations:${ip}`, 30, 60_000).ok) {
    return NextResponse.json({ error: "rate limited" }, { status: 429 });
  }

  const sp = req.nextUrl.searchParams;
  const parsed = QuerySchema.safeParse({ q: sp.get("q") ?? undefined });
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "invalid params" }, { status: 400 });
  }
  const q = parsed.data.q;

  const cacheKey = q.toLowerCase();
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.t < CACHE_TTL) {
    return NextResponse.json(hit.data);
  }

  // fire both sources in parallel; each failure is contained and reported verbatim
  const [openalexSettled, crossrefSettled] = await Promise.all([
    fetchOpenAlex(q).then(
      (items) => ({ items, error: null as string | null }),
      (e: unknown) => ({ items: [] as CitationItem[], error: String(e instanceof Error ? e.message : e).slice(0, 160) })
    ),
    fetchCrossref(q).then(
      (items) => ({ items, error: null as string | null }),
      (e: unknown) => ({ items: [] as CitationItem[], error: String(e instanceof Error ? e.message : e).slice(0, 160) })
    ),
  ]);

  const sourceErrors: string[] = [];
  if (openalexSettled.error) sourceErrors.push(`OpenAlex: ${openalexSettled.error}`);
  if (crossrefSettled.error) sourceErrors.push(`Crossref: ${crossrefSettled.error}`);

  // honest failure: only 502 when every source failed
  if (sourceErrors.length === 2) {
    return NextResponse.json(
      {
        error: "all citation sources failed",
        detail: sourceErrors.join(" | "),
        hint: "The upstream academic APIs may be temporarily unreachable from this network, try again shortly.",
      },
      { status: 502 }
    );
  }

  const data: CitationSearchResponse = {
    items: dedupeItems([...openalexSettled.items, ...crossrefSettled.items]),
    sourceErrors,
    attribution: ATTRIBUTION,
    fetchedAt: new Date().toISOString(),
  };

  if (cache.size >= CACHE_MAX) cache.clear();
  cache.set(cacheKey, { t: Date.now(), data });

  sweepIfNeeded();
  return NextResponse.json(data);
}
