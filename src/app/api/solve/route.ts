// /api/solve: the "Let's Solve It" engine (server-only).
//
// Flow: free-text place + problem -> resolve the place (Nominatim) -> ground
// the context with 6 real, keyless sources (all failures surface verbatim) ->
// ask the AI for exactly 50 ranked issues whose figures must come ONLY from
// that grounded context (or be labeled 'qualitative').
// Honesty rules: no fabricated numbers, upstream errors pass through verbatim.
import { NextRequest, NextResponse } from 'next/server';
import { rateLimit } from '@/lib/api-guard';
import { callModelWithFailover, getProviderChain, type Provider, type ProviderMsg } from '@/lib/ai/providers';
import dns from 'node:dns';
import net from 'node:net';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;

dns.setDefaultResultOrder('ipv4first');
net.setDefaultAutoSelectFamily(false);

const cache = new Map<string, { t: number; data: unknown }>();
const CACHE_TTL = 15 * 60 * 1000;
const CACHE_MAX = 100;
const HAZARD_RADIUS_KM = 300;
const MIN_ISSUES = 10;
const TARGET_ISSUES = 50;

function fetchWithTimeout(url: string, ms = 15000, init?: RequestInit) {
  const c = new AbortController();
  const timer = setTimeout(() => c.abort(), ms);
  return fetch(url, { ...init, signal: c.signal, cache: 'no-store' } as RequestInit).finally(() => clearTimeout(timer));
}

function haversineKm(aLat: number, aLon: number, bLat: number, bLon: number) {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLon = ((bLon - aLon) * Math.PI) / 180;
  const la1 = (aLat * Math.PI) / 180;
  const la2 = (bLat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// ---------- step 1: place resolution ----------

interface ResolvedPlace {
  name: string;
  lat: number;
  lon: number;
  country: string | null;
  countryCode: string | null;
  state: string | null;
  displayName: string;
}

async function resolvePlace(query: string): Promise<ResolvedPlace> {
  const u = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=1&q=${encodeURIComponent(query)}`;
  const r = await fetchWithTimeout(u, 15000, { headers: { 'User-Agent': 'EarthCommons/1.0 (solve)' } });
  if (!r.ok) throw new Error(`Nominatim HTTP ${r.status}`);
  const j = (await r.json()) as Array<Record<string, unknown>>;
  if (!Array.isArray(j) || j.length === 0) {
    throw Object.assign(new Error('no match'), { code: 'unresolved' });
  }
  const hit = j[0];
  const lat = parseFloat(String(hit.lat));
  const lon = parseFloat(String(hit.lon));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error('Nominatim returned non-numeric coordinates');
  const a = (hit.address ?? {}) as Record<string, string>;
  const name = a.city ?? a.town ?? a.village ?? a.municipality ?? a.county ?? String(hit.name ?? query);
  return {
    name,
    lat,
    lon,
    country: a.country ?? null,
    countryCode: (a.country_code as string)?.toUpperCase() ?? null,
    state: a.state ?? null,
    displayName: String(hit.display_name ?? query),
  };
}

// ---------- step 2: grounded context, one fetcher per source ----------

const WM_CODES: Record<number, string> = {
  0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Rime fog',
  51: 'Light drizzle', 53: 'Drizzle', 55: 'Dense drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain',
  66: 'Freezing rain', 67: 'Freezing rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow',
  80: 'Rain showers', 81: 'Rain showers', 82: 'Violent showers', 85: 'Snow showers', 95: 'Thunderstorm',
  96: 'Thunderstorm + hail', 99: 'Thunderstorm + hail',
};

async function weatherNow(lat: number, lon: number) {
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    '&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m' +
    '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum' +
    '&forecast_days=16&timezone=auto';
  const r = await fetchWithTimeout(u, 15000);
  if (!r.ok) throw new Error(`Open-Meteo HTTP ${r.status}`);
  const j = await r.json();
  const c = j.current ?? {};
  const d = j.daily ?? {};
  const days: { date: string; tMax: number | null; tMin: number | null; precipMm: number | null }[] = [];
  if (Array.isArray(d.time)) {
    for (let i = 0; i < d.time.length; i++) {
      days.push({
        date: d.time[i],
        tMax: d.temperature_2m_max?.[i] ?? null,
        tMin: d.temperature_2m_min?.[i] ?? null,
        precipMm: d.precipitation_sum?.[i] ?? null,
      });
    }
  }
  const rainDays7 = days.slice(0, 7).reduce((s, x) => s + (x.precipMm || 0), 0);
  const rainDays16 = days.reduce((s, x) => s + (x.precipMm || 0), 0);
  const wetDays7 = days.slice(0, 7).filter((x) => (x.precipMm ?? 0) >= 1).length;
  const tMax16 = Math.max(...days.map((x) => x.tMax ?? -Infinity).filter((v) => Number.isFinite(v)));
  const tMin16 = Math.min(...days.map((x) => x.tMin ?? Infinity).filter((v) => Number.isFinite(v)));
  return {
    current: {
      time: c.time ?? null,
      tempC: c.temperature_2m ?? null,
      humidityPct: c.relative_humidity_2m ?? null,
      precipMm: c.precipitation ?? null,
      windKmh: c.wind_speed_10m ?? null,
      label: WM_CODES[c.weather_code as number] ?? null,
    },
    days,
    rainDays7: Math.round(rainDays7 * 10) / 10,
    rainDays16: Math.round(rainDays16 * 10) / 10,
    wetDays7,
    tMax16: Number.isFinite(tMax16) ? tMax16 : null,
    tMin16: Number.isFinite(tMin16) ? tMin16 : null,
    timezone: j.timezone ?? null,
    attribution: 'Open-Meteo forecast (ECMWF/GFS blend), CC BY 4.0',
  };
}

async function floodOutlook(lat: number, lon: number) {
  const u = `https://flood-api.open-meteo.com/v1/flood?latitude=${lat}&longitude=${lon}` +
    '&daily=river_discharge,river_discharge_mean&forecast_days=30';
  const r = await fetchWithTimeout(u, 15000);
  if (!r.ok) throw new Error(`GloFAS HTTP ${r.status}`);
  const j = await r.json();
  const d = j.daily ?? {};
  if (!Array.isArray(d.time) || d.river_discharge == null || d.river_discharge.every((v: unknown) => v == null)) {
    return {
      available: false as const,
      note: 'No GloFAS river reach covers this point (open sea, area without modeled river, or upstream gap).',
      attribution: 'GloFAS via Open-Meteo Flood API (ECMWF Copernicus), CC BY 4.0',
    };
  }
  const days: { date: string; discharge: number | null; histMean: number | null }[] = d.time.map((t: string, i: number) => ({
    date: t,
    discharge: d.river_discharge?.[i] ?? null,
    histMean: d.river_discharge_mean?.[i] ?? null,
  }));
  const discharges = days.map((x) => x.discharge).filter((v): v is number => v != null);
  const means = days.map((x) => x.histMean).filter((v): v is number => v != null);
  const mean30 = discharges.length ? discharges.reduce((a, b) => a + b, 0) / discharges.length : null;
  const meanOfMeans = means.length ? means.reduce((a, b) => a + b, 0) / means.length : null;
  const maxEntry = days.reduce<{ date: string; discharge: number } | null>((best, x) => {
    if (x.discharge == null) return best;
    return !best || x.discharge > best.discharge ? { date: x.date, discharge: x.discharge } : best;
  }, null);
  let risk = 'normal';
  let sentence = 'River discharge over the next 30 days is at or below the historical seasonal mean.';
  if (meanOfMeans != null && mean30 != null && meanOfMeans > 0) {
    const ratio = mean30 / meanOfMeans;
    if (ratio >= 2.5) { risk = 'high'; sentence = `GloFAS 30-day mean discharge is ${ratio.toFixed(1)}x the historical seasonal mean: elevated flood signal.`; }
    else if (ratio >= 1.5) { risk = 'elevated'; sentence = `GloFAS 30-day mean discharge is ${ratio.toFixed(1)}x the historical seasonal mean: worth watching.`; }
    else if (ratio >= 1.15) { risk = 'above average'; sentence = `GloFAS 30-day mean discharge is ${ratio.toFixed(1)}x the historical seasonal mean: slightly above normal.`; }
  }
  const flagged = days.filter((x) => x.histMean != null && x.discharge != null && x.histMean > 0 && x.discharge > 1.3 * x.histMean).map((x) => x.date);
  return {
    available: true as const,
    days,
    risk,
    sentence,
    meanDischarge30d: mean30 != null ? Math.round(mean30 * 10) / 10 : null,
    histMean30d: meanOfMeans != null ? Math.round(meanOfMeans * 10) / 10 : null,
    maxDischarge30d: maxEntry ? Math.round(maxEntry.discharge * 10) / 10 : null,
    maxDischargeDate: maxEntry?.date ?? null,
    flaggedDays: flagged,
    attribution: 'GloFAS via Open-Meteo Flood API (ECMWF Copernicus), CC BY 4.0',
  };
}

async function climate2031Delta(lat: number, lon: number) {
  const u = `https://climate-api.open-meteo.com/v1/climate?latitude=${lat}&longitude=${lon}` +
    '&start_date=1991-01-01&end_date=2050-12-31&models=MRI_AGCM3_2_S&daily=temperature_2m_mean,precipitation_sum';
  const r = await fetchWithTimeout(u, 20000);
  if (!r.ok) throw new Error(`CMIP6 HTTP ${r.status}`);
  const j = await r.json();
  const d = j.daily ?? {};
  if (!Array.isArray(d.time)) throw new Error('CMIP6 empty series');
  const bucket = (from: string, to: string) => {
    let t = 0, p = 0, n = 0;
    for (let i = 0; i < d.time.length; i++) {
      const day = d.time[i];
      if (day >= from && day <= to) {
        if (d.temperature_2m_mean?.[i] != null) { t += d.temperature_2m_mean[i]; }
        if (d.precipitation_sum?.[i] != null) { p += d.precipitation_sum[i]; }
        if (d.temperature_2m_mean?.[i] != null || d.precipitation_sum?.[i] != null) n++;
      }
    }
    return n ? { tempC: Math.round((t / n) * 10) / 10, precipMm: Math.round(p) } : null;
  };
  const baseline = bucket('1991-01-01', '2020-12-31');
  const p2031 = bucket('2031-01-01', '2040-12-31');
  const delta = p2031 && baseline
    ? {
        dTempC: Math.round((p2031.tempC - baseline.tempC) * 10) / 10,
        dPrecipPct: Math.round(((p2031.precipMm - baseline.precipMm) / Math.max(baseline.precipMm, 1)) * 1000) / 10,
      }
    : null;
  return {
    baseline,
    p2031,
    delta,
    modelNote: 'CMIP6 MRI-AGCM3-2-S daily model, 1991-2020 baseline vs 2031-2040 window, via Open-Meteo Climate API. Single-model downscaling: directional signal, not a local forecast.',
    attribution: 'CMIP6 via Open-Meteo Climate API, CC BY 4.0',
  };
}

async function elevationAt(lat: number, lon: number) {
  const r = await fetchWithTimeout(`https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lon}`, 10000);
  if (!r.ok) throw new Error(`Elevation HTTP ${r.status}`);
  const j = await r.json();
  const e = j.elevation?.[0];
  if (e == null) throw new Error('Elevation null at this point');
  return {
    elevationM: e,
    method: 'Copernicus DEM GLO-30 (Open-Meteo elevation endpoint, nearest 30 m cell)',
    attribution: 'Copernicus DEM GLO-30, ESA, public use',
  };
}

interface HazardLite {
  id: string; kind: string; title: string; place?: string | null;
  lat: number; lon: number; distanceKm: number;
  magnitude?: number | null; alertLevel?: string | null; time?: string | null; url?: string | null;
}

async function nearbyHazards(lat: number, lon: number, radiusKm: number) {
  const out: { quakes: HazardLite[]; gdacs: HazardLite[]; errors: string[] } = { quakes: [], gdacs: [], errors: [] };
  const jobs = await Promise.allSettled([
    fetchWithTimeout('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson', 15000).then((r) => r.json()),
    ...(['VO', 'TC', 'FL', 'WF', 'DR'] as const).map((k) =>
      fetchWithTimeout(`https://www.gdacs.org/gdacsapi/api/events/geteventlist/MAP?eventtype=${k}`, 15000).then((r) => r.json())
    ),
  ]);
  const usgs = jobs[0];
  if (usgs.status === 'fulfilled' && Array.isArray(usgs.value?.features)) {
    for (const f of usgs.value.features) {
      const lo = f?.geometry?.coordinates?.[0]; const la = f?.geometry?.coordinates?.[1];
      if (typeof la !== 'number' || typeof lo !== 'number') continue;
      const dist = haversineKm(lat, lon, la, lo);
      if (dist <= radiusKm) {
        out.quakes.push({
          id: String(f.id ?? f.properties?.code ?? ''), kind: 'earthquake',
          title: String(f.properties?.place ?? 'Earthquake'), place: f.properties?.place ?? null,
          lat: la, lon: lo, distanceKm: Math.round(dist), magnitude: f.properties?.mag ?? null,
          time: f.properties?.time != null ? new Date(f.properties.time).toISOString() : null,
          url: f.properties?.url ?? null,
        });
      }
    }
    out.quakes.sort((a, b) => (b.magnitude ?? 0) - (a.magnitude ?? 0));
    out.quakes = out.quakes.slice(0, 6);
  } else if (usgs.status === 'rejected') {
    out.errors.push(`USGS: ${(usgs.reason as Error).message}`);
  }
  const kinds = ['volcano', 'cyclone', 'flood', 'wildfire', 'drought'];
  for (let i = 1; i < jobs.length; i++) {
    const j = jobs[i];
    if (j.status === 'rejected') { out.errors.push(`GDACS: ${(j.reason as Error).message}`); continue; }
    const feats = j.value?.features ?? [];
    for (const f of feats) {
      let la: number | null = null, lo: number | null = null;
      if (f?.geometry?.type === 'Point') { lo = f.geometry.coordinates?.[0]; la = f.geometry.coordinates?.[1]; }
      else if (Array.isArray(f?.geometry?.coordinates?.[0])) {
        const ring = (f.geometry.coordinates[0] as number[][]) ?? [];
        if (ring.length) {
          lo = ring.reduce((s, c) => s + c[0], 0) / ring.length;
          la = ring.reduce((s, c) => s + c[1], 0) / ring.length;
        }
      }
      if (typeof la !== 'number' || typeof lo !== 'number') continue;
      const dist = haversineKm(lat, lon, la, lo);
      if (dist <= radiusKm) {
        out.gdacs.push({
          id: String(f.properties?.eventid ?? f.id ?? ''), kind: kinds[i - 1],
          title: String(f.properties?.eventname ?? f.properties?.name ?? kinds[i - 1]),
          place: f.properties?.country ?? null, lat: la, lon: lo, distanceKm: Math.round(dist),
          alertLevel: f.properties?.alertlevel ?? null, time: f.properties?.fromdate ?? null,
          url: f.properties?.url?.replace(' ', '') ?? null,
        });
      }
    }
  }
  out.gdacs.sort((a, b) => a.distanceKm - b.distanceKm);
  out.gdacs = out.gdacs.slice(0, 8);
  return out;
}

async function populationContext(countryCode: string | null) {
  if (!countryCode) {
    throw Object.assign(new Error('no ISO2 country code resolved by Nominatim, population lookup skipped'), { code: 'skipped' });
  }
  const u = `https://api.worldbank.org/v2/country/${encodeURIComponent(countryCode)}/indicator/SP.POP.TOTL?format=json&date=2015:2024`;
  const r = await fetchWithTimeout(u, 20000);
  if (!r.ok) throw new Error(`World Bank HTTP ${r.status}`);
  const j = await r.json();
  const rows = Array.isArray(j) ? (j[1] ?? []) : [];
  if (!Array.isArray(rows) || rows.length === 0) throw new Error(`World Bank returned no SP.POP.TOTL records for ${countryCode}`);
  const series = rows
    .filter((x: { value: unknown }) => x.value != null)
    .map((x: { date: string; value: number }) => ({ year: Number(x.date), value: x.value }))
    .sort((a: { year: number }, b: { year: number }) => b.year - a.year);
  if (!series.length) throw new Error(`World Bank SP.POP.TOTL all null for ${countryCode} in 2015:2024`);
  const latest = series[0];
  const oldest = series[series.length - 1];
  const windowChangePct = series.length >= 2 && oldest.value > 0
    ? Math.round(((latest.value - oldest.value) / oldest.value) * 1000) / 10
    : null;
  return {
    countryCode,
    country: rows[0]?.country?.value ?? null,
    indicator: 'SP.POP.TOTL (total population)',
    latest,
    windowChangePct,
    series,
    attribution: 'World Bank Open Data, CC BY 4.0',
  };
}

// ---------- step 3: AI ranking ----------

interface RankedIssue {
  rank: number;
  title: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  what_data_says: string;
  why_it_happens: string;
  gis_method: string;
  mitigation_playbook: string[];
  datasets: string[];
  sdg: string;
}

const SYSTEM_PROMPT = `You are the ranking engine of EARTH COMMONS ("Geography for Humanity"), an honest web-GIS platform.

STRICT RULES:
1. Every figure you output must come ONLY from the JSON context provided to you. Never invent precise numbers. If a claim has no fetched number behind it, write "qualitative" in what_data_says.
2. If a context section is a string starting with "unavailable", that source failed: reason from the remaining sections only and never guess its values.
3. GIS methods must be concrete and real (e.g. buffer analysis, Getis-Ord Gi* hotspot analysis, raster overlay, IDW interpolation, change detection, watershed delineation, network analysis, suitability modeling).
4. Datasets must be real open datasets (e.g. OpenStreetMap, Copernicus DEM GLO-30, GloFAS, WorldPop, Sentinel-2, Landsat, MODIS, GHSL, World Bank Open Data).
5. SDG must be a real SDG target number and title (e.g. "SDG 11.5: Sustainable Cities and Communities" is the goal title style; use the correct goal name for the target number you pick).
6. Output ONLY a JSON array, minified (no newlines, no indentation, no markdown, no code fences, no commentary). Keep every string terse so all 50 items fit in one response.`;

function buildUserPrompt(place: ResolvedPlace, problem: string, aiContext: Record<string, unknown>, terseRetry: boolean): string {
  return `Place (resolved by OpenStreetMap Nominatim): ${place.displayName} | lat ${place.lat}, lon ${place.lon} | country: ${place.country ?? 'unknown'} | state: ${place.state ?? 'unknown'}

Problem to solve (user's free text): ${problem}

Grounded context JSON, fetched live right now (your ONLY permitted source of figures):
${JSON.stringify(aiContext)}

TASK: Produce EXACTLY ${TARGET_ISSUES} ranked issues (rank 1 = most urgent) for solving this problem at this place, ranked by expected impact on this specific place and problem.

Each array item must be an object with EXACTLY these fields:
- "rank": integer 1..${TARGET_ISSUES}
- "title": short, specific to this place (max 10 words)
- "severity": one of "critical", "high", "medium", "low"
- "what_data_says": ONE sentence that QUOTES OR CITES the real fetched numbers from the context above (name the value and its source, e.g. "Open-Meteo shows 64.9 mm rain in 7 days"). If no fetched number applies, say "qualitative". Never invent precise numbers.
- "why_it_happens": root-cause explanation, one sentence
- "gis_method": one concrete GIS analysis method that would locate or quantify this issue (max 10 words)
- "mitigation_playbook": array of exactly 2 concrete action steps, each max 12 words
- "datasets": array of max 4 real open dataset names
- "sdg": "SDG <target number>: <goal title>" (max 12 words)

Keep every field terse: the whole array must fit in a single response. Minified JSON only, no newlines between items.
${terseRetry ? 'IMPORTANT: a previous response was cut off before all 50 items. Shorten every string further and output all 50 items minified.' : ''}
Diversify: cover immediate response, infrastructure, land-use planning, ecology, governance and data gaps, equity, and monitoring, all grounded in the context above. Output ONLY the JSON array.`;
}

function buildTopUpPrompt(
  place: ResolvedPlace,
  problem: string,
  aiContext: Record<string, unknown>,
  existingCount: number,
  missing: number,
  existingTitles: string[]
): string {
  return `Continuation task for the same place and problem.

Place: ${place.displayName} | lat ${place.lat}, lon ${place.lon} | country: ${place.country ?? 'unknown'}
Problem: ${problem}

You already produced ranks 1..${existingCount}. Produce ONLY the remaining ${missing} issues with "rank" integers ${existingCount + 1}..${TARGET_ISSUES}, continuing the same ranking (rank ${existingCount + 1} = next most urgent). Do NOT repeat or rephrase any of these existing titles:
${existingTitles.map((t) => `- ${t}`).join('\n')}

Cover NEW angles the first batch missed: root causes, governance, financing, maintenance, ecology, equity, land use, data gaps, monitoring.

Context JSON (unchanged, your ONLY permitted source of figures):
${JSON.stringify(aiContext)}

Same fields and rules as before. Minified JSON array only, terse strings.`;
}

function stripFences(text: string): string {
  return text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
}

function parseIssues(text: string): unknown[] | null {
  const t = stripFences(text);
  try {
    const j = JSON.parse(t);
    if (Array.isArray(j)) return j;
    if (j && Array.isArray((j as { issues?: unknown }).issues)) return (j as { issues: unknown[] }).issues;
  } catch { /* fall through to bracket slicing */ }
  const s = t.indexOf('[');
  const e = t.lastIndexOf(']');
  if (s >= 0 && e > s) {
    try {
      const j = JSON.parse(t.slice(s, e + 1));
      if (Array.isArray(j)) return j;
    } catch { /* not JSON */ }
  }
  const so = t.indexOf('{');
  const eo = t.lastIndexOf('}');
  if (so >= 0 && eo > so) {
    try {
      const j = JSON.parse(t.slice(so, eo + 1));
      if (j && Array.isArray((j as { issues?: unknown }).issues)) return (j as { issues: unknown[] }).issues;
    } catch { /* not JSON */ }
  }
  // recovery: model output was truncated (output-token limit). Scan for
  // balanced {...} objects and keep the complete leading items.
  const scanFrom = t.indexOf('[');
  const recovered = extractObjects(scanFrom >= 0 ? t.slice(scanFrom) : t);
  if (recovered.length) return recovered;
  return null;
}

/**
 * String-aware scan for balanced {...} objects; parses each individually so a
 * response truncated mid-item still yields every complete leading object.
 */
function extractObjects(text: string): unknown[] {
  const objs: unknown[] = [];
  let depth = 0;
  let inStr = false;
  let esc = false;
  let start = -1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') { inStr = true; continue; }
    if (ch === '{') { if (depth === 0) start = i; depth++; }
    else if (ch === '}') {
      depth--;
      if (depth === 0 && start >= 0) {
        try { objs.push(JSON.parse(text.slice(start, i + 1))); } catch { /* skip malformed object */ }
        start = -1;
      }
      if (depth < 0) depth = 0;
    }
  }
  return objs;
}

const SEVERITIES = ['critical', 'high', 'medium', 'low'] as const;

function dedupeKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** append only issues whose title is not already in the set (keeps rank 1 unique) */
function addUnique(target: RankedIssue[], incoming: RankedIssue[], seen: Set<string>) {
  for (const it of incoming) {
    const k = dedupeKey(it.title);
    if (k && seen.has(k)) continue;
    if (k) seen.add(k);
    target.push(it);
  }
}

function toStringArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  if (typeof v === 'string' && v.trim()) {
    return v.split(/\n+/).map((s) => s.trim()).filter(Boolean);
  }
  return [];
}

function normalizeIssue(raw: unknown, index: number): RankedIssue | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const title = String(r.title ?? r.name ?? '').trim();
  if (!title) return null;
  const sevRaw = String(r.severity ?? '').toLowerCase();
  const severity = (SEVERITIES as readonly string[]).includes(sevRaw)
    ? (sevRaw as RankedIssue['severity'])
    : 'medium';
  const rankNum = Number(r.rank);
  return {
    rank: Number.isFinite(rankNum) && rankNum > 0 ? Math.round(rankNum) : index + 1,
    title: title.slice(0, 160),
    severity,
    what_data_says: String(r.what_data_says ?? r.whatDataSays ?? 'qualitative').trim().slice(0, 600),
    why_it_happens: String(r.why_it_happens ?? r.whyItHappens ?? '').trim().slice(0, 600),
    gis_method: String(r.gis_method ?? r.gisMethod ?? '').trim().slice(0, 300),
    mitigation_playbook: toStringArray(r.mitigation_playbook ?? r.mitigationPlaybook).slice(0, 3),
    datasets: toStringArray(r.datasets).slice(0, 8),
    sdg: String(r.sdg ?? '').trim().slice(0, 120),
  };
}

// ---------- route ----------

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  const rl = rateLimit(`solve:${ip}`, 10, 60_000);
  if (!rl.ok) return NextResponse.json({ error: `rate limit exceeded, retry in ${rl.retryAfterSec ?? 60}s` }, { status: 429 });

  const body = (await req.json().catch(() => null)) as { place?: unknown; problem?: unknown } | null;
  const place = typeof body?.place === 'string' ? body.place.trim() : '';
  const problem = typeof body?.problem === 'string' ? body.problem.trim() : '';
  if (!place) return NextResponse.json({ error: 'place is required (string, max 120 chars)' }, { status: 400 });
  if (!problem) return NextResponse.json({ error: 'problem is required (string, max 200 chars)' }, { status: 400 });
  if (place.length > 120) return NextResponse.json({ error: 'place must be 120 characters or fewer' }, { status: 400 });
  if (problem.length > 200) return NextResponse.json({ error: 'problem must be 200 characters or fewer' }, { status: 400 });

  const cacheKey = `${place}|${problem}`.toLowerCase();
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.t < CACHE_TTL) {
    return NextResponse.json({ ...(hit.data as Record<string, unknown>), cached: true });
  }
  if (cache.size > CACHE_MAX) cache.clear();

  // Step 1: resolve the place
  let placeInfo: ResolvedPlace;
  try {
    placeInfo = await resolvePlace(place);
  } catch (e) {
    const err = e as Error & { code?: string };
    if (err.code === 'unresolved') {
      return NextResponse.json(
        { error: `Place did not resolve: OpenStreetMap Nominatim returned no match for "${place}". Try a city or region name.` },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: `Place resolution failed: ${err.message}` }, { status: 502 });
  }

  // Step 2: ground the context (parallel, each failure surfaces verbatim)
  const [weather, flood, climate, elevation, hazards, population] = await Promise.allSettled([
    weatherNow(placeInfo.lat, placeInfo.lon),
    floodOutlook(placeInfo.lat, placeInfo.lon),
    climate2031Delta(placeInfo.lat, placeInfo.lon),
    elevationAt(placeInfo.lat, placeInfo.lon),
    nearbyHazards(placeInfo.lat, placeInfo.lon, HAZARD_RADIUS_KM),
    populationContext(placeInfo.countryCode),
  ]);

  const ctxErrors: Record<string, string> = {};
  if (weather.status === 'rejected') ctxErrors.weather = (weather.reason as Error).message;
  if (flood.status === 'rejected') ctxErrors.flood = (flood.reason as Error).message;
  if (climate.status === 'rejected') ctxErrors.climate = (climate.reason as Error).message;
  if (elevation.status === 'rejected') ctxErrors.elevation = (elevation.reason as Error).message;
  if (hazards.status === 'rejected') ctxErrors.hazards = (hazards.reason as Error).message;
  if (population.status === 'rejected') ctxErrors.population = (population.reason as Error).message;

  const context = {
    weather: weather.status === 'fulfilled' ? weather.value : null,
    flood: flood.status === 'fulfilled' ? flood.value : null,
    climate: climate.status === 'fulfilled' ? climate.value : null,
    elevation: elevation.status === 'fulfilled' ? elevation.value : null,
    hazards: hazards.status === 'fulfilled' ? hazards.value : null,
    population: population.status === 'fulfilled' ? population.value : null,
    errors: ctxErrors,
  };

  // AI-facing context: failed sections become explicit "unavailable" strings
  const aiContext: Record<string, unknown> = {
    place: { name: placeInfo.name, displayName: placeInfo.displayName, lat: placeInfo.lat, lon: placeInfo.lon, country: placeInfo.country, state: placeInfo.state },
    problem,
  };
  const sections: Array<[string, unknown]> = [
    ['weather', context.weather], ['flood', context.flood], ['climate', context.climate],
    ['elevation', context.elevation], ['hazards', context.hazards], ['population', context.population],
  ];
  for (const [k, v] of sections) {
    aiContext[k] = v ?? `unavailable: ${ctxErrors[k] ?? 'source failed'}`;
  }

  // Step 3: AI ranking (server-side only, provider failover chain + z-ai fallback).
  // Main call asks for all 50; if the response is truncated at the output-token
  // limit we keep the recovered prefix and make one top-up call for the missing
  // ranks, so the final list reaches exactly 50 without fabricating anything.
  let issues: RankedIssue[] = [];
  let aiError: string | null = null;
  let model = 'unknown';
  try {
    const chain = getProviderChain();
    const stickTo: { provider: Provider | null } = { provider: null };
    const seen = new Set<string>();
    let lastError = 'AI ranking failed';
    for (let attempt = 1; attempt <= 2 && issues.length < TARGET_ISSUES; attempt++) {
      try {
        const completion = await callModelWithFailover(chain, [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: buildUserPrompt(placeInfo, problem, aiContext, attempt > 1) },
        ], [], stickTo);
        model = completion.model;
        const raw = parseIssues(completion.content);
        if (!raw || raw.length === 0) {
          throw new Error(`model returned unparseable output (${completion.content.length} chars): ${completion.content.slice(0, 160)}`);
        }
        const norm = raw.map((x, i) => normalizeIssue(x, i)).filter((x): x is RankedIssue => x !== null);
        if (norm.length < MIN_ISSUES) {
          throw new Error(`model returned ${norm.length} valid issues, minimum is ${MIN_ISSUES}`);
        }
        addUnique(issues, norm, seen);
        lastError = `${issues.length} of ${TARGET_ISSUES} issues accepted`;
      } catch (e) {
        lastError = (e as Error).message;
        console.error(`[solve] AI attempt ${attempt} failed: ${lastError}`);
      }
    }
    if (issues.length >= MIN_ISSUES && issues.length < TARGET_ISSUES) {
      try {
        const missing = TARGET_ISSUES - issues.length;
        const completion = await callModelWithFailover(chain, [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: buildTopUpPrompt(placeInfo, problem, aiContext, issues.length, missing, issues.map((x) => x.title)) },
        ], [], stickTo);
        const raw = parseIssues(completion.content);
        if (raw && raw.length) {
          const norm = raw.map((x, i) => normalizeIssue(x, i)).filter((x): x is RankedIssue => x !== null);
          addUnique(issues, norm, seen);
        }
      } catch (e) {
        console.error(`[solve] AI top-up failed: ${(e as Error).message}`);
      }
    }
    if (issues.length < MIN_ISSUES) throw new Error(lastError);
    issues.sort((a, b) => a.rank - b.rank);
    issues = issues.slice(0, TARGET_ISSUES).map((x, i) => ({ ...x, rank: i + 1 }));
  } catch (e) {
    aiError = (e as Error).message;
    issues = [];
  }

  const data = {
    place: {
      name: placeInfo.name,
      lat: placeInfo.lat,
      lon: placeInfo.lon,
      country: placeInfo.country,
      state: placeInfo.state,
      displayName: placeInfo.displayName,
    },
    context,
    issues,
    ...(aiError ? { error: `AI failed: ${aiError}` } : {}),
    modelNote: `Issues ranked by ${model} from the grounded context only; figures come from the fetched sources or are labeled qualitative. AI output can still err: verify before acting.${issues.length > 0 && issues.length < TARGET_ISSUES ? ` The model produced ${issues.length} of ${TARGET_ISSUES} requested issues after 2 attempts.` : ''}`,
    fetchedAt: Date.now(),
  };

  cache.set(cacheKey, { t: Date.now(), data });
  return NextResponse.json(data);
}
