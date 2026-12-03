'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
 ListChecks,
 CheckCircle2,
 CircleDashed,
 Loader2,
 Database,
 Cpu,
 KeyRound,
 Rocket,
 Activity,
 XCircle,
 Swords,
 Download,
 TriangleAlert,
 Link2,
} from 'lucide-react'
import { COMPETITORS, HONEST_GAPS, competitorsMarkdown, type CompetitorEntry } from '@/lib/competitor-comparison'
import { copyText } from '@/lib/clipboard'
import { ScrollArea } from '@/components/ui/scroll-area'
import { toast } from '@/hooks/use-toast'
import { useQuery, useQueryClient } from '@tanstack/react-query'

const DEPARTMENTS: {
 id: string
 name: string
 phase: string
 status: 'live' | 'next' | 'planned'
 blurb: string
}[] = [
 { id: 'atlas', name: 'Earth Atlas', phase: 'Phase 1', status: 'live', blurb: 'Global 2D atlas: OSM, NASA GIBS, MapTiler basemaps, Natural Earth data, search, identify, measure, geoman sketching, print studio, add-any-layer (XYZ/WMS/TileJSON), collab pins and dataset layers, save-place to Workspace. Live now.' },
 { id: 'mapy', name: 'MAPY: Map + Globe', phase: 'v2 Phase 2', status: 'live', blurb: 'LIVE: 2D atlas and 3D globe side by side with 7 one-click presets and synchronized camera fly-to between the two views. Shares basemaps, key resolution and the fly-to store with Atlas and Intelligence.' },
 { id: 'workspace', name: 'My Workspace', phase: 'Phase 2', status: 'live', blurb: 'Accounts + notes, sticky notes, saved places, projects, autosaved. PERSISTED ON PRODUCTION Supabase Postgres 17 + PostGIS 3.3.7 (re-linked 2026-11-21, browser-verified across hard reloads). Same engine serves the deployed app.' },
 { id: 'intelligence', name: 'Earth Intelligence', phase: 'Phase 4 → v1.3', status: 'live', blurb: 'AI geo assistant LIVE: answers executed only through whitelisted read-only tools (Nominatim geocode/reverse, Natural Earth identify, Turf.js measure, catalogue search, layer registry, live weather via OpenWeatherMap, web_search via Tavily→Exa, read_url via Jina) with numbered citations + grounding badge, conversation history, voice input and read-aloud replies. Failover chain: AxForge → xAI → OpenRouter → Gemini → Cohere.' },
 { id: 'academy', name: 'Earth Academy', phase: 'Phase 5', status: 'live', blurb: 'LIVE: 12 original courses (36 lessons, 108 quiz questions) across L1–L3, all lesson text written for this platform, exercises run on live Atlas/Intelligence/Data Library/Futures/Builder/Research data, quizzes graded server-side with progress saved per account. More levels and subjects come with later phases.' },
 { id: 'research', name: 'Earth Research', phase: 'Phase 3 → 6', status: 'live', blurb: 'LIVE (Phase 6): Analysis Notebooks, three reproducible recipes (great-circle distance, geodesic buffer area, country profile) executed in-browser with Turf.js + Nominatim + bundled Natural Earth, every run saved as a parameter chain with method + citations and exportable as JSON; signed-in autosave. Plus the Phase 3 Data Library (41 providers). Heavier processing stays honestly catalogued, not faked.' },
 { id: 'globe3d', name: 'Earth 3D', phase: 'Phase 7 → v1.4', status: 'live', blurb: 'LIVE with Cesium ion token resolved (owner key set 2026-11-21): CesiumJS globe with ion asset streaming; terrain + buildings upgrade as asset access is enabled on the ion account. Shares the fly-to store with Intelligence and Atlas.' },
 { id: 'timemachine', name: 'Earth Time Machine', phase: 'Phase 8 → v1.4', status: 'live', blurb: 'LIVE v1.4 (satellite era + real-time): NASA GIBS daily imagery time engine: MODIS Terra (since 2002), VIIRS SNPP (since 2015) and VIIRS NOAA-20 LIVE daily (last ~70 days, LIVE badge) with date slider, day-by-day animation with speed control, era jump chips, two-date opacity compare and modern-reference toggles. LIVE NOW panel: animated RainViewer rain radar, USGS+GDACS hazard events, NASA FIRMS active fires (keyed). LIVE TRAINS: real train positions moving right now (VBB Berlin-Brandenburg radar + Fintraffic Digitraffic Finland, 6-second refresh, motion trails, click for identity/line/speed) via /api/timemachine/trains with per-source honest status, nothing simulated.' },
 { id: 'builder', name: 'Earth Builder', phase: 'Phase 9', status: 'live', blurb: 'LIVE: sketch site polygons on the map (click vertices, live area/perimeter while sketching), influence buffer, and a fully transparent MCDA: 4 real factors (settlement access, population reach within buffer, area capacity, Polsby-Popper compactness) with every raw value, normalization formula and user weight shown; S = Σ(w·s)/Σw. Saved per account, exportable as GeoJSON + Markdown report, every export carries a mandatory professional-engineering-review banner. Honest limits stated in-app: Natural Earth 1:110m resolution, no terrain/hazard/tenure modeling.' },
 { id: 'futures', name: 'Earth Futures', phase: 'Phase 10', status: 'live', blurb: 'LIVE: three documented, low-claim screening models on keyless public data, (1) sea-level exposure: real Copernicus DEM GLO-30 30 m sampled server-side from keyless AWS COGs, fraction of cells at/below scenario water levels shown as transparent table + histogram; (2) precipitation anomaly: ERA5-Land last full year vs 1991-2020 climatology with z-score (Open-Meteo, keyless); (3) population extrapolation: World Bank data to 2050 with trailing-CAGR scenarios ±0.5pp. Every run displays inputs, method, assumptions, uncertainty and an exclusion list, and every export carries the professional-review disclaimer. Not forecasts, not flood maps, not drought declarations, stated in-app.' },
 { id: 'network', name: 'Earth Network', phase: 'Phase 11', status: 'live', blurb: 'LIVE (v1): moderated community layer, activity feed (auto-refresh 30 s polling; live socket.io presence honestly deferred to the production mini-service on port 3003), public project shelf with owner-controlled publish/unpublish from your workspace projects, per-project public detail pages (aggregate site stats only, geometry/weights/notes stay private), and an original challenges board (6 challenges, all runnable on live platform data, self-reported completions labeled honestly). v1 moderation = community rules + labels; full moderation suite is a later phase, stated in-app.' },
 { id: 'watch', name: 'Earth Watch', phase: 'v1.1, owner-directed', status: 'live', blurb: 'LIVE: real-time planet monitoring, earthquakes (USGS M2.5+/24h on a live map), volcanoes + cyclones + floods + wildfires + drought (GDACS), known exploited vulnerabilities (CISA KEV), rain radar (RainViewer frames overlaid on the map) + precipitation now/next-24h (Open-Meteo), and geo news (ReliefWeb/GDELT, shown verbatim and honestly). Plus the V3 Phase 9 alert rules engine: per-user rules with thresholds and watch areas, hourly evaluation, one deduplicated verbatim push per rule hit, full trigger history. Honest notes in-app: eruptions cannot be reliably predicted; free live geo-tagged attack maps do not exist: KEV is the authoritative free feed.' },
 { id: 'library', name: 'Earth Library', phase: 'v1.1, owner-directed', status: 'live', blurb: 'LIVE: open-access article reading room for students, searches millions of scholarly works via Crossref + DOAJ + OpenAlex (keyless), unified results with authors/year/venue/citations/abstract, one-click open of OA full texts, APA + BibTeX citation copy, and topic collections (Volcanoes, Hazards, Climate, GIS, Remote Sensing, Water, Urban, Education). OpenAlex shared-IP budget resets at midnight UTC, partial results are flagged honestly with an amber banner while it recovers.' },
 { id: 'geonews', name: 'Geo News', phase: 'v2 Phase 3', status: 'live', blurb: 'LIVE: place-focused news desk: search any place, filter by hazard tags, and a media-frequency summary of coverage per story. Runs on the same live GDELT and ReliefWeb pipelines the Watch department and the hourly refresh loop use.' },
 { id: 'gislab', name: 'GIS LAB', phase: 'v2 Phase 5 + V3 Phase 11', status: 'live', blurb: 'LIVE: algorithm playground with 14 Turf.js operations chained from input A through optional B, 20 syllabus labs with honest expected outcomes, and database-stored dataset upload (CSV/GeoJSON, server-side validated) that hands uploaded layers straight into the chain.' },
 { id: 'thesis', name: 'Thesis hub', phase: 'v2 Phase 6', status: 'live', blurb: 'LIVE: research hub with real OpenAlex and Crossref citation search, structured notebook, and DOCX export of the thesis body with citations intact.' },
 { id: 'notes', name: 'Notes diary', phase: 'v2 Phase 7', status: 'live', blurb: 'LIVE: field diary on ruled paper with signed-in autosave and DOCX / XLSX / PDF exports.' },
 { id: 'testinglab', name: 'Testing Lab', phase: 'v2 Phase 8', status: 'live', blurb: 'LIVE: 18 verified geospatial calculators in 7 groups (distance, area, coordinate systems, terrain, solar, demography, projections) with a Markdown report generator.' },
 { id: 'solutions', name: "Let's Solve It", phase: 'v2 Phase 4 + V3 Phase 8', status: 'live', blurb: 'LIVE: 40 industry dossiers, each grounded with live place context, then 50 ranked issues whose figures must come from that context or be labeled qualitative; transparent MCDA factor tables and public shareable dossier links via the V3 share layer.' },
 { id: 'integrations', name: 'Integrations: Key Vault', phase: 'v1.4', status: 'live', blurb: 'LIVE: admin Key Vault over the 45-service catalog: paste keys, live-test each one, resolution order build env first then vault row, so pasting a key upgrades the matching feature at runtime with no redeploy.' },
]

interface Health {
 status: string
 db: string
 engine?: string
 postgis?: string
 aiProvider?: string
 keys?: Record<string, boolean>
}

interface FeedCheck {
 feed: string
 ok: boolean
 status: number
 latencyMs: number
 error?: string
}

interface PulseRow {
 ranAt: string
 trigger: string
 okCount: number
 totalCount: number
 durationMs: number
 results: FeedCheck[]
}

interface PulseData {
 pulses: PulseRow[]
 cronEnabled: boolean
 schedule: string
 error?: string
}

export function CoverageView() {
 const [health, setHealth] = useState<Health | null>(null)
 const [pulse, setPulse] = useState<PulseData | null>(null)
 const [pulseBusy, setPulseBusy] = useState(false)
 const [pulseMsg, setPulseMsg] = useState<string | null>(null)
 const { data: session } = useSession()
 const isAdmin = session?.user?.role === 'admin'

 // uptime trend: okCount/totalCount for the last stored runs, oldest to newest.
 // The endpoint keeps its own row cap, so the honest count fetched is what renders.
 const trend = useMemo(() => {
 const rows = (pulse?.pulses ?? []).slice(0, 15)
 return [...rows].reverse().map((p) => ({
 ranAt: p.ranAt,
 ok: p.okCount === p.totalCount,
 ratio: p.totalCount > 0 ? p.okCount / p.totalCount : 0,
 okCount: p.okCount,
 totalCount: p.totalCount,
 }))
 }, [pulse])
 const fullyGreen = trend.filter((t) => t.ok).length

 const loadPulse = useCallback(() => {
 fetch('/api/cron/pulse?mode=latest')
 .then((r) => r.json())
 .then(setPulse)
 .catch(() => setPulse({ pulses: [], cronEnabled: false, schedule: '', error: 'pulse read failed' }))
 }, [])

 useEffect(() => {
 fetch('/api/health')
 .then((r) => r.json())
 .then(setHealth)
 .catch(() => setHealth({ status: 'error', db: 'down' }))
 loadPulse()
 }, [loadPulse])

 async function runPulseNow() {
 setPulseBusy(true)
 setPulseMsg(null)
 try {
 const res = await fetch('/api/cron/pulse', { method: 'POST' })
 const d = (await res.json()) as { okCount?: number; totalCount?: number; error?: string; durationMs?: number }
 if (!res.ok) throw new Error(d.error ?? `HTTP ${res.status}`)
 setPulseMsg(`Pulse complete: ${d.okCount}/${d.totalCount} feeds healthy in ${Math.round((d.durationMs ?? 0) / 100) / 10}s`)
 loadPulse()
 } catch (e) {
 setPulseMsg(e instanceof Error ? e.message : 'Pulse failed')
 } finally {
 setPulseBusy(false)
 }
 }

 return (
 <div className="flex-1 min-h-0 overflow-y-auto scroll-slim p-4">
 <div className="max-w-5xl mx-auto space-y-6">
 <div>
 <h2 className="text-xl font-semibold">Build status, honest coverage panel</h2>
 <p className="text-sm text-muted-foreground mt-1">
 Nothing here is faked. Each department is marked exactly as built, in progress, or planned.
 Owner-directed continuous build, deployed to production.
 </p>
 </div>

 {/* V2 BUILD PLAN */}
 <Card>
 <CardHeader className="pb-1">
 <CardTitle className="text-sm flex items-center gap-2">
 <ListChecks className="h-4 w-4" /> v2.0 build plan (approved 2026-11-22): phases 0-12
 </CardTitle>
 </CardHeader>
 <CardContent className="space-y-1 text-xs">
 <p className="text-muted-foreground">Audited before starting: the loop reads the phase ledger (agent-ctx/v2-phase-ledger.md) each run, finishes any partial phase, then advances. No phase is marked done without browser verification.</p>
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 mt-2">
 <span><span className="text-emerald-600 font-medium">DONE</span> Phase 0: de-AI pass (767 em dashes purged + permanent lint guard, Earth Commons globe favicon, Fraunces/Source Sans 3/JetBrains Mono, centered MuhammadWhiz footer)</span>
 <span><span className="text-emerald-600 font-medium">DONE</span> Phase 1: Place Intel on every map click: live source composition (10 sources in 2026-12: OSM census + UK street-crime census joined after the phase shipped), PDF Place Brief export</span>
 <span><span className="text-emerald-600 font-medium">DONE</span> Phase 2: MAPY: 2D map + 3D globe side by side, 7 one-click presets, camera sync</span>
 <span><span className="text-emerald-600 font-medium">DONE</span> Phase 3: Geo News: place search, hazard tags, media-frequency summary</span>
 <span><span className="text-emerald-600 font-medium">DONE</span> Phase 4: Let's Solve It: real grounded context + 50 ranked issues</span>
 <span><span className="text-emerald-600 font-medium">DONE</span> Phase 5: GIS LAB: 14 turf ops, 20 syllabus labs, upload + chain</span>
 <span><span className="text-emerald-600 font-medium">DONE</span> Phase 6: Thesis hub: real OpenAlex/Crossref citations, DOCX export</span>
 <span><span className="text-emerald-600 font-medium">DONE</span> Phase 7: Notes diary: ruled paper, DOCX/XLSX/PDF exports</span>
 <span><span className="text-emerald-600 font-medium">DONE</span> Phase 8: Testing Lab: 18 verified calculators, report generator</span>
 <span><span className="text-emerald-600 font-medium">DONE</span> Phase 9: Time Machine smoothness: pre-buffer + crossfade, buffer-aware playback</span>
 <span><span className="text-emerald-600 font-medium">DONE</span> Phase 10: first-visit tour + per-department how-to cards</span>
 <span><span className="text-emerald-600 font-medium">DONE</span> Phase 11: alert digest bell, add-any-layer (XYZ/WMS/TileJSON), print studio, geoman draw, 3D fly-through tours. Web push + team roles followed in V3 phases 9 and 10</span>
 <span><span className="text-emerald-600 font-medium">DONE</span> Phase 12: GIS Curriculum Map + 12-week syllabus (Markdown + print PDF)</span>
 <span><span className="text-emerald-600 font-medium">UPGRADED</span> Globe stack: keyless Esri World Imagery + keyless ArcGIS global elevation terrain + imagery switcher + day/night toggle. Software-GPU devices get an honest notice instead of a black ball; hardware browsers render the full globe.</span>
 <span><span className="text-emerald-600 font-medium">DONE</span> Deploy: Vercel CLI deploys are live (earth-commons-ruby.vercel.app), favicon.ico + sitemap + robots + JSON-LD shipped for search indexing.</span>
 </div>
 </CardContent>
 </Card>

 {/* INFRA */}
 <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
 <Card>
 <CardHeader className="pb-1">
 <CardTitle className="text-sm flex items-center gap-2">
 <Database className="h-4 w-4" /> Database
 </CardTitle>
 </CardHeader>
 <CardContent>
 {health ? (
 <div className="text-sm space-y-1">
 <Badge variant={health.db === 'up' ? 'default' : 'destructive'} className="gap-1">
 {health.db === 'up' ? <CheckCircle2 className="h-3 w-3" /> : <CircleDashed className="h-3 w-3" />}
 {health.db === 'up'
 ? health.engine?.startsWith('sqlite')
 ? 'SQLite sandbox: UP'
 : 'Supabase Postgres 17: UP'
 : 'down'}
 </Badge>
 {health.postgis && (
 <p className="text-xs text-muted-foreground font-mono">{health.postgis}</p>
 )}
 {health.engine?.startsWith('sqlite') && (
 <p className="text-[11px] text-muted-foreground">
 Portable SQLite per build plan §2, sandbox only. Production runs Supabase Postgres 17
 + PostGIS 3.3.7; schema changes ship as idempotent runtime DDL guards
 (src/lib/db-bootstrap.ts) so new tables self-create on first request.
 </p>
 )}
 </div>
 ) : (
 <Loader2 className="h-4 w-4 animate-spin" />
 )}
 </CardContent>
 </Card>
 <Card>
 <CardHeader className="pb-1">
 <CardTitle className="text-sm flex items-center gap-2">
 <Cpu className="h-4 w-4" /> AI provider
 </CardTitle>
 </CardHeader>
 <CardContent>
 <p className="text-sm">
 {health?.aiProvider ?? 'local sandbox fallback'} <span className="text-muted-foreground">: fallback chain: AxForge, OpenRouter, Gemini (production)</span>
 </p>
 </CardContent>
 </Card>
 <Card>
 <CardHeader className="pb-1">
 <CardTitle className="text-sm flex items-center gap-2">
 <KeyRound className="h-4 w-4" /> Data services
 </CardTitle>
 </CardHeader>
 <CardContent>
 <ul className="text-xs text-muted-foreground space-y-0.5">
 <li>OSM raster + Nominatim: live (keyless)</li>
 <li>NASA GIBS + FIRMS: live (MAP_KEY set)</li>
 <li>Natural Earth: live (bundled)</li>
 <li>GeoNames: LIVE (owner enabled web services 2026-11-21)</li>
 <li>USGS / GDACS / CISA-KEV / Open-Meteo / RainViewer / Crossref / DOAJ: live (keyless)</li>
 <li>Basemaps keyed: MapTiler / Stadia / Geoapify / TomTom / Esri / Mapillary / Cesium ion, resolving from env + Key Vault</li>
 <li>Weather ×7, news ×3, AI (AxForge / xAI / Cohere / Tavily / Exa / Jina), OTX, OpenCelliD, Foursquare, GFW: keys live, test each in Integrations</li>
 <li>Key Vault: admin panel live, paste + live-test keys in-app (Integrations tab)</li>
 </ul>
 <p className="text-[11px] text-muted-foreground mt-2">
 OSM raster, NASA GIBS, Nominatim and Natural Earth work with zero keys.
 </p>
 </CardContent>
 </Card>
 <Card>
 <CardHeader className="pb-1">
 <CardTitle className="text-sm flex items-center gap-2">
 <Rocket className="h-4 w-4" /> Deployment
 </CardTitle>
 </CardHeader>
 <CardContent>
 <Badge variant="default" className="gap-1">
 <CheckCircle2 className="h-3 w-3" /> LIVE, https://earth-commons-ruby.vercel.app
 </Badge>
 <p className="text-[11px] text-muted-foreground mt-1.5">
 V3 phases 7-12 deployed via CLI as of 2026-11-25 (latest: earth-commons-gubfey51v).
 NEXTAUTH_URL pinned to the production domain.
 Auto-deploy-on-push needs a one-click Vercel GitHub App connection (owner action);
 until then deploys run via CLI. Optional keys upgrade features automatically, paste
 in Integrations, no redeploy needed.
 </p>
 </CardContent>
 </Card>
 </div>

 {/* SYSTEM PULSE, daily cron */}
 <Card>
 <CardHeader className="pb-2">
 <CardTitle className="text-sm flex items-center gap-2">
 <Activity className="h-4 w-4 text-red-500" /> System pulse: feed health checks (hourly refresh loop + daily platform cron)
 <span className="ml-auto flex items-center gap-2">
 {pulseBusy ? (
 <Badge variant="secondary" className="gap-1">
 <Loader2 className="h-3 w-3 animate-spin" /> running…
 </Badge>
 ) : pulse?.cronEnabled ? (
 <Badge variant="default" className="gap-1">
 <CheckCircle2 className="h-3 w-3" /> Cron enabled, {pulse.schedule}
 </Badge>
 ) : (
 <Badge variant="outline" className="gap-1">
 <CircleDashed className="h-3 w-3" /> cron secret not set on this deployment
 </Badge>
 )}
 {isAdmin && (
 <Button size="sm" variant="outline" onClick={runPulseNow} disabled={pulseBusy}>
 Run pulse now
 </Button>
 )}
 </span>
 </CardTitle>
 </CardHeader>
 <CardContent className="space-y-3">
 {pulseMsg && <p className="text-xs text-primary">{pulseMsg}</p>}
 {pulse?.error && <p className="text-xs text-amber-600">{pulse.error}</p>}
 {pulse && pulse.pulses.length > 0 ? (
 <div>
 <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground mb-2">
 <span>
 Last run: <span className="text-foreground">{new Date(pulse.pulses[0].ranAt).toLocaleString()}</span>
 </span>
 <span>
 via <span className="text-foreground">{pulse.pulses[0].trigger === 'cron' ? 'scheduled cron' : 'manual run'}</span>
 </span>
 <span className="flex items-center gap-1">
 <Badge variant={pulse.pulses[0].okCount === pulse.pulses[0].totalCount ? 'default' : 'destructive'} className="gap-1">
 {pulse.pulses[0].okCount === pulse.pulses[0].totalCount ? (
 <CheckCircle2 className="h-3 w-3" />
 ) : (
 <XCircle className="h-3 w-3" />
 )}
 {pulse.pulses[0].okCount}/{pulse.pulses[0].totalCount} feeds healthy
 </Badge>
 </span>
 </div>
 {trend.length > 0 && (
 <div className="mb-2">
 <div className="flex items-baseline justify-between gap-2">
 <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Uptime trend</p>
 <p className="text-[10px] text-muted-foreground">okCount/totalCount per run, oldest to newest</p>
 </div>
 <svg
 viewBox={`0 0 ${trend.length * 14} 32`}
 className="h-8 w-full"
 preserveAspectRatio="none"
 aria-hidden="true"
 >
 {trend.map((t, i) => (
 <rect
 key={t.ranAt}
 x={i * 14 + 1}
 y={32 - Math.max(1, t.ratio * 30)}
 width={12}
 height={Math.max(1, t.ratio * 30)}
 fill={t.ok ? '#059669' : '#d97706'}
 opacity={0.85}
 >
 <title>{`${new Date(t.ranAt).toLocaleString()}: ${t.okCount}/${t.totalCount} feeds healthy`}</title>
 </rect>
 ))}
 </svg>
 <p className="sr-only">
 {`Uptime trend, last ${trend.length} pulses, ${fullyGreen} of ${trend.length} fully green`}
 </p>
 <p className="mt-1 text-[10px] text-muted-foreground">
 {fullyGreen} of {trend.length} runs fully green · showing the {trend.length} run(s) the pulse store returned (capped at 15)
 </p>
 </div>
 )}
 <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
 {pulse.pulses[0].results.map((c) => (
 <div key={c.feed} className="flex items-center justify-between rounded-md border px-2 py-1 text-xs">
 <span className="truncate mr-2">{c.feed}</span>
 <span className="flex items-center gap-1.5 shrink-0">
 <span className="text-[10px] text-muted-foreground font-mono">{c.latencyMs}ms</span>
 {c.ok ? (
 <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-label="healthy" />
 ) : (
 <span title={c.error ?? 'failed'} className="inline-flex items-center gap-1">
 <XCircle className="h-3.5 w-3.5 text-red-600" aria-label="failing" />
 </span>
 )}
 </span>
 </div>
 ))}
 </div>
 {pulse.pulses.length > 1 && (
 <p className="text-[11px] text-muted-foreground mt-2">
 History: {pulse.pulses.length} runs kept (newest first). Failing feeds record their
 upstream error verbatim, the pulse exists to surface silent breakage, never to hide it.
 </p>
 )}
 </div>
 ) : (
 <p className="text-xs text-muted-foreground">
 No pulse recorded yet. The daily platform cron (05:20 UTC) and the hourly refresh loop
 write runs automatically;
 {isAdmin ? ' or trigger one now with the button above.' : ' admins can also trigger one manually.'}
 </p>
 )}
 </CardContent>
 </Card>

 {/* SHARE MODERATION (V3 Phase 8, admin only) */}
 {isAdmin && <ShareModeration />}

 {/* PRIVACY ANALYTICS (V3 Phase 12, admin only) */}
 {isAdmin && <AnalyticsAdmin />}

 {/* LICENSE AND DONOR INTEREST (V3 Phase 12, admin only) */}
 {isAdmin && <InterestAdmin />}

 {/* DEPARTMENTS */}
 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
 {DEPARTMENTS.map((d) => (
 <Card key={d.id}>
 <CardHeader className="pb-1">
 <CardTitle className="text-sm flex items-center justify-between">
 <span>{d.name}</span>
 <Badge
 variant={d.status === 'live' ? 'default' : d.status === 'next' ? 'secondary' : 'outline'}
 >
 {d.status === 'live' ? 'LIVE' : d.status === 'next' ? 'NEXT' : 'PLANNED'}
 </Badge>
 </CardTitle>
 </CardHeader>
 <CardContent>
 <p className="text-xs text-muted-foreground">{d.blurb}</p>
 <p className="text-[11px] text-muted-foreground mt-1 font-mono">{d.phase}</p>
 </CardContent>
 </Card>
 ))}
 </div>

 {/* COMPETITOR COMPARISON (Phase 6) */}
 <CompetitorBoard />
 </div>
 </div>
 )
}

const COMPETITOR_CATEGORIES = ['All', 'GIS suite', 'Map viewer', 'EO platform', 'Dashboards', 'Education', 'Community map'] as const

interface ShareModerationRow {
  id: string
  token: string
  kind: string
  title: string
  approved: boolean
  createdAt: string
  owner: string
}

interface ShareModerationData {
  items: ShareModerationRow[]
  counts: { total: number; approved: number; pending: number }
}

const KIND_SHORT: Record<string, string> = {
  solutions_dossier: 'Dossier',
  builder_screening: 'Screening',
  place_brief: 'Brief',
  atlas_view: 'Atlas view',
  certificate: 'Certificate',
}

/**
 * Gallery moderation board (V3 Phase 8, admin only): every shared artifact
 * with its honest state, approve/deny toggle per row. Approval only controls
 * /gallery listing; the /s/{token} URL keeps working either way and owners
 * can revoke from their workspace regardless.
 */
function ShareModeration() {
  const qc = useQueryClient()
  const modQ = useQuery({
    queryKey: ['admin-share-moderation'],
    queryFn: () => fetch('/api/admin/share?state=all').then((r) => r.json() as Promise<ShareModerationData>),
  })
  const [busyId, setBusyId] = useState<string | null>(null)

  const toggle = async (row: ShareModerationRow, approved: boolean) => {
    setBusyId(row.id)
    try {
      const r = await fetch('/api/admin/share', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: row.id, approved }),
      })
      const data = (await r.json().catch(() => null)) as { error?: string } | null
      if (!r.ok) throw new Error(data?.error ?? `HTTP ${r.status}`)
      toast({ title: approved ? 'Approved for the gallery' : 'Removed from the gallery', description: row.title })
      await qc.invalidateQueries({ queryKey: ['admin-share-moderation'] })
    } catch (e) {
      toast({ title: 'Moderation failed', description: e instanceof Error ? e.message : 'Unknown error', variant: 'destructive' })
    } finally {
      setBusyId(null)
    }
  }

  const items = modQ.data?.items ?? []
  const counts = modQ.data?.counts

  return (
    <Card>
      <CardHeader className="pb-1">
        <CardTitle className="text-sm flex items-center gap-2">
          <Link2 className="h-4 w-4 text-primary" /> Share moderation: public gallery
        </CardTitle>
        <CardDescription className="text-xs">
          Approving lists an artifact in /gallery for everyone; denying keeps its snapshot URL working but out of the
          gallery. Owners always see the true state on their links and can revoke at any time.
          {counts ? (
            <span className="ml-1 font-medium text-foreground">
              {counts.total} shared, {counts.approved} in gallery, {counts.pending} awaiting review.
            </span>
          ) : null}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {modQ.isLoading ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
            <Loader2 className="h-3 w-3 animate-spin" /> loading share artifacts
          </div>
        ) : items.length === 0 ? (
          <p className="text-xs text-muted-foreground py-2">
            Nothing shared yet. When users press Share public link on certificates, views, screenings, briefs or
            dossiers, the artifacts appear here for review.
          </p>
        ) : (
          <ScrollArea className="max-h-72">
            <div className="space-y-2 pr-2">
              {items.map((row) => (
                <div key={row.id} className="flex items-center gap-2 rounded-lg border p-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{row.title}</p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      <span className="font-mono">/s/{row.token}</span> &middot; {KIND_SHORT[row.kind] ?? row.kind} &middot; by {row.owner} &middot;{' '}
                      {new Date(row.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </p>
                  </div>
                  <Badge variant={row.approved ? 'default' : 'outline'} className="shrink-0 text-[10px]">
                    {row.approved ? 'In gallery' : 'Not listed'}
                  </Badge>
                  {row.approved ? (
                    <Button size="sm" variant="outline" className="h-7 text-xs shrink-0" disabled={busyId === row.id} onClick={() => void toggle(row, false)}>
                      Remove from gallery
                    </Button>
                  ) : (
                    <Button size="sm" variant="default" className="h-7 text-xs shrink-0" disabled={busyId === row.id} onClick={() => void toggle(row, true)}>
                      Approve
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </ScrollArea>
        )}
      </CardContent>
    </Card>
  )
}

function CompetitorBoard() {
 const [cat, setCat] = useState<(typeof COMPETITOR_CATEGORIES)[number]>('All')
 const filtered: CompetitorEntry[] = useMemo(
 () => (cat === 'All' ? COMPETITORS : COMPETITORS.filter((c) => c.category === cat)),
 [cat],
 )

 async function exportMarkdown() {
 const ok = await copyText(competitorsMarkdown())
 toast({
 title: ok ? 'Comparison copied as Markdown' : 'Clipboard blocked by the browser',
 description: ok
 ? `${COMPETITORS.length} products + honest gaps, paste it anywhere.`
 : 'Headless and locked-down browsers block clipboard writes; the on-screen board is the same content.',
 })
 }

 return (
 <Card>
 <CardHeader className="pb-1">
 <CardTitle className="text-sm flex items-center gap-2">
 <Swords className="h-4 w-4 text-primary" /> Competitor comparison: 20 products, honestly assessed
 </CardTitle>
 <CardDescription className="text-xs">
 What each rival genuinely does better than us, what we do better than them, why users pay
 them and why companies buy them. Every product is real and publicly documented; no straw men.
 </CardDescription>
 </CardHeader>
 <CardContent className="space-y-3">
 <div className="flex flex-wrap items-center gap-1.5">
 {COMPETITOR_CATEGORIES.map((c) => (
 <Button
 key={c}
 size="sm"
 variant={cat === c ? 'default' : 'outline'}
 className="h-7 text-xs"
 onClick={() => setCat(c)}
 >
 {c}
 </Button>
 ))}
 <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5 ml-auto" onClick={() => void exportMarkdown()}>
 <Download className="h-3 w-3" /> Copy as Markdown
 </Button>
 </div>

 <ScrollArea className="max-h-[540px]">
 <div className="space-y-2.5 pr-2">
 {filtered.map((c) => (
 <div key={c.id} className="rounded-lg border p-3 space-y-2">
 <div className="flex flex-wrap items-center gap-2">
 <p className="text-sm font-medium">{c.name}</p>
 <Badge variant="outline" className="text-[10px]">{c.category}</Badge>
 <Badge variant="secondary" className="text-[10px]">{c.priceModel}</Badge>
 </div>
 <p className="text-xs text-muted-foreground">{c.whatItIs}</p>
 <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
 <div className="rounded-md border border-amber-600/30 bg-amber-500/5 p-2">
 <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">They beat us</p>
 <p className="text-xs mt-1">{c.theyWin}</p>
 </div>
 <div className="rounded-md border border-emerald-600/30 bg-emerald-500/5 p-2">
 <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">We beat them</p>
 <p className="text-xs mt-1">{c.weWin}</p>
 </div>
 </div>
 <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
 <p><span className="font-semibold">Why users pay: </span><span className="text-muted-foreground">{c.whyUsersPay}</span></p>
 <p><span className="font-semibold">Why companies buy: </span><span className="text-muted-foreground">{c.whyCompaniesBuy}</span></p>
 </div>
 </div>
 ))}
 </div>
 </ScrollArea>

 <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 space-y-2">
 <p className="text-xs font-semibold flex items-center gap-1.5">
 <TriangleAlert className="h-3.5 w-3.5 text-destructive" /> Honest gaps: where we genuinely lag
 </p>
 <ul className="text-xs space-y-1.5 list-disc pl-4">
 {HONEST_GAPS.map((g) => (
 <li key={g.title}>
 <span className="font-medium">{g.title}: </span>
 <span className="text-muted-foreground">{g.detail}</span>
 </li>
 ))}
 </ul>
 </div>
 </CardContent>
 </Card>
 )
}

interface AnalyticsSummary {
  windowDays: number
  windowTotal: number
  allTimeTotal: number
  perDay: { day: string; views: number }[]
  topPaths: { path: string; views: number }[]
  privacyNote: string
}

/**
 * Privacy-first analytics (V3 Phase 12, admin only): aggregate page counts
 * from the self-hosted beacon. No cookies, no IPs, no sessions exist in the
 * storage, so the numbers are honest but never traceable to a person.
 */
function AnalyticsAdmin() {
  const aQ = useQuery({
    queryKey: ['admin-analytics'],
    queryFn: () => fetch('/api/analytics/summary').then((r) => r.json() as Promise<AnalyticsSummary & { error?: string }>),
  })
  const maxDay = Math.max(1, ...(aQ.data?.perDay ?? []).map((d) => d.views))

  return (
    <Card>
      <CardHeader className="pb-1">
        <CardTitle className="text-sm flex items-center gap-2">
          <Activity className="h-4 w-4 text-primary" /> Privacy analytics: page views
        </CardTitle>
        <CardDescription className="text-xs">
          Self-hosted, aggregate counts only. No cookies, no IP addresses, no user agents, no sessions, no referrer
          strings. The beacon skips entirely when the browser sends Do Not Track or Global Privacy Control, so totals
          are honest undercounts of human visits, never inflated by trackers.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {aQ.isLoading ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
            <Loader2 className="h-3 w-3 animate-spin" /> loading analytics
          </div>
        ) : aQ.data?.error ? (
          <p className="text-xs text-destructive py-2">{aQ.data.error}</p>
        ) : aQ.data ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-4 text-sm">
              <span>
                <span className="font-semibold">{aQ.data.windowTotal.toLocaleString('en-US')}</span>{' '}
                <span className="text-muted-foreground text-xs">views in the last {aQ.data.windowDays} days</span>
              </span>
              <span>
                <span className="font-semibold">{aQ.data.allTimeTotal.toLocaleString('en-US')}</span>{' '}
                <span className="text-muted-foreground text-xs">all time</span>
              </span>
            </div>
            <div className="flex items-end gap-[3px] h-16" aria-hidden="true">
              {aQ.data.perDay.map((d) => (
                <div
                  key={d.day}
                  className="flex-1 min-w-[3px] rounded-t bg-primary/70"
                  style={{ height: `${Math.max(4, Math.round((d.views / maxDay) * 100))}%` }}
                  title={`${d.day}: ${d.views} views`}
                />
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {aQ.data.topPaths.map((p) => (
                <div key={p.path} className="flex items-center justify-between gap-2 rounded border px-2 py-1.5">
                  <span className="font-mono text-xs truncate">{p.path}</span>
                  <Badge variant="secondary" className="text-[10px] shrink-0">{p.views.toLocaleString('en-US')} views</Badge>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}

interface InterestRow {
  id: string
  name: string
  email: string
  org: string | null
  kind: string
  message: string | null
  createdAt: string
}

/**
 * License and donor interest (V3 Phase 12, admin only): genuine follow-up
 * requests recorded by the honest pricing and donor pages. No payment
 * processor is wired anywhere on the site, so this inbox IS the pipeline.
 */
function InterestAdmin() {
  const iQ = useQuery({
    queryKey: ['admin-interest'],
    queryFn: () => fetch('/api/pricing/interest').then((r) => r.json() as Promise<{ items?: InterestRow[]; error?: string }>),
  })
  const items = iQ.data?.items ?? []

  return (
    <Card>
      <CardHeader className="pb-1">
        <CardTitle className="text-sm flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-primary" /> License and donor interest inbox
        </CardTitle>
        <CardDescription className="text-xs">
          Real requests submitted on /pricing and /donor. Payments are not automated yet (both pages say so verbatim);
          these rows are the honest follow-up queue, newest first.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {iQ.isLoading ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
            <Loader2 className="h-3 w-3 animate-spin" /> loading interest inbox
          </div>
        ) : iQ.data?.error ? (
          <p className="text-xs text-destructive py-2">{iQ.data.error}</p>
        ) : items.length === 0 ? (
          <p className="text-xs text-muted-foreground py-2">
            No requests yet. When a school or supporter submits the form, the row lands here.
          </p>
        ) : (
          <ScrollArea className="max-h-64">
            <div className="space-y-2 pr-2">
              {items.map((row) => (
                <div key={row.id} className="rounded-lg border p-2.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant={row.kind === 'classroom' ? 'default' : row.kind === 'donor' ? 'secondary' : 'outline'} className="text-[10px]">
                      {row.kind}
                    </Badge>
                    <span className="text-sm font-medium">{row.name}</span>
                    <span className="text-xs text-muted-foreground">{row.email}</span>
                    {row.org ? <span className="text-xs text-muted-foreground">at {row.org}</span> : null}
                    <span className="text-[10px] text-muted-foreground ml-auto">
                      {new Date(row.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  {row.message ? <p className="text-xs text-muted-foreground mt-1.5 whitespace-pre-wrap break-words">{row.message}</p> : null}
                </div>
              ))}
            </div>
          </ScrollArea>
        )}
      </CardContent>
    </Card>
  )
}
