import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUserId, rateLimit, sweepIfNeeded } from "@/lib/api-guard";

export const dynamic = "force-dynamic";

const NOTE_COLORS = ["amber", "green", "rose", "sky", "violet"] as const;

const NoteCreateSchema = z.object({
  kind: z.enum(["note", "sticky"]).default("note"),
  title: z.string().trim().max(140).optional(),
  body: z.string().max(20_000).default(""),
  color: z.enum(NOTE_COLORS).default("amber"),
  projectId: z.string().cuid().optional().nullable(),
  pinned: z.boolean().default(false),
});

export async function GET(req: NextRequest) {
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const params = new URL(req.url).searchParams;
  const kind = params.get("kind");
  const projectId = params.get("projectId");
  const notes = await db.note.findMany({
    where: {
      userId,
      ...(kind === "note" || kind === "sticky" ? { kind } : {}),
      ...(projectId ? { projectId } : {}),
    },
    orderBy: [{ pinned: "desc" }, { updatedAt: "desc" }],
  });
  return NextResponse.json({ notes });
}

export async function POST(req: NextRequest) {
  sweepIfNeeded();
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!rateLimit(`notes:post:${userId}`, 60, 60_000).ok) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }
  const parsed = NoteCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  if (parsed.data.projectId) {
    const owns = await db.project.findFirst({ where: { id: parsed.data.projectId, ownerUserId: userId } });
    if (!owns) return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }
  const note = await db.note.create({ data: { ...parsed.data, userId } });
  return NextResponse.json({ note }, { status: 201 });
}
