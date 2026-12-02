import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUserId, rateLimit, sweepIfNeeded } from "@/lib/api-guard";

export const dynamic = "force-dynamic";

const WeightsSchema = z.object({
  settlement_access: z.number().min(0).max(5),
  population_reach: z.number().min(0).max(5),
  area_capacity: z.number().min(0).max(5),
  compactness: z.number().min(0).max(5),
});

const RingSchema = z
  .array(z.tuple([z.number(), z.number()]))
  .min(3)
  .max(300)
  .refine(
    (ring) =>
      ring.every(([lng, lat]) => lng >= -180 && lng <= 180 && lat >= -85 && lat <= 85),
    { message: "Vertex out of range" }
  );

const SiteCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  ring: RingSchema,
  areaKm2: z.number().min(0).max(1_000_000),
  perimeterKm: z.number().min(0).max(1_000_000),
  bufferKm: z.number().min(0).max(2000).default(10),
  weights: WeightsSchema,
  projectId: z.string().trim().max(64).optional(),
});

/** validates that the given project belongs to this user; returns null-safe value for Prisma */
async function resolveProjectId(projectId: string | undefined, userId: string): Promise<string | null | "invalid"> {
  if (projectId === undefined) return null;
  if (!projectId) return null; // explicit empty string = no link
  const owned = await db.project.findFirst({ where: { id: projectId, ownerUserId: userId } });
  return owned ? projectId : "invalid";
}

export async function GET(_req: NextRequest) {
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const sites = await db.builderSite.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
  });
  return NextResponse.json({ sites });
}

export async function POST(req: NextRequest) {
  sweepIfNeeded();
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!rateLimit(`builder:post:${userId}`, 60, 60_000).ok) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }
  const parsed = SiteCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }
  const { ring, weights, projectId, ...rest } = parsed.data;
  const resolved = await resolveProjectId(projectId, userId);
  if (resolved === "invalid") {
    return NextResponse.json({ error: "Project not found or not yours" }, { status: 404 });
  }
  const site = await db.builderSite.create({
    data: {
      ...rest,
      userId,
      ring: JSON.stringify(ring),
      weights: JSON.stringify(weights),
      ...(projectId !== undefined ? { projectId: resolved } : {}),
    },
  });
  return NextResponse.json({ site }, { status: 201 });
}
