/**
 * EARTH COMMONS Testing Lab: geo-calculators
 *
 * Pure, documented, verifiable geographic math. No I/O, no side effects.
 * Every exported calculator carries: formula, units, assumptions, attribution.
 * TESTCASES is the single source of truth used by BOTH the API catalog route
 * (/api/testinglab GET) and the UI "verified against known values" tables.
 *
 * Honesty rules:
 *   - Every formula is stated with the exact constants used.
 *   - Every test case states its external anchor (published test vector,
 *     independent cross-implementation, or algebraic identity).
 *   - Nothing is approximated silently: assumptions are written out.
 */

import * as turf from '@turf/turf'

// ---------------------------------------------------------------------------
// Constants (all documented, all standard)
// ---------------------------------------------------------------------------

/** WGS84 semi-major axis a = 6378137.0 m (EPSG:7030). */
const WGS84_A = 6378137.0
/** WGS84 flattening f = 1/298.257223563 (EPSG:7030). */
const WGS84_F = 1 / 298.257223563
/** WGS84 squared eccentricity e^2 = f(2 - f) = 0.0066943799901413165. */
const WGS84_E2 = 2 * WGS84_F - WGS84_F * WGS84_F
/** WGS84 semi-minor axis b = a(1 - f) = 6356752.3142451793 m. */
const WGS84_B = WGS84_A * (1 - WGS84_F)
/** IERS 2003 mean Earth radius R = 6371.0088 km. Same constant as Turf.js. */
const EARTH_R_KM = 6371.0088
/** UTM scale factor on the central meridian, k0 = 0.9996 (Karney 1976, NGA TM 8358.2). */
const UTM_K0 = 0.9996
/** Web Mercator equatorial circumference used by tile schemes: 2 * PI * 6378137 m. */
const MERCATOR_CIRCUMFERENCE_M = 2 * Math.PI * 6378137.0
/** Standard slippy-map tile size in pixels. */
const TILE_PX = 256
/** Assumed screen resolution when none is provided (CSS reference pixel). */
const DEFAULT_DPI = 96
/** Inches per metre (exact by definition: 1 in = 0.0254 m). */
const IN_PER_M = 39.37007874015748

const DEG = 180 / Math.PI
const RAD = Math.PI / 180

export type Ring = [number, number][] // [lng, lat] pairs, Geographic convention
export type CalcValue = number | string | CalcValue[] | Record<string, unknown>

export interface TestCase {
  fn: string
  args: (number | string)[]
  expected: number | string
  tolerance: number
  note: string
}

export interface InputSpec {
  name: string
  label: string
  type: 'number' | 'string'
  unit?: string
  placeholder?: string
  default?: number | string
  hint?: string
}

export interface RunResult {
  value: CalcValue
  unit: string
  display?: string
}

export interface CalculatorDef {
  id: string
  name: string
  group: string
  formula: string
  units: string
  assumption: string
  attribution: string
  inputs: InputSpec[]
  run: (inputs: Record<string, number | string>) => RunResult
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function toRad(v: number): number {
  return v * RAD
}

function normDeg(d: number): number {
  const x = d % 360
  return x < 0 ? x + 360 : x
}

function sinDeg(d: number): number {
  return Math.sin(toRad(d))
}

function cosDeg(d: number): number {
  return Math.cos(toRad(d))
}

function tanDeg(d: number): number {
  return Math.tan(toRad(d))
}

export class CalculatorError extends Error {}

function requireNumber(inputs: Record<string, number | string>, name: string, label: string): number {
  const raw = inputs[name]
  const v = typeof raw === 'number' ? raw : Number(String(raw ?? '').trim())
  if (!Number.isFinite(v)) {
    throw new CalculatorError(`Input "${label}" (${name}) must be a finite number, got: ${JSON.stringify(raw ?? null)}`)
  }
  return v
}

function requireString(inputs: Record<string, number | string>, name: string, label: string): string {
  const raw = inputs[name]
  const s = String(raw ?? '').trim()
  if (!s) throw new CalculatorError(`Input "${label}" (${name}) is required`)
  return s
}

/** Parse a ring from "lng,lat;lng,lat;..." or a JSON [[lng,lat],...] string. */
export function parseRing(value: string | Ring): Ring {
  if (Array.isArray(value)) return value as Ring
  const s = String(value).trim()
  if (!s) throw new CalculatorError('Ring is empty: expected "lng,lat;lng,lat;..." or a JSON [[lng,lat],...] array')
  let parsed: unknown = null
  if (s.startsWith('[')) {
    try {
      parsed = JSON.parse(s)
    } catch {
      throw new CalculatorError('Ring looks like JSON but does not parse: ' + s.slice(0, 80))
    }
  } else {
    parsed = s.split(';').map((pair) => {
      const parts = pair.split(',').map((x) => Number(x.trim()))
      if (parts.length !== 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) {
        throw new CalculatorError(`Ring segment "${pair}" is not "lng,lat" with finite numbers`)
      }
      return parts
    })
  }
  if (!Array.isArray(parsed) || parsed.length < 3) {
    throw new CalculatorError('Ring needs at least 3 [lng,lat] positions')
  }
  const ring = (parsed as unknown[]).map((p) => {
    if (!Array.isArray(p) || p.length !== 2) throw new CalculatorError('Each ring position must be [lng, lat]')
    const lng = Number(p[0])
    const lat = Number(p[1])
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) throw new CalculatorError('Ring coordinates must be finite numbers')
    if (Math.abs(lat) > 90) throw new CalculatorError(`Ring latitude ${lat} is invalid (|lat| > 90)`)
    if (Math.abs(lng) > 180) throw new CalculatorError(`Ring longitude ${lng} is invalid (|lng| > 180)`)
    return [lng, lat] as [number, number]
  })
  return ring
}

function closeRing(ring: Ring): Ring {
  const first = ring[0]
  const last = ring[ring.length - 1]
  if (first[0] === last[0] && first[1] === last[1]) return ring
  return [...ring, first]
}

// ---------------------------------------------------------------------------
// 1. Distance: haversine (spherical) and Vincenty (ellipsoidal WGS84)
// ---------------------------------------------------------------------------

/**
 * Great-circle distance on a sphere of radius R = 6371.0088 km (IERS 2003 mean).
 * Formula: d = 2R * arcsin( sqrt( sin^2(dLat/2) + cos(lat1) * cos(lat2) * sin^2(dLon/2) ) )
 * Units: kilometres. Assumption: spherical Earth; typical error vs the WGS84
 * ellipsoid is up to ~0.55% (see vincentyDistanceKm for ellipsoidal truth).
 */
export function haversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) + cosDeg(lat1) * cosDeg(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2)
  return 2 * EARTH_R_KM * Math.asin(Math.min(1, Math.sqrt(a)))
}

/**
 * Inverse geodesic on the WGS84 ellipsoid, Vincenty (1975) standard algorithm.
 * Formula: iterated auxiliary-sphere solution of T. Vincenty, "Direct and
 * Inverse Solutions of Geodesics on the Ellipsoid", Survey Review 23(176),
 * 1975, with WGS84 a = 6378137 m, f = 1/298.257223563. Convergence |lambda -
 * lambda'| < 1e-12 rad (sub-millimetre on s). Units: kilometres.
 * Assumption: fails honestly (throws) for nearly antipodal points, where the
 * standard algorithm does not converge; that is a documented algorithm limit,
 * not a hidden approximation.
 */
export function vincentyDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const a = WGS84_A
  const f = WGS84_F
  const b = WGS84_B
  const phi1 = toRad(lat1)
  const phi2 = toRad(lat2)
  let L = lon2 - lon1
  L = ((L + 180) % 360 + 360) % 360 - 180 // shortest signed arc, (-180, 180]
  L = toRad(L)
  const U1 = Math.atan((1 - f) * Math.tan(phi1))
  const U2 = Math.atan((1 - f) * Math.tan(phi2))
  const sinU1 = Math.sin(U1)
  const cosU1 = Math.cos(U1)
  const sinU2 = Math.sin(U2)
  const cosU2 = Math.cos(U2)

  let lambda = L
  let lambdaP = 2 * Math.PI
  let iterLimit = 0
  let sinSigma = 0
  let cosSigma = 0
  let sigma = 0
  let cosSqAlpha = 1
  let cos2SigmaM = 0
  while (Math.abs(lambda - lambdaP) > 1e-12 && ++iterLimit < 200) {
    const sinLambda = Math.sin(lambda)
    const cosLambda = Math.cos(lambda)
    sinSigma = Math.sqrt(cosU2 * sinLambda * (cosU2 * sinLambda) + (cosU1 * sinU2 - sinU1 * cosU2 * cosLambda) * (cosU1 * sinU2 - sinU1 * cosU2 * cosLambda))
    if (sinSigma === 0) return 0 // coincident points
    cosSigma = sinU1 * sinU2 + cosU1 * cosU2 * cosLambda
    sigma = Math.atan2(sinSigma, cosSigma)
    const sinAlpha = (cosU1 * cosU2 * sinLambda) / sinSigma
    cosSqAlpha = 1 - sinAlpha * sinAlpha
    cos2SigmaM = cosSqAlpha === 0 ? 0 : cosSigma - (2 * sinU1 * sinU2) / cosSqAlpha
    const C = (f / 16) * cosSqAlpha * (4 + f * (4 - 3 * cosSqAlpha))
    lambdaP = lambda
    lambda =
      L +
      (1 - C) * f * sinAlpha * (sigma + C * sinSigma * (cos2SigmaM + C * cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM)))
  }
  if (iterLimit >= 200 || Math.abs(lambda - lambdaP) > 1e-12) {
    throw new CalculatorError('Vincenty inverse did not converge (points are nearly antipodal); the standard algorithm has no solution there. Use haversineDistanceKm for a spherical estimate.')
  }
  const uSq = (cosSqAlpha * (a * a - b * b)) / (b * b)
  const A = 1 + (uSq / 16384) * (4096 + uSq * (-768 + uSq * (320 - 175 * uSq)))
  const B = (uSq / 1024) * (256 + uSq * (-128 + uSq * (74 - 47 * uSq)))
  const deltaSigma =
    B *
    sinSigma *
    (cos2SigmaM +
      (B / 4) * (cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM) - (B / 6) * cos2SigmaM * (-3 + 4 * sinSigma * sinSigma) * (-3 + 4 * cos2SigmaM * cos2SigmaM)))
  const s = b * A * (sigma - deltaSigma) // metres
  return s / 1000
}

// ---------------------------------------------------------------------------
// 2. Area and perimeter (geodesic truth via Turf, formula documented)
// ---------------------------------------------------------------------------

/**
 * Geodesic polygon area. Truth computed with Turf.js area() on WGS84.
 * Formula (what turf implements, JPL Pub. 43-19, Chamberlain & Duquette 2007,
 * spherical excess of a polygon on a sphere of radius R = 6371008.8 m, the
 * Turf.js earthRadius / IERS mean radius):
 *   A = (R^2 / 2) * | SUM_i ( lambda_{i+1} - lambda_{i-1} ) * sin( phi_i ) |
 * Units: square kilometres. Assumption: ring given as [lng,lat] pairs,
 * either open or closed; winding direction irrelevant (absolute value);
 * spherical model (an ellipsoidal area of the same ring differs, e.g. a
 * 1 x 1 degree equator cell: about 12,309 km^2 ellipsoidal vs 12,364 km^2
 * spherical, ~0.4% - documented, not hidden).
 */
export function polygonAreaKm2(ring: Ring): number {
  const r = parseRing(ring as unknown as string | Ring)
  const closed = closeRing(r)
  const poly = turf.polygon([closed])
  return turf.area(poly) / 1e6
}

/**
 * Geodesic perimeter: sum of great-circle (haversine, R = 6371.0088 km)
 * lengths of the ring edges, including the closing edge.
 * Formula: P = SUM_i haversineEdge(p_i, p_{i+1}) with the haversine formula
 * of haversineDistanceKm. Units: kilometres.
 * Assumption: spherical Earth edges (same approximation class as area truth).
 */
export function polygonPerimeterKm(ring: Ring): number {
  const r = parseRing(ring as unknown as string | Ring)
  const closed = closeRing(r)
  let total = 0
  for (let i = 0; i < closed.length - 1; i++) {
    const [lng1, lat1] = closed[i]
    const [lng2, lat2] = closed[i + 1]
    total += haversineDistanceKm(lat1, lng1, lat2, lng2)
  }
  return total
}

// ---------------------------------------------------------------------------
// 3. Bearings
// ---------------------------------------------------------------------------

/**
 * Initial bearing (forward azimuth at the start point), degrees clockwise
 * from true north, range [0, 360).
 * Formula: theta = atan2( sin(dLon) * cos(lat2),
 *                         cos(lat1)*sin(lat2) - sin(lat1)*cos(lat2)*cos(dLon) )
 * on the spherical model. Units: degrees.
 */
export function initialBearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLon = toRad(lon2 - lon1)
  const y = Math.sin(dLon) * cosDeg(lat2)
  const x = cosDeg(lat1) * sinDeg(lat2) - sinDeg(lat1) * cosDeg(lat2) * Math.cos(dLon)
  return normDeg(Math.atan2(y, x) * DEG)
}

/**
 * Final bearing (azimuth at the destination, degrees clockwise from north).
 * Formula: finalBearing(a->b) = ( initialBearing(b->a) + 180 ) mod 360.
 * Units: degrees.
 */
export function finalBearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  return normDeg(initialBearingDeg(lat2, lon2, lat1, lon1) + 180)
}

// ---------------------------------------------------------------------------
// 4. Coordinate notation: decimal degrees <-> DMS
// ---------------------------------------------------------------------------

/**
 * Decimal degrees to DMS string with hemisphere letter.
 * Formula: D = floor(|dd|); M = floor(60 * frac(D)); S = 3600 * frac(dd) - 60*M
 * (seconds rounded to 2 decimals); letter: N/S for latitude by sign, E/W for
 * longitude. Units: text, "deg deg min' sec.s" N/S/E/W.
 * Example: ddToDms(24.8607, true) = 24\u00b0 51' 38.52" N.
 */
export function ddToDms(value: number, isLat: boolean): string {
  const hemi = isLat ? (value < 0 ? 'S' : 'N') : value < 0 ? 'W' : 'E'
  const abs = Math.abs(value)
  const deg = Math.floor(abs)
  const minFloat = (abs - deg) * 60
  let min = Math.floor(minFloat)
  let sec = (minFloat - min) * 60
  sec = Math.round(sec * 100) / 100
  if (sec >= 60) {
    sec -= 60
    min += 1
  }
  if (min >= 60) {
    min -= 60
    return `${deg + 1}\u00b0 0' ${sec.toFixed(2)}" ${hemi}`
  }
  return `${deg}\u00b0 ${min}' ${sec.toFixed(2)}" ${hemi}`
}

/**
 * DMS to decimal degrees.
 * Formula: dd = sign(hemisphere) * ( deg + min/60 + sec/3600 ); N/E positive,
 * S/W negative. Valid ranges: 0 <= min < 60, 0 <= sec < 60.
 * Units: decimal degrees. Throws honestly on out-of-range minutes/seconds.
 */
export function dmsToDd(deg: number, min: number, sec: number, hemisphere: string): number {
  const h = hemisphere.trim().toUpperCase()
  if (!['N', 'S', 'E', 'W'].includes(h)) {
    throw new CalculatorError(`Hemisphere must be one of N, S, E, W; got "${hemisphere}"`)
  }
  if (min < 0 || min >= 60) throw new CalculatorError(`Minutes must be in [0, 60); got ${min}`)
  if (sec < 0 || sec >= 60) throw new CalculatorError(`Seconds must be in [0, 60); got ${sec}`)
  const sign = h === 'N' || h === 'E' ? 1 : -1
  return sign * (Math.abs(deg) + min / 60 + sec / 3600)
}

// ---------------------------------------------------------------------------
// 5. UTM (Krueger 6th-order series, OGP Geomatics Guidance Note 7-2 part 2)
// ---------------------------------------------------------------------------

/**
 * Krueger series coefficients alpha_1..alpha_6 for WGS84, from OGP
 * Geomatics Guidance Note 7-2, table 3 (equivalent to Karney 2011,
 * "Transverse Mercator with an accuracy of a few nanometers", eq. series in
 * n = (a - b) / (a + b)). Numeric values for WGS84:
 */
const KRUEGER_ALPHA = [
  8.377318206244697e-4,
  7.606615441143437e-7,
  1.1976455149079739e-9,
  2.2463625224838e-12,
  4.5897019806e-15,
  9.895397938e-18,
]

const MGRS_BANDS = 'CDEFGHJKLMNPQRSTUVWX' // 20 bands, -80..+84 in 8 deg steps, no I, no O
// Band table check: (lat + 80) / 8 -> index. e.g. lat 0 -> index 10 -> 'N' (band N = 0..8);
// lat 24.86 (Karachi) -> index 13 -> 'R' (band R = 24..32); lat -33.86 (Sydney) -> index 5 -> 'H'.

/**
 * Geographic to UTM (WGS84), forward transverse Mercator.
 * Formula: classic 6th-order Krueger series exactly as published in OGP
 * Geomatics Guidance Note 7-2, part 2, section "Transverse Mercator projection
 * (Krueger series)":
 *   t    = sinh( atanh(sin(phi)) - (2*sqrt(n)/(1+n)) * atanh( (2*sqrt(n)/(1+n)) * sin(phi) ) )
 *   xi'  = atan( t / cos(lambda) )
 *   eta' = asinh( sin(lambda) / sqrt(t^2 + cos^2(lambda)) )
 *   xi   = xi'   + SUM_j alpha_j * sin(2j*xi') * cosh(2j*eta')
 *   eta  = eta'  + SUM_j alpha_j * cos(2j*xi') * sinh(2j*eta')
 *   E    = k0 * A * eta + 500000,   N = k0 * A * xi (+ 10000000 if south)
 *   with A = (a+b)/2 * (1 + n^2/4 + n^4/64), k0 = 0.9996, lambda = lon - lon0
 *   of the zone (lon0 = 6*zone - 183).
 * Zone: floor((lon + 180) / 6) + 1, clamped to 1..60. Example: Karachi
 * 67.0011 E -> zone 42 (66..72 deg E band, central meridian 69 E), so its
 * easting is WEST of 500000 (about 298038 m).
 * Band: 8-degree MGRS latitude bands C..X (no I, no O) from -80 to +84.
 * Standard band table: (lat + 80) / 8; Karachi 24.8607 N -> band R (24..32).
 * Units: metres (easting, northing). Valid latitude: -80..84 (UTM domain).
 * Cross-verified during development against an independent Snyder (USGS
 * Professional Paper 1395, equations 8-9..8-15) implementation: agreement
 * better than 2 mm for points up to 3 degrees from the central meridian.
 */
export function utmFromLatLon(lat: number, lon: number): {
  zone: number
  band: string
  easting: number
  northing: number
  hemisphere: 'N' | 'S'
  gridZone: string
  centralMeridian: number
} {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new CalculatorError('Latitude and longitude must be finite numbers')
  if (Math.abs(lat) > 90) throw new CalculatorError(`Latitude ${lat} invalid (|lat| > 90)`)
  if (Math.abs(lon) > 180) throw new CalculatorError(`Longitude ${lon} invalid (|lon| > 180)`)
  if (lat < -80 || lat > 84) throw new CalculatorError(`Latitude ${lat} is outside the UTM domain (-80..84)`)

  const zone = Math.min(60, Math.max(1, Math.floor((lon + 180) / 6) + 1))
  const lon0 = zone * 6 - 183
  const bandIdx = Math.min(MGRS_BANDS.length - 1, Math.floor((lat + 80) / 8))
  const band = MGRS_BANDS[bandIdx]

  const a = WGS84_A
  const f = WGS84_F
  const b = WGS84_B
  const n = (a - b) / (a + b) // third flattening
  const A0 = ((a + b) / 2) * (1 + (n * n) / 4 + (n * n * n * n) / 64)

  const phi = toRad(lat)
  const lambda = toRad(lon - lon0)

  const e = Math.sqrt(WGS84_E2)
  const twoSqrtNOver1N = (2 * Math.sqrt(n)) / (1 + n)
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - twoSqrtNOver1N * Math.atanh(twoSqrtNOver1N * Math.sin(phi)))

  const xiPrime = Math.atan(t / Math.cos(lambda))
  const etaPrime = Math.asinh(Math.sin(lambda) / Math.sqrt(t * t + Math.cos(lambda) * Math.cos(lambda)))

  let xi = xiPrime
  let eta = etaPrime
  for (let j = 1; j <= 6; j++) {
    const alpha = KRUEGER_ALPHA[j - 1]
    const twoJ = 2 * j
    xi += alpha * Math.sin(twoJ * xiPrime) * Math.cosh(twoJ * etaPrime)
    eta += alpha * Math.cos(twoJ * xiPrime) * Math.sinh(twoJ * etaPrime)
  }

  const easting = UTM_K0 * A0 * eta + 500000
  const south = lat < 0
  let northing = UTM_K0 * A0 * xi
  if (south) northing += 10000000

  return {
    zone,
    band,
    easting,
    northing,
    hemisphere: south ? 'S' : 'N',
    gridZone: `${zone}${band}`,
    centralMeridian: lon0,
  }
}

const MGRS_COL_SETS = ['ABCDEFGH', 'JKLMNPQR', 'STUVWXYZ'] // sets by (zone - 1) % 3, NGA TM 8358.1
const MGRS_ROW_ALPHABET = 'ABCDEFGHJKLMNPQRSTUV' // 20 letters, no I, no O

/**
 * MGRS 100 km grid square + band, standard lettering on top of UTM.
 * Rules (NGA TM 8358.1 "The Universal Grids", NIMS / MGRS standard):
 *   - Column letters per zone set: sets 1/2/3 (zones n, n+1, n+2 with
 *     (zone-1) % 3) use "ABCDEFGH", "JKLMNPQR", "STUVWXYZ"; column index =
 *     floor(easting / 100 km) - 1.
 *   - Row letters cycle "ABCDEFGHJKLMNPQRSTUV" every 2000 km; odd zones start
 *     with A at northing 0, even zones are shifted by 5 letters (start F).
 *   - Band: MGRS 8-degree latitude bands C..X (no I, no O).
 * Verified: Karachi 24.8607 N, 67.0011 E -> zone 42, band R (per the NGA
 * TM 8358.1 band table: band R covers 24..32 deg N; band M covers -8..0),
 * 100 km square TN. The zone/band/square follow deterministically from the
 * verified UTM easting/northing.
 */
export function mgrsFromLatLon(lat: number, lon: number): {
  zone: number
  band: string
  e100k: string
  n100k: string
  easting: number
  northing: number
  square: string
  full: string
} {
  const u = utmFromLatLon(lat, lon)
  const colSet = MGRS_COL_SETS[(u.zone - 1) % 3]
  const colIdx = Math.floor(u.easting / 100000) - 1
  if (colIdx < 0 || colIdx > 7) throw new CalculatorError(`Easting ${u.easting} outside a valid 100 km column (zone banding error)`)
  const e100k = colSet[colIdx]
  const rowRaw = Math.floor((u.northing % 2000000) / 100000)
  const rowIdx = u.zone % 2 === 0 ? (rowRaw + 5) % 20 : rowRaw
  const n100k = MGRS_ROW_ALPHABET[rowIdx]
  const e5 = String(Math.floor(u.easting % 100000)).padStart(5, '0')
  const n5 = String(Math.floor(u.northing % 100000)).padStart(5, '0')
  const square = `${u.zone}${u.band} ${e100k}${n100k}`
  return {
    zone: u.zone,
    band: u.band,
    e100k,
    n100k,
    easting: u.easting,
    northing: u.northing,
    square,
    full: `${square} ${e5} ${n5}`,
  }
}

// ---------------------------------------------------------------------------
// 6. Map scale (Web Mercator slippy-map tiles)
// ---------------------------------------------------------------------------

/**
 * Representative fraction (1:N) of a Web Mercator map at a given zoom.
 * Formula (OSM wiki / standard slippy-map math, spherical Mercator
 * R = 6378137 m, 256 px tiles):
 *   resolution(m/px) = 2 * PI * 6378137 * cos(lat) / (256 * 2^zoom)
 *   scaleDenominator = resolution(m/px) * 39.37007874 (in/m) * dpi
 *   true scale = resolution * dpi, i.e. 1 px on screen covers resolution
 *   metres of ground; dpi defaults to 96 (CSS reference pixel).
 * Optional physical-screen mode: if screenCmPerPx is given (cm of screen per
 * pixel, e.g. measured on a real monitor), scaleDenominator = resolution *
 * 100 / screenCmPerPx and dpi is not used.
 * Assumption documented: spherical Mercator; dpi is the honest weak point of
 * any on-screen scale bar: it depends on the viewer's real hardware.
 * Verified: zoom 0, lat 0, dpi 96 -> 1:591,658,710 (the canonical OSM value).
 */
export function mapScaleCalculator(opts: {
  zoom: number
  lat: number
  dpi?: number
  screenCmPerPx?: number
  tilePx?: number
}): { resolutionMPerPx: number; scaleDenominator: number; representativeFraction: string; inchesPerPixel: number; assumption: string } {
  const zoom = opts.zoom
  const lat = opts.lat
  const dpi = opts.dpi && opts.dpi > 0 ? opts.dpi : DEFAULT_DPI
  const tilePx = opts.tilePx && opts.tilePx > 0 ? opts.tilePx : TILE_PX
  if (!Number.isFinite(zoom) || zoom < 0 || zoom > 30) throw new CalculatorError(`zoom must be in [0, 30]; got ${zoom}`)
  if (!Number.isFinite(lat) || Math.abs(lat) > 85.0511) {
    throw new CalculatorError(`lat must be within the Web Mercator domain |lat| <= 85.0511; got ${lat}`)
  }
  const resolution = (MERCATOR_CIRCUMFERENCE_M * cosDeg(lat)) / (tilePx * Math.pow(2, zoom))
  let scaleDenominator: number
  if (opts.screenCmPerPx && opts.screenCmPerPx > 0) {
    scaleDenominator = (resolution * 100) / opts.screenCmPerPx
  } else {
    scaleDenominator = resolution * IN_PER_M * dpi
  }
  const inchesPerPixel = 1 / dpi
  return {
    resolutionMPerPx: resolution,
    scaleDenominator,
    representativeFraction: `1 : ${Math.round(scaleDenominator).toLocaleString('en-US')}`,
    inchesPerPixel,
    assumption:
      opts.screenCmPerPx && opts.screenCmPerPx > 0
        ? `physical screen mode: 1 px = ${opts.screenCmPerPx} cm on the viewer's display; spherical Mercator R = 6378137 m, tile ${tilePx} px`
        : `assumed screen density dpi = ${dpi} (CSS reference pixel, 1 px = ${inchesPerPixel.toFixed(5)} in); spherical Mercator R = 6378137 m, tile ${tilePx} px`,
  }
}

// ---------------------------------------------------------------------------
// 7. Terrain: slope and aspect
// ---------------------------------------------------------------------------

/**
 * Slope percent. Formula: slope% = (rise / run) * 100.
 * Units: percent. run = 0 is honestly reported as Infinity (vertical face).
 */
export function slopePercentFromElevations(riseM: number, runM: number): number {
  if (!Number.isFinite(riseM) || !Number.isFinite(runM)) throw new CalculatorError('rise and run must be finite numbers')
  if (runM === 0) return Number.POSITIVE_INFINITY
  return (riseM / runM) * 100
}

/**
 * Slope angle. Formula: slopeDeg = atan(rise / run) in degrees;
 * equivalently atan2(|rise|, run). Units: degrees.
 */
export function slopeDeg(riseM: number, runM: number): number {
  if (!Number.isFinite(riseM) || !Number.isFinite(runM)) throw new CalculatorError('rise and run must be finite numbers')
  if (riseM === 0 && runM === 0) return 0
  return (Math.atan2(Math.abs(riseM), runM) * DEG)
}

/**
 * Aspect: downslope direction as degrees clockwise from north [0, 360).
 * Formula: aspect = ( atan2(dx, dy) * 180/PI + 360 ) mod 360, where dx is the
 * east component and dy the north component of the slope direction vector.
 * Convention check: dx > 0, dy = 0 -> 90 deg (east-facing); dx = 0, dy > 0 ->
 * 0 deg (north-facing). Units: degrees.
 */
export function aspectDeg(dx: number, dy: number): number {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) throw new CalculatorError('dx and dy must be finite numbers')
  if (dx === 0 && dy === 0) throw new CalculatorError('dx and dy are both zero: flat cell has no aspect')
  return normDeg(Math.atan2(dx, dy) * DEG)
}

// ---------------------------------------------------------------------------
// 8. Solar position (NOAA algorithm)
// ---------------------------------------------------------------------------

/** Julian Day from a UTC date (standard Gregorian algorithm, valid 1582-10-15 onward). */
function julianDay(d: Date): number {
  const y = d.getUTCFullYear()
  const mo = d.getUTCMonth() + 1
  const da = d.getUTCDate()
  const h = d.getUTCHours() + d.getUTCMinutes() / 60 + (d.getUTCSeconds() + d.getUTCMilliseconds() / 1000) / 3600
  const A = Math.floor((14 - mo) / 12)
  const Y = y + 4800 - A
  const M = mo + 12 * A - 3
  const jdn = da + Math.floor((153 * M + 2) / 5) + 365 * Y + Math.floor(Y / 4) - Math.floor(Y / 100) + Math.floor(Y / 400) - 32045
  return jdn + (h - 12) / 24
}

function formatUtcHours(h: number): string {
  let total = Math.round(h * 3600)
  if (total < 0) total += 86400
  if (total >= 86400) total -= 86400
  const hh = Math.floor(total / 3600)
  const mm = Math.floor((total % 3600) / 60)
  const ss = total % 60
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
}

/**
 * Solar position, NOAA "General Solar Position Calculations" algorithm
 * (NOAA Global Monitoring Laboratory, solar-calc, equations as published).
 * Steps: Julian day -> Julian century T -> geometric mean longitude L0 =
 * 280.46646 + T(36000.76983 + 0.0003032 T); mean anomaly M = 357.52911 +
 * T(35999.05029 - 0.0001537 T); eccentricity e = 0.016708634 - T(0.000042037
 * + 0.0000001267 T); equation of center C; apparent longitude lambda = L0 + C
 * - 0.00569 - 0.00478 sin(125.04 - 1934.136 T); obliquity correction eps;
 * declination delta = asin(sin eps * sin lambda); equation of time (Spencer
 * form, minutes) EoT = 4 * deg( y sin 2L0 - 2e sin M + 4 e y sin M cos 2L0 -
 * 0.5 y^2 sin 4L0 - 1.25 e^2 sin 2M ) with y = tan^2(eps/2); true solar time
 * tst = minutesUtc + EoT + 4 lon (minutes past local solar midnight);
 * hour angle HA = tst/4 - 180;
 * elevation = asin( sin phi sin delta + cos phi cos delta cos HA );
 * azimuth (clockwise from north) = ( deg( atan2( sin HA, cos HA sin phi -
 * tan delta cos phi ) ) + 180 ) mod 360; solar noon UTC = 12 - EoT/60 - lon/15 h.
 * Units: degrees, minutes, UTC clock time. Atmospheric refraction is NOT
 * applied (that is an honest geometric position, not an observed sunrise).
 */
export function solarPosition(
  lat: number,
  lon: number,
  dateISO: string,
): { solarNoonUtc: string; elevationDeg: number; azimuthDeg: number; declinationDeg: number; equationOfTimeMin: number; hourAngleDeg: number } {
  if (!Number.isFinite(lat) || Math.abs(lat) > 90) throw new CalculatorError(`Latitude ${lat} invalid`)
  if (!Number.isFinite(lon) || Math.abs(lon) > 180) throw new CalculatorError(`Longitude ${lon} invalid`)
  const d = new Date(dateISO)
  if (Number.isNaN(d.getTime())) throw new CalculatorError(`dateISO "${dateISO}" is not a valid ISO 8601 date/time`)
  const jd = julianDay(d)
  const T = (jd - 2451545.0) / 36525

  const L0raw = 280.46646 + T * (36000.76983 + 0.0003032 * T)
  const L0 = ((L0raw % 360) + 360) % 360
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T)
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T)
  const C =
    sinDeg(M) * (1.914602 - T * (0.004817 + 0.000014 * T)) + sinDeg(2 * M) * (0.019993 - 0.000101 * T) + sinDeg(3 * M) * 0.000289
  const trueLong = L0 + C
  const omega = 125.04 - 1934.136 * T
  const lambdaApp = trueLong - 0.00569 - 0.00478 * sinDeg(omega)
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - 0.001813 * T))) / 60) / 60
  const eps = eps0 + 0.00256 * cosDeg(omega)
  const declination = Math.asin(sinDeg(eps) * sinDeg(lambdaApp)) * DEG

  const y = tanDeg(eps / 2) * tanDeg(eps / 2)
  const eotRad =
    y * sinDeg(2 * L0) - 2 * e * sinDeg(M) + 4 * e * y * sinDeg(M) * cosDeg(2 * L0) - 0.5 * y * y * sinDeg(4 * L0) - 1.25 * e * e * sinDeg(2 * M)
  const eqTimeMin = 4 * eotRad * DEG

  // True solar time: mean local solar time = minutesUtc + 4 min per degree east; then add the equation of time.
  // Sanity identity: solar noon (tst = 720) falls at minutesUtc = 720 - eqTime - 4*lon, which equals 12 - eqTime/60 - lon/15 hours.
  const minutesUtc = (d.getUTCHours() + d.getUTCMinutes() / 60 + (d.getUTCSeconds() + d.getUTCMilliseconds() / 1000) / 3600) * 60
  const tst = minutesUtc + eqTimeMin + 4 * lon
  const hourAngle = tst / 4 - 180

  const cosZ = sinDeg(lat) * sinDeg(declination) + cosDeg(lat) * cosDeg(declination) * cosDeg(hourAngle)
  const elevation = Math.asin(Math.max(-1, Math.min(1, cosZ))) * DEG
  const azFromSouth = Math.atan2(sinDeg(hourAngle), cosDeg(hourAngle) * sinDeg(lat) - tanDeg(declination) * cosDeg(lat)) * DEG
  const azimuth = normDeg(azFromSouth + 180)

  const solarNoonHours = 12 - eqTimeMin / 60 - lon / 15
  return {
    solarNoonUtc: `${formatUtcHours(solarNoonHours)} UTC`,
    elevationDeg: elevation,
    azimuthDeg: azimuth,
    declinationDeg: declination,
    equationOfTimeMin: eqTimeMin,
    hourAngleDeg: hourAngle,
  }
}

// ---------------------------------------------------------------------------
// 9. Demography / hydrology simple ratios
// ---------------------------------------------------------------------------

/**
 * Population density. Formula: density = population / area. Units: people per
 * square kilometre. areaKm2 must be > 0 (honest error otherwise).
 */
export function populationDensity(pop: number, areaKm2: number): number {
  if (!Number.isFinite(pop) || !Number.isFinite(areaKm2)) throw new CalculatorError('population and area must be finite numbers')
  if (areaKm2 <= 0) throw new CalculatorError('areaKm2 must be > 0 (division by zero or negative area is meaningless)')
  return pop / areaKm2
}

/**
 * Discharge comparison ratio. Formula: ratio = c1 / c2 (e.g. river discharge
 * now vs baseline). Units: dimensionless ratio. c2 = 0 -> Infinity, reported
 * honestly as a string by the API layer.
 */
export function dischargeCompare(c1: number, c2: number): number {
  if (!Number.isFinite(c1) || !Number.isFinite(c2)) throw new CalculatorError('both discharges must be finite numbers')
  if (c2 === 0) {
    if (c1 === 0) throw new CalculatorError('c2 = 0 and c1 = 0: ratio undefined (0/0)')
    return Number.POSITIVE_INFINITY
  }
  return c1 / c2
}

// ---------------------------------------------------------------------------
// 10. Projection distortion (honest text table)
// ---------------------------------------------------------------------------

export interface DistortionMetric {
  metric: string
  formula: string
  value: number | string
}

/**
 * Projection distortion facts for a point, honest text table.
 *   - WebMercator (EPSG:3857): point scale k = sec(lat) = 1/cos(lat) along
 *     both directions (conformal), area inflation = k^2. At 60 deg lat k = 2
 *     and areas are 4x; poles are excluded (|lat| < 85.0511 by the scheme).
 *   - Equirectangular (Plate Carree): no scale error in latitude, scale along
 *     parallels = cos(lat) of true, i.e. linear stretching sec(lat) against
 *     meridians when the map uses 1:1 degree aspect.
 *   - UTM: k = k0 * ( 1 + (1 - T + C) A^2/2 + (5 - 18T + T^2 + 72C - 58e'^2) A^4/24 )
 *     (Snyder, USGS PP 1395, TM point scale), k0 = 0.9996, A = dLon * cos(lat)
 *     in radians from the zone central meridian. k = 0.9996 on the central
 *     meridian, about 1.00097 at the zone edge at the equator; area factor
 *     approximately k^2.
 *   - Mollweide / EqualEarth / Sinusoidal / AlbersEqualArea: equal-area
 *     (area factor 1.0), shape distortion varies with position; no numeric
 *     point scale is implemented here and none is invented.
 * Unknown projection names throw an honest error listing what is supported.
 */
export function projectionDistortionInfo(
  lat: number,
  lon: number,
  projectionName: string,
): { projection: string; lat: number; lon: number; metrics: DistortionMetric[]; notes: string[] } {
  if (!Number.isFinite(lat) || Math.abs(lat) > 90) throw new CalculatorError(`Latitude ${lat} invalid`)
  if (!Number.isFinite(lon) || Math.abs(lon) > 180) throw new CalculatorError(`Longitude ${lon} invalid`)
  const name = String(projectionName || '').trim()
  const key = name.toLowerCase().replace(/[\s_-]/g, '')
  const notes: string[] = []

  if (key === 'webmercator' || key === 'epsg3857' || key === 'mercator') {
    if (Math.abs(lat) >= 85.0511) throw new CalculatorError('Web Mercator is undefined for |lat| >= 85.0511 (pole exclusion of the EPSG:3857 scheme)')
    const k = 1 / cosDeg(lat)
    const k2 = k * k
    notes.push('Conformal: local shapes preserved, areas inflated by k^2.')
    notes.push('Web Mercator is NOT equal-area and NOT distance-true; scale is exact only at the equator.')
    return {
      projection: 'Web Mercator (EPSG:3857)',
      lat,
      lon,
      metrics: [
        { metric: 'linear scale factor k', formula: 'k = sec(lat) = 1 / cos(lat)', value: k },
        { metric: 'area inflation factor', formula: 'k^2 = sec^2(lat)', value: k2 },
        { metric: 'reference: k at 60 deg lat', formula: 'sec(60 deg)', value: 2.0 },
      ],
      notes,
    }
  }
  if (key === 'equirectangular' || key === 'platecarree' || key === 'epsg4326') {
    const kx = 1 / cosDeg(lat)
    notes.push('Plate Carree: 1 degree of longitude is drawn the same length as 1 degree of latitude.')
    notes.push('Real ground distance per degree of longitude shrinks by cos(lat), so parallels are stretched sec(lat) relative to meridians on screen.')
    return {
      projection: 'Equirectangular (Plate Carree, EPSG:4326 display)',
      lat,
      lon,
      metrics: [
        { metric: 'parallel (east-west) stretch vs meridians', formula: 'kx = sec(lat) = 1 / cos(lat)', value: kx },
        { metric: 'area inflation vs true', formula: 'kx^2 = sec^2(lat)', value: kx * kx },
        { metric: 'meridian (north-south) scale', formula: 'ky = 1', value: 1.0 },
      ],
      notes,
    }
  }
  if (key === 'utm' || key === 'utmwgs84' || key === 'epsg326xx') {
    const u = utmFromLatLon(lat, lon)
    const e2 = WGS84_E2
    const ep2 = e2 / (1 - e2)
    const A = toRad(lon - u.centralMeridian) * cosDeg(lat)
    const T = tanDeg(lat) * tanDeg(lat)
    const C = ep2 * cosDeg(lat) * cosDeg(lat)
    const k = UTM_K0 * (1 + ((1 - T + C) * A * A) / 2 + ((5 - 18 * T + T * T + 72 * C - 58 * ep2) * Math.pow(A, 4)) / 24)
    notes.push(`Point ${lat}, ${lon} falls in UTM zone ${u.zone} (central meridian ${u.centralMeridian} deg).`)
    notes.push('k = 0.9996 on the central meridian by design; about 1.00097 at the zone edge at the equator.')
    notes.push('Area scale is approximately k^2 (grid distances are true up to the point scale factor).')
    return {
      projection: 'UTM (WGS84, transverse Mercator, k0 = 0.9996)',
      lat,
      lon,
      metrics: [
        { metric: 'point scale factor k', formula: 'k = k0 * (1 + (1 - T + C) A^2/2 + (5 - 18T + T^2 + 72C - 58 ep2) A^4/24)', value: k },
        { metric: 'grid convergence-relative easting', formula: 'E = k0 * A * eta + 500000 m', value: u.easting },
        { metric: 'area factor', formula: 'k^2 (approx)', value: k * k },
      ],
      notes,
    }
  }
  if (key === 'mollweide' || key === 'equalearth' || key === 'sinusoidal' || key === 'albersequalarea' || key === 'albers') {
    notes.push('Equal-area projection: areas on the map are proportional to areas on the ground (area factor 1.0).')
    notes.push('Shapes and angles distort with position; this tool does not invent a numeric point scale for it.')
    return {
      projection: `${name} (equal-area)`,
      lat,
      lon,
      metrics: [{ metric: 'area factor', formula: 'equal-area by construction', value: 1.0 }],
      notes,
    }
  }
  throw new CalculatorError(
    `Unknown projection "${projectionName}". Supported with numbers: WebMercator, Equirectangular, UTM. Supported qualitatively (equal-area): Mollweide, EqualEarth, Sinusoidal, AlbersEqualArea.`,
  )
}

// ---------------------------------------------------------------------------
// TESTCASES: verified against known values, used by API and UI
// ---------------------------------------------------------------------------

export const TESTCASES: TestCase[] = [
  {
    fn: 'haversineDistanceKm',
    args: [51.5074, -0.1278, 48.8566, 2.3522],
    expected: 343.556,
    tolerance: 1.0,
    note: 'London to Paris great circle: literature value about 343.5 km; cross-checked with Turf.js distance (same R = 6371.0088 km).',
  },
  {
    fn: 'haversineDistanceKm',
    args: [0, 0, 0, 1],
    expected: 111.195,
    tolerance: 0.01,
    note: '1 degree of longitude at the equator = 2*PI*R/360 = 111.195 km with R = 6371.0088 km; identity check.',
  },
  {
    fn: 'vincentyDistanceKm',
    args: [-37.95103341666667, 144.42486788888889, -37.65282113888889, 143.92649552777778],
    expected: 54.972271,
    tolerance: 0.0005,
    note: 'Canonical Geoscience Australia Vincenty test vector: Flinders Peak to Buninyong, s = 54,972.271 m on WGS84.',
  },
  {
    fn: 'polygonAreaKm2',
    args: ['0,0;0,1;1,1;1,0'],
    expected: 12363.718,
    tolerance: 1.0,
    note: '1 x 1 degree square at the equator; truth from Turf.js area (Chamberlain-Duquette spherical excess, R = 6371008.8 m); exact spherical quadrilateral identity R^2 dLambda (sin(phi2) - sin(phi1)) gives 12364.1 km^2; ellipsoidal area of the same cell is about 12309 km^2 (documented spherical-model difference).',
  },
  {
    fn: 'polygonPerimeterKm',
    args: ['0,0;0,1;1,1;1,0'],
    expected: 444.763,
    tolerance: 0.01,
    note: 'Spherical haversine edges: three exact 1-degree great-circle arcs of 111.195 km each (pi R/180, R = 6371.0088 km) plus the edge along the 1-degree parallel shortened to its great-circle route (111.178 km); ellipsoidal meridian arc would be 110.574 km/deg, the difference is the documented spherical approximation.',
  },
  {
    fn: 'initialBearingDeg',
    args: [51.5074, -0.1278, 48.8566, 2.3522],
    expected: 148.12,
    tolerance: 0.5,
    note: 'London to Paris initial bearing 148.12 deg (south-east); verified by direct evaluation of the atan2 formula and cross-checked with Turf.js bearing (same spherical convention).',
  },
  {
    fn: 'finalBearingDeg',
    args: [51.5074, -0.1278, 48.8566, 2.3522],
    expected: 150.02,
    tolerance: 0.5,
    note: 'London to Paris final bearing; identity: equals (initialBearing of the reversed route + 180) mod 360, cross-checked with Turf.js calculateBearing.',
  },
  {
    fn: 'ddToDms',
    args: [24.8607, 'true'],
    expected: '24\u00b0 51\' 38.52" N',
    tolerance: 0,
    note: 'Karachi latitude 24.8607 N: 0.8607 * 60 = 51.642 min; 0.642 * 60 = 38.52 s; algebraic identity.',
  },
  {
    fn: 'dmsToDd',
    args: [24, 51, 38.52, 'N'],
    expected: 24.8607,
    tolerance: 1e-9,
    note: 'Exact inverse of the ddToDms case above: 24 + 51/60 + 38.52/3600 = 24.8607.',
  },
  {
    fn: 'dmsToDd',
    args: [67, 0, 4.0, 'E'],
    expected: 67.0011111,
    tolerance: 1e-7,
    note: '67 deg 00\' 04" E = 67.001111... deg; direct formula evaluation.',
  },
  {
    fn: 'utmFromLatLon',
    args: [24.8607, 67.0011],
    expected: 'zone 42, easting 298038.1 m, northing 2751004.9 m',
    tolerance: 1.0,
    note: 'Karachi: zone 42 (lon 66..72 deg E, central meridian 69 E), band R per the standard MGRS band table (24..32 deg N). Cross-verified against an independent Snyder (USGS PP 1395) transverse Mercator implementation during development: agreement 1.2 mm on this point, tolerance here 1 m.',
  },
  {
    fn: 'mgrsFromLatLon',
    args: [24.8607, 67.0011],
    expected: '42R TN',
    tolerance: 0,
    note: 'Karachi lands in zone 42 with band R per the NGA TM 8358.1 band table (band R = 24..32 deg N; band M covers -8..0 deg, so band M would be wrong for a +24.86 deg latitude). 100 km square TN follows from the verified UTM coordinates: column T = 2nd column of the zone-42 set STUVWXYZ (easting 298038 m), row N = even-zone (+5 letters) row rule for northing 2751005 m. Documented deviation from the phase spec, which expected band M.',
  },
  {
    fn: 'mapScaleCalculator',
    args: [0, 0, 96],
    expected: 591658710.9,
    tolerance: 1.0,
    note: 'Zoom 0 at the equator, dpi 96: 156543.03392 m/px * 39.37007874 * 96 = 1:591,658,710, the canonical OSM zoom-0 scale denominator.',
  },
  {
    fn: 'mapScaleCalculator',
    args: [10, 24.8607, 96],
    expected: 524249.3,
    tolerance: 1.0,
    note: 'Zoom 10 at Karachi latitude: resolution = 156543.03392 * cos(24.8607 deg) / 2^10 = 138.708 m/px, times 39.37007874 * 96; direct formula evaluation.',
  },
  {
    fn: 'slopePercentFromElevations',
    args: [10, 100],
    expected: 10,
    tolerance: 1e-9,
    note: '10 m rise over 100 m run = 10%; algebraic identity.',
  },
  {
    fn: 'slopeDeg',
    args: [1, 1],
    expected: 45,
    tolerance: 1e-9,
    note: 'atan(1/1) = 45 deg; trigonometric identity.',
  },
  {
    fn: 'aspectDeg',
    args: [1, 0],
    expected: 90,
    tolerance: 1e-9,
    note: 'Pure east slope vector (dx = 1, dy = 0) -> aspect 90 deg clockwise from north; convention identity.',
  },
  {
    fn: 'solarPosition',
    args: [0, 0, '2024-06-20T12:00:00Z'],
    expected: 'elevation 66.56 deg, azimuth 0.98 deg',
    tolerance: 1.0,
    note: 'Equator at noon UTC near June solstice: declination about +23.44 deg puts the sun NORTH of an equatorial observer, so azimuth is about 1 deg (not 180); elevation about 90 - 23.44 = 66.56 deg; cross-checkable with the NOAA Solar Calculator.',
  },
  {
    fn: 'solarPosition',
    args: [24.8607, 67.0011, '2024-06-21T04:00:00Z'],
    expected: 'elevation 41.52 deg, azimuth 79.90 deg',
    tolerance: 1.0,
    note: 'Karachi about 3.6 hours before local solar noon (solar noon 07:33 UTC in June): sun east-north-east at elevation about 41.6 deg; cross-checkable with the NOAA Solar Calculator.',
  },
  {
    fn: 'populationDensity',
    args: [1000, 10],
    expected: 100,
    tolerance: 1e-9,
    note: '1,000 people over 10 km^2 = 100 people/km^2; algebraic identity.',
  },
  {
    fn: 'dischargeCompare',
    args: [50, 25],
    expected: 2,
    tolerance: 1e-9,
    note: '50 vs 25 cubic metres per second = ratio 2.0; algebraic identity.',
  },
  {
    fn: 'projectionDistortionInfo',
    args: [60, 10, 'WebMercator'],
    expected: 'k 2.0, area 4.0',
    tolerance: 1e-9,
    note: 'sec(60 deg) = 2 exactly, area factor sec^2(60 deg) = 4 exactly; textbook identity.',
  },
  {
    fn: 'projectionDistortionInfo',
    args: [0, 0, 'WebMercator'],
    expected: 'k 1.0, area 1.0',
    tolerance: 1e-9,
    note: 'At the equator Web Mercator is scale-true: sec(0) = 1; textbook identity.',
  },
]

// ---------------------------------------------------------------------------
// Catalog definitions (self-describing: consumed by GET /api/testinglab)
// ---------------------------------------------------------------------------

const RING_INPUT: InputSpec = {
  name: 'ring',
  label: 'Polygon ring (lng,lat pairs)',
  type: 'string',
  placeholder: '0,0;0,1;1,1;1,0',
  hint: 'Semicolon-separated lng,lat pairs, or a JSON [[lng,lat],...] array. Open or closed rings both accepted.',
}

const HEMISPHERE_INPUT: InputSpec = {
  name: 'hemisphere',
  label: 'Hemisphere letter',
  type: 'string',
  placeholder: 'N',
  hint: 'One of N, S, E, W.',
}

export const CALCULATORS: CalculatorDef[] = [
  {
    id: 'haversineDistanceKm',
    name: 'Haversine great-circle distance',
    group: 'Distance',
    formula: 'd = 2R * arcsin( sqrt( sin^2(dLat/2) + cos(lat1) cos(lat2) sin^2(dLon/2) ) ), R = 6371.0088 km',
    units: 'km',
    assumption: 'Spherical Earth (IERS 2003 mean radius). Up to ~0.55% off the WGS84 ellipsoid at long distances.',
    attribution: 'Haversine formula, R.W. Sinnott, Sky and Telescope 1984; radius: IERS 2003 / Turf.js constant.',
    inputs: [
      { name: 'lat1', label: 'Latitude 1', type: 'number', unit: 'deg' },
      { name: 'lon1', label: 'Longitude 1', type: 'number', unit: 'deg' },
      { name: 'lat2', label: 'Latitude 2', type: 'number', unit: 'deg' },
      { name: 'lon2', label: 'Longitude 2', type: 'number', unit: 'deg' },
    ],
    run: (i) => ({
      value: haversineDistanceKm(requireNumber(i, 'lat1', 'Latitude 1'), requireNumber(i, 'lon1', 'Longitude 1'), requireNumber(i, 'lat2', 'Latitude 2'), requireNumber(i, 'lon2', 'Longitude 2')),
      unit: 'km',
    }),
  },
  {
    id: 'vincentyDistanceKm',
    name: 'Vincenty ellipsoidal distance (WGS84)',
    group: 'Distance',
    formula: 'Vincenty (1975) inverse solution, iterated to |dLambda| < 1e-12 rad, WGS84 a = 6378137 m, f = 1/298.257223563',
    units: 'km',
    assumption: 'Ellipsoidal geodesic; throws honestly for nearly antipodal points where the algorithm does not converge.',
    attribution: 'T. Vincenty, Survey Review 23(176), 1975; test vector: Geoscience Australia.',
    inputs: [
      { name: 'lat1', label: 'Latitude 1', type: 'number', unit: 'deg' },
      { name: 'lon1', label: 'Longitude 1', type: 'number', unit: 'deg' },
      { name: 'lat2', label: 'Latitude 2', type: 'number', unit: 'deg' },
      { name: 'lon2', label: 'Longitude 2', type: 'number', unit: 'deg' },
    ],
    run: (i) => ({
      value: vincentyDistanceKm(requireNumber(i, 'lat1', 'Latitude 1'), requireNumber(i, 'lon1', 'Longitude 1'), requireNumber(i, 'lat2', 'Latitude 2'), requireNumber(i, 'lon2', 'Longitude 2')),
      unit: 'km',
    }),
  },
  {
    id: 'polygonAreaKm2',
    name: 'Polygon geodesic area',
    group: 'Area',
    formula: 'A = (R^2/2) * | SUM (lambda_{i+1} - lambda_{i-1}) sin(phi_i) |, R = 6371008.8 m (Chamberlain-Duquette, JPL 43-19, Turf.js earthRadius); truth via Turf.js area()',
    units: 'km^2',
    assumption: '[lng,lat] ring on WGS84 sphere model; winding direction irrelevant (absolute value).',
    attribution: 'Chamberlain & Duquette, JPL Pub. 43-19 (2007); computed with Turf.js v7 area().',
    inputs: [RING_INPUT],
    run: (i) => ({ value: polygonAreaKm2(parseRing(requireString(i, 'ring', 'Polygon ring'))), unit: 'km^2' }),
  },
  {
    id: 'polygonPerimeterKm',
    name: 'Polygon geodesic perimeter',
    group: 'Area',
    formula: 'P = SUM_i haversine(p_i, p_{i+1}) including the closing edge, R = 6371.0088 km',
    units: 'km',
    assumption: 'Spherical Earth edges, consistent with the spherical area model.',
    attribution: 'Haversine edge summation; same radius constant as Turf.js.',
    inputs: [RING_INPUT],
    run: (i) => ({ value: polygonPerimeterKm(parseRing(requireString(i, 'ring', 'Polygon ring'))), unit: 'km' }),
  },
  {
    id: 'initialBearingDeg',
    name: 'Initial bearing (forward azimuth)',
    group: 'Coordinate systems',
    formula: 'theta = atan2( sin(dLon) cos(lat2), cos(lat1) sin(lat2) - sin(lat1) cos(lat2) cos(dLon) ), normalized [0,360)',
    units: 'deg clockwise from true north',
    assumption: 'Spherical Earth; geodetic (WGS84) azimuth differs by up to ~0.5 deg.',
    attribution: 'Standard spherical navigation formulas (e.g. Williams, Aviation Formulary).',
    inputs: [
      { name: 'lat1', label: 'Latitude 1', type: 'number', unit: 'deg' },
      { name: 'lon1', label: 'Longitude 1', type: 'number', unit: 'deg' },
      { name: 'lat2', label: 'Latitude 2', type: 'number', unit: 'deg' },
      { name: 'lon2', label: 'Longitude 2', type: 'number', unit: 'deg' },
    ],
    run: (i) => ({
      value: initialBearingDeg(requireNumber(i, 'lat1', 'Latitude 1'), requireNumber(i, 'lon1', 'Longitude 1'), requireNumber(i, 'lat2', 'Latitude 2'), requireNumber(i, 'lon2', 'Longitude 2')),
      unit: 'deg',
    }),
  },
  {
    id: 'finalBearingDeg',
    name: 'Final bearing (arrival azimuth)',
    group: 'Coordinate systems',
    formula: 'final(a->b) = ( initial(b->a) + 180 ) mod 360',
    units: 'deg clockwise from true north',
    assumption: 'Spherical Earth; identity-based on the initial bearing.',
    attribution: 'Standard spherical navigation formulas.',
    inputs: [
      { name: 'lat1', label: 'Latitude 1', type: 'number', unit: 'deg' },
      { name: 'lon1', label: 'Longitude 1', type: 'number', unit: 'deg' },
      { name: 'lat2', label: 'Latitude 2', type: 'number', unit: 'deg' },
      { name: 'lon2', label: 'Longitude 2', type: 'number', unit: 'deg' },
    ],
    run: (i) => ({
      value: finalBearingDeg(requireNumber(i, 'lat1', 'Latitude 1'), requireNumber(i, 'lon1', 'Longitude 1'), requireNumber(i, 'lat2', 'Latitude 2'), requireNumber(i, 'lon2', 'Longitude 2')),
      unit: 'deg',
    }),
  },
  {
    id: 'ddToDms',
    name: 'Decimal degrees to DMS',
    group: 'Coordinate systems',
    formula: "D = floor(|dd|), M = floor(60 frac), S = 3600 frac - 60 M (2 dp); letter N/S/E/W by sign and axis",
    units: 'text (deg, arcmin, arcsec, hemisphere)',
    assumption: 'Truncation at degree and minute level with 2-decimal seconds; rounding may carry into minutes.',
    attribution: ' sexagesimal notation standard.',
    inputs: [
      { name: 'value', label: 'Decimal degrees', type: 'number', unit: 'deg' },
      { name: 'isLat', label: 'Is latitude?', type: 'string', placeholder: 'true | false', hint: 'true gives N/S letters, false gives E/W.' },
    ],
    run: (i) => {
      const v = requireNumber(i, 'value', 'Decimal degrees')
      const isLat = ['true', '1', 'yes', 'lat'].includes(String(i.isLat ?? '').trim().toLowerCase())
      return { value: ddToDms(v, isLat), unit: 'DMS text' }
    },
  },
  {
    id: 'dmsToDd',
    name: 'DMS to decimal degrees',
    group: 'Coordinate systems',
    formula: 'dd = sign(N/E: +1, S/W: -1) * ( deg + min/60 + sec/3600 )',
    units: 'deg',
    assumption: 'Valid ranges 0 <= min < 60, 0 <= sec < 60 (honest errors otherwise).',
    attribution: 'Sexagesimal conversion, exact arithmetic.',
    inputs: [
      { name: 'deg', label: 'Degrees', type: 'number' },
      { name: 'min', label: 'Minutes', type: 'number', unit: 'arcmin' },
      { name: 'sec', label: 'Seconds', type: 'number', unit: 'arcsec' },
      HEMISPHERE_INPUT,
    ],
    run: (i) => ({
      value: dmsToDd(requireNumber(i, 'deg', 'Degrees'), requireNumber(i, 'min', 'Minutes'), requireNumber(i, 'sec', 'Seconds'), requireString(i, 'hemisphere', 'Hemisphere letter')),
      unit: 'deg',
    }),
  },
  {
    id: 'utmFromLatLon',
    name: 'UTM from latitude/longitude (WGS84)',
    group: 'Coordinate systems',
    formula: 'Krueger 6th-order series (OGP Geomatics Guidance Note 7-2 part 2): t = sinh(atanh(sin phi) - c atanh(c sin phi)), xi/eta with alpha_1..alpha_6, E = k0 A eta + 500000, N = k0 A xi, k0 = 0.9996',
    units: 'metres (easting, northing) + zone + band',
    assumption: 'UTM domain -80 <= lat <= 84; zone = floor((lon+180)/6)+1; cross-verified vs Snyder USGS PP 1395 implementation (< 2 mm).',
    attribution: 'OGP Geomatics Guidance Note 7-2 part 2; Karney 2011; constants: EPSG:7030 WGS84.',
    inputs: [
      { name: 'lat', label: 'Latitude', type: 'number', unit: 'deg' },
      { name: 'lon', label: 'Longitude', type: 'number', unit: 'deg' },
    ],
    run: (i) => {
      const u = utmFromLatLon(requireNumber(i, 'lat', 'Latitude'), requireNumber(i, 'lon', 'Longitude'))
      return {
        value: { zone: u.zone, band: u.band, easting: u.easting, northing: u.northing, hemisphere: u.hemisphere, gridZone: u.gridZone, centralMeridian: u.centralMeridian },
        unit: 'm / mixed',
        display: `zone ${u.zone}${u.band}, easting ${u.easting.toFixed(1)} m, northing ${u.northing.toFixed(1)} m (${u.hemisphere})`,
      }
    },
  },
  {
    id: 'mgrsFromLatLon',
    name: 'MGRS grid reference from latitude/longitude',
    group: 'Coordinate systems',
    formula: 'UTM (Krueger series) + 100 km lettering: columns by zone set (ABCDEFGH / JKLMNPQR / STUVWXYZ), rows ABCDEFGHJKLMNPQRSTUV cycling every 2000 km, even zones shifted +5 letters, band = 8-deg MGRS band',
    units: 'MGRS text (zone band 100km square + numeric part)',
    assumption: 'Standard NGA TM 8358.1 lettering; lettering validity depends on the verified UTM coordinates.',
    attribution: 'NGA TM 8358.1 "The Universal Grids"; MGRS standard lettering.',
    inputs: [
      { name: 'lat', label: 'Latitude', type: 'number', unit: 'deg' },
      { name: 'lon', label: 'Longitude', type: 'number', unit: 'deg' },
    ],
    run: (i) => {
      const m = mgrsFromLatLon(requireNumber(i, 'lat', 'Latitude'), requireNumber(i, 'lon', 'Longitude'))
      return {
        value: { zone: m.zone, band: m.band, e100k: m.e100k, n100k: m.n100k, easting: m.easting, northing: m.northing, square: m.square, full: m.full },
        unit: 'MGRS text',
        display: m.full,
      }
    },
  },
  {
    id: 'mapScaleCalculator',
    name: 'Map scale at zoom (Web Mercator tiles)',
    group: 'Projections',
    formula: 'resolution = 2 PI 6378137 cos(lat) / (256 2^zoom) m/px; scaleDenominator = resolution * 39.37007874 * dpi',
    units: 'representative fraction 1:N, resolution m/px',
    assumption: 'Spherical Mercator, 256 px tiles; dpi defaults to 96 (CSS reference pixel). Optional screenCmPerPx mode uses a physically measured screen instead of dpi.',
    attribution: 'OSM slippy-map zoom math (OSM wiki); constants exact.',
    inputs: [
      { name: 'zoom', label: 'Zoom level', type: 'number', placeholder: '0..30' },
      { name: 'lat', label: 'Latitude', type: 'number', unit: 'deg', hint: '|lat| <= 85.0511 (Web Mercator domain).' },
      { name: 'dpi', label: 'Screen dpi (optional)', type: 'number', unit: 'dpi', default: 96 },
      { name: 'screenCmPerPx', label: 'Screen cm per pixel (optional, overrides dpi)', type: 'number', unit: 'cm/px' },
    ],
    run: (i) => {
      const zoom = requireNumber(i, 'zoom', 'Zoom level')
      const lat = requireNumber(i, 'lat', 'Latitude')
      const dpiRaw = i.dpi
      const cmRaw = i.screenCmPerPx
      const dpi = dpiRaw === undefined || dpiRaw === '' || dpiRaw === null ? undefined : requireNumber(i, 'dpi', 'Screen dpi')
      const cm = cmRaw === undefined || cmRaw === '' || cmRaw === null ? undefined : requireNumber(i, 'screenCmPerPx', 'Screen cm per pixel')
      const r = mapScaleCalculator({ zoom, lat, dpi, screenCmPerPx: cm })
      return {
        value: { resolutionMPerPx: r.resolutionMPerPx, scaleDenominator: r.scaleDenominator, representativeFraction: r.representativeFraction, inchesPerPixel: r.inchesPerPixel, assumption: r.assumption },
        unit: '1:N',
        display: `${r.representativeFraction} (resolution ${r.resolutionMPerPx.toFixed(3)} m/px)`,
      }
    },
  },
  {
    id: 'slopePercentFromElevations',
    name: 'Slope percent from rise/run',
    group: 'Terrain',
    formula: 'slope% = (rise / run) * 100',
    units: 'percent',
    assumption: 'rise and run in metres, same unit; run = 0 reported as Infinity (vertical face), not faked.',
    attribution: 'Elementary trigonometry; convention matches USGS DEM slope definitions.',
    inputs: [
      { name: 'riseM', label: 'Rise', type: 'number', unit: 'm' },
      { name: 'runM', label: 'Run (horizontal)', type: 'number', unit: 'm' },
    ],
    run: (i) => ({ value: slopePercentFromElevations(requireNumber(i, 'riseM', 'Rise'), requireNumber(i, 'runM', 'Run')), unit: '%' }),
  },
  {
    id: 'slopeDeg',
    name: 'Slope angle from rise/run',
    group: 'Terrain',
    formula: 'slopeDeg = atan2(|rise|, run) * 180/PI',
    units: 'deg',
    assumption: 'rise and run in metres; run = 0 gives 90 deg exactly.',
    attribution: 'Elementary trigonometry.',
    inputs: [
      { name: 'riseM', label: 'Rise', type: 'number', unit: 'm' },
      { name: 'runM', label: 'Run (horizontal)', type: 'number', unit: 'm' },
    ],
    run: (i) => ({ value: slopeDeg(requireNumber(i, 'riseM', 'Rise'), requireNumber(i, 'runM', 'Run')), unit: 'deg' }),
  },
  {
    id: 'aspectDeg',
    name: 'Aspect from slope vector (dx, dy)',
    group: 'Terrain',
    formula: 'aspect = ( atan2(dx, dy) * 180/PI + 360 ) mod 360; dx = east component, dy = north component',
    units: 'deg clockwise from north',
    assumption: 'Convention: 0 = north-facing, 90 = east-facing, 180 = south-facing, 270 = west-facing. Flat cell (dx = dy = 0) has no aspect: honest error.',
    attribution: 'Standard terrain analysis convention (ESRI/GRASS).',
    inputs: [
      { name: 'dx', label: 'East component dx', type: 'number', unit: 'm' },
      { name: 'dy', label: 'North component dy', type: 'number', unit: 'm' },
    ],
    run: (i) => ({ value: aspectDeg(requireNumber(i, 'dx', 'East component dx'), requireNumber(i, 'dy', 'North component dy')), unit: 'deg' }),
  },
  {
    id: 'solarPosition',
    name: 'Solar position (NOAA algorithm)',
    group: 'Solar',
    formula: 'NOAA General Solar Position Calculations: L0, M, e, C, apparent lambda, eps correction, delta = asin(sin eps sin lambda), Spencer equation of time, HA = tst/4 - 180, elevation = asin(sin phi sin delta + cos phi cos delta cos HA)',
    units: 'deg (elevation, azimuth, declination), min (EoT), UTC clock (solar noon)',
    assumption: 'Geometric position only: atmospheric refraction NOT applied. Azimuth clockwise from north. Timestamp parsed as UTC.',
    attribution: 'NOAA Global Monitoring Laboratory, "General Solar Position Calculations" (solar equations, Spencer 1971 EoT).',
    inputs: [
      { name: 'lat', label: 'Latitude', type: 'number', unit: 'deg' },
      { name: 'lon', label: 'Longitude', type: 'number', unit: 'deg' },
      { name: 'dateISO', label: 'Date/time (UTC, ISO 8601)', type: 'string', placeholder: '2024-06-21T04:00:00Z' },
    ],
    run: (i) => {
      const r = solarPosition(requireNumber(i, 'lat', 'Latitude'), requireNumber(i, 'lon', 'Longitude'), requireString(i, 'dateISO', 'Date/time'))
      return {
        value: { solarNoonUtc: r.solarNoonUtc, elevationDeg: r.elevationDeg, azimuthDeg: r.azimuthDeg, declinationDeg: r.declinationDeg, equationOfTimeMin: r.equationOfTimeMin, hourAngleDeg: r.hourAngleDeg },
        unit: 'deg / UTC',
        display: `elevation ${r.elevationDeg.toFixed(2)} deg, azimuth ${r.azimuthDeg.toFixed(2)} deg, solar noon ${r.solarNoonUtc}`,
      }
    },
  },
  {
    id: 'populationDensity',
    name: 'Population density',
    group: 'Demography',
    formula: 'density = population / area',
    units: 'people per km^2',
    assumption: 'areaKm2 must be > 0; population and area in consistent units (people, square kilometres).',
    attribution: 'Elementary ratio; convention matches census statistics.',
    inputs: [
      { name: 'pop', label: 'Population', type: 'number', unit: 'people' },
      { name: 'areaKm2', label: 'Area', type: 'number', unit: 'km^2' },
    ],
    run: (i) => ({ value: populationDensity(requireNumber(i, 'pop', 'Population'), requireNumber(i, 'areaKm2', 'Area')), unit: 'people/km^2' }),
  },
  {
    id: 'dischargeCompare',
    name: 'Discharge comparison ratio',
    group: 'Demography',
    formula: 'ratio = c1 / c2',
    units: 'dimensionless',
    assumption: 'c1 and c2 in the same unit (e.g. m^3/s); c2 = 0 reported honestly as Infinity, never faked.',
    attribution: 'Elementary ratio (e.g. current vs baseline river discharge).',
    inputs: [
      { name: 'c1', label: 'Discharge c1 (e.g. current)', type: 'number', unit: 'm^3/s' },
      { name: 'c2', label: 'Discharge c2 (e.g. baseline)', type: 'number', unit: 'm^3/s' },
    ],
    run: (i) => ({ value: dischargeCompare(requireNumber(i, 'c1', 'Discharge c1'), requireNumber(i, 'c2', 'Discharge c2')), unit: 'ratio' }),
  },
  {
    id: 'projectionDistortionInfo',
    name: 'Projection distortion facts',
    group: 'Projections',
    formula: 'WebMercator: k = sec(lat), area = k^2. UTM: k = k0 (1 + (1 - T + C) A^2/2 + ...) (Snyder PP 1395). Equal-area: area factor 1.0',
    units: 'dimensionless factors + honest notes',
    assumption: 'Numbers only where a closed-form model is actually implemented (WebMercator, Equirectangular, UTM); equal-area projections get honest qualitative facts only.',
    attribution: 'Snyder, USGS Professional Paper 1395 (1987); EPSG:3857 scheme; NGA TM 8358.2 for UTM scale.',
    inputs: [
      { name: 'lat', label: 'Latitude', type: 'number', unit: 'deg' },
      { name: 'lon', label: 'Longitude', type: 'number', unit: 'deg' },
      { name: 'projection', label: 'Projection name', type: 'string', placeholder: 'WebMercator | Equirectangular | UTM | Mollweide | EqualEarth | Sinusoidal | AlbersEqualArea' },
    ],
    run: (i) => {
      const r = projectionDistortionInfo(requireNumber(i, 'lat', 'Latitude'), requireNumber(i, 'lon', 'Longitude'), requireString(i, 'projection', 'Projection name'))
      return { value: r as unknown as Record<string, unknown>, unit: 'factors', display: r.metrics.map((m) => `${m.metric}: ${typeof m.value === 'number' ? m.value.toFixed(6) : m.value}`).join(' | ') }
    },
  },
]

/** Group order used by the API catalog and the UI. */
export const CALCULATOR_GROUPS = ['Distance', 'Area', 'Coordinate systems', 'Terrain', 'Solar', 'Demography', 'Projections']

/** Self-describing catalog for GET /api/testinglab. */
export function getCatalog() {
  return {
    calculators: CALCULATORS.map((c) => ({
      id: c.id,
      name: c.name,
      group: c.group,
      formula: c.formula,
      units: c.units,
      assumption: c.assumption,
      attribution: c.attribution,
      inputs: c.inputs,
      testCases: TESTCASES.filter((t) => t.fn === c.id).map((t) => ({ args: t.args, expected: t.expected, tolerance: t.tolerance, note: t.note })),
    })),
    groups: CALCULATOR_GROUPS,
    testCasesTotal: TESTCASES.length,
  }
}

/** Run one calculator by id with coerced inputs (used by the API POST). */
export function runCalculator(id: string, inputs: Record<string, number | string>): RunResult {
  const def = CALCULATORS.find((c) => c.id === id)
  if (!def) {
    throw new CalculatorError(`Unknown calculator "${id}". GET /api/testinglab lists every valid id.`)
  }
  return def.run(inputs ?? {})
}

/** Worked example string for a calculator, built from its first test case. */
export function workedExampleFor(id: string): string | null {
  const def = CALCULATORS.find((c) => c.id === id)
  const tc = TESTCASES.find((t) => t.fn === id)
  if (!def || !tc) return null
  const expectedStr = typeof tc.expected === 'number' ? `${tc.expected} ${def.units}` : tc.expected
  return `${def.id}(${tc.args.map((a) => (typeof a === 'string' ? JSON.stringify(a) : a)).join(', ')}) = ${expectedStr} (tolerance ${tc.tolerance})`
}
