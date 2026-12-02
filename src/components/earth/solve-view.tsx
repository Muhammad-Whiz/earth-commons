// Solve View: the "Let's Solve It" engine on top, the static Earth Solutions
// catalog preserved below a separator. Honesty rules apply here too: every
// number shown comes from /api/solve's grounded context, and AI failures are
// surfaced verbatim instead of being hidden.
'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
 Badge,
} from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Skeleton } from '@/components/ui/skeleton'
import { Separator } from '@/components/ui/separator'
import {
 ChevronDown,
 CloudRain,
 Download,
 Loader2,
 MapPin,
 Mountain,
 Printer,
 Sparkles,
 TriangleAlert,
 Users,
 Waves,
} from 'lucide-react'
import { SolutionsView } from './solutions-view'
import { cn } from '@/lib/utils'

const EXAMPLES: { place: string; problem: string; label: string }[] = [
 { place: 'Karachi', problem: 'flooding', label: 'Karachi flooding' },
 { place: 'Jakarta', problem: 'flooding', label: 'Jakarta flooding' },
 { place: 'Punjab', problem: 'drought', label: 'Punjab drought' },
 { place: 'Lagos', problem: 'waste', label: 'Lagos waste' },
 { place: 'Miami', problem: 'coastal erosion', label: 'Miami coastal erosion' },
]

const PROBLEMS: string[] = [
 'flooding',
 'drought',
 'heat',
 'air quality',
 'water access',
 'waste',
 'traffic',
 'deforestation',
 'landslide',
 'coastal erosion',
 'food security',
 'energy access',
]

interface RankedIssue {
 rank: number
 title: string
 severity: 'critical' | 'high' | 'medium' | 'low'
 what_data_says: string
 why_it_happens: string
 gis_method: string
 mitigation_playbook: string[]
 datasets: string[]
 sdg: string
}

interface HazardLite {
 id: string
 kind: string
 title: string
 distanceKm: number
 magnitude?: number | null
 alertLevel?: string | null
}

interface SolveResponse {
 place: { name: string; lat: number; lon: number; country: string | null; state: string | null; displayName?: string }
 context: {
 weather: {
 current: { tempC?: number | null; humidityPct?: number | null; precipMm?: number | null; windKmh?: number | null; label?: string | null }
 days: { date: string; tMax: number | null; tMin: number | null; precipMm: number | null }[]
 rainDays7: number
 rainDays16: number
 wetDays7: number
 tMax16: number | null
 tMin16: number | null
 timezone: string | null
 attribution: string
 } | null
 flood: {
 available: boolean
 sentence?: string
 risk?: string
 meanDischarge30d?: number | null
 histMean30d?: number | null
 maxDischarge30d?: number | null
 maxDischargeDate?: string | null
 note?: string
 attribution: string
 } | null
 climate: {
 baseline: { tempC: number; precipMm: number } | null
 p2031: { tempC: number; precipMm: number } | null
 delta: { dTempC: number; dPrecipPct: number } | null
 modelNote: string
 attribution: string
 } | null
 elevation: { elevationM: number; method: string; attribution: string } | null
 hazards: { quakes: HazardLite[]; gdacs: HazardLite[]; errors: string[] } | null
 population: {
 countryCode: string
 country: string | null
 indicator: string
 latest: { year: number; value: number }
 windowChangePct: number | null
 series: { year: number; value: number }[]
 attribution: string
 } | null
 errors: Record<string, string>
 } | null
 issues: RankedIssue[]
 error?: string
 modelNote?: string
 fetchedAt: number
 cached?: boolean
}

const SEVERITY_VARIANT: Record<RankedIssue['severity'], 'destructive' | 'default' | 'secondary' | 'outline'> = {
 critical: 'destructive',
 high: 'default',
 medium: 'secondary',
 low: 'outline',
}

function fmtNum(n: number | null | undefined, unit = ''): string {
 return n == null ? 'n/a' : `${n}${unit}`
}

function fmtPop(n: number): string {
 return n.toLocaleString('en-US')
}

function ContextStrip({ d }: { d: SolveResponse }) {
 const c = d.context
 if (!c) return null
 const w = c.weather
 const f = c.flood
 const cl = c.climate
 const hz = c.hazards
 const pop = c.population
 const nearestGdacs = hz?.gdacs?.[0]
 const strongestQuake = hz?.quakes?.[0]
 const failed = Object.entries(c.errors ?? {})
 return (
  <section aria-label="Grounded context" className="rounded-lg border bg-muted/30 p-3 space-y-1.5">
   <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Grounded context, fetched live</h3>
   <ul className="text-xs space-y-1 tnum">
    {w && (
     <li className="flex items-start gap-1.5">
      <CloudRain className="h-3.5 w-3.5 mt-0.5 shrink-0 text-sky-600" aria-hidden />
      <span>
       Weather now: {fmtNum(w.current.tempC, ' C')}, {w.current.label ?? 'n/a'}, humidity {fmtNum(w.current.humidityPct, '%')} | rain 7d {fmtNum(w.rainDays7, ' mm')}, 16d {fmtNum(w.rainDays16, ' mm')}, {w.wetDays7} wet days next 7d | 16d temp range {w.tMin16 != null ? `${w.tMin16} C` : '?'} to {w.tMax16 != null ? `${w.tMax16} C` : '?'}
      </span>
     </li>
    )}
    {f && (
     <li className="flex items-start gap-1.5">
      <Waves className="h-3.5 w-3.5 mt-0.5 shrink-0 text-blue-600" aria-hidden />
      <span>
       Flood: {f.available ? `${f.sentence} mean discharge ${fmtNum(f.meanDischarge30d)} vs seasonal mean ${fmtNum(f.histMean30d)} m3/s` : f.note}
      </span>
     </li>
    )}
    {cl?.delta && (
     <li className="flex items-start gap-1.5">
      <Sparkles className="h-3.5 w-3.5 mt-0.5 shrink-0 text-amber-600" aria-hidden />
      <span>
       Climate 2031-2040 vs 1991-2020 baseline: {cl.delta.dTempC >= 0 ? '+' : ''}{cl.delta.dTempC} C, precip {cl.delta.dPrecipPct >= 0 ? '+' : ''}{cl.delta.dPrecipPct}%
      </span>
     </li>
    )}
    {c.elevation && (
     <li className="flex items-start gap-1.5">
      <Mountain className="h-3.5 w-3.5 mt-0.5 shrink-0 text-stone-600" aria-hidden />
      <span>Elevation: {fmtNum(c.elevation.elevationM, ' m')} (Copernicus DEM GLO-30)</span>
     </li>
    )}
    {pop && (
     <li className="flex items-start gap-1.5">
      <Users className="h-3.5 w-3.5 mt-0.5 shrink-0 text-emerald-600" aria-hidden />
      <span>
       Population {pop.country ?? pop.countryCode}: {fmtPop(pop.latest.value)} in {pop.latest.year}
       {pop.windowChangePct != null ? ` (${pop.windowChangePct >= 0 ? '+' : ''}${pop.windowChangePct}% vs ${pop.series[pop.series.length - 1]?.year})` : ''}
      </span>
     </li>
    )}
    {hz && (
     <li className="flex items-start gap-1.5">
      <TriangleAlert className="h-3.5 w-3.5 mt-0.5 shrink-0 text-orange-600" aria-hidden />
      <span>
       Hazards within 300 km: {hz.gdacs.length} active GDACS event(s){nearestGdacs ? `, nearest ${nearestGdacs.kind} ${nearestGdacs.distanceKm} km` : ''} | {hz.quakes.length} quake(s) M2.5+ last 24h{strongestQuake?.magnitude != null ? `, strongest M${strongestQuake.magnitude} ${strongestQuake.distanceKm} km` : ''}
      </span>
     </li>
    )}
   </ul>
   {failed.length > 0 && (
    <p className="text-[10px] text-amber-600">
     Sections down: {failed.map(([k, v]) => `${k} (${v})`).join(' | ')}
    </p>
   )}
   <p className="text-[10px] text-muted-foreground">
    Sources: OpenStreetMap Nominatim (ODbL) | Open-Meteo forecast, CC BY 4.0 | GloFAS via Open-Meteo Flood API | CMIP6 MRI-AGCM3-2-S via Open-Meteo Climate API | Copernicus DEM GLO-30 | USGS 2.5_day feed | GDACS | World Bank Open Data SP.POP.TOTL, CC BY 4.0
   </p>
  </section>
 )
}

function buildMarkdown(d: SolveResponse, problem: string): string {
 const esc = (s: unknown) => String(s ?? '').replace(/\r?\n/g, ' ')
 const p = d.place
 const c = d.context
 const L: string[] = []
 L.push(`# EARTH COMMONS: Let's Solve It`)
 L.push('')
 L.push(`## ${esc(p.displayName ?? p.name)} | problem: ${esc(problem)}`)
 L.push('')
 L.push(`Generated ${new Date(d.fetchedAt).toLocaleString()} | ${p.lat.toFixed(4)}, ${p.lon.toFixed(4)} | country: ${esc(p.country ?? 'unknown')} | state: ${esc(p.state ?? 'unknown')}`)
 L.push('')
 L.push('## Grounded context (fetched live)')
 L.push('')
 const w = c?.weather
 if (w) {
  L.push(`- Weather now: ${fmtNum(w.current.tempC, ' C')}, ${esc(w.current.label ?? 'n/a')}, humidity ${fmtNum(w.current.humidityPct, '%')}, wind ${fmtNum(w.current.windKmh, ' km/h')} (Open-Meteo, CC BY 4.0)`)
  L.push(`- Rain: 7d ${fmtNum(w.rainDays7, ' mm')} | 16d ${fmtNum(w.rainDays16, ' mm')} | ${w.wetDays7} wet days in the next 7 days`)
 }
 const f = c?.flood
 if (f) L.push(`- Flood: ${esc(f.available ? f.sentence : f.note)} (GloFAS via Open-Meteo Flood API)`)
 const cl = c?.climate
 if (cl?.delta) L.push(`- Climate 2031-2040 vs 1991-2020: ${cl.delta.dTempC >= 0 ? '+' : ''}${cl.delta.dTempC} C, precip ${cl.delta.dPrecipPct >= 0 ? '+' : ''}${cl.delta.dPrecipPct}% (CMIP6 MRI-AGCM3-2-S)`)
 if (c?.elevation) L.push(`- Elevation: ${fmtNum(c.elevation.elevationM, ' m')} (Copernicus DEM GLO-30)`)
 const pop = c?.population
 if (pop) L.push(`- Population ${esc(pop.country ?? pop.countryCode)}: ${fmtPop(pop.latest.value)} in ${pop.latest.year}${pop.windowChangePct != null ? ` (${pop.windowChangePct >= 0 ? '+' : ''}${pop.windowChangePct}% vs ${pop.series[pop.series.length - 1]?.year})` : ''} (World Bank SP.POP.TOTL, CC BY 4.0)`)
 const hz = c?.hazards
 if (hz) {
  L.push(`- Hazards within 300 km: ${hz.gdacs.length} GDACS event(s), ${hz.quakes.length} M2.5+ quake(s) in the last 24 h (USGS, GDACS)`)
  if (hz.gdacs.length) L.push(`  - Nearest GDACS: ${esc(hz.gdacs[0].kind)} ${esc(hz.gdacs[0].title)}, ${hz.gdacs[0].distanceKm} km`)
  if (hz.quakes.length) L.push(`  - Strongest quake: M${fmtNum(hz.quakes[0].magnitude)} ${esc(hz.quakes[0].title)}, ${hz.quakes[0].distanceKm} km`)
 }
 const errs = Object.entries(c?.errors ?? {})
 if (errs.length) L.push(`- Failed sections (verbatim): ${errs.map(([k, v]) => `${k}: ${esc(v)}`).join(' | ')}`)
 L.push('')
 L.push('Sources: OpenStreetMap Nominatim (ODbL) | Open-Meteo forecast, CC BY 4.0 | GloFAS via Open-Meteo Flood API | CMIP6 MRI-AGCM3-2-S via Open-Meteo Climate API | Copernicus DEM GLO-30 | USGS 2.5_day feed | GDACS | World Bank Open Data SP.POP.TOTL, CC BY 4.0')
 L.push('')
 if (d.error) {
  L.push(`> AI ranking failed: ${esc(d.error)}`)
  L.push('')
 }
 L.push(`## Ranked issues (${d.issues.length})`)
 L.push('')
 for (const it of d.issues) {
  L.push(`### ${it.rank}. ${esc(it.title)} [${it.severity}]`)
  L.push(`- What the data says: ${esc(it.what_data_says)}`)
  L.push(`- Why it happens: ${esc(it.why_it_happens)}`)
  L.push(`- GIS method: ${esc(it.gis_method)}`)
  L.push(`- Playbook: ${(it.mitigation_playbook ?? []).map((s, i) => `${i + 1}) ${esc(s)}`).join(' ')}`)
  L.push(`- Datasets: ${(it.datasets ?? []).map((s) => esc(s)).join(', ')}`)
  L.push(`- SDG: ${esc(it.sdg)}`)
  L.push('')
 }
 L.push('---')
 L.push(esc(d.modelNote ?? ''))
 return L.join('\n')
}

function downloadMarkdown(d: SolveResponse, problem: string) {
 const md = buildMarkdown(d, problem)
 const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' })
 const url = URL.createObjectURL(blob)
 const a = document.createElement('a')
 a.href = url
 a.download = `solve-${d.place.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${problem.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'problem'}.md`
 document.body.appendChild(a)
 a.click()
 a.remove()
 URL.revokeObjectURL(url)
}

// print-friendly dossier: same hidden-iframe print pattern as the Place Brief
// PDF export, carrying the grounded context and the ranked issues table with
// severities. Only real response fields are rendered; upstream failures are
// surfaced verbatim instead of being hidden.
function printDossier(d: SolveResponse, problem: string) {
 const esc = (s: unknown) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] as string))
 const p = d.place
 const c = d.context
 const w = c?.weather
 const f = c?.flood
 const cl = c?.climate
 const hz = c?.hazards
 const pop = c?.population
 const errs = Object.entries(c?.errors ?? {})
 const rows: string[] = []
 rows.push(`<h1>Let's Solve It dossier: ${esc(p.displayName ?? p.name)}</h1>`)
 rows.push(`<p class="muted">Problem: ${esc(problem)} | ${p.lat.toFixed(4)}, ${p.lon.toFixed(4)} | country: ${esc(p.country ?? 'unknown')} | state: ${esc(p.state ?? 'unknown')}<br/>Generated ${new Date(d.fetchedAt).toLocaleString()} by EARTH COMMONS</p>`)
 rows.push('<h2>Grounded context (fetched live)</h2>')
 const items: string[] = []
 if (w) {
  items.push(`<li>Weather now: ${fmtNum(w.current.tempC, ' C')}, ${esc(w.current.label ?? 'n/a')}, humidity ${fmtNum(w.current.humidityPct, '%')} | rain 7d ${fmtNum(w.rainDays7, ' mm')}, 16d ${fmtNum(w.rainDays16, ' mm')} | ${w.wetDays7} wet days next 7d</li>`)
 }
 if (f) items.push(`<li>Flood: ${esc(f.available ? f.sentence : f.note)} (GloFAS via Open-Meteo Flood API)</li>`)
 if (cl?.delta) items.push(`<li>Climate 2031-2040 vs 1991-2020 baseline: ${cl.delta.dTempC >= 0 ? '+' : ''}${cl.delta.dTempC} C, precip ${cl.delta.dPrecipPct >= 0 ? '+' : ''}${cl.delta.dPrecipPct}% (CMIP6 MRI-AGCM3-2-S)</li>`)
 if (c?.elevation) items.push(`<li>Elevation: ${fmtNum(c.elevation.elevationM, ' m')} (Copernicus DEM GLO-30)</li>`)
 if (pop) items.push(`<li>Population ${esc(pop.country ?? pop.countryCode)}: ${fmtPop(pop.latest.value)} in ${pop.latest.year} (World Bank SP.POP.TOTL)</li>`)
 if (hz) items.push(`<li>Hazards within 300 km: ${hz.gdacs.length} GDACS event(s), ${hz.quakes.length} M2.5+ quake(s) last 24 h (USGS, GDACS)</li>`)
 if (errs.length) items.push(`<li>Sections down (verbatim): ${errs.map(([k, v]) => `${esc(k)}: ${esc(v)}`).join(' | ')}</li>`)
 rows.push(items.length ? `<ul>${items.join('')}</ul>` : '<p class="muted">No context sections returned for this request.</p>')
 rows.push('<p class="muted">Sources: OpenStreetMap Nominatim (ODbL) | Open-Meteo forecast, CC BY 4.0 | GloFAS via Open-Meteo Flood API | CMIP6 MRI-AGCM3-2-S via Open-Meteo Climate API | Copernicus DEM GLO-30 | USGS 2.5_day feed | GDACS | World Bank Open Data SP.POP.TOTL, CC BY 4.0</p>')
 if (d.error) rows.push(`<p class="warn">AI ranking failed: ${esc(d.error)}</p>`)
 rows.push(`<h2>Ranked issues (${d.issues.length}), rank 1 = most urgent</h2>`)
 if (d.issues.length) {
  rows.push('<table><thead><tr><th>Rank</th><th>Severity</th><th>Issue</th><th>What the data says</th></tr></thead><tbody>')
  for (const it of d.issues) {
   rows.push(`<tr><td>${it.rank}</td><td>${esc(it.severity)}</td><td>${esc(it.title)}</td><td>${esc(it.what_data_says || 'qualitative')}</td></tr>`)
  }
  rows.push('</tbody></table>')
 } else {
  rows.push('<p class="muted">No ranked issues returned for this request.</p>')
 }
 if (d.modelNote) rows.push(`<p class="muted">${esc(d.modelNote)}</p>`)
 rows.push('<p class="muted">Screening-grade dossier generated by EARTH COMMONS from live open data. Not an official warning product: always confirm with your national meteorological or disaster management authority.</p>')
 const html = `<!doctype html><html><head><meta charset="utf-8"><title>Solve dossier</title><style>
  body { font-family: Georgia, serif; max-width: 720px; margin: 40px auto; color: #1a2b22; line-height: 1.5; }
  h1 { font-size: 22px; border-bottom: 2px solid #0f6e52; padding-bottom: 6px; }
  h2 { font-size: 15px; color: #0f6e52; margin-top: 18px; }
  ul { padding-left: 18px; } li { margin-bottom: 3px; }
  table { border-collapse: collapse; width: 100%; font-size: 12px; }
  th, td { border: 1px solid #b9c6be; padding: 4px 6px; text-align: left; vertical-align: top; }
  th { background: #eef4ef; }
  .muted { color: #5a6b60; font-size: 12px; }
  .warn { color: #8a4b08; font-size: 12px; }
 </style></head><body>${rows.join('')}</body></html>`
 const iframe = document.createElement('iframe')
 iframe.style.position = 'fixed'
 iframe.style.right = '0'
 iframe.style.bottom = '0'
 iframe.style.width = '0'
 iframe.style.height = '0'
 iframe.style.border = '0'
 document.body.appendChild(iframe)
 iframe.srcdoc = html
 iframe.onload = () => {
  iframe.contentWindow?.focus()
  iframe.contentWindow?.print()
  setTimeout(() => iframe.remove(), 4000)
 }
}

function IssueRow({ issue }: { issue: RankedIssue }) {
 return (
  <details className="group rounded-lg border bg-card">
   <summary className="flex cursor-pointer list-none items-center gap-2.5 p-2.5 hover:bg-accent/50 [&::-webkit-details-marker]:hidden">
    <span className="tnum w-7 shrink-0 text-right text-sm font-semibold text-muted-foreground">{issue.rank}</span>
    <Badge variant={SEVERITY_VARIANT[issue.severity] ?? 'outline'} className="shrink-0 capitalize">
     {issue.severity}
    </Badge>
    <span className="flex-1 min-w-0 text-sm font-medium truncate">{issue.title}</span>
    <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
   </summary>
   <div className="border-t px-3 py-2.5 space-y-2 text-xs">
    <div>
     <p className="font-semibold text-muted-foreground text-[11px] uppercase tracking-wide">What the data says</p>
     <p className="mt-0.5">{issue.what_data_says || 'qualitative'}</p>
    </div>
    {issue.why_it_happens && (
     <div>
      <p className="font-semibold text-muted-foreground text-[11px] uppercase tracking-wide">Why it happens</p>
      <p className="mt-0.5">{issue.why_it_happens}</p>
     </div>
    )}
    {issue.gis_method && (
     <div>
      <p className="font-semibold text-muted-foreground text-[11px] uppercase tracking-wide">GIS method</p>
      <p className="mt-0.5">{issue.gis_method}</p>
     </div>
    )}
    {issue.mitigation_playbook.length > 0 && (
     <div>
      <p className="font-semibold text-muted-foreground text-[11px] uppercase tracking-wide">Mitigation playbook</p>
      <ol className="mt-0.5 list-decimal list-inside space-y-0.5">
       {issue.mitigation_playbook.map((s, i) => (
        <li key={i}>{s}</li>
       ))}
      </ol>
     </div>
    )}
    {issue.datasets.length > 0 && (
     <div>
      <p className="font-semibold text-muted-foreground text-[11px] uppercase tracking-wide">Datasets</p>
      <div className="mt-1 flex flex-wrap gap-1">
       {issue.datasets.map((s, i) => (
        <Badge key={i} variant="outline" className="text-[10px] font-normal">{s}</Badge>
       ))}
      </div>
     </div>
    )}
    {issue.sdg && (
     <p className="text-[11px] text-muted-foreground">{issue.sdg}</p>
    )}
   </div>
  </details>
 )
}

export function SolveView() {
 const [place, setPlace] = useState('')
 const [problem, setProblem] = useState('')
 const [submitted, setSubmitted] = useState<{ place: string; problem: string } | null>(null)
 const [formError, setFormError] = useState<string | null>(null)

 const { data, isPending, isFetching, error } = useQuery<SolveResponse>({
  queryKey: ['solve', submitted?.place ?? '', submitted?.problem ?? ''],
  enabled: !!submitted,
  staleTime: 10 * 60_000,
  retry: false,
  queryFn: async () => {
   const r = await fetch('/api/solve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ place: submitted!.place, problem: submitted!.problem }),
   })
   const j = await r.json().catch(() => null)
   if (!r.ok) throw new Error((j as { error?: string } | null)?.error ?? `Solve HTTP ${r.status}`)
   return j as SolveResponse
  },
 })

 function submit() {
  const p = place.trim()
  const pr = problem.trim()
  if (!p) { setFormError('Enter a place first, e.g. Jakarta.'); return }
  if (p.length > 120) { setFormError('Place must be 120 characters or fewer.'); return }
  if (!pr) { setFormError('Describe the problem or pick one below the input.'); return }
  if (pr.length > 200) { setFormError('Problem must be 200 characters or fewer.'); return }
  setFormError(null)
  setSubmitted({ place: p, problem: pr })
 }

 return (
  <div className="flex-1 min-h-0 overflow-y-auto scroll-slim">
   <div className="max-w-6xl mx-auto p-4 space-y-4">
    {/* HEADER */}
    <section aria-label="Let's solve it header">
     <h2 className="text-xl font-semibold">Let&apos;s solve it</h2>
     <p className="text-sm text-muted-foreground mt-1">
      Name a place and a problem: the engine grounds the context from live open data (weather, flood, climate, elevation, hazards, population),
      then ranks 50 issues whose figures must come from that context or be labeled qualitative.
     </p>
    </section>

    {/* INPUTS */}
    <div className="space-y-3">
     <div className="relative max-w-xl">
      <MapPin className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden />
      <Input
       value={place}
       onChange={(e) => setPlace(e.target.value)}
       placeholder="Place, e.g. Jakarta or Karachi"
       className="pl-8"
       maxLength={120}
       aria-label="Place to solve for"
       onKeyDown={(e) => { if (e.key === 'Enter') submit() }}
      />
     </div>
     <div className="flex gap-1.5 overflow-x-auto scroll-slim pb-1" role="group" aria-label="Example places">
      {EXAMPLES.map((ex) => (
       <button
        key={ex.label}
        type="button"
        onClick={() => { setPlace(ex.place); setProblem(ex.problem); setFormError(null) }}
        className="whitespace-nowrap rounded-full border px-3 py-1 text-xs text-muted-foreground transition-colors min-h-[28px] hover:bg-accent hover:text-accent-foreground"
       >
        {ex.label}
       </button>
      ))}
     </div>
     <Textarea
      value={problem}
      onChange={(e) => setProblem(e.target.value)}
      placeholder="The problem, e.g. monsoon flooding keeps shutting down the eastern districts"
      className="max-w-xl min-h-[60px]"
      maxLength={200}
      aria-label="Problem to solve"
     />
     <div className="flex gap-1.5 overflow-x-auto scroll-slim pb-1" role="group" aria-label="Problem picker">
      {PROBLEMS.map((pr) => {
       const active = problem.trim().toLowerCase() === pr
       return (
        <button
         key={pr}
         type="button"
         onClick={() => setProblem(pr)}
         aria-pressed={active}
         className={cn(
          'whitespace-nowrap rounded-full border px-3 py-1 text-xs transition-colors min-h-[28px]',
          active
           ? 'bg-primary text-primary-foreground border-transparent'
           : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
         )}
        >
         {pr}
        </button>
       )
      })}
     </div>
     <div className="flex items-center gap-3">
      <Button onClick={submit} disabled={isFetching} aria-label="Solve it">
       {isFetching ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
       ) : null}
       Solve it
      </Button>
      {submitted && data && (
       <>
        <Button variant="outline" onClick={() => downloadMarkdown(data, submitted.problem)} aria-label="Export dossier as Markdown">
         <Download className="h-4 w-4" aria-hidden />
         Export .md
        </Button>
        <Button variant="outline" onClick={() => printDossier(data, submitted.problem)} aria-label="Print dossier">
         <Printer className="h-4 w-4" aria-hidden />
         Print dossier
        </Button>
       </>
      )}
      {submitted && data && !data.error && (
       <span className="text-xs text-muted-foreground tnum">{data.issues.length} issues ranked</span>
      )}
     </div>
     {formError && <p className="text-xs text-destructive">{formError}</p>}
    </div>

    {/* LOADING */}
    {isFetching && (
     <div className="space-y-3" aria-live="polite">
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
      <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
       <Loader2 className="h-3 w-3 animate-spin" /> grounding with real data, then ranking 50 issues...
      </p>
     </div>
    )}

    {/* REQUEST ERROR */}
    {error && (
     <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
      Solve request failed: {(error as Error).message}
     </div>
    )}

    {/* RESULTS */}
    {data && !isPending && !isFetching && (
     <div className="space-y-4">
      <div className="text-xs text-muted-foreground">
       Resolved place: <span className="font-medium text-foreground">{data.place.displayName ?? data.place.name}</span>
       <span className="tnum"> ({data.place.lat.toFixed(4)}, {data.place.lon.toFixed(4)})</span>
       {data.place.country ? `, ${data.place.country}` : ''}
       {data.cached ? ' | cached result, up to 15 min old' : ''}
      </div>

      <ContextStrip d={data} />

      {data.error && (
       <div className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-400">
        {data.error}
        <p className="text-[11px] mt-1 text-muted-foreground">
         The grounded context above is still real and usable: rerun to retry the AI ranking.
        </p>
       </div>
      )}

      {data.issues.length > 0 && (
       <section aria-label="Ranked issues" className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
         Ranked issues, {data.issues.length} total, rank 1 = most urgent
        </h3>
        <div className="space-y-1.5">
         {data.issues.map((it) => (
          <IssueRow key={it.rank} issue={it} />
         ))}
        </div>
       </section>
      )}

      <p className="text-[10px] text-muted-foreground">
       {data.modelNote}
      </p>
     </div>
    )}

   </div>

   <Separator className="my-2" />

   {/* STATIC SOLUTIONS CATALOG (preserved, unmodified) */}
   <SolutionsView />
  </div>
 )
}
