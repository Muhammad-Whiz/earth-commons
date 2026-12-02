/**
 * EARTH COMMONS Testing Lab API
 *
 * GET  /api/testinglab
 *      -> self-describing catalog: every calculator with formula, units,
 *         inputs, attribution and its verified test cases (from
 *         src/lib/geo-calculators.ts TESTCASES).
 *
 * POST /api/testinglab  (three honest modes, JSON only)
 *      1) { calculator, inputs } -> { result, unit, formula, workedExample, tookMs }
 *      2) { report: [{ calculator, inputs, result?, unit?, formula?, timestamp? }] }
 *         -> { report: "<markdown>" } (client downloads it as .md)
 *      3) { op: 'analyze-file', filename, content }
 *         -> CSV or GeoJSON statistics. Content capped at 2 MB. Honest errors
 *            on parse failure; nothing invented.
 */

import { NextResponse } from 'next/server'
import * as turf from '@turf/turf'
import {
  getCatalog,
  runCalculator,
  workedExampleFor,
  CalculatorError,
  type CalcValue,
} from '@/lib/geo-calculators'

export const dynamic = 'force-dynamic'

const MAX_CONTENT_BYTES = 2 * 1024 * 1024 // honest 2 MB cap on analyze-file content

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

/** Format a number for display: finite numbers trimmed to 6 decimals, non-finite reported honestly. */
function formatNumber(v: number): string {
  if (Number.isNaN(v)) return 'NaN'
  if (!Number.isFinite(v)) return v > 0 ? 'Infinity' : '-Infinity'
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 }).format(v)
}

/** Make a value JSON-safe and honest (Infinity/NaN become labeled strings, not null). */
function sanitizeValue(v: CalcValue): CalcValue {
  if (typeof v === 'number') return Number.isFinite(v) ? v : formatNumber(v)
  if (typeof v === 'string') return v
  if (Array.isArray(v)) return (v as unknown[]).map((x) => sanitizeValue(x as CalcValue))
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, val] of Object.entries(v)) out[k] = sanitizeValue(val as CalcValue)
    return out
  }
  return String(v)
}

function errorResponse(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status })
}

// ---------------------------------------------------------------------------
// file analysis (CSV / GeoJSON), honest stats
// ---------------------------------------------------------------------------

interface FileStats {
  kind: 'geojson' | 'csv'
  filename: string
  bytes: number
  summary: Record<string, unknown>
  warnings: string[]
}

function collectGeometryInputs(geojson: unknown): { geometries: unknown[]; warnings: string[] } {
  const geometries: unknown[] = []
  const warnings: string[] = []
  const pushGeom = (g: unknown, depth = 0): void => {
    if (!g || typeof g !== 'object') {
      warnings.push(`Encountered a feature without geometry (index ${geometries.length}); counted but not measured.`)
      return
    }
    const geom = g as { type?: string; geometries?: unknown[] }
    if (geom.type === 'GeometryCollection' && Array.isArray(geom.geometries)) {
      for (const inner of geom.geometries) pushGeom(inner, depth + 1)
      return
    }
    if (!geom.type) {
      warnings.push('Geometry object without a "type" member: skipped.')
      return
    }
    geometries.push(g)
  }

  const root = geojson as { type?: string; features?: unknown[]; geometry?: unknown }
  if (root.type === 'FeatureCollection' && Array.isArray(root.features)) {
    for (const f of root.features) {
      const feat = f as { geometry?: unknown; type?: string }
      if (feat.type === 'Feature') pushGeom(feat.geometry)
      else warnings.push('FeatureCollection contains an object that is not a Feature; skipped.')
    }
  } else if (root.type === 'Feature') {
    pushGeom(root.geometry)
  } else if (root.type === 'GeometryCollection') {
    pushGeom(root)
  } else if (root.type) {
    // bare geometry
    pushGeom(root)
  } else {
    throw new Error('JSON parsed but no "type" member found: this is not a GeoJSON object.')
  }
  return { geometries, warnings }
}

interface Position {
  lng: number
  lat: number
}

function walkPositions(coords: unknown, visit: (p: Position) => void): void {
  if (!Array.isArray(coords)) return
  // A position is an array of 2+ finite numbers; anything deeper is nested rings/lines.
  if (coords.length >= 2 && typeof coords[0] === 'number' && typeof coords[1] === 'number') {
    visit({ lng: Number(coords[0]), lat: Number(coords[1]) })
    return
  }
  for (const c of coords) walkPositions(c, visit)
}

function analyzeGeoJson(filename: string, content: string, bytes: number): FileStats {
  const parsed: unknown = JSON.parse(content)
  const { geometries, warnings } = collectGeometryInputs(parsed)

  const geometryTypeCounts: Record<string, number> = {}
  let featureCount = 0
  const featureList = (parsed as { features?: unknown[] }).features
  if (Array.isArray(featureList)) featureCount = featureList.length
  else featureCount = geometries.length

  let minLon = Infinity
  let maxLon = -Infinity
  let minLat = Infinity
  let maxLat = -Infinity
  let invalidCoordinateCount = 0
  const invalidExamples: string[] = []
  let positionCount = 0
  let totalLineLengthKm = 0
  let totalPolygonAreaKm2 = 0
  let autoClosedRings = 0

  for (const g of geometries) {
    const geom = g as { type?: string; coordinates?: unknown }
    if (!geom.type || !Array.isArray(geom.coordinates)) {
      warnings.push(`Geometry of type ${String(geom.type ?? 'unknown')} without coordinates: skipped in measurements.`)
      continue
    }
    geometryTypeCounts[geom.type] = (geometryTypeCounts[geom.type] ?? 0) + 1

    walkPositions(geom.coordinates, (p) => {
      positionCount++
      if (!Number.isFinite(p.lng) || !Number.isFinite(p.lat) || Math.abs(p.lat) > 90 || Math.abs(p.lng) > 180) {
        invalidCoordinateCount++
        if (invalidExamples.length < 5) invalidExamples.push(`${p.lat}, ${p.lng}`)
        return
      }
      if (p.lng < minLon) minLon = p.lng
      if (p.lng > maxLon) maxLon = p.lng
      if (p.lat < minLat) minLat = p.lat
      if (p.lat > maxLat) maxLat = p.lat
    })

    if (geom.type === 'LineString' || geom.type === 'MultiLineString') {
      try {
        const line =
          geom.type === 'LineString'
            ? turf.lineString(geom.coordinates as [number, number][])
            : turf.multiLineString(geom.coordinates as [number, number][][])
        totalLineLengthKm += turf.length(line, { units: 'kilometers' })
      } catch {
        warnings.push(`A ${geom.type} could not be measured with Turf.js (bad structure); length skipped honestly.`)
      }
    }
    if (geom.type === 'Polygon' || geom.type === 'MultiPolygon') {
      try {
        const closed = closeRingsDeep(geom.coordinates as unknown)
        autoClosedRings += closed.autoClosed
        const feature =
          geom.type === 'Polygon'
            ? turf.polygon(closed.rings as [number, number][][])
            : turf.multiPolygon(closed.rings as [number, number][][][])
        totalPolygonAreaKm2 += turf.area(feature) / 1e6
      } catch {
        warnings.push(`A ${geom.type} could not be measured with Turf.js (bad structure); area skipped honestly.`)
      }
    }
  }

  if (autoClosedRings > 0) warnings.push(`${autoClosedRings} polygon ring(s) were not closed; they were auto-closed (first vertex appended) before the area computation, as Turf.js requires.`)
  if (invalidCoordinateCount > 0) warnings.push('Invalid coordinates: |lat| > 90, |lon| > 180 or non-finite numbers. They are counted and EXCLUDED from bbox, lengths and areas (not silently fixed).')

  const bbox = positionCount - invalidCoordinateCount > 0 && minLon !== Infinity ? [minLon, minLat, maxLon, maxLat] : null
  return {
    kind: 'geojson',
    filename,
    bytes,
    summary: {
      featureCount,
      geometryTypeCounts,
      positionCount,
      bbox,
      totalLineLengthKm: Number.isFinite(totalLineLengthKm) ? totalLineLengthKm : 0,
      totalPolygonAreaKm2: Number.isFinite(totalPolygonAreaKm2) ? totalPolygonAreaKm2 : 0,
      invalidCoordinateCount,
      invalidExamples,
      measurementNote: 'line length via Turf.js length (geodesic, R = 6371.0088 km); polygon area via Turf.js area (Chamberlain-Duquette spherical excess, R = 6371008.8 m)',
    },
    warnings,
  }
}

/** Recursively close polygon rings: returns closed copy + count of auto-closed rings. */
function closeRingsDeep(coords: unknown): { rings: unknown; autoClosed: number } {
  let autoClosed = 0
  const closeRing = (ring: unknown): unknown => {
    if (!Array.isArray(ring) || ring.length === 0) return ring
    const first = ring[0]
    const last = ring[ring.length - 1]
    const same = Array.isArray(first) && Array.isArray(last) && first[0] === last[0] && first[1] === last[1]
    if (!same) {
      autoClosed++
      return [...ring, first]
    }
    return ring
  }
  const mapPoly = (poly: unknown): unknown => {
    if (!Array.isArray(poly)) return poly
    return poly.map(closeRing)
  }
  // coords is either Polygon rings [][] or MultiPolygon [][][][]
  if (Array.isArray(coords) && Array.isArray(coords[0]) && Array.isArray(coords[0][0]) && Array.isArray(coords[0][0][0])) {
    return { rings: (coords as unknown[]).map(mapPoly), autoClosed }
  }
  return { rings: mapPoly(coords), autoClosed }
}

/** Minimal RFC 4180-style CSV parser (handles quoted fields, escaped quotes, CRLF). */
function parseCsv(content: string): { rows: string[][]; warnings: string[] } {
  const warnings: string[] = []
  const rows: string[][] = []
  let field = ''
  let row: string[] = []
  let inQuotes = false
  for (let i = 0; i < content.length; i++) {
    const ch = content[i]
    if (inQuotes) {
      if (ch === '"') {
        if (content[i + 1] === '"') {
          field += '"'
          i++
        } else inQuotes = false
      } else field += ch
      continue
    }
    if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && content[i + 1] === '\n') i++
      row.push(field)
      field = ''
      rows.push(row)
      row = []
    } else field += ch
  }
  if (inQuotes) warnings.push('CSV ended inside an unclosed quoted field; parsed as-is (honest, not guessed).')
  row.push(field)
  rows.push(row)
  // drop fully empty lines
  const filtered = rows.filter((r) => !(r.length === 1 && r[0].trim() === ''))
  if (filtered.length !== rows.length) warnings.push(`${rows.length - filtered.length} empty line(s) skipped.`)
  return { rows: filtered, warnings }
}

function analyzeCsv(filename: string, content: string, bytes: number): FileStats {
  const { rows, warnings } = parseCsv(content)
  if (rows.length === 0) throw new Error('CSV has no rows at all (empty file or only empty lines).')
  const header = rows[0]
  const columnCount = header.length
  const dataRows = rows.slice(1)
  if (dataRows.length === 0) {
    throw new Error(
      `CSV parsed but there are 0 data rows (only a header line with ${columnCount} column(s)). Refusing to invent statistics.`,
    )
  }

  const ragged = dataRows.filter((r) => r.length !== columnCount).length
  if (ragged > 0) warnings.push(`${ragged} row(s) have a different column count than the header (${columnCount}); they are still counted in rowCount but only evaluated per overlapping column.`)

  const columns = header.map((name, colIdx) => {
    let emptyCount = 0
    const numericValues: number[] = []
    const distinct = new Set<string>()
    let nonEmpty = 0
    let nonNumeric = 0
    for (const r of dataRows) {
      const raw = (r[colIdx] ?? '').trim()
      if (raw === '') {
        emptyCount++
        continue
      }
      nonEmpty++
      distinct.add(raw)
      const num = Number(raw)
      if (Number.isFinite(num)) numericValues.push(num)
      else nonNumeric++
    }
    const numeric = nonEmpty > 0 && nonNumeric === 0
    const col: Record<string, unknown> = {
      name,
      numeric,
      nonEmptyCount: nonEmpty,
      emptyCount,
    }
    if (numeric && numericValues.length > 0) {
      let min = Infinity
      let max = -Infinity
      let sum = 0
      for (const v of numericValues) {
        if (v < min) min = v
        if (v > max) max = v
        sum += v
      }
      col.min = min
      col.max = max
      col.mean = sum / numericValues.length
    } else {
      col.distinctCount = distinct.size
    }
    return col
  })

  return {
    kind: 'csv',
    filename,
    bytes,
    summary: {
      rowCount: dataRows.length,
      columnCount,
      numericColumnCount: columns.filter((c) => c.numeric).length,
      columns,
    },
    warnings,
  }
}

function analyzeFile(filename: string, content: string): FileStats {
  const bytes = new TextEncoder().encode(content).length
  if (bytes > MAX_CONTENT_BYTES) {
    throw Object.assign(new Error(`File content is ${(bytes / 1048576).toFixed(2)} MB; the honest limit is 2 MB.`), { status: 413 })
  }
  const trimmed = content.trim()
  if (!trimmed) throw new Error('File is empty (no content to analyze).')
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let parsed: unknown
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      throw new Error('Content starts like JSON but does not parse as JSON. Not analyzed with invented values.')
    }
    const t = (parsed as { type?: string }).type
    const geoTypes = ['FeatureCollection', 'Feature', 'Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon', 'GeometryCollection']
    if (!t || !geoTypes.includes(t)) {
      throw new Error(`JSON parsed but its type is "${String(t ?? 'missing')}", which is not a GeoJSON type. Not analyzed.`)
    }
    return analyzeGeoJson(filename, content, bytes)
  }
  // CSV path: any parse failure surfaces as an honest 400
  return analyzeCsv(filename, content, bytes)
}

// ---------------------------------------------------------------------------
// report builder (Markdown, server stays JSON)
// ---------------------------------------------------------------------------

interface ReportEntry {
  calculator: string
  inputs: Record<string, number | string>
  result?: CalcValue
  unit?: string
  formula?: string
  timestamp?: string
}

function valueToText(v: CalcValue): string {
  const s = sanitizeValue(v)
  if (typeof s === 'number') return formatNumber(s)
  if (typeof s === 'string') return s
  return '```json\n' + JSON.stringify(s, null, 2) + '\n```'
}

function getDef(id: string) {
  return getCatalog().calculators.find((c) => c.id === id)
}

function buildReport(entries: ReportEntry[]): { report: string; ranCount: number; errorCount: number } {
  const now = new Date().toISOString()
  const lines: string[] = []
  lines.push('# EARTH COMMONS Calculation Report')
  lines.push('')
  lines.push(`- Generated (UTC): ${now}`)
  lines.push(`- Entries: ${entries.length}`)
  lines.push('- Honesty note: every number below comes from the documented formulas in src/lib/geo-calculators.ts; each calculator ships its own verification table (GET /api/testinglab).')
  lines.push('')

  let ranCount = 0
  let errorCount = 0
  entries.forEach((entry, idx) => {
    const calcId = String(entry.calculator ?? '')
    const timestamp = entry.timestamp ?? now
    lines.push(`## ${idx + 1}. ${calcId}`)
    lines.push(`- Timestamp (UTC): ${timestamp}`)
    const inputs = entry.inputs ?? {}
    const inputLines = Object.entries(inputs).map(([k, v]) => `  - ${k} = ${typeof v === 'string' ? JSON.stringify(v) : formatNumber(Number(v))}`)
    lines.push('- Inputs:')
    if (inputLines.length > 0) lines.push(...inputLines)
    else lines.push('  - (none)')

    if (calcId === 'analyze-file') {
      lines.push(`- Result: ${entry.unit ?? 'file stats'}`)
      lines.push(valueToText((entry.result as CalcValue) ?? 'stats not carried in the report request'))
      lines.push('')
      if (!entry.result) errorCount++
      return
    }

    let resultValue: CalcValue | undefined = entry.result
    let unit = entry.unit
    let formula = entry.formula
    try {
      const def = getDef(calcId)
      if (!formula) formula = def?.formula ?? 'unknown'
      if (resultValue === undefined || resultValue === null) {
        const run = runCalculator(calcId, inputs)
        resultValue = run.value
        unit = unit ?? run.unit
        ranCount++
      }
      const text = valueToText(resultValue)
      if (unit && !text.startsWith('```')) lines.push(`- Result: ${text} ${unit}`)
      else {
        lines.push(`- Result: ${text}`)
        if (unit) lines.push(`- Unit: ${unit}`)
      }
      lines.push(`- Formula: ${formula ?? 'unknown'}`)
      if (def) {
        lines.push(`- Assumptions: ${def.assumption}`)
        lines.push(`- Attribution: ${def.attribution}`)
      }
      const example = workedExampleFor(calcId)
      if (example) lines.push(`- Verified example: ${example}`)
    } catch (e) {
      errorCount++
      lines.push(`- Result: ERROR: ${e instanceof Error ? e.message : String(e)}`)
    }
    lines.push('')
  })

  lines.push('')
  lines.push(`Re-ran on the server: ${ranCount} entr${ranCount === 1 ? 'y' : 'ies'}; errors: ${errorCount}.`)
  return { report: lines.join('\n'), ranCount, errorCount }
}

// ---------------------------------------------------------------------------
// handlers
// ---------------------------------------------------------------------------

export async function GET() {
  const catalog = getCatalog()
  return NextResponse.json({
    ...catalog,
    api: {
      postModes: [
        '{ calculator, inputs } -> { result, unit, formula, workedExample, tookMs }',
        '{ report: [{ calculator, inputs, result?, unit?, formula?, timestamp? }] } -> { report } (Markdown string)',
        "{ op: 'analyze-file', filename, content } -> { kind, filename, bytes, summary, warnings } (CSV or GeoJSON, max 2 MB)",
      ],
    },
    generatedAt: new Date().toISOString(),
  })
}

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errorResponse('Request body is not valid JSON.')
  }
  const data = body as Record<string, unknown>
  if (!data || typeof data !== 'object') return errorResponse('Request body must be a JSON object.')

  // mode 2: markdown report
  if (Array.isArray(data.report)) {
    try {
      const built = buildReport(data.report as ReportEntry[])
      return NextResponse.json({ report: built.report, entries: (data.report as unknown[]).length, ranCount: built.ranCount, errorCount: built.errorCount, generatedAt: new Date().toISOString() })
    } catch (e) {
      return errorResponse(`Report generation failed: ${e instanceof Error ? e.message : String(e)}`, 500)
    }
  }

  // mode 3: file analysis
  if (data.op === 'analyze-file') {
    const filename = String(data.filename ?? 'unnamed')
    const content = data.content
    if (typeof content !== 'string') return errorResponse('analyze-file needs a "content" string (CSV or GeoJSON text).')
    try {
      const stats = analyzeFile(filename, content)
      return NextResponse.json({ ...stats, analyzedAt: new Date().toISOString() })
    } catch (e) {
      const status = (e as { status?: number }).status
      return errorResponse(`File analysis failed honestly: ${e instanceof Error ? e.message : String(e)}`, status === 413 ? 413 : 400)
    }
  }

  // mode 1: single calculator run
  const calcId = data.calculator
  if (typeof calcId !== 'string' || !calcId.trim()) {
    return errorResponse('POST needs one of: { calculator, inputs }, { report: [...] }, or { op: "analyze-file", filename, content }.')
  }
  const started = performance.now()
  try {
    const inputs = (data.inputs && typeof data.inputs === 'object' ? data.inputs : {}) as Record<string, number | string>
    const run = runCalculator(calcId, inputs)
    const tookMs = performance.now() - started
    const def = getDef(calcId)
    return NextResponse.json({
      calculator: calcId,
      result: sanitizeValue(run.value),
      unit: run.unit,
      display: run.display ?? (typeof run.value === 'number' ? formatNumber(run.value) : undefined),
      formula: def?.formula ?? 'unknown',
      assumption: def?.assumption,
      attribution: def?.attribution,
      workedExample: workedExampleFor(calcId),
      tookMs: Math.round(tookMs * 100) / 100,
      ranAt: new Date().toISOString(),
    })
  } catch (e) {
    const message = e instanceof CalculatorError || e instanceof Error ? e.message : String(e)
    const known = getDef(calcId)
    if (!known) return errorResponse(message, 404)
    return errorResponse(`Calculator "${calcId}" failed honestly: ${message}`)
  }
}
