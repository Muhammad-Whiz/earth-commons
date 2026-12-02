import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireUserId, rateLimit, sweepIfNeeded } from '@/lib/api-guard'
import { ensureShareTables } from '@/lib/db-bootstrap'
import {
  ShareCreateInput,
  buildSolutionsDossier,
  buildAtlasView,
  buildCertificate,
  buildBuilderScreening,
  buildPlaceBrief,
  serializeSummary,
  newShareToken,
  isShareKind,
} from '@/lib/share'

export const dynamic = 'force-dynamic'

/**
 * V3 Phase 8: create or refresh a public share link for one real artifact.
 *
 * Idempotent per (owner, kind, refId): sharing the same artifact again
 * refreshes the stored snapshot and returns the SAME public token, so a
 * "copy public link" action never forks duplicate URLs. New shares start
 * unapproved: the link works immediately for signed-out visitors, but the
 * artifact appears in /gallery only after an admin approves it (honest
 * moderation, no self-promotion bypass).
 */

/** Display name only: never expose emails through public artifacts. */
async function displayName(userId: string): Promise<string | null> {
  const u = await db.user.findUnique({ where: { id: userId }, select: { name: true, email: true } })
  if (!u) return null
  return u.name?.trim() || u.email?.split('@')[0] || null
}

export async function POST(req: NextRequest) {
  sweepIfNeeded()
  const userId = await requireUserId()
  if (!userId) {
    return NextResponse.json({ error: 'Sign in to share a public link' }, { status: 401 })
  }
  if (!rateLimit(`share:post:${userId}`, 10, 60 * 60_000).ok) {
    return NextResponse.json({ error: 'Share limit reached, try again later' }, { status: 429 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }
  const parsed = ShareCreateInput.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid share payload' },
      { status: 400 },
    )
  }
  const input = parsed.data

  try {
    await ensureShareTables()
  } catch (err) {
    return NextResponse.json(
      { error: `Share tables unavailable: ${err instanceof Error ? err.message : String(err)}` },
      { status: 500 },
    )
  }

  const holder = await displayName(userId)
  let title: string
  let summary: Record<string, unknown>
  let refId: string

  switch (input.kind) {
    case 'solutions_dossier': {
      const built = buildSolutionsDossier(input.industryId, holder)
      if (!built) {
        return NextResponse.json({ error: 'Unknown industry id' }, { status: 404 })
      }
      title = built.title
      summary = built.summary
      refId = input.industryId
      break
    }
    case 'atlas_view': {
      const place = await db.savedPlace.findFirst({ where: { id: input.placeId, userId } })
      if (!place) {
        return NextResponse.json({ error: 'Saved place not found or not yours' }, { status: 404 })
      }
      const built = buildAtlasView(place, holder)
      title = built.title
      summary = built.summary
      refId = place.id
      break
    }
    case 'certificate': {
      const cert = await db.certificate.findFirst({ where: { id: input.certificateId, userId } })
      if (!cert) {
        return NextResponse.json({ error: 'Certificate not found or not yours' }, { status: 404 })
      }
      const built = buildCertificate(cert, holder ?? 'EARTH COMMONS student')
      title = built.title
      summary = built.summary
      refId = cert.id
      break
    }
    case 'builder_screening': {
      const site = await db.builderSite.findFirst({ where: { id: input.siteId, userId } })
      if (!site) {
        return NextResponse.json({ error: 'Site not found or not yours' }, { status: 404 })
      }
      const built = buildBuilderScreening(site, input, holder)
      title = built.title
      summary = built.summary
      refId = site.id
      break
    }
    case 'place_brief': {
      const built = buildPlaceBrief(input.brief, holder)
      title = built.title
      summary = built.summary
      // Place briefs are transient; the idempotency key is the rounded point.
      refId = `brief-${input.brief.placeName.slice(0, 40)}-${input.brief.lat.toFixed(2)},${input.brief.lon.toFixed(2)}`
      break
    }
    default: {
      // discriminatedUnion makes this unreachable; kept for type exhaustiveness
      return NextResponse.json({ error: 'Unsupported share kind' }, { status: 400 })
    }
  }

  const json = serializeSummary(summary)
  if (json === null) {
    return NextResponse.json(
      { error: 'Snapshot too large to share, trim the artifact first' },
      { status: 413 },
    )
  }

  // Refresh-or-create on the natural key; token stays stable across refreshes.
  const existing = await db.shareArtifact.findUnique({
    where: { ownerId_kind_refId: { ownerId: userId, kind: input.kind, refId } },
    select: { id: true, token: true },
  })

  const row = existing
    ? await db.shareArtifact.update({
        where: { id: existing.id },
        data: { title, summary: json, updatedAt: new Date() },
      })
    : await db.shareArtifact.create({
        data: {
          token: newShareToken(),
          kind: input.kind,
          title,
          refId,
          summary: json,
          ownerId: userId,
        },
      })

  return NextResponse.json({
    token: row.token,
    url: `/s/${row.token}`,
    kind: row.kind,
    title: row.title,
    approved: row.approved,
    // Honest moderation note surfaced by the UI toast.
    galleryNote: row.approved
      ? 'Listed in the public gallery.'
      : 'Link is live; it enters the public gallery once a moderator approves it.',
  })
}

const MineQuery = z.object({
  kind: z.string().trim().optional(),
})

/** GET: the signed-in user's own share links (manage/revoke list). */
export async function GET(req: NextRequest) {
  sweepIfNeeded()
  const userId = await requireUserId()
  if (!userId) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  }
  const parsed = MineQuery.safeParse({
    kind: req.nextUrl.searchParams.get('kind') ?? undefined,
  })
  const kindRaw = parsed.success ? parsed.data.kind : undefined
  const kind = kindRaw && isShareKind(kindRaw) ? kindRaw : undefined

  const rows = await db.shareArtifact.findMany({
    where: { ownerId: userId, ...(kind ? { kind } : {}) },
    orderBy: { updatedAt: 'desc' },
    take: 100,
    select: {
      id: true,
      token: true,
      kind: true,
      title: true,
      approved: true,
      createdAt: true,
      updatedAt: true,
    },
  })
  return NextResponse.json({ shares: rows })
}
