'use client';

// GIS LAB: a playground, not a dataset browser. Twenty guided labs mapped to a
// standard GIS syllabus run real turf.js geometry server-side via /api/gislab/run.
// Honesty: every op prints the actual method (meta.formula), approximations are
// labeled (buffer = geodesic approximation, voronoi/overlays = planar lon/lat,
// reproject-info does not reproject anything), and failures are honest 400s.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Map as MaplibreMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useSession } from 'next-auth/react';
import { useUI } from '@/lib/store';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  Loader2, Play, Upload, Download, Search, X, FileDown, FlaskConical, GraduationCap, Info, RotateCcw, Copy, Database,
} from 'lucide-react';
import { toast } from '@/hooks/use-toast';

const OSM_ATTR = '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a> (ODbL) | Natural Earth (public domain) | PB2002 plates';

// ---------- light GeoJSON typing (structural, honest, no heavy client deps) ----------

interface GJGeom { type: string; coordinates?: unknown; geometries?: unknown }
interface GJFeature { type: 'Feature'; properties?: Record<string, unknown> | null; geometry: GJGeom | null }
interface GJFC { type: 'FeatureCollection'; features: GJFeature[] }
type GJ = GJGeom | GJFeature | GJFC;

function isPosition(p: unknown): boolean {
  return Array.isArray(p) && (p.length === 2 || p.length === 3) && p.every((n) => typeof n === 'number' && Number.isFinite(n));
}

/** Client-side structural check mirroring the server validator (honest errors). */
function isGeoJSONLoose(x: unknown): boolean {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return false;
  const t = (x as { type?: unknown }).type;
  const ok = ['Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon', 'GeometryCollection', 'Feature', 'FeatureCollection'];
  if (typeof t !== 'string' || !ok.includes(t)) return false;
  if (t === 'FeatureCollection') {
    const f = (x as { features?: unknown }).features;
    return Array.isArray(f) && f.length > 0 && f.every((g) => isGeoJSONLoose(g) && (g as { type?: unknown }).type === 'Feature');
  }
  if (t === 'Feature') return isGeoJSONLoose((x as { geometry?: unknown }).geometry);
  if (t === 'GeometryCollection') {
    const gs = (x as { geometries?: unknown }).geometries;
    return Array.isArray(gs) && gs.length > 0 && gs.every((g) => isGeoJSONLoose(g));
  }
  return true; // geometry with coordinates: deeper checks stay server-side
}

function normalizeToFC(x: unknown, src: string): GJFC {
  if (!isGeoJSONLoose(x)) throw new Error(`${src} is not valid GeoJSON: need a Feature, FeatureCollection or Geometry with a type tag`);
  const t = (x as { type: string }).type;
  if (t === 'FeatureCollection') return x as GJFC;
  if (t === 'Feature') return { type: 'FeatureCollection', features: [x as GJFeature] };
  if (t === 'GeometryCollection') {
    const geoms = ((x as { geometries: GJGeom[] }).geometries).map((g) => ({ type: 'Feature' as const, properties: {}, geometry: g }));
    return { type: 'FeatureCollection', features: geoms };
  }
  return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: x as GJGeom }] };
}

function countVerticesOf(gj: GJ): number {
  let n = 0;
  const visit = (c: unknown): void => {
    if (!Array.isArray(c)) return;
    if (c.length > 0 && typeof c[0] === 'number') { n += 1; return; }
    for (const child of c) visit(child);
  };
  const visitGeom = (g: GJGeom | null): void => {
    if (!g) return;
    if (g.type === 'GeometryCollection') { for (const sub of (g.geometries ?? []) as GJGeom[]) visitGeom(sub); return; }
    if (g.type === 'Point') { n += 1; return; }
    visit(g.coordinates);
  };
  if (gj.type === 'FeatureCollection') for (const f of (gj as GJFC).features) visitGeom(f.geometry);
  else if (gj.type === 'Feature') visitGeom((gj as GJFeature).geometry);
  else visitGeom(gj as GJGeom);
  return n;
}

function bboxOf(gj: GJ): [number, number, number, number] | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let has = false;
  const visit = (c: unknown): void => {
    if (!Array.isArray(c)) return;
    if (c.length > 0 && typeof c[0] === 'number') {
      const x = c[0] as number, y = c[1] as number;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      has = true;
      return;
    }
    for (const child of c) visit(child);
  };
  const visitGeom = (g: GJGeom | null): void => {
    if (!g) return;
    if (g.type === 'GeometryCollection') { for (const sub of (g.geometries ?? []) as GJGeom[]) visitGeom(sub); return; }
    visit(g.coordinates);
  };
  if (gj.type === 'FeatureCollection') for (const f of (gj as GJFC).features) visitGeom(f.geometry);
  else if (gj.type === 'Feature') visitGeom((gj as GJFeature).geometry);
  else visitGeom(gj as GJGeom);
  return has ? [minX, minY, maxX, maxY] : null;
}

function geomTypesOf(gj: GJ): string[] {
  const set = new Set<string>();
  const visitGeom = (g: GJGeom | null): void => {
    if (!g) return;
    if (g.type === 'GeometryCollection') { for (const sub of (g.geometries ?? []) as GJGeom[]) visitGeom(sub); return; }
    set.add(g.type);
  };
  if (gj.type === 'FeatureCollection') for (const f of (gj as GJFC).features) visitGeom(f.geometry);
  else if (gj.type === 'Feature') visitGeom((gj as GJFeature).geometry);
  else visitGeom(gj as GJGeom);
  return [...set];
}

// ---------- lab catalog: 20 guided labs on a standard GIS syllabus ----------

const UNITS = {
  intro: 'Intro: first contact with GeoJSON',
  coord: 'Coordinate systems and projections',
  vector: 'Vector analysis',
  stats: 'Spatial statistics',
  geom: 'Geometry operations',
  hydro: 'Remote sensing and hydrology (proxy labs)',
  urban: 'Urban and service geography',
} as const;

const DATA = {
  countries: '/data/ne_110m_countries.geojson',
  places: '/data/ne_110m_populated_places.geojson',
  rivers: '/data/ne_110m_rivers_lake_centerlines.geojson',
  lakes: '/data/ne_110m_lakes.geojson',
  plates: '/data/PB2002_boundaries.json',
} as const;

interface LabParam {
  key: string;
  label: string;
  kind: 'number' | 'string';
  def: string;
  min?: number;
  max?: number;
  note?: string;
}

interface LabFilter { prop: string; value: string; mode: 'eq' | 'in' | 'contains' }

interface Lab {
  id: string;
  title: string;
  unit: (typeof UNITS)[keyof typeof UNITS];
  difficulty: 'intro' | 'core' | 'advanced';
  op: string;
  params: LabParam[];
  sampleA?: string;
  filterA?: LabFilter;
  prepA?: { topByPop?: number; bboxClip?: [number, number, number, number] };
  sampleB?: string;
  filterB?: LabFilter;
  prompt: string;
  expected: string;
  honestNote: string;
}

const LABS: Lab[] = [
  {
    id: 'intro-extent', title: 'Dataset extent: the bounding box', unit: UNITS.intro, difficulty: 'intro', op: 'bbox', params: [],
    sampleA: DATA.places,
    prompt: 'Load the 243 major cities of Natural Earth and compute the axis-aligned extent of the whole dataset. Read the numeric panel: the frame is stored in degrees; the width and height km figures are haversine conversions measured at the box edges (width along the min-latitude edge).',
    expected: 'A rectangle hugging every city from the Americas to Asia; the width figure is measured at the min-latitude edge, so for a world-scale span read spanLonDeg instead.',
    honestNote: 'The bbox is axis-aligned in raw lon/lat (EPSG:4326). No projection or rotation is involved: a rotated dataset would get a bigger box. For datasets spanning more than 180 degrees of longitude the width figure is not meaningful; read spanLonDeg instead.',
  },
  {
    id: 'intro-label-point', title: 'Label placement: one point on the surface', unit: UNITS.intro, difficulty: 'intro', op: 'pointOnSurface', params: [],
    sampleA: DATA.countries, filterA: { prop: 'NAME', value: 'Brazil', mode: 'eq' },
    prompt: 'Compute one representative point for Brazil, the kind of anchor a cartographer uses for the country label. Zoom in and confirm the point sits on land.',
    expected: 'A single point inside Brazil; the map draws a green dot instead of a polygon.',
    honestNote: 'turf v7 implements this via pointOnFeature: the point is guaranteed on the feature but is not the point of maximal visual clearance (that would be the pole of inaccessibility, a different algorithm).',
  },
  {
    id: 'intro-centroid-sea', title: 'Mean center vs the eye: Philippines', unit: UNITS.intro, difficulty: 'intro', op: 'centroid', params: [],
    sampleA: DATA.countries, filterA: { prop: 'NAME', value: 'Philippines', mode: 'eq' },
    prompt: 'Compute the centroid of the Philippines, a country of thousands of islands. Look where the mean of the vertices falls.',
    expected: 'The point falls in the sea between island groups: the arithmetic mean of vertices is not a representative point on land. Compare with the label placement lab.',
    honestNote: 'turf.centroid is the unweighted mean of every vertex. Islands with many vertices pull the mean; the formula knows nothing about land vs water.',
  },
  {
    id: 'coord-bbox-km', title: 'Degrees are not meters: bbox to km', unit: UNITS.coord, difficulty: 'core', op: 'bbox', params: [],
    sampleA: DATA.countries, filterA: { prop: 'NAME', value: 'Egypt', mode: 'eq' },
    prompt: 'Compute the bbox of Egypt and compare the width at min lat and height at min lon figures with the degree spans. Then edit the filter value below to Norway and run again: near-polar degrees shrink in km.',
    expected: 'For Egypt both spans are roughly comparable in km. For Norway a similar degree span collapses in km as latitude rises.',
    honestNote: 'Width is a haversine distance along the min-latitude edge and height along the min-longitude meridian. One degree of longitude shrinks with cos(latitude); this is exactly why projections exist.',
  },
  {
    id: 'coord-reproject', title: 'Reproject info: area truth vs Mercator', unit: UNITS.coord, difficulty: 'core', op: 'reproject-info', params: [],
    sampleA: DATA.countries, filterA: { prop: 'NAME', value: 'Norway', mode: 'eq' },
    prompt: 'Run on Norway, then edit the filter value below to Brazil and run again. Compare areaSqkm with what the Mercator basemap suggests: Mercator inflates high latitudes.',
    expected: 'Norway looks bigger than Brazil on a Web Mercator map but its geodesic area is far smaller. centroidLat and the bbox anchor each country in real degrees.',
    honestNote: 'No reprojection is performed. Area is geodesic (spherical excess) on raw WGS84 lon/lat; perimeter is haversine. The comparison is the lesson, not a coordinate transform.',
  },
  {
    id: 'vec-buffer-city', title: 'Buffer a searched city', unit: UNITS.vector, difficulty: 'core', op: 'buffer',
    params: [{ key: 'distKm', label: 'radius (km)', kind: 'number', def: '100', min: 1, max: 2000 }],
    prompt: 'Search any city in the geocode box (Nominatim). The first hit becomes a point Feature in input A. Buffer it: 100 km is a common metro service radius. Check the disk against the map scale bar.',
    expected: 'A disk roughly 200 km across; the numeric panel reports its area (~31,400 km2 for an ideal 100 km circle).',
    honestNote: 'turf.buffer is a geodesic approximation: it inflates each vertex by a latitude-scaled distance, not a true elliptical offset. On the Mercator basemap the disk looks squashed at high latitudes: that is the projection, not the buffer.',
  },
  {
    id: 'vec-corridor-intersect', title: 'River corridor intersect (chained)', unit: UNITS.vector, difficulty: 'advanced', op: 'intersect', params: [],
    sampleA: DATA.rivers, filterA: { prop: 'name', value: 'Nile', mode: 'eq' },
    sampleB: DATA.countries, filterB: { prop: 'NAME', value: 'Egypt', mode: 'eq' },
    prompt: 'Two stages. Stage 1: switch the op selector to buffer with 25 km, run, then press "result to A". Stage 2: switch back to intersect and run: the corridor clips to the country. This is why intersect needs polygons.',
    expected: 'Stage 1 gives a sausage polygon around the Nile. Stage 2 keeps only the corridor inside Egypt; areaSqkm drops accordingly.',
    honestNote: 'intersect is a planar overlay (Martinez-Rueda) on flat lon/lat; the corridor is a buffer proxy, not a hydrological floodplain.',
  },
  {
    id: 'vec-union-lakes', title: 'Union the Great Lakes', unit: UNITS.vector, difficulty: 'core', op: 'union', params: [],
    sampleA: DATA.lakes, filterA: { prop: 'name', value: 'Lake Superior,Lake Michigan,Lake Huron,Lake Erie,Lake Ontario', mode: 'in' },
    prompt: 'Union the five Great Lakes into one feature. Compare areaSqkm with the sum of the individual lake areas (run the area op first if you like).',
    expected: 'One MultiPolygon feature; areaSqkm approximates the combined Great Lakes surface (about 244,000 km2 published); shared edges are removed by the planar overlay.',
    honestNote: 'union is planar (polygon-clipping) in lon/lat; overlapping parts dissolve once, adjacent parts simply merge.',
  },
  {
    id: 'vec-difference-lakes', title: 'Difference: Canada minus its Great Lakes', unit: UNITS.vector, difficulty: 'advanced', op: 'difference', params: [],
    sampleA: DATA.countries, filterA: { prop: 'NAME', value: 'Canada', mode: 'eq' },
    sampleB: DATA.lakes, filterB: { prop: 'name', value: 'Lake Superior,Lake Huron,Lake Erie,Lake Ontario', mode: 'in' },
    prompt: 'Clip the Great Lakes out of Canada. Lake Michigan lies wholly in the USA so it is excluded here. Compare areaSqkm with the plain area of Canada (run the area op on input A alone).',
    expected: 'Canada with lake holes; areaSqkm lower than raw Canada by the areas of the lakes inside the border.',
    honestNote: 'difference clips subsequent features from the first via polygon-clipping; planar math on lon/lat, so results near the antimeridian or poles can misbehave.',
  },
  {
    id: 'vec-dissolve-plates', title: 'Dissolve plate boundaries (lines)', unit: UNITS.vector, difficulty: 'core', op: 'dissolve', params: [],
    sampleA: DATA.plates, filterA: { prop: 'Name', value: 'EU', mode: 'contains' },
    prompt: 'The PB2002 dataset ships plate BOUNDARIES as lines, not plate polygons. Run dissolve: the op honestly falls back to a combine-based merge into one MultiLineString. For a true edge-removing polygon dissolve, union first then dissolve (see the union lab).',
    expected: 'One MultiLineString containing every Eurasia-related boundary segment; lineLengthKm is the total boundary length in km.',
    honestNote: 'Polygon dissolve removes shared interior edges after a merge; the line fallback here is a merge, not a topology cleanup. Label this honestly in any report.',
  },
  {
    id: 'stat-centroid-places', title: 'Mean center of world cities', unit: UNITS.stats, difficulty: 'core', op: 'centroid', params: [],
    sampleA: DATA.places,
    prompt: 'Compute the unweighted mean center of all 243 major cities: the most basic spatial-statistics measure of central tendency.',
    expected: 'A point around the eastern Mediterranean or west Asia: the balance point of the city set. Discuss which cities drag it east or west.',
    honestNote: 'Every city counts once regardless of population. The mean of points is honest; the mean of polygon vertices is not a surface-mass centroid. Weighted means (turf centerMean) are the natural next step.',
  },
  {
    id: 'stat-hull-places', title: 'Convex hull of world cities', unit: UNITS.stats, difficulty: 'core', op: 'convex',
    params: [{ key: 'concavity', label: 'concavity (empty = full hull)', kind: 'number', def: '', min: 0.01, max: 100, note: 'lower values hug the distribution; empty or Infinity gives the true convex hull' }],
    sampleA: DATA.places,
    prompt: 'Compute the convex hull around all cities: the smallest convex polygon containing the set. Then set concavity to about 1.5 and run again for a concave hull.',
    expected: 'A hull spanning from the Americas to Oceania with a huge hullAreaSqkm. Lower concavity values hug the city distribution more tightly.',
    honestNote: 'The hull runs in the planar lon/lat frame. At world scale it looks fine, but hull area is not geodesic truth: planar math near the poles and antimeridian distorts it.',
  },
  {
    id: 'geom-voronoi-cities', title: 'Voronoi cells of world cities', unit: UNITS.geom, difficulty: 'advanced', op: 'voronoi',
    params: [{ key: 'bbox', label: 'bbox minX,minY,maxX,maxY (empty = auto)', kind: 'string', def: '', note: 'try 30,25,60,55 to focus on west Asia' }],
    sampleA: DATA.places,
    prompt: 'Partition the map into cells, one per city: every location is assigned to its nearest city seed. Edit the bbox param to focus a region.',
    expected: 'One polygon per city, no overlaps, covering the frame; meanCellAreaSqkm summarises the fragmentation. Cells stretch with latitude because the math is planar.',
    honestNote: 'turf.voronoi uses d3-delaunay in planar lon/lat: not geodesic, distorted near poles. It computes nearest-city territory, not drainage, wind or slope fields.',
  },
  {
    id: 'geom-simplify-coastline', title: 'Simplify a generalization-heavy coastline', unit: UNITS.geom, difficulty: 'core', op: 'simplify',
    params: [
      { key: 'tolerance', label: 'tolerance (degrees)', kind: 'number', def: '0.05', min: 0.0001, max: 2 },
      { key: 'highQuality', label: 'highQuality (true|false)', kind: 'string', def: 'false' },
    ],
    sampleA: DATA.countries, filterA: { prop: 'NAME', value: 'Canada', mode: 'eq' },
    prompt: 'Douglas-Peucker simplification of the Canadian archipelago (794 vertices at 1:110m). Watch reductionPct in the numeric panel and compare shapes on the map (input blue, result green). Try 0.005, then 0.2, and watch islands weld together.',
    expected: 'Modest reductions at fine tolerances (the 1:110m source is already generalized); large tolerances weld arctic islands and can create invalid slivers. Compare input vs output vertices.',
    honestNote: 'Simplify runs in degree units: 0.01 degrees is about 1.1 km north-south but a different east-west distance depending on latitude. Generalization changes geometry, never semantics.',
  },
  {
    id: 'geom-area-brazil', title: 'Area of Brazil, geodesic truth', unit: UNITS.geom, difficulty: 'core', op: 'area', params: [],
    sampleA: DATA.countries, filterA: { prop: 'NAME', value: 'Brazil', mode: 'eq' },
    prompt: 'Compute the geodesic area of Brazil and compare with the published figure of about 8.5 million km2.',
    expected: 'areaSqkm around 8.5 million, within a percent or so of the official number despite the coarse 1:110m source.',
    honestNote: 'turf.area uses spherical excess on a sphere (R = 6371.0088 km). True ellipsoidal geodesy differs by under about 0.5 percent; the 110m coastline simplification matters more.',
  },
  {
    id: 'geom-length-river', title: 'Length of the Nile vs the atlas', unit: UNITS.geom, difficulty: 'core', op: 'length', params: [],
    sampleA: DATA.rivers, filterA: { prop: 'name', value: 'Nile', mode: 'eq' },
    prompt: 'Measure the Nile with haversine. The atlas says about 6,650 km; Natural Earth 1:110m generalizes heavily.',
    expected: 'A computed length somewhat SHORTER than the published figure (roughly 5,000 to 6,000 km) because meanders are cut at 1:110m scale.',
    honestNote: 'Straight haversine sums between vertices: no interpolation, no flow-line truth. Length measured from coarser data is always shorter; this is a measurement-resolution lesson.',
  },
  {
    id: 'hydro-corridor', title: 'Watershed flavor: buffer chain (proxy)', unit: UNITS.hydro, difficulty: 'advanced', op: 'buffer',
    params: [{ key: 'distKm', label: 'corridor width (km)', kind: 'number', def: '30', min: 1, max: 500 }],
    sampleA: DATA.rivers, filterA: { prop: 'name', value: 'Amazonas', mode: 'eq' },
    sampleB: DATA.countries, filterB: { prop: 'NAME', value: 'Brazil', mode: 'eq' },
    prompt: 'Stage 1: buffer the Amazon by 30 km (riparian corridor proxy) and press "result to A". Stage 2: switch op to intersect to clip the corridor to Brazil. Optionally chain "result to B" and run difference to see the corridor share of the country.',
    expected: 'A corridor sausage clipped to Brazil; difference shows Brazil minus the corridor. Compare areaSqkm across the three runs.',
    honestNote: 'NOT hydrology: no DEM, no flow accumulation, no D8 routing. This is a riparian-buffer planning proxy built purely from vector overlays.',
  },
  {
    id: 'hydro-partition', title: 'Slope proxy: geomorphic partitioning', unit: UNITS.hydro, difficulty: 'advanced', op: 'voronoi',
    params: [{ key: 'bbox', label: 'bbox (empty = auto)', kind: 'string', def: '-82,-56,-33,12' }],
    sampleA: DATA.places, prepA: { bboxClip: [-82, -56, -33, 12] },
    prompt: 'Partition South America into cells around city seeds. An honest slope proxy: real slope needs a DEM; here terrain is approximated by nearest-seed territory. Label it geomorphic partitioning, never hydrology.',
    expected: 'Cells tile the bbox; Amazonia cells are huge because seeds are sparse, the Andean coast is crowded. Compare cell shapes with real basins on the basemap.',
    honestNote: 'Voronoi is planar lon/lat (d3-delaunay). No elevation is read anywhere in this lab; the word slope only refers to the intuition it replaces.',
  },
  {
    id: 'urban-service', title: 'Urban service areas: buffer the big 20', unit: UNITS.urban, difficulty: 'core', op: 'buffer',
    params: [{ key: 'distKm', label: 'service radius (km)', kind: 'number', def: '100', min: 1, max: 1000 }],
    sampleA: DATA.places, prepA: { topByPop: 20 },
    prompt: 'Take the 20 most populous Natural Earth cities and buffer each by 100 km: a crude service-area model. areaSqkm double-counts overlaps: union them to de-duplicate (switch the op selector).',
    expected: 'Twenty overlapping disks; in dense regions they merge visually. numeric areaSqkm is the plain sum, deliberately NOT de-duplicated.',
    honestNote: 'A uniform radius ignores roads, capacity and terrain. The sum vs union comparison is the teaching point about additive vs overlay measures.',
  },
  {
    id: 'urban-gap', title: 'Coverage gap: country minus service disks', unit: UNITS.urban, difficulty: 'advanced', op: 'difference', params: [],
    sampleA: DATA.countries, filterA: { prop: 'NAME', value: 'Egypt', mode: 'eq' },
    prompt: 'Input A is Egypt. Load the service disks into B first: either run the urban service lab and press "result to B" there, then come back, or search a city here, buffer it, chain "result to B", then run difference. What is left is the coverage gap.',
    expected: 'Egypt minus the disks: a polygon with circular bites. The gap area is the unserved remainder under the uniform-radius assumption.',
    honestNote: 'A planning proxy, not a network model: real accessibility uses roads, travel time and demand. The gap is only as honest as the uniform radius that carved it.',
  },
];

/** Param schema per op for the free op selector (chained workflows need it). */
const OP_PARAMS: Record<string, LabParam[]> = {
  buffer: [
    { key: 'distKm', label: 'distance (km)', kind: 'number', def: '50', min: 0.01, max: 5000 },
    { key: 'steps', label: 'steps (ring resolution)', kind: 'number', def: '8', min: 4, max: 128, note: 'higher = smoother circles, more vertices' },
  ],
  simplify: [
    { key: 'tolerance', label: 'tolerance (degrees)', kind: 'number', def: '0.01', min: 0.00001, max: 5 },
    { key: 'highQuality', label: 'highQuality (true|false)', kind: 'string', def: 'false' },
  ],
  voronoi: [{ key: 'bbox', label: 'bbox minX,minY,maxX,maxY (empty = auto)', kind: 'string', def: '' }],
  convex: [{ key: 'concavity', label: 'concavity (empty = full hull)', kind: 'number', def: '', min: 0.01, max: 100 }],
  dissolve: [{ key: 'groupBy', label: 'group by property (empty = merge all)', kind: 'string', def: '' }],
};

const OP_LIST = [
  'buffer', 'intersect', 'union', 'difference', 'dissolve', 'voronoi', 'pointOnSurface',
  'centroid', 'area', 'length', 'simplify', 'bbox', 'convex', 'reproject-info',
];

const APPROX_OPS = new Set(['buffer', 'voronoi', 'convex', 'simplify', 'intersect', 'union', 'difference', 'dissolve', 'bbox']);

// Numeric keys whose names carry a hidden assumption get an explicit display
// label: the bbox width/height km figures are haversine distances measured at
// one box edge (width along the min-latitude parallel), not true dataset
// dimensions. Labels here must match the keys returned by /api/gislab/run.
const NUMERIC_LABELS: Record<string, string> = {
  widthKmAtMinLat: 'width at min lat (km)',
  heightKmAtMinLon: 'height at min lon (km)',
};

// ---------- input slot type ----------

interface InputSlot { fc: GJFC; label: string; origin: 'sample' | 'geocode' | 'upload' | 'result' }

interface RunResponse {
  result: GJFC | null;
  numeric: Record<string, number> | null;
  meta: { op: string; inputType: string; inputVertices: number; outputVertices: number; tookMs: number; formula: string; attribution: string };
}

function applyFilter(fc: GJFC, filter: LabFilter | undefined): GJFC {
  if (!filter || !filter.value.trim()) return fc;
  const wanted = filter.mode === 'in'
    ? filter.value.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
    : [filter.value.trim().toLowerCase()];
  const feats = fc.features.filter((f) => {
    const v = String(f.properties?.[filter.prop] ?? '').toLowerCase();
    return filter.mode === 'contains' ? wanted.some((w) => v.includes(w)) : wanted.includes(v);
  });
  return { type: 'FeatureCollection', features: feats };
}

function applyPrep(fc: GJFC, prep: Lab['prepA'] | undefined): GJFC {
  if (!prep) return fc;
  let feats = fc.features;
  if (prep.bboxClip) {
    const [w, s, e, n] = prep.bboxClip;
    feats = feats.filter((f) => {
      const g = f.geometry;
      if (!g) return false;
      const bb = bboxOf({ type: 'Feature', properties: {}, geometry: g });
      if (!bb) return false;
      return bb[2] >= w && bb[0] <= e && bb[3] >= s && bb[1] <= n;
    });
  }
  if (prep.topByPop) {
    const sorted = [...feats].sort((x, y) => Number(y.properties?.POP_MAX ?? 0) - Number(x.properties?.POP_MAX ?? 0));
    feats = sorted.slice(0, prep.topByPop);
  }
  return { type: 'FeatureCollection', features: feats };
}

function download(name: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ---------- component ----------

export function GisLabView() {
  const mapDivRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MaplibreMap | null>(null);
  const roRef = useRef<ResizeObserver | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const sampleTokenRef = useRef(0);

  // lab state
  const [labId, setLabId] = useState<string>('intro-extent');
  const [op, setOp] = useState<string>('bbox');
  const [params, setParams] = useState<Record<string, string>>({});
  const [inputA, setInputA] = useState<InputSlot | null>(null);
  const [inputB, setInputB] = useState<InputSlot | null>(null);
  const [sampleErr, setSampleErr] = useState<string | null>(null);
  const [loadingSamples, setLoadingSamples] = useState(false);
  const [sampleNonce, setSampleNonce] = useState(0);

  // geocode + upload
  const [geoQ, setGeoQ] = useState('');
  const [geoLoading, setGeoLoading] = useState(false);

  // V3 Phase 11: stored datasets (Workspace uploads) as inputs + cross-department handoff
  const { data: session } = useSession();
  const gislabHandoff = useUI((s) => s.gislabHandoff);
  const [dsOpen, setDsOpen] = useState(false);
  const [dsList, setDsList] = useState<Array<{ id: string; name: string; featureCount: number; format: string }> | null>(null);
  const [dsLoading, setDsLoading] = useState(false);
  const [dsErr, setDsErr] = useState<string | null>(null);
  const [geoErr, setGeoErr] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploadErr, setUploadErr] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // run state
  const [running, setRunning] = useState(false);
  const [runErr, setRunErr] = useState<string | null>(null);
  const [resp, setResp] = useState<RunResponse | null>(null);
  const [showA, setShowA] = useState(true);
  const [showB, setShowB] = useState(true);
  const [showResult, setShowResult] = useState(true);

  const lab = useMemo(() => LABS.find((l) => l.id === labId) ?? LABS[0], [labId]);

  const paramDefs = useMemo<LabParam[]>(() => {
    const base = OP_PARAMS[op] ?? [];
    if (op !== lab.op) return base;
    return base.map((p) => lab.params.find((lp) => lp.key === p.key) ?? p);
  }, [op, lab]);

  // ---- map init (same minimal OSM raster style as mapy-view) ----
  useEffect(() => {
    let cancelled = false;
    if (!mapDivRef.current || mapRef.current) return;
    (async () => {
      const mod = await import('maplibre-gl');
      const maplibregl = ((mod as unknown as { default?: typeof mod }).default ?? mod) as typeof mod;
      maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs');
      if (cancelled || !mapDivRef.current) return;
      const map = new maplibregl.Map({
        container: mapDivRef.current,
        style: {
          version: 8,
          sources: {
            osm: {
              type: 'raster',
              tiles: ['https://a.tile.openstreetmap.org/{z}/{x}/{y}.png', 'https://b.tile.openstreetmap.org/{z}/{x}/{y}.png', 'https://c.tile.openstreetmap.org/{z}/{x}/{y}.png'],
              tileSize: 256,
              attribution: OSM_ATTR,
            },
          },
          layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
        },
        center: [30, 22],
        zoom: 1.7,
        attributionControl: { compact: true },
      });
      map.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }), 'top-right');
      map.addControl(new maplibregl.ScaleControl({ maxWidth: 120, unit: 'metric' }), 'bottom-left');
      mapRef.current = map;
      map.on('load', () => setMapReady(true));
      if (mapDivRef.current) {
        const ro = new ResizeObserver(() => map.resize());
        ro.observe(mapDivRef.current);
        roRef.current = ro;
      }
    })();
    return () => {
      cancelled = true;
      roRef.current?.disconnect();
      roRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  // ---- sample loading on lab change (keeps chained/uploaded inputs pinned) ----
  useEffect(() => {
    const token = ++sampleTokenRef.current;
    setSampleErr(null);
    setResp(null);
    setRunErr(null);
    setOp(lab.op);
    setParams(Object.fromEntries(lab.params.map((p) => [p.key, p.def])));

    const loadOne = async (url: string, filter: LabFilter | undefined, prep: Lab['prepA'] | undefined, slot: 'A' | 'B'): Promise<void> => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
      const j = (await res.json()) as GJFC;
      if (j?.type !== 'FeatureCollection' || !Array.isArray(j.features)) throw new Error(`${url}: not a FeatureCollection`);
      const filtered = applyPrep(applyFilter(j, filter), prep);
      if (filtered.features.length === 0) throw new Error(`${url}: filter "${filter?.prop} = ${filter?.value}" matched 0 features`);
      const slotState: InputSlot = {
        fc: filtered,
        label: `${url.split('/').pop()}${filter ? ` [${filter.prop}=${filter.value}]` : ''}`,
        origin: 'sample',
      };
      if (slot === 'A') setInputA(slotState); else setInputB(slotState);
    };

    (async () => {
      setLoadingSamples(true);
      try {
        // chained results and manual uploads survive lab switches
        if (lab.sampleA && inputA?.origin !== 'result' && inputA?.origin !== 'upload') await loadOne(lab.sampleA, lab.filterA, lab.prepA, 'A');
        if (lab.sampleB && inputB?.origin !== 'result' && inputB?.origin !== 'upload') await loadOne(lab.sampleB, lab.filterB, undefined, 'B');
        if (!lab.sampleA && inputA?.origin === 'sample') setInputA(null);
        if (!lab.sampleB && inputB?.origin === 'sample') setInputB(null);
        setSampleErr(null);
      } catch (e) {
        setSampleErr((e as Error).message);
      } finally {
        if (sampleTokenRef.current === token) setLoadingSamples(false);
      }
    })();
  }, [labId, sampleNonce]);

  // ---- render input/result layers whenever data or toggles change ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const specs = [
      { id: 'lab-input', data: inputA?.fc, show: showA, color: '#2563eb', fillOpacity: 0.14 },
      { id: 'lab-input-b', data: inputB?.fc, show: showB, color: '#d97706', fillOpacity: 0.18 },
      { id: 'lab-result', data: resp?.result, show: showResult, color: '#059669', fillOpacity: 0.28 },
    ];
    for (const s of specs) {
      for (const suffix of ['fill', 'fill-outline', 'line', 'circle']) {
        const lid = `${s.id}-${suffix}`;
        if (map.getLayer(lid)) map.removeLayer(lid);
      }
      if (map.getSource(s.id)) map.removeSource(s.id);
      if (!s.data || !s.show) continue;
      map.addSource(s.id, { type: 'geojson', data: s.data as unknown as import('geojson').FeatureCollection });
      const types = geomTypesOf(s.data as GJ);
      const polys = types.includes('Polygon') || types.includes('MultiPolygon');
      const lines = types.includes('LineString') || types.includes('MultiLineString');
      const pts = types.includes('Point') || types.includes('MultiPoint');
      if (polys) {
        map.addLayer({
          id: `${s.id}-fill`, type: 'fill', source: s.id,
          filter: ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]],
          paint: { 'fill-color': s.color, 'fill-opacity': s.fillOpacity },
        });
        map.addLayer({
          id: `${s.id}-fill-outline`, type: 'line', source: s.id,
          filter: ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]],
          paint: { 'line-color': s.color, 'line-width': 1.3 },
        });
      }
      if (lines) {
        map.addLayer({
          id: `${s.id}-line`, type: 'line', source: s.id,
          filter: ['in', ['geometry-type'], ['literal', ['LineString', 'MultiLineString']]],
          paint: { 'line-color': s.color, 'line-width': 2.5 },
        });
      }
      if (pts) {
        map.addLayer({
          id: `${s.id}-circle`, type: 'circle', source: s.id,
          filter: ['in', ['geometry-type'], ['literal', ['Point', 'MultiPoint']]],
          paint: { 'circle-radius': 6, 'circle-color': s.color, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.2 },
        });
      }
    }
  }, [inputA, inputB, resp, showA, showB, showResult, mapReady]);

  // ---- fit bounds to result ----
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !resp?.result) return;
    const bb = bboxOf(resp.result);
    if (!bb) return;
    if (bb[2] - bb[0] > 350) return; // world/antimeridian scale: fitting would be misleading
    map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding: 48, maxZoom: 12, duration: 700 });
  }, [resp, mapReady]);

  // ---- actions ----
  const searchPlace = useCallback(async () => {
    const q = geoQ.trim();
    if (!q) return;
    setGeoLoading(true);
    setGeoErr(null);
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`);
      const j = (await res.json()) as { results?: { name: string; lat: number; lon: number; type: string }[]; error?: string };
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      const r0 = j.results?.[0];
      if (!r0) throw new Error('no results for that query');
      const fc: GJFC = {
        type: 'FeatureCollection',
        features: [{
          type: 'Feature',
          properties: { name: r0.name, geocodeType: r0.type },
          geometry: { type: 'Point', coordinates: [r0.lon, r0.lat] },
        }],
      };
      setInputA({ fc, label: `geocode: ${r0.name}`, origin: 'geocode' });
      mapRef.current?.jumpTo({ center: [r0.lon, r0.lat], zoom: 6 });
    } catch (e) {
      setGeoErr((e as Error).message);
    } finally {
      setGeoLoading(false);
    }
  }, [geoQ]);

  const handleFiles = useCallback((files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setUploadErr(null);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed: unknown = JSON.parse(String(reader.result));
        const fc = normalizeToFC(parsed, file.name);
        setInputA({ fc, label: `upload: ${file.name}`, origin: 'upload' });
      } catch (e) {
        setUploadErr((e as Error).message);
      }
    };
    reader.onerror = () => setUploadErr('could not read the file');
    reader.readAsText(file);
  }, []);

  // V3 Phase 11: a dataset sent from the Workspace Datasets tab lands in input A
  useEffect(() => {
    if (!gislabHandoff) return;
    setInputA({ fc: gislabHandoff.fc as unknown as GJFC, label: gislabHandoff.label, origin: 'upload' });
    setShowA(true);
    useUI.getState().clearGisLabHandoff();
    toast({ title: 'Dataset loaded into input A', description: `${gislabHandoff.label} - pick an op and run` });
  }, [gislabHandoff]);

  const fetchDatasets = useCallback(async () => {
    setDsLoading(true);
    setDsErr(null);
    try {
      const res = await fetch('/api/datasets');
      const data = (await res.json().catch(() => null)) as { datasets?: Array<{ id: string; name: string; featureCount: number; format: string }>; error?: string } | null;
      if (!res.ok) throw new Error(data?.error ?? `Request failed (${res.status})`);
      setDsList(data?.datasets ?? []);
    } catch (e) {
      setDsErr(e instanceof Error ? e.message : String(e));
    } finally {
      setDsLoading(false);
    }
  }, []);

  const loadDatasetInto = useCallback(async (id: string, slot: 'A' | 'B', name: string) => {
    setDsErr(null);
    try {
      const res = await fetch(`/api/datasets/${id}`);
      const data = (await res.json().catch(() => null)) as { dataset?: { data: unknown; name: string }; error?: string } | null;
      if (!res.ok || !data?.dataset) throw new Error(data?.error ?? `Request failed (${res.status})`);
      const fc = normalizeToFC(data.dataset.data, data.dataset.name);
      const slotState: InputSlot = { fc, label: `dataset: ${name}`, origin: 'upload' };
      if (slot === 'A') { setInputA(slotState); setShowA(true); } else { setInputB(slotState); setShowB(true); }
    } catch (e) {
      setDsErr(e instanceof Error ? e.message : String(e));
    }
  }, []);

  const runLab = useCallback(async () => {
    if (!inputA) {
      setRunErr('input A is empty: load the lab sample, search a place, or upload a .geojson file');
      return;
    }
    const clean: Record<string, number | string> = {};
    for (const [k, v] of Object.entries(params)) {
      const trimmed = String(v).trim();
      if (!trimmed) continue;
      const def = paramDefs.find((p) => p.key === k);
      if (def?.kind === 'number') {
        const n = Number(trimmed);
        if (Number.isFinite(n)) clean[k] = n; else clean[k] = trimmed; // server validates honestly
      } else {
        clean[k] = trimmed;
      }
    }
    setRunning(true);
    setRunErr(null);
    try {
      const res = await fetch('/api/gislab/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op, a: inputA.fc, b: inputB?.fc ?? undefined, params: clean }),
      });
      const j = (await res.json()) as RunResponse & { error?: string; detail?: string };
      if (!res.ok) throw new Error(j.detail ? `${j.error}: ${j.detail}` : (j.error || `HTTP ${res.status}`));
      setResp(j);
    } catch (e) {
      setRunErr((e as Error).message);
    } finally {
      setRunning(false);
    }
  }, [inputA, inputB, op, params, paramDefs]);

  const chainToA = useCallback(() => {
    if (resp?.result) setInputA({ fc: resp.result, label: `result of ${resp.meta.op}`, origin: 'result' });
  }, [resp]);

  const chainToB = useCallback(() => {
    if (resp?.result) setInputB({ fc: resp.result, label: `result of ${resp.meta.op}`, origin: 'result' });
  }, [resp]);

  // Copy the last result FeatureCollection to the clipboard (same JSON the
  // download button saves); honest failure toast when the clipboard is blocked.
  const copyResultGeoJSON = useCallback(() => {
    const result = resp?.result;
    if (!result) return;
    const featureCount = result.features.length;
    navigator.clipboard.writeText(JSON.stringify(result, null, 2))
      .then(() => toast({ title: 'Result GeoJSON copied', description: `${featureCount} features copied to the clipboard as one FeatureCollection.` }))
      .catch((e: unknown) => toast({
        title: 'Copy failed',
        description: e instanceof Error ? e.message : 'the clipboard is unavailable in this browser context',
        variant: 'destructive',
      }));
  }, [resp]);

  const buildReport = useCallback((): string => {
    const lines: string[] = [];
    lines.push(`# GIS LAB report: ${lab.title}`);
    lines.push('');
    lines.push(`- Syllabus unit: ${lab.unit}`);
    lines.push(`- Difficulty: ${lab.difficulty}`);
    lines.push(`- Op: ${op}`);
    const paramStr = Object.entries(params).filter(([, v]) => String(v).trim() !== '').map(([k, v]) => `${k}=${v}`).join(', ') || '(none)';
    lines.push(`- Params: ${paramStr}`);
    lines.push(`- Input A: ${inputA ? `${inputA.label} (${inputA.fc.features.length} features, ${countVerticesOf(inputA.fc)} vertices)` : 'empty'}`);
    if (inputB) lines.push(`- Input B: ${inputB.label} (${inputB.fc.features.length} features, ${countVerticesOf(inputB.fc)} vertices)`);
    if (resp) {
      lines.push(`- Input as seen by the server: ${resp.meta.inputType}`);
      lines.push(`- Formula / method: ${resp.meta.formula}`);
      lines.push(`- Attribution: ${resp.meta.attribution}`);
      lines.push(`- Timing: ${resp.meta.tookMs} ms; output vertices: ${resp.meta.outputVertices}`);
      lines.push('');
      lines.push('## Numeric results');
      if (resp.numeric) {
        for (const [k, v] of Object.entries(resp.numeric)) lines.push(`- ${NUMERIC_LABELS[k] ?? k}: ${String(v)}`);
      } else {
        lines.push('- (no numeric summary for this run)');
      }
    } else {
      lines.push('- (no run yet)');
    }
    lines.push('');
    lines.push('## Task');
    lines.push(lab.prompt);
    lines.push('');
    lines.push('## What a correct result looks like');
    lines.push(lab.expected);
    lines.push('');
    lines.push('## Honest limits');
    lines.push(lab.honestNote);
    if (APPROX_OPS.has(op)) lines.push(`- op "${op}" involves a planar or approximate computation in WGS84 lon/lat: see the formula line above for the exact method.`);
    lines.push('');
    lines.push(`Generated: ${new Date().toISOString()}`);
    return lines.join('\n');
  }, [lab, op, params, inputA, inputB, resp]);

  const resultTypes = useMemo(() => (resp?.result ? geomTypesOf(resp.result) : []), [resp]);

  const slotCard = (slot: InputSlot | null, id: 'A' | 'B', show: boolean, toggle: () => void, clear: () => void) => (
    <div className="rounded-md border px-2 py-1.5 space-y-1">
      <div className="flex items-center gap-1.5">
        <Badge variant="outline" className="text-[10px] px-1 py-0" style={{ borderColor: id === 'A' ? '#2563eb' : '#d97706', color: id === 'A' ? '#2563eb' : '#d97706' }}>
          input {id}
        </Badge>
        <span className="text-[11px] truncate flex-1" title={slot?.label}>{slot?.label ?? 'empty'}</span>
        {slot && (
          <>
            <button onClick={toggle} aria-label={`toggle input ${id} visibility`} className="text-[10px] underline text-muted-foreground hover:text-foreground">
              {show ? 'hide' : 'show'}
            </button>
            <button onClick={clear} aria-label={`clear input ${id}`} className="text-muted-foreground hover:text-destructive"><X className="h-3 w-3" /></button>
          </>
        )}
      </div>
      {slot && (
        <p className="text-[10px] text-muted-foreground">
          {slot.fc.features.length} features, {countVerticesOf(slot.fc)} vertices, {geomTypesOf(slot.fc).join('/') || 'no geometry'}, from {slot.origin}
        </p>
      )}
    </div>
  );

  return (
    <div className="h-full flex flex-col lg:flex-row min-h-0">
      {/* ---------- left sidebar: lab picker, params, inputs, run ---------- */}
      <aside className="w-full lg:w-[300px] shrink-0 border-r bg-background overflow-y-auto scroll-slim max-h-[50vh] lg:max-h-none p-3 space-y-3">
        <div className="flex items-center gap-1.5">
          <FlaskConical className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-semibold">GIS LAB</h2>
          <Badge variant="outline" className="text-[10px]">20 guided labs</Badge>
        </div>

        <div className="space-y-1.5">
          <Label className="text-[11px] text-muted-foreground">lab picker (standard GIS syllabus)</Label>
          <Select value={labId} onValueChange={(v) => setLabId(v)}>
            <SelectTrigger className="h-8 text-xs" aria-label="Pick a guided lab">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-h-[320px]">
              {Object.values(UNITS).map((unit) => (
                <SelectGroup key={unit}>
                  <SelectLabel className="text-[10px]">{unit}</SelectLabel>
                  {LABS.filter((l) => l.unit === unit).map((l) => (
                    <SelectItem key={l.id} value={l.id} className="text-xs">{l.title}</SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
          <div className="flex items-center gap-1.5">
            <Badge variant="secondary" className="text-[10px] gap-1"><GraduationCap className="h-3 w-3" /> {lab.difficulty}</Badge>
            <Badge variant="outline" className="text-[10px]">op: {lab.op}</Badge>
            {APPROX_OPS.has(lab.op) && <Badge variant="outline" className="text-[10px] text-amber-600 border-amber-600/40">approximation</Badge>}
          </div>
        </div>

        <div className="rounded-md border bg-muted/30 px-2.5 py-2 space-y-1.5">
          <p className="text-[11px] leading-snug"><span className="font-medium">Task:</span> {lab.prompt}</p>
          <p className="text-[11px] leading-snug text-muted-foreground"><span className="font-medium text-foreground/70">Expected:</span> {lab.expected}</p>
        </div>

        {/* op selector + params (free playground mode for chained workflows) */}
        <div className="space-y-2">
          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground">op (defaults to the lab op; switch for chained workflows)</Label>
            <Select value={op} onValueChange={(v) => { setOp(v); setParams(Object.fromEntries((OP_PARAMS[v] ?? []).map((p) => [p.key, p.def]))); }}>
              <SelectTrigger className="h-8 text-xs" aria-label="Pick an operation">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-h-[280px]">
                {OP_LIST.map((o) => <SelectItem key={o} value={o} className="text-xs">{o}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {paramDefs.map((p) => (
            <div key={p.key} className="space-y-1">
              <Label className="text-[11px] text-muted-foreground">{p.label}</Label>
              <Input
                className="h-8 text-xs"
                value={params[p.key] ?? ''}
                inputMode={p.kind === 'number' ? 'decimal' : undefined}
                onChange={(e) => setParams((prev) => ({ ...prev, [p.key]: e.target.value }))}
                aria-label={p.label}
              />
              {p.note && <p className="text-[10px] text-muted-foreground">{p.note}</p>}
            </div>
          ))}
        </div>

        {/* geocode: search a place into input A */}
        <div className="space-y-1.5">
          <Label className="text-[11px] text-muted-foreground">geocode a place into input A (Nominatim)</Label>
          <div className="flex gap-1.5">
            <Input
              className="h-8 text-xs"
              placeholder="city, country..."
              value={geoQ}
              onChange={(e) => setGeoQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void searchPlace(); }}
              aria-label="Search a place"
            />
            <Button size="sm" variant="outline" className="h-8 text-xs px-2" onClick={() => void searchPlace()} disabled={geoLoading || !geoQ.trim()} aria-label="Search">
              {geoLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
            </Button>
          </div>
          {geoErr && <p className="text-[11px] text-destructive">{geoErr}</p>}
        </div>

        {/* inputs A and B */}
        <div className="space-y-1.5">
          <Label className="text-[11px] text-muted-foreground">inputs</Label>
          {slotCard(inputA, 'A', showA, () => setShowA((v) => !v), () => setInputA(null))}
          {slotCard(inputB, 'B', showB, () => setShowB((v) => !v), () => setInputB(null))}
          {loadingSamples && <p className="text-[11px] text-muted-foreground flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" /> loading samples...</p>}
          {sampleErr && <p className="text-[11px] text-amber-600">sample error: {sampleErr}</p>}
          <Button size="sm" variant="ghost" className="h-6 text-[11px] px-1.5" onClick={() => setSampleNonce((n) => n + 1)} disabled={loadingSamples} aria-label="Reload lab sample data">
            <RotateCcw className="h-3 w-3" /> reload lab samples
          </Button>
        </div>

        {/* upload dropzone */}
        <div
          className={`rounded-md border border-dashed px-2.5 py-3 text-center cursor-pointer transition-colors ${dragOver ? 'border-primary bg-primary/5' : 'hover:bg-accent/40'}`}
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); handleFiles(e.dataTransfer.files); }}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInputRef.current?.click(); } }}
          role="button"
          tabIndex={0}
          aria-label="Upload a GeoJSON file into input A"
        >
          <Upload className="h-4 w-4 mx-auto text-muted-foreground" />
          <p className="text-[11px] text-muted-foreground mt-1">drop .geojson / .json here, or click to browse (becomes input A)</p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".geojson,.json,application/geo+json,application/json"
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />
        </div>
        {uploadErr && <p className="text-[11px] text-destructive">upload rejected: {uploadErr}</p>}

        {/* V3 Phase 11: stored datasets from the Workspace Datasets tab */}
        <Button
          size="sm"
          variant="ghost"
          className="h-7 text-[11px] px-1.5 gap-1.5"
          onClick={() => {
            setDsOpen((v) => !v);
            if (!dsOpen) void fetchDatasets();
          }}
          aria-label="Toggle my stored datasets list"
        >
          <Database className="h-3 w-3" /> my datasets (stored in the database)
        </Button>
        {dsOpen && (
          <div className="rounded-md border px-2.5 py-2 space-y-1">
            {dsLoading && <p className="text-[11px] text-muted-foreground flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" /> loading datasets...</p>}
            {dsErr && <p className="text-[11px] text-amber-600">{dsErr}</p>}
            {!dsLoading && dsList && dsList.length === 0 && (
              <p className="text-[11px] text-muted-foreground">
                No stored datasets yet. Upload one in Workspace &gt; Datasets to keep it in the database; the dropzone above only feeds the current session.
              </p>
            )}
            {dsList?.map((d) => (
              <div key={d.id} className="flex items-center gap-1.5 text-[11px]">
                <span className="truncate flex-1" title={d.name}>{d.name}</span>
                <span className="text-[10px] text-muted-foreground shrink-0">{d.featureCount} feat · {d.format}</span>
                <Button size="sm" variant="outline" className="h-6 px-1.5 text-[10px]" onClick={() => void loadDatasetInto(d.id, 'A', d.name)}>to A</Button>
                <Button size="sm" variant="outline" className="h-6 px-1.5 text-[10px]" onClick={() => void loadDatasetInto(d.id, 'B', d.name)}>to B</Button>
              </div>
            ))}
          </div>
        )}

        {/* run */}
        <Button className="w-full h-9 text-xs" onClick={() => void runLab()} disabled={running || !inputA} aria-label="Run the lab">
          {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
          {running ? 'computing on the server...' : 'run lab'}
        </Button>
        {runErr && <p className="text-[11px] text-destructive">{runErr}</p>}

        <div className="rounded-md border bg-muted/30 px-2.5 py-2 flex gap-1.5">
          <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-muted-foreground" />
          <p className="text-[10px] leading-snug text-muted-foreground"><span className="font-medium text-foreground/70">Honest limits:</span> {lab.honestNote}</p>
        </div>
        <p className="text-[10px] text-muted-foreground">All geometry runs server-side with turf.js on raw WGS84 lon/lat (EPSG:4326). Buffers are geodesic approximations; overlays, voronoi and hulls are planar in lon/lat.</p>
      </aside>

      {/* ---------- right: map + results footer ---------- */}
      <section className="flex-1 flex flex-col min-h-0 relative">
        <div className="relative flex-1 min-h-[280px] lg:min-h-0">
          <div ref={mapDivRef} className="h-full w-full" />
          {!mapReady && (
            <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted-foreground bg-background/70">
              <Loader2 className="h-4 w-4 animate-spin" /> loading map...
            </div>
          )}
          {/* layer toggles */}
          <div className="absolute top-2 left-2 flex flex-col gap-1 z-10">
            {([
              { label: 'input A', show: showA, set: setShowA, color: '#2563eb', disabled: !inputA },
              { label: 'input B', show: showB, set: setShowB, color: '#d97706', disabled: !inputB },
              { label: 'result', show: showResult, set: setShowResult, color: '#059669', disabled: !resp?.result },
            ] as const).map((t) => (
              <button
                key={t.label}
                onClick={() => t.set(!t.show)}
                disabled={t.disabled}
                className={`inline-flex items-center gap-1.5 rounded px-2 py-1 text-[11px] border bg-background/90 transition-colors ${t.show && !t.disabled ? 'border-foreground/40' : 'border-border text-muted-foreground'} ${t.disabled ? 'opacity-40' : 'hover:bg-accent'}`}
                aria-pressed={t.show}
                aria-label={`toggle ${t.label} layer`}
              >
                <span className="h-2 w-2 rounded-full inline-block" style={{ background: t.color }} />
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* results footer */}
        <div className="border-t bg-background max-h-[230px] overflow-y-auto scroll-slim px-3 py-2 space-y-1.5">
          {!resp && !runErr && (
            <p className="text-[11px] text-muted-foreground">
              Pick a lab, load an input (sample, geocode or upload) and press run. Numeric results, the exact method and export options appear here.
            </p>
          )}
          {runErr && <p className="text-[11px] text-destructive">run failed: {runErr}</p>}
          {resp && (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="outline" className="text-[10px]">{resp.meta.op}</Badge>
                <Badge variant="outline" className="text-[10px]">{resp.meta.inputType}</Badge>
                <Badge variant="outline" className="text-[10px]">{resp.meta.tookMs} ms</Badge>
                <Badge variant="outline" className="text-[10px]">{resp.meta.inputVertices} in / {resp.meta.outputVertices} out vertices</Badge>
                {APPROX_OPS.has(resp.meta.op) && <Badge variant="outline" className="text-[10px] text-amber-600 border-amber-600/40">approximation, see method</Badge>}
                <div className="flex-1" />
                <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={chainToA} disabled={!resp.result} aria-label="Use result as input A">result to A</Button>
                <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={chainToB} disabled={!resp.result} aria-label="Use result as input B">result to B</Button>
                <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={copyResultGeoJSON} disabled={!resp.result} aria-label="Copy result GeoJSON to clipboard">
                  <Copy className="h-3 w-3" /> copy result GeoJSON
                </Button>
                <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => download(`gislab-${resp.meta.op}-${Date.now()}.geojson`, JSON.stringify(resp.result, null, 2), 'application/geo+json')} disabled={!resp.result} aria-label="Download result GeoJSON">
                  <Download className="h-3 w-3" /> result GeoJSON
                </Button>
                <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => download(`gislab-report-${lab.id}.md`, buildReport(), 'text/markdown')} aria-label="Download lab report as Markdown">
                  <FileDown className="h-3 w-3" /> report (MD)
                </Button>
              </div>
              {resp.numeric && (
                <div className="flex flex-wrap gap-x-4 gap-y-0.5">
                  {Object.entries(resp.numeric).map(([k, v]) => (
                    <span key={k} className="text-[11px] tnum">
                      <span className="text-muted-foreground" title={k}>{NUMERIC_LABELS[k] ?? k}:</span>{' '}
                      <span className="font-medium">{Number.isFinite(v) ? v.toLocaleString('en-US') : String(v)}</span>
                    </span>
                  ))}
                </div>
              )}
              {!resp.numeric && !resp.result && <p className="text-[11px] text-muted-foreground">numeric-only op returned no numeric summary: the input may not fit this op (see the error line if any).</p>}
              {resultTypes.length > 0 && <p className="text-[11px] text-muted-foreground">result geometry: {resultTypes.join(', ')}</p>}
              <p className="text-[11px] text-muted-foreground"><span className="font-medium text-foreground/70">Method:</span> {resp.meta.formula}</p>
              <p className="text-[10px] text-muted-foreground">{resp.meta.attribution}</p>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
