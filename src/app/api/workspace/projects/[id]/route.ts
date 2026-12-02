import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUserId } from "@/lib/api-guard";

export const dynamic = "force-dynamic";

const ProjectPatchSchema = z.object({
  title: z.string().trim().min(1).max(140).optional(),
  kind: z.enum(["atlas", "research", "builder", "academy"]).optional(),
  description: z.string().trim().max(2000).optional(),
});

type Params = { params: Promise<{ id: string }> };

function safeJsonParse(s: string | null | undefined, fallback: unknown) {
  try {
    return s ? JSON.parse(s) : fallback;
  } catch {
    return fallback;
  }
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { id } = await params;
  const owned = await db.project.findFirst({ where: { id, ownerUserId: userId } });
  if (!owned) return NextResponse.json({ error: "Project not found" }, { status: 404 });

  const parsed = ProjectPatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  const { title, kind, description } = parsed.data;
  const settings =
    description !== undefined
      ? JSON.stringify({ ...safeJsonParse(owned.settings, {}), description })
      : undefined;
  const project = await db.project.update({
    where: { id },
    data: {
      ...(title !== undefined ? { title } : {}),
      ...(kind !== undefined ? { kind } : {}),
      ...(settings !== undefined ? { settings } : {}),
    },
  });
  return NextResponse.json({ project: { ...project, settings: safeJsonParse(project.settings, {}) } });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { id } = await params;
  const owned = await db.project.findFirst({ where: { id, ownerUserId: userId } });
  if (!owned) return NextResponse.json({ error: "Project not found" }, { status: 404 });
  await db.project.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
