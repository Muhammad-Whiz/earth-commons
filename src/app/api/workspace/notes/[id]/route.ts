import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUserId, rateLimit } from "@/lib/api-guard";

export const dynamic = "force-dynamic";

const NOTE_COLORS = ["amber", "green", "rose", "sky", "violet"] as const;

const NotePatchSchema = z.object({
  title: z.string().trim().max(140).optional(),
  body: z.string().max(20_000).optional(),
  color: z.enum(NOTE_COLORS).optional(),
  kind: z.enum(["note", "sticky"]).optional(),
  projectId: z.string().cuid().nullable().optional(),
  pinned: z.boolean().optional(),
});

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!rateLimit(`notes:patch:${userId}`, 240, 60_000).ok) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }
  const { id } = await params;
  const owned = await db.note.findFirst({ where: { id, userId } });
  if (!owned) return NextResponse.json({ error: "Note not found" }, { status: 404 });

  const parsed = NotePatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  if (parsed.data.projectId) {
    const owns = await db.project.findFirst({ where: { id: parsed.data.projectId, ownerUserId: userId } });
    if (!owns) return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }
  const note = await db.note.update({ where: { id }, data: parsed.data });
  return NextResponse.json({ note });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { id } = await params;
  const owned = await db.note.findFirst({ where: { id, userId } });
  if (!owned) return NextResponse.json({ error: "Note not found" }, { status: 404 });
  await db.note.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
