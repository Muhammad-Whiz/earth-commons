'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import {
 ArrowLeft, BookMarked, Brain, CheckCircle2, Flame, Layers3, Loader2, RotateCcw, Signal,
} from 'lucide-react'
import { intervalHint, type Grade, type ScheduleState } from '@/lib/sm2'

interface DeckSummary {
 slug: string
 title: string
 cardCount: number
 dueCount: number
 newCount: number
}

interface ReviewState {
 ease: number
 intervalDays: number
 repetitions: number
 lapses: number
 dueAt: string
}

interface StudyCard {
 id: string
 front: string
 back: string
 source: string
 review: ReviewState | null
}

/**
 * Academy flashcards: SM-2 spaced repetition over decks distilled from the
 * Academy courses. Every card cites the lesson it came from; the schedule is
 * persisted server-side per signed-in user (guests can browse but the grade
 * buttons are disabled with an honest note, scheduling without storage
 * would be theatre).
 *
 * Session flow: build a queue of due-or-new cards, flip to reveal, grade with
 * the four buttons (hints show the interval each grade would schedule), a
 * failed card re-enters the same queue after 10 minutes. The server is the
 * authority: it recomputes SM-2 from the stored state on every grade.
 */
export function FlashcardsView() {
 const { data: session } = useSession()
 const signedIn = Boolean(session?.user)
 const [decks, setDecks] = useState<DeckSummary[] | null>(null)
 const [dueTotal, setDueTotal] = useState(0)
 const [activeDeck, setActiveDeck] = useState<DeckSummary | null>(null)
 const [cards, setCards] = useState<StudyCard[] | null>(null)
 const [queue, setQueue] = useState<number[]>([]) // indexes into cards
 const [pos, setPos] = useState(0)
 const [flipped, setFlipped] = useState(false)
 const [graded, setGraded] = useState(0)
 const [againCount, setAgainCount] = useState(0)
 const [saving, setSaving] = useState(false)
 const [error, setError] = useState<string | null>(null)
 const [done, setDone] = useState(false)
 const loadToken = useRef(0)

 const loadDecks = useCallback(async () => {
 try {
 const res = await fetch('/api/academy/flashcards')
 if (res.ok) {
 const data = await res.json()
 setDecks(data.decks ?? [])
 setDueTotal(data.dueTotal ?? 0)
 }
 } catch {
 setDecks([])
 }
 }, [])

 useEffect(() => {
 loadDecks()
 }, [loadDecks, signedIn])

 const openDeck = useCallback(async (deck: DeckSummary) => {
 const token = ++loadToken.current
 setActiveDeck(deck)
 setCards(null)
 setDone(false)
 setError(null)
 setFlipped(false)
 setPos(0)
 setGraded(0)
 setAgainCount(0)
 try {
 const res = await fetch(`/api/academy/flashcards/deck/${deck.slug}`)
 if (!res.ok) {
 if (token === loadToken.current) setError(res.status === 404 ? 'Deck not found' : 'Failed to load deck')
 return
 }
 const data = await res.json()
 if (token !== loadToken.current) return
 const list: StudyCard[] = data.cards ?? []
 setCards(list)
 // study queue: due first (oldest dueAt), then new cards, in deck order
 const now = Date.now()
 const idx = list.map((_, i) => i)
 const due = idx.filter((i) => list[i].review && new Date(list[i].review!.dueAt).getTime() <= now)
 const fresh = idx.filter((i) => !list[i].review)
 setQueue([...due, ...fresh])
 } catch {
 if (token === loadToken.current) setError('Network error')
 }
 }, [])

 function backToDecks() {
 setActiveDeck(null)
 setCards(null)
 setDone(false)
 loadDecks()
 }

 async function grade(g: Grade) {
 if (!cards || queue.length === 0) return
 const cardIdx = queue[pos]
 const card = cards[cardIdx]
 setSaving(true)
 setError(null)
 try {
 const res = await fetch('/api/academy/flashcards/review', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ cardId: card.id, grade: g }),
 })
 const data = await res.json()
 if (!res.ok) {
 setError(data.error ?? 'Failed to save review')
 return
 }
 // update local state so the card shows its new schedule
 setCards((prev) => {
 if (!prev) return prev
 const next = [...prev]
 next[cardIdx] = { ...next[cardIdx], review: {
 ease: data.ease, intervalDays: data.intervalDays, repetitions: data.repetitions, lapses: data.lapses, dueAt: data.dueAt,
 } }
 return next
 })
 setGraded((n) => n + 1)
 if (g === 0) {
 setAgainCount((n) => n + 1)
 // failed card re-enters the queue at the end (relearn after 10 min)
 setQueue((q) => [...q, cardIdx])
 }
 // advance; when the queue is exhausted the session is complete
 if (pos + 1 >= queue.length) {
 setDone(true)
 } else {
 setPos((p) => p + 1)
 setFlipped(false)
 }
 } catch {
 setError('Network error')
 } finally {
 setSaving(false)
 }
 }

 if (decks === null) {
 return (
 <div className="flex-1 flex items-center justify-center">
 <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
 </div>
 )
 }

 // ---------- deck study ----------
 if (activeDeck && cards) {
 const currentIdx = queue[pos]
 const card = cards[currentIdx]
 const total = queue.length
 const prev: ScheduleState | null = card?.review
 ? { ease: card.review.ease, intervalDays: card.review.intervalDays, repetitions: card.review.repetitions, lapses: card.review.lapses }
 : null
 const dueNow = card?.review ? new Date(card.review.dueAt).getTime() <= Date.now() : true
 return (
 <div className="flex-1 min-h-0 overflow-y-auto scroll-slim px-2 sm:px-4 pb-6">
 <div className="max-w-2xl mx-auto space-y-4">
 <div className="flex items-center gap-2">
 <Button variant="ghost" size="sm" onClick={backToDecks} className="gap-1.5 -ml-2">
 <ArrowLeft className="h-4 w-4" /> All decks
 </Button>
 <span className="ml-auto text-xs text-muted-foreground">
 {done ? 'session complete' : `card ${Math.min(pos + 1, total)} of ${total} in queue`}
 </span>
 </div>

 <div>
 <h2 className="text-base font-semibold flex items-center gap-2">
 <BookMarked className="h-4 w-4 text-primary" /> {activeDeck.title}
 </h2>
 <p className="text-xs text-muted-foreground mt-1">
 Deck distilled from the matching Academy course; every card cites its lesson.
 </p>
 </div>

 {done ? (
 <Card className="border-primary/40">
 <CardHeader className="pb-1">
 <CardTitle className="text-sm flex items-center gap-2">
 <CheckCircle2 className="h-4 w-4 text-primary" /> Session summary
 </CardTitle>
 </CardHeader>
 <CardContent className="space-y-2 text-sm">
 <p>
 {graded} card{graded === 1 ? '' : 's'} reviewed, {againCount} sent back to relearn
 {againCount > 0 ? ' (they return after 10 minutes, so grade them again today)' : ''}.
 </p>
 <p className="text-xs text-muted-foreground">
 Next reviews are scheduled by SM-2 on the server; the deck list shows when cards come due.
 Come back tomorrow and the due counts will have moved.
 </p>
 <Button size="sm" variant="outline" onClick={backToDecks} className="gap-1.5">
 <RotateCcw className="h-3.5 w-3.5" /> Back to decks
 </Button>
 </CardContent>
 </Card>
 ) : card ? (
 <Card
 role="button"
 tabIndex={0}
 aria-label={flipped ? 'Flashcard answer side, activate to flip back' : 'Flashcard question side, activate to reveal answer'}
 className="min-h-[220px] cursor-pointer select-none hover:border-primary/50 transition-colors"
 onClick={() => setFlipped((f) => !f)}
 onKeyDown={(e) => {
 if (e.key === 'Enter' || e.key === ' ') {
 e.preventDefault()
 setFlipped((f) => !f)
 }
 }}
 >
 <CardHeader className="pb-1">
 <CardTitle className="text-xs text-muted-foreground flex items-center justify-between">
 <span className="flex items-center gap-1.5">
 <Brain className="h-3.5 w-3.5 text-primary" />
 {flipped ? 'Answer' : 'Question'}
 </span>
 <span className="flex items-center gap-1.5 normal-case">
 {card.review ? (
 <>
 <Signal className="h-3 w-3" /> ease {card.review.ease.toFixed(2)} · rep {card.review.repetitions}
 {card.review.lapses > 0 && ` · ${card.review.lapses} lapse${card.review.lapses === 1 ? '' : 's'}`}
 {dueNow ? ' · due now' : ` · due ${new Date(card.review.dueAt).toLocaleDateString()}`}
 </>
 ) : 'new card'}
 </span>
 </CardTitle>
 </CardHeader>
 <CardContent className="space-y-3">
 <p className="text-sm font-medium leading-relaxed">{card.front}</p>
 {flipped && (
 <div className="border-t pt-3 space-y-2">
 <p className="text-sm leading-relaxed text-foreground/90">{card.back}</p>
 <p className="text-[10px] text-muted-foreground italic">from lesson: {card.source}</p>
 </div>
 )}
 {!flipped && (
 <p className="text-[11px] text-muted-foreground">Tap or press Enter to reveal the answer.</p>
 )}
 </CardContent>
 </Card>
 ) : (
 <Card><CardContent className="text-sm text-muted-foreground py-6 text-center">Queue is empty.</CardContent></Card>
 )}

 {!done && card && (
 <div>
 {flipped ? (
 <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
 {([0, 1, 2, 3] as Grade[]).map((g) => {
 const labels = ['Again', 'Hard', 'Good', 'Easy']
 const styles = [
 'border-destructive/60 text-destructive hover:bg-destructive/10',
 '', '', '',
 ]
 return (
 <Button
 key={g}
 variant="outline"
 size="sm"
 disabled={saving || !signedIn}
 className={`flex-col h-auto py-2 gap-0.5 ${styles[g]}`}
 onClick={() => void grade(g)}
 aria-label={`Grade ${labels[g]}: schedules ${intervalHint(prev, g)}`}
 >
 <span className="text-xs font-medium">{labels[g]}</span>
 <span className="text-[10px] text-muted-foreground">{intervalHint(prev, g)}</span>
 </Button>
 )
 })}
 </div>
 ) : (
 <Button className="w-full" size="sm" onClick={() => setFlipped(true)}>
 Reveal answer
 </Button>
 )}
 {!signedIn && (
 <p className="text-[11px] text-muted-foreground mt-2">
 Sign in to grade cards: review scheduling is stored per account, so grading without an
 account would pretend to remember. Browsing the decks is still fully open.
 </p>
 )}
 {saving && (
 <p className="text-[11px] text-muted-foreground mt-2 flex items-center gap-1">
 <Loader2 className="h-3 w-3 animate-spin" /> saving review on the server
 </p>
 )}
 {error && <p className="text-xs text-destructive mt-2">{error}</p>}
 </div>
 )}

 <Card>
 <CardContent className="p-3 space-y-2">
 <div className="flex items-center justify-between text-xs text-muted-foreground">
 <span>Session progress</span>
 <span>{graded} graded · {Math.max(0, queue.length - pos - (done ? 0 : 1))} left in queue</span>
 </div>
 <Progress value={total > 0 ? (graded / (graded + Math.max(0, queue.length - pos - (done ? 0 : 1)))) * 100 : 0} className="h-1.5" />
 <p className="text-[10px] text-muted-foreground">
 Schedule: fail returns a card in 10 minutes; hard grows the interval 1.2x; good follows the
 SM-2 ladder (1d, 6d, then interval x ease); easy adds a 1.3x boost. Ease is clamped 1.3 to 2.8.
 </p>
 </CardContent>
 </Card>
 </div>
 </div>
 )
 }

 // ---------- deck grid ----------
 const sorted = [...decks].sort((a, b) => (b.dueCount + b.newCount) - (a.dueCount + a.newCount))

 return (
 <div className="space-y-4">
 <div>
 <h2 className="text-sm font-semibold flex items-center gap-2">
 <Brain className="h-4 w-4 text-primary" /> Flashcards
 {signedIn && dueTotal > 0 && (
 <Badge variant="default" className="gap-1"><Flame className="h-3 w-3" /> {dueTotal} due now</Badge>
 )}
 </h2>
 <p className="text-xs text-muted-foreground mt-1">
 Spaced repetition (SM-2) over decks distilled from the courses. One deck per course, every
 card cites the lesson it came from.
 </p>
 </div>

 {sorted.length === 0 && (
 <Card>
 <CardContent className="py-6 text-center text-sm text-muted-foreground">
 No decks yet: run the academy seed to load them.
 </CardContent>
 </Card>
 )}

 <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
 {sorted.map((d) => (
 <Card
 key={d.slug}
 className="cursor-pointer hover:border-primary/50 transition-colors min-w-0"
 role="button"
 tabIndex={0}
 aria-label={`Open deck ${d.title}, ${d.cardCount} cards${d.dueCount > 0 ? `, ${d.dueCount} due` : ''}`}
 onClick={() => void openDeck(d)}
 onKeyDown={(e) => {
 if (e.key === 'Enter' || e.key === ' ') {
 e.preventDefault()
 void openDeck(d)
 }
 }}
 >
 <CardHeader className="pb-1">
 <CardTitle className="text-sm flex items-start justify-between gap-2 min-w-0">
 <span className="truncate min-w-0" title={d.title}>{d.title}</span>
 <span className="shrink-0 flex items-center gap-1.5">
 {d.dueCount > 0 && <Badge variant="default">{d.dueCount} due</Badge>}
 {!signedIn && <Badge variant="outline" className="gap-1"><Layers3 className="h-3 w-3" /> browse</Badge>}
 </span>
 </CardTitle>
 </CardHeader>
 <CardContent>
 <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
 <span>{d.cardCount} cards</span>
 {signedIn && d.newCount > 0 && <span>{d.newCount} new</span>}
 <span className="truncate">{d.slug.replace(/-l[123]$/, '').replace(/-/g, ' ')}</span>
 </div>
 </CardContent>
 </Card>
 ))}
 </div>
 </div>
 )
}
