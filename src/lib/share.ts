import { z } from 'zod'
import { INDUSTRIES } from '@/lib/solutions-data'

/**
 * V3 Phase 8: public share layer.
 *
 * A ShareArtifact is an immutable-ish snapshot of one real artifact the owner
 * produced in the app. The public URL /s/{token} renders the snapshot for
 * signed-out visitors and OG crawlers; /gallery lists only admin-approved
 * artifacts. Snapshots are stored as JSON strings, validated with zod and
 * size-capped so a hostile payload cannot bloat the DB or the render.
 *
 * Honesty rules baked in here:
 * - Certificates and Atlas views are re-read from the DB server side; the
 *   client never supplies their contents.
 * - Builder screenings store the factor scores computed at share time from
 *   real data, labeled with the share date; the public page repeats the
 *   mandatory professional-review disclaimer.
 * - Place briefs store headline metrics only (the full live briefing is
 *   recomputed on demand in the app); the public page carries the same
 *   "screening-grade, not an official warning product" disclaimer.
 */

export const SHARE_KINDS = [
  'solutions_dossier',
  'builder_screening',
  'place_brief',
  'atlas_view',
  'certificate',
] as const

export type ShareKind = (typeof SHARE_KINDS)[number]

export const SHARE_KIND_META: Record<
  ShareKind,
  { label: string; short: string; description: string }
> = {
  solutions_dossier: {
    label: 'GIS industry dossier',
    short: 'Dossier',
    description: 'A curated Earth Solutions vertical: what the platform serves today and the free/open stack that completes it.',
  },
  builder_screening: {
    label: 'Builder site screening',
    short: 'Screening',
    description: 'A transparent 4-factor MCDA site screening computed on real geodata, shared with its weights and date.',
  },
  place_brief: {
    label: 'Place Brief',
    short: 'Brief',
    description: 'Headline metrics from a prediction-grade place briefing composed from live open data sources.',
  },
  atlas_view: {
    label: 'Atlas saved view',
    short: 'Atlas view',
    description: 'A saved map view: coordinates, zoom level and the field note the author attached.',
  },
  certificate: {
    label: 'Course certificate',
    short: 'Certificate',
    description: 'A verifiable EARTH COMMONS course certificate, checkable against the live registry.',
  },
}

export function isShareKind(v: string): v is ShareKind {
  return (SHARE_KINDS as readonly string[]).includes(v)
}

/** Same read-aloud-safe alphabet as certificate codes: no I, O, 0, 1. */
const TOKEN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function newShareToken(): string {
  let s = ''
  for (let i = 0; i < 12; i += 1) {
    s += TOKEN_ALPHABET[Math.floor(Math.random() * TOKEN_ALPHABET.length)]
  }
  return s
}

/** Snapshot JSON hard cap: rejects payloads that would bloat DB rows or renders. */
export const MAX_SUMMARY_CHARS = 16_000

// ---------------------------------------------------------------------------
// Kind-specific snapshot schemas (what the client may supply)
// ---------------------------------------------------------------------------

const num0 = (v: unknown) => z.number().finite().min(-1e9).max(1e9).parse(v)

const FactorSchema = z.object({
  key: z.enum(['settlement_access', 'population_reach', 'area_capacity', 'compactness']),
  score: z.number().min(0).max(1),
  weight: z.number().min(0).max(5),
  /** Evidence line computed in the browser from real geodata, e.g. "348 km to Karachi". */
  raw: z.string().trim().max(160).optional(),
})

export const BuilderScreeningInput = z.object({
  siteId: z.string().trim().min(4).max(64),
  bufferKm: z.number().min(0).max(2000),
  showBuffer: z.boolean(),
  populationWithinBuffer: z.number().min(0).max(1e9).nullable(),
  factors: z.array(FactorSchema).length(4),
})

export type BuilderScreeningInput = z.infer<typeof BuilderScreeningInput>

export const PlaceBriefInput = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  placeName: z.string().trim().min(1).max(120),
  radiusKm: z.number().min(1).max(2000),
  fetchedAt: z.number().int().positive(),
  elevationM: z.number().finite().min(-1000).max(9000).nullable(),
  weatherTempC: z.number().finite().min(-90).max(60).nullable(),
  weatherWindKmh: z.number().finite().min(0).max(500).nullable(),
  weatherPrecipMm: z.number().finite().min(0).max(2000).nullable(),
  floodReturnYears: z.string().trim().max(120),
  climateScenario: z.string().trim().max(60),
  climateDelta: z.string().trim().max(160),
  quakeCount: z.number().int().min(0).max(10000),
  gdacsCount: z.number().int().min(0).max(10000),
  volcanoCount: z.number().int().min(0).max(100),
  osmFeatureCount: z.number().int().min(0).max(1000000).nullable(),
  crimeCensusTotal: z.number().int().min(0).max(1000000).nullable(),
  crimeCensusMonths: z.string().trim().max(40),
  archivePixelSensor: z.string().trim().max(80),
  archivePixelDate: z.string().trim().max(10),
  archivePixelNdvi: z.number().finite().min(-1).max(1).nullable(),
  archivePixelRgb: z.string().trim().max(24),
  logisticsTotal: z.number().int().min(0).max(1000000).nullable(),
  logisticsCounts: z.string().trim().max(80),
  logisticsGustsMaxKmh: z.number().finite().min(0).max(500).nullable(),
  logisticsMarineWaveM: z.number().finite().min(0).max(30).nullable(),
  indoorFacilitiesTotal: z.number().int().min(0).max(1000000).nullable(),
  indoorFacilitiesCounts: z.string().trim().max(80),
  indoorDetailTagged: z.number().int().min(0).max(1000000).nullable(),
  indoorDetailMaxLevels: z.number().int().min(1).max(200).nullable(),
  insQuakesM45: z.number().int().min(0).max(1000000).nullable(),
  insStrongestMag: z.number().finite().min(0).max(10).nullable(),
  insRecordPrecipMm: z.number().finite().min(0).max(2000).nullable(),
  insRecordGustKmh: z.number().finite().min(0).max(400).nullable(),
  newsCount: z.number().int().min(0).max(10000),
  sourceErrors: z.array(z.string().trim().min(1).max(80)).max(10),
})

export type PlaceBriefInput = z.infer<typeof PlaceBriefInput>

export const ShareCreateInput = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('solutions_dossier'), industryId: z.string().trim().min(2).max(64) }),
  z.object({ kind: z.literal('builder_screening') }).merge(BuilderScreeningInput),
  z.object({ kind: z.literal('place_brief'), brief: PlaceBriefInput }),
  z.object({ kind: z.literal('atlas_view'), placeId: z.string().trim().min(4).max(64) }),
  z.object({ kind: z.literal('certificate'), certificateId: z.string().trim().min(4).max(64) }),
])

export type ShareCreateInput = z.infer<typeof ShareCreateInput>

// ---------------------------------------------------------------------------
// Snapshot builders: pure functions from validated input to stored summary.
// The route supplies the DB-verified rows (site / place / certificate).
// ---------------------------------------------------------------------------

export interface BuiltShare {
  title: string
  summary: Record<string, unknown>
}

export function buildSolutionsDossier(
  industryId: string,
  holderName: string | null,
): BuiltShare | null {
  const ind = INDUSTRIES.find((i) => i.id === industryId)
  if (!ind) return null
  return {
    title: `${ind.name} - GIS industry dossier`,
    summary: {
      industryId: ind.id,
      name: ind.name,
      category: ind.category,
      blurb: ind.blurb,
      status: ind.platform.status,
      via: ind.platform.via,
      note: ind.platform.note,
      tools: ind.tools,
      sharedBy: holderName,
    },
  }
}

export function buildAtlasView(
  place: { id: string; name: string; lng: number; lat: number; zoom: number; note: string | null },
  holderName: string | null,
): BuiltShare {
  return {
    title: `${place.name} - Atlas view`,
    summary: {
      placeId: place.id,
      name: place.name,
      lng: Math.round(place.lng * 10000) / 10000,
      lat: Math.round(place.lat * 10000) / 10000,
      zoom: place.zoom,
      note: place.note,
      sharedBy: holderName,
    },
  }
}

export function buildCertificate(
  cert: {
    code: string
    courseSlug: string
    courseTitle: string
    lessonsDone: number
    lessonsTotal: number
    quizScore: number
    quizTotal: number
    issuedAt: Date
  },
  holderName: string,
): BuiltShare {
  return {
    title: `Certificate: ${cert.courseTitle} - ${holderName}`,
    summary: {
      code: cert.code,
      courseSlug: cert.courseSlug,
      courseTitle: cert.courseTitle,
      holder: holderName,
      sharedBy: holderName,
      lessonsDone: cert.lessonsDone,
      lessonsTotal: cert.lessonsTotal,
      quizScore: cert.quizScore,
      quizTotal: cert.quizTotal,
      issuedAt: cert.issuedAt.toISOString(),
    },
  }
}

/**
 * The client computes MCDA factor scores from real geodata in the browser;
 * the server cannot re-run that (needs the full places/countries datasets),
 * so the snapshot records the computation as performed at share time and the
 * public page labels it with the share date plus the mandatory disclaimer.
 */
export function buildBuilderScreening(
  site: { id: string; name: string; areaKm2: number; perimeterKm: number; bufferKm: number; ring: string },
  input: BuilderScreeningInput,
  holderName: string | null,
): BuiltShare {
  // Contributions are recomputed server side with the exact Builder formula
  // (contribution = weight x score / weightSum, total x 100 on a 0-100
  // scale), so the stored numbers are always self-consistent even if a
  // tampered client sends odd values.
  const wSum = input.factors.reduce((a, f) => a + f.weight, 0)
  const factors = input.factors.map((f) => ({
    key: f.key,
    score: Math.round(f.score * 1000) / 1000,
    weight: f.weight,
    raw: f.raw ?? null,
    contribution: wSum > 0 ? Math.round(((f.weight * f.score) / wSum) * 100000) / 1000 : 0,
  }))
  const total = factors.reduce((a, f) => a + f.contribution, 0)
  let vertexCount = 0
  try {
    const ring = JSON.parse(site.ring) as unknown
    vertexCount = Array.isArray(ring) ? ring.length : 0
  } catch {
    vertexCount = 0
  }
  return {
    title: `${site.name} - site screening`,
    summary: {
      siteId: site.id,
      name: site.name,
      areaKm2: Math.round(site.areaKm2 * 100) / 100,
      perimeterKm: Math.round(site.perimeterKm * 100) / 100,
      bufferKm: input.showBuffer ? input.bufferKm : 0,
      vertexCount,
      populationWithinBuffer: input.populationWithinBuffer,
      factors,
      weightsTotal: wSum,
      totalScore: Math.round(total * 10) / 10,
      sharedBy: holderName,
    },
  }
}

export function buildPlaceBrief(input: PlaceBriefInput, holderName: string | null): BuiltShare {
  return {
    title: `Place Brief: ${input.placeName}`,
    summary: {
      ...input,
      sharedBy: holderName,
    },
  }
}

/** Serialize with the hard cap; returns null when the snapshot is too large. */
export function serializeSummary(summary: Record<string, unknown>): string | null {
  const json = JSON.stringify(summary)
  if (json.length > MAX_SUMMARY_CHARS) return null
  return json
}

export function parseSummary<T = Record<string, unknown>>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

/** Parse a stored summary defensively: `num0`-style guard for rendering. */
export function safeNum(v: unknown, fallback: number | null = null): number | null {
  const n = typeof v === 'number' ? v : Number(v)
  try {
    return Number.isFinite(n) ? num0(n) : fallback
  } catch {
    return fallback
  }
}

/** Truncate a string to n chars with an ellipsis marker (no em dash anywhere). */
export function clip(v: unknown, n: number): string {
  const s = typeof v === 'string' ? v : v == null ? '' : String(v)
  return s.length > n ? `${s.slice(0, n - 1)}...` : s
}
