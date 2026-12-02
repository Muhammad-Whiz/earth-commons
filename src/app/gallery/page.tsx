import type { Metadata } from 'next'
import Link from 'next/link'
import { db } from '@/lib/db'
import { ensureShareTables } from '@/lib/db-bootstrap'
import { isShareKind, SHARE_KIND_META } from '@/lib/share'

export const dynamic = 'force-dynamic'

const SITE_URL = 'https://earth-commons-ruby.vercel.app'
const PAGE_SIZE = 24

export const metadata: Metadata = {
  title: 'Public gallery: real artifacts from real work',
  description:
    'Moderated showcase of shared EARTH COMMONS artifacts: verifiable course certificates, Builder site screenings, Place Briefs, Atlas views and GIS industry dossiers, each a frozen snapshot of real platform work.',
  alternates: { canonical: `${SITE_URL}/gallery` },
  openGraph: {
    type: 'website',
    url: `${SITE_URL}/gallery`,
    siteName: 'EARTH COMMONS',
    title: 'EARTH COMMONS public gallery',
    description:
      'Moderated showcase of shared certificates, screenings, briefs, atlas views and dossiers from the free web GIS.',
  },
}

interface GalleryItem {
  token: string
  kind: string
  title: string
  createdAt: Date
  sharedBy: string
}

async function loadGallery(kind: string | undefined): Promise<GalleryItem[]> {
  try {
    await ensureShareTables()
  } catch {
    return []
  }
  const kindFilter = kind && isShareKind(kind) ? { kind } : {}
  const rows = await db.shareArtifact.findMany({
    where: { approved: true, ...kindFilter },
    orderBy: { createdAt: 'desc' },
    take: PAGE_SIZE,
    select: {
      token: true,
      kind: true,
      title: true,
      createdAt: true,
      user: { select: { name: true, email: true } },
    },
  })
  return rows.map((r) => ({
    token: r.token,
    kind: r.kind,
    title: r.title,
    createdAt: r.createdAt,
    sharedBy: r.user?.name?.trim() || r.user?.email?.split('@')[0] || 'EARTH COMMONS member',
  }))
}

export default async function GalleryPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string }>
}) {
  const { kind } = await searchParams
  const items = await loadGallery(kind)

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <header className="border-t-4 border-emerald-600 border-b bg-card">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <Link href="/" className="font-display text-lg font-semibold tracking-tight hover:opacity-80">
            EARTH COMMONS
          </Link>
          <nav className="flex items-center gap-4 text-sm text-muted-foreground">
            <Link href="/" className="hover:text-foreground underline-offset-2 hover:underline">Open the app</Link>
            <Link href="/help" className="hover:text-foreground underline-offset-2 hover:underline">Help</Link>
            <Link href="/pricing" className="hover:text-foreground underline-offset-2 hover:underline">Pricing</Link>
            <Link href="/donor" className="hover:text-foreground underline-offset-2 hover:underline">Donor</Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">
        <h1 className="font-display text-3xl sm:text-4xl">Public gallery</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          A moderated showcase of artifacts learners and professionals built in the app. Every card is
          a frozen snapshot of real work: a verified certificate, a transparent site screening, a live-data
          brief or a saved view. Nothing is auto-posted; each item entered the gallery through a moderator
          approval, and owners can revoke their items at any time.
        </p>

        <div className="mt-6 flex flex-wrap gap-2" aria-label="Filter gallery by kind">
          <Link
            href="/gallery"
            className={`rounded-full border px-3 py-1.5 text-xs font-medium hover:bg-accent ${!kind ? 'border-emerald-600 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300' : ''}`}
          >
            All
          </Link>
          {Object.entries(SHARE_KIND_META).map(([k, m]) => (
            <Link
              key={k}
              href={`/gallery?kind=${k}`}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium hover:bg-accent ${kind === k ? 'border-emerald-600 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300' : ''}`}
            >
              {m.short}
            </Link>
          ))}
        </div>

        {items.length === 0 ? (
          <div className="mt-10 rounded-xl border border-dashed p-10 text-center">
            <p className="font-display text-lg">Nothing here yet</p>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
              The gallery lists only moderator-approved artifacts. Build something real in the app,
              press Share public link, and once it is approved it will appear here for everyone.
            </p>
            <Link
              href="/"
              className="mt-5 inline-block rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
            >
              Open the app and start building
            </Link>
          </div>
        ) : (
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((it) => {
              const meta = isShareKind(it.kind) ? SHARE_KIND_META[it.kind] : null
              return (
                <li key={it.token}>
                  <Link
                    href={`/s/${it.token}`}
                    className="block h-full rounded-xl border bg-card p-5 transition-shadow hover:shadow-md"
                  >
                    <span className="inline-block rounded-full border border-emerald-600/50 bg-emerald-600/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                      {meta ? meta.short : 'Artifact'}
                    </span>
                    <p className="mt-3 font-medium leading-snug">{it.title}</p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      shared by {it.sharedBy} &middot;{' '}
                      {new Date(it.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </p>
                    {meta ? (
                      <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{meta.description}</p>
                    ) : null}
                  </Link>
                </li>
              )
            })}
          </ul>
        )}

        <p className="mt-10 text-xs leading-relaxed text-muted-foreground">
          Gallery items are snapshots, not live views: figures were true when they were shared and say
          so on their pages. Hazard figures, weather and screenings are informational and carry their
          professional-review disclaimers on every artifact page.
        </p>
      </main>

      <footer className="mt-auto border-t bg-background pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-5xl px-4 py-3 text-center text-[11px] text-muted-foreground">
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
