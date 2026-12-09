// /api/intel/place: prediction-grade briefing for one clicked point.
// Composes every real source we already trust server-side, single request, cached.
// Honesty rules: every section carries its source + timestamp, failures surface verbatim.
import { NextRequest, NextResponse } from 'next/server';
import { rateLimit } from '@/lib/api-guard';
import { getSharedCache, putSharedCache } from '@/lib/source-cache';
// h3-js ships a pure-JS build (no wasm, no tracing config needed). The ES
// build has no default export, so the functions come in as named imports.
import * as h3 from 'h3-js';
import dns from 'node:dns';
import net from 'node:net';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

dns.setDefaultResultOrder('ipv4first');
net.setDefaultAutoSelectFamily(false);

const cache = new Map<string, { t: number; data: unknown }>();
const CACHE_TTL = 10 * 60 * 1000;
const CACHE_MAX = 120;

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

// ---------- per-source fetchers ----------

async function reverseGeocode(lat: number, lon: number) {
  try {
    const r = await fetchWithTimeout(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=10&accept-language=en`,
      12000,
      { headers: { 'User-Agent': 'EarthCommons/1.0 (place-intel)' } }
    );
    if (!r.ok) throw new Error(`Nominatim HTTP ${r.status}`);
    const j = await r.json();
    const a = j.address ?? {};
    return {
      display: (j.display_name as string) ?? null,
      city: a.city ?? a.town ?? a.village ?? a.municipality ?? a.county ?? null,
      state: a.state ?? null,
      country: a.country ?? null,
      countryCode: (a.country_code as string)?.toUpperCase() ?? null,
      source: 'OpenStreetMap Nominatim',
    };
  } catch (e) {
    return { display: null, city: null, state: null, country: null, countryCode: null, source: `OpenStreetMap Nominatim error: ${(e as Error).message}` };
  }
}

const WM_CODES: Record<number, string> = {
  0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Rime fog',
  51: 'Light drizzle', 53: 'Drizzle', 55: 'Dense drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain',
  66: 'Freezing rain', 67: 'Freezing rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow',
  80: 'Rain showers', 81: 'Rain showers', 82: 'Violent showers', 85: 'Snow showers', 95: 'Thunderstorm',
  96: 'Thunderstorm + hail', 99: 'Thunderstorm + hail',
};

async function weatherNow(lat: number, lon: number) {
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    '&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,pressure_msl' +
    '&hourly=precipitation,precipitation_probability,temperature_2m' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max' +
    '&forecast_days=16&timezone=auto';
  const r = await fetchWithTimeout(u, 10000);
  if (!r.ok) throw new Error(`Open-Meteo HTTP ${r.status}`);
  const j = await r.json();
  const c = j.current ?? {};
  const h = j.hourly ?? {};
  const d = j.daily ?? {};
  const next24h: { time: string; mm: number; prob: number | null }[] = [];
  if (Array.isArray(h.time)) {
    const nowIso = String(c.time ?? '');
    const idx = h.time.findIndex((t: string) => t >= nowIso);
    const start = idx < 0 ? 0 : idx;
    for (let i = start; i < Math.min(start + 24, h.time.length); i++) {
      next24h.push({ time: h.time[i], mm: h.precipitation?.[i] ?? 0, prob: h.precipitation_probability?.[i] ?? null });
    }
  }
  const days: { date: string; code: number | null; label: string | null; tMax: number | null; tMin: number | null; precipMm: number | null; precipProb: number | null }[] = [];
  if (Array.isArray(d.time)) {
    for (let i = 0; i < d.time.length; i++) {
      days.push({
        date: d.time[i],
        code: d.weather_code?.[i] ?? null,
        label: WM_CODES[d.weather_code?.[i] as number] ?? null,
        tMax: d.temperature_2m_max?.[i] ?? null,
        tMin: d.temperature_2m_min?.[i] ?? null,
        precipMm: d.precipitation_sum?.[i] ?? null,
        precipProb: d.precipitation_probability_max?.[i] ?? null,
      });
    }
  }
  const rainHours24 = next24h.reduce((s, x) => s + (x.mm || 0), 0);
  const rainDays7 = days.slice(0, 7).reduce((s, x) => s + (x.precipMm || 0), 0);
  const rainDays16 = days.reduce((s, x) => s + (x.precipMm || 0), 0);
  return {
    current: {
      time: c.time ?? null,
      tempC: c.temperature_2m ?? null,
      humidityPct: c.relative_humidity_2m ?? null,
      precipMm: c.precipitation ?? null,
      windKmh: c.wind_speed_10m ?? null,
      pressureHpa: c.pressure_msl ?? null,
      label: WM_CODES[c.weather_code as number] ?? null,
    },
    next24h, days, rainHours24, rainDays7, rainDays16,
    timezone: j.timezone ?? null,
    attribution: 'Open-Meteo (ECMWF/GFS blend), CC BY 4.0',
  };
}

// Mini keyless ensemble: 3 Open-Meteo models, daily precipitation, spread + agreement.
async function rainEnsembleMini(lat: number, lon: number) {
  const models = [
    { id: 'ecmwf_ifs025', label: 'ECMWF IFS 0.25' },
    { id: 'gfs_seamless', label: 'NOAA GFS' },
    { id: 'icon_seamless', label: 'DWD ICON' },
  ];
  const results = await Promise.allSettled(
    models.map((m) =>
      fetchWithTimeout(
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=precipitation_sum&forecast_days=16&timezone=auto&models=${m.id}`,
        10000
      ).then(async (r) => {
        if (!r.ok) throw new Error(`Open-Meteo ${m.id} HTTP ${r.status}`);
        return (await r.json()) as { daily?: { time?: string[]; precipitation_sum?: (number | null)[] } };
      })
    )
  );
  const times: string[] | null = results[0].status === 'fulfilled' ? (results[0].value.daily?.time ?? null) : null;
  if (!times) {
    return { models: [], meanDaily: [], note: 'Ensemble unavailable: ' + results.map((r) => (r.status === 'rejected' ? (r.reason as Error).message : 'ok')).join(' | '), attribution: 'Open-Meteo multi-model, CC BY 4.0' };
  }
  const series = results.map((r) => (r.status === 'fulfilled' ? (r.value.daily?.precipitation_sum ?? null) : null));
  const meanDaily = times.map((date, i) => {
    const vals = series.map((s) => (s && s[i] != null ? (s[i] as number) : null)).filter((v): v is number => v != null);
    if (!vals.length) return { date, meanMm: null, spreadMm: null, agree: null as string | null };
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const spread = Math.max(...vals) - Math.min(...vals);
    const agree = vals.length >= 3 ? (spread <= 2 ? 'high' : spread <= 8 ? 'medium' : 'low') : vals.length === 2 ? (spread <= 4 ? 'medium' : 'low') : 'low';
    return { date, meanMm: Math.round(mean * 10) / 10, spreadMm: Math.round(spread * 10) / 10, agree };
  });
  const okModels = models.filter((_, i) => series[i]);
  return {
    models: okModels.map((m) => ({ id: m.id, label: m.label })),
    meanDaily,
    note: `${okModels.length}/3 models responded. Wet-day agreement: high = spread <= 2 mm across models, medium <= 8 mm, low otherwise. Full 6-model ensemble (with keyed providers) in Earth Futures.`,
    attribution: 'Open-Meteo multi-model, CC BY 4.0',
  };
}

async function floodOutlook(lat: number, lon: number) {
  const u = `https://flood-api.open-meteo.com/v1/flood?latitude=${lat}&longitude=${lon}&daily=river_discharge,river_discharge_mean,river_discharge_max,river_discharge_min&forecast_days=30`;
  const r = await fetchWithTimeout(u, 10000);
  if (!r.ok) throw new Error(`GloFAS HTTP ${r.status}`);
  const j = await r.json();
  const d = j.daily ?? {};
  if (!Array.isArray(d.time) || d.river_discharge == null || d.river_discharge.every((v: unknown) => v == null)) {
    return { available: false as const, note: 'No GloFAS river reach covers this point (open sea, area without modeled river, or upstream gap).', attribution: 'GloFAS via Open-Meteo Flood API (ECMWF Copernicus), CC BY 4.0' };
  }
  const days: { date: string; discharge: number | null; histMean: number | null }[] = d.time.map((t: string, i: number) => ({
    date: t,
    discharge: d.river_discharge?.[i] ?? null,
    histMean: d.river_discharge_mean?.[i] ?? null,
  }));
  const next5 = days.slice(0, 5);
  const maxDischarge = Math.max(...next5.map((x) => x.discharge ?? 0));
  const meanOfMeans = (() => {
    const vals = next5.map((x) => x.histMean).filter((v): v is number => v != null);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  })();
  let risk = 'normal';
  let sentence = 'River discharge in the next 5 days is at or below the historical seasonal mean.';
  if (meanOfMeans != null && maxDischarge > 0) {
    const ratio = maxDischarge / meanOfMeans;
    if (ratio >= 2.5) { risk = 'high'; sentence = `GloFAS shows peak discharge ${ratio.toFixed(1)}x the historical seasonal mean within 5 days: elevated flood signal.`; }
    else if (ratio >= 1.5) { risk = 'elevated'; sentence = `GloFAS shows peak discharge ${ratio.toFixed(1)}x the historical seasonal mean within 5 days: worth watching.`; }
    else if (ratio >= 1.15) { risk = 'above average'; sentence = `GloFAS shows discharge ${ratio.toFixed(1)}x the seasonal mean within 5 days: slightly above normal.`; }
  }
  const flagged = days.filter((x) => x.histMean != null && x.discharge != null && x.histMean > 0 && x.discharge > 1.3 * x.histMean).map((x) => x.date);
  return { available: true as const, days, risk, sentence, flaggedDays: flagged, maxDischarge5d: maxDischarge, histMean5d: meanOfMeans, attribution: 'GloFAS via Open-Meteo Flood API (ECMWF Copernicus), CC BY 4.0' };
}

async function climateHistory(lat: number, lon: number) {
  const u = `https://climate-api.open-meteo.com/v1/climate?latitude=${lat}&longitude=${lon}` +
    '&start_date=1950-01-01&end_date=2050-12-31&models=MRI_AGCM3_2_S&daily=temperature_2m_mean,precipitation_sum';
  const r = await fetchWithTimeout(u, 12000);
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
  const p2041 = bucket('2041-01-01', '2050-12-31');
  const proj = [
    p2031 && baseline ? { period: '2031-2040', dTempC: Math.round((p2031.tempC - baseline.tempC) * 10) / 10, dPrecipPct: Math.round(((p2031.precipMm - baseline.precipMm) / Math.max(baseline.precipMm, 1)) * 1000) / 10 } : null,
    p2041 && baseline ? { period: '2041-2050', dTempC: Math.round((p2041.tempC - baseline.tempC) * 10) / 10, dPrecipPct: Math.round(((p2041.precipMm - baseline.precipMm) / Math.max(baseline.precipMm, 1)) * 1000) / 10 } : null,
  ].filter(Boolean);
  return {
    baseline,
    projections: proj,
    modelNote: 'CMIP6 MRI-AGCM3-2-S daily model, 1991-2020 baseline vs mid-century windows, via Open-Meteo Climate API. Single-model downscaling: directional signal, not a local forecast.',
    attribution: 'CMIP6 via Open-Meteo Climate API, CC BY 4.0',
  };
}

async function elevationAt(lat: number, lon: number) {
  const r = await fetchWithTimeout(`https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lon}`, 10000);
  if (!r.ok) throw new Error(`Elevation HTTP ${r.status}`);
  const j = await r.json();
  const e = j.elevation?.[0];
  if (e == null) throw new Error('Elevation null at this point');
  return { elevationM: e, method: 'Copernicus DEM GLO-30 (Open-Meteo elevation endpoint, nearest 30 m cell)', attribution: 'Copernicus DEM GLO-30, ESA, public use', voidNote: e < -999 ? 'ocean/void' : null };
}

interface HazardLite { id: string; kind: string; title: string; place?: string | null; lat: number; lon: number; distanceKm: number; magnitude?: number | null; alertLevel?: string | null; time?: string | null; url?: string | null }

async function nearbyHazards(lat: number, lon: number, radiusKm: number) {
  const out: { quakes: HazardLite[]; gdacs: HazardLite[]; errors: string[] } = { quakes: [], gdacs: [], errors: [] };
  const jobs = await Promise.allSettled([
    fetchWithTimeout('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson', 9000).then((r) => r.json()),
    ...(['VO', 'TC', 'FL', 'WF', 'DR'] as const).map((k) =>
      fetchWithTimeout(`https://www.gdacs.org/gdacsapi/api/events/geteventlist/MAP?eventtype=${k}`, 9000).then((r) => r.json())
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

// Global mirrors serve the whole planet. Regional mirrors (osm.ch, osm.jp)
// serve country extracts ONLY: a Swiss-mirror answer for a London query is a
// legitimate 200 with zero elements, so regional mirrors must never win a
// race for a point outside their region (this exact bug shipped once: the
// census claimed central London was empty because osm.ch won the race).
// 2026-12-10: maps.mail.ru added to the race. The three long-standing mirrors
// were simultaneously down since 2026-12-08 (HTTP 200 XML error doc with the
// open64 socket runtime error); the mail.ru mirror was probed live worldwide
// (Rotterdam facilities 148 elements, Berlin Hbf detail probe, Karachi 76
// hospitals / 22 malls / 2 stadiums with real names) and answers real JSON.
// It does 504 at its nginx proxy on heavy scans (building:levels 1 km+), so
// queries stay light; the race, L1/L2 caches and per-IP limits absorb bursts.
const OVERPASS_GLOBAL = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass-api.de/api/interpreter'];
const OVERPASS_REGIONS: { ep: string; latN: number; latS: number; lonW: number; lonE: number }[] = [
 { ep: 'https://overpass.osm.ch/api/interpreter', latS: 45.7, latN: 48.0, lonW: 5.8, lonE: 10.6 },
 { ep: 'https://overpass.osm.jp/api/interpreter', latS: 23.0, latN: 46.5, lonW: 121.0, lonE: 147.0 },
];

function regionEndpointFor(lat: number, lon: number): string | null {
 for (const r of OVERPASS_REGIONS) {
  if (lat >= r.latS && lat <= r.latN && lon >= r.lonW && lon <= r.lonE) return r.ep;
 }
 return null;
}

/** Race the given Overpass mirrors with staggered starts; first healthy JSON wins. */
async function raceOverpass(q: string, endpoints: string[]): Promise<{ ep: string; elements: unknown[]; remark?: string; loserErrors: string[] }> {
 const attempts = endpoints.map(async (ep, i) => {
  if (i > 0) await new Promise((res) => setTimeout(res, i * 400));
  // 22 s: the healthy mail.ru mirror measured ~14 s for the 10 km facility
  // census on 2026-12-10; the old 15 s cap aborted it mid-flight and the race
  // reported failure while the answer was seconds away. Queries declare
  // [timeout:25] upstream, so 22 s stays under the server's own budget.
  const r = await fetchWithTimeout(ep, 22000, {
   method: 'POST',
   // Overpass mirrors rate-limit requests without a meaningful User-Agent
   // (their 429 body says so verbatim) and ask to be contactable. Server
   // fetch defaults ("undici"/empty) were getting 429s all day while the
   // same queries through a browser UA succeeded; identified 2026-12-08.
   headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'EarthCommons/1.0 (place-intel; https://earth-commons-ruby.vercel.app; contact: muhammadwhizz@gmail.com)' },
   body: 'data=' + encodeURIComponent(q),
  });
  if (!r.ok) throw new Error(`${ep} HTTP ${r.status}`);
  // Overpass error documents (mirror backend outages, QL errors) come back as
  // XML even when out:json was requested; parsing that as JSON throws a
  // confusing "Unexpected token '<'" wrapper that hides the real cause. Pull
  // the verbatim runtime error line out of the XML body and surface it.
  const raw = await r.text();
  let j: { elements?: unknown[]; remark?: string };
  try {
    j = JSON.parse(raw) as { elements?: unknown[]; remark?: string };
  } catch {
    const m = raw.match(/runtime error[^<]*/);
    throw new Error(m ? `${ep}: ${m[0].trim()}` : `${ep}: non-JSON response (HTTP ${r.status})`);
  }
  return { ep, elements: (j.elements ?? []) as unknown[], remark: (j.remark as string) ?? undefined };
 });
 const epErrors: string[] = [];
 const guarded = attempts.map((p) => p.catch((e) => { epErrors.push((e as Error).message); return null; }));
 for (const g of guarded) {
  const v = await g;
  if (v) return { ...v, loserErrors: epErrors };
 }
 throw new Error(epErrors.length ? epErrors.join(' | ') : 'all Overpass endpoints unreachable');
}

/** Race global mirrors first, then the point's regional mirror if one covers it. */
async function raceOverpassForPoint(q: string, lat: number, lon: number): Promise<{ ep: string; elements: unknown[]; remark?: string; loserErrors: string[] }> {
 try {
  return await raceOverpass(q, OVERPASS_GLOBAL);
 } catch (globalErr) {
  const regional = regionEndpointFor(lat, lon);
  if (!regional) throw globalErr;
  return await raceOverpass(q, [regional]);
 }
}

interface OsmFeatureRow {
 group: string
 kind: string
 name: string
 distanceKm: number
 lat: number
 lon: number
}

interface OsmFeaturesResult {
 radiusKm: number
 counts: Record<string, number>
 groups: Record<string, OsmFeatureRow[]>
 total: number
 truncated: boolean
 source: string
 error?: string
 softNote?: string
}

/**
 * General "what is mapped here" census: one small-radius Overpass query over
 * the feature keys that actually serve the industry verticals (amenities,
 * tourism, historic, infrastructure, power, rail stops, airfields, buildings).
 * Radius is deliberately small (1 km) so city-center queries stay cheap; the
 * cap is honest (truncated flag) rather than silently cut.
 */
async function osmFeaturesContext(lat: number, lon: number): Promise<OsmFeaturesResult> {
 const radiusKm = 1;
 const d = radiusKm / 111;
 const bbox = `${(lat - d).toFixed(5)},${(lon - d).toFixed(5)},${(lat + d).toFixed(5)},${(lon + d).toFixed(5)}`;
 // Two deliberately light queries instead of one heavy one: free Overpass
 // mirrors reject big buildings-in-bbox scans with busy timeouts, so the
 // building count comes from `out count` (aggregated server-side, near-free)
 // and the named-feature census stays nodes-only.
 const nodeQ =
  `[out:json][timeout:25];(` +
  `node["amenity"](${bbox});` +
  `node["tourism"](${bbox});` +
  `node["historic"](${bbox});` +
  `node["man_made"~"^(mast|communications_tower|water_tower|storage_tank|petroleum_well|monitoring_station|pipeline)$"](${bbox});` +
  `node["power"~"^(plant|substation|generator|tower|pole)$"](${bbox});` +
  `node["railway"~"^(station|halt|tram_stop)$"](${bbox});` +
  `node["aeroway"~"^(aerodrome|helipad|airport)$"](${bbox});` +
  `);out center 250;`;
 const buildingQ = `[out:json][timeout:25];way["building"](${bbox});out count;`;
 try {
  const [nodes, buildings] = await Promise.all([
   raceOverpassForPoint(nodeQ, lat, lon),
   raceOverpassForPoint(buildingQ, lat, lon).catch((e: Error) => ({ ep: 'overpass', elements: [] as unknown[], remark: e.message })),
  ]);
  const GROUPS: Record<string, string[]> = {
   amenity: ['amenity'],
   tourism: ['tourism'],
   historic: ['historic'],
   manMade: ['man_made'],
   power: ['power'],
   railStops: ['railway'],
   airfields: ['aeroway'],
  };
  const counts: Record<string, number> = { amenity: 0, tourism: 0, historic: 0, manMade: 0, power: 0, railStops: 0, airfields: 0, buildings: 0 };
  const groups: Record<string, OsmFeatureRow[]> = { amenity: [], tourism: [], historic: [], manMade: [], power: [], railStops: [], airfields: [], buildings: [] };
  let total = 0;
  let truncated = false;
  if (nodes.remark && nodes.elements.length === 0) throw new Error(String(nodes.remark).replace('runtime error: ', ''));
  for (const raw of nodes.elements) {
   const el = raw as { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };
   const tags = el.tags ?? {};
   let group: string | null = null;
   let kind = '';
   for (const [g, keys] of Object.entries(GROUPS)) {
    for (const k of keys) {
     if (tags[k] != null) { group = g; kind = tags[k]; break; }
    }
    if (group) break;
   }
   if (!group) continue;
   const la = el.lat ?? el.center?.lat;
   const lo = el.lon ?? el.center?.lon;
   if (typeof la !== 'number' || typeof lo !== 'number') continue;
   total += 1;
   counts[group] += 1;
   if (groups[group].length < 6) {
    groups[group].push({
     group,
     kind,
     name: tags['name:en'] ?? tags.name ?? '',
     distanceKm: Math.round(haversineKm(lat, lon, la, lo) * 100) / 100,
     lat: la, lon: lo,
    });
   }
  }
  if (nodes.elements.length >= 250) truncated = true;
  // building count element: { type: 'count', tags: { ways: N, nodes: N, ... } }
  const cntEl = buildings.elements.find((raw) => (raw as { type?: string }).type === 'count') as { tags?: Record<string, string> } | undefined;
  counts.buildings = cntEl?.tags?.ways ? Number(cntEl.tags.ways) : 0;
  if (counts.buildings > 0) total += counts.buildings;
  const softNote = total === 0 && nodes.loserErrors.length > 0
   ? `The winning mirror answered empty but ${nodes.loserErrors.length} other mirror(s) failed this run, so the empty result is not fully corroborated: ${nodes.loserErrors.join(' | ')}`
   : undefined;
  return { radiusKm, counts, groups, total, truncated, source: nodes.ep, softNote };
 } catch (e) {
  console.error('[osmFeatures] failed:', (e as Error).message);
  // Honest verbatim failure: the panel renders the error line, other sections unaffected.
  return { radiusKm, counts: {}, groups: {}, total: 0, truncated: false, source: 'overpass', error: (e as Error).message };
 }
}

async function volcanoContext(lat: number, lon: number, radiusKm = 50) {
  // OSM Overpass: real volcano nodes near the point (natural=volcano). GDACS VO alerts come via nearbyHazards.
  const d = radiusKm / 111;
  const q = `[out:json][timeout:20];(node["natural"="volcano"](${(lat - d).toFixed(4)},${(lon - d).toFixed(4)},${(lat + d).toFixed(4)},${(lon + d).toFixed(4)});way["natural"="volcano"](${(lat - d).toFixed(4)},${(lon - d).toFixed(4)},${(lat + d).toFixed(4)},${(lon + d).toFixed(4)}););out center;`;
  // Point-aware mirror race (global mirrors first, regional only when the
  // point sits inside their extract) with staggered starts so parallel
  // identical queries do not trip mirror rate limits (429 / 406).
  const { ep: winnerEp, elements: volcanoElements } = await raceOverpassForPoint(q, lat, lon);
  const items = (volcanoElements as { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }[]).map((el) => {
      const la = el.lat ?? el.center?.lat; const lo = el.lon ?? el.center?.lon;
      return {
        name: el.tags?.['name:en'] ?? el.tags?.name ?? 'Unnamed volcano',
        lat: la, lon: lo,
        elevationM: el.tags?.ele ? Number(el.tags.ele) : null,
        distanceKm: typeof la === 'number' && typeof lo === 'number' ? Math.round(haversineKm(lat, lon, la, lo)) : null,
        wikidata: el.tags?.wikidata ?? null,
        note: el.tags?.['volcano:status'] ?? null,
      };
    }).filter((v: { distanceKm: number | null }) => v.distanceKm != null);
  return {
    found: items.length > 0,
    volcanoes: items,
    source: winnerEp,
    predictabilityNote: 'Volcano eruption timing cannot be reliably predicted by anyone, including USGS and Smithsonian GVP. What exists: continuous monitoring (seismicity, deformation, gas), alert levels, and short-term unrest warnings. Check the Smithsonian GVP and the local observatory for the authoritative alert status of any volcano listed here.',
    sources: ['OpenStreetMap via Overpass API (ODbL)', 'GDACS VO alerts (nearby hazards section)', 'Smithsonian GVP: volcano.si.edu (reference)'],
  };
}

async function localNews(placeName: string | null) {
  if (!placeName) return { items: [], window: null, error: null, attribution: 'GDELT 2.0 DOC API' };
  const base = 'https://api.gdeltproject.org/api/v2/doc/doc?query=';
  const q = encodeURIComponent(`"${placeName}" sourcelang:english`);
  // Freshness windows run in PARALLEL (3 requests once per panel, 10-min cache):
  // freshest window with items wins. Serial rungs used to add up to ~30 s when
  // GDELT is slow, stalling the whole panel behind it.
  const windows = [
    { ts: 'timespan=24h', label: '24h' },
    { ts: 'timespan=72h', label: '72h' },
    { ts: 'timespan=7d', label: '7d' },
  ];
  const results = await Promise.allSettled(
    windows.map((w) =>
      fetchWithTimeout(`${base}${q}&mode=ArtList&maxrecords=12&format=json&sort=DateDesc&${w.ts}`, 15000).then(async (r) => {
        if (r.status === 429) throw new Error('GDELT HTTP 429 (IP throttle, try again shortly)');
        if (!r.ok) throw new Error(`GDELT HTTP ${r.status}`);
        const j = await r.json();
        return (j.articles ?? []).map((a: { title: string; url: string; domain?: string; sourcecountry?: string; seendate?: string }) => ({
          title: a.title, url: a.url, domain: a.domain, sourceCountry: a.sourcecountry, date: a.seendate,
        }));
      })
    )
  );
  let items: { title: string; url: string; domain?: string; sourceCountry?: string; date?: string }[] = [];
  let usedWindow = '';
  const errs: string[] = [];
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    if (r.status === 'fulfilled') {
      if (r.value.length && !items.length) { items = r.value; usedWindow = windows[i].label; }
    } else {
      errs.push(`${windows[i].label}: ${(r.reason as Error).message}`);
    }
  }
  const error = errs.length && !items.length ? errs.join(' | ') : errs.length ? `fallback windows failed: ${errs.join(' | ')}` : null;
  return { items, window: usedWindow || null, error, attribution: `GDELT 2.0 DOC API, CC BY 4.0 (place: ${placeName})` };
}

// ---------- UK street-crime census (data.police.uk, keyless) ----------

interface CrimeHotspot {
  cell: string;
  lat: number;
  lon: number;
  count: number;
  sharePct: number;
  sampleStreet: string | null;
}

interface CrimeResult {
  available: boolean;
  reason?: string;
  monthsUsed: string[];
  unpublishedMonths: string[];
  total: number;
  perMonth: { month: string; count: number }[];
  trendPct: number | null;
  categories: { category: string; label: string; count: number }[];
  topStreets: { street: string; count: number }[];
  hotspots: CrimeHotspot[];
  hexResolution: number;
  hexAreaKm2: number;
  coverageNote: string;
  source: string;
  error?: string;
}

// Official category labels from https://data.police.uk/api/crime-categories
// (fetched once at build of this map; slugs are stable, unknown slugs fall back to the raw slug).
const UK_CRIME_LABELS: Record<string, string> = {
  'all-crime': 'All crime',
  'anti-social-behaviour': 'Anti-social behaviour',
  'bicycle-theft': 'Bicycle theft',
  burglary: 'Burglary',
  'criminal-damage-arson': 'Criminal damage and arson',
  drugs: 'Drugs',
  'other-theft': 'Other theft',
  'possession-of-weapons': 'Possession of weapons',
  'public-order': 'Public order',
  robbery: 'Robbery',
  shoplifting: 'Shoplifting',
  'theft-from-the-person': 'Theft from the person',
  'vehicle-crime': 'Vehicle crime',
  'violence-and-sexual-offences': 'Violence and sexual offences',
  'violent-crime': 'Violent crime',
  'other-crime': 'Other crime',
};

function ukMonth(offsetBack: number): string {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - offsetBack);
  return d.toISOString().slice(0, 7);
}

/**
 * Street-level crime census near the point from data.police.uk (keyless, real,
 * official UK data). The street API answers "all crime within 1 mile of lat/lon"
 * per month. Publication lags, so the latest month is found by walking back
 * from the previous calendar month until a month returns records (max 4 steps),
 * and the walked month is reported, never assumed. Aggregates only: totals,
 * per-month trend, category breakdown, top streets, and an H3 res-9 hex-bin
 * hotspot ranking (each bin ~0.105 km2) with honest shares. Coverage gate:
 * data.police.uk serves England and Wales forces only, so the section only
 * fetches for GB reverse-geocoded points and states that boundary verbatim.
 */
async function crimeContext(lat: number, lon: number, countryCode: string | null): Promise<CrimeResult> {
  const coverageNote = 'Coverage: England and Wales police forces reporting to data.police.uk. Scotland and Northern Ireland run separate systems and are not included. Street data is snapshotted monthly, points are approximate (anonymisation, not exact addresses). This is an open-data census, not an official crime statistic product.';
  if (countryCode !== 'GB') {
    return {
      available: false,
      reason: 'UK-only source (data.police.uk): street-crime census runs for points in the United Kingdom only. This point reverse-geocoded outside UK coverage.',
      monthsUsed: [], unpublishedMonths: [], total: 0, perMonth: [], trendPct: null,
      categories: [], topStreets: [], hotspots: [], hexResolution: 0, hexAreaKm2: 0,
      coverageNote, source: 'data.police.uk',
    };
  }
  try {
    // data.police.uk semantics (verified live): months outside the published
    // range answer HTTP 404, published months answer 200 (possibly empty in
    // low-crime areas). So 404 means "walk further back", never an abort.
    // Politeness: the API rate limits per client IP (observed live from
    // Vercel egress: three sequential requests fine, the fourth 429 within a
    // burst), and Vercel egress IPs are shared across tenants, so every month
    // fetch is sequential with 1200 ms spacing and one 429 retry after 3 s
    // backoff; the walk's winning response is REUSED for the window instead
    // of refetched. Worst case census = 6 requests over ~7 s, L1/L2 cached 10 min.
    const sleep = (ms: number) => new Promise<void>((res) => setTimeout(res, ms));
    const fetchMonthPolite = async (m: string): Promise<UkCrimeRecord[]> => {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (attempt > 0) await sleep(3000);
        const r = await fetchWithTimeout(`https://data.police.uk/api/crimes-street/all-crime?lat=${lat}&lng=${lon}&date=${m}`, 20000);
        if (r.status === 404) return []; // outside the published range, honest zero
        if (r.status === 429) continue; // one polite retry after backoff
        if (!r.ok) throw new Error(`data.police.uk HTTP ${r.status} for ${m}`);
        return (await r.json()) as UkCrimeRecord[];
      }
      throw new Error(`data.police.uk HTTP 429 for ${m} after one backoff retry`);
    };
    // Walk back from the previous calendar month to the latest published month,
    // keeping the winning month's records for the window.
    let latest: string | null = null;
    let latestRecords: UkCrimeRecord[] = [];
    const unpublished: string[] = [];
    for (let i = 1; i <= 4; i++) {
      const m = ukMonth(i);
      const records = await fetchMonthPolite(m);
      if (records.length > 0) { latest = m; latestRecords = records; break; }
      unpublished.push(m);
      await sleep(1200);
    }
    if (!latest) throw new Error(`no published crime month found in the last 4 candidate months${unpublished.length ? ` (tried: ${unpublished.join(', ')})` : ''}`);
    // 3-month window ending at the latest published month: the walk already
    // returned the latest month's records, fetch only the two older months.
    const monthsData: { month: string; records: UkCrimeRecord[] }[] = [
      { month: latest, records: latestRecords },
    ];
    for (let k = 1; k <= 2; k++) {
      const m = ukMonthFor(latest, k);
      await sleep(1200);
      monthsData.push({ month: m, records: await fetchMonthPolite(m) });
    }
    const recs = monthsData.flatMap((md) => md.records.map((rec) => ({ ...rec, _month: md.month })));
    const perMonth = monthsData.map((md) => ({ month: md.month, count: md.records.length }));
    // Report every month we probed that returned no records: the walk months
    // outside the published range AND window months that answered empty.
    const unpublishedMonths = [...new Set([...unpublished, ...perMonth.filter((p) => p.count === 0).map((p) => p.month)])];
    const total = recs.length;
    const catCount = new Map<string, number>();
    const streetCount = new Map<string, number>();
    const binCount = new Map<string, { count: number; sampleStreet: string | null }>();
    for (const rec of recs) {
      catCount.set(rec.category, (catCount.get(rec.category) ?? 0) + 1);
      const st = rec.location?.street?.name;
      if (st) streetCount.set(st, (streetCount.get(st) ?? 0) + 1);
      const la = parseFloat(rec.location?.latitude ?? '');
      const lo = parseFloat(rec.location?.longitude ?? '');
      if (Number.isFinite(la) && Number.isFinite(lo)) {
        const cell = h3.latLngToCell(la, lo, 9);
        const b = binCount.get(cell);
        binCount.set(cell, { count: (b?.count ?? 0) + 1, sampleStreet: b?.sampleStreet ?? (st || null) });
      }
    }
    const categories = [...catCount.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([category, count]) => ({ category, label: UK_CRIME_LABELS[category] ?? category, count }));
    const topStreets = [...streetCount.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([street, count]) => ({ street, count }));
    const hotspots: CrimeHotspot[] = [...binCount.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 5)
      .map(([cell, b]) => {
        const [cla, clo] = h3.cellToLatLng(cell);
        return {
          cell,
          lat: Math.round(cla * 10000) / 10000,
          lon: Math.round(clo * 10000) / 10000,
          count: b.count,
          sharePct: total > 0 ? Math.round((b.count / total) * 1000) / 10 : 0,
          sampleStreet: b.sampleStreet,
        };
      });
    const first = perMonth[perMonth.length - 1]?.count ?? 0;
    const last = perMonth[0]?.count ?? 0;
    const trendPct = first > 0 ? Math.round(((last - first) / first) * 100) : null;
    return {
      available: true,
      monthsUsed: monthsData.map((md) => md.month),
      unpublishedMonths,
      total,
      perMonth,
      trendPct,
      categories,
      topStreets,
      hotspots,
      hexResolution: 9,
      hexAreaKm2: Math.round(h3.getHexagonAreaAvg(9, 'km2') * 1000) / 1000,
      coverageNote,
      source: 'data.police.uk street-level crimes API (keyless)',
    };
  } catch (e) {
    console.error('[crimeCensus] failed:', (e as Error).message);
    return {
      available: false,
      reason: (e as Error).message,
      monthsUsed: [], unpublishedMonths: [], total: 0, perMonth: [], trendPct: null,
      categories: [], topStreets: [], hotspots: [], hexResolution: 0, hexAreaKm2: 0,
      coverageNote, source: 'data.police.uk',
      error: (e as Error).message,
    };
  }
}

interface UkCrimeRecord {
  category: string;
  month: string;
  location: {
    latitude: string;
    longitude: string;
    street: { id: number; name: string };
  };
  outcome_status: { category: string; date: string } | null;
}

// month string 'YYYY-MM' plus offsetBack months, computed on the UTC calendar
function ukMonthFor(month: string, offsetBack: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 - offsetBack, 1));
  return d.toISOString().slice(0, 7);
}

// ---------- logistics & freight context (Overpass census + Open-Meteo marine/ops, keyless) ----------

interface LogisticsRow {
  group: string;
  kind: string;
  name: string;
  distanceKm: number;
  lat: number;
  lon: number;
}

interface LogisticsInfra {
  radiusKm: number;
  counts: Record<string, number>;
  groups: Record<string, LogisticsRow[]>;
  total: number;
  truncated: boolean;
  source: string;
  error?: string;
}

interface LogisticsMarine {
  available: boolean;
  reason?: string;
  current: { time?: string | null; waveHeightM: number | null; wavePeriodS: number | null; seaSurfaceTempC: number | null };
  daily: { date: string; waveHeightMaxM: number | null }[];
  opsNote: string | null;
  attribution: string;
}

interface LogisticsOpsWeather {
  available: boolean;
  reason?: string;
  current: { windKmh: number | null; gustsKmh: number | null; precipMm: number | null };
  days: { date: string; gustsMaxKmh: number | null; precipMm: number | null }[];
  opsNote: string | null;
  attribution: string;
}

interface LogisticsResult {
  infra: LogisticsInfra;
  marine: LogisticsMarine | null;
  opsWeather: LogisticsOpsWeather | null;
  coverageNote: string;
  sources: string[];
}

/**
 * Supply-chain and logistics context for one point, all keyless, three
 * independent sub-sources whose failures surface verbatim and never abort
 * each other:
 * 1. infrastructure census (Overpass, OSM ODbL): warehouses, port land,
 *    ferry terminals, freight rail yards and aerodromes within 15 km. The
 *    radius is deliberately wider than the general 1 km census because
 *    logistics facilities sit on the urban periphery; the element cap is an
 *    honest truncation flag, counts are a floor when it fires.
 * 2. marine conditions (Open-Meteo Marine API): real wave height, period and
 *    sea surface temperature for coastal points; inland points answer 200
 *    with nulls, which is reported as "no marine grid coverage", never zero.
 * 3. operations weather (Open-Meteo forecast): current wind + gusts and the
 *    7-day gust/precipitation maximums that road, crane and loading
 *    operations watch. Threshold notes are labeled heuristics, not official
 *    warnings.
 * No proprietary AIS, fleet or telematics feeds are claimed anywhere.
 */
async function logisticsContext(lat: number, lon: number): Promise<LogisticsResult> {
  const coverageNote =
    'Logistics context from open data: infrastructure counts come from OpenStreetMap via Overpass (ODbL) and only include what is actually mapped, so zero means zero mapped features here, not zero reality. Marine and wind numbers are open model data (Open-Meteo), threshold notes are generic screening heuristics, not port authority or official transport warnings. No proprietary AIS, fleet or telematics feeds. Routing and optimization engines (Valhalla, VROOM, OR-Tools) are the listed free next stack.';
  const sources = ['OpenStreetMap via Overpass API (ODbL)', 'Open-Meteo Marine API (CC BY 4.0)', 'Open-Meteo forecast (CC BY 4.0)'];

  const infra = await (async (): Promise<LogisticsInfra> => {
    const radiusKm = 15;
    const d = radiusKm / 111;
    const bbox = `${(lat - d).toFixed(4)},${(lon - d).toFixed(4)},${(lat + d).toFixed(4)},${(lon + d).toFixed(4)}`;
    const q =
      `[out:json][timeout:25];(` +
      `node["building"="warehouse"](${bbox});way["building"="warehouse"](${bbox});` +
      `node["industrial"="warehouse"](${bbox});way["industrial"="warehouse"](${bbox});` +
      `node["man_made"="warehouse"](${bbox});way["man_made"="warehouse"](${bbox});` +
      `node["landuse"="port"](${bbox});way["landuse"="port"](${bbox});` +
      `node["industrial"="port"](${bbox});way["industrial"="port"](${bbox});` +
      `node["amenity"="ferry_terminal"](${bbox});way["amenity"="ferry_terminal"](${bbox});` +
      `node["railway"="yard"](${bbox});way["railway"="yard"](${bbox});` +
      `node["aeroway"="aerodrome"](${bbox});way["aeroway"="aerodrome"](${bbox});` +
      `);out center 300;`;
    const GROUPS: Record<string, string[]> = {
      warehouses: ['warehouse'],
      ports: ['port'],
      ferryTerminals: ['ferry_terminal'],
      railYards: ['yard'],
      airfields: ['aerodrome'],
    };
    try {
      const { ep, elements, remark } = await raceOverpassForPoint(q, lat, lon);
      // Overpass answers HTTP 200 with an empty element list and a remark on
      // runtime errors (busy, timeout): that is a FAILURE, not an honest zero.
      // Same guard as the general census, surfaced verbatim.
      if (remark && elements.length === 0) {
        throw new Error(String(remark).replace('runtime error: ', ''));
      }
      const counts: Record<string, number> = { warehouses: 0, ports: 0, ferryTerminals: 0, railYards: 0, airfields: 0 };
      const groups: Record<string, LogisticsRow[]> = { warehouses: [], ports: [], ferryTerminals: [], railYards: [], airfields: [] };
      let total = 0;
      let truncated = false;
      if (elements.length >= 300) truncated = true;
      for (const raw of elements) {
        const el = raw as { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };
        const tags = el.tags ?? {};
        const kind = tags.building ?? tags.industrial ?? tags.man_made ?? tags.landuse ?? tags.amenity ?? tags.railway ?? tags.aeroway ?? '';
        let group: string | null = null;
        for (const [g, kinds] of Object.entries(GROUPS)) {
          if (kinds.includes(kind)) { group = g; break; }
        }
        if (!group) continue;
        const la = el.lat ?? el.center?.lat;
        const lo = el.lon ?? el.center?.lon;
        if (typeof la !== 'number' || typeof lo !== 'number') continue;
        total += 1;
        counts[group] += 1;
        const name = tags['name:en'] ?? tags.name ?? '';
        if (name && groups[group].length < 8) {
          groups[group].push({
            group,
            kind,
            name,
            distanceKm: Math.round(haversineKm(lat, lon, la, lo) * 100) / 100,
            lat: la,
            lon: lo,
          });
        }
      }
      return { radiusKm, counts, groups, total, truncated, source: ep };
    } catch (e) {
      console.error('[logisticsInfra] failed:', (e as Error).message);
      return { radiusKm: 15, counts: {}, groups: {}, total: 0, truncated: false, source: 'overpass', error: (e as Error).message };
    }
  })();

  const marine = await (async (): Promise<LogisticsMarine | null> => {
    try {
      const u = `https://marine-api.open-meteo.com/v1/marine?latitude=${lat}&longitude=${lon}` +
        '&current=wave_height,wave_period,sea_surface_temperature&daily=wave_height_max&forecast_days=7&timezone=auto';
      const r = await fetchWithTimeout(u, 12000);
      if (!r.ok) throw new Error(`Open-Meteo Marine HTTP ${r.status}`);
      const j = await r.json();
      const c = j.current ?? {};
      const d = j.daily ?? {};
      const waveHeight = typeof c.wave_height === 'number' ? c.wave_height : null;
      const daily = Array.isArray(d.time)
        ? d.time.map((t: string, i: number) => ({ date: t, waveHeightMaxM: d.wave_height_max?.[i] ?? null }))
        : [];
      const anyDaily = daily.some((x) => x.waveHeightMaxM != null);
      if (waveHeight == null && !anyDaily) {
        return {
          available: false,
          reason: 'No marine model grid cell covers this point (inland or enclosed basin without wave coverage): reported as unavailable, never as zero sea state.',
          current: { time: c.time ?? null, waveHeightM: null, wavePeriodS: null, seaSurfaceTempC: null },
          daily: [],
          opsNote: null,
          attribution: 'Open-Meteo Marine API, CC BY 4.0',
        };
      }
      let opsNote: string | null = null;
      if (waveHeight != null) {
        if (waveHeight >= 4) opsNote = `Wave height ${waveHeight} m: very rough sea state, heavy weather port operations screening flag (generic heuristic).`;
        else if (waveHeight >= 2.5) opsNote = `Wave height ${waveHeight} m: rough sea state where loading operations commonly face restrictions (generic heuristic).`;
        else if (waveHeight >= 1.0) opsNote = `Wave height ${waveHeight} m: moderate sea state (generic heuristic).`;
        else opsNote = `Wave height ${waveHeight} m: calm workable sea state (generic heuristic).`;
      }
      return {
        available: true,
        current: { time: c.time ?? null, waveHeightM: waveHeight, wavePeriodS: typeof c.wave_period === 'number' ? c.wave_period : null, seaSurfaceTempC: typeof c.sea_surface_temperature === 'number' ? c.sea_surface_temperature : null },
        daily,
        opsNote,
        attribution: 'Open-Meteo Marine API, CC BY 4.0',
      };
    } catch (e) {
      console.error('[logisticsMarine] failed:', (e as Error).message);
      return null;
    }
  })();

  const opsWeather = await (async (): Promise<LogisticsOpsWeather | null> => {
    try {
      const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
        '&current=wind_speed_10m,wind_gusts_10m,precipitation&daily=wind_gusts_10m_max,precipitation_sum&forecast_days=7&timezone=auto';
      const r = await fetchWithTimeout(u, 10000);
      if (!r.ok) throw new Error(`Open-Meteo HTTP ${r.status}`);
      const j = await r.json();
      const c = j.current ?? {};
      const d = j.daily ?? {};
      const days = Array.isArray(d.time)
        ? d.time.map((t: string, i: number) => ({ date: t, gustsMaxKmh: d.wind_gusts_10m_max?.[i] ?? null, precipMm: d.precipitation_sum?.[i] ?? null }))
        : [];
      const gusty = days.slice(0, 3).filter((x) => (x.gustsMaxKmh ?? 0) >= 60).sort((a, b) => (b.gustsMaxKmh ?? 0) - (a.gustsMaxKmh ?? 0))[0];
      const wet = days.slice(0, 3).filter((x) => (x.precipMm ?? 0) >= 10).sort((a, b) => (b.precipMm ?? 0) - (a.precipMm ?? 0))[0];
      let opsNote: string | null = null;
      if (gusty) opsNote = `Gusts up to ${gusty.gustsMaxKmh} km/h on ${gusty.date}: road bridge, high-side vehicle and crane operation advisories commonly start near this range (generic heuristic, not an official warning).`;
      else if (wet) opsNote = `Precipitation up to ${wet.precipMm} mm on ${wet.date}: outdoor loading and yard operations may slow down (generic heuristic).`;
      return {
        available: true,
        current: { windKmh: c.wind_speed_10m ?? null, gustsKmh: c.wind_gusts_10m ?? null, precipMm: c.precipitation ?? null },
        days,
        opsNote,
        attribution: 'Open-Meteo forecast, CC BY 4.0',
      };
    } catch (e) {
      console.error('[logisticsOpsWeather] failed:', (e as Error).message);
      return null;
    }
  })();

  return { infra, marine, opsWeather, coverageNote, sources };
}

// ---------- indoor mapping context (Overpass census + indoor detail probe, keyless) ----------

interface IndoorRow {
  group: string;
  kind: string;
  name: string;
  distanceKm: number;
  lat: number;
  lon: number;
}

interface IndoorFacilities {
  radiusKm: number;
  counts: Record<string, number>;
  groups: Record<string, IndoorRow[]>;
  total: number;
  truncated: boolean;
  source: string;
  softNote?: string;
  error?: string;
}

interface IndoorDetail {
  radiusM: number;
  total: number;
  indoorTagged: number;
  levelTagged: number;
  roomTagged: number;
  multiLevelBuildings: number;
  maxLevels: number | null;
  truncated: boolean;
  source: string;
  softNote?: string;
  error?: string;
}

interface IndoorResult {
  facilities: IndoorFacilities;
  detail: IndoorDetail | null;
  coverageNote: string;
  sources: string[];
}

/**
 * Indoor mapping context for one point, all keyless, two independent
 * Overpass sub-sources whose failures surface verbatim and never abort each
 * other. The heavy third source (a citywide building:levels scan) was
 * measured live on 2026-12-10 and 504s even at 1 km on the healthy mirror,
 * so it is NOT shipped rather than shipped broken:
 * 1. facility census (Overpass, 10 km): mapped airports, hospitals and
 *    clinics, malls, stadiums, universities and rail / PT stations, the
 *    facility classes indoor mapping workflows actually start from.
 * 2. indoor detail probe (Overpass, 500 m): features carrying the real OSM
 *    indoor schema tags (indoor=*, level=*, room=*) plus building:levels,
 *    the honest measure of how much indoor mapping already exists here.
 * No proprietary floor plans or indoor positioning feeds are claimed.
 */
async function indoorContext(lat: number, lon: number): Promise<IndoorResult> {
  const coverageNote =
    'Indoor mapping context from open data: all counts come from OpenStreetMap via Overpass (ODbL) and only include what is actually mapped, so zero means zero mapped features here, not zero reality; OSM indoor coverage (indoor=*, level=*, room=*) is sparse worldwide. The full floor-aware stack (Simple Indoor Tags, Mapillary imagery, Overture Maps buildings) remains the listed next stack; no proprietary floor plans or indoor positioning feeds are claimed.';
  const sources = ['OpenStreetMap via Overpass API (ODbL)'];

  const facilities = await (async (): Promise<IndoorFacilities> => {
    const radiusKm = 10;
    const d = radiusKm / 111;
    const bbox = `${(lat - d).toFixed(4)},${(lon - d).toFixed(4)},${(lat + d).toFixed(4)},${(lon + d).toFixed(4)}`;
    const q =
      `[out:json][timeout:25];(` +
      `node["aeroway"="aerodrome"](${bbox});way["aeroway"="aerodrome"](${bbox});` +
      `node["amenity"="hospital"](${bbox});way["amenity"="hospital"](${bbox});` +
      `node["amenity"="clinic"](${bbox});way["amenity"="clinic"](${bbox});` +
      `node["shop"="mall"](${bbox});way["shop"="mall"](${bbox});` +
      `node["leisure"="stadium"](${bbox});way["leisure"="stadium"](${bbox});` +
      `node["amenity"="university"](${bbox});way["amenity"="university"](${bbox});` +
      `node["railway"="station"](${bbox});way["railway"="station"](${bbox});` +
      `node["public_transport"="station"](${bbox});way["public_transport"="station"](${bbox});` +
      `);out center 300;`;
    try {
      const { ep, elements, remark, loserErrors } = await raceOverpassForPoint(q, lat, lon);
      // Same guard as the other censuses: Overpass answers HTTP 200 with an
      // empty element list plus a remark on runtime errors, a FAILURE not an
      // honest zero, surfaced verbatim.
      if (remark && elements.length === 0) {
        throw new Error(String(remark).replace('runtime error: ', ''));
      }
      // Same corroboration guard as the general census: a clean empty answer
      // while other mirrors failed this run is a strained-mirror artifact, not
      // provable reality (observed live 2026-12-10 on prod: empty facilities
      // answer + real detail answer from the same overloaded mirror). The
      // panel shows the nuance; the share snapshot stores null, not a bare 0.
      const softNote = elements.length === 0 && loserErrors.length > 0
        ? `The winning mirror answered empty but ${loserErrors.length} other mirror(s) failed this run, so the empty result is not fully corroborated: ${loserErrors.join(' | ')}`
        : undefined;
      const counts: Record<string, number> = { airports: 0, hospitals: 0, malls: 0, stadiums: 0, universities: 0, stations: 0 };
      const groups: Record<string, IndoorRow[]> = { airports: [], hospitals: [], malls: [], stadiums: [], universities: [], stations: [] };
      let total = 0;
      let truncated = false;
      if (elements.length >= 300) truncated = true;
      for (const raw of elements) {
        const el = raw as { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };
        const tags = el.tags ?? {};
        let group: string | null = null;
        let kind = '';
        if (tags.aeroway === 'aerodrome') { group = 'airports'; kind = tags.aeroway; }
        else if (tags.amenity === 'hospital' || tags.amenity === 'clinic') { group = 'hospitals'; kind = tags.amenity; }
        else if (tags.shop === 'mall') { group = 'malls'; kind = tags.shop; }
        else if (tags.leisure === 'stadium') { group = 'stadiums'; kind = tags.leisure; }
        else if (tags.amenity === 'university') { group = 'universities'; kind = tags.amenity; }
        else if (tags.railway === 'station' || tags.public_transport === 'station') { group = 'stations'; kind = tags.railway === 'station' ? 'railway station' : 'pt station'; }
        if (!group) continue;
        const la = el.lat ?? el.center?.lat;
        const lo = el.lon ?? el.center?.lon;
        if (typeof la !== 'number' || typeof lo !== 'number') continue;
        total += 1;
        counts[group] += 1;
        const name = tags['name:en'] ?? tags.name ?? '';
        if (name && groups[group].length < 8) {
          groups[group].push({
            group,
            kind,
            name,
            distanceKm: Math.round(haversineKm(lat, lon, la, lo) * 100) / 100,
            lat: la,
            lon: lo,
          });
        }
      }
      return { radiusKm, counts, groups, total, truncated, source: ep, softNote };
    } catch (e) {
      console.error('[indoorFacilities] failed:', (e as Error).message);
      return { radiusKm: 10, counts: {}, groups: {}, total: 0, truncated: false, source: 'overpass', error: (e as Error).message };
    }
  })();

  const detail = await (async (): Promise<IndoorDetail> => {
    const radiusM = 500;
    const d = radiusM / 111000;
    const bbox = `${(lat - d).toFixed(5)},${(lon - d).toFixed(5)},${(lat + d).toFixed(5)},${(lon + d).toFixed(5)}`;
    const q =
      `[out:json][timeout:25];(` +
      `node["indoor"](${bbox});way["indoor"](${bbox});relation["indoor"](${bbox});` +
      `node["level"](${bbox});way["level"](${bbox});` +
      `node["room"](${bbox});way["room"](${bbox});` +
      `way["building:levels"](${bbox});` +
      `);out center 200;`;
    try {
      const { ep, elements, remark, loserErrors } = await raceOverpassForPoint(q, lat, lon);
      if (remark && elements.length === 0) {
        throw new Error(String(remark).replace('runtime error: ', ''));
      }
      const softNote = elements.length === 0 && loserErrors.length > 0
        ? `The winning mirror answered empty but ${loserErrors.length} other mirror(s) failed this run, so the empty result is not fully corroborated: ${loserErrors.join(' | ')}`
        : undefined;
      let indoorTagged = 0;
      let levelTagged = 0;
      let roomTagged = 0;
      let multiLevelBuildings = 0;
      let maxLevels = 0;
      for (const raw of elements) {
        const el = raw as { tags?: Record<string, string> };
        const tags = el.tags ?? {};
        if ('indoor' in tags) indoorTagged += 1;
        if ('level' in tags) levelTagged += 1;
        if ('room' in tags) roomTagged += 1;
        if ('building:levels' in tags) {
          multiLevelBuildings += 1;
          const n = parseInt(tags['building:levels'], 10);
          if (Number.isFinite(n) && n > maxLevels) maxLevels = n;
        }
      }
      return {
        radiusM,
        total: elements.length,
        indoorTagged,
        levelTagged,
        roomTagged,
        multiLevelBuildings,
        maxLevels: maxLevels > 0 ? maxLevels : null,
        truncated: elements.length >= 200,
        source: ep,
        softNote,
      };
    } catch (e) {
      console.error('[indoorDetail] failed:', (e as Error).message);
      return { radiusM: 500, total: 0, indoorTagged: 0, levelTagged: 0, roomTagged: 0, multiLevelBuildings: 0, maxLevels: null, truncated: false, source: 'overpass', error: (e as Error).message };
    }
  })();

  return { facilities, detail, coverageNote, sources };
}

// ---------- insurance and risk context (USGS seismicity + ERA5 record extremes, keyless) ----------

interface InsuranceSeismicity {
  radiusKm: number;
  years: number;
  counts: { m45: number | null; m60: number | null; m70: number | null };
  strongest: { mag: number; place: string | null; date: string | null } | null;
  source: string;
  error?: string;
}

interface InsuranceExtremes {
  years: number;
  annualMaxPrecipMm: { year: string; mm: number; date: string }[];
  annualMaxGustKmh: { year: string; kmh: number; date: string }[] | null;
  gustReason: string | null;
  recordPrecipMm: number | null;
  recordPrecipDate: string | null;
  recordGustKmh: number | null;
  recordGustDate: string | null;
  gridNote: string;
  attribution: string;
  source: string;
  error?: string;
}

interface InsuranceResult {
  seismicity: InsuranceSeismicity;
  extremes: InsuranceExtremes | null;
  live: { quakes24h: number; gdacs: number } | null;
  coverageNote: string;
  sources: string[];
}

/**
 * Insurance and risk screening context for one point, all keyless, two
 * independent sub-sources whose failures surface verbatim and never abort
 * each other. Both were measured live on 2026-12-10 before shipping:
 * 1. historical seismicity (USGS earthquake.usgs.gov FDSN): 10-year M4.5+ /
 *    M6+ / M7+ counts within 100 km via the count endpoint (aggregated
 *    server-side, no truncation) plus the strongest event. This is the
 *    actuarial BASE RATE, stated as such, never a forecast.
 * 2. record extremes (Open-Meteo Archive API, ERA5 reanalysis): ~20 years of
 *    daily precipitation and wind gusts reduced to annual maxima with the
 *    record values and dates. Labeled as model reanalysis at a coarse grid,
 *    not an insurer catastrophe-model output; CLIMADA stays the listed stack.
 * The live hazard overlay (24 h quakes + GDACS within the request radius) is
 * attached after the composition wave from the already-fetched hazards data,
 * zero extra upstream calls.
 */
async function insuranceContext(lat: number, lon: number): Promise<InsuranceResult> {
  const coverageNote =
    'Insurance and risk screening from open data: seismicity counts are the historical base rate from USGS (an actuarial input, not a forecast), record weather extremes are ERA5 reanalysis model data at a coarse grid, not an insurer catastrophe-model output, and nothing here is a quote, a coverage decision or an official warning. Catastrophe-model screening (CLIMADA) and Copernicus EMS mappings remain the listed free stack to integrate next.';
  const sources = ['USGS earthquake.usgs.gov FDSN event API', 'Open-Meteo Archive API, ERA5 reanalysis (CC BY 4.0)'];

  const seismicity = await (async (): Promise<InsuranceSeismicity> => {
    const radiusKm = 100;
    const years = 10;
    const end = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
    const start = new Date(Date.now() - years * 365 * 864e5).toISOString().slice(0, 10);
    try {
      const countUrl = (min: string) =>
        `https://earthquake.usgs.gov/fdsnws/event/1/count?starttime=${start}&endtime=${end}&minmagnitude=${min}&latitude=${lat}&longitude=${lon}&maxradiuskm=${radiusKm}`;
      const fetchCount = async (min: string): Promise<number> => {
        const r = await fetchWithTimeout(countUrl(min), 12000);
        if (!r.ok) throw new Error(`USGS count HTTP ${r.status}`);
        const n = parseInt((await r.text()).trim(), 10);
        if (!Number.isFinite(n)) throw new Error('USGS count returned a non-numeric body');
        return n;
      };
      const [c45, c60, c70] = await Promise.all([fetchCount('4.5'), fetchCount('6'), fetchCount('7')]);
      let strongest: InsuranceSeismicity['strongest'] = null;
      if (c45 > 0) {
        const qUrl = `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=${start}&endtime=${end}&minmagnitude=4.5&latitude=${lat}&longitude=${lon}&maxradiuskm=${radiusKm}&orderby=magnitude&limit=1`;
        const qr = await fetchWithTimeout(qUrl, 12000);
        if (!qr.ok) throw new Error(`USGS query HTTP ${qr.status}`);
        const j = (await qr.json()) as { features?: { properties?: { mag?: number | null; place?: string | null; time?: number } }[] };
        const f = j.features?.[0];
        if (f?.properties?.mag != null) {
          strongest = {
            mag: f.properties.mag,
            place: f.properties.place ?? null,
            date: f.properties.time ? new Date(f.properties.time).toISOString().slice(0, 10) : null,
          };
        }
      }
      return { radiusKm, years, counts: { m45: c45, m60: c60, m70: c70 }, strongest, source: 'earthquake.usgs.gov FDSN' };
    } catch (e) {
      console.error('[insuranceSeismicity] failed:', (e as Error).message);
      return { radiusKm: 100, years: 10, counts: { m45: null, m60: null, m70: null }, strongest: null, source: 'earthquake.usgs.gov FDSN', error: (e as Error).message };
    }
  })();

  const extremes = await (async (): Promise<InsuranceExtremes | null> => {
    const years = 20;
    try {
      const end = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
      const start = new Date(Date.now() - (years * 365 + 10) * 864e5).toISOString().slice(0, 10);
      const u = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=${start}&end_date=${end}&daily=precipitation_sum,wind_gusts_10m_max&timezone=GMT`;
      const r = await fetchWithTimeout(u, 20000);
      if (!r.ok) throw new Error(`Open-Meteo Archive HTTP ${r.status}`);
      const j = (await r.json()) as { daily?: { time?: string[]; precipitation_sum?: (number | null)[]; wind_gusts_10m_max?: (number | null)[] } };
      const d = j.daily ?? {};
      const time = d.time ?? [];
      if (time.length === 0) throw new Error('Open-Meteo Archive returned no daily rows');
      const precipYears: Record<string, { mm: number; date: string }> = {};
      const gustYears: Record<string, { kmh: number; date: string }> = {};
      for (let i = 0; i < time.length; i++) {
        const y = time[i].slice(0, 4);
        const p = d.precipitation_sum?.[i];
        const g = d.wind_gusts_10m_max?.[i];
        if (typeof p === 'number' && (!precipYears[y] || p > precipYears[y].mm)) precipYears[y] = { mm: p, date: time[i] };
        if (typeof g === 'number' && (!gustYears[y] || g > gustYears[y].kmh)) gustYears[y] = { kmh: g, date: time[i] };
      }
      const annualMaxPrecipMm = Object.keys(precipYears).sort().map((y) => ({ year: y, mm: precipYears[y].mm, date: precipYears[y].date }));
      const gustYearKeys = Object.keys(gustYears).sort();
      const annualMaxGustKmh = gustYearKeys.length > 0 ? gustYearKeys.map((y) => ({ year: y, kmh: gustYears[y].kmh, date: gustYears[y].date })) : null;
      const gustReason = annualMaxGustKmh ? null : 'ERA5 wind gusts returned no usable daily values for this grid cell: gust history reported as unavailable, never zero.';
      const recP = annualMaxPrecipMm.length ? annualMaxPrecipMm.reduce((a, b) => (b.mm > a.mm ? b : a)) : null;
      const recG = annualMaxGustKmh ? annualMaxGustKmh.reduce((a, b) => (b.kmh > a.kmh ? b : a)) : null;
      return {
        years,
        annualMaxPrecipMm,
        annualMaxGustKmh,
        gustReason,
        recordPrecipMm: recP ? recP.mm : null,
        recordPrecipDate: recP ? recP.date : null,
        recordGustKmh: recG ? recG.kmh : null,
        recordGustDate: recG ? recG.date : null,
        gridNote: `ERA5 reanalysis, ~9-30 km grid cells, ${time[0]} to ${time[time.length - 1]}: a cell average, not a station record. Archive data ends ~5-7 days before today.`,
        attribution: 'Open-Meteo Archive API, ERA5 (CC BY 4.0)',
        source: 'archive-api.open-meteo.com',
      };
    } catch (e) {
      console.error('[insuranceExtremes] failed:', (e as Error).message);
      return null;
    }
  })();

  return { seismicity, extremes, live: null, coverageNote, sources };
}

// ---------- route ----------

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const lat = parseFloat(sp.get('lat') ?? '');
  const lon = parseFloat(sp.get('lon') ?? '');
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return NextResponse.json({ error: 'lat and lon required, valid ranges -90..90 and -180..180' }, { status: 400 });
  }
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  const rl = rateLimit(`intel-place:${ip}`, 40, 60000);
  if (!rl.ok) return NextResponse.json({ error: 'rate limit exceeded, retry shortly' }, { status: 429 });

  const radiusKm = Math.min(Math.max(parseFloat(sp.get('radiusKm') ?? '300'), 50), 1000);
  // L1 per-instance memory cache (10-min freshness, unchanged); L2 shared
  // SourceCache table visible to every serverless instance, so identical
  // cells do not re-fire the 9-source composition wave and Overpass stops
  // eating 429s from repeated clicks. Key includes radiusKm so a different
  // radius can never be answered with another radius' payload.
  const gridLat = (Math.round(lat * 4) / 4).toFixed(2);
  const gridLon = (Math.round(lon * 4) / 4).toFixed(2);
  const key = `intel:v2:${gridLat}:${gridLon}:${radiusKm}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < CACHE_TTL) {
    return NextResponse.json({ ...(hit.data as Record<string, unknown>), cached: true });
  }
  if (cache.size > CACHE_MAX) cache.clear();
  const shared = await getSharedCache<Record<string, unknown>>(key);
  if (shared) {
    cache.set(key, { t: Date.now(), data: shared.data });
    return NextResponse.json({ ...shared.data, cached: true });
  }

  // Reverse geocode first (fast), so localNews can join the SAME parallel wave as everything else.
  // Previously volcano + news ran as a second sequential wave: worst case doubled the panel load time.
  const rev = await Promise.allSettled([reverseGeocode(lat, lon)]);
  const revData = rev[0].status === 'fulfilled' ? rev[0].value : null;
  const placeName = revData?.city ?? revData?.state ?? revData?.country ?? null;

  const [weather, ensemble, flood, climate, elev, hazards, volcano, news, osmFeatures, crime, logistics, indoor, insurance] = await Promise.allSettled([
    weatherNow(lat, lon),
    rainEnsembleMini(lat, lon),
    floodOutlook(lat, lon),
    climateHistory(lat, lon),
    elevationAt(lat, lon),
    nearbyHazards(lat, lon, radiusKm),
    volcanoContext(lat, lon),
    localNews(placeName),
    osmFeaturesContext(lat, lon),
    crimeContext(lat, lon, revData?.countryCode ?? null),
    logisticsContext(lat, lon),
    indoorContext(lat, lon),
    insuranceContext(lat, lon),
  ]);

  const errors: Record<string, string> = {};
  if (rev[0].status === 'rejected') errors.reverse = (rev[0].reason as Error).message;
  if (weather.status === 'rejected') errors.weather = (weather.reason as Error).message;
  if (ensemble.status === 'rejected') errors.ensemble = (ensemble.reason as Error).message;
  if (flood.status === 'rejected') errors.flood = (flood.reason as Error).message;
  if (climate.status === 'rejected') errors.climate = (climate.reason as Error).message;
  if (elev.status === 'rejected') errors.elevation = (elev.reason as Error).message;

  // Live hazard overlay for the insurance section: computed from the hazards
  // result that the SAME wave already fetched (USGS 2.5+ day feed + GDACS).
  // Zero extra upstream calls; when hazards failed the overlay stays null and
  // the panel shows the section without the live line.
  const insuranceValue = insurance.status === 'fulfilled' ? insurance.value : null;
  if (insuranceValue && hazards.status === 'fulfilled' && hazards.value) {
    insuranceValue.live = {
      quakes24h: Array.isArray(hazards.value.quakes) ? hazards.value.quakes.length : 0,
      gdacs: Array.isArray(hazards.value.gdacs) ? hazards.value.gdacs.length : 0,
    };
  }

  const data = {
    lat, lon, radiusKm,
    place: revData,
    elevation: elev.status === 'fulfilled' ? elev.value : null,
    weather: weather.status === 'fulfilled' ? weather.value : null,
    rainEnsemble: ensemble.status === 'fulfilled' ? ensemble.value : null,
    flood: flood.status === 'fulfilled' ? flood.value : null,
    climate: climate.status === 'fulfilled' ? climate.value : null,
    hazards: hazards.status === 'fulfilled' ? hazards.value : { quakes: [], gdacs: [], errors: [(hazards.reason as Error).message] },
    volcano: volcano.status === 'fulfilled' ? volcano.value : { found: false, volcanoes: [], predictabilityNote: '', sources: [], error: volcano.status === 'rejected' ? (volcano.reason as Error).message : null },
    news: news.status === 'fulfilled' ? news.value : { items: [], window: null, error: (news.reason as Error).message, attribution: 'GDELT 2.0 DOC API' },
    osmFeatures: osmFeatures.status === 'fulfilled' ? osmFeatures.value : { radiusKm: 2, counts: {}, groups: {}, total: 0, truncated: false, source: 'overpass', error: osmFeatures.status === 'rejected' ? (osmFeatures.reason as Error).message : null },
    crime: crime.status === 'fulfilled' ? crime.value : { available: false, reason: (crime.reason as Error).message, monthsUsed: [], unpublishedMonths: [], total: 0, perMonth: [], trendPct: null, categories: [], topStreets: [], hotspots: [], hexResolution: 0, hexAreaKm2: 0, coverageNote: '', source: 'data.police.uk', error: (crime.reason as Error).message },
    logistics: logistics.status === 'fulfilled' ? logistics.value : null,
    indoor: indoor.status === 'fulfilled' ? indoor.value : null,
    insurance: insuranceValue,
    errors,
    fetchedAt: Date.now(),
  };

  cache.set(key, { t: Date.now(), data });
  await putSharedCache(key, data, CACHE_TTL);
  return NextResponse.json(data);
}
