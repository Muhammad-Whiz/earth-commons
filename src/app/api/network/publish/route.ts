import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUserId, rateLimit, sweepIfNeeded } from "@/lib/api-guard";

export const dynamic = "force-dynamic";

const PublishSchema = z.object({
  projectId: z.string().cuid(),
  summary: z.string().trim().min(1).max(500),
});

const UnpublishSchema = z.object({
  projectId: z.string().cuid(),
});

export async function POST(req: NextRequest) {
  sweepIfNeeded();
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!rateLimit(`network:publish:${userId}`, 20, 60_000).ok) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }
  const parsed = PublishSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  const owned = await db.project.findFirst({
    where: { id: parsed.data.projectId, ownerUserId: userId },
  });
  if (!owned) return NextResponse.json({ error: "Project not found" }, { status: 404 });

  const project = await db.project.update({
    where: { id: owned.id },
    data: { isPublic: true, summary: parsed.data.summary, publishedAt: new Date() },
  });

  const user = await db.user.findUnique({ where: { id: userId }, select: { name: true, username: true } });
  await db.activity.create({
    data: {
      userId,
      type: "published_project",
      projectId: project.id,
      message: `${user?.name ?? "A member"} published project “${project.title}”`,
    },
  });

  return NextResponse.json({ project }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const parsed = UnpublishSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }
  const owned = await db.project.findFirst({
    where: { id: parsed.data.projectId, ownerUserId: userId, isPublic: true },
  });
  if (!owned) return NextResponse.json({ error: "Published project not found" }, { status: 404 });

  await db.project.update({
    where: { id: owned.id },
    data: { isPublic: false, publishedAt: null },
  });
  await db.activity.create({
    data: {
      userId,
      type: "unpublished_project",
      projectId: owned.id,
      message: `Unpublished project “${owned.title}”`,
    },
  });
  return NextResponse.json({ ok: true });
}
