'use client'

import { useCallback, useMemo, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Separator } from '@/components/ui/separator'
import {
 Waves, CloudRain, Users, Search, Download, Loader2, Copy,
 TriangleAlert, BookOpenCheck,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import {
 LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as ReTooltip, Legend, ResponsiveContainer,
} from 'recharts'
import {
 Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from '@/components/ui/tooltip'
import { toast } from '@/hooks/use-toast'
import { copyText } from '@/lib/clipboard'
import type { EnsembleResponse } from './futures-types'

// ---------- shared pieces ----------

interface GeoResult { name: string; lat: number; lon: number; type: string }

function LocationSearch({
 onPick,
 label,
}: {
 onPick: (r: GeoResult) => void
 label: string
}) {
 const [q, setQ] = useState('')
 const [results, setResults] = useState<GeoResult[] | null>(null)
 const [busy, setBusy] = useState(false)

 const run = async () => {
 const query = q.trim()
 if (!query) return
 setBusy(true)
 setResults(null)
 try {
 const r = await fetch(`/api/geocode?q=${encodeURIComponent(query)}`)
 if (!r.ok) throw new Error('failed')
 const d = (await r.json()) as { results: GeoResult[] }
 setResults(d.results)
 } catch {
 setResults([])
 } finally {
 setBusy(false)
 }
 }

 return (
 <div className="space-y-2">
 <div className="flex gap-2">
 <Input
 value={q}
 onChange={(e) => setQ(e.target.value)}
 onKeyDown={(e) => e.key === 'Enter' && void run()}
 placeholder={label}
 aria-label={label}
 />
 <Button size="sm" variant="secondary" onClick={() => void run()} disabled={busy}>
 {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
 </Button>
 </div>
 {results && results.length === 0 && <p className="text-xs text-muted-foreground">No matches.</p>}
 {results && results.length > 0 && (
 <ul className="text-xs divide-y rounded-md border max-h-36 overflow-y-auto scroll-slim">
 {results.map((r, i) => (
 <li key={i}>
 <button
 className="w-full text-left px-2 py-1.5 hover:bg-accent flex items-start gap-2"
 onClick={() => { onPick(r); setResults(null) }}
 >
 <span className="font-mono text-[10px] text-muted-foreground mt-0.5">{r.lat.toFixed(3)}, {r.lon.toFixed(3)}</span>
 <span className="line-clamp-1">{r.name}</span>
 </button>
 </li>
 ))}
 </ul>
 )}
 <p className="text-[10px] text-muted-foreground">Geocoding © OpenStreetMap Nominatim (keyless)</p>
 </div>
 )
}

function MetaBlock({
 inputs,
 method,
 assumptions,
 uncertainty,
 sources,
}: {
 inputs: string[]
 method: string
 assumptions: string[]
 uncertainty: string
 sources: string[]
}) {
 return (
 <div className="rounded-md border p-3 text-xs space-y-2 bg-muted/30">
 <p className="flex items-center gap-1.5 font-medium"><BookOpenCheck className="h-3.5 w-3.5 text-primary" /> Inputs, method, assumptions, shown with every run</p>
 <div className="space-y-1">
 <p className="text-muted-foreground"><span className="font-medium text-foreground">Inputs:</span> {inputs.join(' · ')}</p>
 <p className="text-muted-foreground"><span className="font-medium text-foreground">Method:</span> {method}</p>
 <p className="text-muted-foreground"><span className="font-medium text-foreground">Assumptions:</span> {assumptions.join(' · ')}</p>
 <p className="text-muted-foreground"><span className="font-medium text-foreground">Uncertainty:</span> {uncertainty}</p>
 <p className="text-muted-foreground"><span className="font-medium text-foreground">Sources:</span> {sources.join(' · ')}</p>
 </div>
 </div>
 )
}

function download(name: string, payload: unknown) {
 const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
 const url = URL.createObjectURL(blob)
 const a = document.createElement('a')
 a.href = url
 a.download = name
 document.body.appendChild(a)
 a.click()
 a.remove()
 URL.revokeObjectURL(url)
}

/**
 * Copy a run summary as Markdown. Every value passed in comes from the
 * rendered run result (same strings/numbers the UI shows), nothing invented.
 */
async function copyRunSummary(title: string, lines: string[]): Promise<boolean> {
 const md = [
 '# Earth Futures run summary',
 '',
 `## ${title}`,
 '',
 ...lines,
 '',
 `Generated: ${new Date().toISOString()}`,
 ].join('\n')
 return copyText(md)
}

function toastRunCopy(ok: boolean): void {
 if (ok) {
 toast({ title: 'Run summary copied', description: 'Markdown summary of this run is on your clipboard.' })
 } else {
 toast({ title: 'Copy failed', description: 'The clipboard is unavailable in this browser context.', variant: 'destructive' })
 }
}

// ---------- tool 1: sea-level exposure ----------

interface DemData {
 lat: number
 lon: number
 windowDeg: number
 width: number
 height: number
 bbox: [number, number, number, number]
 clampedToTile: boolean
 coveredFraction: number
 tiles: string[]
 failedTiles: string[]
 stitchedTiles: number
 samples: number[]
 stats: { count: number; min: number; p25: number; median: number; p75: number; max: number }
 source: { dataset: string; attribution: string; endpoint: string; license: string; resolutionM: number }
}

const SLR_LEVELS = [0.5, 1, 2, 3, 5]

function Histogram({ samples }: { samples: number[] }) {
 const bins = useMemo(() => {
 const valid = samples.filter((v) => v > -999)
 const max = Math.max(20, Math.ceil(Math.max(...valid) / 10) * 10)
 const nb = 24
 const counts = new Array(nb).fill(0)
 for (const v of valid) {
 const idx = Math.min(nb - 1, Math.floor((Math.max(0, v) / max) * nb))
 counts[idx]++
 }
 return { counts, max, nb }
 }, [samples])
 const peak = Math.max(...bins.counts, 1)
 return (
 <div>
 <svg viewBox={`0 0 ${bins.nb * 10} 60`} className="w-full h-16" aria-label="Elevation histogram">
 {bins.counts.map((c, i) => (
 <rect
 key={i}
 x={i * 10 + 1}
 y={60 - (c / peak) * 55}
 width={8}
 height={(c / peak) * 55}
 fill="#3f7d4e"
 opacity={0.85}
 />
 ))}
 </svg>
 <div className="flex justify-between text-[10px] text-muted-foreground">
 <span>0 m</span>
 <span>low ground</span>
 <span>{bins.max} m</span>
 </div>
 </div>
 )
}

function SeaLevelTool() {
 const [loc, setLoc] = useState<GeoResult | null>(null)
 const [windowDeg, setWindowDeg] = useState(0.1)
 const [data, setData] = useState<DemData | null>(null)
 const [busy, setBusy] = useState(false)
 const [err, setErr] = useState<string | null>(null)

 const run = async () => {
 if (!loc) return
 setBusy(true)
 setErr(null)
 setData(null)
 try {
 const r = await fetch(`/api/futures/dem?lat=${loc.lat}&lon=${loc.lon}&windowDeg=${windowDeg}`)
 const d = await r.json()
 if (!r.ok) throw new Error((d as { error?: string; hint?: string }).hint ?? (d as { error?: string }).error ?? 'failed')
 setData(d as DemData)
 } catch (e) {
 setErr(e instanceof Error ? e.message : 'failed')
 } finally {
 setBusy(false)
 }
 }

 const rows = useMemo(() => {
 if (!data) return null
 const valid = data.samples.filter((v) => v > -999)
 return SLR_LEVELS.map((lvl) => ({
 lvl,
 pct: (valid.filter((v) => v <= lvl).length / valid.length) * 100,
 }))
 }, [data])

 const exportJson = () => {
 if (!data || !rows) return
 download('earth-futures-sealevel.json', {
 tool: 'sea_level_exposure_screening',
 disclaimer: 'Bathtub screening: NOT a flood map, risk assessment or engineering output. REQUIRES PROFESSIONAL ENGINEERING REVIEW.',
 inputs: { lat: data.lat, lon: data.lon, windowDeg: data.windowDeg },
 windowBbox: data.bbox,
 clampedToTile: data.clampedToTile,
 stitchedTiles: data.stitchedTiles,
 failedTiles: data.failedTiles,
 coveredFraction: data.coveredFraction,
 elevationStats: data.stats,
 fractionBelowMeters: rows.map((r) => ({ threshold_m: r.lvl, percent_of_cells: Math.round(r.pct * 10) / 10 })),
 method: 'percentile of resampled 30m DEM cells within the window at or below the scenario water level',
 whatIsNotModeled: [
 'hydrodynamics, waves, storm surge, tides, rainfall flooding',
 'flood defenses, drainage, land cover, bathymetry',
 'open-water cells are included in the "below threshold" fraction (a 0 m cell may be sea, tidal flat or low land)',
 'sea-level rise scenarios are uniform offsets, not localized projections',
 ],
 source: data.source,
 generated_utc: new Date().toISOString(),
 })
 }

 return (
 <div className="space-y-3">
 <LocationSearch onPick={setLoc} label="Coastal place (e.g. Gwadar, Karachi, Mumbai)" />
 <div className="flex items-center gap-2 text-xs">
 <span className="text-muted-foreground">Sampling window:</span>
 {[0.05, 0.1, 0.25].map((w) => (
 <button
 key={w}
 className={`rounded-md border px-2 py-1 ${windowDeg === w ? 'bg-primary text-primary-foreground' : 'hover:bg-accent'}`}
 onClick={() => setWindowDeg(w)}
 >
 {w}° (~{Math.round(w * 111)} km)
 </button>
 ))}
 <Button size="sm" onClick={() => void run()} disabled={!loc || busy} className="ml-auto">
 {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Waves className="h-4 w-4" />}
 Sample elevation
 </Button>
 </div>
 {loc && (
 <p className="text-xs text-muted-foreground">
 Point: <span className="font-mono">{loc.lat.toFixed(4)}, {loc.lon.toFixed(4)}</span>
 </p>
 )}
 {err && (
 <p className="text-xs text-destructive">{err}</p>
 )}
 {data && rows && (
 <div className="space-y-3">
 <div className="grid grid-cols-3 gap-2 text-xs">
 <Stat label="Min elevation" value={`${data.stats.min.toFixed(1)} m`} />
 <Stat label="Median" value={`${data.stats.median.toFixed(1)} m`} />
 <Stat label="Max" value={`${data.stats.max.toFixed(1)} m`} />
 </div>
 <Histogram samples={data.samples} />
 <div className="rounded-md border overflow-hidden text-xs">
 <table className="w-full">
 <thead className="bg-muted/50">
 <tr>
 <th className="text-left px-2 py-1.5 font-medium">Water level</th>
 <th className="text-right px-2 py-1.5 font-medium">Cells at/below</th>
 <th className="text-left px-2 py-1.5 font-medium">Reading</th>
 </tr>
 </thead>
 <tbody>
 {rows.map((r) => (
 <tr key={r.lvl} className="border-t">
 <td className="px-2 py-1.5 font-mono">+{r.lvl} m</td>
 <td className="px-2 py-1.5 text-right font-mono">{r.pct.toFixed(1)}%</td>
 <td className="px-2 py-1.5 text-muted-foreground">
 {r.pct < 5 ? 'mostly high ground' : r.pct < 40 ? 'significant low ground' : 'dominated by low ground / open water'}
 </td>
 </tr>
 ))}
 </tbody>
 </table>
 </div>
 <MetaBlock
 inputs={[
 `center ${data.lat.toFixed(3)}, ${data.lon.toFixed(3)}`,
 `window ${data.windowDeg}° (${data.clampedToTile ? `${data.stitchedTiles} DEM tile(s) stitched, ${data.failedTiles.length} failed, ${(100 - data.coveredFraction * 100).toFixed(1)}% of the window has no data` : 'fully covered by DEM tiles'})`,
 `${data.stats.count} resampled 30 m cells`,
 ]}
 method="for each scenario level: share of DEM cells with elevation ≤ level (bathtub assumption)"
 assumptions={[
 'uniform sea-level offset',
 'static water, no tides/surge/drainage',
 ]}
 uncertainty="30 m DEM vertical accuracy ~1-4 m; coastal flats near 0 m dominate uncertainty; open-water cells counted in the fractions"
 sources={[data.source.dataset, data.source.attribution, data.source.license]}
 />
 <p className="text-[10px] text-muted-foreground">
 DEM tile(s): <span className="font-mono">{data.tiles.length ? data.tiles.join(', ') : 'none fetched'}</span> · bbox [{data.bbox.map((v) => v.toFixed(2)).join(', ')}]
 </p>
 <div className="flex flex-wrap gap-2">
 <Button size="sm" variant="secondary" onClick={exportJson}>
 <Download className="h-4 w-4 mr-1" /> Export JSON
 </Button>
 <Button
 size="sm"
 variant="secondary"
 disabled={!data || !rows}
 onClick={() => {
 if (!data || !rows) return
 void copyRunSummary('Sea-level exposure screening (bathtub model)', [
 '- Model: sea-level exposure screening (bathtub model, NOT a flood map)',
 `- Point: ${data.lat.toFixed(4)}, ${data.lon.toFixed(4)}`,
 `- Window: ${data.windowDeg}° (~${Math.round(data.windowDeg * 111)} km)`,
 `- Elevation stats (30 m DEM): min ${data.stats.min.toFixed(1)} m, median ${data.stats.median.toFixed(1)} m, max ${data.stats.max.toFixed(1)} m`,
 '- Cells at/below scenario water level:',
 ...rows.map((r) => ` - +${r.lvl} m: ${r.pct.toFixed(1)}%`),
 `- Inputs: center ${data.lat.toFixed(3)}, ${data.lon.toFixed(3)}; window ${data.windowDeg}° (${data.clampedToTile ? `${data.stitchedTiles} DEM tile(s) stitched, ${data.failedTiles.length} failed, ${(100 - data.coveredFraction * 100).toFixed(1)}% of the window has no data` : 'fully covered by DEM tiles'}); ${data.stats.count} resampled 30 m cells`,
 '- Method: for each scenario level: share of DEM cells with elevation ≤ level (bathtub assumption)',
 '- Assumptions: uniform sea-level offset; static water, no tides/surge/drainage',
 '- Uncertainty: 30 m DEM vertical accuracy ~1-4 m; coastal flats near 0 m dominate uncertainty; open-water cells counted in the fractions',
 `- Sources: ${data.source.dataset}, ${data.source.attribution}, ${data.source.license}`,
 ]).then(toastRunCopy)
 }}
 >
 <Copy className="h-4 w-4 mr-1" /> Copy run summary (Markdown)
 </Button>
 </div>
 </div>
 )}
 </div>
 )
}

// ---------- tool 2: precipitation anomaly ----------

interface PrecipResult {
 point: { lat: number; lon: number }
 annualTotals: { year: number; mm: number }[]
 climatologyYears: string
 climatologyMeanMm: number
 climatologyStdMm: number
 recentTotalMm: number
 recentWindow: string
 anomalyPct: number
 zScore: number
 source: { name: string; url: string; license: string }
}

function PrecipTool() {
 const [loc, setLoc] = useState<GeoResult | null>(null)
 const [res, setRes] = useState<PrecipResult | null>(null)
 const [busy, setBusy] = useState(false)
 const [err, setErr] = useState<string | null>(null)

 const run = async () => {
 if (!loc) return
 setBusy(true)
 setErr(null)
 setRes(null)
 try {
 const end = new Date(Date.now() - 12 * 86400000)
 const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${loc.lat}&longitude=${loc.lon}&start_date=1985-01-01&end_date=${end.toISOString().slice(0, 10)}&monthly=precipitation_sum`
 const r = await fetch(url)
 const d = (await r.json()) as {
 error?: boolean
 reason?: string
 monthly?: { time: string[]; precipitation_sum: (number | null)[] }
 }
 if (d.error || !d.monthly) {
 throw new Error(`Open-Meteo says: ${d.reason ?? 'unavailable'} (keyless free service, daily quota is shared per IP; try again later)`)
 }
 const times = d.monthly.time
 const vals = d.monthly.precipitation_sum
 // roll monthly values into annual totals (Jan-Dec)
 const byYear = new Map<number, number>()
 for (let i = 0; i < times.length; i++) {
 const y = parseInt(times[i].slice(0, 4), 10)
 const v = vals[i]
 if (v == null) continue
 byYear.set(y, (byYear.get(y) ?? 0) + v)
 }
 const annualTotals = [...byYear.entries()]
 .map(([year, mm]) => ({ year, mm: Math.round(mm * 10) / 10 }))
 .filter((a) => a.year >= 1985 && a.year < parseInt(times[times.length - 1].slice(0, 4), 10)) // drop the partial current year
 .sort((a, b) => a.year - b.year)
 if (annualTotals.length < 15) throw new Error('Not enough precipitation history at this location.')
 const clim = annualTotals.filter((a) => a.year >= 1991 && a.year <= 2020)
 const mean = clim.reduce((s, a) => s + a.mm, 0) / clim.length
 const std = Math.sqrt(clim.reduce((s, a) => s + (a.mm - mean) ** 2, 0) / clim.length)
 // last full 12 months in the record
 const lastIdx = times.length - 1
 const lastYear = parseInt(times[lastIdx].slice(0, 4), 10)
 const recent = byYear.get(lastYear) ?? 0
 const anomalyPct = mean > 0 ? ((recent - mean) / mean) * 100 : 0
 const z = std > 0 ? (recent - mean) / std : 0
 setRes({
 point: { lat: loc.lat, lon: loc.lon },
 annualTotals,
 climatologyYears: '1991-2020',
 climatologyMeanMm: Math.round(mean),
 climatologyStdMm: Math.round(std),
 recentTotalMm: Math.round(recent),
 recentWindow: `${lastYear}`,
 anomalyPct: Math.round(anomalyPct),
 zScore: Math.round(z * 100) / 100,
 source: {
 name: 'ERA5-Land via Open-Meteo Historical Weather API',
 url: 'https://open-meteo.com/en/docs/historical-weather-api',
 license: 'CC BY 4.0 (attribution required)',
 },
 })
 } catch (e) {
 setErr(e instanceof Error ? e.message : 'failed')
 } finally {
 setBusy(false)
 }
 }

 const linePath = useMemo(() => {
 if (!res || res.annualTotals.length < 2) return ''
 const ys = res.annualTotals.map((a) => a.mm)
 const min = Math.min(...ys)
 const max = Math.max(...ys)
 const span = max - min || 1
 return res.annualTotals
 .map((a, i) => {
 const x = (i / (res.annualTotals.length - 1)) * 300
 const y = 70 - ((a.mm - min) / span) * 60
 return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
 })
 .join(' ')
 }, [res])

 const exportJson = () => {
 if (!res) return
 download('earth-futures-precip.json', {
 tool: 'precipitation_anomaly_screening',
 disclaimer: 'Precipitation deficit screening: NOT a drought declaration. REQUIRES PROFESSIONAL REVIEW for any real decision.',
 inputs: { point: res.point, climatology: res.climatologyYears },
 climatologyMeanMm: res.climatologyMeanMm,
 climatologyStdMm: res.climatologyStdMm,
 recentTotalMm: res.recentTotalMm,
 recentWindow: res.recentWindow,
 anomalyPercent: res.anomalyPct,
 zScoreVsClimatology: res.zScore,
 annualTotals: res.annualTotals,
 method: 'last full calendar year vs 1991-2020 climatology of annual ERA5-Land precipitation totals; z = (recent - mean)/std',
 whatThisIsNot: 'a drought index (SPI/SPEI) or agricultural/hydrological drought assessment',
 source: res.source,
 generated_utc: new Date().toISOString(),
 })
 }

 return (
 <div className="space-y-3">
 <LocationSearch onPick={setLoc} label="Place (e.g. Tharparkar, Sahel, Rajasthan)" />
 <Button size="sm" onClick={() => void run()} disabled={!loc || busy}>
 {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CloudRain className="h-4 w-4" />}
 Compute precipitation anomaly
 </Button>
 {err && <p className="text-xs text-destructive">{err}</p>}
 {res && (
 <div className="space-y-3">
 <div className="grid grid-cols-2 gap-2 text-xs">
 <Stat label={`Climatology mean (${res.climatologyYears})`} value={`${res.climatologyMeanMm} mm/yr`} />
 <Stat label="Climatology spread (σ)" value={`±${res.climatologyStdMm} mm`} />
 <Stat label={`Recent total (${res.recentWindow})`} value={`${res.recentTotalMm} mm`} />
 <Stat label="Anomaly vs climatology" value={`${res.anomalyPct > 0 ? '+' : ''}${res.anomalyPct}%`} />
 </div>
 <div>
 <p className="text-xs font-medium mb-1">Annual precipitation {res.annualTotals[0]?.year}–{res.annualTotals[res.annualTotals.length - 1]?.year}</p>
 <svg viewBox="0 0 300 70" className="w-full h-20" aria-label="Annual precipitation history">
 <path d={linePath} fill="none" stroke="#b4632c" strokeWidth="1.5" />
 </svg>
 <p className="text-[10px] text-muted-foreground">
 z-score vs climatology: <span className="font-mono">{res.zScore}</span>, {res.zScore <= -1.5 ? 'notably dry year' : res.zScore <= -0.5 ? 'drier than typical' : res.zScore < 0.5 ? 'near typical' : 'wetter than typical'}
 </p>
 </div>
 <MetaBlock
 inputs={[`point ${res.point.lat.toFixed(3)}, ${res.point.lon.toFixed(3)}`, 'ERA5-Land monthly precipitation 1985→', 'climatology 1991-2020']}
 method="last full calendar year total vs climatology mean; z = (recent − mean)/σ"
 assumptions={['calendar-year totals', 'single grid cell (~9-11 km) represents the area']}
 uncertainty="reanalysis grid averages over ~10 km; local totals can differ; one year alone says little about drought"
 sources={[res.source.name, res.source.license]}
 />
 <div className="flex flex-wrap gap-2">
 <Button size="sm" variant="secondary" onClick={exportJson}>
 <Download className="h-4 w-4 mr-1" /> Export JSON
 </Button>
 <Button
 size="sm"
 variant="secondary"
 disabled={!res}
 onClick={() => {
 if (!res) return
 void copyRunSummary('Precipitation anomaly screening (deficit screen, not a drought index)', [
 '- Model: precipitation anomaly screening, NOT a drought declaration',
 `- Point: ${res.point.lat.toFixed(4)}, ${res.point.lon.toFixed(4)}`,
 `- Climatology mean (${res.climatologyYears}): ${res.climatologyMeanMm} mm/yr`,
 `- Climatology spread (σ): ±${res.climatologyStdMm} mm`,
 `- Recent total (${res.recentWindow}): ${res.recentTotalMm} mm`,
 `- Anomaly vs climatology: ${res.anomalyPct > 0 ? '+' : ''}${res.anomalyPct}%`,
 `- z-score vs climatology: ${res.zScore}, ${res.zScore <= -1.5 ? 'notably dry year' : res.zScore <= -0.5 ? 'drier than typical' : res.zScore < 0.5 ? 'near typical' : 'wetter than typical'}`,
 `- Inputs: point ${res.point.lat.toFixed(3)}, ${res.point.lon.toFixed(3)}; ERA5-Land monthly precipitation 1985→; climatology 1991-2020`,
 '- Method: last full calendar year total vs climatology mean; z = (recent − mean)/σ',
 '- Assumptions: calendar-year totals; single grid cell (~9-11 km) represents the area',
 '- Uncertainty: reanalysis grid averages over ~10 km; local totals can differ; one year alone says little about drought',
 `- Sources: ${res.source.name}, ${res.source.license}`,
 ]).then(toastRunCopy)
 }}
 >
 <Copy className="h-4 w-4 mr-1" /> Copy run summary (Markdown)
 </Button>
 </div>
 </div>
 )}
 </div>
 )
}

// ---------- tool 3: population projection ----------

interface WbCountry { iso3: string; name: string }
interface WbObs { date: string; value: number | null }
interface WbCountryRaw { id: string; iso2Code: string; name: string; region: { value: string } }
interface PopResult {
 country: string
 iso3: string
 history: { year: number; pop: number }[]
 cagr10y: number
 projection: { year: number; low: number; mid: number; high: number }[]
 source: { name: string; url: string; license: string }
 lastObservedYear: number
}

function PopTool() {
 const [countries, setCountries] = useState<WbCountry[] | null>(null)
 const [q, setQ] = useState('')
 const [picked, setPicked] = useState<WbCountry | null>(null)
 const [res, setRes] = useState<PopResult | null>(null)
 const [busy, setBusy] = useState(false)
 const [err, setErr] = useState<string | null>(null)
 const [ambiguous, setAmbiguous] = useState<WbCountry[] | null>(null)

 const loadCountries = useCallback(async () => {
 if (countries) return countries
 try {
 const r = await fetch('https://api.worldbank.org/v2/country?format=json&per_page=400')
 const d = (await r.json()) as [Record<string, unknown>, WbCountryRaw[]]
 const list = (d[1] ?? [])
 .filter((c) => c.region.value !== 'Aggregates')
 .map((c) => ({ iso3: c.id, name: c.name }))
 setCountries(list)
 return list
 } catch {
 setErr('World Bank country list unavailable.')
 return []
 }
 }, [countries])

 const search = async () => {
 const list = await loadCountries()
 const needle = q.trim().toLowerCase()
 if (!needle) return
 setCountries(list)
 const hits = list.filter((c) => c.name.toLowerCase().includes(needle)).slice(0, 8)
 setQ('')
 setPicked(hits[0] ?? null)
 setAmbiguous(hits.length > 1 ? hits : null)
 }

 const run = async (c: WbCountry) => {
 setBusy(true)
 setErr(null)
 setRes(null)
 try {
 const r = await fetch(`https://api.worldbank.org/v2/country/${c.iso3}/indicator/SP.POP.TOTL?format=json&date=1990:2024&per_page=100`)
 const d = (await r.json()) as [Record<string, unknown>, WbObs[]]
 const history = (d[1] ?? [])
 .filter((o) => o.value != null)
 .map((o) => ({ year: parseInt(o.date, 10), pop: o.value as number }))
 .sort((a, b) => a.year - b.year)
 if (history.length < 12) throw new Error('Not enough World Bank population history for this country.')
 const last = history[history.length - 1]
 const tenYearsBack = history.filter((h) => h.year === last.year - 10)[0]
 if (!tenYearsBack) throw new Error('Trailing 10-year growth rate unavailable.')
 const cagr = Math.pow(last.pop / tenYearsBack.pop, 1 / 10) - 1
 const projection: PopResult['projection'] = []
 for (let y = last.year + 1; y <= 2050; y++) {
 const t = y - last.year
 projection.push({
 year: y,
 low: Math.round(last.pop * Math.pow(1 + (cagr - 0.005), t)),
 mid: Math.round(last.pop * Math.pow(1 + cagr, t)),
 high: Math.round(last.pop * Math.pow(1 + (cagr + 0.005), t)),
 })
 }
 setRes({
 country: c.name,
 iso3: c.iso3,
 history,
 cagr10y: Math.round(cagr * 10000) / 10000,
 projection,
 lastObservedYear: last.year,
 source: {
 name: 'World Bank Open Data: Population, total (SP.POP.TOTL)',
 url: 'https://data.worldbank.org/indicator/SP.POP.TOTL',
 license: 'CC BY 4.0 (attribution required)',
 },
 })
 } catch (e) {
 setErr(e instanceof Error ? e.message : 'failed')
 } finally {
 setBusy(false)
 }
 }

 const chart = useMemo(() => {
 if (!res) return null
 const all = [
 ...res.history.map((h) => ({ year: h.year, v: h.pop })),
 ...res.projection.map((p) => ({ year: p.year, v: p.mid })),
 ]
 const min = Math.min(...all.map((a) => a.v))
 const max = Math.max(...all.map((a) => a.v))
 const span = max - min || 1
 const toXY = (year: number, v: number) => {
 const x = ((year - res.history[0].year) / (2050 - res.history[0].year)) * 300
 const y = 80 - ((v - min) / span) * 70
 return `${x.toFixed(1)},${y.toFixed(1)}`
 }
 return {
 obsPath: res.history.map((h, i) => `${i === 0 ? 'M' : 'L'}${toXY(h.year, h.pop)}`).join(' '),
 midPath: `M${toXY(res.history[res.history.length - 1].year, res.history[res.history.length - 1].pop)} ` +
 res.projection.map((p) => `L${toXY(p.year, p.mid)}`).join(' '),
 lowPath: `M${toXY(res.history[res.history.length - 1].year, res.history[res.history.length - 1].pop)} ` +
 res.projection.map((p) => `L${toXY(p.year, p.low)}`).join(' '),
 highPath: `M${toXY(res.history[res.history.length - 1].year, res.history[res.history.length - 1].pop)} ` +
 res.projection.map((p) => `L${toXY(p.year, p.high)}`).join(' '),
 min, max,
 }
 }, [res])

 const fmtPop = (v: number) => v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v.toLocaleString('en-US')

 const exportJson = () => {
 if (!res) return
 download(`earth-futures-population-${res.iso3.toLowerCase()}.json`, {
 tool: 'population_extrapolation',
 disclaimer: 'Transparent statistical extrapolation of published data: NOT an official projection (see UN WPP for authoritative projections). REQUIRES PROFESSIONAL REVIEW for real use.',
 country: res.country,
 iso3: res.iso3,
 lastObservedYear: res.lastObservedYear,
 trailing10yCagr: res.cagr10y,
 scenarios: { mid: 'trailing 10y CAGR held constant', low: 'CAGR − 0.5 pp', high: 'CAGR + 0.5 pp' },
 history: res.history,
 projection: res.projection,
 whatIsNotModeled: ['demographic transition', 'migration policy shifts', 'conflict and disaster shocks', 'fertility policy changes'],
 source: res.source,
 generated_utc: new Date().toISOString(),
 })
 }

 return (
 <div className="space-y-3">
 <div className="flex gap-2">
 <Input
 value={q}
 onChange={(e) => setQ(e.target.value)}
 onKeyDown={(e) => e.key === 'Enter' && void search()}
 placeholder="Country (e.g. Pakistan, Nigeria)"
 aria-label="Country for population projection"
 />
 <Button size="sm" variant="secondary" onClick={() => void search()}>
 <Search className="h-4 w-4" />
 </Button>
 </div>
 {ambiguous && ambiguous.length > 1 && (
 <ul className="text-xs divide-y rounded-md border">
 {ambiguous.map((c) => (
 <li key={c.iso3}>
 <button className="w-full text-left px-2 py-1.5 hover:bg-accent flex justify-between" onClick={() => { setPicked(c); setAmbiguous(null); void run(c) }}>
 <span>{c.name}</span>
 <span className="font-mono text-[10px] text-muted-foreground">{c.iso3}</span>
 </button>
 </li>
 ))}
 </ul>
 )}
 {picked && (
 <p className="text-xs text-muted-foreground">
 Country: <span className="text-foreground">{picked.name}</span> ({picked.iso3})
 <Button size="sm" className="ml-2" onClick={() => void run(picked)} disabled={busy}>
 {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Users className="h-4 w-4" />}
 Project to 2050
 </Button>
 </p>
 )}
 {err && <p className="text-xs text-destructive">{err}</p>}
 {res && chart && (
 <div className="space-y-3">
 <div className="grid grid-cols-2 gap-2 text-xs">
 <Stat label={`Observed ${res.lastObservedYear}`} value={fmtPop(res.history[res.history.length - 1].pop)} />
 <Stat label="Trailing 10y growth (CAGR)" value={`${(res.cagr10y * 100).toFixed(2)}%/yr`} />
 <Stat label="2050 mid scenario" value={fmtPop(res.projection[res.projection.length - 1].mid)} />
 <Stat label="2050 low–high band" value={`${fmtPop(res.projection[res.projection.length - 1].low)} – ${fmtPop(res.projection[res.projection.length - 1].high)}`} />
 </div>
 <svg viewBox="0 0 300 80" className="w-full h-24" aria-label="Population history and projection">
 <path d={chart.lowPath} fill="none" stroke="#b4632c" strokeWidth="1" strokeDasharray="3 3" opacity="0.7" />
 <path d={chart.highPath} fill="none" stroke="#b4632c" strokeWidth="1" strokeDasharray="3 3" opacity="0.7" />
 <path d={chart.midPath} fill="none" stroke="#c2410c" strokeWidth="1.5" />
 <path d={chart.obsPath} fill="none" stroke="#2f5e3c" strokeWidth="2" />
 </svg>
 <p className="text-[10px] text-muted-foreground">
 Green: World Bank observations to {res.lastObservedYear}. Orange: transparent extrapolation (dashed = ±0.5 pp band).
 </p>
 <MetaBlock
 inputs={[`${res.country} SP.POP.TOTL 1990-${res.lastObservedYear}`, `trailing 10-year CAGR = ${(res.cagr10y * 100).toFixed(2)}%`]}
 method="compound growth from last observation to 2050; low/mid/high = CAGR −0.5pp / CAGR / +0.5pp"
 assumptions={['constant growth rate', 'no migration or policy shocks']}
 uncertainty="±0.5pp band is illustrative, not statistical confidence; long-horizon compounding amplifies error"
 sources={[res.source.name, res.source.license]}
 />
 <div className="flex flex-wrap gap-2">
 <Button size="sm" variant="secondary" onClick={exportJson}>
 <Download className="h-4 w-4 mr-1" /> Export JSON
 </Button>
 <Button
 size="sm"
 variant="secondary"
 disabled={!res}
 onClick={() => {
 if (!res) return
 const last = res.history[res.history.length - 1]
 const lastProj = res.projection[res.projection.length - 1]
 void copyRunSummary('Population extrapolation (transparent statistics, not an official projection)', [
 '- Model: population extrapolation, NOT an official projection (see UN WPP for authoritative numbers)',
 `- Country: ${res.country} (${res.iso3})`,
 `- Observed ${res.lastObservedYear}: ${fmtPop(last.pop)}`,
 `- Trailing 10y growth (CAGR): ${(res.cagr10y * 100).toFixed(2)}%/yr`,
 `- 2050 mid scenario: ${fmtPop(lastProj.mid)}`,
 `- 2050 low–high band: ${fmtPop(lastProj.low)} – ${fmtPop(lastProj.high)}`,
 `- Inputs: ${res.country} SP.POP.TOTL 1990-${res.lastObservedYear}; trailing 10-year CAGR = ${(res.cagr10y * 100).toFixed(2)}%`,
 '- Method: compound growth from last observation to 2050; low/mid/high = CAGR −0.5pp / CAGR / +0.5pp',
 '- Assumptions: constant growth rate; no migration or policy shocks',
 '- Uncertainty: ±0.5pp band is illustrative, not statistical confidence; long-horizon compounding amplifies error',
 `- Sources: ${res.source.name}, ${res.source.license}`,
 ]).then(toastRunCopy)
 }}
 >
 <Copy className="h-4 w-4 mr-1" /> Copy run summary (Markdown)
 </Button>
 </div>
 </div>
 )}
 </div>
 )
}

// ---------- tool 4: multi-model rainfall ensemble ----------

const ENSEMBLE_PALETTE = ['#059669', '#d97706', '#ea580c', '#e11d48', '#0d9488', '#ca8a04']

const ENSEMBLE_SHORT: Record<string, string> = {
 openmeteo: 'Open-Meteo',
 visualcrossing: 'Visual Crossing',
 tomorrow_io: 'Tomorrow.io',
 weatherapi_com: 'WeatherAPI',
 pirateweather: 'Pirate Weather',
 meteosource: 'Meteosource',
}

function fmtDayLabel(iso: string): string {
 const t = parseISO(iso)
 return isNaN(t.getTime()) ? iso : format(t, 'd MMM')
}

function EnsembleTool() {
 const [loc, setLoc] = useState<GeoResult | null>(null)

 const ensemble = useQuery<EnsembleResponse>({
 queryKey: ['futures-ensemble', loc?.lat, loc?.lon],
 enabled: !!loc,
 staleTime: 5 * 60_000,
 queryFn: async () => {
 if (!loc) throw new Error('No point selected.')
 const r = await fetch(`/api/futures/ensemble?lat=${loc.lat}&lon=${loc.lon}`)
 const d: unknown = await r.json()
 if (!r.ok) throw new Error((d as { error?: string }).error ?? 'ensemble request failed')
 return d as EnsembleResponse
 },
 })

 const okSources = useMemo(() => (ensemble.data?.sources ?? []).filter((s) => s.ok), [ensemble.data])

 const chartRows = useMemo(() => {
 if (!ensemble.data) return []
 return ensemble.data.days.map((d) => {
 const row: Record<string, string | number | null> = { date: d.date }
 for (const s of okSources) row[s.id] = d.values[s.id] ?? null
 row.mean = d.mean
 return row
 })
 }, [ensemble.data, okSources])

 const data = ensemble.data

 return (
 <div className="space-y-3">
 <LocationSearch onPick={setLoc} label="Place for the ensemble (e.g. Karachi, Nairobi, Jakarta)" />
 {loc ? (
 <p className="text-xs text-muted-foreground">
 Point: <span className="font-mono">{loc.lat.toFixed(4)}, {loc.lon.toFixed(4)}</span>
 </p>
 ) : (
 <p className="text-xs text-muted-foreground">Pick a place, the ensemble loads automatically.</p>
 )}

 {ensemble.fetchStatus === 'fetching' && (
 <p className="flex items-center gap-2 text-xs text-muted-foreground">
 <Loader2 className="h-3.5 w-3.5 animate-spin" />
 Asking six models for daily rainfall (slowest source has a 10 s timeout)…
 </p>
 )}

 {ensemble.isError && (
 <div className="space-y-2">
 <p className="text-xs text-destructive">{ensemble.error?.message ?? 'Ensemble request failed.'}</p>
 <Button size="sm" variant="secondary" onClick={() => void ensemble.refetch()}>Retry</Button>
 </div>
 )}

 {data && (
 <div className="space-y-3">
 <TooltipProvider delayDuration={150}>
 <div className="flex flex-wrap gap-1.5">
 {data.sources.map((s) => {
 const badge = s.ok ? (
 <Badge className="bg-emerald-700 text-white hover:bg-emerald-700">ok · {s.days} days</Badge>
 ) : (s.error ?? '').startsWith('no key configured') ? (
 <Badge variant="outline">no key</Badge>
 ) : (
 <Badge variant="destructive">error</Badge>
 )
 return (
 <Tooltip key={s.id}>
 <TooltipTrigger asChild>
 <span
 className="cursor-default"
 aria-label={`${s.label}: ${s.ok ? `ok, ${s.days} days` : s.error ?? 'failed'}`}
 >
 {badge}
 </span>
 </TooltipTrigger>
 <TooltipContent className="max-w-56">
 <p className="text-xs font-medium">{s.label}</p>
 <p className="text-xs">{s.ok ? s.attribution : s.error}</p>
 </TooltipContent>
 </Tooltip>
 )
 })}
 </div>
 </TooltipProvider>

 <Button
 size="sm"
 variant="secondary"
 onClick={() => {
 void copyRunSummary('Multi-model rainfall ensemble (consensus mean + spread)', [
 '- Model: multi-model rainfall ensemble, forecasts not observations; spread between models is the honest confidence measure',
 `- Point: ${data.lat.toFixed(4)}, ${data.lon.toFixed(4)}`,
 `- Models reporting: ${data.modelsCount}/${data.sources.length}`,
 '- Per-source status:',
 ...data.sources.map((s) => ` - ${ENSEMBLE_SHORT[s.id] ?? s.label}: ${s.ok ? `ok, ${s.days} days` : (s.error ?? 'failed')}`),
 '- Daily precipitation (mm) as charted:',
 ...data.days.map((d) => {
 const perModel = okSources
 .map((s) => {
 const v = d.values[s.id]
 return `${ENSEMBLE_SHORT[s.id] ?? s.label} ${v == null ? 'no data' : v.toFixed(1)}`
 })
 .join(', ')
 const nModels = Object.values(d.values).filter((v) => v !== null).length
 return ` - ${d.date}: mean ${d.mean === null ? 'no consensus' : `${d.mean.toFixed(1)} mm`}, spread ${d.spread == null ? 'n/a' : `${d.spread.toFixed(1)} mm`}, ${d.agree ?? 'no agreement data'} across ${nModels} model(s)${perModel ? ` (${perModel})` : ''}`
 }),
 `- Note: ${data.note}`,
 `- Fetched: ${new Date(data.fetchedAt).toISOString()}`,
 ]).then(toastRunCopy)
 }}
 >
 <Copy className="h-4 w-4 mr-1" /> Copy run summary (Markdown)
 </Button>

 {chartRows.length === 0 ? (
 <div className="space-y-2">
 <p className="text-xs text-muted-foreground">
 No model returned usable daily precipitation for this point, every source errored or
 came back empty. Nothing is invented here; check the source chips above and retry.
 </p>
 <Button size="sm" variant="secondary" onClick={() => void ensemble.refetch()}>Retry</Button>
 </div>
 ) : (
 <>
 <div>
 <p className="text-xs font-medium mb-1">
 Daily precipitation per model (mm), {data.modelsCount}/{data.sources.length} models reporting
 </p>
 <div className="w-full h-[260px]">
 <ResponsiveContainer width="100%" height="100%">
 <LineChart data={chartRows} margin={{ top: 6, right: 10, bottom: 0, left: 0 }}>
 <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
 <XAxis dataKey="date" tickFormatter={fmtDayLabel} tick={{ fontSize: 10 }} minTickGap={28} />
 <YAxis width={34} tick={{ fontSize: 10 }} tickFormatter={(v: number) => String(Math.round(v))} />
 <ReTooltip
 formatter={(value) => (typeof value === 'number' ? `${value.toFixed(1)} mm` : 'no data')}
 labelFormatter={(label) => fmtDayLabel(String(label))}
 />
 <Legend wrapperStyle={{ fontSize: 10 }} />
 {okSources.map((s, i) => (
 <Line
 key={s.id}
 type="monotone"
 dataKey={s.id}
 name={ENSEMBLE_SHORT[s.id] ?? s.label}
 stroke={ENSEMBLE_PALETTE[i % ENSEMBLE_PALETTE.length]}
 strokeWidth={1.2}
 dot={false}
 />
 ))}
 <Line
 type="monotone"
 dataKey="mean"
 name="Consensus mean"
 stroke="currentColor"
 strokeWidth={2.5}
 dot={false}
 />
 </LineChart>
 </ResponsiveContainer>
 </div>
 </div>

 <div className="flex flex-wrap gap-1.5" role="img" aria-label="Per-day model agreement">
 {data.days.map((d) => {
 const nModels = Object.values(d.values).filter((v) => v !== null).length
 const cls =
 d.agree === 'high' ? 'bg-emerald-600' :
 d.agree === 'medium' ? 'bg-amber-500' :
 d.agree === 'low' ? 'bg-rose-600' : 'bg-muted-foreground/30'
 const title = `${fmtDayLabel(d.date)}, ${d.agree ?? 'no agreement data'}: spread ${d.spread ?? '–'} mm across ${nModels} model${nModels === 1 ? '' : 's'}`
 return <span key={d.date} title={title} className={`h-2.5 w-2.5 rounded-full ${cls}`} />
 })}
 </div>
 <p className="text-[10px] text-muted-foreground">
 Agreement dots, one per day: <span className="text-emerald-700 dark:text-emerald-400">green = models agree (spread ≤ 2 mm)</span>, <span className="text-amber-700 dark:text-amber-400">amber = medium (≤ 5 mm)</span>, <span className="text-rose-700 dark:text-rose-400">rose = low (&gt; 5 mm)</span>, gray = fewer than two models returned data.
 </p>
 <p className="text-[10px] text-muted-foreground">
 {data.note} Fetched {format(new Date(data.fetchedAt), 'HH:mm')}.
 </p>
 </>
 )}
 </div>
 )}
 </div>
 )
}

// ---------- small helpers ----------

function Stat({ label, value }: { label: string; value: string }) {
 return (
 <div className="rounded-md border px-2 py-1.5">
 <p className="text-[10px] text-muted-foreground">{label}</p>
 <p className="font-medium tabular-nums">{value}</p>
 </div>
 )
}

// ---------- main view ----------

export function FuturesView() {
 return (
 <div className="flex-1 min-h-0 overflow-y-auto scroll-slim p-4">
 <div className="max-w-3xl mx-auto space-y-4">
 <div>
 <h2 className="text-lg font-semibold">Earth Futures, real models, uncertainty shown</h2>
 <p className="text-sm text-muted-foreground mt-1">
 Documented, low-claim tools on public data, three screening models plus a multi-model
 rainfall ensemble. Every run shows inputs, method, assumptions, uncertainty, and what
 the model deliberately does NOT do. Nothing here is prophecy.
 </p>
 </div>

 <p className="flex gap-1.5 text-xs rounded-md border border-amber-600/40 bg-amber-500/10 p-3 text-amber-900 dark:text-amber-200">
 <TriangleAlert className="h-4 w-4 shrink-0 mt-0.5" />
 <span>
 These are screening aids for learning and first-pass analysis. They are not forecasts,
 flood maps, drought declarations or demographic outlooks, every export carries a
 mandatory professional-review disclaimer.
 </span>
 </p>

 <Tabs defaultValue="sealevel" className="w-full">
 <TabsList className="grid w-full grid-cols-3">
 <TabsTrigger value="sealevel" className="gap-1.5"><Waves className="h-4 w-4" /> Sea level</TabsTrigger>
 <TabsTrigger value="precip" className="gap-1.5"><CloudRain className="h-4 w-4" /> Precipitation</TabsTrigger>
 <TabsTrigger value="pop" className="gap-1.5"><Users className="h-4 w-4" /> Population</TabsTrigger>
 </TabsList>

 <TabsContent value="sealevel">
 <Card>
 <CardHeader className="pb-2">
 <CardTitle className="text-sm flex items-center justify-between">
 Sea-level exposure screening
 <Badge variant="secondary">bathtub model</Badge>
 </CardTitle>
 </CardHeader>
 <CardContent className="space-y-3">
 <p className="text-xs text-muted-foreground">
 Samples the real Copernicus DEM GLO-30 (30 m, keyless on AWS) around a point and
 shows what share of the ground sits at or below scenario water levels.
 </p>
 <SeaLevelTool />
 </CardContent>
 </Card>
 </TabsContent>

 <TabsContent value="precip">
 <Card>
 <CardHeader className="pb-2">
 <CardTitle className="text-sm flex items-center justify-between">
 Precipitation anomaly screening
 <Badge variant="secondary">vs 1991–2020</Badge>
 </CardTitle>
 </CardHeader>
 <CardContent className="space-y-3">
 <p className="text-xs text-muted-foreground">
 Compares the most recent full year of ERA5-Land precipitation (via Open-Meteo,
 keyless) against the 1991–2020 climatology, with a z-score. A deficit screen, not
 a drought index.
 </p>
 <PrecipTool />
 </CardContent>
 </Card>
 </TabsContent>

 <TabsContent value="pop">
 <Card>
 <CardHeader className="pb-2">
 <CardTitle className="text-sm flex items-center justify-between">
 Population extrapolation
 <Badge variant="secondary">transparent, not official</Badge>
 </CardTitle>
 </CardHeader>
 <CardContent className="space-y-3">
 <p className="text-xs text-muted-foreground">
 Extrapolates World Bank population totals to 2050 with the trailing 10-year growth
 rate and an honest ±0.5 pp band. For authoritative numbers see the UN World
 Population Prospects, this tool shows you the arithmetic instead.
 </p>
 <PopTool />
 </CardContent>
 </Card>
 </TabsContent>
 </Tabs>

 <Card>
 <CardHeader className="pb-2">
 <CardTitle className="text-sm flex items-center justify-between">
 Multi-model rainfall ensemble
 <Badge variant="secondary">6 models · spread = confidence</Badge>
 </CardTitle>
 </CardHeader>
 <CardContent className="space-y-3">
 <p className="text-xs text-muted-foreground">
 Six numerical weather models are asked independently for daily rainfall at one point.
 Where at least two return data, a consensus mean and a spread are drawn. Key-gated
 models need their keys in the Key Vault, missing ones are shown honestly, never faked.
 </p>
 <p className="flex gap-1.5 text-xs rounded-md border border-amber-600/40 bg-amber-500/10 p-3 text-amber-900 dark:text-amber-200">
 <TriangleAlert className="h-4 w-4 shrink-0 mt-0.5" />
 <span>
 Model forecasts, not observations, spread between models is the honest confidence
 measure. Volcanic eruptions cannot be predicted; volcano work is monitoring + alert
 levels (see Earth Watch).
 </span>
 </p>
 <EnsembleTool />
 </CardContent>
 </Card>

 <Separator />

 <Card>
 <CardHeader className="pb-2">
 <CardTitle className="text-sm">Data sources &amp; licenses</CardTitle>
 </CardHeader>
 <CardContent className="text-xs text-muted-foreground space-y-1">
 <p><span className="font-medium text-foreground">Copernicus DEM GLO-30:</span> © ESA/DLR, &ldquo;Contains modified Copernicus data&rdquo;, free use with attribution. Served keyless from <span className="font-mono">copernicus-dem-30m.s3.amazonaws.com</span>, sampled server-side (the bucket has no CORS headers).</p>
 <p><span className="font-medium text-foreground">ERA5-Land precipitation:</span> Copernicus Climate Change Service (C3S) via Open-Meteo Historical Weather API, CC BY 4.0.</p>
 <p><span className="font-medium text-foreground">World Bank population:</span> World Bank Open Data, CC BY 4.0.</p>
 <p><span className="font-medium text-foreground">Rainfall ensemble:</span> Open-Meteo (ECMWF/GFS blend, keyless), Visual Crossing, Tomorrow.io, WeatherAPI.com, Pirate Weather and Meteosource, key-gated providers resolve via the Key Vault; each provider&rsquo;s own license and terms apply.</p>
 </CardContent>
 </Card>

 <p className="text-[10px] text-muted-foreground text-center pb-2">
 Earth Futures v1: 3 screening tools + a 6-model rainfall ensemble. Queued for later phases: georeferenced historical baselines (Time Machine tie-in). Heavy simulation stays honestly out of scope (see Build Status).
 </p>
 </div>
 </div>
 )
}
