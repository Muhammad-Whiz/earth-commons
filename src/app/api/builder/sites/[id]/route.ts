import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUserId, rateLimit } from "@/lib/api-guard";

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

const SitePatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  ring: RingSchema.optional(),
  areaKm2: z.number().min(0).max(1_000_000).optional(),
  perimeterKm: z.number().min(0).max(1_000_000).optional(),
  bufferKm: z.number().min(0).max(2000).optional(),
  weights: WeightsSchema.optional(),
  projectId: z.string().trim().max(64).nullable().optional(),
});

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!rateLimit(`builder:patch:${userId}`, 240, 60_000).ok) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }
  const { id } = await params;
  const owned = await db.builderSite.findFirst({ where: { id, userId } });
  if (!owned) return NextResponse.json({ error: "Site not found" }, { status: 404 });

  const parsed = SitePatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }
  const { ring, weights, projectId, ...rest } = parsed.data;
  // null = explicitly unlink; undefined = leave untouched; string = link after ownership check
  let projectData: { projectId: string | null } | null = null;
  if (projectId !== undefined) {
    if (projectId === null || projectId === "") {
      projectData = { projectId: null };
    } else {
      const owned = await db.project.findFirst({ where: { id: projectId, ownerUserId: userId } });
      if (!owned) return NextResponse.json({ error: "Project not found or not yours" }, { status: 404 });
      projectData = { projectId };
    }
  }
  const site = await db.builderSite.update({
    where: { id },
    data: {
      ...rest,
      ...(ring ? { ring: JSON.stringify(ring) } : {}),
      ...(weights ? { weights: JSON.stringify(weights) } : {}),
      ...(projectData ?? {}),
    },
  });
  return NextResponse.json({ site });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { id } = await params;
  const owned = await db.builderSite.findFirst({ where: { id, userId } });
  if (!owned) return NextResponse.json({ error: "Site not found" }, { status: 404 });
  await db.builderSite.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
