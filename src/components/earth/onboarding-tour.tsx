'use client'

// Phase 10: live guided tour. Each step actually navigates to the department,
// pulses its nav button and floats a compact card above the footer. The app
// stays fully visible and usable while the tour runs (no full-screen backdrop).
// Honesty: every stop describes only what the views actually do.
// Persistence: localStorage 'ec-tour-done' = '1' once dismissed or completed,
// so the automatic opening happens on the first visit only.

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  HelpCircle,
  MapPin,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useUI, type DeptId } from '@/lib/store'

const TOUR_KEY = 'ec-tour-done'
const TOUR_OPEN_EVENT = 'ec:open-onboarding-tour'
const AUTO_OPEN_DELAY_MS = 1400

interface TourStop {
  dept: DeptId
  label: string
  title: string
  body: string
  bullets: string[]
}

const STOPS: TourStop[] = [
  {
    dept: 'atlas',
    label: 'Atlas',
    title: 'Atlas: the live world map',
    body: 'Your home base. One live world map where search, Place Intel and live overlays share a single canvas.',
    bullets: [
      'Search any city, mountain, river or country; the map flies there.',
      'Click anywhere on the map for Place Intel: weather, elevation, flood outlook, hazards, volcanoes and local news for that exact point.',
      'The Layers panel holds animated rain radar, satellite imagery, fires, clouds and hazard feeds.',
    ],
  },
  {
    dept: 'mapy',
    label: 'MAPY',
    title: 'MAPY: map and globe, side by side',
    body: 'Two engines, one context: a 2D map and a 3D globe render side by side and can share one camera.',
    bullets: [
      'One-click presets: Physical, Tectonic, Climate, Human, Terrain 3D, Imagery and Live.',
      'Sync cameras so moving the 2D map flies the globe, or drive each engine on its own.',
      'The globe pins 12 famous places, Everest to the Mariana Trench.',
    ],
  },
  {
    dept: 'geonews',
    label: 'Geo News',
    title: 'Geo News: geography under the headline',
    body: 'Ask what is happening in a place and get the freshest matching stories from GDELT.',
    bullets: [
      'Search news by place; the mini-map flies to it with an honest pin.',
      'Hazard tags are counted from headline keywords: media frequency, not ground truth.',
      'Export the story list as Markdown, or open any headline at its publisher.',
    ],
  },
  {
    dept: 'solutions',
    label: 'Solutions',
    title: "Let's Solve It in Solutions",
    body: 'Type a place and a problem and the engine grounds itself in live data before ranking what to do about it.',
    bullets: [
      'Live weather, flood discharge, climate projections, elevation and population feed the context strip.',
      'Get 50 ranked issues, each with a GIS method, a mitigation playbook and the SDG it maps to.',
      'Source errors surface verbatim; the whole briefing exports as Markdown.',
    ],
  },
  {
    dept: 'gislab',
    label: 'GIS LAB',
    title: 'GIS LAB: run real turf algorithms',
    body: 'A playground where geometry runs for real, server-side, on real data.',
    bullets: [
      'Twenty guided labs mapped to a standard GIS syllabus.',
      'Geocode a place, upload your own GeoJSON, then run real turf.js operations.',
      'Chain results between steps and download the result GeoJSON.',
    ],
  },
  {
    dept: 'thesis',
    label: 'Thesis',
    title: 'Thesis: write with real citations',
    body: 'A structured thesis editor wired to live scholarly metadata, with autosave.',
    bullets: [
      'The citation engine searches live OpenAlex and Crossref; references are never invented.',
      'Pull verified quotes, and export the thesis as structured DOCX.',
    ],
  },
  {
    dept: 'notes',
    label: 'Notes',
    title: 'Notes: your field diary',
    body: 'A lined-paper diary that saves as you type and exports real documents.',
    bullets: [
      'Dated entries with mood stamps and tags; everything autosaves.',
      'Export as DOCX or XLSX, or open the print-ready PDF.',
    ],
  },
  {
    dept: 'testinglab',
    label: 'Testing Lab',
    title: 'Testing Lab: verified calculators',
    body: 'Calculators that show their work: formula, assumptions and attribution on every card.',
    bullets: [
      'Expand Verification to see the published values each calculator is tested against.',
      'Collect runs in the report cart and export one calculation report, or analyze an uploaded file.',
    ],
  },
]

function readTourDone(): boolean {
  try {
    return window.localStorage.getItem(TOUR_KEY) === '1'
  } catch {
    return false
  }
}

function markTourDone(): void {
  try {
    window.localStorage.setItem(TOUR_KEY, '1')
  } catch {
    // storage unavailable (private mode): the tour may re-show, nothing faked
  }
}

/** Highlight the current stop's nav button and clear all previous highlights. */
function setNavHighlight(dept: DeptId | null): void {
  const nav = document.querySelectorAll<HTMLButtonElement>('[data-tour-target]')
  nav.forEach((b) => {
    if (dept && b.dataset.tourTarget === dept) {
      b.setAttribute('data-tour-active', 'true')
      b.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
    } else {
      b.removeAttribute('data-tour-active')
    }
  })
}

export function OnboardingTour() {
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState(0)
  const actionRef = useRef<HTMLButtonElement | null>(null)

  // First visit only: check on mount, wait for the map, and only open if the
  // tab is actually visible (never hijack a background tab).
  useEffect(() => {
    if (readTourDone()) return
    const t = setTimeout(() => {
      if (document.visibilityState === 'visible') setOpen(true)
    }, AUTO_OPEN_DELAY_MS)
    return () => clearTimeout(t)
  }, [])

  // HelpTourButton reopens the tour from anywhere via a plain window event,
  // so the two exports stay decoupled and the store stays untouched.
  useEffect(() => {
    const onOpen = () => {
      setStep(0)
      setOpen(true)
    }
    window.addEventListener(TOUR_OPEN_EVENT, onOpen)
    return () => window.removeEventListener(TOUR_OPEN_EVENT, onOpen)
  }, [])

  // The live part: every step navigates to the department and pulses its nav
  // button. Runs whenever the tour is open or the step changes.
  useEffect(() => {
    if (!open) return
    const dept = STOPS[step].dept
    useUI.getState().setDept(dept)
    setNavHighlight(dept)
    return () => setNavHighlight(null)
  }, [open, step])

  const close = useCallback(() => {
    setOpen(false)
    setStep(0)
    setNavHighlight(null)
  }, [])

  const finish = useCallback(() => {
    markTourDone()
    close()
  }, [close])

  const goToAtlas = useCallback(() => {
    useUI.getState().setDept('atlas')
    finish()
  }, [finish])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, finish])

  useEffect(() => {
    if (open) actionRef.current?.focus()
  }, [open, step])

  if (!open) return null

  const stop = STOPS[step]
  const isLast = step === STOPS.length - 1

  return (
    <div className="fixed z-[60] bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 sm:left-auto sm:right-6 sm:translate-x-0 w-[min(26rem,calc(100vw-2rem))]">
      <div
        role="dialog"
        aria-modal="false"
        aria-label={`Guided tour, step ${step + 1} of ${STOPS.length}: ${stop.title}`}
        className="rounded-2xl border border-primary/25 bg-card text-card-foreground shadow-2xl ring-1 ring-primary/15 overflow-hidden"
      >
        {/* header strip */}
        <div className="flex items-center justify-between gap-2 bg-primary/5 border-b px-4 py-2.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-primary">
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            Guided tour
          </span>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-muted-foreground tnum">
              {step + 1} / {STOPS.length}
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              aria-label="Exit the tour"
              onClick={finish}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {/* scrollable body: mobile-safe, never clips on short screens */}
        <div className="max-h-[min(46vh,26rem)] overflow-y-auto scroll-slim px-4 py-3">
          <span className="inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            {stop.label}
          </span>
          <h2 className="mt-2 font-display text-lg font-semibold tracking-tight leading-snug">
            {stop.title}
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
            {stop.body}
          </p>
          <ul className="mt-2.5 space-y-1.5">
            {stop.bullets.map((b) => (
              <li key={b} className="flex gap-2 text-[13px]">
                <Check
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span className="leading-relaxed">{b}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 rounded-lg bg-muted/60 px-2.5 py-1.5 text-[11px] text-muted-foreground">
            The app is live: the highlighted department is open behind this card,
            and you can click around while the tour stays here.
          </p>
        </div>

        {/* progress dots */}
        <div
          className="flex items-center justify-center gap-1.5 px-4 pt-3"
          aria-hidden="true"
        >
          {STOPS.map((s, i) => (
            <button
              key={s.dept}
              type="button"
              aria-label={`Go to tour step ${i + 1}: ${s.label}`}
              onClick={() => setStep(i)}
              className={cn(
                'h-1.5 rounded-full transition-all cursor-pointer',
                i === step ? 'w-5 bg-primary' : 'w-1.5 bg-muted-foreground/30'
              )}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 px-4 py-3">
          <Button
            variant="link"
            size="sm"
            className="h-8 px-1 text-muted-foreground"
            onClick={finish}
          >
            Skip tour
          </Button>
          <div className="flex items-center gap-2">
            {step > 0 && (
              <Button
                variant="outline"
                size="sm"
                className="h-8"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
              >
                <ChevronLeft className="h-4 w-4" /> Back
              </Button>
            )}
            {!isLast && (
              <Button
                ref={actionRef}
                size="sm"
                className="h-8"
                onClick={() => setStep((s) => Math.min(STOPS.length - 1, s + 1))}
              >
                Next <ChevronRight className="h-4 w-4" />
              </Button>
            )}
            {isLast && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8"
                  onClick={goToAtlas}
                >
                  <MapPin className="h-4 w-4" /> Atlas
                </Button>
                <Button ref={actionRef} size="sm" className="h-8" onClick={finish}>
                  Finish
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export function HelpTourButton() {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Open the guided tour"
      title="Take the guided tour"
      onClick={() => window.dispatchEvent(new Event(TOUR_OPEN_EVENT))}
    >
      <HelpCircle className="h-4 w-4" />
    </Button>
  )
}
