import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { rateLimit, sweepIfNeeded } from '@/lib/api-guard'
import { ensureShareTables } from '@/lib/db-bootstrap'

export const dynamic = 'force-dynamic'

/**
 * Revoke a public share link. The owner can always revoke their own artifact;
 * an admin can revoke any artifact from the moderation board. Revocation is a
 * hard delete: /s/{token} answers 404 afterwards and the artifact leaves the
 * gallery on the next read.
 */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  sweepIfNeeded()
  const { token } = await params
  const session = await getServerSession(authOptions)
  const userId = session?.user?.id
  if (!userId) {
    return NextResponse.json({ error: 'Sign in to revoke a share link' }, { status: 401 })
  }
  if (!rateLimit(`share:delete:${userId}`, 30, 60_000).ok) {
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

  const row = await db.shareArtifact.findUnique({ where: { token }, select: { id: true, ownerId: true } })
  if (!row) {
    return NextResponse.json({ error: 'Share link not found (already revoked?)' }, { status: 404 })
  }
  if (row.ownerId !== userId && session.user.role !== 'admin') {
    return NextResponse.json({ error: 'You can only revoke your own share links' }, { status: 403 })
  }
  await db.shareArtifact.delete({ where: { id: row.id } })
  return NextResponse.json({ ok: true })
}
