import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUserId, rateLimit, sweepIfNeeded } from "@/lib/api-guard";

export const dynamic = "force-dynamic";

const NotebookCreateSchema = z.object({
  title: z.string().trim().min(1).max(140),
  recipe: z.enum(["distance_between", "buffer_area", "country_profile"]),
  params: z.record(z.string(), z.unknown()),
  results: z.record(z.string(), z.unknown()),
});

export async function GET() {
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Sign in to use notebooks" }, { status: 401 });
  const notebooks = await db.notebook.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    take: 100,
  });
  return NextResponse.json({
    notebooks: notebooks.map((n) => ({
      ...n,
      params: JSON.parse(n.params || "{}"),
      results: JSON.parse(n.results || "{}"),
    })),
  });
}

export async function POST(req: NextRequest) {
  sweepIfNeeded();
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Sign in to save notebooks" }, { status: 401 });
  if (!rateLimit(`notebooks:post:${userId}`, 30, 60_000).ok) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }
  const parsed = NotebookCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  const { title, recipe, params, results } = parsed.data;
  const notebook = await db.notebook.create({
    data: {
      userId,
      title,
      recipe,
      params: JSON.stringify(params),
      results: JSON.stringify(results),
    },
  });
  return NextResponse.json(
    { notebook: { ...notebook, params, results } },
    { status: 201 }
  );
}
