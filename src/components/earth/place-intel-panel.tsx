'use client';

// Place Intel: click anywhere on the map, get a prediction-grade briefing for that exact point.
// Every number is real and sourced; upstream failures surface verbatim.
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { X, Printer, Loader2, MapPin, CloudRain, Waves, Globe2, TriangleAlert, Mountain, Newspaper, Activity, History, Satellite, Shield, Truck, DoorOpen, Umbrella } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ShareLinkButton } from '@/components/earth/share-button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';

export interface PlaceIntelData {
  lat: number;
  lon: number;
  radiusKm: number;
  place?: {
    display: string | null;
    city: string | null;
    state: string | null;
    country: string | null;
    countryCode: string | null;
    source: string;
  } | null;
  elevation?: { elevationM: number; method: string; attribution: string; voidNote?: string | null } | null;
  weather?: {
    current: { time?: string | null; tempC?: number | null; humidityPct?: number | null; precipMm?: number | null; windKmh?: number | null; pressureHpa?: number | null; label?: string | null };
    next24h: { time: string; mm: number; prob: number | null }[];
    days: { date: string; label: string | null; tMax: number | null; tMin: number | null; precipMm: number | null; precipProb: number | null }[];
    rainHours24: number;
    rainDays7: number;
    rainDays16: number;
    timezone: string | null;
    attribution: string;
  } | null;
  rainEnsemble?: {
    models: { id: string; label: string }[];
    meanDaily: { date: string; meanMm: number | null; spreadMm: number | null; agree: string | null }[];
    note: string;
    attribution: string;
  } | null;
  flood?: {
    available: boolean;
    days?: { date: string; discharge: number | null; histMean: number | null }[];
    risk?: string;
    sentence?: string;
    flaggedDays?: string[];
    note?: string;
    attribution: string;
  } | null;
  climate?: {
    baseline: { tempC: number; precipMm: number } | null;
    projections: { period: string; dTempC: number; dPrecipPct: number }[];
    modelNote: string;
    attribution: string;
  } | null;
  hazards?: { quakes: HazardLite[]; gdacs: HazardLite[]; errors: string[] };
  volcano?: { found: boolean; volcanoes: { name: string; elevationM: number | null; distanceKm: number | null }[]; predictabilityNote: string; sources: string[]; error?: string | null };
  news?: { items: { title: string; url: string; domain?: string; date?: string }[]; window: string | null; error: string | null; attribution: string };
  osmFeatures?: {
    radiusKm: number;
    counts: Record<string, number>;
    groups: Record<string, { group: string; kind: string; name: string; distanceKm: number; lat: number; lon: number }[]>;
    total: number;
    truncated: boolean;
    source: string;
    error?: string;
    softNote?: string;
  };
  crime?: {
    available: boolean;
    reason?: string;
    monthsUsed: string[];
    unpublishedMonths: string[];
    total: number;
    perMonth: { month: string; count: number }[];
    trendPct: number | null;
    categories: { category: string; label: string; count: number }[];
    topStreets: { street: string; count: number }[];
    hotspots: { cell: string; lat: number; lon: number; count: number; sharePct: number; sampleStreet: string | null }[];
    hexResolution: number;
    hexAreaKm2: number;
    coverageNote: string;
    source: string;
    error?: string;
  };
  logistics?: {
    infra: {
      radiusKm: number;
      counts: Record<string, number>;
      groups: Record<string, { group: string; kind: string; name: string; distanceKm: number; lat: number; lon: number }[]>;
      total: number;
      truncated: boolean;
      source: string;
      error?: string;
    };
    marine: {
      available: boolean;
      reason?: string;
      current: { time?: string | null; waveHeightM: number | null; wavePeriodS: number | null; seaSurfaceTempC: number | null };
      daily: { date: string; waveHeightMaxM: number | null }[];
      opsNote: string | null;
      attribution: string;
    } | null;
    opsWeather: {
      available: boolean;
      reason?: string;
      current: { windKmh: number | null; gustsKmh: number | null; precipMm: number | null };
      days: { date: string; gustsMaxKmh: number | null; precipMm: number | null }[];
      opsNote: string | null;
      attribution: string;
    } | null;
    coverageNote: string;
    sources: string[];
  } | null;
  indoor?: {
    facilities: {
      radiusKm: number;
      counts: Record<string, number>;
      groups: Record<string, { group: string; kind: string; name: string; distanceKm: number; lat: number; lon: number }[]>;
      total: number;
      truncated: boolean;
      source: string;
      softNote?: string;
      error?: string;
    };
    detail: {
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
    } | null;
    coverageNote: string;
    sources: string[];
  } | null;
  insurance?: {
    seismicity: {
      radiusKm: number;
      years: number;
      counts: { m45: number | null; m60: number | null; m70: number | null };
      strongest: { mag: number; place: string | null; date: string | null } | null;
      source: string;
      error?: string;
    };
    extremes: {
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
    } | null;
    live: { quakes24h: number; gdacs: number } | null;
    coverageNote: string;
    sources: string[];
  } | null;
  errors: Record<string, string>;
  fetchedAt: number;
  cached?: boolean;
}

// V3 Phase 11: subset of the /api/watch/archive response the panel renders
interface ArchiveHistoryData {
  lat: number;
  lon: number;
  years: number;
  start: string;
  end: string;
  monthly: { date: string; tempC: number | null; precipMm: number | null }[];
  stats: {
    months: number;
    avgTempC: number | null;
    avgPrecipMm: number | null;
    firstHalfAvgTempC: number | null;
    lastHalfAvgTempC: number | null;
    tempChangeC: number | null;
    firstHalfAvgPrecipMm: number | null;
    lastHalfAvgPrecipMm: number | null;
    precipChangePct: number | null;
    wettestMonth: { date: string; precipMm: number } | null;
    warmestMonth: { date: string; tempC: number } | null;
  };
  note: string;
  attribution: string;
}

interface HazardLite {
  id: string; kind: string; title: string; place?: string | null;
  lat: number; lon: number; distanceKm: number;
  magnitude?: number | null; alertLevel?: string | null; time?: string | null; url?: string | null;
}

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
        {icon} {title}
      </h3>
      <div className="text-sm">{children}</div>
    </section>
  );
}

function RainBars({ hours }: { hours: { time: string; mm: number; prob: number | null }[] }) {
  const max = Math.max(0.5, ...hours.map((h) => h.mm));
  return (
    <div className="flex items-end gap-[2px] h-10" aria-label="Next 24 hours rain bars">
      {hours.map((h, i) => (
        <div
          key={h.time + i}
          className="flex-1 rounded-t bg-sky-600/80 min-w-[3px]"
          style={{ height: `${Math.max(2, (h.mm / max) * 100)}%` }}
          title={`${h.time.slice(11, 16)} ${h.mm} mm${h.prob != null ? `, ${h.prob}%` : ''}`}
        />
      ))}
    </div>
  );
}

/** Archive pixel probe result (/api/archive/pixel): the exact GIBS pixel under the point. */
export interface PixelProbeResult {
  available: boolean;
  reason?: string;
  lat: number;
  lon: number;
  date: string;
  layer: string;
  layerTitle: string;
  sensor: string;
  tileZoom: number;
  resolutionNote: string;
  tile: { z: number; x: number; y: number };
  upstream: { status: number; latencyMs: number };
  rgb: number[] | null;
  alpha: number | null;
  ndvi: number | null;
  ndviFormula: string | null;
  qualityNotes: string[];
  cached: boolean;
  fetchedAt: number;
}

type PixelProbeState = { status: 'idle' | 'loading' | 'done' | 'error'; result?: PixelProbeResult; error?: string };

function exportPdf(d: PlaceIntelData, probe: PixelProbeResult | null) {
  const esc = (s: unknown) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] as string));
  const fmt = (n: unknown, unit = '') => (n == null ? 'n/a' : `${n}${unit}`);
  const w = d.weather, f = d.flood, c = d.climate;
  const rows: string[] = [];
  rows.push(`<h1>Place Brief: ${esc(d.place?.city ?? d.place?.display ?? 'Unknown place')}</h1>`);
  rows.push(`<p class="muted">${esc(d.place?.display ?? '')} | ${d.lat.toFixed(4)}, ${d.lon.toFixed(4)}${d.elevation ? ` | elevation ${fmt(d.elevation.elevationM, ' m')}` : ''}<br/>Generated ${new Date(d.fetchedAt).toLocaleString()} by EARTH COMMONS</p>`);
  if (w) {
    rows.push(`<h2>Weather now</h2><p>${fmt(w.current.tempC, ' C')} ${esc(w.current.label ?? '')}, humidity ${fmt(w.current.humidityPct, '%')}, wind ${fmt(w.current.windKmh, ' km/h')}, pressure ${fmt(w.current.pressureHpa, ' hPa')}.</p>`);
    rows.push(`<p>Rain next 24 h: ${fmt(Math.round(w.rainHours24 * 10) / 10, ' mm')} | 7 days: ${fmt(Math.round(w.rainDays7 * 10) / 10, ' mm')} | 16 days: ${fmt(Math.round(w.rainDays16 * 10) / 10, ' mm')} (${esc(w.timezone ?? '')}).</p>`);
  }
  if (d.rainEnsemble?.meanDaily?.length) {
    const wet = d.rainEnsemble.meanDaily.filter((x) => (x.meanMm ?? 0) > 1).slice(0, 8);
    rows.push(`<h2>Upcoming rain (3-model mean: ${esc(d.rainEnsemble.models.map((m) => m.label).join(', '))})</h2>`);
    rows.push(wet.length ? `<ul>${wet.map((x) => `<li>${esc(x.date)}: ${x.meanMm} mm mean, spread ${x.spreadMm} mm, agreement ${esc(x.agree)}</li>`).join('')}</ul>` : '<p>No wet days (&gt;1 mm) in the 16-day window across the 3-model mean.</p>');
    rows.push(`<p class="muted">${esc(d.rainEnsemble.note)}</p>`);
  }
  if (f) {
    rows.push(`<h2>Flood outlook</h2><p>${f.available ? `${esc(f.risk)}: ${esc(f.sentence)}` : esc(f.note)}</p>`);
    if (f.flaggedDays?.length) rows.push(`<p>Days above 1.3x seasonal mean: ${esc(f.flaggedDays.join(', '))}</p>`);
  }
  if (c?.baseline) {
    rows.push(`<h2>Climate change at this place (CMIP6 MRI-AGCM3-2-S)</h2><p>Baseline 1991-2020: ${c.baseline.tempC} C mean annual temp, ${c.baseline.precipMm} mm annual precip.</p>`);
    for (const p of c.projections) rows.push(`<p>${esc(p.period)}: ${p.dTempC >= 0 ? '+' : ''}${p.dTempC} C, ${p.dPrecipPct >= 0 ? '+' : ''}${p.dPrecipPct}% precip vs baseline.</p>`);
  } else {
    rows.push(`<h2>Climate change at this place</h2><p class="muted">Section unavailable this request: ${esc(d.errors.climate ?? 'upstream quota exhausted, resets daily')}</p>`);
  }
  const hz = d.hazards;
  if (hz) {
    rows.push(`<h2>Nearby hazards (${d.radiusKm} km radius)</h2>`);
    rows.push(hz.quakes.length ? `<ul>${hz.quakes.map((q) => `<li>M${q.magnitude ?? '?'} earthquake, ${q.distanceKm} km: ${esc(q.title)}${q.time ? `, ${new Date(q.time).toLocaleString()}` : ''}</li>`).join('')}</ul>` : '<p>No M2.5+ earthquakes within the radius in the last 24 h.</p>');
    rows.push(hz.gdacs.length ? `<ul>${hz.gdacs.map((g) => `<li>${esc(g.kind)} ${esc(g.title)}, ${g.distanceKm} km${g.alertLevel ? `, alert ${esc(g.alertLevel)}` : ''}</li>`).join('')}</ul>` : '<p>No active GDACS events within the radius.</p>');
    if (hz.errors.length) rows.push(`<p class="muted">Source errors: ${esc(hz.errors.join(' | '))}</p>`);
  }
  if (d.volcano?.found) {
    rows.push(`<h2>Volcano context</h2><ul>${d.volcano.volcanoes.map((v) => `<li>${esc(v.name)}${v.elevationM ? `, ${v.elevationM} m` : ''}${v.distanceKm != null ? `, ${v.distanceKm} km` : ''}</li>`).join('')}</ul>`);
    rows.push(`<p class="muted">${esc(d.volcano.predictabilityNote)}</p>`);
  }
  if (d.osmFeatures && d.osmFeatures.total > 0) {
    const cnt = d.osmFeatures.counts;
    const parts = [
      `${cnt.amenity ?? 0} amenities`, `${cnt.buildings ?? 0} buildings`, `${cnt.railStops ?? 0} rail stops`,
      `${cnt.tourism ?? 0} tourism`, `${cnt.historic ?? 0} historic`, `${cnt.power ?? 0} power`,
      `${cnt.manMade ?? 0} infrastructure`, `${cnt.airfields ?? 0} airfields`,
    ];
    rows.push(`<h2>OSM features within ${d.osmFeatures.radiusKm} km</h2><p>${esc(parts.join(' | '))}${d.osmFeatures.truncated ? ' (result capped, honest truncation)' : ''}.</p>`);
    const nearest = Object.values(d.osmFeatures.groups).flat().filter((x) => x.name).sort((a, b) => a.distanceKm - b.distanceKm).slice(0, 8);
    if (nearest.length) rows.push(`<ul>${nearest.map((x) => `<li>${esc(x.name)} (${esc(x.kind)}, ${x.distanceKm} km)</li>`).join('')}</ul>`);
  } else if (d.osmFeatures?.error) {
    rows.push(`<h2>OSM features nearby</h2><p class="muted">Section unavailable this request: ${esc(d.osmFeatures.error)}</p>`);
  }
  if (d.crime?.available && d.crime.total > 0) {
    const trend = d.crime.trendPct == null ? '' : `, ${d.crime.trendPct >= 0 ? '+' : ''}${d.crime.trendPct}% latest vs oldest month`;
    rows.push(`<h2>Street crime census, ${esc(d.crime.monthsUsed.join(' to '))} (UK)</h2>`);
    rows.push(`<p>${d.crime.total} recorded crimes within 1 mile in the 3-month window${trend}.</p>`);
    if (d.crime.categories.length) {
      rows.push(`<p>Top categories: ${esc(d.crime.categories.slice(0, 5).map((x) => `${x.label} ${x.count}`).join(' | '))}.</p>`);
    }
    if (d.crime.hotspots.length) {
      rows.push(`<ul>${d.crime.hotspots.map((h) => `<li>Hotspot hex (${esc(h.cell)}, ~${d.crime?.hexAreaKm2} km2): ${h.count} crimes (${h.sharePct}% of total)${h.sampleStreet ? `, near ${esc(h.sampleStreet)}` : ''}, center ${h.lat}, ${h.lon}</li>`).join('')}</ul>`);
    }
    rows.push(`<p class="muted">${esc(d.crime.coverageNote)}</p>`);
  } else if (d.crime && !d.crime.available && d.crime.error) {
    rows.push(`<h2>Street crime census (UK)</h2><p class="muted">Section unavailable this request: ${esc(d.crime.error)}</p>`);
  }
  if (d.logistics) {
    const li = d.logistics.infra;
    if (li.error) {
      rows.push(`<h2>Logistics and freight</h2><p class="muted">Infrastructure census unavailable this request: ${esc(li.error)}</p>`);
    } else {
      const cnt = li.counts;
      const parts = [
        `${cnt.warehouses ?? 0} warehouses`, `${cnt.ports ?? 0} port areas`, `${cnt.ferryTerminals ?? 0} ferry terminals`,
        `${cnt.railYards ?? 0} freight rail yards`, `${cnt.airfields ?? 0} airfields`,
      ];
      rows.push(`<h2>Logistics and freight within ${li.radiusKm} km</h2><p>${esc(parts.join(' | '))}${li.truncated ? ' (result capped, honest truncation: counts are a floor)' : ''}.</p>`);
      const near = Object.values(li.groups).flat().sort((a, b) => a.distanceKm - b.distanceKm).slice(0, 6);
      if (near.length) rows.push(`<ul>${near.map((x) => `<li>${esc(x.name)} (${esc(x.kind)}, ${x.distanceKm} km)</li>`).join('')}</ul>`);
    }
    const ow = d.logistics.opsWeather;
    if (ow?.available) {
      const g3 = ow.days.slice(0, 3).map((x) => `${x.date.slice(5)}: ${x.gustsMaxKmh ?? '?'} km/h`).join(' | ');
      rows.push(`<p>Ops weather: wind ${fmt(ow.current.windKmh, ' km/h')}, gusts ${fmt(ow.current.gustsKmh, ' km/h')} now; daily max gusts next 3 days: ${esc(g3)}.</p>`);
      if (ow.opsNote) rows.push(`<p class="muted">${esc(ow.opsNote)}</p>`);
    } else if (ow && !ow.available && ow.reason) {
      rows.push(`<p class="muted">Ops weather unavailable this request: ${esc(ow.reason)}</p>`);
    }
    const m = d.logistics.marine;
    if (m?.available) {
      rows.push(`<p>Sea state at the nearest marine grid cell: wave height ${fmt(m.current.waveHeightM, ' m')}, period ${fmt(m.current.wavePeriodS, ' s')}, sea surface ${fmt(m.current.seaSurfaceTempC, ' C')}.</p>`);
      if (m.opsNote) rows.push(`<p class="muted">${esc(m.opsNote)}</p>`);
    } else if (m && !m.available && m.reason) {
      rows.push(`<p class="muted">Marine context: ${esc(m.reason)}</p>`);
    }
    rows.push(`<p class="muted">${esc(d.logistics.coverageNote)}</p>`);
  }
  if (d.indoor) {
    const f = d.indoor.facilities;
    if (f.error) {
      rows.push(`<h2>Indoor mapping context</h2><p class="muted">Facility census unavailable this request: ${esc(f.error)}</p>`);
    } else {
      const cnt = f.counts;
      const parts = [
        `${cnt.airports ?? 0} airports`, `${cnt.hospitals ?? 0} hospitals and clinics`, `${cnt.malls ?? 0} malls`,
        `${cnt.stadiums ?? 0} stadiums`, `${cnt.universities ?? 0} universities`, `${cnt.stations ?? 0} stations`,
      ];
      rows.push(`<h2>Indoor mapping facilities within ${f.radiusKm} km</h2><p>${esc(parts.join(' | '))}${f.truncated ? ' (result capped, honest truncation: counts are a floor)' : ''}.</p>`);
      if (f.softNote) rows.push(`<p class="muted">${esc(f.softNote)}</p>`);
      const near = Object.values(f.groups).flat().sort((a, b) => a.distanceKm - b.distanceKm).slice(0, 6);
      if (near.length) rows.push(`<ul>${near.map((x) => `<li>${esc(x.name)} (${esc(x.kind)}, ${x.distanceKm} km)</li>`).join('')}</ul>`);
    }
    const dt = d.indoor.detail;
    if (dt && !dt.error) {
      rows.push(`<p>Indoor detail within ${dt.radiusM} m: ${dt.indoorTagged} indoor-tagged, ${dt.levelTagged} level-tagged, ${dt.roomTagged} room-tagged features, ${dt.multiLevelBuildings} multi-level mapped buildings${dt.maxLevels != null ? ` (deepest mapped stack: ${dt.maxLevels} levels)` : ''}${dt.truncated ? ' (result capped)' : ''}.</p>`);
      if (dt.softNote) rows.push(`<p class="muted">${esc(dt.softNote)}</p>`);
    } else if (dt && dt.error) {
      rows.push(`<p class="muted">Indoor detail probe unavailable this request: ${esc(dt.error)}</p>`);
    }
    rows.push(`<p class="muted">${esc(d.indoor.coverageNote)}</p>`);
  }
  if (d.insurance) {
    const s = d.insurance.seismicity;
    if (s.error) {
      rows.push(`<h2>Insurance and risk screening</h2><p class="muted">Seismicity unavailable this request: ${esc(s.error)}</p>`);
    } else {
      const strongest = s.strongest ? `, strongest M${s.strongest.mag}${s.strongest.place ? ` (${esc(s.strongest.place)})` : ''}${s.strongest.date ? ` on ${s.strongest.date}` : ''}` : '';
      rows.push(`<h2>Insurance and risk screening: seismicity (${s.years}-year base rate, ${s.radiusKm} km)</h2><p>${s.counts.m45 ?? '?'} quakes M4.5+, ${s.counts.m60 ?? '?'} M6+, ${s.counts.m70 ?? '?'} M7+${strongest}. A historical base rate, not a forecast.</p>`);
    }
    const x = d.insurance.extremes;
    if (x) {
      if (x.recordPrecipMm != null) rows.push(`<p>Record daily precipitation ${x.recordPrecipMm} mm on ${x.recordPrecipDate} (ERA5 ${x.years}-year archive).</p>`);
      if (x.recordGustKmh != null) rows.push(`<p>Record daily wind gust ${x.recordGustKmh} km/h on ${x.recordGustDate} (ERA5 ${x.years}-year archive).</p>`);
      if (x.gustReason) rows.push(`<p class="muted">Wind gust history: ${esc(x.gustReason)}</p>`);
      const last10 = x.annualMaxPrecipMm.slice(-10).map((a) => `${a.year}: ${a.mm}`).join(' | ');
      if (last10) rows.push(`<p>Annual maximum daily precipitation, last 10 years: ${esc(last10)} mm.</p>`);
      rows.push(`<p class="muted">${esc(x.gridNote)}</p>`);
    }
    if (d.insurance.live) {
      rows.push(`<p>Live hazard overlay: ${d.insurance.live.quakes24h} earthquakes M2.5+ worldwide in the last 24 h feed, ${d.insurance.live.gdacs} active GDACS events within the ${d.radiusKm} km request radius.</p>`);
    }
    rows.push(`<p class="muted">${esc(d.insurance.coverageNote)}</p>`);
  }
  if (probe) {
    if (probe.available && probe.rgb) {
      rows.push(`<h2>Archive pixel probe (${esc(probe.sensor)}, ${esc(probe.date)})</h2>`);
      rows.push(`<p>Exact pixel at ${probe.lat.toFixed(3)}, ${probe.lon.toFixed(3)}: rgb(${probe.rgb.join(', ')})${probe.ndvi != null ? `, NDVI ${probe.ndvi.toFixed(2)}` : ''}.</p>`);
      if (probe.qualityNotes.length) rows.push(`<p class="muted">${esc(probe.qualityNotes.join(' '))}</p>`);
      rows.push(`<p class="muted">${esc(probe.resolutionNote)}</p>`);
      if (probe.ndviFormula) rows.push(`<p class="muted">${esc(probe.ndviFormula)}</p>`);
    } else {
      rows.push(`<h2>Archive pixel probe (${esc(probe.sensor)})</h2><p class="muted">Section unavailable this request: ${esc(probe.reason ?? 'no data')}</p>`);
    }
  }
  if (d.news?.items?.length) {
    rows.push(`<h2>Recent local news (${esc(d.news.window)} window, GDELT)</h2><ul>${d.news.items.slice(0, 8).map((n) => `<li>${esc(n.title)} (${esc(n.domain ?? '')})</li>`).join('')}</ul>`);
  }
  rows.push(`<h2>Sources</h2><p class="muted">Open-Meteo forecast + multi-model ensemble (CC BY 4.0) | GloFAS via Open-Meteo Flood API | CMIP6 via Open-Meteo Climate API | historical record via Open-Meteo Archive API (ERA5) | Copernicus DEM GLO-30 | USGS earthquake feed | GDACS | OpenStreetMap Nominatim + Overpass (ODbL) | GDELT 2.0 | UK street crime via data.police.uk (United Kingdom points) | archive pixel probe: NASA EOSDIS GIBS WMTS (MODIS Terra, VIIRS NOAA-20) | logistics census via Overpass (ODbL) + Open-Meteo Marine + Open-Meteo ops forecast | indoor mapping census via Overpass (ODbL) | insurance screening: USGS FDSN + Open-Meteo Archive (ERA5) | satellite archives linked out: Copernicus Browser (ESA) + NASA Worldview.</p>`);
  rows.push('<p class="muted">Screening-grade briefing from open data. Not an official warning product: always confirm with your national meteorological or disaster management authority.</p>');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Place Brief</title><style>
    body { font-family: Georgia, serif; max-width: 640px; margin: 40px auto; color: #1a2b22; line-height: 1.5; }
    h1 { font-size: 22px; border-bottom: 2px solid #0f6e52; padding-bottom: 6px; }
    h2 { font-size: 15px; color: #0f6e52; margin-top: 18px; }
    ul { padding-left: 18px; } li { margin-bottom: 3px; }
    .muted { color: #5a6b60; font-size: 12px; }
  </style></head><body>${rows.join('')}</body></html>`;
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  iframe.srcdoc = html;
  iframe.onload = () => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => iframe.remove(), 4000);
  };
}

export function PlaceIntelPanel({ point, onClose }: { point: { lng: number; lat: number } | null; onClose: () => void }) {
  const { data, isPending, isFetching, error } = useQuery<PlaceIntelData>({
    queryKey: ['place-intel', point?.lat?.toFixed(3), point?.lng?.toFixed(3)],
    enabled: !!point,
    staleTime: 5 * 60_000,
    retry: 1,
    queryFn: async () => {
      const r = await fetch(`/api/intel/place?lat=${point!.lat}&lon=${point!.lng}`);
      if (!r.ok) throw new Error(`Place Intel HTTP ${r.status}`);
      return r.json();
    },
  });

  // V3 Phase 11: the historical ERA5 record for this point (independent fetch,
  // the archive route owns its own caching + error contract)
  const hist = useQuery<ArchiveHistoryData>({
    queryKey: ['place-intel-history', point?.lat?.toFixed(2), point?.lng?.toFixed(2)],
    enabled: !!point,
    staleTime: 30 * 60_000,
    retry: 1,
    queryFn: async () => {
      const r = await fetch(`/api/watch/archive?lat=${point!.lat}&lon=${point!.lng}&years=30`);
      const j = (await r.json().catch(() => null)) as (ArchiveHistoryData & { error?: string }) | null;
      if (!r.ok || !j) throw new Error(j?.error ?? `Archive HTTP ${r.status}`);
      return j;
    },
  });

  // Archive pixel probe (Phase 11 depth): on-demand real GIBS pixel read for
  // this exact point. On demand because one probe fetches + decodes a 256 px
  // tile server-side and the briefing wave already carries ten sources.
  const [probeLayer, setProbeLayer] = useState('modis-terra-721');
  const [probeDate, setProbeDate] = useState('');
  const [probe, setProbe] = useState<PixelProbeState>({ status: 'idle' });
  const runPixelProbe = async () => {
    if (!point) return;
    setProbe({ status: 'loading' });
    try {
      const datePart = probeDate ? `&date=${probeDate}` : '';
      const r = await fetch(`/api/archive/pixel?lat=${point.lat}&lon=${point.lng}&layer=${probeLayer}${datePart}`);
      const j = (await r.json().catch(() => null)) as (PixelProbeResult & { error?: string }) | null;
      if (!r.ok || !j) {
        setProbe({ status: 'error', error: j?.error ?? `Archive pixel HTTP ${r.status}` });
        return;
      }
      setProbe({ status: 'done', result: j });
    } catch (err) {
      setProbe({ status: 'error', error: (err as Error).message });
    }
  };

  if (!point) return null;
  const d = data;

  return (
    <aside
      className="absolute right-2 top-2 bottom-16 z-40 w-full max-w-[400px] sm:w-[400px] flex flex-col bg-background/98 backdrop-blur border rounded-lg shadow-lg place-intel-panel"
      aria-label="Place Intel panel"
    >
      <div className="flex items-start justify-between gap-2 p-3 border-b">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <MapPin className="h-4 w-4 text-primary shrink-0" />
            <h2 className="text-sm font-semibold truncate font-display">
              {d?.place?.city ?? d?.place?.display ?? (isPending ? 'Locating...' : 'Unknown place')}
            </h2>
          </div>
          <p className="text-[11px] text-muted-foreground tnum">
            {point.lat.toFixed(4)}, {point.lng.toFixed(4)}
            {d?.elevation ? ` | ${d.elevation.elevationM} m` : ''}
            {d?.place?.country ? ` | ${d.place.country}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {data && (
            <ShareLinkButton
              kind="place_brief"
              label="Share Place Brief as a public link"
              iconOnly
              className="h-8 w-8"
              buildPayload={() => ({
                brief: {
                  lat: data.lat,
                  lon: data.lon,
                  placeName: (data.place?.city ?? data.place?.display ?? 'Unknown place').slice(0, 120),
                  radiusKm: data.radiusKm,
                  fetchedAt: data.fetchedAt,
                  elevationM: data.elevation?.elevationM ?? null,
                  weatherTempC: data.weather?.current?.tempC ?? null,
                  weatherWindKmh: data.weather?.current?.windKmh ?? null,
                  weatherPrecipMm: data.weather?.current?.precipMm ?? null,
                  floodReturnYears: (data.flood?.available
                    ? `${data.flood.risk ?? ''}: ${data.flood.sentence ?? ''}`
                    : data.flood?.note ?? 'n/a'
                  ).trim().slice(0, 120) || 'n/a',
                  climateScenario: (data.climate?.projections?.[0]?.period ?? '').slice(0, 60),
                  climateDelta: (data.climate?.projections ?? [])
                    .map((p) => `${p.period}: ${p.dTempC >= 0 ? '+' : ''}${p.dTempC} C, precip ${p.dPrecipPct >= 0 ? '+' : ''}${p.dPrecipPct}%`)
                    .join('; ')
                    .slice(0, 160),
                  quakeCount: data.hazards?.quakes?.length ?? 0,
                  gdacsCount: data.hazards?.gdacs?.length ?? 0,
                  volcanoCount: data.volcano?.volcanoes?.length ?? 0,
                  osmFeatureCount: data.osmFeatures?.total ?? 0,
                  crimeCensusTotal: data.crime?.available ? data.crime.total : null,
                  crimeCensusMonths: data.crime?.available ? data.crime.monthsUsed.join(',') : '',
                  archivePixelSensor: probe.status === 'done' && probe.result?.available ? probe.result.sensor : '',
                  archivePixelDate: probe.status === 'done' && probe.result?.available ? probe.result.date : '',
                  archivePixelNdvi: probe.status === 'done' && probe.result?.available ? probe.result.ndvi : null,
                  archivePixelRgb: probe.status === 'done' && probe.result?.available && probe.result.rgb ? probe.result.rgb.join(',') : '',
                  logisticsTotal: data.logistics && !data.logistics.infra.error ? data.logistics.infra.total : null,
                  logisticsCounts: data.logistics && !data.logistics.infra.error
                    ? [
                        `warehouses ${data.logistics.infra.counts.warehouses ?? 0}`,
                        `ports ${data.logistics.infra.counts.ports ?? 0}`,
                        `ferry ${data.logistics.infra.counts.ferryTerminals ?? 0}`,
                        `rail yards ${data.logistics.infra.counts.railYards ?? 0}`,
                        `airfields ${data.logistics.infra.counts.airfields ?? 0}`,
                      ].join(' | ').slice(0, 80)
                    : '',
                  logisticsGustsMaxKmh: data.logistics?.opsWeather?.available
                    ? Math.max(0, ...data.logistics.opsWeather.days.slice(0, 3).map((x) => x.gustsMaxKmh ?? 0))
                    : null,
                  logisticsMarineWaveM: data.logistics?.marine?.available ? data.logistics.marine.current.waveHeightM : null,
                  indoorFacilitiesTotal: data.indoor && !data.indoor.facilities.error && !data.indoor.facilities.softNote ? data.indoor.facilities.total : null,
                  indoorFacilitiesCounts: data.indoor && !data.indoor.facilities.error && !data.indoor.facilities.softNote
                    ? [
                        `airports ${data.indoor.facilities.counts.airports ?? 0}`,
                        `hospitals ${data.indoor.facilities.counts.hospitals ?? 0}`,
                        `malls ${data.indoor.facilities.counts.malls ?? 0}`,
                        `stadiums ${data.indoor.facilities.counts.stadiums ?? 0}`,
                        `universities ${data.indoor.facilities.counts.universities ?? 0}`,
                        `stations ${data.indoor.facilities.counts.stations ?? 0}`,
                      ].join(' | ').slice(0, 80)
                    : '',
                  indoorDetailTagged: data.indoor?.detail && !data.indoor.detail.error && !data.indoor.detail.softNote ? data.indoor.detail.indoorTagged : null,
                  indoorDetailMaxLevels: data.indoor?.detail && !data.indoor.detail.error && !data.indoor.detail.softNote ? data.indoor.detail.maxLevels : null,
                  insQuakesM45: data.insurance && !data.insurance.seismicity.error ? data.insurance.seismicity.counts.m45 : null,
                  insStrongestMag: data.insurance && !data.insurance.seismicity.error && data.insurance.seismicity.strongest ? data.insurance.seismicity.strongest.mag : null,
                  insRecordPrecipMm: data.insurance?.extremes?.recordPrecipMm ?? null,
                  insRecordGustKmh: data.insurance?.extremes?.recordGustKmh ?? null,
                  newsCount: data.news?.items?.length ?? 0,
                  sourceErrors: Object.entries(data.errors ?? {})
                    .slice(0, 10)
                    .map(([k, v]) => `${k}: ${String(v).slice(0, 60)}`),
                },
              })}
            />
          )}
          {data && (
            <Button variant="ghost" size="icon" aria-label="Export Place Brief as PDF" onClick={() => exportPdf(data, probe.status === 'done' ? probe.result ?? null : null)}>
              <Printer className="h-4 w-4" />
            </Button>
          )}
          <Button variant="ghost" size="icon" aria-label="Close Place Intel panel" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto scroll-slim p-3 space-y-4">
        {isPending && (
          <div className="space-y-3" aria-live="polite">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-16 w-full" />
            <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
              <Loader2 className="h-3 w-3 animate-spin" /> composing briefing from live sources...
            </p>
          </div>
        )}
        {error && (
          <div className="text-sm text-destructive">Place Intel request failed: {(error as Error).message}</div>
        )}
        {d && (
          <>
            {d.weather && (
              <Section icon={<CloudRain className="h-3.5 w-3.5" />} title="Weather now + next 24 h rain">
                <p className="tnum">
                  {d.weather.current.tempC ?? '?'} C, {d.weather.current.label ?? 'n/a'} | humidity {d.weather.current.humidityPct ?? '?'}% | wind {d.weather.current.windKmh ?? '?'} km/h
                </p>
                <div className="mt-2">
                  <RainBars hours={d.weather.next24h} />
                  <p className="text-[11px] text-muted-foreground mt-1">
                    rain next 24 h: {Math.round(d.weather.rainHours24 * 10) / 10} mm | 7 days: {Math.round(d.weather.rainDays7 * 10) / 10} mm | 16 days: {Math.round(d.weather.rainDays16 * 10) / 10} mm
                  </p>
                </div>
                <p className="text-[10px] text-muted-foreground mt-1">{d.weather.attribution}</p>
              </Section>
            )}

            {d.rainEnsemble?.meanDaily?.length ? (
              <Section icon={<Activity className="h-3.5 w-3.5" />} title="Rain prediction, model spread">
                <div className="space-y-1">
                  {d.rainEnsemble.meanDaily.filter((x) => (x.meanMm ?? 0) > 1).slice(0, 5).map((x) => (
                    <div key={x.date} className="flex items-center justify-between text-xs tnum">
                      <span>{x.date}</span>
                      <span className="flex items-center gap-2">
                        <span>{x.meanMm} mm</span>
                        <Badge variant={x.agree === 'high' ? 'default' : x.agree === 'medium' ? 'secondary' : 'outline'} className="h-4 px-1 text-[9px]">
                          {x.agree} agreement
                        </Badge>
                      </span>
                    </div>
                  ))}
                  {!d.rainEnsemble.meanDaily.some((x) => (x.meanMm ?? 0) > 1) && (
                    <p className="text-xs text-muted-foreground">No wet days above 1 mm in the 16-day model mean.</p>
                  )}
                </div>
                <p className="text-[10px] text-muted-foreground mt-1">{d.rainEnsemble.note}</p>
              </Section>
            ) : null}

            {d.flood && (
              <Section icon={<Waves className="h-3.5 w-3.5" />} title="Flood outlook (GloFAS)">
                {d.flood.available ? (
                  <>
                    <div className="flex items-center gap-2">
                      <Badge variant={d.flood.risk === 'high' ? 'destructive' : d.flood.risk === 'elevated' ? 'default' : 'outline'}>
                        {d.flood.risk}
                      </Badge>
                      <span className="text-xs">{d.flood.sentence}</span>
                    </div>
                    {d.flood.flaggedDays?.length ? (
                      <p className="text-[11px] text-muted-foreground mt-1">Days above 1.3x seasonal mean: {d.flood.flaggedDays.slice(0, 6).join(', ')}{d.flood.flaggedDays.length > 6 ? '...' : ''}</p>
                    ) : null}
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground">{d.flood.note}</p>
                )}
                <p className="text-[10px] text-muted-foreground mt-1">{d.flood.attribution}</p>
              </Section>
            )}

            <Section icon={<Globe2 className="h-3.5 w-3.5" />} title="Climate change at this place">
              {d.climate?.baseline ? (
                <>
                  <p className="tnum text-xs">
                    Baseline 1991-2020: {d.climate.baseline.tempC} C mean annual temp, {d.climate.baseline.precipMm} mm annual precip
                  </p>
                  <div className="mt-1.5 space-y-1">
                    {d.climate.projections.map((p) => (
                      <p key={p.period} className="tnum text-xs">
                        {p.period}: <span className={p.dTempC > 0 ? 'text-destructive' : ''}>{p.dTempC >= 0 ? '+' : ''}{p.dTempC} C</span>, precip {p.dPrecipPct >= 0 ? '+' : ''}{p.dPrecipPct}%
                      </p>
                    ))}
                  </div>
                  <p className="text-[10px] text-muted-foreground mt-1">{d.climate.modelNote}</p>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  CMIP6 section unavailable this request: {d.errors.climate ?? 'upstream daily quota exhausted (resets tomorrow)'}
                </p>
              )}
            </Section>

            {/* V3 PHASE 11: recorded history at this point (real ERA5 archive) */}
            <Section icon={<History className="h-3.5 w-3.5" />} title="Past climate, recorded history">
              {hist.isLoading ? (
                <p className="text-xs text-muted-foreground flex items-center gap-1.5"><Loader2 className="h-3 w-3 animate-spin" /> loading the ERA5 record...</p>
              ) : hist.error ? (
                <p className="text-[11px] text-muted-foreground break-words">Archive record unavailable this request: {hist.error instanceof Error ? hist.error.message : String(hist.error)}</p>
              ) : hist.data && hist.data.stats.months > 0 ? (
                <>
                  <p className="tnum text-xs">
                    {hist.data.stats.months} months of ERA5 reanalysis, {hist.data.start.slice(0, 7)} to {hist.data.end.slice(0, 7)}: average {hist.data.stats.avgTempC} C, {hist.data.stats.avgPrecipMm} mm/month
                  </p>
                  <p className="tnum text-xs mt-1">
                    First half vs second half of the window: <span className={hist.data.stats.tempChangeC !== null && hist.data.stats.tempChangeC > 0 ? 'text-destructive' : ''}>{hist.data.stats.tempChangeC !== null && hist.data.stats.tempChangeC >= 0 ? '+' : ''}{hist.data.stats.tempChangeC ?? 'n/a'} C</span>, precip {hist.data.stats.precipChangePct !== null && hist.data.stats.precipChangePct >= 0 ? '+' : ''}{hist.data.stats.precipChangePct ?? 'n/a'}%
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-1">
                    Warmest month {hist.data.stats.warmestMonth ? `${hist.data.stats.warmestMonth.date.slice(0, 7)} at ${hist.data.stats.warmestMonth.tempC} C` : 'n/a'} · wettest {hist.data.stats.wettestMonth ? `${hist.data.stats.wettestMonth.date.slice(0, 7)} at ${hist.data.stats.wettestMonth.precipMm} mm` : 'n/a'} · full interactive record in Time Machine
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-1">{hist.data.attribution}</p>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">No archive rows for this point.</p>
              )}
            </Section>

            {/* V3 PHASE 11: honest satellite-archive deep links (link-outs only, no pixel hosting claims) */}
            <Section icon={<Satellite className="h-3.5 w-3.5" />} title="Satellite archives at this point">
              <p className="text-[10px] text-muted-foreground mb-1.5">
                Earth Commons does not host or process satellite pixels. These open the official archives centered on this point; scene selection and download happen there.
              </p>
              <a
                href={`https://browser.dataspace.copernicus.eu/?zoom=11&lat=${point.lat.toFixed(3)}&lng=${point.lng.toFixed(3)}&themeId=DEFAULT-THEME`}
                target="_blank"
                rel="noopener noreferrer"
                className="block rounded-md border px-2 py-1.5 hover:bg-accent transition-colors"
              >
                <p className="text-xs font-medium">Copernicus Browser (ESA)</p>
                <p className="text-[10px] text-muted-foreground">Sentinel-1/2/3/5P and Landsat scenes around this point in the official ESA portal</p>
              </a>
              <a
                href={`https://worldview.earthdata.nasa.gov/?v=${(point.lng - 1).toFixed(2)},${(point.lat - 1).toFixed(2)},${(point.lng + 1).toFixed(2)},${(point.lat + 1).toFixed(2)}&t=${new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="block rounded-md border px-2 py-1.5 mt-1.5 hover:bg-accent transition-colors"
              >
                <p className="text-xs font-medium">NASA Worldview (Earthdata)</p>
                <p className="text-[10px] text-muted-foreground">Daily MODIS/VIIRS imagery around this point, yesterday's date, in NASA's own browser</p>
              </a>
            </Section>

            <Section icon={<TriangleAlert className="h-3.5 w-3.5" />} title={`Nearby hazards (${d.radiusKm} km)`}>
              {d.hazards?.quakes?.length ? (
                <ul className="space-y-0.5">
                  {d.hazards.quakes.map((q) => (
                    <li key={q.id} className="text-xs tnum">
                      M{q.magnitude ?? '?'} {q.distanceKm} km: {q.title}
                      {q.time ? `, ${new Date(q.time).toLocaleString()}` : ''}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">No M2.5+ earthquakes within the radius in the last 24 h (USGS).</p>
              )}
              {d.hazards?.gdacs?.length ? (
                <ul className="space-y-0.5 mt-1.5">
                  {d.hazards.gdacs.map((g) => (
                    <li key={g.kind + g.id} className="text-xs">
                      <Badge variant={g.alertLevel === 'Red' ? 'destructive' : 'outline'} className="h-4 px-1 text-[9px] mr-1">{g.kind}{g.alertLevel ? ` ${g.alertLevel}` : ''}</Badge>
                      {g.title}, {g.distanceKm} km
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground mt-1.5">No active GDACS events within the radius.</p>
              )}
              {d.hazards?.errors?.length ? (
                <p className="text-[10px] text-amber-600 mt-1">{d.hazards.errors.join(' | ')}</p>
              ) : null}
            </Section>

            {d.volcano && (
              <Section icon={<Mountain className="h-3.5 w-3.5" />} title="Volcano context">
                {d.volcano.found ? (
                  <ul className="space-y-0.5">
                    {d.volcano.volcanoes.map((v, i) => (
                      <li key={v.name + i} className="text-xs">
                        {v.name}{v.elevationM ? ` (${v.elevationM} m)` : ''}{v.distanceKm != null ? `, ${v.distanceKm} km` : ''}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-muted-foreground">No mapped volcano within 50 km (OSM natural=volcano via Overpass).</p>
                )}
                {d.volcano.error && (
                  <p className="text-[10px] text-amber-600 mt-1">Volcano proximity lookup failed: {d.volcano.error}</p>
                )}
                {d.volcano.found && <p className="text-[10px] text-muted-foreground mt-1">{d.volcano.predictabilityNote}</p>}
              </Section>
            )}

            {d.osmFeatures && (
              <Section icon={<MapPin className="h-3.5 w-3.5" />} title={`OSM features within ${d.osmFeatures.radiusKm} km`}>
                {d.osmFeatures.error ? (
                  <p className="text-xs text-amber-600">OSM feature census failed this request: {d.osmFeatures.error}</p>
                ) : d.osmFeatures.total === 0 ? (
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground">Nothing mapped in this radius yet: genuinely empty in OpenStreetMap here.</p>
                    {d.osmFeatures.softNote && <p className="text-[10px] text-amber-600">{d.osmFeatures.softNote}</p>}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap gap-1">
                      {([
                        ['amenity', 'amenities'], ['buildings', 'buildings'], ['railStops', 'rail stops'],
                        ['tourism', 'tourism'], ['historic', 'historic'], ['power', 'power'],
                        ['manMade', 'infrastructure'], ['airfields', 'airfields'],
                      ] as [string, string][]).filter(([k]) => (d.osmFeatures?.counts[k] ?? 0) > 0).map(([k, label]) => (
                        <Badge key={k} variant="secondary" className="text-[10px] gap-1">
                          {d.osmFeatures?.counts[k]} {label}
                        </Badge>
                      ))}
                    </div>
                    {d.osmFeatures.truncated && (
                      <p className="text-[10px] text-amber-600">Result capped at 300 elements, counts are a floor not an exact total.</p>
                    )}
                    {Object.values(d.osmFeatures.groups).flat().filter((x) => x.name).sort((a, b) => a.distanceKm - b.distanceKm).slice(0, 6).map((x, i) => (
                      <p key={x.name + i} className="text-xs">
                        {x.name} <span className="text-[10px] text-muted-foreground">({x.kind}, {x.distanceKm} km)</span>
                      </p>
                    ))}
                  </div>
                )}
                <p className="text-[10px] text-muted-foreground mt-1">Live OpenStreetMap census via Overpass (ODbL): amenities, tourism, historic, infrastructure, power, rail stops, airfields, buildings.</p>
              </Section>
            )}

            {d.logistics && (
              <Section icon={<Truck className="h-3.5 w-3.5" />} title={`Logistics and freight within ${d.logistics.infra.radiusKm} km`}>
                {d.logistics.infra.error ? (
                  <p className="text-xs text-amber-600">Infrastructure census failed this request: {d.logistics.infra.error}</p>
                ) : d.logistics.infra.total === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No mapped warehouses, port land, ferry terminals, freight rail yards or airfields in this radius: zero mapped features here, not zero reality (OSM coverage varies).
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap gap-1">
                      {([
                        ['warehouses', 'warehouses'], ['ports', 'port areas'], ['ferryTerminals', 'ferry terminals'],
                        ['railYards', 'rail yards'], ['airfields', 'airfields'],
                      ] as [string, string][]).filter(([k]) => (d.logistics?.infra.counts[k] ?? 0) > 0).map(([k, label]) => (
                        <Badge key={k} variant="secondary" className="text-[10px] gap-1">
                          {d.logistics?.infra.counts[k]} {label}
                        </Badge>
                      ))}
                    </div>
                    {d.logistics.infra.truncated && (
                      <p className="text-[10px] text-amber-600">Result capped at 300 elements: counts are a floor, not an exact total.</p>
                    )}
                    {Object.values(d.logistics.infra.groups).flat().sort((a, b) => a.distanceKm - b.distanceKm).slice(0, 6).map((x, i) => (
                      <p key={x.group + x.name + i} className="text-xs">
                        {x.name} <span className="text-[10px] text-muted-foreground">({x.kind}, {x.distanceKm} km)</span>
                      </p>
                    ))}
                  </div>
                )}
                {d.logistics.opsWeather?.available ? (
                  <div className="mt-2">
                    <p className="text-xs tnum">
                      Ops weather: wind {d.logistics.opsWeather.current.windKmh ?? '?'} km/h, gusts {d.logistics.opsWeather.current.gustsKmh ?? '?'} km/h now; daily max gusts next 3 days: {d.logistics.opsWeather.days.slice(0, 3).map((x) => x.gustsMaxKmh ?? '?').join(' / ')} km/h
                    </p>
                    {d.logistics.opsWeather.opsNote && (
                      <p className="text-[10px] text-amber-600 mt-1">{d.logistics.opsWeather.opsNote}</p>
                    )}
                  </div>
                ) : d.logistics.opsWeather && !d.logistics.opsWeather.available ? (
                  <p className="text-[10px] text-amber-600 mt-2">Ops weather unavailable this request: {d.logistics.opsWeather.reason}</p>
                ) : null}
                {d.logistics.marine?.available ? (
                  <div className="mt-2">
                    <p className="text-xs tnum">
                      Sea state, nearest marine grid cell: wave {d.logistics.marine.current.waveHeightM ?? '?'} m, period {d.logistics.marine.current.wavePeriodS ?? '?'} s, sea surface {d.logistics.marine.current.seaSurfaceTempC ?? '?'} C
                    </p>
                    {d.logistics.marine.opsNote && (
                      <p className="text-[10px] text-amber-600 mt-1">{d.logistics.marine.opsNote}</p>
                    )}
                    <p className="text-[10px] text-muted-foreground mt-1">7-day wave max: {d.logistics.marine.daily.slice(0, 7).map((x) => `${x.date.slice(5)} ${x.waveHeightMaxM ?? '?'}`).join(' / ')} m</p>
                  </div>
                ) : d.logistics.marine && !d.logistics.marine.available ? (
                  <p className="text-[10px] text-muted-foreground mt-2">{d.logistics.marine.reason}</p>
                ) : null}
                <p className="text-[10px] text-muted-foreground mt-1">{d.logistics.coverageNote}</p>
              </Section>
            )}

            {d.indoor && (
              <Section icon={<DoorOpen className="h-3.5 w-3.5" />} title={`Indoor mapping, facilities within ${d.indoor.facilities.radiusKm} km`}>
                {d.indoor.facilities.error ? (
                  <p className="text-xs text-amber-600">Facility census failed this request: {d.indoor.facilities.error}</p>
                ) : d.indoor.facilities.total === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No mapped airports, hospitals, malls, stadiums, universities or stations in this radius: zero mapped features here, not zero reality (OSM coverage varies).
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap gap-1">
                      {([
                        ['airports', 'airports'], ['hospitals', 'hospitals and clinics'], ['malls', 'malls'],
                        ['stadiums', 'stadiums'], ['universities', 'universities'], ['stations', 'stations'],
                      ] as [string, string][]).filter(([k]) => (d.indoor?.facilities.counts[k] ?? 0) > 0).map(([k, label]) => (
                        <Badge key={k} variant="secondary" className="text-[10px] gap-1">
                          {d.indoor?.facilities.counts[k]} {label}
                        </Badge>
                      ))}
                    </div>
                    {d.indoor.facilities.truncated && (
                      <p className="text-[10px] text-amber-600">Result capped at 300 elements: counts are a floor, not an exact total.</p>
                    )}
                    {d.indoor.facilities.softNote && (
                      <p className="text-[10px] text-amber-600">{d.indoor.facilities.softNote}</p>
                    )}
                    {Object.values(d.indoor.facilities.groups).flat().sort((a, b) => a.distanceKm - b.distanceKm).slice(0, 6).map((x, i) => (
                      <p key={x.group + x.name + i} className="text-xs">
                        {x.name} <span className="text-[10px] text-muted-foreground">({x.kind}, {x.distanceKm} km)</span>
                      </p>
                    ))}
                  </div>
                )}
                {d.indoor.detail && !d.indoor.detail.error ? (
                  <div className="mt-2">
                    <p className="text-xs tnum">
                      Indoor detail within {d.indoor.detail.radiusM} m: {d.indoor.detail.indoorTagged} indoor-tagged, {d.indoor.detail.levelTagged} level-tagged, {d.indoor.detail.roomTagged} room-tagged features, {d.indoor.detail.multiLevelBuildings} multi-level mapped buildings
                      {d.indoor.detail.maxLevels != null ? `, deepest mapped stack ${d.indoor.detail.maxLevels} levels` : ''}
                    </p>
                    {d.indoor.detail.truncated && (
                      <p className="text-[10px] text-amber-600 mt-1">Result capped at 200 elements: counts are a floor.</p>
                    )}
                    {d.indoor.detail.softNote && (
                      <p className="text-[10px] text-amber-600 mt-1">{d.indoor.detail.softNote}</p>
                    )}
                  </div>
                ) : d.indoor.detail?.error ? (
                  <p className="text-[10px] text-amber-600 mt-2">Indoor detail probe failed this request: {d.indoor.detail.error}</p>
                ) : null}
                <p className="text-[10px] text-muted-foreground mt-1">{d.indoor.coverageNote}</p>
              </Section>
            )}

            {d.insurance && (
              <Section icon={<Umbrella className="h-3.5 w-3.5" />} title={`Insurance and risk screening, seismicity ${d.insurance.seismicity.radiusKm} km`}>
                {d.insurance.seismicity.error ? (
                  <p className="text-xs text-amber-600">Seismicity failed this request: {d.insurance.seismicity.error}</p>
                ) : (
                  <div className="space-y-1.5">
                    <p className="text-xs tnum">
                      {d.insurance.seismicity.counts.m45 ?? '?'} quakes M4.5+, {d.insurance.seismicity.counts.m60 ?? '?'} M6+, {d.insurance.seismicity.counts.m70 ?? '?'} M7+ in {d.insurance.seismicity.years} years
                      {d.insurance.seismicity.strongest ? `, strongest M${d.insurance.seismicity.strongest.mag}${d.insurance.seismicity.strongest.date ? ` on ${d.insurance.seismicity.strongest.date}` : ''}` : ''}
                    </p>
                    {d.insurance.seismicity.strongest?.place && (
                      <p className="text-[10px] text-muted-foreground">{d.insurance.seismicity.strongest.place}</p>
                    )}
                    <p className="text-[10px] text-muted-foreground">Historical base rate from USGS, not a forecast.</p>
                  </div>
                )}
                {d.insurance.extremes ? (
                  <div className="mt-2">
                    <p className="text-xs tnum">
                      Record daily rain {d.insurance.extremes.recordPrecipMm ?? '?'} mm ({d.insurance.extremes.recordPrecipDate ?? '?'}), record gust {d.insurance.extremes.recordGustKmh ?? '?'} km/h ({d.insurance.extremes.recordGustDate ?? '?'})
                    </p>
                    <p className="text-[10px] text-muted-foreground mt-1">
                      Annual max daily rain, last 10 years: {d.insurance.extremes.annualMaxPrecipMm.slice(-10).map((a) => `${a.year} ${a.mm}`).join(' / ')} mm
                    </p>
                    {d.insurance.extremes.gustReason && (
                      <p className="text-[10px] text-amber-600 mt-1">{d.insurance.extremes.gustReason}</p>
                    )}
                    <p className="text-[10px] text-muted-foreground mt-1">{d.insurance.extremes.gridNote}</p>
                  </div>
                ) : (
                  <p className="text-[10px] text-amber-600 mt-2">Record extremes unavailable this request (ERA5 archive fetch failed, see server log).</p>
                )}
                {d.insurance.live && (
                  <p className="text-xs tnum mt-2">
                    Live overlay: {d.insurance.live.quakes24h} quakes M2.5+ in the 24 h feed, {d.insurance.live.gdacs} GDACS events within the {d.radiusKm} km radius
                  </p>
                )}
                <p className="text-[10px] text-muted-foreground mt-1">{d.insurance.coverageNote}</p>
              </Section>
            )}

            {d.crime && (
              <Section icon={<Shield className="h-3.5 w-3.5" />} title={d.crime.available ? `Street crime census (UK), ${d.crime.monthsUsed[0] ?? ''}` : 'Street crime census (UK)'}>
                {d.crime.available && d.crime.total > 0 ? (
                  <div className="space-y-1.5">
                    <p className="text-xs">
                      <span className="font-semibold">{d.crime.total}</span> recorded crimes within 1 mile in the {d.crime.monthsUsed.length}-month window
                      {d.crime.trendPct != null && (
                        <span> ({d.crime.trendPct >= 0 ? '+' : ''}{d.crime.trendPct}% latest vs oldest month)</span>
                      )}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {d.crime.categories.slice(0, 6).map((c) => (
                        <Badge key={c.category} variant="secondary" className="text-[10px] gap-1">
                          {c.label} {c.count}
                        </Badge>
                      ))}
                    </div>
                    {d.crime.hotspots.length > 0 && (
                      <div>
                        <p className="text-[11px] font-medium text-muted-foreground">H3 hex hotspots (res {d.crime.hexResolution}, ~{d.crime.hexAreaKm2} km2 each)</p>
                        {d.crime.hotspots.map((h) => (
                          <p key={h.cell} className="text-xs">
                            {h.count} crimes ({h.sharePct}%){h.sampleStreet ? <span className="text-[10px] text-muted-foreground"> near {h.sampleStreet}</span> : null}
                          </p>
                        ))}
                      </div>
                    )}
                    {d.crime.unpublishedMonths.length > 0 && (
                      <p className="text-[10px] text-amber-600">Months {d.crime.unpublishedMonths.join(', ')} returned no records (either not yet published or genuinely none here): excluded from the trend, shown as honest zeros.</p>
                    )}
                  </div>
                ) : d.crime.available ? (
                  <p className="text-xs text-muted-foreground">No recorded crimes in this radius for the queried months (honest zero, source live).</p>
                ) : (
                  <p className="text-xs text-muted-foreground">{d.crime.reason}</p>
                )}
                {d.crime.error && <p className="text-[10px] text-amber-600 mt-1">Crime census failed this request: {d.crime.error}</p>}
                <p className="text-[10px] text-muted-foreground mt-1">{d.crime.coverageNote}</p>
                <p className="text-[10px] text-muted-foreground">Source: {d.crime.source}.</p>
              </Section>
            )}

            <Section icon={<Satellite className="h-3.5 w-3.5" />} title="Archive pixel probe">
              <p className="text-[10px] text-muted-foreground">
                Reads the exact NASA GIBS satellite pixel under this point for a past date, server-side: real color, and a real NDVI from the bands 7-2-1 composite. Never a placeholder.
              </p>
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                <select
                  value={probeLayer}
                  onChange={(e) => setProbeLayer(e.target.value)}
                  className="h-7 rounded-md border bg-background text-[11px] px-1.5"
                  aria-label="Satellite layer"
                >
                  <option value="modis-terra-721">MODIS Terra 7-2-1 (NDVI)</option>
                  <option value="modis-terra-true">MODIS Terra true color</option>
                  <option value="viirs-noaa20-true">VIIRS NOAA-20 true color (recent)</option>
                </select>
                <input
                  type="date"
                  value={probeDate}
                  onChange={(e) => setProbeDate(e.target.value)}
                  className="h-7 rounded-md border bg-background text-[11px] px-1.5"
                  aria-label="Probe date (empty: layer default)"
                />
                <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={runPixelProbe} disabled={probe.status === 'loading'}>
                  {probe.status === 'loading' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Satellite className="h-3 w-3" />}
                  Probe pixel
                </Button>
              </div>
              {probe.status === 'error' && <p className="text-xs text-amber-600 mt-1.5">{probe.error}</p>}
              {probe.status === 'done' && probe.result && (
                <div className="space-y-1 mt-1.5">
                  {probe.result.available && probe.result.rgb ? (
                    <>
                      <div className="flex items-center gap-2">
                        <span className="h-6 w-6 rounded border shrink-0" style={{ backgroundColor: `rgb(${probe.result.rgb.join(',')})` }} aria-hidden="true" />
                        <p className="text-xs">
                          rgb({probe.result.rgb.join(', ')}) at {probe.result.lat.toFixed(3)}, {probe.result.lon.toFixed(3)} on {probe.result.date}
                        </p>
                      </div>
                      {probe.result.ndvi != null && (
                        <p className="text-xs">
                          NDVI <span className="font-semibold">{probe.result.ndvi.toFixed(2)}</span> from {probe.result.sensor}
                        </p>
                      )}
                      {probe.result.qualityNotes.map((n, i) => (
                        <p key={i} className="text-[10px] text-amber-600">{n}</p>
                      ))}
                      {probe.result.ndviFormula && <p className="text-[10px] text-muted-foreground">{probe.result.ndviFormula}</p>}
                      <p className="text-[10px] text-muted-foreground">
                        {probe.result.resolutionNote} | tile z{probe.result.tile.z}/{probe.result.tile.x}/{probe.result.tile.y} | upstream {probe.result.upstream.status} in {probe.result.upstream.latencyMs} ms{probe.result.cached ? ' | cached' : ''}
                      </p>
                    </>
                  ) : (
                    <p className="text-xs text-amber-600">{probe.result.reason}</p>
                  )}
                </div>
              )}
            </Section>

            <Section icon={<Newspaper className="h-3.5 w-3.5" />} title="Recent local news">
              {d.news?.items?.length ? (
                <ul className="space-y-1">
                  {d.news.items.slice(0, 6).map((n, i) => (
                    <li key={n.url + i} className="text-xs">
                      <a href={n.url} target="_blank" rel="noreferrer" className="hover:underline">
                        {n.title}
                      </a>
                      <span className="text-[10px] text-muted-foreground"> {n.domain ?? ''}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No headlines returned{d.news?.window ? ` (searched last ${d.news.window})` : ''}: {d.news?.error ?? 'nothing found'}
                </p>
              )}
              <p className="text-[10px] text-muted-foreground mt-1">{d.news?.attribution}</p>
            </Section>

            <Separator />
            <p className="text-[10px] text-muted-foreground">
              Composed {new Date(d.fetchedAt).toLocaleString()}{d.cached ? ' (cached, up to 10 min old)' : ''}
              {isFetching ? ' | refreshing...' : ''}
              {Object.keys(d.errors).length ? ` | sections down: ${Object.keys(d.errors).join(', ')}` : ''}
              . Screening-grade briefing from open data, not an official warning product: confirm with your national meteorological or disaster management authority.
            </p>
          </>
        )}
      </div>
    </aside>
  );
}
