import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUserId, rateLimit, sweepIfNeeded } from "@/lib/api-guard";

export const dynamic = "force-dynamic";

const ProgressSchema = z.object({
  lessonId: z.string().trim().min(4).max(64),
  answers: z.array(z.number().int().min(0).max(9)).min(1).max(20),
});

export async function GET() {
  const userId = await requireUserId();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const progress = await db.lessonProgress.findMany({
    where: { userId },
    include: { lesson: { select: { slug: true, title: true, courseId: true } } },
    orderBy: { completedAt: "desc" },
  });
  return NextResponse.json({ progress });
}

/** First hop of the proxy chain, falling back to x-real-ip, then a shared bucket. */
function clientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  const first = fwd?.split(",")[0]?.trim();
  if (first) return first;
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

/**
 * Grade a lesson quiz server-side: the client submits chosen option indexes;
 * the answer key never leaves the server until grading. Grading is identical
 * for signed-in and anonymous callers; only signed-in callers also get the
 * result persisted via lessonProgress upsert.
 */
async function gradeLesson(body: unknown, userId: string | null): Promise<NextResponse> {
  const parsed = ProgressSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }
  const { lessonId, answers } = parsed.data;

  const lesson = await db.lesson.findUnique({
    where: { id: lessonId },
    include: { quiz: { orderBy: { order: "asc" } } },
  });
  if (!lesson) return NextResponse.json({ error: "Lesson not found" }, { status: 404 });
  if (lesson.quiz.length === 0) {
    return NextResponse.json({ error: "Lesson has no quiz" }, { status: 400 });
  }

  let score = 0;
  const grading = lesson.quiz.map((q, i) => {
    const chosen = answers[i] ?? -1;
    const correct = chosen === q.answerIdx;
    if (correct) score += 1;
    return {
      prompt: q.prompt,
      chosen: chosen >= 0 ? chosen : null,
      answerIdx: q.answerIdx,
      correct,
      options: JSON.parse(q.options || "[]") as string[],
      explain: q.explain,
    };
  });

  if (userId) {
    await db.lessonProgress.upsert({
      where: { userId_lessonId: { userId, lessonId } },
      update: { quizScore: score, quizTotal: lesson.quiz.length, completedAt: new Date() },
      create: { userId, lessonId, quizScore: score, quizTotal: lesson.quiz.length },
    });
  }

  return NextResponse.json({
    score,
    total: lesson.quiz.length,
    grading,
    saved: Boolean(userId),
  });
}

/**
 * POST accepts both signed-in and anonymous submissions. Anonymous students
 * still see their score (nothing is readable-only about grading), nothing is
 * persisted for them and they are rate limited per IP (30 req/min).
 */
export async function POST(req: NextRequest) {
  sweepIfNeeded();
  const userId = await requireUserId();
  const body: unknown = await req.json().catch(() => null);

  if (!userId) {
    if (!rateLimit(`academy:anon:${clientIp(req)}`, 30, 60_000).ok) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }
    return gradeLesson(body, null);
  }

  if (!rateLimit(`academy:post:${userId}`, 60, 60_000).ok) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }
  return gradeLesson(body, userId);
}
