import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUserId } from '@/lib/api-guard'
import { ensureLearningTables, ensureFlashcardContent } from '@/lib/db-bootstrap'

export const dynamic = 'force-dynamic'

/**
 * Cards of one deck, with the caller's scheduling state attached when
 * signed in. The answer key (back) is included up front: flashcards are for
 * self-assessment, not server-graded, so hiding the answer would only add
 * latency without honesty benefits.
 */
export async function GET(
 _req: NextRequest,
 { params }: { params: Promise<{ deck: string }> },
) {
 const { deck } = await params
 if (!/^[a-z0-9-]{3,64}$/.test(deck)) {
  return NextResponse.json({ error: 'Invalid deck id' }, { status: 400 })
 }

 try {
  await ensureLearningTables()
  await ensureFlashcardContent()
 } catch (err) {
  return NextResponse.json(
   { error: `Learning tables unavailable: ${err instanceof Error ? err.message : String(err)}` },
   { status: 500 },
  )
 }

 const cards = await db.flashcard.findMany({
  where: { deckSlug: deck },
  orderBy: { order: 'asc' },
 })
 if (cards.length === 0) {
  return NextResponse.json({ error: 'Deck not found' }, { status: 404 })
 }

 const userId = await requireUserId()
 if (!userId) {
  return NextResponse.json({
   signedIn: false,
   deck,
   cards: cards.map((c) => ({
    id: c.id, front: c.front, back: c.back, source: c.source, order: c.order, review: null,
   })),
  })
 }

 const reviews = await db.cardReview.findMany({
  where: { userId, cardId: { in: cards.map((c) => c.id) } },
 })
 const byCard = new Map(reviews.map((r) => [r.cardId, r]))
 return NextResponse.json({
  signedIn: true,
  deck,
  cards: cards.map((c) => {
   const r = byCard.get(c.id)
   return {
    id: c.id, front: c.front, back: c.back, source: c.source, order: c.order,
    review: r
     ? { ease: r.ease, intervalDays: r.intervalDays, repetitions: r.repetitions, lapses: r.lapses, dueAt: r.dueAt.toISOString() }
     : null,
   }
  }),
 })
}
