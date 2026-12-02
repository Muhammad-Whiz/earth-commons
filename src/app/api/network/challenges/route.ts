import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const challenges = await db.challenge.findMany({
    where: { active: true },
    orderBy: { order: "asc" },
  });
  return NextResponse.json({ challenges });
}
