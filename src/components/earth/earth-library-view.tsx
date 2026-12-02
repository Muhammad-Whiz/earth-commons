'use client'

// Earth Library, open-access article reading room (OpenAlex + DOAJ + Crossref, keyless). Integration: render <EarthLibraryView /> from src/app/page.tsx for dept id 'library'.

import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/hooks/use-toast'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import {
 Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
 DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
 BookmarkCheck, BookmarkPlus, BookOpen, ChevronLeft, ChevronRight, Copy, ExternalLink, Library,
 Loader2, Quote, Search, Trash2, TriangleAlert,
} from 'lucide-react'
import type { LibraryItem, LibrarySearchResponse, LibrarySource } from '@/components/earth/earth-library-types'

// ---------- collection presets (canned, peer-vetted search strings) ----------

const PRESETS: Array<{ label: string; q: string }> = [
 { label: 'Geography & GIS', q: 'geographic information systems' },
 { label: 'Climate Change', q: 'climate change impacts adaptation' },
 { label: 'Volcanoes', q: 'volcanic eruption hazards' },
 { label: 'Natural Hazards', q: 'natural hazard risk reduction' },
 { label: 'Remote Sensing', q: 'satellite remote sensing land cover' },
 { label: 'Water Resources', q: 'water resources management hydrology' },
 { label: 'Urban Planning', q: 'urban planning land use' },
 { label: 'Earth Science Education', q: 'earth science education teaching' },
]

const SOURCE_BADGE: Record<LibrarySource, string> = {
 openalex: 'OpenAlex',
 doaj: 'DOAJ',
 crossref: 'Crossref',
}

const SOURCE_TOTAL_LABEL: Record<string, string> = {
 openalex: 'OpenAlex',
 doaj: 'DOAJ',
 crossref: 'Crossref',
}

// ---------- citation builders ----------

function slugKey(item: LibraryItem): string {
 const surname = (item.authors[0] ?? 'unknown').split(' ').slice(-1)[0].toLowerCase().replace(/[^a-z]/g, '')
 const firstWord = item.title.split(/\s+/)[0]?.toLowerCase().replace(/[^a-z]/g, '') ?? ''
 const key = `${surname || 'unknown'}${item.year ?? 'nd'}${firstWord}`
 return key || 'earthcommons'
}

function toApa(item: LibraryItem): string {
 const authors = item.authors.length ? item.authors.join(', ') : 'Unknown author(s)'
 const year = item.year ? `(${item.year})` : '(n.d.)'
 const venue = item.venue ? ` ${item.venue}.` : ''
 const doi = item.doi ? ` https://doi.org/${item.doi}` : ''
 return `${authors} ${year} ${item.title}.${venue}${doi}`.replace(/\s+/g, ' ').trim()
}

function toBibtex(item: LibraryItem): string {
 const fields = [
 `title = {${item.title}}`,
 item.authors.length ? `author = {${item.authors.join(' and ')}}` : null,
 item.year ? `year = {${item.year}}` : null,
 item.venue ? `journal = {${item.venue}}` : null,
 item.doi ? `doi = {${item.doi}}` : null,
 item.pdfUrl || item.url ? `url = {${item.pdfUrl ?? item.url}}` : null,
 typeof item.citations === 'number'
 ? `note = {${item.source} record, cited by ${item.citations}}`
 : null,
 ].filter((f): f is string => f !== null)
 return `@article{${slugKey(item)},\n ${fields.join(',\n ')},\n}`
}

async function copyText(text: string): Promise<boolean> {
 try {
 await navigator.clipboard.writeText(text)
 return true
 } catch {
 // clipboard API can be unavailable (permissions / insecure context), honest fallback
 try {
 const ta = document.createElement('textarea')
 ta.value = text
 ta.style.position = 'fixed'
 ta.style.opacity = '0'
 document.body.appendChild(ta)
 ta.select()
 const ok = document.execCommand('copy')
 document.body.removeChild(ta)
 return ok
 } catch {
 return false
 }
 }
}

function totalsLine(data: LibrarySearchResponse): string {
 const parts = Object.entries(data.totals).map(
 ([k, v]) => `${SOURCE_TOTAL_LABEL[k] ?? k} ${(v as number).toLocaleString()}`
 )
 return parts.length ? parts.join(' · ') : 'match counts not reported'
}

// ---------- reading shelf (browser-local reading list, no account needed) ----------

interface ShelfEntry {
 id: string
 title: string
 year?: number
 doi?: string
 openalexId?: string
 source: LibrarySource
}

const SHELF_KEY = 'ec-library-shelf'

/** Stable identity: DOI when present, otherwise the per-source record id. */
function shelfKeyOf(e: { doi?: string; source: LibrarySource; id: string }): string {
 return e.doi ? `doi:${e.doi}` : `${e.source}:${e.id}`
}

function readShelf(): ShelfEntry[] {
 try {
 const raw = window.localStorage.getItem(SHELF_KEY)
 if (!raw) return []
 const parsed: unknown = JSON.parse(raw)
 if (!Array.isArray(parsed)) return []
 return parsed.filter((e): e is ShelfEntry => {
 if (!e || typeof e !== 'object') return false
 const r = e as Partial<ShelfEntry>
 return typeof r.id === 'string' && typeof r.title === 'string'
 })
 } catch {
 // corrupted entry or storage unavailable: start with an empty shelf
 return []
 }
}

function persistShelf(entries: ShelfEntry[]): boolean {
 try {
 window.localStorage.setItem(SHELF_KEY, JSON.stringify(entries))
 return true
 } catch {
 return false
 }
}

export function EarthLibraryView() {
 const [query, setQuery] = useState('')
 const [source, setSource] = useState<'all' | 'openalex' | 'doaj' | 'crossref'>('all')
 const [activeQuery, setActiveQuery] = useState('')
 const [page, setPage] = useState(1)
 const [data, setData] = useState<LibrarySearchResponse | null>(null)
 const [loading, setLoading] = useState(false)
 const [error, setError] = useState<string | null>(null)
 const [expanded, setExpanded] = useState<Set<string>>(new Set())
 const [shelf, setShelf] = useState<ShelfEntry[]>([])

 // shelf lives in localStorage only, loaded after mount so the first markup stays stable
 useEffect(() => {
 setShelf(readShelf())
 }, [])

 const runSearch = useCallback(async (q: string, src: string, pg: number) => {
 setLoading(true)
 setError(null)
 try {
 const res = await fetch(
 `/api/library/articles?q=${encodeURIComponent(q)}&source=${src}&page=${pg}`
 )
 const json: unknown = await res.json().catch(() => null)
 if (!res.ok) {
 const msg =
 json && typeof json === 'object' && 'error' in json && typeof (json as { error: unknown }).error === 'string'
 ? (json as { error: string }).error
 : `Request failed (${res.status})`
 setError(msg)
 setData(null)
 } else {
 setData(json as LibrarySearchResponse)
 }
 } catch (e) {
 setError(e instanceof Error ? e.message : 'Network error, could not reach the library API.')
 setData(null)
 } finally {
 setLoading(false)
 }
 }, [])

 const submit = useCallback(
 (e?: React.FormEvent) => {
 e?.preventDefault()
 const q = query.trim()
 if (q.length < 2) {
 setError('Query too short, enter at least 2 characters.')
 setData(null)
 return
 }
 setActiveQuery(q)
 setPage(1)
 setExpanded(new Set())
 void runSearch(q, source, 1)
 },
 [query, source, runSearch]
 )

 const applyPreset = useCallback(
 (q: string) => {
 setQuery(q)
 setActiveQuery(q)
 setPage(1)
 setExpanded(new Set())
 void runSearch(q, source, 1)
 },
 [source, runSearch]
 )

 const changeSource = useCallback(
 (v: string) => {
 const src = v as typeof source
 setSource(src)
 if (activeQuery) {
 setPage(1)
 setExpanded(new Set())
 void runSearch(activeQuery, src, 1)
 }
 },
 [activeQuery, runSearch]
 )

 const goToPage = useCallback(
 (p: number) => {
 if (!activeQuery) return
 setPage(p)
 setExpanded(new Set())
 void runSearch(activeQuery, source, p)
 },
 [activeQuery, source, runSearch]
 )

 const toggleAbstract = useCallback((id: string) => {
 setExpanded((s) => {
 const next = new Set(s)
 if (next.has(id)) next.delete(id)
 else next.add(id)
 return next
 })
 }, [])

 async function copyCitation(item: LibraryItem) {
 const ok = await copyText(toApa(item))
 if (ok) {
 toast({ title: 'Citation copied', description: 'APA-style reference is on your clipboard.' })
 } else {
 toast({ title: 'Copy failed', description: 'Clipboard unavailable in this browser context.', variant: 'destructive' })
 }
 }

 async function copyBibtex(item: LibraryItem) {
 const ok = await copyText(toBibtex(item))
 if (ok) {
 toast({ title: 'BibTeX copied', description: `Entry @${slugKey(item)} is on your clipboard.` })
 } else {
 toast({ title: 'Copy failed', description: 'Clipboard unavailable in this browser context.', variant: 'destructive' })
 }
 }

 function onShelf(item: LibraryItem): boolean {
 return shelf.some((e) => shelfKeyOf(e) === shelfKeyOf(item))
 }

 function removeShelfEntry(key: string) {
 const next = shelf.filter((e) => shelfKeyOf(e) !== key)
 if (persistShelf(next)) {
 setShelf(next)
 toast({ title: 'Removed from your shelf' })
 } else {
 toast({ title: 'Could not update the shelf', description: 'Browser storage is unavailable.', variant: 'destructive' })
 }
 }

 function toggleShelf(item: LibraryItem) {
 if (onShelf(item)) {
 removeShelfEntry(shelfKeyOf(item))
 return
 }
 // only the fields the API actually returned are stored, nothing is invented
 const entry: ShelfEntry = {
 id: item.id,
 title: item.title,
 year: item.year,
 doi: item.doi,
 openalexId: item.source === 'openalex' ? item.id : undefined,
 source: item.source,
 }
 const next = [...shelf, entry]
 if (persistShelf(next)) {
 setShelf(next)
 toast({ title: 'Saved to your shelf', description: 'Find it under My shelf near the search box.' })
 } else {
 toast({ title: 'Could not update the shelf', description: 'Browser storage is unavailable.', variant: 'destructive' })
 }
 }

 return (
 <div className="flex-1 flex flex-col min-h-0 px-2 sm:px-4 pb-4 gap-3">
 {/* search header */}
 <div className="shrink-0 space-y-2">
 <form onSubmit={submit} className="flex flex-col sm:flex-row gap-2">
 <Input
 value={query}
 onChange={(e) => setQuery(e.target.value)}
 placeholder="Search open-access literature, e.g. mangrove carbon storage"
 aria-label="Search scholarly articles"
 className="h-9 flex-1"
 />
 <div className="flex gap-2">
 <Select value={source} onValueChange={changeSource}>
 <SelectTrigger aria-label="Literature source" className="h-9 w-[150px] focus:ring-1">
 <SelectValue />
 </SelectTrigger>
 <SelectContent>
 <SelectItem value="all">All sources</SelectItem>
 <SelectItem value="openalex">OpenAlex</SelectItem>
 <SelectItem value="doaj">DOAJ</SelectItem>
 <SelectItem value="crossref">Crossref</SelectItem>
 </SelectContent>
 </Select>
 <Button type="submit" size="sm" className="h-9 px-3" disabled={loading}>
 {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
 Search
 </Button>
 </div>
 </form>
 <div className="flex items-center gap-2">
 <p className="text-[11px] text-muted-foreground flex items-center gap-1.5 flex-1 min-w-0">
 <Library className="h-3 w-3 text-primary" aria-hidden />
 <span className="truncate">Open-access literature · 300M+ works indexed</span>
 </p>
 <DropdownMenu>
 <DropdownMenuTrigger asChild>
 <Button
 variant="outline"
 size="sm"
 className="h-7 text-[11px] rounded-full px-3 gap-1 shrink-0"
 aria-label={`My shelf, ${shelf.length} saved works`}
 >
 <BookmarkPlus className="h-3 w-3" aria-hidden />
 My shelf ({shelf.length})
 </Button>
 </DropdownMenuTrigger>
 <DropdownMenuContent align="end" className="w-80 max-h-72 overflow-y-auto">
 {shelf.length === 0 ? (
 <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
 Your shelf is empty. Bookmark any result below and it is kept in this browser only.
 </DropdownMenuLabel>
 ) : (
 <>
 <DropdownMenuLabel className="text-xs">
 Saved works ({shelf.length}), stored in this browser only
 </DropdownMenuLabel>
 {shelf.map((entry) => (
 <div key={shelfKeyOf(entry)} className="px-2 py-2 border-t first:border-t-0 space-y-1">
 <p className="text-xs font-medium leading-snug line-clamp-2">{entry.title}</p>
 <div className="flex items-center gap-2 min-w-0">
 <span className="text-[10px] text-muted-foreground shrink-0">{entry.year ?? 'n.d.'}</span>
 {entry.doi ? (
 <a
 href={`https://doi.org/${entry.doi}`}
 target="_blank"
 rel="noreferrer"
 className="text-[10px] text-primary hover:underline inline-flex items-center gap-0.5"
 >
 Open DOI <ExternalLink className="h-2.5 w-2.5" aria-hidden />
 </a>
 ) : (
 <span className="text-[10px] text-muted-foreground">No DOI on this record</span>
 )}
 <span className="flex-1" />
 <button
 type="button"
 className="text-muted-foreground hover:text-destructive shrink-0"
 aria-label={`Remove ${entry.title} from your shelf`}
 onClick={() => removeShelfEntry(shelfKeyOf(entry))}
 >
 <Trash2 className="h-3 w-3" aria-hidden />
 </button>
 </div>
 </div>
 ))}
 </>
 )}
 </DropdownMenuContent>
 </DropdownMenu>
 </div>
 </div>

 {/* collection presets */}
 <div className="shrink-0 flex flex-wrap gap-1.5" role="group" aria-label="Collection presets">
 {PRESETS.map((p) => (
 <Button
 key={p.label}
 variant="outline"
 size="sm"
 className="h-7 text-[11px] rounded-full px-3"
 disabled={loading}
 onClick={() => applyPreset(p.q)}
 >
 {p.label}
 </Button>
 ))}
 </div>

 {/* honest partial-failure notice */}
 {data && data.sourceErrors.length > 0 && (
 <Alert className="shrink-0 border-amber-600/40 bg-amber-500/10">
 <TriangleAlert className="h-4 w-4 text-amber-700 dark:text-amber-400" />
 <AlertTitle className="text-sm text-amber-800 dark:text-amber-300">Partial results</AlertTitle>
 <AlertDescription className="text-xs text-amber-800/90 dark:text-amber-400/90">
 {data.sourceErrors.join(', ')} did not answer, so this page is incomplete, not a full
 picture of the literature for this query.
 </AlertDescription>
 </Alert>
 )}

 {/* honest error state */}
 {error && !loading && (
 <Alert variant="destructive" className="shrink-0">
 <TriangleAlert className="h-4 w-4" />
 <AlertTitle className="text-sm">Search failed</AlertTitle>
 <AlertDescription className="text-xs">
 {error}, adjust the query or try again; nothing is fabricated.
 </AlertDescription>
 </Alert>
 )}

 {/* results / honest states */}
 <div className="flex-1 min-h-0 overflow-y-auto scroll-slim" aria-live="polite">
 {loading ? (
 <div className="space-y-3" data-testid="library-skeletons">
 {[0, 1, 2, 3].map((i) => (
 <Card key={i}>
 <CardContent className="p-4 space-y-2">
 <Skeleton className="h-4 w-3/4" />
 <Skeleton className="h-3 w-1/2" />
 <Skeleton className="h-3 w-1/3" />
 </CardContent>
 </Card>
 ))}
 </div>
 ) : error ? (
 null /* error alert already shown above */
 ) : !data ? (
 <div className="h-full flex items-center justify-center">
 <div className="text-center max-w-md space-y-2 py-10">
 <BookOpen className="h-8 w-8 mx-auto text-primary" aria-hidden />
 <p className="text-sm font-medium">Earth Library, open-access reading room</p>
 <p className="text-xs text-muted-foreground">
 Search scholarly works from OpenAlex, DOAJ and Crossref, free, keyless, open APIs.
 Every result is attributed to its source; when a source is down we say so instead of
 inventing metadata. Pick a collection above or type your own query.
 </p>
 </div>
 </div>
 ) : data.items.length === 0 ? (
 <div className="py-10 text-center">
 <p className="text-sm text-muted-foreground">
 No open-access works found for this query, try a broader term or another source.
 </p>
 </div>
 ) : (
 <div className="space-y-3">
 <p className="text-[11px] text-muted-foreground px-0.5">
 {data.items.length} works on page {data.page} · matched: {totalsLine(data)} · fetched{' '}
 {new Date(data.fetchedAt).toLocaleTimeString()} · deduplicated across sources
 </p>
 {data.items.map((item) => (
 <Card key={`${item.source}-${item.id}`}>
 <CardContent className="p-4 space-y-2">
 <p className="text-sm font-medium leading-snug line-clamp-2">{item.title}</p>
 <p className="text-xs text-muted-foreground truncate">
 {item.authors.length
 ? item.authors.slice(0, 3).join(', ') +
 (item.authors.length > 3 ? ` +${item.authors.length - 3} more` : '')
 : 'Unknown author(s)'}
 </p>
 <p className="text-xs text-muted-foreground truncate">
 {item.year ?? 'n.d.'}
 {item.venue ? ` · ${item.venue}` : ''}
 </p>
 <div className="flex flex-wrap items-center gap-1.5">
 {typeof item.citations === 'number' && (
 <Badge variant="secondary" className="text-[10px] h-5 px-1.5 gap-0.5">
 <Quote className="h-3 w-3" aria-hidden />
 {item.citations.toLocaleString()}
 </Badge>
 )}
 <Badge variant="outline" className="text-[10px] h-5 px-1.5 font-normal">
 {SOURCE_BADGE[item.source]}
 </Badge>
 {item.pdfUrl && (
 <Badge
 variant="outline"
 className="text-[10px] h-5 px-1.5 font-normal border-emerald-700/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
 >
 Open access
 </Badge>
 )}
 {item.topics.slice(0, 3).map((t) => (
 <Badge key={t} variant="outline" className="text-[10px] h-5 px-1.5 font-normal max-w-40 truncate">
 {t}
 </Badge>
 ))}
 </div>
 {item.abstract && (
 <div className="space-y-1">
 <p
 className={
 expanded.has(item.id)
 ? 'text-xs text-muted-foreground whitespace-pre-line'
 : 'text-xs text-muted-foreground line-clamp-3'
 }
 >
 {item.abstract}
 </p>
 {item.abstract.length > 260 && (
 <button
 type="button"
 className="text-[11px] font-medium text-primary hover:underline"
 onClick={() => toggleAbstract(item.id)}
 >
 {expanded.has(item.id) ? 'Show less' : 'Show more'}
 </button>
 )}
 </div>
 )}
 <div className="flex flex-wrap gap-1.5 pt-0.5">
 {item.pdfUrl || item.url ? (
 <Button variant="outline" size="sm" className="h-7 text-xs" asChild>
 <a href={item.pdfUrl ?? item.url} target="_blank" rel="noreferrer">
 <BookOpen className="h-3 w-3 mr-1" aria-hidden />
 Read
 <ExternalLink className="h-2.5 w-2.5 ml-1 text-muted-foreground" aria-hidden />
 </a>
 </Button>
 ) : (
 <Button variant="outline" size="sm" className="h-7 text-xs" disabled>
 <BookOpen className="h-3 w-3 mr-1" aria-hidden />
 No open-access copy
 </Button>
 )}
 <Button
 variant="outline"
 size="sm"
 className="h-7 text-xs"
 onClick={() => void copyCitation(item)}
 >
 <Copy className="h-3 w-3 mr-1" aria-hidden />
 Copy citation
 </Button>
 <Button
 variant="outline"
 size="sm"
 className="h-7 text-xs"
 onClick={() => void copyBibtex(item)}
 >
 <Copy className="h-3 w-3 mr-1" aria-hidden />
 Copy BibTeX
 </Button>
 <Button
 variant="outline"
 size="sm"
 className="h-7 text-xs"
 aria-pressed={onShelf(item)}
 aria-label={onShelf(item) ? `Remove ${item.title} from your shelf` : `Save ${item.title} to your shelf`}
 onClick={() => toggleShelf(item)}
 >
 {onShelf(item) ? (
 <>
 <BookmarkCheck className="h-3 w-3 mr-1" aria-hidden /> On shelf
 </>
 ) : (
 <>
 <BookmarkPlus className="h-3 w-3 mr-1" aria-hidden /> Save to shelf
 </>
 )}
 </Button>
 </div>
 </CardContent>
 </Card>
 ))}
 </div>
 )}
 </div>

 {/* pagination */}
 {data && data.items.length > 0 && !loading && (
 <div className="shrink-0 flex items-center justify-between gap-2">
 <Button
 variant="outline"
 size="sm"
 className="h-8 text-xs"
 onClick={() => goToPage(page - 1)}
 disabled={page <= 1}
 >
 <ChevronLeft className="h-3.5 w-3.5 mr-1" aria-hidden />
 Prev
 </Button>
 <span className="text-xs text-muted-foreground" aria-live="polite">
 Page {page}
 </span>
 <Button
 variant="outline"
 size="sm"
 className="h-8 text-xs"
 onClick={() => goToPage(page + 1)}
 disabled={data.items.length < data.pageSize}
 >
 Next
 <ChevronRight className="h-3.5 w-3.5 ml-1" aria-hidden />
 </Button>
 </div>
 )}

 {/* attribution footer */}
 <footer className="shrink-0 text-[10px] text-muted-foreground border-t pt-2">
 Data: OpenAlex · DOAJ · Crossref, free, open APIs. Full texts open at publishers&rsquo;
 open-access links; EARTH COMMONS hosts no PDFs.
 </footer>
 </div>
 )
}
