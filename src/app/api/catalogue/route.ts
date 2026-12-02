import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

function safeParseTags(s: string | null | undefined): string[] {
 try {
 const v = JSON.parse(s ?? "[]");
 return Array.isArray(v) ? v.map(String) : [];
 } catch {
 return [];
 }
}

export async function GET(req: NextRequest) {
 const url = new URL(req.url);
 const category = url.searchParams.get("category");
 const q = url.searchParams.get("q")?.trim().toLowerCase();

 const sources = await db.dataSource.findMany({
 where: category && category !== "all" ? { category } : undefined,
 orderBy: [{ category: "asc" }, { title: "asc" }],
 include: { datasets: { orderBy: { title: "asc" } } },
 });

 // tags stored as JSON array strings (portable schema), parse at the API boundary
 const withParsedTags = sources.map((s) => ({
 ...s,
 datasets: s.datasets.map((d) => ({ ...d, tags: safeParseTags(d.tags) })),
 }));

 const filtered = q
 ? withParsedTags.filter(
 (s) =>
 s.title.toLowerCase().includes(q) ||
 s.provider.toLowerCase().includes(q) ||
 s.notes?.toLowerCase().includes(q) ||
 s.datasets.some(
 (d) =>
 d.title.toLowerCase().includes(q) ||
 d.tags.some((t) => t.toLowerCase().includes(q))
 )
 )
 : withParsedTags;

 const totals = {
 sources: filtered.length,
 datasets: filtered.reduce((n, s) => n + s.datasets.length, 0),
 live: filtered.reduce((n, s) => n + s.datasets.filter((d) => d.liveInApp).length, 0),
 };
 return NextResponse.json({ sources: filtered, totals });
}
