import type { Metadata } from 'next'
import Link from 'next/link'
import { DEPT_GUIDES, HELP_SECTIONS, DEPT_LABELS_HELP, GENERIC_GUIDE, type GuideDept } from '@/lib/department-guides'

export const dynamic = 'force-static'

const SITE_URL = 'https://earth-commons-ruby.vercel.app'

export const metadata: Metadata = {
  title: 'Help center: how every department works',
  description:
    'Per-department guides for EARTH COMMONS, the free web GIS for geography education: Atlas, MAPY, Watch, Geo News, GIS LAB, Builder, Testing Lab, Thesis, Notes, Workspace, Academy, Solutions and Network.',
  alternates: { canonical: `${SITE_URL}/help` },
  openGraph: {
    type: 'website',
    url: `${SITE_URL}/help`,
    siteName: 'EARTH COMMONS',
    title: 'EARTH COMMONS help center',
    description:
      'Per-department guides for the free web GIS: Atlas, live hazard watch, GIS LAB, Builder screenings, Academy classrooms and more.',
  },
}

export default function HelpPage() {
  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <header className="border-t-4 border-emerald-600 border-b bg-card">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <Link href="/" className="font-display text-lg font-semibold tracking-tight hover:opacity-80">
            EARTH COMMONS
          </Link>
          <nav className="flex items-center gap-4 text-sm text-muted-foreground">
            <Link href="/" className="hover:text-foreground underline-offset-2 hover:underline">Open the app</Link>
            <Link href="/gallery" className="hover:text-foreground underline-offset-2 hover:underline">Gallery</Link>
            <Link href="/pricing" className="hover:text-foreground underline-offset-2 hover:underline">Pricing</Link>
            <Link href="/donor" className="hover:text-foreground underline-offset-2 hover:underline">Donor</Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10">
        <h1 className="font-display text-3xl sm:text-4xl">Help center</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          One honest guide per department, written from the actual implementations: the real buttons,
          the real data sources and the real limits. Everything on EARTH COMMONS runs on open data and
          is free for learners; sources that fail show their failures instead of hiding them.
        </p>

        <nav aria-label="Help sections" className="mt-6 flex flex-wrap gap-2">
          {HELP_SECTIONS.map((sec) => (
            <a
              key={sec.title}
              href={`#${sec.title.toLowerCase().replace(/[^a-z]+/g, '-')}`}
              className="rounded-full border px-3 py-1.5 text-xs font-medium hover:bg-accent"
            >
              {sec.title}
            </a>
          ))}
        </nav>

        {HELP_SECTIONS.map((sec) => (
          <section
            key={sec.title}
            id={sec.title.toLowerCase().replace(/[^a-z]+/g, '-')}
            className="mt-10 scroll-mt-6"
          >
            <h2 className="font-display text-2xl">{sec.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{sec.blurb}</p>
            <div className="mt-4 space-y-6">
              {sec.depts.map((dept: GuideDept) => {
                const g = DEPT_GUIDES[dept] ?? GENERIC_GUIDE
                return (
                  <article key={dept} id={dept} className="scroll-mt-6 rounded-xl border bg-card p-5 sm:p-6">
                    <h3 className="font-display text-xl">{DEPT_LABELS_HELP[dept]}</h3>
                    <p className="mt-1 text-sm text-muted-foreground">{g.summary}</p>
                    <ol className="mt-4 space-y-2.5">
                      {g.steps.map((s, i) => (
                        <li key={s} className="flex gap-2.5 text-sm">
                          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600/10 text-[11px] font-semibold text-emerald-700 tnum dark:text-emerald-400">
                            {i + 1}
                          </span>
                          <span className="leading-relaxed">{s}</span>
                        </li>
                      ))}
                    </ol>
                  </article>
                )
              })}
            </div>
          </section>
        ))}

        <section className="mt-10 rounded-xl border bg-card p-5 sm:p-6">
          <h2 className="font-display text-xl">Questions this page answers</h2>
          <dl className="mt-4 space-y-4 text-sm">
            <div>
              <dt className="font-medium">Is EARTH COMMONS really free?</dt>
              <dd className="mt-1 text-muted-foreground">
                Yes. Every department, every lesson, every certificate and every public share link is
                free. The platform runs on open data and open source libraries, with each panel
                naming its sources.
              </dd>
            </div>
            <div>
              <dt className="font-medium">Why do some figures say n/a or show an error chip?</dt>
              <dd className="mt-1 text-muted-foreground">
                Because honesty is a feature. When an upstream source (weather, flood, news, imagery)
                fails or rate limits, the panel shows the failure verbatim instead of a fake number.
              </dd>
            </div>
            <div>
              <dt className="font-medium">How do public share links work?</dt>
              <dd className="mt-1 text-muted-foreground">
                Press Share public link on a certificate, saved Atlas view, Builder screening, Place
                Brief or industry dossier. You get a snapshot URL that works for signed-out visitors
                with proper link previews. The public gallery lists only artifacts a moderator
                approved, and you can revoke your links any time from your share list.
              </dd>
            </div>
            <div>
              <dt className="font-medium">Are certificates real credentials?</dt>
              <dd className="mt-1 text-muted-foreground">
                They are verifiable against the live registry: the platform re-reads your lesson
                progress and quiz scores server side before issuing anything, and anyone holding the
                code can confirm it on the verification endpoint.
              </dd>
            </div>
          </dl>
        </section>

        <p className="mt-8 text-xs text-muted-foreground">
          Still stuck? Open the app and use the in-department guide card, or ask in the Network chat.
        </p>
      </main>

      <footer className="mt-auto border-t bg-background pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-4xl px-4 py-3 text-center text-[11px] text-muted-foreground">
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
