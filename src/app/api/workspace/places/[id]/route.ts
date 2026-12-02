import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUserId } from "@/lib/api-guard";

export const dynamic = "force-dynamic";

const PlacePatchSchema = z.object({
  name: z.string().trim().min(1).max(140).optional(),
  lng: z.number().min(-180).max(180).optional(),
  lat: z.number().min(-90).max(90).optional(),
  zoom: z.number().min(0).max(22).optional(),
  note: z.string().trim().max(2000).nullable().optional(),
});

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { id } = await params;
  const owned = await db.savedPlace.findFirst({ where: { id, userId } });
  if (!owned) return NextResponse.json({ error: "Saved place not found" }, { status: 404 });

  const parsed = PlacePatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  const place = await db.savedPlace.update({ where: { id }, data: parsed.data });
  return NextResponse.json({ place });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { id } = await params;
  const owned = await db.savedPlace.findFirst({ where: { id, userId } });
  if (!owned) return NextResponse.json({ error: "Saved place not found" }, { status: 404 });
  await db.savedPlace.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
