import { db } from '@/lib/db'
import FLASHCARD_ROWS from '@/data/flashcards.json'

/**
 * Ensure the Phase 3 Academy learning tables exist on the production Postgres.
 *
 * Same story as the ChatMessage guard: the prod database is only reachable
 * from Vercel through the pooled EARTH_DATABASE_URL; the direct DDL URL is
 * IPv6-only and unreachable from build containers and this sandbox, so a
 * build-time `prisma db push` cannot create new tables. This guard is
 * additive, idempotent DDL (CREATE TABLE IF NOT EXISTS + indexes) that
 * mirrors the Prisma models exactly; it runs once per serverless instance
 * and is a no-op once the tables exist. The SQLite sandbox gets the same
 * tables from `bun run db:push`.
 */
const g = globalThis as unknown as { ecLearnTablesReady?: Promise<void>; ecFlashcardsReady?: Promise<void>; ecClassTablesReady?: Promise<void>; ecShareTablesReady?: Promise<void>; ecAlertTablesReady?: Promise<void>; ecCollabTablesReady?: Promise<void>; ecDiaryThesisTablesReady?: Promise<void>; ecProjectDatasetTablesReady?: Promise<void>; ecAnalyticsTablesReady?: Promise<void>; ecPricingTablesReady?: Promise<void>; ecSourceCacheTableReady?: Promise<void> }

function ensureLearningTables(): Promise<void> {
 g.ecLearnTablesReady ??= (async () => {
  await db.$executeRawUnsafe(`
   CREATE TABLE IF NOT EXISTS "Flashcard" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "deckSlug" TEXT NOT NULL,
    "deckTitle" TEXT NOT NULL,
    "front" TEXT NOT NULL,
    "back" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0
   )
  `)
  await db.$executeRawUnsafe(
   `CREATE UNIQUE INDEX IF NOT EXISTS "Flashcard_deckSlug_front_key" ON "Flashcard"("deckSlug", "front")`,
  )
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "Flashcard_deckSlug_idx" ON "Flashcard"("deckSlug")`,
  )
  await db.$executeRawUnsafe(`
   CREATE TABLE IF NOT EXISTS "CardReview" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "ease" DOUBLE PRECISION NOT NULL DEFAULT 2.5,
    "intervalDays" INTEGER NOT NULL DEFAULT 0,
    "repetitions" INTEGER NOT NULL DEFAULT 0,
    "lapses" INTEGER NOT NULL DEFAULT 0,
    "dueAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastReviewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   )
  `)
  await db.$executeRawUnsafe(
   `CREATE UNIQUE INDEX IF NOT EXISTS "CardReview_userId_cardId_key" ON "CardReview"("userId", "cardId")`,
  )
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "CardReview_userId_dueAt_idx" ON "CardReview"("userId", "dueAt")`,
  )
  await db.$executeRawUnsafe(`
   CREATE TABLE IF NOT EXISTS "PathStepDone" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "pathId" TEXT NOT NULL,
    "stepIdx" INTEGER NOT NULL,
    "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   )
  `)
  await db.$executeRawUnsafe(
   `CREATE UNIQUE INDEX IF NOT EXISTS "PathStepDone_userId_pathId_stepIdx_key" ON "PathStepDone"("userId", "pathId", "stepIdx")`,
  )
  await db.$executeRawUnsafe(`
   CREATE TABLE IF NOT EXISTS "Certificate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "courseSlug" TEXT NOT NULL,
    "courseTitle" TEXT NOT NULL,
    "lessonsDone" INTEGER NOT NULL,
    "lessonsTotal" INTEGER NOT NULL,
    "quizScore" INTEGER NOT NULL,
    "quizTotal" INTEGER NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   )
  `)
  await db.$executeRawUnsafe(
   `CREATE UNIQUE INDEX IF NOT EXISTS "Certificate_code_key" ON "Certificate"("code")`,
  )
  await db.$executeRawUnsafe(
   `CREATE UNIQUE INDEX IF NOT EXISTS "Certificate_userId_courseSlug_key" ON "Certificate"("userId", "courseSlug")`,
  )
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "Certificate_userId_idx" ON "Certificate"("userId")`,
  )
  await db.$executeRawUnsafe(`
   CREATE TABLE IF NOT EXISTS "PushSubscription" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   )
  `)
  await db.$executeRawUnsafe(
   `CREATE UNIQUE INDEX IF NOT EXISTS "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint")`,
  )
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "PushSubscription_userId_idx" ON "PushSubscription"("userId")`,
  )
 })().catch((err) => {
  // Reset so the next request retries; surface the error verbatim.
  g.ecLearnTablesReady = undefined
  throw err
 })
 return g.ecLearnTablesReady
}

/**
 * Global flashcard content bootstrap: src/data/flashcards.json is the single
 * source of truth (the sandbox seed script upserts the same file). The prod
 * database cannot run the seed script (no direct DDL/data connection from
 * the sandbox), so the first flashcards request fills the registry if it is
 * empty. Idempotent by (deckSlug, front); per-user CardReview rows reference
 * card ids, which stay stable.
 */
function ensureFlashcardContent(): Promise<void> {
 g.ecFlashcardsReady ??= (async () => {
  const count = await db.flashcard.count()
  if (count >= FLASHCARD_ROWS.length) return
  await db.flashcard.createMany({
   data: FLASHCARD_ROWS.map((c) => ({
    deckSlug: c.deckSlug,
    deckTitle: c.deckTitle,
    front: c.front,
    back: c.back,
    source: c.source,
    order: c.order,
   })),
  })
 })().catch((err) => {
  g.ecFlashcardsReady = undefined
  throw err
 })
 return g.ecFlashcardsReady
}


/**
 * V3 Phase 7 classroom tables (Class, ClassEnrollment, Assignment): same
 * runtime DDL guard pattern as the learning tables. Idempotent, additive,
 * runs once per serverless instance, no-op once the tables exist.
 */
function ensureClassTables(): Promise<void> {
 g.ecClassTablesReady ??= (async () => {
  await db.$executeRawUnsafe(`
   CREATE TABLE IF NOT EXISTS "Class" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "joinCode" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   )
  `)
  await db.$executeRawUnsafe(
   `CREATE UNIQUE INDEX IF NOT EXISTS "Class_joinCode_key" ON "Class"("joinCode")`,
  )
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "Class_teacherId_idx" ON "Class"("teacherId")`,
  )
  await db.$executeRawUnsafe(`
   CREATE TABLE IF NOT EXISTS "ClassEnrollment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "classId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   )
  `)
  await db.$executeRawUnsafe(
   `CREATE UNIQUE INDEX IF NOT EXISTS "ClassEnrollment_classId_studentId_key" ON "ClassEnrollment"("classId", "studentId")`,
  )
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "ClassEnrollment_studentId_idx" ON "ClassEnrollment"("studentId")`,
  )
  await db.$executeRawUnsafe(`
   CREATE TABLE IF NOT EXISTS "Assignment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "classId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   )
  `)
  await db.$executeRawUnsafe(
   `CREATE UNIQUE INDEX IF NOT EXISTS "Assignment_classId_kind_slug_key" ON "Assignment"("classId", "kind", "slug")`,
  )
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "Assignment_classId_idx" ON "Assignment"("classId")`,
  )
 })().catch((err) => {
  g.ecClassTablesReady = undefined
  throw err
 })
 return g.ecClassTablesReady
}

/**
 * V3 Phase 8 public share layer table (ShareArtifact): same runtime DDL
 * guard pattern. Idempotent, additive, runs once per serverless instance.
 */
function ensureShareTables(): Promise<void> {
 g.ecShareTablesReady ??= (async () => {
  await db.$executeRawUnsafe(`
   CREATE TABLE IF NOT EXISTS "ShareArtifact" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "token" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "refId" TEXT,
    "summary" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "approved" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   )
  `)
  await db.$executeRawUnsafe(
   `CREATE UNIQUE INDEX IF NOT EXISTS "ShareArtifact_token_key" ON "ShareArtifact"("token")`,
  )
  await db.$executeRawUnsafe(
   `CREATE UNIQUE INDEX IF NOT EXISTS "ShareArtifact_ownerId_kind_refId_key" ON "ShareArtifact"("ownerId", "kind", "refId")`,
  )
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "ShareArtifact_kind_approved_createdAt_idx" ON "ShareArtifact"("kind", "approved", "createdAt")`,
  )
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "ShareArtifact_ownerId_idx" ON "ShareArtifact"("ownerId")`,
  )
 })().catch((err) => {
  g.ecShareTablesReady = undefined
  throw err
 })
 return g.ecShareTablesReady
}

/**
 * V3 Phase 9 alert rules engine tables (AlertRule, AlertTrigger): same runtime
 * DDL guard pattern. Idempotent, additive, runs once per serverless instance.
 */
function ensureAlertTables(): Promise<void> {
 g.ecAlertTablesReady ??= (async () => {
  await db.$executeRawUnsafe(`
   CREATE TABLE IF NOT EXISTS "AlertRule" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kinds" TEXT NOT NULL DEFAULT '[]',
    "minMagnitude" DOUBLE PRECISION,
    "stormWindKt" DOUBLE PRECISION,
    "alertLevels" TEXT NOT NULL DEFAULT '[]',
    "watchLat" DOUBLE PRECISION,
    "watchLon" DOUBLE PRECISION,
    "radiusKm" DOUBLE PRECISION,
    "floodFlagged" BOOLEAN NOT NULL DEFAULT false,
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "lastTriggeredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   )
  `)
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "AlertRule_userId_idx" ON "AlertRule"("userId")`,
  )
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "AlertRule_paused_idx" ON "AlertRule"("paused")`,
  )
  await db.$executeRawUnsafe(`
   CREATE TABLE IF NOT EXISTS "AlertTrigger" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ruleId" TEXT NOT NULL,
    "itemKey" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '{}',
    "pushedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   )
  `)
  await db.$executeRawUnsafe(
   `CREATE UNIQUE INDEX IF NOT EXISTS "AlertTrigger_ruleId_itemKey_key" ON "AlertTrigger"("ruleId", "itemKey")`,
  )
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "AlertTrigger_ruleId_createdAt_idx" ON "AlertTrigger"("ruleId", "createdAt")`,
  )
 })().catch((err) => {
  g.ecAlertTablesReady = undefined
  throw err
 })
 return g.ecAlertTablesReady
}

/**
 * V3 Phase 10 collaboration tables (ProjectMember, ProjectInvite,
 * MapAnnotation, AnnotationComment, ProjectActivity): same runtime DDL guard
 * pattern. Idempotent, additive, runs once per serverless instance.
 */
function ensureCollabTables(): Promise<void> {
 g.ecCollabTablesReady ??= (async () => {
  await db.$executeRawUnsafe(`
   CREATE TABLE IF NOT EXISTS "ProjectMember" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'collaborator',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   )
  `)
  await db.$executeRawUnsafe(
   `CREATE UNIQUE INDEX IF NOT EXISTS "ProjectMember_projectId_userId_key" ON "ProjectMember"("projectId", "userId")`,
  )
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "ProjectMember_userId_idx" ON "ProjectMember"("userId")`,
  )
  await db.$executeRawUnsafe(`
   CREATE TABLE IF NOT EXISTS "ProjectInvite" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "usesRemaining" INTEGER NOT NULL DEFAULT 10,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revoked" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   )
  `)
  await db.$executeRawUnsafe(
   `CREATE UNIQUE INDEX IF NOT EXISTS "ProjectInvite_token_key" ON "ProjectInvite"("token")`,
  )
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "ProjectInvite_projectId_idx" ON "ProjectInvite"("projectId")`,
  )
  await db.$executeRawUnsafe(`
   CREATE TABLE IF NOT EXISTS "MapAnnotation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "createdBy" TEXT NOT NULL,
    "creatorName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   )
  `)
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "MapAnnotation_projectId_status_idx" ON "MapAnnotation"("projectId", "status")`,
  )
  await db.$executeRawUnsafe(`
   CREATE TABLE IF NOT EXISTS "AnnotationComment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "annotationId" TEXT NOT NULL,
    "userId" TEXT,
    "authorName" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   )
  `)
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "AnnotationComment_annotationId_createdAt_idx" ON "AnnotationComment"("annotationId", "createdAt")`,
  )
  await db.$executeRawUnsafe(`
   CREATE TABLE IF NOT EXISTS "ProjectActivity" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "userId" TEXT,
    "actorName" TEXT,
    "action" TEXT NOT NULL,
    "detail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   )
  `)
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "ProjectActivity_projectId_createdAt_idx" ON "ProjectActivity"("projectId", "createdAt")`,
  )
 })().catch((err) => {
  g.ecCollabTablesReady = undefined
  throw err
 })
 return g.ecCollabTablesReady
}

/**
 * DiaryNote + Thesis tables: the Notes and Thesis departments predate the
 * tracked schema history and their routes are live, so the same runtime DDL
 * guard pattern restores them on the prod Postgres.
 */
function ensureDiaryThesisTables(): Promise<void> {
 g.ecDiaryThesisTablesReady ??= (async () => {
  await db.$executeRawUnsafe(`
   CREATE TABLE IF NOT EXISTS "DiaryNote" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL DEFAULT '',
    "date" TEXT NOT NULL,
    "mood" TEXT,
    "weatherNote" TEXT,
    "tags" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   )
  `)
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "DiaryNote_userId_date_idx" ON "DiaryNote"("userId", "date")`,
  )
  await db.$executeRawUnsafe(`
   CREATE TABLE IF NOT EXISTS "Thesis" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "abstract" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "sections" TEXT NOT NULL DEFAULT '[]',
    "references" TEXT NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   )
  `)
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "Thesis_userId_updatedAt_idx" ON "Thesis"("userId", "updatedAt")`,
  )
 })().catch((err) => {
  g.ecDiaryThesisTablesReady = undefined
  throw err
 })
 return g.ecDiaryThesisTablesReady
}

/**
 * V3 Phase 11 data depth: user-uploaded CSV/GeoJSON datasets stored in the
 * database (ProjectDataset). Mirrors the Prisma model exactly; geometry is a
 * normalized GeoJSON FeatureCollection string so the table is portable across
 * the SQLite sandbox and the prod Postgres without PostGIS.
 */
function ensureProjectDatasetTables(): Promise<void> {
 g.ecProjectDatasetTablesReady ??= (async () => {
  await db.$executeRawUnsafe(`
   CREATE TABLE IF NOT EXISTS "ProjectDataset" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "featureCount" INTEGER NOT NULL DEFAULT 0,
    "geomTypes" TEXT NOT NULL DEFAULT '[]',
    "bbox" TEXT NOT NULL DEFAULT '[]',
    "columns" TEXT NOT NULL DEFAULT '[]',
    "droppedFeatures" INTEGER NOT NULL DEFAULT 0,
    "data" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   )
  `)
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "ProjectDataset_projectId_idx" ON "ProjectDataset"("projectId")`,
  )
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "ProjectDataset_userId_idx" ON "ProjectDataset"("userId")`,
  )
 })().catch((err) => {
  g.ecProjectDatasetTablesReady = undefined
  throw err
 })
 return g.ecProjectDatasetTablesReady
}

/**
 * V3 Phase 12 trust: privacy-first analytics. Aggregate page-view counters
 * ONLY: one row per (UTC day, path), incremented by an anonymous beacon. No
 * cookies, IPs, user agents or sessions are ever written. Mirrors the Prisma
 * AnalyticsDay model exactly.
 */
function ensureAnalyticsTables(): Promise<void> {
 g.ecAnalyticsTablesReady ??= (async () => {
  await db.$executeRawUnsafe(`
   CREATE TABLE IF NOT EXISTS "AnalyticsDay" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "day" TIMESTAMP(3) NOT NULL,
    "path" TEXT NOT NULL,
    "views" INTEGER NOT NULL DEFAULT 0,
    "lastSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   )
  `)
  await db.$executeRawUnsafe(
   `CREATE UNIQUE INDEX IF NOT EXISTS "AnalyticsDay_day_path_key" ON "AnalyticsDay"("day", "path")`,
  )
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "AnalyticsDay_day_idx" ON "AnalyticsDay"("day")`,
  )
 })().catch((err) => {
  g.ecAnalyticsTablesReady = undefined
  throw err
 })
 return g.ecAnalyticsTablesReady
}

/**
 * V3 Phase 12 revenue foundation: LicenseInterest stores genuine follow-up
 * requests from the honest pricing and donor pages (no payment processor is
 * wired; both pages say so verbatim). Mirrors the Prisma model exactly.
 */
function ensurePricingTables(): Promise<void> {
 g.ecPricingTablesReady ??= (async () => {
  await db.$executeRawUnsafe(`
   CREATE TABLE IF NOT EXISTS "LicenseInterest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "org" TEXT,
    "kind" TEXT NOT NULL,
    "message" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
   )
  `)
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "LicenseInterest_kind_createdAt_idx" ON "LicenseInterest"("kind", "createdAt")`,
  )
 })().catch((err) => {
  g.ecPricingTablesReady = undefined
  throw err
 })
 return g.ecPricingTablesReady
}

export { ensureLearningTables, ensureFlashcardContent, ensureClassTables, ensureShareTables, ensureAlertTables, ensureCollabTables, ensureDiaryThesisTables, ensureProjectDatasetTables, ensureAnalyticsTables, ensurePricingTables, ensureSourceCacheTable }

/**
 * Shared upstream source cache (SourceCache): cross-instance L2 cache for
 * heavy keyless upstream responses (ERA5 archive, Place Intel composition).
 * Serverless instances do not share in-process memory caches, so identical
 * grid cells were re-fetched per instance, which burned the free daily
 * quotas of Open-Meteo ("Daily API request limit exceeded", observed live
 * 2026-11-25) and contributed to Overpass 429s. One shared row per key with
 * an explicit expiry keeps the routes' existing TTL semantics while making
 * the cached value visible to every instance.
 */
function ensureSourceCacheTable(): Promise<void> {
 g.ecSourceCacheTableReady ??= (async () => {
  await db.$executeRawUnsafe(`
   CREATE TABLE IF NOT EXISTS "SourceCache" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "payload" TEXT NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL
   )
  `)
  await db.$executeRawUnsafe(
   `CREATE INDEX IF NOT EXISTS "SourceCache_expiresAt_idx" ON "SourceCache"("expiresAt")`,
  )
 })().catch((err) => {
  g.ecSourceCacheTableReady = undefined
  throw err
 })
 return g.ecSourceCacheTableReady
}
