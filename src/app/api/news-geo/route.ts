// /api/news-geo: Geo News, search news by place (Phase 3 of EARTH COMMONS v2).
// Resolve a place name to coordinates + name variants via OpenStreetMap
// Nominatim, then query GDELT DOC 2.0 for fresh English headlines mentioning
// that place, tagging each headline with the hazard it hits the geography with.
//
// Honesty rules: 100% real data, nothing simulated. Upstream failures surface
// verbatim in sourceErrors. The freshness ladder (24h -> 72h -> 7d) widens
// honestly when a place is quiet instead of faking freshness, and GDELT's IP
// throttle (HTTP 429) is surfaced verbatim and never retried in-request.
// The hazard summary is computed from headline keyword frequency: it is
// media frequency, not ground truth, and the note says so.

import { NextRequest, NextResponse } from "next/server";
import dns from "node:dns";
import net from "node:net";
import { rateLimit, sweepIfNeeded } from "@/lib/api-guard";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

// GDELT + Nominatim are dual-stack; IPv6-first resolution can hang the fetch
// (same production failure mode fixed across the other geo routes).
dns.setDefaultResultOrder("ipv4first");
net.setDefaultAutoSelectFamily(false);

const CACHE_TTL = 10 * 60 * 1000;
const CACHE_MAX = 100;
const NOMINATIM_TIMEOUT_MS = 15_000;
// GDELT is slow from datacenter IPs (documented in /api/watch/news): the
// fetchWithTimeout helper defaults to ~15s, GDELT attempts get a little extra.
const GDELT_TIMEOUT_MS = 20_000;

const ATTRIBUTION = {
  geocoding: "OpenStreetMap Nominatim (ODbL)",
  news: "GDELT Project DOC 2.0 (scraped from 1000s of news sources)",
};

interface GeoNewsItem {
  title: string;
  url: string;
  domain?: string;
  date?: string;
  tag: string;
}

interface GeoNewsResponse {
  place: {
    name: string;
    lat: number | null;
    lon: number | null;
    country: string | null;
    state: string | null;
    city: string | null;
    source: string;
  };
  window: string | null;
  items: GeoNewsItem[];
  summary: {
    counts: Record<string, number>;
    total: number;
    biggestThreat: string | null;
    note: string;
  };
  sourceErrors: string[];
  fetchedAt: number;
  attribution: Record<string, string>;
}

const cache = new Map<string, { t: number; data: GeoNewsResponse }>();

async function fetchWithTimeout(url: string, timeoutMs = 15_000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        // Nominatim requires an identifying User-Agent; GDELT ignores this header
        "User-Agent": "EarthCommons/1.0 (geo-news)",
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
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

/** Hazard rules in priority order; the first title keyword match wins. */
const HAZARD_RULES: ReadonlyArray<readonly [string, readonly string[]]> = [
  ["flood", ["flood", "flooding", "deluge"]],
  ["quake", ["quake", "earthquake"]],
  ["storm", ["storm", "cyclone", "hurricane", "typhoon"]],
  ["fire", ["heat", "wildfire", "fire"]],
  ["drought", ["drought"]],
  ["landslide", ["landslide"]],
  ["conflict", ["conflict", "attack", "war"]],
  ["infrastructure", ["infrastructure", "collapse", "bridge", "road"]],
  ["policy", ["policy", "treaty", "government"]],
];

function detectTag(title: string): string {
  const t = title.toLowerCase();
  for (const [tag, words] of HAZARD_RULES) {
    if (words.some((w) => t.includes(w))) return tag;
  }
  return "general";
}

interface ResolvedPlace {
  name: string;
  lat: number | null;
  lon: number | null;
  country: string | null;
  state: string | null;
  city: string | null;
  source: string;
}

/** Resolve the searched place with Nominatim search; failures degrade honestly. */
async function resolvePlace(q: string): Promise<{ place: ResolvedPlace; error?: string }> {
  const url =
    "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=1&accept-language=en&q=" +
    encodeURIComponent(q);
  try {
    const res = await fetchWithTimeout(url, NOMINATIM_TIMEOUT_MS);
    if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
    const json = (await res.json().catch(() => null)) as
      | Array<{
          lat?: unknown;
          lon?: unknown;
          name?: unknown;
          display_name?: unknown;
          address?: Record<string, unknown>;
        }>
      | null;
    if (!Array.isArray(json) || json.length === 0) {
      return {
        place: {
          name: q,
          lat: null,
          lon: null,
          country: null,
          state: null,
          city: null,
          source: "OpenStreetMap Nominatim (no geocode result)",
        },
        error: `nominatim: no geocode result for "${q}", searching headlines for the raw query`,
      };
    }
    const row = json[0];
    const a = row.address ?? {};
    const lat = typeof row.lat === "string" ? parseFloat(row.lat) : NaN;
    const lon = typeof row.lon === "string" ? parseFloat(row.lon) : NaN;
    return {
      place: {
        name: str(row.name) ?? str(row.display_name) ?? q,
        lat: Number.isFinite(lat) && lat >= -90 && lat <= 90 ? lat : null,
        lon: Number.isFinite(lon) && lon >= -180 && lon <= 180 ? lon : null,
        country: str(a.country) ?? null,
        state: str(a.state) ?? null,
        city: str(a.city) ?? str(a.town) ?? str(a.village) ?? str(a.municipality) ?? str(a.county) ?? null,
        source: "OpenStreetMap Nominatim",
      },
    };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return {
      place: {
        name: q,
        lat: null,
        lon: null,
        country: null,
        state: null,
        city: null,
        source: `OpenStreetMap Nominatim error: ${msg}`,
      },
      error: `nominatim: ${msg}`,
    };
  }
}

interface GdeltResult {
  items: GeoNewsItem[];
  window: string | null;
  matchedVariant: string | null;
  /** true when the ladder ran to completion (success, or a genuinely quiet place with no upstream failure) */
  completed: boolean;
}

/**
 * GDELT DOC 2.0 search with a freshness ladder per name variant:
 * 24h first so results are genuinely fresh, widened honestly to 72h then 7d
 * when the place is quiet. One request every 6s (GDELT asks for 5s spacing).
 * HTTP 429 means the calling IP is globally throttled: surfaced verbatim and
 * never retried. Non-429 HTTP/parse failures abort that variant (a wider
 * window cannot fix them) and the next variant is tried.
 */
async function runGdeltLadder(variants: string[], sourceErrors: string[]): Promise<GdeltResult> {
  const windows = ["24h", "72h", "7d"] as const;
  const result: GdeltResult = { items: [], window: null, matchedVariant: null, completed: false };
  let attempts = 0;
  let hadFatal = false;
  let throttled = false; // 429 = IP-global throttle, no further attempts help

  for (const rawVariant of variants) {
    const variant = rawVariant.replace(/"/g, "").trim();
    if (!variant) continue;
    const query = `"${variant}" sourcelang:english`;
    let variantQuiet = true; // every window searched and empty
    for (let wi = 0; wi < windows.length; wi++) {
      const span = windows[wi];
      if (attempts > 0 && !throttled) await new Promise((r) => setTimeout(r, 6_000));
      attempts++;
      const url =
        "https://api.gdeltproject.org/api/v2/doc/doc?query=" + encodeURIComponent(query) +
        "&mode=ArtList&maxrecords=30&format=json&sort=DateDesc&timespan=" + span;
      let fatal = false;
      try {
        const res = await fetchWithTimeout(url, GDELT_TIMEOUT_MS);
        if (res.status === 429) {
          fatal = true;
          throttled = true;
          throw new Error("GDELT HTTP 429 (IP throttle, try again shortly)");
        }
        if (!res.ok) {
          fatal = true;
          const text = (await res.text().catch(() => "")).trim().slice(0, 140);
          throw new Error(`GDELT HTTP ${res.status}${text ? `: ${text}` : ""}`);
        }
        // GDELT sometimes answers with an HTML/text error page, detect honestly
        const text = await res.text();
        let json: { articles?: Array<Record<string, unknown>> };
        try {
          json = JSON.parse(text) as { articles?: Array<Record<string, unknown>> };
        } catch {
          fatal = true;
          throw new Error("GDELT returned an error page instead of JSON");
        }
        const rows = Array.isArray(json.articles) ? json.articles : [];
        const items: GeoNewsItem[] = [];
        // strip duplicate URLs AND same-story retells so frequency counts stay honest
        const seenUrls = new Set<string>();
        const seenTitles = new Set<string>();
        for (const r of rows) {
          const title = str(r.title);
          const artUrl = str(r.url);
          if (!title || !artUrl || seenUrls.has(artUrl)) continue;
          const tkey = title.toLowerCase().replace(/[^a-z0-9 ]/g, "").split(/\s+/).slice(0, 10).join(" ");
          if (tkey && seenTitles.has(tkey)) continue;
          seenUrls.add(artUrl);
          if (tkey) seenTitles.add(tkey);
          items.push({
            title,
            url: artUrl,
            domain: str(r.domain),
            date: parseGdeltDate(r.seendate),
            tag: detectTag(title),
          });
        }
        if (items.length === 0) continue; // window valid but empty: widen honestly
        result.items = items;
        result.window = span;
        result.matchedVariant = variant;
        result.completed = true;
        return result;
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        sourceErrors.push(`gdelt ${span} "${variant}": ${msg}`);
        variantQuiet = false;
        if (fatal) {
          hadFatal = true;
          break; // wider windows cannot fix HTTP/parse failures, try the next variant
        }
      }
    }
    if (throttled) break; // spec: on 429 surface it verbatim and do NOT retry more
    if (variantQuiet) {
      sourceErrors.push(`gdelt: 0 articles for "${variant}" across 24h, 72h and 7d windows`);
    }
  }
  result.completed = !hadFatal;
  return result;
}

export async function GET(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
  sweepIfNeeded();
  if (!rateLimit(`news-geo:${ip}`, 10, 60_000).ok) {
    return NextResponse.json({ error: "rate limited" }, { status: 429 });
  }

  // zod-free param validation, same spirit as the other geo routes
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  if (!q) {
    return NextResponse.json(
      { error: "q is required: a place name (country, state, city or village), 100 characters max" },
      { status: 400 }
    );
  }
  if (q.length > 100) {
    return NextResponse.json({ error: "q must be 100 characters or fewer" }, { status: 400 });
  }
  const latParam = req.nextUrl.searchParams.get("lat");
  const lonParam = req.nextUrl.searchParams.get("lon");
  let latOverride: number | undefined;
  let lonOverride: number | undefined;
  if (latParam != null && latParam !== "") {
    const n = parseFloat(latParam);
    if (!Number.isFinite(n) || n < -90 || n > 90) {
      return NextResponse.json({ error: "lat must be a decimal number between -90 and 90" }, { status: 400 });
    }
    latOverride = n;
  }
  if (lonParam != null && lonParam !== "") {
    const n = parseFloat(lonParam);
    if (!Number.isFinite(n) || n < -180 || n > 180) {
      return NextResponse.json({ error: "lon must be a decimal number between -180 and 180" }, { status: 400 });
    }
    lonOverride = n;
  }
  if ((latOverride !== undefined) !== (lonOverride !== undefined)) {
    return NextResponse.json({ error: "lat and lon must be given together" }, { status: 400 });
  }

  // module-level cache, 10 min per lowercase query
  const cacheKey = q.toLowerCase();
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.t < CACHE_TTL) {
    return NextResponse.json(hit.data);
  }

  const sourceErrors: string[] = [];
  const resolved = await resolvePlace(q);
  if (resolved.error) sourceErrors.push(resolved.error);
  const place = resolved.place;
  // client-supplied coordinates only fill the gap when Nominatim could not resolve
  if (place.lat === null && latOverride !== undefined) place.lat = latOverride;
  if (place.lon === null && lonOverride !== undefined) place.lon = lonOverride;
  if (
    latOverride !== undefined &&
    lonOverride !== undefined &&
    place.source !== "OpenStreetMap Nominatim"
  ) {
    place.source = "client-supplied coordinates (Nominatim did not resolve)";
  }

  // name variants, most specific first, deduped case-insensitively
  const variants: string[] = [];
  const seenVariants = new Set<string>();
  for (const v of [q, place.city, place.state, place.country]) {
    const s = (v ?? "").trim();
    if (!s) continue;
    const key = s.toLowerCase();
    if (seenVariants.has(key)) continue;
    seenVariants.add(key);
    variants.push(s);
  }

  const gdelt = await runGdeltLadder(variants, sourceErrors);

  // newest first when dates exist (GDELT already sorts DateDesc; keep it stable)
  gdelt.items.sort((a, b) => (b.date ? Date.parse(b.date) : 0) - (a.date ? Date.parse(a.date) : 0));

  // hazard-frequency summary over the returned window
  const counts: Record<string, number> = {};
  for (const it of gdelt.items) counts[it.tag] = (counts[it.tag] ?? 0) + 1;
  let biggestThreat: string | null = null;
  let bestCount = 0;
  // HAZARD_RULES order doubles as the tie-break priority; 'general' never counts
  // as a threat because it means no hazard keyword matched at all
  for (const [tag] of HAZARD_RULES) {
    const c = counts[tag] ?? 0;
    if (c > bestCount) {
      bestCount = c;
      biggestThreat = tag;
    }
  }

  const noteParts: string[] = [
    "Hazard tags and the biggest current threat are computed from headline keyword frequency across the returned GDELT articles: media frequency, not ground truth.",
  ];
  if (gdelt.items.length > 0 && gdelt.window && gdelt.window !== "24h") {
    noteParts.push(
      `No coverage in the last 24 h: showing the freshest window that returned articles (${gdelt.window}).`
    );
  }
  if (
    gdelt.items.length > 0 &&
    gdelt.matchedVariant &&
    gdelt.matchedVariant.toLowerCase() !== q.toLowerCase()
  ) {
    noteParts.push(`Matched on the name variant "${gdelt.matchedVariant}" after "${q}" itself had no coverage.`);
  }

  const data: GeoNewsResponse = {
    place: {
      name: place.name,
      lat: place.lat,
      lon: place.lon,
      country: place.country,
      state: place.state,
      city: place.city,
      source: place.source,
    },
    window: gdelt.items.length > 0 ? gdelt.window : null,
    items: gdelt.items,
    summary: {
      counts,
      total: gdelt.items.length,
      biggestThreat: gdelt.items.length > 0 ? biggestThreat : null,
      note: noteParts.join(" "),
    },
    sourceErrors,
    fetchedAt: Date.now(),
    attribution: ATTRIBUTION,
  };

  // cache only completed exchanges (a real ladder result, even a quiet one);
  // throttled or failed searches stay uncached so a retry happens immediately
  if (gdelt.completed) {
    if (cache.size >= CACHE_MAX) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(cacheKey, { t: Date.now(), data });
  }
  return NextResponse.json(data);
}
