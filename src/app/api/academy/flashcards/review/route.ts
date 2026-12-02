import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireUserId, rateLimit, sweepIfNeeded } from '@/lib/api-guard'
import { ensureLearningTables } from '@/lib/db-bootstrap'
import { scheduleNext, type Grade } from '@/lib/sm2'

export const dynamic = 'force-dynamic'

const ReviewSchema = z.object({
 cardId: z.string().trim().min(4).max(64),
 grade: z.number().int().min(0).max(3),
})

/**
 * Record one graded review and return the SM-2 updated schedule.
 * Signed-in only: scheduling without persistence would be theatre; guests
 * get a 401 with an honest message and the UI states that plainly.
 */
export async function POST(req: NextRequest) {
 sweepIfNeeded()
 const userId = await requireUserId()
 if (!userId) {
  return NextResponse.json({ error: 'Sign in to save review scheduling' }, { status: 401 })
 }
 if (!rateLimit(`flash:review:${userId}`, 240, 60_000).ok) {
  return NextResponse.json({ error: 'Too many reviews, slow down a little' }, { status: 429 })
 }

 const body: unknown = await req.json().catch(() => null)
 const parsed = ReviewSchema.safeParse(body)
 if (!parsed.success) {
  return NextResponse.json({ error: 'Invalid input' }, { status: 400 })
 }

 try {
  await ensureLearningTables()
 } catch (err) {
  return NextResponse.json(
   { error: `Learning tables unavailable: ${err instanceof Error ? err.message : String(err)}` },
   { status: 500 },
  )
 }

 const card = await db.flashcard.findUnique({ where: { id: parsed.data.cardId } })
 if (!card) return NextResponse.json({ error: 'Card not found' }, { status: 404 })

 const prev = await db.cardReview.findUnique({
  where: { userId_cardId: { userId, cardId: card.id } },
 })
 const now = new Date()
 const next = scheduleNext(
  prev
   ? { ease: prev.ease, intervalDays: prev.intervalDays, repetitions: prev.repetitions, lapses: prev.lapses }
   : null,
  parsed.data.grade as Grade,
  now,
 )

 await db.cardReview.upsert({
  where: { userId_cardId: { userId, cardId: card.id } },
  update: {
   ease: next.ease,
   intervalDays: next.intervalDays,
   repetitions: next.repetitions,
   lapses: next.lapses,
   dueAt: next.dueAt,
   lastReviewedAt: next.lastReviewedAt,
  },
  create: {
   userId,
   cardId: card.id,
   ease: next.ease,
   intervalDays: next.intervalDays,
   repetitions: next.repetitions,
   lapses: next.lapses,
   dueAt: next.dueAt,
   lastReviewedAt: next.lastReviewedAt,
  },
 })

 return NextResponse.json({
  ease: next.ease,
  intervalDays: next.intervalDays,
  repetitions: next.repetitions,
  lapses: next.lapses,
  dueAt: next.dueAt.toISOString(),
 })
}
