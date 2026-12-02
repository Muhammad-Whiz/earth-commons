import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { db } from '@/lib/db'
import { authOptions } from '@/lib/auth'
import { requireUserId, rateLimit } from '@/lib/api-guard'
import { ensureProjectDatasetTables } from '@/lib/db-bootstrap'
import { assertDatasetReadable } from '@/lib/dataset-parse'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// V3 Phase 11: one dataset. GET returns the full record including the stored
// FeatureCollection (Atlas layer + GIS LAB inputs read this). DELETE is
// uploader-only, or the project owner when the dataset is attached to a
// project; hard delete so the Atlas layer and GIS LAB list lose it everywhere.

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
 const session = await getServerSession(authOptions)
 const userId = session?.user?.id
 if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
 const isAdmin = (session.user as { role?: string } | undefined)?.role === 'admin'
 if (!rateLimit(`datasets:one:${userId}`, 60, 60_000).ok) {
  return NextResponse.json({ error: 'Rate limited, wait a minute' }, { status: 429 })
 }
 await ensureProjectDatasetTables()
 const { id } = await ctx.params
 const row = await db.projectDataset.findUnique({
  where: { id },
  include: { project: { select: { id: true, ownerUserId: true, title: true } } },
 })
 if (!row) return NextResponse.json({ error: 'Dataset not found' }, { status: 404 })
 const canRead = await assertDatasetReadable({
  ownerId: row.userId,
  projectId: row.projectId,
  userId,
  isAdmin,
 })
 if (!canRead) return NextResponse.json({ error: 'You do not have access to this dataset' }, { status: 403 })
 return NextResponse.json({
  dataset: {
   id: row.id,
   name: row.name,
   format: row.format,
   featureCount: row.featureCount,
   geomTypes: safeArray(row.geomTypes),
   bbox: safeArray(row.bbox),
   columns: safeArray(row.columns),
   droppedFeatures: row.droppedFeatures,
   sizeBytes: row.sizeBytes,
   createdAt: row.createdAt,
   projectId: row.projectId,
   projectTitle: row.project?.title ?? null,
   data: JSON.parse(row.data) as unknown,
  },
 })
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
 const userId = await requireUserId()
 if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
 if (!rateLimit(`datasets:del:${userId}`, 30, 60_000).ok) {
  return NextResponse.json({ error: 'Rate limited, wait a minute' }, { status: 429 })
 }
 await ensureProjectDatasetTables()
 const { id } = await ctx.params
 const row = await db.projectDataset.findUnique({
  where: { id },
  select: { id: true, userId: true, name: true, projectId: true },
 })
 if (!row) return NextResponse.json({ error: 'Dataset not found' }, { status: 404 })

 let allowed = row.userId === userId
 if (!allowed && row.projectId) {
  const project = await db.project.findUnique({
   where: { id: row.projectId },
   select: { ownerUserId: true },
  })
  allowed = project?.ownerUserId === userId
 }
 if (!allowed) return NextResponse.json({ error: 'Only the uploader or the project owner can delete a dataset' }, { status: 403 })

 await db.projectDataset.delete({ where: { id } })
 return NextResponse.json({ ok: true, deleted: row.id })
}

function safeArray(v: string | null): unknown[] {
 try {
  const parsed = JSON.parse(v ?? '[]')
  return Array.isArray(parsed) ? parsed : []
 } catch {
  return []
 }
}
