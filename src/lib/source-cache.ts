import { db } from '@/lib/db'
import { ensureSourceCacheTable } from '@/lib/db-bootstrap'

/**
 * Shared upstream source cache: cross-instance L2 cache on the SourceCache
 * table. L1 stays in-process (fast), this is L2 shared across serverless
 * instances so identical grid cells do not re-hit keyless upstreams
 * (Open-Meteo daily quota, Overpass 429s). Failures never break the caller:
 * any cache error returns null / is swallowed, the route just proceeds to
 * the real upstream fetch and the response stays honest.
 *
 * All queries use Prisma's tagged-template forms so parameter binding works
 * identically on the SQLite sandbox and the prod Postgres.
 */

export interface CachedPayload<T> {
 data: T
 fetchedAt: number
 cached: boolean
}

interface CacheRow {
 payload: string
 fetchedAt: Date | string
 expiresAt: Date | string
}

export async function getSharedCache<T>(key: string): Promise<CachedPayload<T> | null> {
 try {
  await ensureSourceCacheTable()
  const rows = (await db.$queryRaw`SELECT "payload", "fetchedAt", "expiresAt" FROM "SourceCache" WHERE "key" = ${key} LIMIT 1`) as unknown as CacheRow[]
  const row = rows[0]
  if (!row) return null
  const expires = new Date(row.expiresAt)
  if (expires.getTime() <= Date.now()) {
   // expired: drop it (best effort) and treat as a miss
   await db
    .$executeRaw`DELETE FROM "SourceCache" WHERE "key" = ${key}`
    .catch(() => undefined)
   return null
  }
  return { data: JSON.parse(row.payload) as T, fetchedAt: new Date(row.fetchedAt).getTime(), cached: true }
 } catch {
  // cache must never break the route: a failed read is a miss
  return null
 }
}

export async function putSharedCache(key: string, data: unknown, ttlMs: number): Promise<void> {
 try {
  await ensureSourceCacheTable()
  const now = new Date()
  const expires = new Date(now.getTime() + ttlMs)
  const payload = JSON.stringify(data)
  await db
   .$executeRaw`INSERT INTO "SourceCache" ("key", "payload", "fetchedAt", "expiresAt") VALUES (${key}, ${payload}, ${now}, ${expires}) ON CONFLICT("key") DO UPDATE SET "payload" = excluded."payload", "fetchedAt" = excluded."fetchedAt", "expiresAt" = excluded."expiresAt"`
   .catch(() => undefined)
  // opportunistic sweep of everything already expired (keeps the table small)
  await db
   .$executeRaw`DELETE FROM "SourceCache" WHERE "expiresAt" <= ${now}`
   .catch(() => undefined)
 } catch {
  // a failed cache write must never fail the response
 }
}
