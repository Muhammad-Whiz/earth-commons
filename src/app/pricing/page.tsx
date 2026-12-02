import type { Metadata } from 'next'
import Link from 'next/link'
import { InterestForm } from './interest-form'

export const dynamic = 'force-static'

const SITE_URL = 'https://earth-commons-ruby.vercel.app'

export const metadata: Metadata = {
  title: 'Pricing: free for learners, honest license for schools',
  description:
    'EARTH COMMONS is free for every learner. Schools can register interest in a classroom license with offline-friendly guides and per-student tracking. No cookie banners because there is no tracking.',
  alternates: { canonical: `${SITE_URL}/pricing` },
  openGraph: {
    type: 'website',
    url: `${SITE_URL}/pricing`,
    siteName: 'EARTH COMMONS',
    title: 'EARTH COMMONS pricing',
    description: 'Free for learners forever. An honest classroom license for schools. No ads, no tracking, no fake checkout.',
  },
}

const LEARNER_FEATURES: { group: string; items: string[] }[] = [
  {
    group: 'Learn',
    items: [
      'Earth Academy: 12 course definitions, 36 lessons, 108 quiz questions, spaced-repetition flashcards',
      'Auto-verified learning paths with verifiable certificates (public registry)',
      'Per-department guides in the help center',
    ],
  },
  {
    group: 'Map and analyze',
    items: [
      'Earth Atlas: global layers with live satellite imagery, rain radar and feature popups',
      'GIS LAB: real geodesic operations (buffer, area, perimeter, distance) on live and uploaded data',
      'Upload your own CSV and GeoJSON datasets, render them as Atlas layers',
      'Time Machine: real ERA5 reanalysis history for any point on Earth',
    ],
  },
  {
    group: 'Watch and research',
    items: [
      'Earth Watch: 11 live hazard and environment feeds with real alert rules and push notifications',
      'Geo News: real GDELT headlines mapped to places',
      'Thesis hub with reference management',
      'Place Intel: recorded past climate plus honest links to Copernicus and NASA archives',
    ],
  },
  {
    group: 'Collaborate',
    items: [
      'Workspace with projects, notes and multi-user collaboration',
      'Classroom engine: class codes, per-student progress, CSV export',
      'Public share layer with a moderated gallery',
    ],
  },
]

export default function PricingPage() {
  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <header className="border-t-4 border-emerald-600 border-b bg-card">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <Link href="/" className="font-display text-lg font-semibold tracking-tight hover:opacity-80">
            EARTH COMMONS
          </Link>
          <nav className="flex items-center gap-4 text-sm text-muted-foreground">
            <Link href="/" className="hover:text-foreground underline-offset-2 hover:underline">Open the app</Link>
            <Link href="/donor" className="hover:text-foreground underline-offset-2 hover:underline">Donor</Link>
            <Link href="/gallery" className="hover:text-foreground underline-offset-2 hover:underline">Gallery</Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10">
        <h1 className="font-display text-3xl sm:text-4xl">Pricing, stated plainly</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Everything an individual learner needs is free, forever, with no ads and no tracking. A paid tier exists for
          schools that want a license covering their classrooms. There is no hidden paywall inside the app: if a
          feature exists, you can use it.
        </p>

        <div className="mt-8 grid gap-5 md:grid-cols-2">
          <section className="rounded-xl border-2 border-emerald-600/60 p-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display text-xl">Learner</h2>
              <p className="text-right">
                <span className="text-2xl font-semibold">Free</span>
                <span className="block text-[11px] text-muted-foreground">forever, no account required to try</span>
              </p>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              The full platform for individual students, teachers and professionals. No trial timer, no feature
              nag-screens, no credit card, no data resale (there is nothing collected to sell).
            </p>
            <div className="mt-4 space-y-4">
              {LEARNER_FEATURES.map((g) => (
                <div key={g.group}>
                  <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-500">{g.group}</p>
                  <ul className="mt-1.5 space-y-1">
                    {g.items.map((it) => (
                      <li key={it} className="flex gap-2 text-xs leading-relaxed">
                        <span aria-hidden="true" className="mt-[3px] h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" />
                        <span>{it}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <Link
              href="/"
              className="mt-5 inline-flex h-9 items-center rounded-md bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700"
            >
              Start using it now
            </Link>
          </section>

          <section className="rounded-xl border p-5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display text-xl">Classroom license</h2>
              <p className="text-right">
                <span className="text-2xl font-semibold">USD 499</span>
                <span className="block text-[11px] text-muted-foreground">per school, per year, suggested list price</span>
              </p>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              For schools and organizations that need procurement paperwork, invoicing and priority support. The
              software itself is identical to the free tier; the license funds continued hosting and development.
            </p>
            <ul className="mt-4 space-y-1.5">
              {[
                'Unlimited teachers and students within one school',
                'Classroom engine with per-student progress states and CSV grade export',
                'Priority help with setup, class rosters and data-source questions',
                'A named contact for issues instead of community-only support',
                'Invoice and procurement documentation on request',
              ].map((it) => (
                <li key={it} className="flex gap-2 text-xs leading-relaxed">
                  <span aria-hidden="true" className="mt-[3px] h-1.5 w-1.5 shrink-0 rounded-full bg-foreground/40" />
                  <span>{it}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 rounded-md border border-amber-600/40 bg-amber-500/5 p-3 text-xs leading-relaxed">
              Honest limitation: no payment processor is wired yet. Submitting the form records a real request in the
              live database; you are never charged here and there is no fake checkout. Invoiced payment would be
              arranged by email before any money moves.
            </p>
            <div className="mt-4">
              <InterestForm kind="classroom" />
            </div>
          </section>
        </div>

        <section className="mt-8 rounded-xl border p-5">
          <h2 className="font-display text-xl">Verifiable certificate badge, free for everyone</h2>
          <p className="mt-2 max-w-2xl text-xs leading-relaxed text-muted-foreground">
            Every Earth Commons certificate carries a public verification code. Learners and schools can embed a
            live-verified badge on any website with a plain image tag. The badge is rendered from the same registry as
            the public verification endpoint, so a badge shows NOT VERIFIED honestly if a code is unknown.
          </p>
          <div className="mt-4 rounded-lg border bg-muted/40 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Embed snippet</p>
            <pre className="mt-1.5 overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed">
{`<img src="${SITE_URL}/api/academy/certificates/badge?code=EC-XXXXXXXX" width="420" height="112" alt="Earth Commons verified certificate" />`}
            </pre>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Replace EC-XXXXXXXX with the code printed on the certificate. Public JSON verification:
              <span className="ml-1 font-mono">{SITE_URL}/api/academy/certificates/verify?code=EC-XXXXXXXX</span>
            </p>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            {/* live examples: real registry reads, rendered server-side by the same endpoint */}
            <img
              src="/api/academy/certificates/badge?code=EC-00000000"
              width="420"
              height="112"
              alt="Example badge rendering for an unknown code, honestly showing NOT VERIFIED"
              className="rounded-md border"
            />
            <p className="max-w-xs text-[11px] text-muted-foreground">
              This is a live render for a code that does not exist, shown on purpose: the widget states NOT VERIFIED
              rather than inventing an approval.
            </p>
          </div>
        </section>

        <section className="mt-8 rounded-xl border p-5">
          <h2 className="font-display text-xl">What this platform will never do</h2>
          <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
            {[
              'No ads and no third-party trackers',
              'No cookies for analytics (the counter is self-hosted and cookieless)',
              'No selling or sharing of user data, ever',
              'No paywalls on features that already exist',
              'No fake urgency, countdowns or inflated prices',
              'No mining or reselling of uploaded data',
            ].map((it) => (
              <li key={it} className="flex gap-2 text-xs leading-relaxed">
                <span aria-hidden="true" className="mt-[3px] h-1.5 w-1.5 shrink-0 rounded-full bg-destructive/60" />
                <span>{it}</span>
              </li>
            ))}
          </ul>
        </section>

        <p className="mt-8 text-xs text-muted-foreground">
          Prices are stated in USD. The suggested list price is what the license costs when invoiced; nothing on this
          page is collected automatically and no card is ever stored on this site.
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
