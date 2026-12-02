import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Moderated activity feed. v1 moderation: content rules + self-report labels;
 *  a full moderation suite (report queue, admin actions) is a later phase. */
export async function GET(_req: NextRequest) {
  const activities = await db.activity.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      type: true,
      message: true,
      createdAt: true,
      user: { select: { name: true, username: true } },
    },
  });
  return NextResponse.json({ activities });
}
