import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Public project shelf, everything a member has chosen to publish. */
export async function GET(_req: NextRequest) {
 const projects = await db.project.findMany({
 where: { isPublic: true },
 orderBy: { publishedAt: "desc" },
 take: 60,
 select: {
 id: true,
 title: true,
 kind: true,
 summary: true,
 publishedAt: true,
 owner: { select: { name: true, username: true, role: true } },
 },
 });
 return NextResponse.json({ projects });
}
