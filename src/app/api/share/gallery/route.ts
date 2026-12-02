import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { rateLimit, sweepIfNeeded } from '@/lib/api-guard'
import { ensureShareTables } from '@/lib/db-bootstrap'
import { isShareKind } from '@/lib/share'

export const dynamic = 'force-dynamic'

/**
 * Public gallery feed: only admin-approved share artifacts, newest first.
 * Signed-out accessible; rate limited per IP like the verify endpoint.
 * Owner display name only, never emails.
 */

function clientIp(req: NextRequest): string {
  const fwd = req.headers.get('x-forwarded-for')
  const first = fwd?.split(',')[0]?.trim()
  if (first) return first
  return req.headers.get('x-real-ip')?.trim() || 'unknown'
}

const GalleryQuery = z.object({
  kind: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).max(200).default(1),
})

const PAGE_SIZE = 24

export async function GET(req: NextRequest) {
  sweepIfNeeded()
  if (!rateLimit(`share:gallery:${clientIp(req)}`, 60, 60_000).ok) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }
  try {
    await ensureShareTables()
  } catch (err) {
    return NextResponse.json(
      { error: `Share tables unavailable: ${err instanceof Error ? err.message : String(err)}` },
      { status: 500 },
    )
  }

  const parsed = GalleryQuery.safeParse({
    kind: req.nextUrl.searchParams.get('kind') ?? undefined,
    page: req.nextUrl.searchParams.get('page') ?? 1,
  })
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid query' }, { status: 400 })
  }
  const kindRaw = parsed.data.kind
  const kind = kindRaw && isShareKind(kindRaw) ? kindRaw : undefined
  const page = parsed.data.page

  const rows = await db.shareArtifact.findMany({
    where: { approved: true, ...(kind ? { kind } : {}) },
    orderBy: { createdAt: 'desc' },
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
    select: {
      token: true,
      kind: true,
      title: true,
      createdAt: true,
      user: { select: { name: true, email: true } },
    },
  })

  const hasMore = rows.length > PAGE_SIZE
  const items = rows.slice(0, PAGE_SIZE).map((r) => ({
    token: r.token,
    kind: r.kind,
    title: r.title,
    createdAt: r.createdAt,
    sharedBy: r.user?.name?.trim() || r.user?.email?.split('@')[0] || 'EARTH COMMONS member',
  }))

  return NextResponse.json({ items, page, hasMore })
}
