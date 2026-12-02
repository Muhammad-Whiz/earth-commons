import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { rateLimit, sweepIfNeeded } from "@/lib/api-guard";

export const dynamic = "force-dynamic";

/**
 * Public per-project detail for the Earth Network shelf.
 * Privacy contract (matches the Builder UI's promise):
 *   - linked builder sites expose AGGREGATE STATS ONLY (name, area, perimeter, buffer)
 *   - polygon geometry, weights and raw vertices NEVER leave the owner's account
 *   - notes stay private; nothing else about the owner is exposed
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ip = _req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
  if (!rateLimit(`network:detail:${ip}`, 60, 60_000).ok) {
    return NextResponse.json({ error: "Rate limit reached" }, { status: 429 });
  }
  sweepIfNeeded();

  const { id } = await params;
  const project = await db.project.findFirst({
    where: { id, isPublic: true },
    select: {
      id: true,
      title: true,
      kind: true,
      summary: true,
      publishedAt: true,
      createdAt: true,
      owner: { select: { name: true, username: true, role: true } },
      builderSites: {
        orderBy: { areaKm2: "desc" },
        select: {
          name: true,
          areaKm2: true,
          perimeterKm: true,
          bufferKm: true,
          createdAt: true,
        },
      },
    },
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found or not public" }, { status: 404 });
  }
  return NextResponse.json({
    project,
    privacyNote:
      "Linked builder sites are shown as aggregate statistics only (name, area, perimeter, influence buffer). Site geometry, scoring weights and the owner's notes remain private.",
  });
}
