'use client'

import { useTheme } from 'next-themes'
import dynamic from 'next/dynamic'
import { Globe2, Sun, Moon, Github, LifeBuoy, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useUI, type DeptId } from '@/lib/store'
import { AuthMenu } from '@/components/earth/auth-menu'
import { OnboardingTour, HelpTourButton } from '@/components/earth/onboarding-tour'
import { DepartmentHelp } from '@/components/earth/department-help'
import { AlertsBell } from '@/components/earth/alerts-bell'
import { useCallback, useEffect, useRef, useState } from 'react'
import { IdleMount } from '@/components/earth/idle-mount'

// Boot performance (Phase 18): the default Atlas view is a dynamic chunk that
// itself dynamically imports maplibre-gl, so the first map paint sits behind
// a sequential chunk waterfall. Kicking both module loads in the first idle
// slot lets the transfers overlap the hydration tail instead of chaining
// after it; the real imports later resolve from the module cache. Errors are
// swallowed: warming is best-effort, never load-bearing.
function warmBootChunks() {
 try {
  if (typeof requestIdleCallback === 'function') {
   requestIdleCallback(() => {
    import('@/components/earth/atlas-view').catch(() => null)
    import('maplibre-gl').catch(() => null)
   }, { timeout: 1500 })
  } else {
   const t = window.setTimeout(() => {
    import('@/components/earth/atlas-view').catch(() => null)
    import('maplibre-gl').catch(() => null)
   }, 700)
   void t
  }
 } catch {
  // warming must never break boot
 }
}

/**
 * Department views are code-split: each department's component (and its heavy
 * deps, e.g. recharts in Futures) loads on first activation instead of all 21
 * shipping in the initial bundle. Map and globe libraries were already
 * runtime-imported inside the views; this splits the view code itself.
 */
function DeptLoading() {
 return (
 <div className="flex-1 min-h-0 flex items-center justify-center" aria-busy="true" aria-label="Loading department">
 <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
 </div>
 )
}

function deptChunk<T extends Record<string, unknown>>(
 loader: () => Promise<T>,
 name: keyof T & string,
) {
 return dynamic(() => loader().then((m) => ({ default: m[name] as React.ComponentType })), {
 loading: DeptLoading,
 ssr: false,
 })
}

const AtlasView = deptChunk(() => import('@/components/earth/atlas-view'), 'AtlasView')
const MapyView = deptChunk(() => import('@/components/earth/mapy-view'), 'MapyView')
const WorkspaceView = deptChunk(() => import('@/components/earth/workspace-view'), 'WorkspaceView')
const IntelligenceView = deptChunk(() => import('@/components/earth/intelligence-view'), 'IntelligenceView')
const AcademyView = deptChunk(() => import('@/components/earth/academy-view'), 'AcademyView')
const ResearchView = deptChunk(() => import('@/components/earth/research-view'), 'ResearchView')
const Globe3DView = deptChunk(() => import('@/components/earth/globe-3d-view'), 'Globe3DView')
const TimeMachineView = deptChunk(() => import('@/components/earth/timemachine-view'), 'TimeMachineView')
const BuilderView = deptChunk(() => import('@/components/earth/builder-view'), 'BuilderView')
const FuturesView = deptChunk(() => import('@/components/earth/futures-view'), 'FuturesView')
const NetworkView = deptChunk(() => import('@/components/earth/network-view'), 'NetworkView')
const EarthWatchView = deptChunk(() => import('@/components/earth/earth-watch-view'), 'EarthWatchView')
const GeoNewsView = deptChunk(() => import('@/components/earth/geo-news-view'), 'GeoNewsView')
const GisLabView = deptChunk(() => import('@/components/earth/gislab-view'), 'GisLabView')
const ThesisView = deptChunk(() => import('@/components/earth/thesis-view'), 'ThesisView')
const NotesView = deptChunk(() => import('@/components/earth/notes-view'), 'NotesView')
const TestingLabView = deptChunk(() => import('@/components/earth/testinglab-view'), 'TestingLabView')
const LibraryView = deptChunk(() => import('@/components/earth/library-view'), 'LibraryView')
const EarthLibraryView = deptChunk(() => import('@/components/earth/earth-library-view'), 'EarthLibraryView')
const SolveView = deptChunk(() => import('@/components/earth/solve-view'), 'SolveView')
const IntegrationsView = deptChunk(() => import('@/components/earth/integrations-view'), 'IntegrationsView')
const CoverageView = deptChunk(() => import('@/components/earth/coverage-view'), 'CoverageView')

const NAV: { id: DeptId; label: string }[] = [
 { id: 'atlas', label: 'Atlas' },
 { id: 'mapy', label: 'MAPY' },
 { id: 'workspace', label: 'Workspace' },
 { id: 'intelligence', label: 'Intelligence' },
 { id: 'academy', label: 'Academy' },
 { id: 'research', label: 'Research' },
 { id: 'globe3d', label: '3D' },
 { id: 'timemachine', label: 'Time Machine' },
 { id: 'builder', label: 'Builder' },
 { id: 'futures', label: 'Futures' },
 { id: 'network', label: 'Network' },
 { id: 'watch', label: 'Watch' },
 { id: 'geonews', label: 'Geo News' },
 { id: 'gislab', label: 'GIS LAB' },
 { id: 'thesis', label: 'Thesis' },
 { id: 'notes', label: 'Notes' },
 { id: 'testinglab', label: 'Testing Lab' },
 { id: 'library', label: 'Library' },
 { id: 'solutions', label: 'Solutions' },
 { id: 'integrations', label: 'Integrations' },
 { id: 'coverage', label: 'Build Status' },
]

const DEPT_TITLES: Record<DeptId, string> = {
 atlas: 'Earth Atlas',
 mapy: 'MAPY: Map + Globe',
 gislab: 'GIS LAB: algorithm playground',
 thesis: 'Thesis and Research Hub',
 notes: 'Notes: field diary',
 testinglab: 'Testing Lab: calculators and reports',
 workspace: 'My Workspace',
 intelligence: 'Earth Intelligence',
 academy: 'Earth Academy',
 research: 'Earth Research',
 globe3d: 'Earth 3D',
 timemachine: 'Earth Time Machine',
 builder: 'Earth Builder',
 futures: 'Earth Futures',
 network: 'Earth Network',
 watch: 'Earth Watch',
 geonews: 'Geo News: geography under the headline',
 library: 'Earth Library',
 solutions: 'Earth Solutions',
 integrations: 'Key Vault: Integrations',
 coverage: 'Build Status',
}

function ThemeToggle() {
 const { resolvedTheme, setTheme } = useTheme()
 return (
 <Button
 variant="ghost"
 size="icon"
 aria-label="Toggle dark mode"
 onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
 >
 <Sun className="h-4 w-4 dark:hidden" />
 <Moon className="h-4 w-4 hidden dark:block" />
 </Button>
 )
}

export default function EarthCommonsApp() {
 const activeDept = useUI((s) => s.activeDept)
 const setDept = useUI((s) => s.setDept)

 // department nav overflow: 22 pills do not fit below ~1700px, so the row is
 // scrollable. Edge fades show ONLY where more pills exist (scroll-aware at
 // every viewport size, desktop included), otherwise the clipped pills are
 // invisible to the user.
 const navScrollRef = useRef<HTMLDivElement | null>(null)
 const [navScroll, setNavScroll] = useState({ left: false, right: false })
 const measureNavScroll = useCallback(() => {
 const el = navScrollRef.current
 if (!el) return
 setNavScroll({
 left: el.scrollLeft > 4,
 right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
 })
 }, [])
 useEffect(() => {
  warmBootChunks()
 }, [])
 useEffect(() => {
 measureNavScroll()
 window.addEventListener('resize', measureNavScroll)
 return () => window.removeEventListener('resize', measureNavScroll)
 }, [measureNavScroll])
 const scrollNavBy = useCallback((dx: number) => {
 navScrollRef.current?.scrollBy({ left: dx, behavior: 'smooth' })
 }, [])

 // ease of use: reopen the department the visitor was last in (post-hydration
 // so server HTML and client markup never mismatch; first visit stays on atlas)
 useEffect(() => {
 try {
 const saved = localStorage.getItem('ec-last-dept') as DeptId | null
 if (saved && NAV.some((n) => n.id === saved)) setDept(saved)
 } catch {
 // private mode or storage blocked: default department is correct anyway
 }
 }, [setDept])

 return (
 <div className="h-screen flex flex-col overflow-hidden">
 <IdleMount><OnboardingTour /></IdleMount>
 {/* floating Let's Solve It: one click opens the place + problem solver
 from any department. Hidden inside its own department. */}
 {activeDept !== 'solutions' && (
 <button
 onClick={() => setDept('solutions')}
 className="fixed z-40 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] right-4 inline-flex items-center gap-2 rounded-full bg-primary px-4 h-11 text-primary-foreground text-sm font-medium shadow-lg hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors"
 aria-label="Open the Lets Solve It place and problem engine"
 >
 <LifeBuoy className="h-4 w-4" aria-hidden />
 <span>Lets Solve It</span>
 </button>
 )}
 {/* HEADER */}
 <header className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
 <div className="flex items-center gap-3 px-4 h-14">
 <button
 className="flex items-center gap-2 font-semibold tracking-tight"
 onClick={() => setDept('atlas')}
 aria-label="EARTH COMMONS home"
 >
 <Globe2 className="h-5 w-5 text-primary" />
 <span className="text-sm sm:text-base">
 EARTH <span className="text-primary">COMMONS</span>
 </span>
 <span className="hidden md:inline text-xs text-muted-foreground font-normal">
 Geography for Humanity
 </span>
 </button>
 <div className="flex-1" />
 <a
 href="https://github.com/Muhammad-Whiz/earth-commons"
 target="_blank"
 rel="noreferrer"
 className="hidden sm:block"
 aria-label="GitHub repository"
 >
 <Button variant="ghost" size="icon" aria-label="GitHub repository">
 <Github className="h-4 w-4" />
 </Button>
 </a>
 <IdleMount placeholder={<div className="h-9 w-9" aria-hidden="true" />}><AlertsBell /></IdleMount>
 <HelpTourButton />
 <AuthMenu />
 <ThemeToggle />
 </div>
 {/* department nav: horizontal scroll at any size, scroll-aware edge fades */}
 <nav className="border-t relative" aria-label="Departments">
 {navScroll.left && (
 <>
 <div aria-hidden className="pointer-events-none absolute left-0 top-0 h-full w-10 bg-gradient-to-r from-background via-background/60 to-transparent z-10" />
 <button
 aria-label="Scroll departments left"
 onClick={() => scrollNavBy(-240)}
 className="absolute left-0.5 top-1/2 -translate-y-1/2 z-20 h-6 w-6 hidden sm:flex items-center justify-center rounded-full border bg-background/90 text-muted-foreground hover:text-foreground shadow-sm"
 >
 <ChevronLeft className="h-3.5 w-3.5" />
 </button>
 </>
 )}
 {navScroll.right && (
 <>
 <div aria-hidden className="pointer-events-none absolute right-0 top-0 h-full w-10 bg-gradient-to-l from-background via-background/60 to-transparent z-10" />
 <button
 aria-label="Scroll departments right"
 onClick={() => scrollNavBy(240)}
 className="absolute right-0.5 top-1/2 -translate-y-1/2 z-20 h-6 w-6 hidden sm:flex items-center justify-center rounded-full border bg-background/90 text-muted-foreground hover:text-foreground shadow-sm"
 >
 <ChevronRight className="h-3.5 w-3.5" />
 </button>
 </>
 )}
 <div
 ref={navScrollRef}
 className="flex items-center gap-1 px-2 py-1.5 overflow-x-auto scroll-slim"
 onScroll={measureNavScroll}
 >
 {NAV.map((n) => (
 <button
 key={n.id}
 data-tour-target={n.id}
 onClick={() => setDept(n.id)}
 className={`whitespace-nowrap px-3.5 py-1.5 text-[13px] rounded-full border transition-all ${
 activeDept === n.id
 ? 'bg-primary text-primary-foreground border-primary font-medium shadow-sm'
 : 'text-muted-foreground border-transparent hover:text-foreground hover:bg-accent hover:border-border'
 }`}
 >
 {n.label}
 </button>
 ))}
 </div>
 </nav>
 </header>

 {/* MAIN */}
 <main className="flex-1 flex flex-col min-h-0">
 <div className="px-4 pt-3 hidden sm:block">
 <h1 className="text-lg font-semibold tracking-tight">{DEPT_TITLES[activeDept]}</h1>
 <IdleMount><DepartmentHelp dept={activeDept} /></IdleMount>
 </div>
 {activeDept === 'atlas' && <AtlasView />}
 {activeDept === 'mapy' && <MapyView />}
 {activeDept === 'coverage' && <CoverageView />}
 {activeDept === 'workspace' && <WorkspaceView />}
 {activeDept === 'research' && <ResearchView />}
 {activeDept === 'intelligence' && <IntelligenceView />}
 {activeDept === 'academy' && <AcademyView />}
 {activeDept === 'globe3d' && <Globe3DView />}
 {activeDept === 'timemachine' && <TimeMachineView />}
 {activeDept === 'builder' && <BuilderView />}
 {activeDept === 'futures' && <FuturesView />}
 {activeDept === 'network' && <NetworkView />}
 {activeDept === 'watch' && <EarthWatchView />}
 {activeDept === 'geonews' && <GeoNewsView />}
 {activeDept === 'gislab' && <GisLabView />}
 {activeDept === 'thesis' && <ThesisView />}
 {activeDept === 'notes' && <NotesView />}
 {activeDept === 'testinglab' && <TestingLabView />}
 {activeDept === 'library' && <EarthLibraryView />}
 {activeDept === 'solutions' && <SolveView />}
 {activeDept === 'integrations' && <IntegrationsView />}
 </main>

 {/* FOOTER, sticky bottom */}
 <footer className="mt-auto border-t bg-background pb-[env(safe-area-inset-bottom)]">
 <div className="px-4 py-2.5 flex flex-col items-center gap-y-1 text-[11px] text-muted-foreground text-center">
 <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
 <span className="font-medium text-foreground/80 font-display">EARTH COMMONS v1.4</span>
 <span aria-hidden className="hidden sm:inline">&middot;</span>
 <span>
 Map data &copy; OpenStreetMap contributors &middot; NASA EOSDIS GIBS &middot; Natural Earth (public domain)
 </span>
 <span aria-hidden className="hidden sm:inline">&middot;</span>
 <span>
 <a href="/gallery" className="underline underline-offset-2 hover:text-foreground transition-colors">Gallery</a>
 {' '}&middot;{' '}
 <a href="/help" className="underline underline-offset-2 hover:text-foreground transition-colors">Help center</a>
 {' '}&middot;{' '}
 <a href="/pricing" className="underline underline-offset-2 hover:text-foreground transition-colors">Pricing</a>
 {' '}&middot;{' '}
 <a href="/donor" className="underline underline-offset-2 hover:text-foreground transition-colors">Donor</a>
 </span>
 <span aria-hidden className="hidden sm:inline">&middot;</span>
 <span>
 Licensed for educational use &middot;{' '}
 <a
 href="https://muhammadwhiz.vercel.app"
 target="_blank"
 rel="noreferrer"
 className="underline underline-offset-2 hover:text-foreground transition-colors"
 >
 Built by MuhammadWhiz
 </a>
 </span>
 </div>
 <div className="flex items-center gap-1.5">
 <span className="relative flex h-2 w-2" aria-hidden="true">
 <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-60" />
 <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600" />
 </span>
 <span>all data sources licensed and attributed</span>
 </div>
 </div>
 </footer>
 </div>
 )
}
