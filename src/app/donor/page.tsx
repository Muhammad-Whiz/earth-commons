import type { Metadata } from 'next'
import Link from 'next/link'
import { InterestForm } from '@/app/pricing/interest-form'

export const dynamic = 'force-static'

const SITE_URL = 'https://earth-commons-ruby.vercel.app'

export const metadata: Metadata = {
  title: 'Donor: fund free geography education',
  description:
    'EARTH COMMONS is free for learners. Donations would fund map tile keys, hosting beyond free tiers and classroom licenses for underfunded schools. No payment processor is wired yet, stated plainly.',
  alternates: { canonical: `${SITE_URL}/donor` },
  openGraph: {
    type: 'website',
    url: `${SITE_URL}/donor`,
    siteName: 'EARTH COMMONS',
    title: 'Support EARTH COMMONS',
    description: 'What donations would fund, stated honestly. No fake checkout, no automated payments yet.',
  },
}

const FUNDS = [
  {
    title: 'Map and data keys',
    body: 'A MapTiler or similar key unlocks higher-resolution basemaps for classrooms on slow connections, and an OpenWeather key adds live weather layers to the Atlas. Every key on the platform today is optional and free-tier.',
  },
  {
    title: 'Hosting beyond free tiers',
    body: 'The platform runs on Vercel Hobby and Supabase free tiers. Paid hosting would unlock true websockets for realtime collaboration and higher cron limits for the hazard feeds.',
  },
  {
    title: 'Licenses for underfunded schools',
    body: 'Sponsored classroom licenses for schools that cannot pay the USD 499 list price: priority goes to public schools in low-income regions.',
  },
  {
    title: 'Archive data work',
    body: 'Deepening the historical data depth: more archive integrations and longer ERA5 windows for Time Machine, all served with honest attribution.',
  },
]

export default function DonorPage() {
  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <header className="border-t-4 border-emerald-600 border-b bg-card">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <Link href="/" className="font-display text-lg font-semibold tracking-tight hover:opacity-80">
            EARTH COMMONS
          </Link>
          <nav className="flex items-center gap-4 text-sm text-muted-foreground">
            <Link href="/" className="hover:text-foreground underline-offset-2 hover:underline">Open the app</Link>
            <Link href="/pricing" className="hover:text-foreground underline-offset-2 hover:underline">Pricing</Link>
            <Link href="/gallery" className="hover:text-foreground underline-offset-2 hover:underline">Gallery</Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10">
        <h1 className="font-display text-3xl sm:text-4xl">Support the commons</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          EARTH COMMONS is built and hosted by one person and runs on open data and free tiers. It stays free for
          learners, and it always will. This page exists because infrastructure is not free; below is exactly what
          contributions would pay for.
        </p>

        <p className="mt-5 rounded-lg border border-amber-600/40 bg-amber-500/5 p-4 text-sm leading-relaxed">
          Honest limitation first: there is no payment processor wired into this site. Nothing here can charge you,
          and this page will never pretend otherwise. The form below records a real message in the live database so a
          genuine supporter can be answered properly, and payment rails would be added openly (with a public note on
          this page) before any money moves.
        </p>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {FUNDS.map((f) => (
            <section key={f.title} className="rounded-xl border p-4">
              <h2 className="font-display text-base">{f.title}</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{f.body}</p>
            </section>
          ))}
        </div>

        <div className="mt-8">
          <InterestForm kind="donor" />
        </div>

        <section className="mt-8 rounded-xl border p-5">
          <h2 className="font-display text-xl">Already funded by the builder</h2>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            For transparency: today every cost, from the Vercel deployment to the domain to the time, is carried by
            the builder. There are no sponsors, grants or revenue yet, and no investor language is dressed up here.
            When that changes, this page will list real numbers instead of vague claims.
          </p>
        </section>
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
