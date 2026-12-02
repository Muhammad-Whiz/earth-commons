import { NextRequest, NextResponse } from 'next/server';
import * as turf from '@turf/turf';
import { createRequire } from 'node:module';
import type { Feature, FeatureCollection, Geometry, GeoJSON } from 'geojson';
import { rateLimit, sweepIfNeeded } from '@/lib/api-guard';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GIS LAB computation endpoint. All heavy geometry runs here, server side,
 * via turf.js on plain WGS84 lon/lat. Honesty rules:
 * - every op reports the actual method in meta.formula
 * - approximations are labeled (buffer is a geodesic approximation, voronoi
 *   and boolean overlays are planar in lon/lat, reproject-info does not
 *   actually reproject anything)
 * - bad input gets a 400 with a truthful message, never a fake result
 */

// turf does not export its version at runtime; read it from package.json.
const TURF_VERSION: string = (() => {
  try {
    const req = createRequire(import.meta.url);
    const pkg = req('@turf/turf/package.json') as { version?: string };
    return pkg.version ?? '7';
  } catch {
    return '7';
  }
})();

const ATTRIBUTION = `turf.js ${TURF_VERSION} (MIT), WGS84; buffer uses geodesic approximation`;

const MAX_BODY_CHARS = 8_000_000;
const RATE_LIMIT_PER_MIN = 30;

type OpId =
  | 'buffer'
  | 'intersect'
  | 'union'
  | 'difference'
  | 'dissolve'
  | 'voronoi'
  | 'pointOnSurface'
  | 'centroid'
  | 'area'
  | 'length'
  | 'simplify'
  | 'bbox'
  | 'convex'
  | 'reproject-info';

const OPS: Set<string> = new Set<OpId>([
  'buffer', 'intersect', 'union', 'difference', 'dissolve', 'voronoi',
  'pointOnSurface', 'centroid', 'area', 'length', 'simplify', 'bbox',
  'convex', 'reproject-info',
]);

/** The actual method behind each op, reported verbatim in meta.formula. */
const FORMULAS: Record<OpId, string> = {
  buffer: 'turf.buffer: geodesic ring approximation around each vertex on the WGS84 ellipsoid (radius scaled from km to degrees by latitude); output planar polygon in lon/lat',
  intersect: 'turf.intersect: planar boolean overlay via polygon-clipping (Martinez-Rueda sweep) in the flat lon/lat frame; curves of the ellipsoid are ignored',
  union: 'turf.union: planar boolean overlay via polygon-clipping (Martinez-Rueda sweep) in the flat lon/lat frame',
  difference: 'turf.difference: planar clip of the first polygon by the subsequent ones via polygon-clipping (Martinez-Rueda) in the flat lon/lat frame',
  dissolve: 'turf.dissolve: topology-aware polygon merge that removes shared edges; line input is merged instead via turf.combine into a single MultiLineString',
  voronoi: 'turf.voronoi: d3-delaunay Voronoi tessellation in the planar lon/lat frame; not geodesic, cells distort near poles and at world scale',
  pointOnSurface: 'turf.pointOnFeature per feature: representative point guaranteed on the feature surface (turf v7 replacement for the old pointOnSurface)',
  centroid: 'turf.centroid: unweighted arithmetic mean of all vertex coordinates (the centroid of mass of the vertices, not of the surface area)',
  area: 'turf.area: geodesic polygon area by spherical excess on a sphere of radius 6371.0088 km (turf earthRadius = 6371008.8 m)',
  length: 'turf.length: haversine distance between consecutive vertices summed along the line, on a sphere of radius 6371.0088 km; no curve interpolation',
  simplify: 'turf.simplify: Douglas-Peucker line simplification (simplify-js) run in degree units of lon/lat; highQuality enables the iterative topology-preserving variant',
  bbox: 'turf.bbox: minimum and maximum of raw coordinate extremes (axis-aligned in lon/lat); width is a haversine distance along the min-latitude (south) edge and height along the min-longitude (west) meridian; for datasets spanning more than 180 degrees of longitude this width figure is not meaningful; read spanLonDeg instead',
  convex: 'turf.convex: monotone-chain convex hull in the planar lon/lat frame (concavity parameter permits a concave hull)',
  'reproject-info': 'no reprojection is performed: geodesic area by spherical excess + haversine perimeter + vertex mean centroid on raw WGS84 lon/lat (EPSG:4326)',
};

// ---------- structural GeoJSON validation (parse + basic check) ----------

const GEOM_TYPES = new Set([
  'Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon',
]);

function isPosition(p: unknown): boolean {
  return (
    Array.isArray(p) &&
    (p.length === 2 || p.length === 3) &&
    p.every((n) => typeof n === 'number' && Number.isFinite(n))
  );
}

/** depth = array levels above the position list (0 = array of positions). */
function checkCoords(c: unknown, depth: number): boolean {
  if (!Array.isArray(c)) return false;
  if (depth === 0) return c.length > 0 && c.every(isPosition);
  return c.every((x) => checkCoords(x, depth - 1));
}

const COORD_NESTING: Record<string, number> = {
  MultiPoint: 0, LineString: 0, MultiLineString: 1, Polygon: 1, MultiPolygon: 2,
};

const ALL_TYPES = new Set([...GEOM_TYPES, 'GeometryCollection', 'Feature', 'FeatureCollection']);

function isGeoJSON(x: unknown): boolean {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return false;
  const t = (x as { type?: unknown }).type;
  if (typeof t !== 'string' || !ALL_TYPES.has(t)) return false;
  if (t === 'FeatureCollection') {
    const feats = (x as { features?: unknown }).features;
    return Array.isArray(feats) && feats.length > 0 && feats.every((f) => isGeoJSON(f) && (f as { type?: unknown }).type === 'Feature');
  }
  if (t === 'Feature') {
    const g = (x as { geometry?: unknown }).geometry;
    return g === null || isGeoJSON(g);
  }
  if (t === 'GeometryCollection') {
    const gs = (x as { geometries?: unknown }).geometries;
    return Array.isArray(gs) && gs.length > 0 && gs.every((g) => isGeoJSON(g) && GEOM_TYPES.has((g as { type?: unknown }).type as string));
  }
  if (t === 'Point') return isPosition((x as { coordinates?: unknown }).coordinates);
  return checkCoords((x as { coordinates?: unknown }).coordinates, COORD_NESTING[t]);
}

// ---------- vertex counting and summaries ----------

function countVertices(x: GeoJSON): number {
  let n = 0;
  const visitCoords = (c: unknown): void => {
    if (!Array.isArray(c)) return;
    if (c.length > 0 && typeof c[0] === 'number') { n += 1; return; }
    for (const child of c) visitCoords(child);
  };
  const visitGeom = (g: unknown): void => {
    if (!g || typeof g !== 'object') return;
    const gg = g as { type?: string; coordinates?: unknown; geometries?: unknown };
    if (gg.type === 'GeometryCollection' && Array.isArray(gg.geometries)) {
      for (const sub of gg.geometries) visitGeom(sub);
      return;
    }
    if (gg.type === 'Point') { n += 1; return; }
    visitCoords(gg.coordinates);
  };
  const xx = x as { type?: string; geometry?: unknown; features?: unknown[] };
  if (xx.type === 'FeatureCollection') {
    for (const f of xx.features ?? []) visitGeom((f as { geometry?: unknown }).geometry);
  } else if (xx.type === 'Feature') {
    visitGeom(xx.geometry);
  } else {
    visitGeom(xx);
  }
  return n;
}

/** "FeatureCollection[3 x Polygon]" style summary for meta.inputType. */
function describeGeoJSON(x: GeoJSON): string {
  const geomCounts = new Map<string, number>();
  const visitGeom = (g: { type?: string } | null | undefined): void => {
    if (!g) return;
    if (g.type === 'GeometryCollection') {
      for (const sub of (g as unknown as { geometries: { type?: string }[] }).geometries) visitGeom(sub);
      return;
    }
    if (g.type) geomCounts.set(g.type, (geomCounts.get(g.type) ?? 0) + 1);
  };
  const xx = x as { type?: string; geometry?: { type?: string } | null; features?: { geometry?: { type?: string } | null }[] };
  if (xx.type === 'FeatureCollection') {
    for (const f of xx.features ?? []) visitGeom(f.geometry ?? null);
  } else if (xx.type === 'Feature') {
    visitGeom(xx.geometry ?? null);
  } else {
    visitGeom(xx as { type?: string });
  }
  const inner = [...geomCounts.entries()].sort((x, y) => y[1] - x[1])
    .map(([t, c]) => `${c} x ${t}`).join(', ');
  return `${xx.type}[${inner || 'empty'}]`;
}

function featuresOf(x: GeoJSON): Feature[] {
  if (x.type === 'FeatureCollection') return x.features as Feature[];
  if (x.type === 'Feature') return [x as Feature];
  return [{ type: 'Feature', properties: {}, geometry: x as Geometry }];
}

function asFC(x: GeoJSON): FeatureCollection {
  if (x.type === 'FeatureCollection') return x as FeatureCollection;
  return { type: 'FeatureCollection', features: featuresOf(x) };
}

/** Wrap any op output into a predictable FeatureCollection for the client renderer. */
function toFCOut(out: unknown): FeatureCollection | null {
  if (!out) return null;
  return asFC(out as GeoJSON);
}

function geomTypeOf(f: Feature): string | null {
  const g = f.geometry as { type?: string } | null;
  if (!g || typeof g.type !== 'string') return null;
  return g.type;
}

function isPolygonal(f: Feature): boolean {
  const t = geomTypeOf(f);
  return t === 'Polygon' || t === 'MultiPolygon';
}

function hasPolygons(feats: Feature[]): boolean {
  return feats.length > 0 && feats.every(isPolygonal);
}

function flattenPoints(feats: Feature[]): FeatureCollection {
  const pts: Feature[] = [];
  for (const f of feats) {
    const g = f.geometry as { type?: string; coordinates?: unknown } | null;
    if (!g) continue;
    if (g.type === 'Point') pts.push(f);
    else if (g.type === 'MultiPoint') {
      for (const pos of (g.coordinates as number[][])) {
        pts.push({ type: 'Feature', properties: f.properties ?? {}, geometry: { type: 'Point', coordinates: pos } });
      }
    }
  }
  return { type: 'FeatureCollection', features: pts } as unknown as FeatureCollection;
}

function round(n: number, digits = 3): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

function numParam(params: Record<string, number | string> | undefined, key: string, def: number, min: number, max: number): number {
  const raw = params?.[key];
  if (raw === undefined || raw === null || raw === '') return def;
  const v = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(v)) throw new Error(`param "${key}" must be a finite number, got "${String(raw)}"`);
  if (v < min || v > max) throw new Error(`param "${key}" out of range: ${v} (allowed ${min} to ${max})`);
  return v;
}

// ---------- op runner ----------

interface RunOut { result: FeatureCollection | null; numeric: Record<string, number> | null }

function polygonOverlayError(op: string, extra: string): Error {
  return new Error(`${op} is a polygon overlay: every feature must be Polygon or MultiPolygon. ${extra}`);
}

function runOp(op: OpId, a: GeoJSON, b: GeoJSON | null, params: Record<string, number | string> | undefined): RunOut {
  const aFeats = featuresOf(a);
  const aFC = asFC(a);
  switch (op) {
    case 'buffer': {
      const distKm = numParam(params, 'distKm', 50, 0.01, 5000);
      const steps = numParam(params, 'steps', 8, 4, 128);
      const out = turf.buffer(aFC, distKm, { units: 'kilometers', steps: Math.round(steps) });
      if (!out) return { result: null, numeric: null };
      const fc = toFCOut(out);
      if (!fc) return { result: null, numeric: null };
      return {
        result: fc,
        numeric: {
          distKm: round(distKm),
          areaSqkm: round(turf.area(fc) / 1e6, 2),
          featureCountOut: fc.features.length,
        },
      };
    }
    case 'intersect': {
      if (!b) throw new Error('intersect needs a second input B (a polygon layer); load sample B or chain the previous result into B');
      const feats = [...aFeats, ...featuresOf(b)];
      if (!hasPolygons(feats)) {
        throw polygonOverlayError('intersect', 'Lines (rivers, plate boundaries) must be converted first: run buffer on the line layer and chain the result in as A.');
      }
      const out = turf.intersect(turf.featureCollection(feats as Feature[] as never));
      if (!out) return { result: null, numeric: null };
      const fc = toFCOut(out);
      if (!fc) return { result: null, numeric: null };
      return {
        result: fc,
        numeric: {
          areaSqkm: round(turf.area(fc) / 1e6, 2),
          featureCountIn: feats.length,
          featureCountOut: fc.features.length,
        },
      };
    }
    case 'union': {
      const feats = [...aFeats, ...(b ? featuresOf(b) : [])];
      if (!hasPolygons(feats)) {
        throw polygonOverlayError('union', 'For merging lines, use dissolve (it falls back to a combine-based line merge).');
      }
      const out = turf.union(turf.featureCollection(feats as Feature[] as never));
      if (!out) return { result: null, numeric: null };
      const fc = toFCOut(out);
      if (!fc) return { result: null, numeric: null };
      return {
        result: fc,
        numeric: {
          areaSqkm: round(turf.area(fc) / 1e6, 2),
          featureCountIn: feats.length,
          featureCountOut: fc.features.length,
        },
      };
    }
    case 'difference': {
      if (!b) throw new Error('difference needs a second input B (the eraser layer); load sample B or chain the previous result into B');
      const feats = [...aFeats, ...featuresOf(b)];
      if (!hasPolygons(feats)) {
        throw polygonOverlayError('difference', 'The first feature is clipped by all subsequent ones.');
      }
      const out = turf.difference(turf.featureCollection(feats as Feature[] as never));
      if (!out) return { result: null, numeric: null };
      const fc = toFCOut(out);
      if (!fc) return { result: null, numeric: null };
      return {
        result: fc,
        numeric: {
          areaSqkm: round(turf.area(fc) / 1e6, 2),
          featureCountIn: feats.length,
          featureCountOut: fc.features.length,
        },
      };
    }
    case 'dissolve': {
      const lineFeats = aFeats.filter((f) => {
        const t = geomTypeOf(f);
        return t === 'LineString' || t === 'MultiLineString';
      });
      if (lineFeats.length > 0 && lineFeats.length === aFeats.length) {
        // Honest fallback: PB2002 plates ship as boundary lines, not plate polygons.
        const combined = turf.combine(turf.featureCollection(lineFeats as never));
        const merged = combined.features[0] ?? null;
        if (!merged) return { result: null, numeric: null };
        return {
          result: { type: 'FeatureCollection', features: [merged] },
          numeric: { featureCountIn: lineFeats.length, featureCountOut: 1, lineLengthKm: round(turf.length(merged, { units: 'kilometers' }), 2) },
        };
      }
      if (!hasPolygons(aFeats)) {
        throw new Error('dissolve expects Polygon or MultiPolygon features; line-only input is merged via combine instead (see the plates lab). Mixed inputs are rejected.');
      }
      const groupBy = params?.groupBy;
      const out = typeof groupBy === 'string' && groupBy.trim()
        ? turf.dissolve(turf.featureCollection(aFeats as never), { propertyName: groupBy.trim() })
        : turf.dissolve(turf.featureCollection(aFeats as never));
      const fc = toFCOut(out);
      if (!fc) return { result: null, numeric: null };
      return {
        result: fc,
        numeric: {
          featureCountIn: aFeats.length,
          featureCountOut: fc.features.length,
          areaSqkm: round(turf.area(fc) / 1e6, 2),
        },
      };
    }
    case 'voronoi': {
      const ptsFC = flattenPoints(aFeats);
      let pts = ptsFC.features;
      if (pts.length === 0) throw new Error('voronoi needs Point (or MultiPoint) input; this layer has none');
      let bbox: [number, number, number, number];
      let dropped = 0;
      const raw = params?.bbox;
      if (typeof raw === 'string' && raw.trim()) {
        const parts = raw.split(',').map((s) => Number(s.trim()));
        if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
          throw new Error('param "bbox" must be "minX,minY,maxX,maxY" as four finite numbers');
        }
        if (parts[0] >= parts[2] || parts[1] >= parts[3]) throw new Error('param "bbox" must satisfy minX < maxX and minY < maxY');
        bbox = [parts[0], parts[1], parts[2], parts[3]];
        // d3-voronoi returns undefined cells for seeds outside the frame, which
        // would crash the op: drop them and report the count honestly.
        const inside = pts.filter((f) => {
          const c = (f.geometry as { coordinates: number[] }).coordinates;
          return c[0] >= bbox[0] && c[0] <= bbox[2] && c[1] >= bbox[1] && c[1] <= bbox[3];
        });
        dropped = pts.length - inside.length;
        if (inside.length === 0) throw new Error(`all ${pts.length} points lie outside the bbox frame ${bbox.join(',')}; widen the frame or clear the param`);
        pts = inside;
      } else {
        const [x0, y0, x1, y1] = turf.bbox(ptsFC as unknown as GeoJSON) as [number, number, number, number];
        const dx = Math.max((x1 - x0) * 0.25, 0.01);
        const dy = Math.max((y1 - y0) * 0.25, 0.01);
        bbox = [x0 - dx, y0 - dy, x1 + dx, y1 + dy];
      }
      const out = turf.voronoi(turf.featureCollection(pts as never), { bbox });
      const fc = toFCOut(out);
      if (!fc) return { result: null, numeric: null };
      const frameArea = turf.area(fc) / 1e6;
      return {
        result: fc,
        numeric: {
          cellCount: fc.features.length,
          frameAreaSqkm: round(frameArea, 2),
          meanCellAreaSqkm: fc.features.length ? round(frameArea / fc.features.length, 2) : 0,
          ...(dropped > 0 ? { pointsDroppedOutsideFrame: dropped } : {}),
        },
      };
    }
    case 'pointOnSurface': {
      const pts: Feature[] = [];
      for (const f of aFeats) {
        if (geomTypeOf(f) === null) continue;
        pts.push(turf.pointOnFeature(f as never) as Feature);
      }
      if (pts.length === 0) throw new Error('pointOnSurface needs at least one feature with a geometry');
      return {
        result: turf.featureCollection(pts),
        numeric: { pointCount: pts.length, inputFeatureCount: aFeats.length },
      };
    }
    case 'centroid': {
      const out = turf.centroid(aFC);
      const [lon, lat] = (out.geometry as unknown as { coordinates: [number, number] }).coordinates;
      return {
        result: turf.featureCollection([out]),
        numeric: {
          centroidLon: round(lon, 6),
          centroidLat: round(lat, 6),
          inputVertices: countVertices(a),
          inputFeatures: aFeats.length,
        },
      };
    }
    case 'area': {
      const polys = aFeats.filter(isPolygonal);
      if (polys.length === 0) throw new Error('area needs Polygon or MultiPolygon features; lines and points have zero planar area (use length for lines)');
      const sqm = aFeats.reduce((acc, f) => acc + turf.area(f as never), 0);
      return {
        result: null,
        numeric: {
          areaSqkm: round(sqm / 1e6, 2),
          featureCount: polys.length,
        },
      };
    }
    case 'length': {
      const measurable = aFeats.filter((f) => {
        const t = geomTypeOf(f);
        return t === 'LineString' || t === 'MultiLineString' || isPolygonal(f);
      });
      if (measurable.length === 0) throw new Error('length needs LineString, MultiLineString, Polygon or MultiPolygon features (points have no length; polygons return their perimeter)');
      const km = measurable.reduce((acc, f) => acc + turf.length(f as never, { units: 'kilometers' }), 0);
      return {
        result: null,
        numeric: {
          lengthKm: round(km, 2),
          featureCount: measurable.length,
        },
      };
    }
    case 'simplify': {
      const tolerance = numParam(params, 'tolerance', 0.01, 0.00001, 5);
      const highQuality = String(params?.highQuality ?? 'false').trim().toLowerCase() === 'true';
      const before = countVertices(a);
      const out = turf.simplify(aFC as never, { tolerance, highQuality, mutate: false });
      const fc = toFCOut(out);
      if (!fc) return { result: null, numeric: null };
      const after = countVertices(fc as unknown as GeoJSON);
      return {
        result: fc,
        numeric: {
          toleranceDeg: round(tolerance, 6),
          inputVertices: before,
          outputVertices: after,
          reductionPct: before > 0 ? round(((before - after) / before) * 100, 1) : 0,
        },
      };
    }
    case 'bbox': {
      const bb = turf.bbox(aFC as never) as [number, number, number, number];
      const [minX, minY, maxX, maxY] = bb;
      const poly = turf.bboxPolygon(bb, {}) as Feature;
      poly.properties = { lab: 'bbox frame', minX, minY, maxX, maxY };
      // width/height stay haversine conversions at the box edges (numeric
      // values unchanged); the numeric keys name the edge latitude/longitude
      // they are measured at so a global dataset cannot masquerade as narrow
      const widthKm = turf.distance([minX, minY], [maxX, minY], { units: 'kilometers' });
      const heightKm = turf.distance([minX, minY], [minX, maxY], { units: 'kilometers' });
      return {
        result: turf.featureCollection([poly]),
        numeric: {
          minX: round(minX, 6), minY: round(minY, 6), maxX: round(maxX, 6), maxY: round(maxY, 6),
          widthKmAtMinLat: round(widthKm, 2), heightKmAtMinLon: round(heightKm, 2),
          spanLonDeg: round(maxX - minX, 6), spanLatDeg: round(maxY - minY, 6),
        },
      };
    }
    case 'convex': {
      const ptsFC = flattenPoints(aFeats);
      const pts = ptsFC.features;
      if (pts.length < 3) throw new Error(`convex hull needs at least 3 distinct points; this input has ${pts.length}`);
      const concavityRaw = params?.concavity;
      let concavity = Infinity;
      if (concavityRaw !== undefined && concavityRaw !== null && String(concavityRaw).trim() !== '' && String(concavityRaw) !== 'Infinity') {
        concavity = numParam(params, 'concavity', 2, 0.01, 100);
      }
      const out = turf.convex(turf.featureCollection(pts as never), { concavity });
      if (!out) return { result: null, numeric: null };
      const fc = toFCOut(out);
      if (!fc) return { result: null, numeric: null };
      return {
        result: fc,
        numeric: {
          pointCount: pts.length,
          hullAreaSqkm: round(turf.area(fc) / 1e6, 2),
          hullVertices: countVertices(fc as unknown as GeoJSON),
          ...(Number.isFinite(concavity) ? { concavity: round(concavity, 3) } : { fullHull: 1 }),
        },
      };
    }
    case 'reproject-info': {
      const sqm = aFeats.reduce((acc, f) => acc + turf.area(f as never), 0);
      const perimeterKm = aFeats
        .filter((f) => geomTypeOf(f) !== 'Point' && geomTypeOf(f) !== 'MultiPoint')
        .reduce((acc, f) => acc + turf.length(f as never, { units: 'kilometers' }), 0);
      const centroidF = turf.centroid(aFC);
      const [clon, clat] = (centroidF.geometry as unknown as { coordinates: [number, number] }).coordinates;
      const [minX, minY, maxX, maxY] = turf.bbox(aFC as never) as [number, number, number, number];
      return {
        result: null,
        numeric: {
          areaSqkm: round(sqm / 1e6, 2),
          perimeterKm: round(perimeterKm, 2),
          centroidLon: round(clon, 6),
          centroidLat: round(clat, 6),
          minX: round(minX, 6), minY: round(minY, 6), maxX: round(maxX, 6), maxY: round(maxY, 6),
          vertices: countVertices(a),
          features: aFeats.length,
        },
      };
    }
    default: {
      const exhaustive: never = op;
      throw new Error(`unhandled op ${String(exhaustive)}`);
    }
  }
}

// ---------- handler ----------

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  sweepIfNeeded();
  const rl = rateLimit(`gislab:${ip}`, RATE_LIMIT_PER_MIN, 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      { error: `rate limit: max ${RATE_LIMIT_PER_MIN} runs per minute, retry in ${rl.retryAfterSec ?? 60}s` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec ?? 60) } },
    );
  }

  const raw = await req.text();
  if (raw.length > MAX_BODY_CHARS) {
    return NextResponse.json(
      { error: `payload too large: ${raw.length} chars, cap is ${MAX_BODY_CHARS}. Upload smaller data or simplify it first.` },
      { status: 400 },
    );
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'request body is not valid JSON' }, { status: 400 });
  }

  const shape = body as { op?: unknown; a?: unknown; b?: unknown; params?: unknown };
  if (typeof shape.op !== 'string' || !OPS.has(shape.op)) {
    return NextResponse.json(
      { error: `unknown op "${String(shape.op)}"; supported: ${[...OPS].sort().join(', ')}` },
      { status: 400 },
    );
  }
  if (shape.params !== undefined && (typeof shape.params !== 'object' || shape.params === null || Array.isArray(shape.params))) {
    return NextResponse.json({ error: 'params must be an object of numbers or strings' }, { status: 400 });
  }
  const params = (shape.params ?? undefined) as Record<string, number | string> | undefined;

  // a accepts a pre-parsed GeoJSON or a JSON string (uploads sometimes arrive stringified)
  let aRaw: unknown = shape.a;
  if (typeof aRaw === 'string') {
    try { aRaw = JSON.parse(aRaw); } catch { /* caught by isGeoJSON below */ }
  }
  if (!isGeoJSON(aRaw)) {
    return NextResponse.json(
      { error: 'input a is not a valid GeoJSON Geometry, Feature or FeatureCollection (checked: type tag, coordinate structure, finite numbers)' },
      { status: 400 },
    );
  }
  const a = aRaw as GeoJSON;

  let b: GeoJSON | null = null;
  if (shape.b !== undefined && shape.b !== null) {
    let bRaw: unknown = shape.b;
    if (typeof bRaw === 'string') {
      try { bRaw = JSON.parse(bRaw); } catch { /* caught by isGeoJSON below */ }
    }
    if (!isGeoJSON(bRaw)) {
      return NextResponse.json(
        { error: 'input b is not a valid GeoJSON Geometry, Feature or FeatureCollection' },
        { status: 400 },
      );
    }
    b = bRaw as GeoJSON;
  }

  const t0 = Date.now();
  try {
    const { result, numeric } = runOp(shape.op as OpId, a, b, params);
    const meta = {
      op: shape.op as string,
      inputType: describeGeoJSON(a) + (b ? ` + ${describeGeoJSON(b)}` : ''),
      inputVertices: countVertices(a) + (b ? countVertices(b) : 0),
      outputVertices: result ? countVertices(result as unknown as GeoJSON) : 0,
      tookMs: Date.now() - t0,
      formula: FORMULAS[shape.op as OpId],
      attribution: ATTRIBUTION,
    };
    return NextResponse.json({ result, numeric, meta }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json(
      { error: 'computation failed on this input (honest failure, no fake result)', detail: msg },
      { status: 400 },
    );
  }
}
