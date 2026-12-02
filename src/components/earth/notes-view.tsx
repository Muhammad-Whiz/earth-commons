'use client'

// EARTH COMMONS Phase 7: Notes diary. Lined-paper diary with autosave,
// per-entry exports (DOCX / XLSX / print-ready PDF) and an honest weather of
// the day written from the Open-Meteo forecast. Conventions follow
// workspace-view.tsx (same auth handling, api helper, autosave debounce).

import { useEffect, useMemo, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  BookOpen, CloudSun, FileText, Italic, Loader2, LogIn, Plus, Printer,
  Search, Sheet, Trash2, Check,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Skeleton } from '@/components/ui/skeleton'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { toast } from '@/hooks/use-toast'
import { useUI } from '@/lib/store'

// ---------- types ----------

interface DiaryEntry {
  id: string
  title: string
  body: string
  date: string
  mood: string | null
  weatherNote: string | null
  tags: string | null
  createdAt: string
  updatedAt: string
}

interface Draft {
  id: string | null
  title: string
  body: string
  date: string
  mood: string | null
  weatherNote: string | null
  tags: string
}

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

function todayStr(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function countWords(text: string): number {
  const trimmed = text.trim()
  if (!trimmed) return 0
  return trimmed.split(/\s+/).length
}

/**
 * Writing streak: consecutive calendar days with at least one non-empty entry,
 * walking back from today (or from yesterday when today has no entry yet).
 * Computed only from the entries actually loaded; nothing is invented.
 */
function writingStreak(datesWithWords: string[]): { days: number; includesToday: boolean } {
  const set = new Set(datesWithWords)
  if (set.size === 0) return { days: 0, includesToday: false }
  const p = (n: number) => String(n).padStart(2, '0')
  const key = (d: Date) => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
  const now = new Date()
  let cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const includesToday = set.has(key(cursor))
  if (!includesToday) cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - 1)
  let days = 0
  while (set.has(key(cursor))) {
    days += 1
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - 1)
  }
  return { days, includesToday }
}

function longDate(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return date
  const d = new Date(`${date}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return date
  return new Intl.DateTimeFormat('en', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d)
}

function parseTags(tags: string | null | undefined): string[] {
  return (tags ?? '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 12)
}

const MOOD_STAMPS: Record<string, string> = {
  calm: 'border-emerald-700/50 text-emerald-800 dark:text-emerald-300 dark:border-emerald-400/40',
  busy: 'border-amber-700/50 text-amber-800 dark:text-amber-300 dark:border-amber-400/40',
  stormy: 'border-sky-700/50 text-sky-800 dark:text-sky-300 dark:border-sky-400/40',
  focused: 'border-violet-700/50 text-violet-800 dark:text-violet-300 dark:border-violet-400/40',
}

/** WMO weather code -> short plain words (same codes Open-Meteo uses). */
function wmoText(code: number): string {
  const table: Record<number, string> = {
    0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
    45: 'Fog', 48: 'Depositing rime fog',
    51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle',
    56: 'Freezing drizzle', 57: 'Heavy freezing drizzle',
    61: 'Light rain', 63: 'Rain', 65: 'Heavy rain',
    66: 'Freezing rain', 67: 'Heavy freezing rain',
    71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains',
    80: 'Rain showers', 81: 'Rain showers', 82: 'Violent rain showers',
    85: 'Snow showers', 86: 'Heavy snow showers',
    95: 'Thunderstorm', 96: 'Thunderstorm with hail', 99: 'Thunderstorm with hail',
  }
  return table[code] ?? 'Unknown sky'
}

const CITY_KEY = 'ec:notes-city'
const ITALIC_KEY = 'ec:notes-italic'

// ---------- paper stylesheet (unique .ec-notes-* classes) ----------

const PAPER_CSS = `
.ec-notes-paper {
  background-color: #faf6ec;
  background-image:
    repeating-linear-gradient(to bottom, transparent 0px, transparent 27px, rgba(122, 96, 58, 0.22) 27px, rgba(122, 96, 58, 0.22) 28px),
    radial-gradient(circle at 18% 28%, rgba(140, 110, 60, 0.05) 0px, transparent 42%),
    radial-gradient(circle at 82% 72%, rgba(140, 110, 60, 0.06) 0px, transparent 46%),
    radial-gradient(circle at 55% 8%, rgba(255, 255, 255, 0.55) 0px, transparent 32%);
}
.dark .ec-notes-paper {
  background-color: #211d13;
  background-image:
    repeating-linear-gradient(to bottom, transparent 0px, transparent 27px, rgba(232, 216, 172, 0.16) 27px, rgba(232, 216, 172, 0.16) 28px),
    radial-gradient(circle at 18% 28%, rgba(0, 0, 0, 0.28) 0px, transparent 42%),
    radial-gradient(circle at 82% 72%, rgba(0, 0, 0, 0.32) 0px, transparent 46%);
}
.ec-notes-margin {
  position: absolute; top: 0; bottom: 0; left: 64px; width: 1.5px;
  background: rgba(190, 60, 50, 0.38);
}
.dark .ec-notes-margin { background: rgba(226, 106, 96, 0.32); }
.ec-notes-title {
  font-family: var(--font-display), Georgia, serif;
  font-size: 21px; line-height: 28px; width: 100%;
  background: transparent; border: none; outline: none;
  color: inherit; padding: 0; height: auto;
}
.ec-notes-title::placeholder { color: rgba(122, 96, 58, 0.5); }
.ec-notes-body {
  width: 100%; background: transparent; border: none; outline: none;
  resize: none; overflow: hidden; color: inherit;
  font-size: 15px; line-height: 28px; padding: 0; min-height: 420px;
}
.ec-notes-body::placeholder { color: rgba(122, 96, 58, 0.5); }
.ec-notes-datehead {
  font-family: var(--font-display), Georgia, serif;
  font-size: 16px; line-height: 28px; letter-spacing: 0.02em;
  color: rgba(105, 82, 48, 0.9);
}
.dark .ec-notes-datehead { color: rgba(222, 205, 160, 0.85); }
`

// ---------- entry editor with debounced autosave ----------

function EntryEditor({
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
  const [body, setBody] = useState(initial.body)
  const [date, setDate] = useState(initial.date)
  const [mood, setMood] = useState<string | null>(initial.mood)
  const [weatherNote, setWeatherNote] = useState<string | null>(initial.weatherNote)
  const [tags, setTags] = useState(initial.tags)
  const [saving, setSaving] = useState(false)
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const [weatherLoading, setWeatherLoading] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const [city, setCity] = useState('')
  useEffect(() => {
    setCity(window.localStorage.getItem(CITY_KEY) ?? '')
  }, [])

  const [italic, setItalic] = useState(false)
  useEffect(() => {
    setItalic(window.localStorage.getItem(ITALIC_KEY) === '1')
  }, [])

  const idRef = useRef<string | null>(initial.id)
  const dirtyRef = useRef(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const taRef = useRef<HTMLTextAreaElement | null>(null)
  const mountedRef = useRef(true)

  // latest form values for the unmount flush
  const formRef = useRef<Draft>(initial)
  formRef.current = { id: idRef.current, title, body, date, mood, weatherNote, tags }

  const save = useMutation({
    mutationFn: (d: Draft) =>
      api<{ note: DiaryEntry }>('/api/notes', {
        method: 'POST',
        body: JSON.stringify({
          id: d.id, title: d.title, body: d.body, date: d.date,
          mood: d.mood, weatherNote: d.weatherNote, tags: d.tags || null,
        }),
      }),
    onSuccess: (r) => {
      setSaving(false)
      setSavedAt(new Date())
      dirtyRef.current = false
      if (r.note.id !== idRef.current) {
        idRef.current = r.note.id
        if (mountedRef.current) onCreated(r.note.id)
      }
      qc.invalidateQueries({ queryKey: ['diary-notes'] })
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
  const flushRef = useRef(flush)
  flushRef.current = flush

  function schedule() {
    dirtyRef.current = true
    setSaving(true)
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => flush(), 800)
  }
  const scheduleRef = useRef(schedule)
  scheduleRef.current = schedule

  // let the parent flush pending edits before switching entries; also flush
  // on unmount, and never hijack selection after we are gone
  useEffect(() => {
    mountedRef.current = true
    flushEditorRef.current = () => flushRef.current()
    return () => {
      mountedRef.current = false
      flushEditorRef.current = null
      flushRef.current()
    }
  }, [])

  // grow the textarea so the ruled paper always looks like one sheet
  useEffect(() => {
    const el = taRef.current
    if (el) {
      el.style.height = 'auto'
      el.style.height = `${Math.max(420, el.scrollHeight)}px`
    }
  }, [body])

  function setCityPersisted(v: string) {
    setCity(v)
    window.localStorage.setItem(CITY_KEY, v)
  }

  /**
   * Honest weather of the day: geocode the saved city, fetch the Open-Meteo
   * model forecast and use ONLY the row matching the entry date. If the date
   * is outside the model window we say so and leave the field blank.
   */
  async function fetchWeather() {
    const c = city.trim()
    if (!c) {
      toast({ title: 'Type a city first', description: 'The weather line is written from a real forecast for one place.' })
      return
    }
    setWeatherLoading(true)
    try {
      const geo = await api<{ results: Array<{ name: string; lat: number; lon: number }> }>(
        `/api/geocode?q=${encodeURIComponent(c)}`
      )
      const place = geo.results?.[0]
      if (!place) {
        toast({ title: 'No place found', description: `Nothing geocoded for "${c}". Try "City, Country".` })
        return
      }
      const fc = await api<{
        daily: Array<{ date: string; precipMm: number; precipProb: number | null; tMax: number | null; tMin: number | null; weatherCode: number }>
        attribution: string
      }>(`/api/watch/forecast?lat=${place.lat}&lon=${place.lon}`)
      const row = fc.daily?.find((d) => d.date === date)
      if (!row) {
        const first = fc.daily?.[0]?.date
        const last = fc.daily?.[fc.daily.length - 1]?.date
        toast({
          title: 'No forecast for this date',
          description: `The model covers ${first ?? '?'} to ${last ?? '?'}, so the diary leaves ${date} blank rather than inventing weather.`,
        })
        return
      }
      const text = `${wmoText(row.weatherCode)}, ${row.tMax !== null ? Math.round(row.tMax) : '?'} C, ${row.precipMm} mm (${fc.attribution} model forecast for ${row.date}, fetched ${todayStr()})`
      setWeatherNote(text)
      formRef.current = { ...formRef.current, weatherNote: text }
      scheduleRef.current()
    } catch (e) {
      toast({ title: 'Weather unavailable', description: e instanceof Error ? e.message : 'geocode or forecast failed', variant: 'destructive' })
    } finally {
      setWeatherLoading(false)
    }
  }

  function downloadExport(fmt: 'docx' | 'xlsx') {
    const a = document.createElement('a')
    a.href = `/api/notes/export?format=${fmt}&id=${idRef.current}`
    a.download = ''
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  const del = useMutation({
    mutationFn: () => api<{ ok: boolean }>(`/api/notes?id=${idRef.current}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['diary-notes'] })
      toast({ title: 'Entry deleted' })
      onDeleted(idRef.current ?? '')
    },
    onError: (e: Error) => toast({ title: 'Could not delete', description: e.message, variant: 'destructive' }),
  })

  const chips = parseTags(tags)

  return (
    <div className="min-w-0 flex-1 space-y-3">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="date"
          value={date}
          onChange={(e) => {
            const v = e.target.value || todayStr()
            setDate(v)
            formRef.current = { ...formRef.current, date: v }
            scheduleRef.current()
          }}
          className="w-40"
          aria-label="Entry date"
        />
        <div className="flex items-center gap-1.5" role="group" aria-label="Mood stamp">
          {Object.entries(MOOD_STAMPS).map(([m, cls]) => (
            <button
              key={m}
              type="button"
              aria-pressed={mood === m}
              onClick={() => {
                const v = mood === m ? null : m
                setMood(v)
                formRef.current = { ...formRef.current, mood: v }
                scheduleRef.current()
              }}
              className={`rounded-full border-2 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-widest transition-all ${
                mood === m ? `${cls} bg-background/60` : `${cls} opacity-45 hover:opacity-80`
              }`}
            >
              {m}
            </button>
          ))}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-pressed={italic}
          title="Serif italic (handwritten feel, uses the display serif)"
          onClick={() => {
            const v = !italic
            setItalic(v)
            window.localStorage.setItem(ITALIC_KEY, v ? '1' : '0')
          }}
        >
          <Italic className="h-4 w-4" />
        </Button>

        <span className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground">
          {saving && <><Loader2 className="h-3 w-3 animate-spin" /> saving…</>}
          {!saving && savedAt && <><Check className="h-3 w-3 text-primary" /> saved {savedAt.toLocaleTimeString()}</>}
        </span>

        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" className="gap-1.5" disabled={!idRef.current} onClick={() => downloadExport('docx')} title={idRef.current ? undefined : 'Save the entry first (autosave runs after you type)'}>
            <FileText className="h-3.5 w-3.5" /> DOCX
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" disabled={!idRef.current} onClick={() => downloadExport('xlsx')} title={idRef.current ? undefined : 'Save the entry first (autosave runs after you type)'}>
            <Sheet className="h-3.5 w-3.5" /> XLSX
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" disabled={!idRef.current} onClick={() => window.open(`/api/notes/export?format=pdf&id=${idRef.current}`, '_blank', 'noopener')} title={idRef.current ? 'Print-ready HTML: the browser print dialog makes the PDF' : 'Save the entry first (autosave runs after you type)'}>
            <Printer className="h-3.5 w-3.5" /> PDF (print)
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5 text-destructive hover:text-destructive" disabled={!idRef.current} onClick={() => setConfirmDelete(true)}>
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </Button>
        </div>
      </div>

      {/* weather + tags row */}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <CloudSun className="h-4 w-4 text-primary" />
        <Input
          value={city}
          onChange={(e) => setCityPersisted(e.target.value)}
          placeholder="City for the weather line, e.g. Wellington"
          className="w-56"
          aria-label="City for the weather of the day"
        />
        <Button variant="outline" size="sm" className="gap-1.5" onClick={fetchWeather} disabled={weatherLoading}>
          {weatherLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CloudSun className="h-3.5 w-3.5" />}
          Write weather for {date}
        </Button>
        {weatherNote && <Badge variant="secondary" className="max-w-full truncate font-normal">{weatherNote}</Badge>}
        <Input
          value={tags}
          onChange={(e) => {
            setTags(e.target.value)
            formRef.current = { ...formRef.current, tags: e.target.value }
            scheduleRef.current()
          }}
          placeholder="Tags, comma separated"
          className="ml-auto w-52"
          aria-label="Tags"
        />
      </div>
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {chips.map((t) => (
            <Badge key={t} variant="outline" className="text-[11px]">{t}</Badge>
          ))}
        </div>
      )}

      {/* the lined paper */}
      <div className="ec-notes-paper relative min-h-[480px] rounded-xl border border-amber-900/20 pl-[84px] pr-10 pb-10 pt-[28px] dark:border-amber-100/10">
        <div className="ec-notes-margin" aria-hidden />
        <p className={`ec-notes-datehead ${italic ? 'italic' : ''}`}>{longDate(date)}</p>
        <input
          className={`ec-notes-title ${italic ? 'italic' : ''}`}
          value={title}
          maxLength={200}
          placeholder="Entry title"
          onChange={(e) => {
            setTitle(e.target.value)
            formRef.current = { ...formRef.current, title: e.target.value }
            scheduleRef.current()
          }}
          aria-label="Entry title"
        />
        <textarea
          ref={taRef}
          className={`ec-notes-body ${italic ? 'italic' : ''}`}
          value={body}
          maxLength={20000}
          placeholder="Write the day. Everything autosaves 800 ms after you stop typing."
          onChange={(e) => {
            setBody(e.target.value)
            formRef.current = { ...formRef.current, body: e.target.value }
            scheduleRef.current()
          }}
          aria-label="Entry body"
        />
      </div>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this entry?</AlertDialogTitle>
            <AlertDialogDescription>
              &ldquo;{title || longDate(date)}&rdquo; will be removed permanently. Exports do not keep a copy.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => del.mutate()} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete entry
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

// ---------- main view ----------

export function NotesView() {
  const { data: session, status } = useSession()
  const qc = useQueryClient()
  const setAuthOpen = useUI((s) => s.setAuthOpen)

  const [qInput, setQInput] = useState('')
  const [q, setQ] = useState('')
  // pickedId: undefined = auto-open newest once loaded, null = fresh unsaved page,
  // string = explicitly opened entry. Derived rendering, no setState-in-effect.
  const [pickedId, setPickedId] = useState<string | null | undefined>(undefined)
  const [editorSeq, setEditorSeq] = useState(0)
  const flushEditorRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    const t = setTimeout(() => setQ(qInput.trim()), 300)
    return () => clearTimeout(t)
  }, [qInput])

  const allQ = useQuery({
    queryKey: ['diary-notes'],
    queryFn: () => api<{ notes: DiaryEntry[] }>('/api/notes'),
    enabled: status === 'authenticated',
  })
  // server-side search runs only while a query is typed (debounced), so the
  // editor always reads the full list and never vanishes when a search filters
  // the open entry out of the sidebar
  const searchedQ = useQuery({
    queryKey: ['diary-notes', 'q', q],
    queryFn: () => api<{ notes: DiaryEntry[] }>(`/api/notes?q=${encodeURIComponent(q)}`),
    enabled: status === 'authenticated' && q !== '',
  })

  const notes = allQ.data?.notes ?? []
  const searching = q !== ''
  const sidebarBase = searching ? searchedQ.data?.notes ?? [] : notes
  // client-side filter on the raw input, on top of the server q results
  const visible = useMemo(() => {
    const needle = qInput.trim().toLowerCase()
    if (!needle) return sidebarBase
    return sidebarBase.filter((n) =>
      [n.title, n.body, n.tags ?? '', n.date].some((f) => f.toLowerCase().includes(needle))
    )
  }, [sidebarBase, qInput])

  // writing stats: word counts and streak computed from the loaded entries
  // only (they refresh when the diary query refetches after autosave)
  const stats = useMemo(() => {
    const today = todayStr()
    let todayWords = 0
    let totalWords = 0
    const daysWithWords: string[] = []
    for (const n of notes) {
      const w = countWords(`${n.title} ${n.body}`)
      totalWords += w
      if (n.date === today) todayWords += w
      if (w > 0) daysWithWords.push(n.date)
    }
    return { todayWords, totalWords, streak: writingStreak(daysWithWords), isEmpty: notes.length === 0 }
  }, [notes])

  const streakText = stats.streak.days > 0
    ? `${stats.streak.days} day streak${stats.streak.includesToday ? '' : ', write today to extend'}`
    : 'no streak yet'

  const activeNote =
    pickedId === undefined ? notes[0] ?? null : notes.find((n) => n.id === pickedId) ?? null
  const highlightId = pickedId === undefined ? notes[0]?.id ?? null : pickedId

  const editorInitial: Draft | null =
    pickedId === null || (pickedId === undefined && allQ.isSuccess && notes.length === 0)
      ? { id: null, title: '', body: '', date: todayStr(), mood: null, weatherNote: null, tags: '' }
      : activeNote
        ? {
            id: activeNote.id, title: activeNote.title, body: activeNote.body, date: activeNote.date,
            mood: activeNote.mood, weatherNote: activeNote.weatherNote, tags: activeNote.tags ?? '',
          }
        : null

  function openEntry(note: DiaryEntry) {
    flushEditorRef.current?.()
    setPickedId(note.id)
    setEditorSeq((s) => s + 1)
  }

  function newEntry() {
    flushEditorRef.current?.()
    setPickedId(null)
    setEditorSeq((s) => s + 1)
  }

  const doExportAll = () => {
    const a = document.createElement('a')
    a.href = '/api/notes/export?format=xlsx&all=1'
    a.download = ''
    document.body.appendChild(a)
    a.click()
    a.remove()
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
                <BookOpen className="h-5 w-5 text-primary" /> Notes diary, sign in to write
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm text-muted-foreground">
              <p>
                A lined-paper diary for your Earth journey: one page per day, a mood stamp, the weather of the day
                from a real forecast, tags, and clean exports. Entries save to your account and nothing is faked
                while signed out, so sign in first and the page is yours.
              </p>
              <ul className="space-y-1.5">
                <li className="flex gap-2"><BookOpen className="h-4 w-4 text-primary shrink-0 mt-0.5" /> Ruled pages with autosave 800 ms after you stop typing</li>
                <li className="flex gap-2"><CloudSun className="h-4 w-4 text-primary shrink-0 mt-0.5" /> Weather of the day honestly written from the Open-Meteo model forecast</li>
                <li className="flex gap-2"><FileText className="h-4 w-4 text-primary shrink-0 mt-0.5" /> Export a page as DOCX or print-ready PDF, or the whole diary as XLSX</li>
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
      <style>{PAPER_CSS}</style>
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-4 p-4">
        {/* sidebar: search + list */}
        <aside className="w-full lg:w-72 shrink-0 flex flex-col gap-2 min-h-0">
          <div className="flex items-center gap-2">
            <Button size="sm" className="gap-1.5" onClick={newEntry}>
              <Plus className="h-3.5 w-3.5" /> New entry
            </Button>
            <Button size="sm" variant="outline" className="gap-1.5" onClick={doExportAll} disabled={notes.length === 0}>
              <Sheet className="h-3.5 w-3.5" /> Export all (XLSX)
            </Button>
          </div>
          <p className="text-[11px] leading-snug text-muted-foreground px-1">
            {stats.isEmpty
              ? 'no entries yet'
              : `today: ${stats.todayWords} words · all entries: ${stats.totalWords.toLocaleString('en-US')} words · ${streakText}`}
          </p>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              placeholder="Search title, body, tags"
              className="pl-8"
              aria-label="Search diary entries"
            />
          </div>
          <ScrollArea className="flex-1 min-h-0 pr-1">
            {allQ.isLoading || (searching && searchedQ.isLoading && !searchedQ.data) ? (
              <div className="space-y-2">
                {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12 rounded-lg" />)}
              </div>
            ) : visible.length === 0 ? (
              <p className="text-xs text-muted-foreground px-1 py-3">
                {qInput ? 'No entries match the search.' : 'No entries yet. Click New entry and start writing.'}
              </p>
            ) : (
              <ul className="space-y-1">
                {visible.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => openEntry(n)}
                      className={`w-full text-left rounded-lg border px-2.5 py-2 transition-colors ${
                        n.id === highlightId ? 'bg-accent border-primary/40' : 'hover:bg-accent/60 border-transparent'
                      }`}
                    >
                      <span className="block text-[10px] font-mono text-muted-foreground">{n.date}</span>
                      <span className="block text-sm truncate">{n.title || '(untitled)'}</span>
                      <span className="flex items-center gap-1 mt-0.5">
                        {n.mood && <Badge variant="secondary" className="text-[9px] px-1.5 py-0">{n.mood}</Badge>}
                        {parseTags(n.tags).slice(0, 2).map((t) => (
                          <Badge key={t} variant="outline" className="text-[9px] px-1.5 py-0">{t}</Badge>
                        ))}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </ScrollArea>
          <p className="text-[10px] text-muted-foreground px-1">
            {notes.length} entr{notes.length === 1 ? 'y' : 'ies'} · autosaves to the sandbox SQLite database
          </p>
        </aside>

        {/* paper + editor */}
        {editorInitial ? (
          <EntryEditor
            key={editorSeq}
            initial={editorInitial}
            flushEditorRef={flushEditorRef}
            onCreated={(id) => {
              // pin the selection so auto-follow does not jump to another entry
              setPickedId(id)
              qc.invalidateQueries({ queryKey: ['diary-notes'] })
            }}
            onDeleted={(id) => {
              const rest = notes.filter((n) => n.id !== id)
              if (rest.length > 0) openEntry(rest[0])
              else newEntry()
              qc.invalidateQueries({ queryKey: ['diary-notes'] })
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
