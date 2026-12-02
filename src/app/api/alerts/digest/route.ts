// /api/alerts/digest: daily-watch digest of official hazard feeds.
// GDACS Red/Orange alerts + USGS M5+ in the last 24h. Real data only,
// verbatim source errors, honest note that push notifications need a
// production deploy (web push requires a service worker + VAPID keys).
import { NextResponse } from 'next/server';
import dns from 'node:dns';
import net from 'node:net';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

dns.setDefaultResultOrder('ipv4first');
net.setDefaultAutoSelectFamily(false);

const cache = new Map<string, { t: number; data: unknown }>();
const CACHE_TTL = 10 * 60 * 1000;

function fetchWithTimeout(url: string, ms = 15000) {
  const c = new AbortController();
  const timer = setTimeout(() => c.abort(), ms);
  return fetch(url, { signal: c.signal, cache: 'no-store' }).finally(() => clearTimeout(timer));
}

interface AlertItem {
  id: string;
  kind: string;
  title: string;
  country?: string | null;
  lat: number;
  lon: number;
  magnitude?: number | null;
  alertLevel?: string | null;
  time?: string | null;
  url?: string | null;
}

function gdacsLonLat(f: { geometry?: { type?: string; coordinates?: unknown } }): [number, number] | null {
  const g = f.geometry;
  if (!g) return null;
  if (g.type === 'Point' && Array.isArray(g.coordinates)) return [g.coordinates[0] as number, g.coordinates[1] as number];
  if (Array.isArray(g.coordinates?.[0])) {
    const ring = (g.coordinates[0] as number[][]) ?? [];
    if (ring.length) {
      const lon = ring.reduce((s, c) => s + c[0], 0) / ring.length;
      const lat = ring.reduce((s, c) => s + c[1], 0) / ring.length;
      return [lon, lat];
    }
  }
  return null;
}

async function fetchGdacsSevere(): Promise<{ items: AlertItem[]; error: string | null }> {
  const KINDS = ['VO', 'TC', 'FL', 'WF', 'DR'] as const;
  const results = await Promise.allSettled(
    KINDS.map((k) =>
      fetchWithTimeout(`https://www.gdacs.org/gdacsapi/api/events/geteventlist/MAP?eventtype=${k}`).then((r) => {
        if (!r.ok) throw new Error(`GDACS ${k} HTTP ${r.status}`);
        return r.json();
      })
    )
  );
  const items: AlertItem[] = [];
  const errors: string[] = [];
  for (let i = 0; i < results.length; i++) {
    const res = results[i];
    if (res.status === 'rejected') {
      errors.push(`GDACS ${KINDS[i]}: ${(res.reason as Error).message}`);
      continue;
    }
    for (const f of res.value.features ?? []) {
      const level = f?.properties?.alertlevel;
      if (level !== 'Red' && level !== 'Orange') continue;
      const ll = gdacsLonLat(f);
      if (!ll) continue;
      items.push({
        id: String(f.properties?.eventid ?? f.id ?? ''),
        kind: String(f.properties?.eventtype ?? 'event'),
        title: String(f.properties?.eventname ?? 'GDACS event'),
        country: f.properties?.country ?? null,
        lat: ll[1], lon: ll[0],
        alertLevel: level,
        time: f.properties?.fromdate ?? null,
        url: typeof f.properties?.url === 'string' ? f.properties.url.replace(' ', '') : null,
      });
    }
  }
  return { items, error: errors.length ? errors.join(' | ') : null };
}

async function fetchUsgsM5(): Promise<{ items: AlertItem[]; error: string | null }> {
  try {
    const r = await fetchWithTimeout('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson');
    if (!r.ok) throw new Error(`USGS HTTP ${r.status}`);
    const j = await r.json();
    const items: AlertItem[] = [];
    for (const f of j.features ?? []) {
      const mag = f?.properties?.mag;
      if (typeof mag !== 'number' || mag < 5) continue;
      const lo = f?.geometry?.coordinates?.[0];
      const la = f?.geometry?.coordinates?.[1];
      if (typeof la !== 'number' || typeof lo !== 'number') continue;
      items.push({
        id: String(f.id ?? ''),
        kind: 'earthquake',
        title: String(f.properties?.place ?? 'Earthquake'),
        country: null, lat: la, lon: lo,
        magnitude: mag,
        alertLevel: null,
        time: f.properties?.time != null ? new Date(f.properties.time).toISOString() : null,
        url: f.properties?.url ?? null,
      });
    }
    return { items, error: null };
  } catch (e) {
    return { items: [], error: `USGS: ${(e as Error).message}` };
  }
}

export async function GET() {
  const key = 'alerts-digest';
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < CACHE_TTL) {
    return NextResponse.json({ ...(hit.data as Record<string, unknown>), cached: true });
  }
  const [gd, us] = await Promise.all([fetchGdacsSevere(), fetchUsgsM5()]);
  const items = [...gd.items, ...us.items];
  const data = {
    items,
    counts: {
      gdacsRedOrange: gd.items.length,
      usgsM5plus: us.items.length,
      total: items.length,
    },
    sourceErrors: [gd.error, us.error].filter(Boolean) as string[],
    note: 'Digest of official feeds: GDACS Red/Orange alert levels and USGS M5+ earthquakes in the last 24 h. Web push notifications to devices arrive with the production deploy (service worker + VAPID keys); in the sandbox this digest is fetched on demand.',
    attribution: { gdacs: 'GDACS (European Commission JRC)', usgs: 'USGS Earthquake Hazards Program' },
    fetchedAt: Date.now(),
  };
  cache.set(key, { t: Date.now(), data });
  return NextResponse.json(data);
}
