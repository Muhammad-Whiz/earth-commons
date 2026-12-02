// Earth Watch, shared types for the live hazard-monitoring department.
// Used by /api/watch/events, /api/watch/news, /api/watch/rain and earth-watch-view.tsx.

/** Hazard kinds we plot and tabulate. `drought` comes from GDACS only. */
export type HazardKind = 'earthquake' | 'volcano' | 'flood' | 'wildfire' | 'cyclone' | 'drought'

export const HAZARD_KINDS: HazardKind[] = [
 'earthquake',
 'volcano',
 'flood',
 'wildfire',
 'cyclone',
 'drought',
]

/** One geo-located hazard event (earthquakes come from USGS, the rest from GDACS). */
export interface HazardItem {
 id: string
 kind: HazardKind
 title: string
 place?: string
 country?: string
 lat: number
 lon: number
 /** magnitude (earthquakes, 0-10 scale) */
 magnitude?: number
 /** hypocenter depth in km (earthquakes) */
 depthKm?: number
 /** epoch ms; omitted when the source date could not be parsed (honest gap) */
 time?: number
 /** external details page (USGS event page / GDACS event page) */
 url: string
 reportUrl?: string
 /** GDACS alert level: Green | Orange | Red (uppercase input, normalized) */
 alertLevel?: string
 /** GDACS severity text (hazard level, e.g. "1.7 m" surge height) */
 severityText?: string
}

/** CISA KEV entry (cyber, NOT geo-tagged, we say so in the UI). */
export interface KevEntry {
 cveID: string
 vendorProject: string
 product: string
 dateAdded: string
 shortDescription: string
 knownRansomwareUse: boolean
}

export type CyberSection =
 | { unavailable: true }
 | { total: number; dateReleased?: string; recent: KevEntry[] }

export interface EventsResponse {
 items: HazardItem[]
 cyber: CyberSection
 sourceErrors: string[]
 fetchedAt: number
 volcanoPredictabilityNote: string
 attribution: {
 usgs: string
 gdacs: string
 kev: string
 }
}

/** Topics served by /api/watch/news, each maps to its own scraped query. */
export type NewsTopic = 'disasters' | 'world' | 'climate' | 'space'

/** A news/disaster-report headline scraped live from online sources. ReliefWeb items may carry geo coords. */
export interface NewsItem {
 title: string
 url: string
 /** ISO date string; omitted when the source date could not be parsed */
 date?: string
 country?: string
 lat?: number
 lon?: number
 source: 'reliefweb' | 'gdelt' | 'tavily' | 'newsapi' | 'currents' | 'mediastack'
 /** domain / outlet name when the provider exposes one */
 domain?: string
 /** article thumbnail when the provider exposes one (hotlinked, honest if absent) */
 image?: string
}

export interface NewsResponse {
 items: NewsItem[]
 sourceErrors: string[]
 fetchedAt: number
 topic: NewsTopic
 attribution: {
 reliefweb: string
 gdelt: string
 tavily?: string
 /** keyed fallback providers (present when their key resolves) */
 newsapi?: string
 currents?: string
 mediastack?: string
 }
}

/** One hour of precipitation from Open-Meteo. */
export interface RainHour {
 time: string
 mm: number
}

export interface RainSection {
 current: { precipitationMm: number; weatherCode: number }
 next24h: RainHour[]
 timezone: string
}

/** RainViewer radar passthrough, the CLIENT builds tile URLs from host+path. */
export interface RadarSection {
 host: string
 generated?: number
 past: { time: number; path: string }[]
 nowcast: { time: number; path: string }[]
}

export interface RainResponse {
 rain: RainSection | null
 radar: RadarSection | null
 openMeteoError?: string
 radarError?: string
 fetchedAt: number
 attribution: {
 openmeteo: string
 rainviewer: string
 }
}

// ---------------------------------------------------------------------------
// Model-based outlooks (task 4-c): 16-day forecast, GloFAS flood, CMIP6 climate.
// All three are MODEL OUTPUTS, the UI must keep them labeled as models, never
// 'prophecies' or official warnings.
// ---------------------------------------------------------------------------

/** One day of the 16-day Open-Meteo model outlook. Null = model has no value (honest gap). */
export interface ForecastDay {
 date: string
 precipMm: number
 precipProb: number | null
 tMax: number | null
 tMin: number | null
 weatherCode: number
}

/** One hour of the next-12-h strip. */
export interface ForecastHour {
 time: string
 mm: number
 prob: number | null
}

export interface ForecastResponse {
 daily: ForecastDay[]
 next12h: ForecastHour[]
 timezone: string
 attribution: string
 fetchedAt: number
 /** verbatim upstream error (Open-Meteo `reason` / HTTP status / timeout) */
 error?: string
}

/** One day of the 30-day GloFAS river-discharge outlook (m³/s). */
export interface FloodDay {
 date: string
 discharge: number | null
 mean: number | null
 max: number | null
 min: number | null
}

export interface FloodResponse {
 daily: FloodDay[]
 /** indexes into `daily` where discharge > 1.3 x ensemble mean (computed server-side) */
 flaggedDays: number[]
 /** true when every discharge value is null, this grid cell has no modeled river */
 noRiverData?: true
 riverNote: string
 attribution: string
 fetchedAt: number
 error?: string
}

/** One year of the downsampled CMIP6 series. Null = no usable data that year. */
export interface ClimateYearPoint {
 year: number
 tempC: number | null
 precipMm: number | null
}

export interface ClimateProjection {
 period: string
 tempC: number | null
 precipMm: number | null
 /** delta vs 1991-2020 baseline (°C) */
 dTempC: number | null
 /** delta vs 1991-2020 baseline (% rainfall change) */
 dPrecipPct: number | null
}

export interface ClimateResponse {
 baseline: { tempC: number; precipMm: number }
 proj: ClimateProjection[]
 /** ~101 yearly points (1950-2050), downsampled server-side from daily rows */
 series: ClimateYearPoint[]
 modelNote: string
 attribution: string
 fetchedAt: number
 error?: string
}
