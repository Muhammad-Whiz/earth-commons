/**
 * V3 Phase 11 data depth: server-side parsing and validation for uploaded
 * datasets. The client only reads the raw file text; ALL validation and
 * normalization happens here so the stored FeatureCollection is trustworthy.
 *
 * CSV contract (honest, enforced): the file must include a latitude and a
 * longitude column. Accepted header aliases:
 *   lat: lat, latitude, y, lat_dd
 *   lon: lon, lng, long, longitude, x, lon_dd
 * Every remaining column becomes a feature property (string values, as read;
 * no silent coercion). Rows with missing or non-numeric coordinates are
 * dropped and counted in droppedFeatures, never silently healed.
 */

import { ensureProjectDatasetTables } from '@/lib/db-bootstrap'

// ---- caps (mirrored by the API zod schema; the parse layer enforces again) ----
export const DATASET_MAX_CHARS = 3_000_000 // ~3 MB of text per upload
export const DATASET_MAX_FEATURES = 20_000 // features stored per dataset
export const DATASET_MAX_COLUMNS = 40 // property/column names kept in metadata
export const DATASET_MAX_NAME = 120

export interface ParseResult {
 fc: { type: 'FeatureCollection'; features: Array<{ type: 'Feature'; properties: Record<string, unknown> | null; geometry: { type: string; coordinates: unknown } | null }> }
 featureCount: number
 droppedFeatures: number
 geomTypes: string[]
 bbox: [number, number, number, number] | null
 columns: string[]
}

const GEOM_TYPES = ['Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon'] as const

function isPosition(p: unknown): boolean {
 return (
  Array.isArray(p) &&
  (p.length === 2 || p.length === 3) &&
  p.every((n) => typeof n === 'number' && Number.isFinite(n))
 )
}

function positionInBounds(p: unknown): boolean {
 if (!isPosition(p)) return false
 const [lng, lat] = p as [number, number]
 return lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90
}

function validateCoordinates(type: string, coordinates: unknown): boolean {
 // structural + earth-bounds validation per geometry type (depth-1 recursion
 // via helpers below); invalid coordinates reject the feature
 switch (type) {
  case 'Point':
   return positionInBounds(coordinates)
  case 'MultiPoint':
  case 'LineString':
   return Array.isArray(coordinates) && coordinates.length > 0 && coordinates.every((p) => positionInBounds(p))
  case 'MultiLineString':
  case 'Polygon':
   return Array.isArray(coordinates) && coordinates.length > 0 && coordinates.every((ring) => Array.isArray(ring) && ring.length > 0 && (ring as unknown[]).every((p) => positionInBounds(p)))
  case 'MultiPolygon':
   return Array.isArray(coordinates) && coordinates.length > 0 && coordinates.every((poly) => Array.isArray(poly) && (poly as unknown[]).length > 0 && (poly as unknown[]).every((ring) => Array.isArray(ring) && (ring as unknown[]).length > 0 && (ring as unknown[]).every((p) => positionInBounds(p))))
  default:
   return false
 }
}

function pushRingCoords(coordinates: unknown, out: [number, number][]): void {
 // a Point stores the position itself, everything else nests arrays of positions
 if (isPosition(coordinates)) {
 const p = coordinates as [number, number]
 out.push([p[0], p[1]])
 return
 }
 if (!Array.isArray(coordinates)) return
 for (const c of coordinates) pushRingCoords(c, out)
}

// ---- RFC 4180 CSV: quoted fields, escaped quotes, CRLF or LF, no BOM heuristics beyond a strip ----
export function parseCsv(text: string): { headers: string[]; rows: string[][] } {
 let t = text
 if (t.charCodeAt(0) === 0xfeff) t = t.slice(1) // strip BOM
 const headers: string[] = []
 const rows: string[][] = []
 let cur: string[] = []
 let field = ''
 let inQuotes = false
 let started = false
 let headerDone = false
 const endField = () => {
  cur.push(field)
  field = ''
 }
 const endRow = () => {
  endField()
  if (!headerDone) {
   headerDone = true
   for (const h of cur) headers.push(h.trim())
  } else if (cur.length > 1 || (cur.length === 1 && cur[0].trim() !== '')) {
   rows.push(cur)
  }
  cur = []
 }
 for (let i = 0; i < t.length; i++) {
  const ch = t[i]
  if (inQuotes) {
   if (ch === '"') {
    if (t[i + 1] === '"') {
     field += '"'
     i++
    } else inQuotes = false
   } else field += ch
  } else if (ch === '"') {
   inQuotes = true
   started = true
  } else if (ch === ',') {
   endField()
   started = false
  } else if (ch === '\n' || ch === '\r') {
   if (ch === '\r' && t[i + 1] === '\n') i++
   endRow()
   started = false
  } else {
   field += ch
   started = true
  }
 }
 if (inQuotes) throw new Error('CSV parse failed: unterminated quoted field (check the quoting in the file)')
 if (started || field !== '' || cur.length > 0) endRow()
 if (headers.length === 0) throw new Error('CSV parse failed: the first row is empty, expected a header row')
 return { headers, rows }
}

const LAT_ALIASES = ['lat', 'latitude', 'y', 'lat_dd']
const LON_ALIASES = ['lon', 'lng', 'long', 'longitude', 'x', 'lon_dd']

function findCol(headers: string[], aliases: string[]): number {
 for (const a of aliases) {
  const i = headers.findIndex((h) => h.toLowerCase().replace(/[_\s]/g, '') === a)
  if (i >= 0) return i
 }
 return -1
}

function csvToFC(text: string): ParseResult {
 const { headers, rows } = parseCsv(text)
 const latIdx = findCol(headers, LAT_ALIASES)
 const lonIdx = findCol(headers, LON_ALIASES)
 if (latIdx < 0 || lonIdx < 0) {
  throw new Error(
   `CSV must include latitude and longitude columns to be placed on a map. Looked for lat aliases (${LAT_ALIASES.join(', ')}) and lon aliases (${LON_ALIASES.join(', ')}) in headers: ${headers.slice(0, 12).join(', ')}${headers.length > 12 ? '...' : ''}. Columns found that are neither: ${headers.filter((h) => { const n = h.toLowerCase().replace(/[_\s]/g, ''); return !LAT_ALIASES.includes(n) && !LON_ALIASES.includes(n) }).slice(0, 8).join(', ') || 'none'}`,
  )
 }
 const propIdx = headers.map((h, i) => i).filter((i) => i !== latIdx && i !== lonIdx)
 const columns = headers.slice(0, DATASET_MAX_COLUMNS)
 const features: ParseResult['fc']['features'] = []
 let dropped = 0
 for (let ri = 0; ri < rows.length; ri++) {
  const row = rows[ri]
  if (features.length >= DATASET_MAX_FEATURES) {
   dropped += rows.length - ri
   break
  }
  const lat = Number(String(row[latIdx] ?? '').trim())
  const lon = Number(String(row[lonIdx] ?? '').trim())
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180 || (lat === 0 && lon === 0)) {
   dropped++
   continue
  }
  const props: Record<string, unknown> = {}
  for (const i of propIdx) if (headers[i]) props[headers[i]] = row[i] ?? null
  features.push({ type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: [lon, lat] } })
 }
 if (features.length === 0) {
  throw new Error(`CSV parsed (${rows.length} data rows) but no row produced a valid map point: check that the lat/lon columns are numeric decimal degrees and rows are not all-zero coordinates`)
 }
 return finalizeFC(features, dropped, columns)
}

function geojsonToFC(raw: unknown): ParseResult {
 if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
  throw new Error('GeoJSON invalid: the parsed file is not a JSON object')
 }
 const obj = raw as { type?: unknown; features?: unknown; geometry?: unknown; geometries?: unknown; coordinates?: unknown; properties?: unknown }
 const dropped = 0
 let candidates: Array<{ properties: Record<string, unknown> | null; geometry: { type: string; coordinates: unknown } | null }> = []
 switch (obj.type) {
  case 'FeatureCollection':
   if (!Array.isArray(obj.features)) throw new Error('GeoJSON invalid: a FeatureCollection needs a features array')
   candidates = obj.features.map((f) => {
    const ft = f as { type?: unknown; properties?: unknown; geometry?: unknown }
    if (!ft || typeof ft !== 'object' || ft.type !== 'Feature') return { properties: null, geometry: null }
    return { properties: (ft.properties ?? null) as Record<string, unknown> | null, geometry: (ft.geometry ?? null) as { type: string; coordinates: unknown } | null }
   })
   break
  case 'Feature':
   candidates = [{ properties: (obj.properties ?? null) as Record<string, unknown> | null, geometry: (obj.geometry ?? null) as { type: string; coordinates: unknown } | null }]
   break
  case 'GeometryCollection': {
   const geoms = Array.isArray(obj.geometries) ? obj.geometries : []
   candidates = geoms.map((gm) => ({ properties: null, geometry: gm as { type: string; coordinates: unknown } | null }))
   break
  }
  case 'Point':
  case 'MultiPoint':
  case 'LineString':
  case 'MultiLineString':
  case 'Polygon':
  case 'MultiPolygon':
   candidates = [{ properties: null, geometry: { type: obj.type, coordinates: obj.coordinates } }]
   break
  default:
   throw new Error(`GeoJSON invalid: unknown type tag "${String(obj.type)}", expected FeatureCollection, Feature or a geometry`)
 }
 const columns: string[] = []
 const seenCols = new Set<string>()
 const features: ParseResult['fc']['features'] = []
 let validDrops = dropped
 for (const c of candidates) {
  if (features.length >= DATASET_MAX_FEATURES) {
   validDrops++
   continue
  }
  const geom = c.geometry
  if (!geom || typeof geom !== 'object' || typeof geom.type !== 'string' || !GEOM_TYPES.includes(geom.type as (typeof GEOM_TYPES)[number])) {
   validDrops++
   continue
  }
  if (!validateCoordinates(geom.type, geom.coordinates)) {
   validDrops++
   continue
  }
  if (c.properties && typeof c.properties === 'object') {
   for (const k of Object.keys(c.properties)) {
    if (!seenCols.has(k) && columns.length < DATASET_MAX_COLUMNS) {
     seenCols.add(k)
     columns.push(k)
    }
   }
  }
  features.push({ type: 'Feature', properties: c.properties ?? null, geometry: { type: geom.type, coordinates: geom.coordinates } })
 }
 if (features.length === 0) {
  throw new Error(`GeoJSON parsed but no feature carried a usable geometry: ${candidates.length} feature(s) read, all rejected by the geometry validator (missing, unsupported, or out-of-bounds coordinates)`)
 }
 return finalizeFC(features, validDrops, columns)
}

function finalizeFC(
 features: ParseResult['fc']['features'],
 dropped: number,
 columns: string[],
): ParseResult {
 const geomTypeSet = new Set<string>()
 const bbox: [number, number, number, number] | null = [Infinity, Infinity, -Infinity, -Infinity]
 let bboxSet = false
 for (const f of features) {
  if (!f.geometry) continue
  geomTypeSet.add(f.geometry.type)
  const coords: [number, number][] = []
  pushRingCoords(f.geometry.coordinates, coords)
  for (const [lng, lat] of coords) {
   bboxSet = true
   if (lng < bbox[0]) bbox[0] = lng
   if (lat < bbox[1]) bbox[1] = lat
   if (lng > bbox[2]) bbox[2] = lng
   if (lat > bbox[3]) bbox[3] = lat
  }
 }
 const order = GEOM_TYPES as unknown as string[]
 const geomTypes = order.filter((gt) => geomTypeSet.has(gt))
 return {
  fc: { type: 'FeatureCollection', features },
  featureCount: features.length,
  droppedFeatures: dropped,
  geomTypes,
  bbox: bboxSet ? ([bbox[0], bbox[1], bbox[2], bbox[3]] as [number, number, number, number]) : null,
  columns,
 }
}

export function parseDatasetUpload(format: 'geojson' | 'csv', content: string): ParseResult {
 if (format === 'csv') return csvToFC(content)
 let raw: unknown
 try {
  raw = JSON.parse(content)
 } catch {
  throw new Error('GeoJSON invalid: the file is not valid JSON (check for truncated download or encoding damage)')
 }
 return geojsonToFC(raw)
}

/**
 * Dataset read access: the uploader, an admin, or (when the dataset is
 * attached to a project) any project member. Returns the userId allowed to
 * read or null.
 */
export async function assertDatasetReadable(opts: {
 ownerId: string
 projectId: string | null
 userId: string
 isAdmin: boolean
}): Promise<boolean> {
 await ensureProjectDatasetTables()
 if (opts.isAdmin || opts.ownerId === opts.userId) return true
 if (!opts.projectId) return false
 const { projectAccess } = await import('@/lib/collab')
 const access = await projectAccess(opts.projectId, opts.userId)
 return access.ok
}
