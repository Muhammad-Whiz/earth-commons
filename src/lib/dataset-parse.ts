/**
 * V3 Phase 11 data depth: server-side parsing and validation for uploaded
 * datasets. The client only reads the raw file text; ALL validation and
 * normalization happens here so the stored FeatureCollection is trustworthy.
 *
 * Shapefile contract (honest, enforced): the upload is a zip archive that must
 * contain at least one .shp (with its .shx and .dbf sidecars; a .prj is
 * honored when present). The zip is decoded server-side with shpjs and the
 * resulting features run through the exact same geometry validation as
 * GeoJSON, so a stored shapefile dataset is indistinguishable from a stored
 * GeoJSON one downstream (Atlas layer, GIS LAB).
 *
 * GeoPackage contract (honest, enforced): the upload is a real SQLite database
 * file (magic "SQLite format 3") holding the gpkg_contents and
 * gpkg_geometry_columns system tables. It is opened server-side with sql.js
 * (pure WASM SQLite, no native binary), every table flagged data_type
 * 'features' is read row by row, the GeoPackage binary geometry blob is
 * decoded (GP header + standard WKB, ISO type numbering for Z/M), and the
 * resulting features run through the exact same geometry validation as
 * GeoJSON. Only geographic WGS84 (srs_id 4326) data is accepted; anything
 * else is rejected with an honest message so a projected file can never
 * render as garbage on the map.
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
export const DATASET_MAX_CHARS = 3_000_000 // ~3 MB of text per upload (geojson/csv)
export const DATASET_MAX_SHAPEFILE_BYTES = 6_000_000 // ~6 MB decoded zip per upload
export const DATASET_MAX_GPKG_BYTES = 6_000_000 // ~6 MB decoded SQLite file per upload
export const DATASET_MAX_CONTENT_CHARS = 8_000_000 // request cap: base64 of a 6 MB binary is exactly 8,000,000 chars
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

// strip an optional data URL prefix, base64-decode, then run the zip structure
// checks (shared base64 handling lives in decodeBinaryUpload above)
function decodeBase64(content: string): Buffer {
 const buf = decodeBinaryUpload(content, 'Shapefile', DATASET_MAX_SHAPEFILE_BYTES)
 // zip structure validation BEFORE the shapefile parser: a garbage buffer with
 // PK magic can hang the unzip loop, so require a real End of Central Directory
 // record, a sane central directory, and at least one .shp entry
 if (!(buf[0] === 0x50 && buf[1] === 0x4b)) {
  throw new Error('Shapefile upload invalid: this is not a zip archive (missing PK magic). A shapefile upload must be the .zip containing .shp/.shx/.dbf, not the bare .shp')
 }
 const minEocd = Math.max(0, buf.length - 66_000)
 let eocd = -1
 for (let i = buf.length - 22; i >= minEocd; i--) {
  if (buf[i] === 0x50 && buf[i + 1] === 0x4b && buf[i + 2] === 0x05 && buf[i + 3] === 0x06) {
   eocd = i
   break
  }
 }
 if (eocd < 0) {
  throw new Error('Shapefile upload invalid: the zip has no End of Central Directory record, so it is truncated or corrupt. Re-create the archive and try again')
 }
 const entryCount = buf.readUInt16LE(eocd + 10)
 const cdSize = buf.readUInt32LE(eocd + 12)
 const cdOffset = buf.readUInt32LE(eocd + 16)
 if (entryCount === 0 || cdOffset + cdSize > buf.length || entryCount * 46 > cdSize + 22) {
  throw new Error('Shapefile upload invalid: the zip central directory is corrupt (entry table does not match the archive)')
 }
 const cd = buf.subarray(cdOffset, cdOffset + cdSize)
 if (cd.indexOf(Buffer.from('.shp')) < 0) {
  throw new Error('Shapefile upload invalid: the zip contains no .shp entry. Pack the .shp together with its .shx and .dbf sidecars (a .prj is honored when present)')
 }
 return buf
}

async function shapefileZipToFC(content: string): Promise<ParseResult> {
 const buf = decodeBase64(content)
 let shaped: unknown
 try {
  const mod = await import('shpjs')
  const shp = (typeof mod.default === 'function' ? mod.default : (mod as unknown)) as (b: Buffer) => Promise<unknown>
  shaped = await shp(buf)
 } catch (e) {
  const msg = e instanceof Error ? e.message : String(e)
  throw new Error(`Shapefile parse failed: ${msg}. The zip must contain a .shp with its .shx and .dbf sidecars (a .prj is honored when present)`)
 }
 // shpjs returns a FeatureCollection for a single layer, or an array of
 // FeatureCollections when the zip holds several .shp files: merge honestly
 if (Array.isArray(shaped)) {
  const merged = shaped.flatMap((fc) => (fc && typeof fc === 'object' && Array.isArray((fc as { features?: unknown }).features) ? (fc as { features: unknown[] }).features : []))
  if (merged.length === 0) {
   throw new Error('Shapefile parse failed: the zip contained shapefile layers but none produced features')
  }
  return geojsonToFC({ type: 'FeatureCollection', features: merged })
 }
 return geojsonToFC(shaped)
}

// ---- GeoPackage (.gpkg): real SQLite file, read with sql.js (pure WASM) ----

// Minimal sql.js surface used here (typed locally so the parser does not
// depend on the full @types shape of the emscripten module)
interface SqlRows {
 columns: string[]
 values: unknown[][]
}
interface SqlDatabase {
 exec(sql: string): SqlRows[]
 close(): void
}
interface SqlJsStatic {
 Database: new (data?: Uint8Array | Buffer) => SqlDatabase
}

// strip an optional data URL prefix and base64-decode a binary upload (shared
// by shapefile zip and GeoPackage; per-format magic checks happen afterwards)
function decodeBinaryUpload(content: string, kindLabel: string, maxBytes: number): Buffer {
 let b64 = content.trim()
 const comma = b64.indexOf(',')
 if (b64.startsWith('data:') && comma >= 0) b64 = b64.slice(comma + 1)
 b64 = b64.replace(/\s+/g, '')
 if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) {
  throw new Error(`${kindLabel} upload invalid: the file content is not base64 (read the file as binary on the client before uploading)`)
 }
 let buf: Buffer
 try {
  buf = Buffer.from(b64, 'base64')
 } catch {
  throw new Error(`${kindLabel} upload invalid: the base64 payload could not be decoded`)
 }
 if (buf.length === 0) {
  throw new Error(`${kindLabel} upload invalid: decoded payload is empty`)
 }
 if (buf.length > maxBytes) {
  throw new Error(`${kindLabel} too large: the decoded file is ${buf.length} bytes, the cap is ${maxBytes} bytes. Split the file or simplify the geometries.`)
 }
 return buf
}

// read one geometry out of a GeoPackage binary blob: "GP" magic, header flags
// (bit0 byte order, bits1-3 envelope indicator, bit4 empty, bit5 extended),
// int32 srs_id, then standard WKB. Returns { geometry, srsId } with geometry
// null for empty geometries (the validator counts those as dropped honestly).
function gpkgBlobToGeometry(blob: Uint8Array): { geometry: unknown; srsId: number } {
 if (blob.length < 8 || blob[0] !== 0x47 || blob[1] !== 0x50) {
  throw new Error('GeoPackage parse failed: a geometry blob does not start with the GP magic bytes, so this file is not a valid GeoPackage feature table')
 }
 const flags = blob[3]
 const little = (flags & 0x01) === 1
 const envIndicator = (flags >> 1) & 0x07
 const empty = (flags & 0x10) !== 0
 if ((flags & 0x20) !== 0) {
  throw new Error('GeoPackage parse failed: the file stores Extended GeoPackage Binary geometries, which this parser does not support (re-export with standard GeoPackage encoding)')
 }
 const envBytes = [0, 32, 48, 48, 64][envIndicator]
 if (envBytes === undefined) {
  throw new Error(`GeoPackage parse failed: invalid envelope indicator ${envIndicator} in the geometry header`)
 }
 const view = new DataView(blob.buffer, blob.byteOffset, blob.byteLength)
 const srsId = view.getInt32(4, little)
 const wkbStart = 8 + envBytes
 if (empty) return { geometry: null, srsId }
 if (wkbStart >= blob.length) {
  throw new Error('GeoPackage parse failed: a geometry blob ends before its WKB payload starts (truncated file)')
 }
 return { geometry: wkbToGeometry(view, wkbStart), srsId }
}

// standard WKB reader. Type words per OGC: 1-7 are 2D; ISO SQL/MM adds
// 1000 (Z), 2000 (M), 3000 (ZM) multiplied families, which is what GeoPackage
// stores. Anything else (e.g. EWKB with high-bit flags) is rejected with an
// honest error instead of being silently misread.
function wkbToGeometry(view: DataView, offset: number): unknown {
 const little = view.getUint8(offset) === 1
 let p = offset + 1
 const typeWord = view.getUint32(p, little)
 p += 4
 const dims = Math.floor(typeWord / 1000)
 const base = typeWord % 1000
 if (dims > 3 || base < 1 || base > 7) {
  throw new Error(`GeoPackage parse failed: unsupported WKB type word ${typeWord} (expected OGC 1-7 or ISO 1000-3007 numbering)`)
 }
 const stride = 2 + (dims === 1 || dims === 3 ? 1 : 0) + (dims === 2 || dims === 3 ? 1 : 0)
 const readPoint = (pos: number): { c: [number, number]; next: number } => {
  const x = view.getFloat64(pos, little)
  const y = view.getFloat64(pos + 8, little)
  return { c: [x, y], next: pos + 8 * stride }
 }
 const readPoints = (pos: number, n: number): { coords: [number, number][]; next: number } => {
  const coords: [number, number][] = []
  let cur = pos
  for (let i = 0; i < n; i++) {
   const r = readPoint(cur)
   coords.push(r.c)
   cur = r.next
  }
  return { coords, next: cur }
 }
 switch (base) {
  case 1: { // Point
   const r = readPoint(p)
   return { type: 'Point', coordinates: r.c }
  }
  case 2: { // LineString
   const n = view.getUint32(p, little)
   const r = readPoints(p + 4, n)
   return { type: 'LineString', coordinates: r.coords }
  }
  case 3: { // Polygon
   const rings: [number, number][][] = []
   let cur = p
   const nRings = view.getUint32(cur, little)
   cur += 4
   for (let i = 0; i < nRings; i++) {
    const n = view.getUint32(cur, little)
    const r = readPoints(cur + 4, n)
    rings.push(r.coords)
    cur = r.next
   }
   return { type: 'Polygon', coordinates: rings }
  }
  case 4: // MultiPoint
  case 5: // MultiLineString
  case 6: { // MultiPolygon
   const n = view.getUint32(p, little)
   const parts: unknown[] = []
   let cur = p + 4
   for (let i = 0; i < n; i++) {
    const g = wkbToGeometry(view, cur)
    parts.push(g)
    // nested geometry length: re-walk to find the end (wkbToGeometry returns
    // only the value, so advance by re-parsing length via a scanner below)
    cur = wkbSkip(view, cur)
   }
   const multiName = base === 4 ? 'MultiPoint' : base === 5 ? 'MultiLineString' : 'MultiPolygon'
   return { type: multiName, coordinates: parts.map((g) => (g as { coordinates: unknown }).coordinates) }
  }
  case 7: { // GeometryCollection: flattened by the caller into candidate features
   const n = view.getUint32(p, little)
   const parts: unknown[] = []
   let cur = p + 4
   for (let i = 0; i < n; i++) {
    parts.push(wkbToGeometry(view, cur))
    cur = wkbSkip(view, cur)
   }
   return { type: 'GeometryCollection', geometries: parts }
  }
  default:
   throw new Error(`GeoPackage parse failed: unsupported WKB base type ${base}`)
 }
}

// advance past one WKB geometry without building it (needed to walk the
// nested members of Multi* and GeometryCollection containers)
function wkbSkip(view: DataView, offset: number): number {
 const little = view.getUint8(offset) === 1
 let p = offset + 1
 const typeWord = view.getUint32(p, little)
 p += 4
 const dims = Math.floor(typeWord / 1000)
 const base = typeWord % 1000
 if (dims > 3 || base < 1 || base > 7) {
  throw new Error(`GeoPackage parse failed: unsupported WKB type word ${typeWord} while walking nested geometries`)
 }
 const stride = 2 + (dims === 1 || dims === 3 ? 1 : 0) + (dims === 2 || dims === 3 ? 1 : 0)
 const pointBytes = 8 * stride
 const skipPoints = (pos: number, n: number): number => pos + n * pointBytes
 switch (base) {
  case 1: {
   const n = view.getUint32(p, little)
   return skipPoints(p + 4, n)
  }
  case 2: {
   const n = view.getUint32(p, little)
   return skipPoints(p + 4, n)
  }
  case 3: {
   let cur = p
   const nRings = view.getUint32(cur, little)
   cur += 4
   for (let i = 0; i < nRings; i++) {
    const n = view.getUint32(cur, little)
    cur = skipPoints(cur + 4, n)
   }
   return cur
  }
  case 4:
  case 5:
  case 6:
  case 7: {
   let cur = p
   const n = view.getUint32(cur, little)
   cur += 4
   for (let i = 0; i < n; i++) cur = wkbSkip(view, cur)
   return cur
  }
  default:
   throw new Error(`GeoPackage parse failed: unsupported WKB base type ${base}`)
 }
}

// quote a SQLite identifier for the system-table-driven SELECT statements
function sqlIdent(name: string): string {
 return '"' + name.replace(/"/g, '""') + '"'
}

async function loadSqlJs(): Promise<SqlJsStatic> {
 const mod = (await import('sql.js')) as unknown as { default?: unknown }
 const init = (mod.default ?? mod) as (cfg?: Record<string, unknown>) => Promise<SqlJsStatic>
 // Resolve the wasm binary on disk. The path is deliberately assembled at
 // runtime from parts: a literal request string would be resolved statically
 // by the bundler, and a .wasm file cannot be a bundler external (Turbopack
 // build error "Only .mjs, .cjs, .js, .json, or .node can be handled by
 // Node.js"). Strategy order: node resolution from this module, then
 // node_modules under the current working directory (covers standalone runs).
 const wasmRel = ['sql.js', 'dist', 'sql-wasm.wasm'].join('/')
 const candidates: string[] = []
 try {
  const { createRequire } = await import('module')
  const req = createRequire(import.meta.url)
  candidates.push(req.resolve(wasmRel))
 } catch {
  // node resolution failed: fall through to the cwd candidate
 }
 try {
  const path = await import('path')
  candidates.push(path.join(process.cwd(), 'node_modules', wasmRel))
 } catch {
  // no cwd candidate either
 }
 const fs = await import('fs')
 for (const c of candidates) {
  try {
   if (c && fs.existsSync(c)) {
    const wasmBinary = fs.readFileSync(c)
    return await init({ wasmBinary })
   }
  } catch {
   // try the next candidate
  }
 }
 throw new Error('GeoPackage parse failed: the sql.js wasm runtime could not be located on the server (deployment packaging issue)')
}

async function gpkgToFC(content: string): Promise<ParseResult> {
 const buf = decodeBinaryUpload(content, 'GeoPackage', DATASET_MAX_GPKG_BYTES)
 if (buf.length < 16 || !buf.subarray(0, 16).equals(Buffer.from('SQLite format 3\0', 'binary'))) {
  throw new Error('GeoPackage upload invalid: this is not a SQLite database file (missing the "SQLite format 3" magic header). Upload the .gpkg file itself, not a renamed or zipped copy')
 }
 const SQL = await loadSqlJs()
 let db: SqlDatabase
 try {
  db = new SQL.Database(buf)
 } catch (e) {
  const msg = e instanceof Error ? e.message : String(e)
  throw new Error(`GeoPackage parse failed: the SQLite file could not be opened (${msg})`)
 }
 try {
  const systemTables = db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('gpkg_contents','gpkg_geometry_columns')")
  const found = new Set((systemTables[0]?.values ?? []).map((r) => String(r[0])))
  if (!found.has('gpkg_contents') || !found.has('gpkg_geometry_columns')) {
   throw new Error('GeoPackage invalid: this is a SQLite database but it has no gpkg_contents / gpkg_geometry_columns system tables, so it is not a GeoPackage (aspatial SQLite files are not map data)')
  }
  // feature tables: data_type 'features', joined with their geometry column
  const contents = db.exec("SELECT table_name FROM gpkg_contents WHERE data_type = 'features'")
  const tables = (contents[0]?.values ?? []).map((r) => String(r[0]))
  if (tables.length === 0) {
   throw new Error('GeoPackage invalid: gpkg_contents lists no feature tables (the file holds only attributes or aspatial data), so there is nothing to draw on a map')
  }
  const geomCols = db.exec('SELECT table_name, column_name, srs_id FROM gpkg_geometry_columns')
  const geomByTable = new Map<string, { column: string; srs: number }>()
  for (const row of geomCols[0]?.values ?? []) {
   geomByTable.set(String(row[0]), { column: String(row[1]), srs: Number(row[2]) })
  }
  type Candidate = { properties: Record<string, unknown> | null; geometry: { type: string; coordinates: unknown } | null }
  const candidates: Candidate[] = []
  let seenSrs = 0
  for (const table of tables) {
   const meta = geomByTable.get(table)
   if (!meta) continue // aspatial feature entry without geometry registration: skip honestly
   const geomColumn = meta.column
   const info = db.exec(`PRAGMA table_info(${sqlIdent(table)})`)
   const cols = (info[0]?.columns ?? [])
   const nameIdx = cols.indexOf('name')
   const colNames = (info[0]?.values ?? []).map((r) => String(r[nameIdx >= 0 ? nameIdx : 1]))
   const propIdx: number[] = []
   colNames.forEach((c, i) => {
    if (c !== geomColumn) propIdx.push(i)
   })
   const rows = db.exec(`SELECT * FROM ${sqlIdent(table)}`)
   const header = rows[0]
   if (!header) continue
   for (const row of header.values) {
    const props: Record<string, unknown> = {}
    for (const i of propIdx) {
     const v = row[i]
     if (v === null || v === undefined) props[colNames[i]] = null
     else if (v instanceof Uint8Array || typeof v === 'number' || typeof v === 'string') {
      props[colNames[i]] = v instanceof Uint8Array ? null : v // binary columns are not text-safe: stored as null, honestly
     } else {
      props[colNames[i]] = String(v)
     }
    }
    const geomIdx = header.columns.indexOf(geomColumn)
    const blob = row[geomIdx >= 0 ? geomIdx : row.length - 1]
    if (!(blob instanceof Uint8Array)) {
     candidates.push({ properties: props, geometry: null })
     continue
    }
    const parsed = gpkgBlobToGeometry(blob)
    seenSrs = seenSrs || parsed.srsId
    if (parsed.srsId !== 4326 && parsed.srsId !== 0) {
     throw new Error(`GeoPackage invalid: the geometry column uses SRID ${parsed.srsId}, but this upload path accepts geographic WGS84 (SRID 4326) only. Reproject the file (for example with ogr2ogr -t_srs EPSG:4326) and upload again`)
    }
    const g = parsed.geometry as { type: string; geometries?: unknown[] } | null
    if (!g) {
     candidates.push({ properties: props, geometry: null })
     continue
    }
    if (g.type === 'GeometryCollection' && Array.isArray(g.geometries)) {
     for (const sub of g.geometries) {
      candidates.push({ properties: props, geometry: sub as { type: string; coordinates: unknown } })
     }
    } else {
     candidates.push({ properties: props, geometry: g as { type: string; coordinates: unknown } })
    }
   }
  }
  if (candidates.length === 0) {
   throw new Error(`GeoPackage parsed but no features were read: ${tables.length} feature table(s) registered (${tables.slice(0, 4).join(', ')}) produced zero rows`)
  }
  if (seenSrs === 0) seenSrs = 4326
  void seenSrs // srs validated per blob above; kept for future aggregate checks
  return geojsonToFC({ type: 'FeatureCollection', features: candidates.map((c) => ({ type: 'Feature', properties: c.properties, geometry: c.geometry })) })
 } finally {
  db.close()
 }
}

export async function parseDatasetUpload(format: 'geojson' | 'csv' | 'shapefile' | 'gpkg', content: string): Promise<ParseResult> {
 if (format === 'csv') return csvToFC(content)
 if (format === 'shapefile') return shapefileZipToFC(content)
 if (format === 'gpkg') return gpkgToFC(content)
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
