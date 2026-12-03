import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireUserId, rateLimit, sweepIfNeeded } from '@/lib/api-guard'
import { ensureProjectDatasetTables } from '@/lib/db-bootstrap'
import { parseDatasetUpload, DATASET_MAX_CHARS, DATASET_MAX_CONTENT_CHARS, DATASET_MAX_SHAPEFILE_BYTES, DATASET_MAX_GPKG_BYTES, DATASET_MAX_FEATURES } from '@/lib/dataset-parse'
import { logActivity } from '@/lib/collab'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// V3 Phase 11 data depth: dataset upload (CSV/GeoJSON/zipped shapefile/GeoPackage)
// stored in the database, rendered as an Atlas layer, usable in GIS LAB. Caps
// are enforced here, not trusted from the client: 3 MB of text, 6 MB of
// shapefile zip or GeoPackage file, 20k features, 8 uploads per minute.

const UploadSchema = z.object({
 name: z.string().trim().min(1).max(120),
 format: z.enum(['geojson', 'csv', 'shapefile', 'gpkg']),
 projectId: z.string().min(1).optional().nullable(),
 content: z.string().min(2).max(DATASET_MAX_CONTENT_CHARS),
})

export async function GET(req: NextRequest) {
 const userId = await requireUserId()
 if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
 sweepIfNeeded()
 if (!rateLimit(`datasets:get:${userId}`, 60, 60_000).ok) {
  return NextResponse.json({ error: 'Rate limited, wait a minute' }, { status: 429 })
 }
 await ensureProjectDatasetTables()
 const projectId = req.nextUrl.searchParams.get('projectId')
 const rows = await db.projectDataset.findMany({
  where: { userId, ...(projectId ? { projectId } : {}) },
  orderBy: { createdAt: 'desc' },
  select: {
   id: true,
   name: true,
   format: true,
   featureCount: true,
   geomTypes: true,
   bbox: true,
   columns: true,
   droppedFeatures: true,
   sizeBytes: true,
   createdAt: true,
   projectId: true,
   project: { select: { title: true } },
  },
 })
 return NextResponse.json({
  datasets: rows.map((r) => ({
   ...r,
   geomTypes: safeArray(r.geomTypes),
   bbox: safeArray(r.bbox),
   columns: safeArray(r.columns),
  })),
 })
}

export async function POST(req: NextRequest) {
 const userId = await requireUserId()
 if (!userId) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
 sweepIfNeeded()
 if (!rateLimit(`datasets:post:${userId}`, 8, 60_000).ok) {
  return NextResponse.json({ error: 'Upload rate limit: 8 per minute, wait a bit' }, { status: 429 })
 }
 await ensureProjectDatasetTables()

 let body: unknown
 try {
  body = await req.json()
 } catch {
  return NextResponse.json({ error: 'Request body is not valid JSON' }, { status: 400 })
 }
 const parsed = UploadSchema.safeParse(body)
 if (!parsed.success) {
  const issue = parsed.error.issues[0]
  const where = issue?.path?.join('.') ?? 'body'
  if (where === 'content') {
   return NextResponse.json(
    { error: `Dataset too large: the upload cap is about ${DATASET_MAX_CHARS / 1_000_000} MB of text, ${DATASET_MAX_SHAPEFILE_BYTES / 1_000_000} MB of shapefile zip or ${DATASET_MAX_GPKG_BYTES / 1_000_000} MB of GeoPackage (got ${String((body as { content?: string })?.content?.length ?? 0)} chars). Split the file or simplify the geometries.` },
    { status: 400 },
   )
  }
  return NextResponse.json({ error: `Invalid upload: ${where} ${issue?.message ?? 'failed validation'}` }, { status: 400 })
 }
 const { name, format, content, projectId } = parsed.data

 // project membership check when attaching to a project (owner or collaborator)
 if (projectId) {
  const { projectAccess } = await import('@/lib/collab')
  const access = await projectAccess(projectId, userId)
  if (!access.ok) {
   return NextResponse.json({ error: 'Project not found or you are not a member' }, { status: 403 })
  }
 }

 const rawBytes = format === 'shapefile' || format === 'gpkg' ? Buffer.from(content, 'base64').length : Buffer.byteLength(content, 'utf8')
 let result
 try {
  result = await parseDatasetUpload(format, content)
 } catch (e) {
  // honest, verbatim validation error from the parser
  const msg = e instanceof Error ? e.message : String(e)
  return NextResponse.json({ error: msg }, { status: 400 })
 }
 if (result.featureCount > DATASET_MAX_FEATURES) {
  return NextResponse.json(
   { error: `Dataset has ${result.featureCount} features, the cap is ${DATASET_MAX_FEATURES}. Split the file.` },
   { status: 400 },
  )
 }

 const row = await db.projectDataset.create({
  data: {
   userId,
   projectId: projectId ?? null,
   name,
   format,
   featureCount: result.featureCount,
   geomTypes: JSON.stringify(result.geomTypes),
   bbox: JSON.stringify(result.bbox),
   columns: JSON.stringify(result.columns),
   droppedFeatures: result.droppedFeatures,
   data: JSON.stringify(result.fc),
   sizeBytes: rawBytes,
  },
  select: { id: true, name: true, format: true, featureCount: true, droppedFeatures: true, projectId: true, createdAt: true },
 })

 if (projectId) {
  try {
   const user = await db.user.findUnique({ where: { id: userId }, select: { name: true, email: true } })
   await logActivity({
    projectId,
    userId,
    actorName: user?.name ?? user?.email ?? null,
    action: 'uploaded_dataset',
    detail: `${name} (${result.featureCount} features)`,
   })
  } catch {
   // activity log is best-effort; the dataset itself is already stored
  }
 }

 return NextResponse.json(
  {
   dataset: { ...row, geomTypes: result.geomTypes, bbox: result.bbox, columns: result.columns },
   note:
    result.droppedFeatures > 0
     ? `${result.droppedFeatures} row(s)/feature(s) were rejected by validation (missing or out-of-bounds coordinates) and are not in the stored dataset`
     : null,
  },
  { status: 201 },
 )
}
function safeArray(v: string | null): unknown[] {
 try {
  const parsed = JSON.parse(v ?? '[]')
  return Array.isArray(parsed) ? parsed : []
 } catch {
  return []
 }
}
