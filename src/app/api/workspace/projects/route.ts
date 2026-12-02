import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUserId, rateLimit, sweepIfNeeded } from "@/lib/api-guard";

export const dynamic = "force-dynamic";

function safeJsonParse(s: string | null | undefined, fallback: unknown) {
  try {
    return s ? JSON.parse(s) : fallback;
  } catch {
    return fallback;
  }
}

const ProjectCreateSchema = z.object({
  title: z.string().trim().min(1).max(140),
  kind: z.enum(["atlas", "research", "builder", "academy"]).default("atlas"),
  description: z.string().trim().max(2000).optional(),
});

export async function GET() {
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const projects = await db.project.findMany({
    where: { ownerUserId: userId },
    orderBy: { updatedAt: "desc" },
    include: { _count: { select: { notes: true, builderSites: true } } },
  });
  return NextResponse.json({
    projects: projects.map((p) => ({ ...p, settings: safeJsonParse(p.settings, {}) })),
  });
}

export async function POST(req: NextRequest) {
  sweepIfNeeded();
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!rateLimit(`projects:post:${userId}`, 30, 60_000).ok) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }
  const parsed = ProjectCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  const project = await db.project.create({
    data: {
      title: parsed.data.title,
      kind: parsed.data.kind,
      ownerUserId: userId,
      settings: JSON.stringify(parsed.data.description ? { description: parsed.data.description } : {}),
    },
  });
  return NextResponse.json({ project }, { status: 201 });
}
