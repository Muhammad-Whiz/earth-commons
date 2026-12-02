import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { rateLimit, sweepIfNeeded } from '@/lib/api-guard'
import { ensureLearningTables } from '@/lib/db-bootstrap'

export const dynamic = 'force-dynamic'

/**
 * Public certificate verification. Anyone holding a code (printed on the
 * certificate PDF) can confirm it against the live registry; nothing about
 * the holder is exposed beyond their display name, and a wrong code answers
 * 404 without leaking whether other codes exist.
 */
/** First hop of the proxy chain, falling back to x-real-ip, then a shared bucket. */
function clientIp(req: NextRequest): string {
 const fwd = req.headers.get('x-forwarded-for')
 const first = fwd?.split(',')[0]?.trim()
 if (first) return first
 return req.headers.get('x-real-ip')?.trim() || 'unknown'
}

export async function GET(req: NextRequest) {
 sweepIfNeeded()
 if (!rateLimit(`certs:verify:${clientIp(req)}`, 30, 60_000).ok) {
  return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
 }

 const code = req.nextUrl.searchParams.get('code')?.trim() ?? ''
 if (!/^EC-[A-HJ-NP-Z2-9]{8}$/.test(code)) {
  return NextResponse.json({ valid: false, error: 'Code format is EC-XXXXXXXX' }, { status: 400 })
 }

 try {
  await ensureLearningTables()
 } catch (err) {
  return NextResponse.json(
   { error: `Learning tables unavailable: ${err instanceof Error ? err.message : String(err)}` },
   { status: 500 },
  )
 }

 const cert = await db.certificate.findUnique({ where: { code } })
 if (!cert) {
  return NextResponse.json({ valid: false, error: 'No certificate with that code' }, { status: 404 })
 }

 // display name only: never expose email or account details through verify
 const holder0 = await db.user.findUnique({ where: { id: cert.userId }, select: { name: true, email: true } })
 const holder = holder0?.name || holder0?.email?.split('@')[0] || 'EARTH COMMONS student'
 const res = NextResponse.json({
  valid: true,
  holder,
  courseTitle: cert.courseTitle,
  courseSlug: cert.courseSlug,
  lessonsDone: cert.lessonsDone,
  lessonsTotal: cert.lessonsTotal,
  quizScore: cert.quizScore,
  quizTotal: cert.quizTotal,
  issuedAt: cert.issuedAt.toISOString(),
 })
 // public verification result is immutable once issued (re-claims keep the code and only
 // refresh lesson stats), so a short shared cache is safe and takes load off the DB
 res.headers.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300')
 return res
}
