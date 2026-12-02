import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUserId } from "@/lib/api-guard";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function DELETE(_req: NextRequest, { params }: Params) {
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { id } = await params;
  const owned = await db.notebook.findFirst({ where: { id, userId } });
  if (!owned) return NextResponse.json({ error: "Notebook not found" }, { status: 404 });
  await db.notebook.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
