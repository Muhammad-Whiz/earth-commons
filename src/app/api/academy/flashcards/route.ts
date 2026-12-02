import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUserId } from '@/lib/api-guard'
import { ensureLearningTables, ensureFlashcardContent } from '@/lib/db-bootstrap'

export const dynamic = 'force-dynamic'

/**
 * Deck catalogue for the Academy flashcard study system.
 *
 * Decks are global content seeded from the Academy courses (scripts/
 * seed-academy.mjs): each deck mirrors one course and every card cites the
 * lesson it came from. Scheduling state (CardReview) is per user; guests get
 * the catalogue with zero scheduling and an honest client-side note.
 */
export async function GET() {
 try {
  await ensureLearningTables()
  await ensureFlashcardContent()
 } catch (err) {
  return NextResponse.json(
   { error: `Learning tables unavailable: ${err instanceof Error ? err.message : String(err)}` },
   { status: 500 },
  )
 }

 const userId = await requireUserId()
 const cards = await db.flashcard.findMany({
  orderBy: [{ deckSlug: 'asc' }, { order: 'asc' }],
  select: { deckSlug: true, deckTitle: true },
 })

 // group into decks preserving card order
 const seen = new Map<string, { slug: string; title: string; cardCount: number }>()
 for (const c of cards) {
  const d = seen.get(c.deckSlug)
  if (d) d.cardCount += 1
  else seen.set(c.deckSlug, { slug: c.deckSlug, title: c.deckTitle, cardCount: 1 })
 }
 const decks = Array.from(seen.values())

 if (!userId) {
  return NextResponse.json({ decks: decks.map((d) => ({ ...d, dueCount: 0, newCount: 0, signedIn: false })) })
 }

 const now = new Date()
 const [reviews, cardIds] = await Promise.all([
  db.cardReview.findMany({ where: { userId }, select: { cardId: true, dueAt: true } }),
  db.flashcard.findMany({ select: { id: true, deckSlug: true } }),
 ])
 const deckOf = new Map(cardIds.map((c) => [c.id, c.deckSlug]))
 const reviewedIds = new Set<string>()
 let dueTotal = 0
 const dueByDeck = new Map<string, number>()
 const newByDeck = new Map<string, number>()
 for (const r of reviews) {
  reviewedIds.add(r.cardId)
  const deck = deckOf.get(r.cardId)
  if (!deck) continue
  if (r.dueAt.getTime() <= now.getTime()) {
   dueTotal += 1
   dueByDeck.set(deck, (dueByDeck.get(deck) ?? 0) + 1)
  }
 }
 for (const c of cardIds) {
  if (!reviewedIds.has(c.id)) newByDeck.set(c.deckSlug, (newByDeck.get(c.deckSlug) ?? 0) + 1)
 }

 return NextResponse.json({
  signedIn: true,
  dueTotal,
  decks: decks.map((d) => ({
   ...d,
   dueCount: dueByDeck.get(d.slug) ?? 0,
   newCount: newByDeck.get(d.slug) ?? 0,
  })),
 })
}
