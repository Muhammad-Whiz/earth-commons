'use client'

// EARTH COMMONS Phase 6: Thesis and Research Hub. A structured thesis editor
// (title, abstract, sections) with debounced autosave, a citation engine that
// searches REAL metadata from OpenAlex and Crossref (/api/thesis/citations),
// a curated quote bank of verifiable geography/cartography quotations, a
// reading room wired to the Earth Library route, and DOCX export.
// Conventions follow notes-view.tsx (same auth handling, api helper, autosave
// debounce). Honesty: citations only ever come from the live APIs, quotes are
// only well-attested ones, and signed-out users get a sign-in card instead of
// a fake workspace.

import { useEffect, useMemo, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ArrowDown, ArrowUp, BookMarked, BookOpen, Copy, ExternalLink, FileDown,
  GraduationCap, ListOrdered, Loader2, LogIn, Plus, Quote, Search, Trash2, Type,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { toast } from '@/hooks/use-toast'
import { useUI } from '@/lib/store'
import type { LibrarySearchResponse } from '@/components/earth/earth-library-types'

// ---------- types ----------

interface ThesisSection {
  heading: string
  body: string
}

interface ThesisReference {
  id?: string
  title: string
  authors: string[]
  year?: number
  venue?: string
  doi?: string
  url?: string
  source?: string
}

interface ThesisDoc {
  id: string
  title: string
  abstract: string
  sections: ThesisSection[]
  references: ThesisReference[]
  status: string
  createdAt: string
  updatedAt: string
}

interface Draft {
  id: string | null
  title: string
  abstract: string
  status: string
  sections: ThesisSection[]
  references: ThesisReference[]
}

interface CitationItem {
  title: string
  authors: string[]
  year?: number
  doi?: string
  url?: string
  venue?: string
  source: 'openalex' | 'crossref'
}

interface CitationSearchResponse {
  items: CitationItem[]
  sourceErrors: string[]
  attribution: { openalex: string; crossref: string }
  fetchedAt: string
}

interface QuoteBankEntry {
  author: string
  quote: string
  source: string
}

// ---------- quote bank (verified, well-attested quotations only) ----------
// Every entry below is a famous, widely reproduced sentence with a checkable
// source line. When an attribution could not be pinned down confidently, the
// quote was skipped entirely rather than risk a wrong attribution.

const QUOTE_BANK: QuoteBankEntry[] = [
  {
    author: 'Waldo Tobler',
    quote: 'Everything is related to everything else, but near things are more related than distant things.',
    source: 'Tobler, W. R. (1970). A computer movie simulating urban growth in the Detroit region. Economic Geography, 46(sup1), 234-240. (First Law of Geography)',
  },
  {
    author: 'Carl Sauer',
    quote: 'Culture is the agent, the natural area is the medium, the cultural landscape the result.',
    source: 'Sauer, C. O. (1925). The Morphology of Landscape. University of California Publications in Geography, 2(2), 19-54.',
  },
  {
    author: 'Ellen Churchill Semple',
    quote: 'Man is a product of the earth\'s surface.',
    source: 'Semple, E. C. (1911). Influences of Geographic Environment. New York: Henry Holt. (opening line)',
  },
  {
    author: 'Mark Monmonier',
    quote: 'Not only is it easy to lie with maps, it\'s essential.',
    source: 'Monmonier, M. (1991). How to Lie with Maps. Chicago: University of Chicago Press, chapter 1.',
  },
  {
    author: 'J. B. Harley',
    quote: 'Maps are never value-free images.',
    source: 'Harley, J. B. (1989). Deconstructing the Map. Cartographica, 26(3/4), 1-20.',
  },
  {
    author: 'Halford Mackinder',
    quote: 'Who rules East Europe commands the Heartland; who rules the Heartland commands the World-Island; who rules the World-Island commands the World.',
    source: 'Mackinder, H. J. (1919). Democratic Ideals and Reality. London: Constable, p. 194.',
  },
  {
    author: 'George Perkins Marsh',
    quote: 'Man has too long forgotten that the earth was given to him for usufruct alone.',
    source: 'Marsh, G. P. (1864). Man and Nature; or, Physical Geography as Modified by Human Action. New York: Charles Scribner. (chapter 1)',
  },
  {
    author: 'Yi-Fu Tuan',
    quote: 'What begins as undifferentiated space becomes place when we endow it with value.',
    source: 'Tuan, Y.-F. (1977). Space and Place: The Perspective of Experience. Minneapolis: University of Minnesota Press, p. 136.',
  },
  {
    author: 'Richard Hartshorne',
    quote: 'Geography is concerned to provide accurate, orderly, and rational description and interpretation of the variable character of the earth surface.',
    source: 'Hartshorne, R. (1939). The Nature of Geography. Association of American Geographers.',
  },
  {
    author: 'Claudius Ptolemy',
    quote: 'Geography is a representation in picture of the whole known world together with the phenomena which are contained therein.',
    source: 'Ptolemy, Geography, Book 1, chapter 1 (c. 150 CE), English translation by E. L. Stevenson (1932).',
  },
]

// ---------- reading room presets (GIS / remote sensing / geo topics) ----------

const READING_ROOM_PRESETS = [
  'remote sensing urban',
  'GIS land use change',
  'LiDAR terrain mapping',
  'cartography generalization',
  'flood risk mapping',
  'land cover classification',
]

const STATUSES = ['draft', 'review', 'final'] as const

const STATUS_STAMPS: Record<string, string> = {
  draft: 'border-slate-500/50 text-slate-700 dark:text-slate-300 dark:border-slate-400/40',
  review: 'border-amber-700/50 text-amber-800 dark:text-amber-300 dark:border-amber-400/40',
  final: 'border-emerald-700/50 text-emerald-800 dark:text-emerald-300 dark:border-emerald-400/40',
}

const MAX_SECTIONS = 50
const MAX_REFERENCES = 200

// ---------- api helper (same as notes-view) ----------

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, {
    ...init,
    headers: init?.body ? { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } : init?.headers,
  })
  if (r.status === 401) throw new Error('You are signed out, sign in again.')
  if (!r.ok) {
    const data = await r.json().catch(() => ({}))
    throw new Error(data.error ?? `Request failed (${r.status})`)
  }
  return r.json()
}

// ---------- small helpers ----------

function authorsLine(authors: string[]): string {
  if (authors.length === 0) return 'unknown authors'
  if (authors.length <= 3) return authors.join(', ')
  return `${authors.slice(0, 3).join(', ')} et al.`
}

function citationUrl(item: { doi?: string; url?: string }): string | undefined {
  if (item.doi) return `https://doi.org/${item.doi}`
  return item.url || undefined
}

function doiHref(ref: { doi?: string; url?: string }): string | undefined {
  if (ref.doi) return `https://doi.org/${ref.doi}`
  return ref.url || undefined
}

// ---------- editor with debounced autosave + research panels ----------

function ThesisEditor({
  initial,
  flushEditorRef,
  onCreated,
  onDeleted,
}: {
  initial: Draft
  flushEditorRef: { current: (() => void) | null }
  onCreated: (id: string) => void
  onDeleted: (id: string) => void
}) {
  const qc = useQueryClient()
  const [title, setTitle] = useState(initial.title)
  const [abstract, setAbstract] = useState(initial.abstract)
  const [status, setStatus] = useState(initial.status)
  const [sections, setSections] = useState<ThesisSection[]>(initial.sections)
  const [references, setReferences] = useState<ThesisReference[]>(initial.references)
  const [saving, setSaving] = useState(false)
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  // citation engine state
  const [citInput, setCitInput] = useState('')
  const [citQuery, setCitQuery] = useState('')

  // reading room state
  const [rrInput, setRrInput] = useState('')
  const [rrQuery, setRrQuery] = useState('')

  const idRef = useRef<string | null>(initial.id)
  const [thesisId, setThesisId] = useState<string | null>(initial.id)
  const dirtyRef = useRef(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mountedRef = useRef(true)
  // section whose body last held focus: citation markers and quotes land here
  const activeSectionRef = useRef(0)

  // latest form values for the unmount flush: mirror state into the ref from
  // an effect so the ref is never written during render
  const formRef = useRef<Draft>(initial)
  useEffect(() => {
    formRef.current = { id: idRef.current, title, abstract, status, sections, references }
  })

  const save = useMutation({
    mutationFn: (d: Draft) =>
      api<{ thesis: ThesisDoc }>('/api/thesis', {
        method: 'POST',
        body: JSON.stringify({
          id: d.id,
          title: d.title,
          abstract: d.abstract,
          status: d.status,
          sections: JSON.stringify(d.sections),
          references: JSON.stringify(d.references),
        }),
      }),
    onSuccess: (r) => {
      setSaving(false)
      setSavedAt(new Date())
      dirtyRef.current = false
      if (r.thesis.id !== idRef.current) {
        idRef.current = r.thesis.id
        setThesisId(r.thesis.id)
        if (mountedRef.current) onCreated(r.thesis.id)
      }
      qc.invalidateQueries({ queryKey: ['thesis-list'] })
    },
    onError: (e: Error) => {
      setSaving(false)
      toast({ title: 'Autosave failed', description: e.message, variant: 'destructive' })
    },
  })

  function flush() {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (!dirtyRef.current) return
    dirtyRef.current = false
    setSaving(true)
    save.mutate({ ...formRef.current, id: idRef.current })
  }

  function schedule() {
    dirtyRef.current = true
    setSaving(true)
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => flushRef.current(), 800)
  }
  const flushRef = useRef(flush)
  const scheduleRef = useRef(schedule)
  // keep the latest closures reachable from timers and the unmount flush
  useEffect(() => {
    flushRef.current = flush
    scheduleRef.current = schedule
  })

  // let the parent flush pending edits before switching theses; also flush on unmount
  useEffect(() => {
    mountedRef.current = true
    flushEditorRef.current = () => flushRef.current()
    return () => {
      mountedRef.current = false
      flushEditorRef.current = null
      flushRef.current()
    }
  }, [])

  // search debounces (300 ms, same as the notes search)
  useEffect(() => {
    const t = setTimeout(() => setCitQuery(citInput.trim()), 300)
    return () => clearTimeout(t)
  }, [citInput])
  useEffect(() => {
    const t = setTimeout(() => setRrQuery(rrInput.trim()), 300)
    return () => clearTimeout(t)
  }, [rrInput])

  // ---------- section helpers ----------

  function updateSections(next: ThesisSection[]) {
    setSections(next)
    formRef.current = { ...formRef.current, sections: next }
    scheduleRef.current()
  }

  function addSection() {
    if (sections.length >= MAX_SECTIONS) {
      toast({ title: 'Section limit reached', description: `A thesis can hold up to ${MAX_SECTIONS} sections.` })
      return
    }
    activeSectionRef.current = sections.length
    updateSections([...sections, { heading: '', body: '' }])
  }

  function removeSection(i: number) {
    updateSections(sections.filter((_, idx) => idx !== i))
    if (activeSectionRef.current >= sections.length - 1) {
      activeSectionRef.current = Math.max(0, sections.length - 2)
    }
  }

  function moveSection(i: number, dir: -1 | 1) {
    const j = i + dir
    if (j < 0 || j >= sections.length) return
    const next = [...sections]
    const tmp = next[i]
    next[i] = next[j]
    next[j] = tmp
    if (activeSectionRef.current === i) activeSectionRef.current = j
    updateSections(next)
  }

  function setHeading(i: number, v: string) {
    updateSections(sections.map((s, idx) => (idx === i ? { ...s, heading: v } : s)))
  }

  function setBody(i: number, v: string) {
    updateSections(sections.map((s, idx) => (idx === i ? { ...s, body: v } : s)))
  }

  /** append text at the end of the current section body (marker or quote) */
  function appendToActiveSection(text: string) {
    const i = Math.min(activeSectionRef.current, Math.max(0, sections.length - 1))
    const current = sections[i] ?? { heading: '', body: '' }
    const sep = current.body && !current.body.endsWith(' ') && !current.body.endsWith('\n') ? ' ' : ''
    const next = sections.map((s, idx) => (idx === i ? { ...s, body: `${s.body}${sep}${text}` } : s))
    updateSections(next)
    return i
  }

  // ---------- citation engine ----------

  const citationsQ = useQuery({
    queryKey: ['thesis-citations', citQuery.toLowerCase()],
    queryFn: () => api<CitationSearchResponse>(`/api/thesis/citations?q=${encodeURIComponent(citQuery)}`),
    enabled: citQuery.length >= 3,
  })

  function insertCitation(item: CitationItem) {
    const norm = (s?: string) => (s ?? '').trim().toLowerCase()
    const keyOf = (r: ThesisReference) => (r.doi ? `doi:${norm(r.doi)}` : `t:${norm(r.title)}`)
    const key = item.doi ? `doi:${norm(item.doi)}` : `t:${norm(item.title)}`
    let nextRefs = references
    let idx = references.findIndex((r) => keyOf(r) === key)
    if (idx === -1) {
      if (references.length >= MAX_REFERENCES) {
        toast({ title: 'Reference limit reached', description: `A thesis can hold up to ${MAX_REFERENCES} references.` })
        return
      }
      nextRefs = [
        ...references,
        {
          title: item.title,
          authors: item.authors.slice(0, 30),
          year: item.year,
          venue: item.venue,
          doi: item.doi,
          url: item.url,
          source: item.source,
        },
      ]
      idx = nextRefs.length - 1
    }
    setReferences(nextRefs)
    formRef.current = { ...formRef.current, references: nextRefs }
    const i = appendToActiveSection(`[${idx + 1}]`)
    toast({ title: `Citation [${idx + 1}] inserted`, description: `Added at the end of section ${i + 1}.` })
  }

  function insertQuote(entry: QuoteBankEntry) {
    const i = appendToActiveSection(`"${entry.quote}" (${entry.author}, ${entry.source})`)
    toast({ title: 'Quote inserted', description: `Appended to section ${i + 1}.` })
  }

  function removeReference(i: number) {
    const nextRefs = references.filter((_, idx) => idx !== i)
    setReferences(nextRefs)
    formRef.current = { ...formRef.current, references: nextRefs }
    scheduleRef.current()
    toast({
      title: 'Reference removed',
      description: 'In-text [n] markers are positional, so the numbering of later references shifts.',
    })
  }

  async function copyDoi(ref: ThesisReference) {
    const href = doiHref(ref)
    if (!href) {
      toast({ title: 'No link on this reference' })
      return
    }
    try {
      await navigator.clipboard.writeText(href)
      toast({ title: 'Link copied', description: href })
    } catch {
      toast({ title: 'Clipboard unavailable', description: href })
    }
  }

  // ---------- reading room (Earth Library, GIS/RS/geo topics) ----------

  const readingRoomQ = useQuery({
    queryKey: ['thesis-reading-room', rrQuery.toLowerCase()],
    queryFn: () => api<LibrarySearchResponse>(`/api/library/articles?q=${encodeURIComponent(rrQuery)}&source=all&page=1`),
    enabled: rrQuery.length >= 2,
  })

  // ---------- delete ----------

  const del = useMutation({
    mutationFn: () => api<{ ok: boolean }>(`/api/thesis?id=${idRef.current}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['thesis-list'] })
      toast({ title: 'Thesis deleted' })
      onDeleted(idRef.current ?? '')
    },
    onError: (e: Error) => toast({ title: 'Could not delete', description: e.message, variant: 'destructive' }),
  })

  function downloadExport() {
    if (!idRef.current) {
      toast({ title: 'Save the thesis first', description: 'Autosave runs 800 ms after you stop typing, then export works.' })
      return
    }
    const a = document.createElement('a')
    a.href = `/api/thesis/export?format=docx&id=${idRef.current}`
    a.download = ''
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  const citItems = citationsQ.data?.items ?? []
  const rrItems = readingRoomQ.data?.items ?? []

  // derived writing statistics, recomputed live as the user types (no extra API call)
  const wordCount = useMemo(() => {
    const words = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0)
    return words(abstract) + sections.reduce((n, s) => n + words(s.heading) + words(s.body), 0)
  }, [abstract, sections])

  return (
    <div className="flex-1 min-w-0 flex flex-col xl:flex-row gap-4">
      {/* editor column */}
      <div className="flex-1 min-w-0 space-y-3">
        {/* toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5" role="group" aria-label="Thesis status">
            {STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={status === s}
                onClick={() => {
                  setStatus(s)
                  formRef.current = { ...formRef.current, status: s }
                  scheduleRef.current()
                }}
                className={`rounded-full border-2 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-widest transition-all ${
                  status === s ? `${STATUS_STAMPS[s]} bg-background/60` : `${STATUS_STAMPS[s]} opacity-45 hover:opacity-80`
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="flex-1" />
          {saving && <Loader2 className="h-4 w-4 animate-spin text-primary" aria-label="Saving" />}
          {!saving && savedAt && (
            <span className="text-[11px] text-muted-foreground">saved {savedAt.toLocaleTimeString()}</span>
          )}
          <Button size="sm" variant="outline" className="gap-1.5" onClick={downloadExport} disabled={!thesisId}>
            <FileDown className="h-3.5 w-3.5" /> Export DOCX
          </Button>
          <Button size="sm" variant="outline" className="gap-1.5 text-destructive hover:text-destructive" onClick={() => setConfirmDelete(true)}>
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </Button>
        </div>

        {/* title */}
        <Input
          value={title}
          onChange={(e) => {
            setTitle(e.target.value)
            formRef.current = { ...formRef.current, title: e.target.value }
            scheduleRef.current()
          }}
          placeholder="Thesis title"
          className="text-lg font-semibold h-auto py-2"
          aria-label="Thesis title"
        />

        {/* abstract */}
        <div className="space-y-1">
          <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Abstract</label>
          <Textarea
            value={abstract}
            onChange={(e) => {
              setAbstract(e.target.value)
              formRef.current = { ...formRef.current, abstract: e.target.value }
              scheduleRef.current()
            }}
            placeholder="One paragraph summarizing the research question, method and expected contribution."
            className="min-h-[90px] text-sm"
            aria-label="Thesis abstract"
          />
        </div>

        {/* writing statistics strip, derived live from editor state */}
        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-muted/40 px-3 py-2"
          role="status"
          aria-label="Writing statistics"
        >
          <span className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Type className="h-3.5 w-3.5 text-primary" aria-hidden />
            <span className="font-medium text-foreground">{wordCount.toLocaleString()}</span> words
          </span>
          <span className="text-muted-foreground/50">/</span>
          <span className="text-xs text-muted-foreground flex items-center gap-1.5">
            <ListOrdered className="h-3.5 w-3.5 text-primary" aria-hidden />
            <span className="font-medium text-foreground">{sections.length}</span> {sections.length === 1 ? 'section' : 'sections'}
          </span>
          <span className="text-muted-foreground/50">/</span>
          <span className="text-xs text-muted-foreground flex items-center gap-1.5">
            <BookMarked className="h-3.5 w-3.5 text-primary" aria-hidden />
            <span className="font-medium text-foreground">{references.length}</span> {references.length === 1 ? 'reference' : 'references'}
          </span>
        </div>

        {/* sections */}
        <div className="space-y-3">
          {sections.map((s, i) => (
            <div key={i} className="rounded-lg border bg-card/40 p-3 space-y-2">
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="text-[10px] px-1.5 py-0">{i + 1}</Badge>
                <Input
                  value={s.heading}
                  onChange={(e) => setHeading(i, e.target.value)}
                  onFocus={() => {
                    activeSectionRef.current = i
                  }}
                  placeholder={`Section ${i + 1} heading`}
                  className="h-8 text-sm font-medium"
                  aria-label={`Section ${i + 1} heading`}
                />
                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => moveSection(i, -1)} disabled={i === 0} aria-label={`Move section ${i + 1} up`}>
                  <ArrowUp className="h-3.5 w-3.5" />
                </Button>
                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => moveSection(i, 1)} disabled={i === sections.length - 1} aria-label={`Move section ${i + 1} down`}>
                  <ArrowDown className="h-3.5 w-3.5" />
                </Button>
                <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => removeSection(i)} aria-label={`Remove section ${i + 1}`}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
              <Textarea
                value={s.body}
                onChange={(e) => setBody(i, e.target.value)}
                onFocus={() => {
                  activeSectionRef.current = i
                }}
                placeholder={`Write section ${i + 1}. Citation markers like [1] are inserted at the end of the section you are writing in.`}
                className="min-h-[120px] text-sm"
                aria-label={`Section ${i + 1} body`}
              />
            </div>
          ))}
          <Button size="sm" variant="outline" className="gap-1.5" onClick={addSection}>
            <Plus className="h-3.5 w-3.5" /> Add section
          </Button>
        </div>

        <p className="text-[10px] text-muted-foreground">
          Autosaves to the sandbox SQLite database 800 ms after you stop typing. In-text [n] markers are positional and follow the reference list order.
        </p>
        <p className="text-[10px] text-muted-foreground">
          Co-author mode ships with Earth Network roles: shared editing and comments arrive once roles land.
        </p>

        <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this thesis?</AlertDialogTitle>
              <AlertDialogDescription>
                &quot;{title || 'Untitled thesis'}&quot; and all of its sections and references will be removed permanently. This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep it</AlertDialogCancel>
              <AlertDialogAction onClick={() => del.mutate()} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                Delete thesis
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      {/* research panels column */}
      <aside className="w-full xl:w-[340px] shrink-0 min-h-0">
        <Tabs defaultValue="citations" className="h-full flex flex-col gap-2">
          <TabsList className="grid grid-cols-3 w-full shrink-0">
            <TabsTrigger value="citations" className="text-xs">Citations</TabsTrigger>
            <TabsTrigger value="quotes" className="text-xs">Quotes</TabsTrigger>
            <TabsTrigger value="reading" className="text-xs">Reading room</TabsTrigger>
          </TabsList>

          {/* citation engine */}
          <TabsContent value="citations" className="flex-1 min-h-0 mt-0 flex flex-col gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={citInput}
                onChange={(e) => setCitInput(e.target.value)}
                placeholder="Search real papers (min 3 chars)"
                className="pl-8"
                aria-label="Citation search"
              />
            </div>
            <p className="text-[10px] text-muted-foreground px-1">
              Live metadata from OpenAlex and Crossref. Nothing is invented: a paper appears only if the APIs return it.
            </p>
            <ScrollArea className="flex-1 min-h-0 pr-1">
              {citationsQ.isFetching && citItems.length === 0 ? (
                <div className="space-y-2">
                  {[0, 1, 2].map((k) => <Skeleton key={k} className="h-20 rounded-lg" />)}
                </div>
              ) : citQuery.length < 3 ? (
                <p className="text-xs text-muted-foreground px-1 py-3">Type at least 3 characters to search real scholarly works.</p>
              ) : citItems.length === 0 ? (
                <p className="text-xs text-muted-foreground px-1 py-3">
                  {citationsQ.isError ? `Search failed: ${citationsQ.error instanceof Error ? citationsQ.error.message : 'unknown error'}` : 'No results for this query.'}
                </p>
              ) : (
                <ul className="space-y-2">
                  {citItems.map((item, i) => {
                    const href = citationUrl(item)
                    return (
                      <li key={`${item.source}-${i}`} className="rounded-lg border px-2.5 py-2 space-y-1.5">
                        <div className="flex items-start gap-1.5">
                          {href ? (
                            <a href={href} target="_blank" rel="noreferrer" className="text-xs font-medium leading-snug hover:underline">
                              {item.title}
                            </a>
                          ) : (
                            <span className="text-xs font-medium leading-snug">{item.title}</span>
                          )}
                        </div>
                        <p className="text-[10px] text-muted-foreground">
                          {authorsLine(item.authors)} {item.year ? `(${item.year})` : ''} {item.venue ? `| ${item.venue}` : ''}
                        </p>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Badge variant="secondary" className="text-[9px] px-1.5 py-0">{item.source}</Badge>
                          {item.doi && <span className="text-[9px] font-mono text-muted-foreground truncate max-w-[140px]">{item.doi}</span>}
                          <div className="flex-1" />
                          <Button size="sm" variant="outline" className="h-6 text-[10px] px-2 gap-1" onClick={() => insertCitation(item)}>
                            <Plus className="h-3 w-3" /> Insert citation
                          </Button>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </ScrollArea>
            {citationsQ.data && (
              <p className="text-[10px] text-muted-foreground px-1">
                {citationsQ.data.attribution.openalex} + {citationsQ.data.attribution.crossref}
                {citationsQ.data.sourceErrors.length > 0 && (
                  <span className="text-destructive"> | skipped: {citationsQ.data.sourceErrors.join('; ')}</span>
                )}
              </p>
            )}
          </TabsContent>

          {/* quote bank */}
          <TabsContent value="quotes" className="flex-1 min-h-0 mt-0 flex flex-col gap-2">
            <p className="text-[10px] text-muted-foreground px-1">
              A small bank of verified geography and cartography quotations with checkable sources. Each lands in the section you last wrote in.
            </p>
            <ScrollArea className="flex-1 min-h-0 pr-1">
              <ul className="space-y-2">
                {QUOTE_BANK.map((entry) => (
                  <li key={entry.author} className="rounded-lg border px-2.5 py-2 space-y-1.5">
                    <Quote className="h-3 w-3 text-primary shrink-0" />
                    <p className="text-xs leading-snug">&quot;{entry.quote}&quot;</p>
                    <p className="text-[10px] text-muted-foreground">
                      <span className="font-medium text-foreground/80">{entry.author}</span> | {entry.source}
                    </p>
                    <Button size="sm" variant="outline" className="h-6 text-[10px] px-2 gap-1" onClick={() => insertQuote(entry)}>
                      <BookMarked className="h-3 w-3" /> Insert into section
                    </Button>
                  </li>
                ))}
              </ul>
            </ScrollArea>
          </TabsContent>

          {/* reading room */}
          <TabsContent value="reading" className="flex-1 min-h-0 mt-0 flex flex-col gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={rrInput}
                onChange={(e) => setRrInput(e.target.value)}
                placeholder="Earth Library search (min 2 chars)"
                className="pl-8"
                aria-label="Reading room search"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {READING_ROOM_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setRrInput(preset)}
                  className="rounded-full border px-2 py-0.5 text-[10px] text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                >
                  {preset}
                </button>
              ))}
            </div>
            <ScrollArea className="flex-1 min-h-0 pr-1">
              {readingRoomQ.isFetching && rrItems.length === 0 ? (
                <div className="space-y-2">
                  {[0, 1, 2].map((k) => <Skeleton key={k} className="h-16 rounded-lg" />)}
                </div>
              ) : rrQuery.length < 2 ? (
                <p className="text-xs text-muted-foreground px-1 py-3">Search the open-access Earth Library or tap a GIS and remote sensing topic chip.</p>
              ) : rrItems.length === 0 ? (
                <p className="text-xs text-muted-foreground px-1 py-3">
                  {readingRoomQ.isError ? `Search failed: ${readingRoomQ.error instanceof Error ? readingRoomQ.error.message : 'unknown error'}` : 'No open-access articles matched.'}
                </p>
              ) : (
                <ul className="space-y-2">
                  {rrItems.map((item) => {
                    const href = item.url ?? (item.doi ? `https://doi.org/${item.doi}` : item.pdfUrl ?? undefined)
                    return (
                      <li key={item.id} className="rounded-lg border px-2.5 py-2 space-y-1.5">
                        {href ? (
                          <a href={href} target="_blank" rel="noreferrer" className="text-xs font-medium leading-snug hover:underline inline-flex items-start gap-1">
                            {item.title}
                            <ExternalLink className="h-3 w-3 mt-0.5 shrink-0" />
                          </a>
                        ) : (
                          <span className="text-xs font-medium leading-snug">{item.title}</span>
                        )}
                        <p className="text-[10px] text-muted-foreground">
                          {authorsLine(item.authors)} {item.year ? `(${item.year})` : ''} {item.venue ? `| ${item.venue}` : ''}
                        </p>
                        <Badge variant="secondary" className="text-[9px] px-1.5 py-0">{item.source}</Badge>
                      </li>
                    )
                  })}
                </ul>
              )}
            </ScrollArea>
            {readingRoomQ.data && (
              <p className="text-[10px] text-muted-foreground px-1">
                {Object.values(readingRoomQ.data.attribution).join(' + ')}
                {readingRoomQ.data.sourceErrors.length > 0 && (
                  <span className="text-destructive"> | skipped: {readingRoomQ.data.sourceErrors.join(', ')}</span>
                )}
              </p>
            )}
          </TabsContent>
        </Tabs>
      </aside>
    </div>
  )
}

// ---------- main view ----------

export function ThesisView() {
  const { data: session, status } = useSession()
  const qc = useQueryClient()
  const setAuthOpen = useUI((s) => s.setAuthOpen)

  const [qInput, setQInput] = useState('')
  const [q, setQ] = useState('')
  // pickedId: undefined = auto-open newest once loaded, null = fresh unsaved page,
  // string = explicitly opened thesis. Derived rendering, no setState-in-effect.
  const [pickedId, setPickedId] = useState<string | null | undefined>(undefined)
  const [editorSeq, setEditorSeq] = useState(0)
  const flushEditorRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    const t = setTimeout(() => setQ(qInput.trim()), 300)
    return () => clearTimeout(t)
  }, [qInput])

  const allQ = useQuery({
    queryKey: ['thesis-list'],
    queryFn: () => api<{ theses: ThesisDoc[] }>('/api/thesis'),
    enabled: status === 'authenticated',
  })
  const searchedQ = useQuery({
    queryKey: ['thesis-list', 'q', q],
    queryFn: () => api<{ theses: ThesisDoc[] }>(`/api/thesis?q=${encodeURIComponent(q)}`),
    enabled: status === 'authenticated' && q !== '',
  })

  const theses = allQ.data?.theses ?? []
  const searching = q !== ''
  const sidebarBase = searching ? searchedQ.data?.theses ?? [] : theses
  const visible = useMemo(() => {
    const needle = qInput.trim().toLowerCase()
    if (!needle) return sidebarBase
    return sidebarBase.filter((t) =>
      [t.title, t.abstract, t.sections.map((s) => s.heading + ' ' + s.body).join(' ')].some((f) => f.toLowerCase().includes(needle))
    )
  }, [sidebarBase, qInput])

  const activeThesis =
    pickedId === undefined ? theses[0] ?? null : theses.find((t) => t.id === pickedId) ?? null
  const highlightId = pickedId === undefined ? theses[0]?.id ?? null : pickedId

  const editorInitial: Draft | null =
    pickedId === null || (pickedId === undefined && allQ.isSuccess && theses.length === 0)
      ? { id: null, title: '', abstract: '', status: 'draft', sections: [{ heading: 'Introduction', body: '' }], references: [] }
      : activeThesis
        ? {
            id: activeThesis.id,
            title: activeThesis.title,
            abstract: activeThesis.abstract,
            status: activeThesis.status,
            sections: activeThesis.sections.length > 0 ? activeThesis.sections : [{ heading: 'Introduction', body: '' }],
            references: activeThesis.references,
          }
        : null

  function openThesis(t: ThesisDoc) {
    flushEditorRef.current?.()
    setPickedId(t.id)
    setEditorSeq((s) => s + 1)
  }

  function newThesis() {
    flushEditorRef.current?.()
    setPickedId(null)
    setEditorSeq((s) => s + 1)
  }

  // ---------- signed-out state (honest: nothing saves without an account) ----------

  if (status === 'loading') {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
      </div>
    )
  }

  if (!session?.user) {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto scroll-slim p-4">
        <div className="max-w-xl mx-auto py-10 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <GraduationCap className="h-5 w-5 text-primary" /> Thesis hub, sign in to write
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm text-muted-foreground">
              <p>
                A structured workspace for geography research writing: an abstract, ordered sections, a citation
                engine that only ever returns real metadata from OpenAlex and Crossref, a verified quote bank, a
                reading room of open-access articles, and a clean DOCX export. Nothing is faked while signed out,
                so sign in first and the page is yours.
              </p>
              <ul className="space-y-1.5">
                <li className="flex gap-2"><BookOpen className="h-4 w-4 text-primary shrink-0 mt-0.5" /> Sections with reorder buttons and autosave 800 ms after you stop typing</li>
                <li className="flex gap-2"><Search className="h-4 w-4 text-primary shrink-0 mt-0.5" /> Citation engine searching live OpenAlex and Crossref metadata, DOI links included</li>
                <li className="flex gap-2"><Quote className="h-4 w-4 text-primary shrink-0 mt-0.5" /> Quote bank restricted to verifiable, well-attested geography quotations</li>
                <li className="flex gap-2"><FileDown className="h-4 w-4 text-primary shrink-0 mt-0.5" /> Export the whole thesis as a structured DOCX with numbered references</li>
              </ul>
              <Button onClick={() => setAuthOpen(true)} className="gap-2">
                <LogIn className="h-4 w-4" /> Sign in or create a free account
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  // ---------- signed-in state ----------

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-4 p-4">
        {/* sidebar: search + list + numbered references of the open thesis */}
        <aside className="w-full lg:w-72 shrink-0 flex flex-col gap-2 min-h-0">
          <div className="flex items-center gap-2">
            <Button size="sm" className="gap-1.5" onClick={newThesis}>
              <Plus className="h-3.5 w-3.5" /> New thesis
            </Button>
          </div>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              placeholder="Search title, abstract, sections"
              className="pl-8"
              aria-label="Search theses"
            />
          </div>
          <ScrollArea className="flex-1 min-h-0 pr-1">
            {allQ.isLoading || (searching && searchedQ.isLoading && !searchedQ.data) ? (
              <div className="space-y-2">
                {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12 rounded-lg" />)}
              </div>
            ) : visible.length === 0 ? (
              <p className="text-xs text-muted-foreground px-1 py-3">
                {qInput ? 'No theses match the search.' : 'No theses yet. Click New thesis and start writing.'}
              </p>
            ) : (
              <ul className="space-y-1">
                {visible.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => openThesis(t)}
                      className={`w-full text-left rounded-lg border px-2.5 py-2 transition-colors ${
                        t.id === highlightId ? 'bg-accent border-primary/40' : 'hover:bg-accent/60 border-transparent'
                      }`}
                    >
                      <span className="block text-[10px] font-mono text-muted-foreground">
                        updated {new Date(t.updatedAt).toISOString().slice(0, 10)}
                      </span>
                      <span className="block text-sm truncate">{t.title || '(untitled)'}</span>
                      <span className="flex items-center gap-1 mt-0.5">
                        <Badge variant="secondary" className="text-[9px] px-1.5 py-0">{t.status}</Badge>
                        <Badge variant="outline" className="text-[9px] px-1.5 py-0">{t.sections.length} sections</Badge>
                        <Badge variant="outline" className="text-[9px] px-1.5 py-0">{t.references.length} refs</Badge>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </ScrollArea>

          {/* numbered reference list of the open thesis */}
          <div className="shrink-0 border-t pt-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-1 pb-1">
              References {activeThesis ? `(${activeThesis.references.length})` : ''}
            </p>
            <ScrollArea className="max-h-56">
              {!activeThesis ? (
                <p className="text-[10px] text-muted-foreground px-1 py-1">Open a thesis to see its numbered references.</p>
              ) : activeThesis.references.length === 0 ? (
                <p className="text-[10px] text-muted-foreground px-1 py-1">No references yet. Insert citations from the panel on the right.</p>
              ) : (
                <ol className="space-y-1 px-1 pb-1">
                  {activeThesis.references.map((ref, i) => {
                    const href = doiHref(ref)
                    return (
                      <li key={i} className="flex items-start gap-1.5 text-[11px] leading-snug">
                        <span className="font-mono text-muted-foreground shrink-0">[{i + 1}]</span>
                        <span className="min-w-0 flex-1 truncate">{ref.title}</span>
                        {href && (
                          <>
                            <a href={href} target="_blank" rel="noreferrer" className="text-primary hover:underline shrink-0" aria-label={`Open reference ${i + 1} at the publisher`}>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(href).then(
                                  () => toast({ title: 'DOI link copied', description: href }),
                                  () => toast({ title: 'Clipboard unavailable', description: href })
                                )
                              }}
                              className="text-muted-foreground hover:text-foreground shrink-0"
                              aria-label={`Copy the DOI link of reference ${i + 1}`}
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                          </>
                        )}
                      </li>
                    )
                  })}
                </ol>
              )}
            </ScrollArea>
          </div>
        </aside>

        {/* editor + research panels */}
        {editorInitial ? (
          <ThesisEditor
            key={editorSeq}
            initial={editorInitial}
            flushEditorRef={flushEditorRef}
            onCreated={(id) => {
              // pin the selection so auto-follow does not jump to another thesis
              setPickedId(id)
              qc.invalidateQueries({ queryKey: ['thesis-list'] })
            }}
            onDeleted={(id) => {
              const rest = theses.filter((t) => t.id !== id)
              if (rest.length > 0) openThesis(rest[0])
              else newThesis()
              qc.invalidateQueries({ queryKey: ['thesis-list'] })
            }}
          />
        ) : (
          <div className="flex-1 flex items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
          </div>
        )}
      </div>
    </div>
  )
}
