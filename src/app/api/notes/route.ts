import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUserId, rateLimit, sweepIfNeeded } from "@/lib/api-guard";
import { ensureDiaryThesisTables } from "@/lib/db-bootstrap";

export const dynamic = "force-dynamic";

/**
 * Notes diary (Phase 7). Owns the DiaryNote table (the workspace `Note` model
 * is a different department). Conventions copied from /api/workspace/notes.
 *
 * Honesty: SQLite `contains` maps to LIKE, which is case-insensitive for ASCII
 * only; non-ASCII searches are case-sensitive in this sandbox.
 */

const MOODS = ["calm", "busy", "stormy", "focused"] as const;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const NoteUpsertSchema = z.object({
  id: z.string().cuid().optional().nullable(),
  title: z.string().max(200).default(""),
  body: z.string().max(20_000).default(""),
  date: z.string().regex(DATE_RE, "date must be ISO yyyy-mm-dd"),
  mood: z.enum(MOODS).nullable().optional(),
  weatherNote: z.string().max(300).nullable().optional(),
  tags: z.string().max(300).nullable().optional(),
});

export async function GET(req: NextRequest) {
  try { await ensureDiaryThesisTables(); } catch (e) {
    return NextResponse.json({ error: `Storage unavailable: ${e instanceof Error ? e.message : String(e)}` }, { status: 500 });
  }
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const params = new URL(req.url).searchParams;
  const q = params.get("q")?.trim() ?? "";
  const date = params.get("date")?.trim() ?? "";

  const where: {
    userId: string;
    date?: string;
    OR?: Array<{ title: { contains: string } } | { body: { contains: string } } | { tags: { contains: string } }>;
  } = { userId };
  if (DATE_RE.test(date)) where.date = date;
  if (q) {
    // SQLite LIKE is case-insensitive for ASCII, case-sensitive otherwise (sandbox honesty)
    where.OR = [{ title: { contains: q } }, { body: { contains: q } }, { tags: { contains: q } }];
  }

  const notes = await db.diaryNote.findMany({
    where,
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });
  return NextResponse.json({ notes });
}

export async function POST(req: NextRequest) {
  try { await ensureDiaryThesisTables(); } catch (e) {
    return NextResponse.json({ error: `Storage unavailable: ${e instanceof Error ? e.message : String(e)}` }, { status: 500 });
  }
  sweepIfNeeded();
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!rateLimit(`diary-notes:post:${userId}`, 90, 60_000).ok) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const parsed = NoteUpsertSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  const { id, ...data } = parsed.data;

  if (id) {
    const owned = await db.diaryNote.findFirst({ where: { id, userId } });
    if (!owned) return NextResponse.json({ error: "Note not found" }, { status: 404 });
    const note = await db.diaryNote.update({ where: { id }, data });
    return NextResponse.json({ note });
  }

  const note = await db.diaryNote.create({ data: { ...data, userId } });
  return NextResponse.json({ note }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  try { await ensureDiaryThesisTables(); } catch (e) {
    return NextResponse.json({ error: `Storage unavailable: ${e instanceof Error ? e.message : String(e)}` }, { status: 500 });
  }
  sweepIfNeeded();
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!rateLimit(`diary-notes:delete:${userId}`, 30, 60_000).ok) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const removed = await db.diaryNote.deleteMany({ where: { id, userId } });
  if (removed.count === 0) return NextResponse.json({ error: "Note not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
