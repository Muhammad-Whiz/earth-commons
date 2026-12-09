import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { db } from '@/lib/db'
import { ensureShareTables } from '@/lib/db-bootstrap'
import { parseSummary, isShareKind, SHARE_KIND_META, type ShareKind } from '@/lib/share'

export const dynamic = 'force-dynamic'

const SITE_URL = 'https://earth-commons-ruby.vercel.app'
const TOKEN_RE = /^[A-HJ-NP-Z2-9]{12}$/

interface Summary {
  [k: string]: unknown
}

async function loadArtifact(token: string) {
  if (!TOKEN_RE.test(token)) return null
  try {
    await ensureShareTables()
  } catch {
    return null
  }
  const row = await db.shareArtifact.findUnique({
    where: { token },
    select: { token: true, kind: true, title: true, summary: true, approved: true, createdAt: true, user: { select: { name: true, email: true } } },
  })
  return row
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>
}): Promise<Metadata> {
  const { token } = await params
  const row = await loadArtifact(token)
  if (!row || !isShareKind(row.kind)) {
    return { title: 'Shared artifact not found' }
  }
  const meta = SHARE_KIND_META[row.kind]
  const s = parseSummary<Summary>(row.summary) ?? {}
  const where = typeof s.sharedBy === 'string' && s.sharedBy ? ` shared by ${s.sharedBy}` : ''
  const description = `${meta.description}${where} Snapshot on EARTH COMMONS, the free web GIS for geography education.`

  return {
    title: row.title,
    description,
    alternates: { canonical: `${SITE_URL}/s/${row.token}` },
    openGraph: {
      type: 'article',
      url: `${SITE_URL}/s/${row.token}`,
      siteName: 'EARTH COMMONS',
      title: row.title,
      description,
      images: [{ url: `${SITE_URL}/s/${row.token}/og`, width: 1200, height: 630, alt: row.title }],
    },
    twitter: {
      card: 'summary_large_image',
      title: row.title,
      description,
      images: [`${SITE_URL}/s/${row.token}/og`],
    },
  }
}

function fmtDate(iso: unknown): string {
  if (typeof iso !== 'string') return 'unknown date'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? 'unknown date' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' && v.length > 0 ? v : fallback
}

function num(v: unknown): number | null {
  // null and undefined must stay null: Number(null) === 0 in JavaScript, so
  // without this guard every nullable snapshot field (census totals, marine
  // wave, archive pixel NDVI, elevation) rendered a fake "0" on the public
  // page where the truth was "source unavailable" (caught 2026-12-10 on the
  // indoor share row: "0 mapped" for a stored null).
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

/* ---------- per-kind renderers (server components, plain JSX) ---------- */

function CertCard({ s }: { s: Summary }) {
  const verifyUrl = `/api/academy/certificates/verify?code=${encodeURIComponent(str(s.code))}`
  return (
    <div className="rounded-xl border-2 border-emerald-600/60 bg-card p-6 sm:p-8">
      <p className="text-[11px] uppercase tracking-widest text-emerald-700 dark:text-emerald-400">Certificate of completion</p>
      <h2 className="mt-2 font-display text-2xl sm:text-3xl">{str(s.courseTitle, 'Course')}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        awarded to <span className="font-medium text-foreground">{str(s.holder, 'EARTH COMMONS student')}</span>
      </p>
      <dl className="mt-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div><dt className="text-muted-foreground text-xs">Lessons</dt><dd className="font-mono">{num(s.lessonsDone) ?? '-'} / {num(s.lessonsTotal) ?? '-'}</dd></div>
        <div><dt className="text-muted-foreground text-xs">Quiz points</dt><dd className="font-mono">{num(s.quizScore) ?? '-'} / {num(s.quizTotal) ?? '-'}</dd></div>
        <div><dt className="text-muted-foreground text-xs">Issued</dt><dd>{fmtDate(s.issuedAt)}</dd></div>
        <div><dt className="text-muted-foreground text-xs">Code</dt><dd className="font-mono">{str(s.code, 'EC-XXXXXXXX')}</dd></div>
      </dl>
      <p className="mt-4 text-xs text-muted-foreground">
        This credential is honest by construction: the platform re-reads lesson progress and quiz scores from its own records before issuing any certificate, and the public verification endpoint answers from the live registry.
      </p>
      <a
        href={verifyUrl}
        target="_blank"
        rel="noreferrer"
        className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-emerald-700 underline underline-offset-2 hover:text-emerald-600 dark:text-emerald-400"
      >
        Verify against the live registry
      </a>
    </div>
  )
}

function AtlasCard({ s }: { s: Summary }) {
  const lat = num(s.lat)
  const lng = num(s.lng)
  const zoom = num(s.zoom)
  return (
    <div className="rounded-xl border bg-card p-6 sm:p-8">
      <p className="text-[11px] uppercase tracking-widest text-muted-foreground">Saved Atlas view</p>
      <h2 className="mt-2 font-display text-2xl sm:text-3xl">{str(s.name, 'Saved view')}</h2>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
        <div><dt className="text-xs text-muted-foreground">Latitude</dt><dd className="font-mono">{lat ?? '-'}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Longitude</dt><dd className="font-mono">{lng ?? '-'}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Zoom level</dt><dd className="font-mono">{zoom ?? '-'}</dd></div>
      </dl>
      {str(s.note) ? (
        <blockquote className="mt-4 border-l-2 border-primary/50 pl-3 text-sm italic text-muted-foreground">{str(s.note)}</blockquote>
      ) : null}
      <p className="mt-4 text-xs text-muted-foreground">
        Coordinates use WGS84 (the same datum as OpenStreetMap and GPS). Open the Atlas in EARTH COMMONS and search these coordinates to stand on the exact spot.
      </p>
    </div>
  )
}

const FACTOR_LABELS: Record<string, string> = {
  settlement_access: 'Settlement access',
  population_reach: 'Population reach',
  area_capacity: 'Area capacity',
  compactness: 'Compactness',
}

function ScreeningCard({ s }: { s: Summary }) {
  const factors = Array.isArray(s.factors) ? (s.factors as Summary[]) : []
  const total = num(s.totalScore)
  const area = num(s.areaKm2)
  const perim = num(s.perimeterKm)
  const buf = num(s.bufferKm)
  const pop = num(s.populationWithinBuffer)
  return (
    <div className="rounded-xl border bg-card p-6 sm:p-8">
      <p className="text-[11px] uppercase tracking-widest text-muted-foreground">Builder site screening (MCDA)</p>
      <h2 className="mt-2 font-display text-2xl sm:text-3xl">{str(s.name, 'Site')}</h2>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div><dt className="text-xs text-muted-foreground">Area</dt><dd className="font-mono">{area != null ? `${area.toLocaleString()} km2` : '-'}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Perimeter</dt><dd className="font-mono">{perim != null ? `${perim.toLocaleString()} km` : '-'}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Buffer</dt><dd className="font-mono">{buf ? `${buf} km` : 'off'}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Pop. in buffer</dt><dd className="font-mono">{pop != null ? pop.toLocaleString() : 'n/a'}</dd></div>
      </dl>
      <table className="mt-5 w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="py-1.5 font-medium">Factor</th>
            <th className="py-1.5 font-medium">Score</th>
            <th className="py-1.5 font-medium">Weight</th>
            <th className="py-1.5 font-medium text-right">Contribution</th>
          </tr>
        </thead>
        <tbody>
          {factors.map((f, i) => (
            <tr key={str(f.key, `f${i}`)} className="border-t">
              <td className="py-1.5">{FACTOR_LABELS[str(f.key)] ?? str(f.key, 'Factor')}</td>
              <td className="py-1.5 font-mono">{num(f.score) != null ? (num(f.score) as number).toFixed(2) : '-'}</td>
              <td className="py-1.5 font-mono">{num(f.weight) ?? '-'}</td>
              <td className="py-1.5 text-right font-mono">{num(f.contribution) != null ? (num(f.contribution) as number).toFixed(1) : '-'}</td>
            </tr>
          ))}
          <tr className="border-t-2 font-medium">
            <td className="py-2" colSpan={3}>Weighted total (0 to 100)</td>
            <td className="py-2 text-right font-mono">{total != null ? total.toFixed(1) : '-'}</td>
          </tr>
        </tbody>
      </table>
      {factors.some((f) => str(f.raw)) ? (
        <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
          {factors.filter((f) => str(f.raw)).map((f, i) => (
            <li key={`ev-${i}`}>
              <span className="font-medium text-foreground/70">{FACTOR_LABELS[str(f.key)] ?? str(f.key, 'Factor')}:</span> {str(f.raw)}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
        Screening support only: rankings come from settlement, population and settlement-area data and are NOT suitability certifications. Verify against on-the-ground surveys, environmental and zoning regulations before any real-world decision.
      </p>
    </div>
  )
}

function BriefCard({ s }: { s: Summary }) {
  const rows: [string, string][] = [
    ['Elevation', num(s.elevationM) != null ? `${num(s.elevationM)} m` : 'n/a'],
    ['Temperature', num(s.weatherTempC) != null ? `${num(s.weatherTempC)} C` : 'n/a'],
    ['Wind', num(s.weatherWindKmh) != null ? `${num(s.weatherWindKmh)} km/h` : 'n/a'],
    ['Precipitation', num(s.weatherPrecipMm) != null ? `${num(s.weatherPrecipMm)} mm` : 'n/a'],
    ['Flood outlook', str(s.floodReturnYears, 'n/a')],
    ['Climate projection', str(s.climateDelta, 'n/a')],
    ['Quakes in radius', num(s.quakeCount) != null ? String(num(s.quakeCount)) : 'n/a'],
    ['GDACS hazards', num(s.gdacsCount) != null ? String(num(s.gdacsCount)) : 'n/a'],
    ['Volcanoes nearby', num(s.volcanoCount) != null ? String(num(s.volcanoCount)) : 'n/a'],
    ['OSM features nearby', num(s.osmFeatureCount) != null ? String(num(s.osmFeatureCount)) : 'n/a'],
    ['UK street crime census', num(s.crimeCensusTotal) != null ? `${num(s.crimeCensusTotal)} crimes${s.crimeCensusMonths ? `, months ${s.crimeCensusMonths}` : ''}` : 'n/a (outside UK or unavailable)'],
    ['Archive pixel probe', str(s.archivePixelDate, '') ? `${str(s.archivePixelSensor, 'unknown sensor')}, ${str(s.archivePixelDate, '')}${num(s.archivePixelNdvi) != null ? `, NDVI ${(num(s.archivePixelNdvi) as number).toFixed(2)}` : ''}` : 'n/a (not probed)'],
    ['Logistics facilities nearby', num(s.logisticsTotal) != null ? `${num(s.logisticsTotal)} mapped (OSM 15 km)${str(s.logisticsCounts, '') ? `: ${str(s.logisticsCounts, '')}` : ''}` : 'n/a (census unavailable)'],
    ['Ops gusts max (3 days)', num(s.logisticsGustsMaxKmh) != null ? `${num(s.logisticsGustsMaxKmh)} km/h` : 'n/a'],
    ['Sea state (marine grid)', num(s.logisticsMarineWaveM) != null ? `wave ${num(s.logisticsMarineWaveM)} m` : 'n/a (inland or unavailable)'],
    ['Indoor mapping facilities nearby', num(s.indoorFacilitiesTotal) != null ? `${num(s.indoorFacilitiesTotal)} mapped (OSM 10 km)${str(s.indoorFacilitiesCounts, '') ? `: ${str(s.indoorFacilitiesCounts, '')}` : ''}` : 'n/a (census unavailable)'],
    ['Indoor detail mapped at point', num(s.indoorDetailTagged) != null ? `${num(s.indoorDetailTagged)} indoor-tagged features within 500 m${num(s.indoorDetailMaxLevels) != null ? `, deepest mapped stack ${num(s.indoorDetailMaxLevels)} levels` : ''}` : 'n/a (probe unavailable)'],
    ['Seismicity base rate (10y, 100 km)', num(s.insQuakesM45) != null ? `${num(s.insQuakesM45)} quakes M4.5+${num(s.insStrongestMag) != null ? `, strongest M${num(s.insStrongestMag)}` : ''} (USGS, not a forecast)` : 'n/a (USGS unavailable)'],
    ['Record daily rain (ERA5 20y)', num(s.insRecordPrecipMm) != null ? `${num(s.insRecordPrecipMm)} mm` : 'n/a (archive unavailable)'],
    ['Record daily gust (ERA5 20y)', num(s.insRecordGustKmh) != null ? `${num(s.insRecordGustKmh)} km/h` : 'n/a (gusts unavailable)'],
    ['Local stories', num(s.newsCount) != null ? String(num(s.newsCount)) : 'n/a'],
  ]
  const errs = Array.isArray(s.sourceErrors) ? (s.sourceErrors as string[]) : []
  return (
    <div className="rounded-xl border bg-card p-6 sm:p-8">
      <p className="text-[11px] uppercase tracking-widest text-muted-foreground">Place Brief snapshot</p>
      <h2 className="mt-2 font-display text-2xl sm:text-3xl">{str(s.placeName, 'Unknown place')}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {num(s.lat)}, {num(s.lon)} &middot; radius {num(s.radiusKm) ?? '-'} km &middot; composed {fmtDate(typeof s.fetchedAt === 'number' ? new Date(s.fetchedAt).toISOString() : undefined)}
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between border-b border-border/60 py-1.5">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="font-mono text-[13px]">{v}</dd>
          </div>
        ))}
      </dl>
      {errs.length > 0 ? (
        <p className="mt-3 text-xs text-muted-foreground">
          Sources that answered nothing at snapshot time (shown verbatim, by design): {errs.join('; ')}
        </p>
      ) : null}
      <p className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
        Screening-grade briefing from open data, not an official warning product: always confirm with your national meteorological or disaster management authority. The live app recomputes every figure on demand; this page freezes the snapshot.
      </p>
    </div>
  )
}

function DossierCard({ s }: { s: Summary }) {
  const status = str(s.status)
  const statusLabel = status === 'live' ? 'SERVED TODAY' : status === 'partial' ? 'PARTIAL, FREE STACK COMPLETES IT' : 'PLANNED'
  const tools = Array.isArray(s.tools) ? (s.tools as { name?: unknown; url?: unknown }[]) : []
  return (
    <div className="rounded-xl border bg-card p-6 sm:p-8">
      <p className="text-[11px] uppercase tracking-widest text-muted-foreground">{str(s.category, 'GIS industry')} dossier</p>
      <h2 className="mt-2 font-display text-2xl sm:text-3xl">{str(s.name, 'Industry')}</h2>
      <p className="mt-2 text-sm text-muted-foreground">{str(s.blurb)}</p>
      <div className="mt-4">
        <span className={`inline-block rounded-full px-3 py-1 text-[11px] font-semibold tracking-wide ${status === 'live' ? 'bg-emerald-600 text-white' : 'bg-amber-500/90 text-amber-950'}`}>
          {statusLabel}
        </span>
        <span className="ml-2 text-sm">{str(s.via)}</span>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">{str(s.note)}</p>
      {tools.length > 0 ? (
        <div className="mt-5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Free and open stack</h3>
          <ul className="mt-2 space-y-1.5 text-sm">
            {tools.map((t, i) => (
              <li key={`tool-${i}`}>
                <a href={str(t.url, '#')} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-primary">
                  {str(t.name, 'Tool')}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const row = await loadArtifact(token)
  if (!row || !isShareKind(row.kind)) {
    notFound()
  }
  const kind = row.kind as ShareKind
  const meta = SHARE_KIND_META[kind]
  const s = parseSummary<Summary>(row.summary)
  const sharedBy = str(s?.sharedBy, 'EARTH COMMONS member')

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <header className="border-t-4 border-emerald-600 border-b bg-card">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <Link href="/" className="font-display text-lg font-semibold tracking-tight hover:opacity-80">
            EARTH COMMONS
          </Link>
          <nav className="flex items-center gap-4 text-sm text-muted-foreground">
            <Link href="/gallery" className="hover:text-foreground underline-offset-2 hover:underline">Gallery</Link>
            <Link href="/help" className="hover:text-foreground underline-offset-2 hover:underline">Help</Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
        <div className="mb-5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="rounded-full border border-emerald-600/50 bg-emerald-600/10 px-2.5 py-1 font-semibold text-emerald-800 dark:text-emerald-300">
            {meta.short}
          </span>
          <span>Shared by {sharedBy}</span>
          <span aria-hidden>&middot;</span>
          <span>snapshot {new Date(row.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
        </div>

        {!s ? (
          <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm">
            This snapshot failed to parse. The owner can revoke and re-share it.
          </p>
        ) : (
          <>
            {kind === 'certificate' ? <CertCard s={s} /> : null}
            {kind === 'atlas_view' ? <AtlasCard s={s} /> : null}
            {kind === 'builder_screening' ? <ScreeningCard s={s} /> : null}
            {kind === 'place_brief' ? <BriefCard s={s} /> : null}
            {kind === 'solutions_dossier' ? <DossierCard s={s} /> : null}
          </>
        )}

        <p className="mt-6 text-xs leading-relaxed text-muted-foreground">
          This is a frozen snapshot of one artifact. Nothing here updates automatically and revoked links stop resolving. EARTH COMMONS is a free web GIS for geography education: the Atlas, Place Intel, Builder screenings, the Academy and every other department run live at the main app.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link href="/" className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90">
            Open the live app
          </Link>
          <Link href="/gallery" className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent">
            Browse the public gallery
          </Link>
        </div>
      </main>

      <footer className="mt-auto border-t bg-background pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-3xl px-4 py-3 text-center text-[11px] text-muted-foreground">
          <span>
            Map data &copy; OpenStreetMap contributors &middot; NASA EOSDIS GIBS &middot; Natural Earth (public domain) &middot; Licensed for educational use &middot;{' '}
            <a href="https://muhammadwhiz.vercel.app" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">
              Built by MuhammadWhiz
            </a>
          </span>
        </div>
      </footer>
    </div>
  )
}
