// Earth Futures, shared types for the multi-model rainfall ensemble.
// Used by /api/futures/ensemble (route) and futures-view.tsx (EnsembleTool).
// Nulls are honest gaps: a model may not cover a date, or may have failed.

/** high = spread ≤ 2 mm, medium = ≤ 5 mm, low = > 5 mm, null = fewer than 2 models */
export type EnsembleAgreement = 'high' | 'medium' | 'low' | null

/** One calendar day with per-model precipitation (mm) and consensus stats. */
export interface EnsembleDay {
 /** YYYY-MM-DD */
 date: string
 /** per-model precipitation mm, keyed by source id; null = model absent for this date */
 values: Record<string, number | null>
 /** mean over non-null values, only when ≥2 models returned data */
 mean: number | null
 /** max − min over non-null values, only when ≥2 models */
 spread: number | null
 agree: EnsembleAgreement
}

/** Status of one forecast source (never includes any key material). */
export interface EnsembleSource {
 id: string
 label: string
 ok: boolean
 days: number
 keyless: boolean
 attribution: string
 error?: string
}

export interface EnsembleResponse {
 lat: number
 lon: number
 days: EnsembleDay[]
 sources: EnsembleSource[]
 fetchedAt: number
 modelsCount: number
 note: string
}
