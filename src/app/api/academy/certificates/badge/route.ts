import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { rateLimit, sweepIfNeeded } from '@/lib/api-guard'
import { ensureLearningTables } from '@/lib/db-bootstrap'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * V3 Phase 12 revenue foundation: embeddable certificate badge.
 *
 * GET ?code=EC-XXXXXXXX answers image/svg+xml that any site can embed with
 * a plain <img> tag, so schools and learners can prove an Earth Commons
 * certificate on their own pages. The badge is rendered from the SAME live
 * registry the public verify endpoint reads, so an unverifiable code shows
 * the honest NOT VERIFIED badge instead of any fake success. No tracking,
 * no cookies; a short shared cache keeps the badge cheap to serve.
 *
 * Embed snippet (shown on the certificates view):
 *   <img src="/api/academy/certificates/badge?code=EC-XXXXXXXX" alt="Earth Commons verified certificate" />
 */
function xmlEscape(v: string): string {
  return v
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** XML text node escape (quotes are legal inside text but escaped anyway for consistency). */
function clip(v: string, n: number): string {
  return v.length > n ? `${v.slice(0, n - 1)}...` : v
}

function badgeSvg(lines: { title: string; holder?: string; course?: string; code?: string; issued?: string; verified: boolean }): string {
  const title = xmlEscape(clip(lines.title, 44))
  const holder = lines.holder ? xmlEscape(clip(lines.holder, 30)) : null
  const course = lines.course ? xmlEscape(clip(lines.course, 48)) : null
  const code = lines.code ? xmlEscape(lines.code) : null
  const issued = lines.issued ? xmlEscape(lines.issued) : null
  const accent = lines.verified ? '#16a34a' : '#b45309'
  const statusText = lines.verified ? 'VERIFIED' : 'NOT VERIFIED'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="112" viewBox="0 0 420 112" role="img" aria-label="Earth Commons certificate badge">
  <rect x="1.5" y="1.5" width="417" height="109" rx="10" fill="#ffffff" stroke="#d4d4d8"/>
  <rect x="1.5" y="1.5" width="417" height="30" rx="9" fill="${accent}"/>
  <text x="16" y="21" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="bold" fill="#ffffff">EARTH COMMONS</text>
  <text x="404" y="21" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="12" font-weight="bold" fill="#ffffff">${statusText}</text>
  <text x="16" y="52" font-family="Arial, Helvetica, sans-serif" font-size="15" font-weight="bold" fill="#18181b">${title}</text>
  ${holder ? `<text x="16" y="72" font-family="Arial, Helvetica, sans-serif" font-size="12" fill="#3f3f46">Awarded to ${holder}</text>` : ''}
  ${course ? `<text x="16" y="88" font-family="Arial, Helvetica, sans-serif" font-size="11" fill="#52525b">${course}</text>` : ''}
  ${code ? `<text x="16" y="103" font-family="Courier New, monospace" font-size="10" fill="#71717a">${code}${issued ? ` issued ${issued}` : ''} verify: earth-commons-ruby.vercel.app/help</text>` : ''}
</svg>`
}

export async function GET(req: NextRequest) {
  sweepIfNeeded()
  const fwd = req.headers.get('x-forwarded-for')
  const ip = fwd?.split(',')[0]?.trim() || req.headers.get('x-real-ip')?.trim() || 'unknown'
  if (!rateLimit(`badge:${ip}`, 60, 60_000).ok) {
    return new NextResponse(badgeSvg({ title: 'Too many requests, try again in a minute', verified: false }), {
      status: 429,
      headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' },
    })
  }

  const code = req.nextUrl.searchParams.get('code')?.trim() ?? ''
  if (!/^EC-[A-HJ-NP-Z2-9]{8}$/.test(code)) {
    const svg = badgeSvg({ title: 'Earth Commons certificate', code: code ? clip(code, 20) : undefined, verified: false })
    return new NextResponse(svg, {
      status: 200,
      headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=60' },
    })
  }

  try {
    await ensureLearningTables()
  } catch (err) {
    return new NextResponse(
      badgeSvg({ title: `Registry unavailable: ${clip(err instanceof Error ? err.message : String(err), 40)}`, verified: false }),
      { status: 500, headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' } },
    )
  }

  const cert = await db.certificate.findUnique({ where: { code } })
  if (!cert) {
    const svg = badgeSvg({ title: 'No certificate with that code in the registry', code, verified: false })
    return new NextResponse(svg, {
      status: 200,
      headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=60' },
    })
  }

  const holder0 = await db.user.findUnique({ where: { id: cert.userId }, select: { name: true, email: true } })
  const holder = holder0?.name || holder0?.email?.split('@')[0] || 'EARTH COMMONS student'
  const issued = cert.issuedAt.toISOString().slice(0, 10)
  const svg = badgeSvg({
    title: cert.courseTitle,
    holder,
    course: `Course ${cert.courseSlug} - ${cert.lessonsDone}/${cert.lessonsTotal} lessons, quiz ${cert.quizScore}/${cert.quizTotal}`,
    code,
    issued,
    verified: true,
  })
  return new NextResponse(svg, {
    status: 200,
    headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=300, stale-while-revalidate=600' },
  })
}
