import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUserId, rateLimit, sweepIfNeeded } from "@/lib/api-guard";

export const dynamic = "force-dynamic";

const CompleteSchema = z.object({
 slug: z.string().trim().min(1).max(120),
});

/**
 * Self-reported challenge completion. Honest by design: the platform does NOT
 * verify the work (a moderation/verification suite is a later phase), the
 * feed labels these entries as self-reported.
 */
export async function POST(req: NextRequest) {
 sweepIfNeeded();
 const userId = await requireUserId();
 if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
 if (!rateLimit(`network:complete:${userId}`, 10, 60_000).ok) {
 return NextResponse.json({ error: "Too many requests" }, { status: 429 });
 }
 const parsed = CompleteSchema.safeParse(await req.json().catch(() => null));
 if (!parsed.success) {
 return NextResponse.json({ error: "Invalid input" }, { status: 400 });
 }
 const challenge = await db.challenge.findUnique({ where: { slug: parsed.data.slug } });
 if (!challenge || !challenge.active) {
 return NextResponse.json({ error: "Challenge not found" }, { status: 404 });
 }
 const user = await db.user.findUnique({ where: { id: userId }, select: { name: true } });
 const activity = await db.activity.create({
 data: {
 userId,
 type: "challenge_completed",
 challengeId: challenge.id,
 message: `${user?.name ?? "A member"} self-reported completing “${challenge.title}”`,
 },
 });
 return NextResponse.json({ activity }, { status: 201 });
}
