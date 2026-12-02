import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { rateLimit, sweepIfNeeded } from '@/lib/api-guard'

export const dynamic = 'force-dynamic'

/**
 * Earth Network Live chat, database-backed.
 *
 * The database is the single source of truth for chat history. The socket.io
 * mini-service (mini-services/chat-service, port 3003) is an optional instant
 * fanout + presence layer: clients that reach it also emit the saved message
 * over the socket; clients that cannot reach it fall back to polling this
 * route. Every client dedupes by message id, so both transports can be active
 * at once without duplicates.
 */

const MAX_CONTENT = 500
const MAX_NAME = 24
const HISTORY_LIMIT = 60

/**
 * Ensure the ChatMessage table exists on the production Postgres.
 *
 * The prod database is only reachable from Vercel (pooled EARTH_DATABASE_URL);
 * the direct DDL connection (EARTH_DIRECT_URL) is IPv6-only and unreachable
 * from build containers and from this sandbox, so a build-time `prisma db
 * push` cannot create new tables. This guard is additive, idempotent DDL
 * (CREATE TABLE IF NOT EXISTS + CREATE INDEX IF NOT EXISTS) that mirrors the
 * Prisma model exactly; it runs once per serverless instance and is a no-op
 * once the table exists. The SQLite sandbox gets the same table from
 * `bun run db:push`.
 */
const globalForChat = globalThis as unknown as { chatTableReady?: Promise<void> }

function ensureChatTable(): Promise<void> {
  globalForChat.chatTableReady ??= (async () => {
    await db.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "ChatMessage" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "userId" TEXT,
        "name" TEXT NOT NULL,
        "content" TEXT NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `)
    await db.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "ChatMessage_createdAt_idx" ON "ChatMessage"("createdAt")`,
    )
  })().catch((err) => {
    // Reset so the next request retries; surface the error verbatim.
    globalForChat.chatTableReady = undefined
    throw err
  })
  return globalForChat.chatTableReady
}

/** First hop of the proxy chain, falling back to x-real-ip, then a shared bucket. */
function clientIp(req: NextRequest): string {
  const fwd = req.headers.get('x-forwarded-for')
  const first = fwd?.split(',')[0]?.trim()
  if (first) return first
  return req.headers.get('x-real-ip')?.trim() || 'unknown'
}

/** Strip control characters and clamp to the honest limit. */
function sanitize(text: string, max: number): string {
   
  return text.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max)
}

function serialize(m: { id: string; userId: string | null; name: string; content: string; createdAt: Date }) {
  return {
    id: m.id,
    name: m.name,
    content: m.content,
    userId: m.userId,
    createdAt: m.createdAt.toISOString(),
  }
}

// GET: public history (no auth), newest-last, capped.
export async function GET(req: NextRequest) {
  sweepIfNeeded()
  await ensureChatTable()
  const url = new URL(req.url)
  const requested = Number.parseInt(url.searchParams.get('limit') ?? '', 10)
  const take = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), 100) : HISTORY_LIMIT

  const rows = await db.chatMessage.findMany({
    orderBy: { createdAt: 'desc' },
    take,
  })
  const messages = rows.reverse().map(serialize)
  return NextResponse.json({ messages, source: 'db' }, { headers: { 'Cache-Control': 'no-store' } })
}

// POST: send. Signed-in users get their session identity attached; guests send
// a display name (1-24 chars). Rate limited per IP, validated and sanitized.
export async function POST(req: NextRequest) {
  sweepIfNeeded()
  await ensureChatTable()
  const session = await getServerSession(authOptions)

  if (!session?.user?.id) {
    const rl = rateLimit(`network:chat:guest:${clientIp(req)}`, 10, 60_000)
    if (!rl.ok) {
      return NextResponse.json(
        { error: `Too many messages, try again in ${rl.retryAfterSec ?? 60} s.` },
        { status: 429 },
      )
    }
  }

  const body: unknown = await req.json().catch(() => null)
  if (typeof body !== 'object' || body === null) {
    return NextResponse.json({ error: 'Invalid body.' }, { status: 400 })
  }
  const { name: rawName, content: rawContent } = body as { name?: unknown; content?: unknown }

  if (typeof rawContent !== 'string' || rawContent.trim().length === 0) {
    return NextResponse.json({ error: 'Message is empty.' }, { status: 400 })
  }
  const content = sanitize(rawContent, MAX_CONTENT)
  if (content.length === 0) {
    return NextResponse.json({ error: 'Message is empty.' }, { status: 400 })
  }

  let userId: string | null = null
  let name: string
  if (session?.user?.id) {
    userId = session.user.id
    name = sanitize(String(session.user.name ?? 'Member'), MAX_NAME) || 'Member'
  } else {
    const guestName = typeof rawName === 'string' ? sanitize(rawName, MAX_NAME) : ''
    if (!guestName) {
      return NextResponse.json({ error: 'Guests must pick a display name (1-24 characters).' }, { status: 400 })
    }
    name = guestName
  }

  const saved = await db.chatMessage.create({
    data: { userId, name, content },
  })

  return NextResponse.json({ message: serialize(saved) }, { status: 201 })
}
