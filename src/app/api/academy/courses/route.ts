import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUserId } from "@/lib/api-guard";

export const dynamic = "force-dynamic";

export async function GET() {
  const userId = await requireUserId();
  const courses = await db.course.findMany({
    where: { published: true },
    orderBy: { order: "asc" },
    include: {
      lessons: {
        orderBy: { order: "asc" },
        select: { id: true, slug: true, title: true, order: true },
      },
    },
  });

  const progress = userId
    ? await db.lessonProgress.findMany({ where: { userId } })
    : [];
  const progressByLesson = new Map(progress.map((p) => [p.lessonId, p]));

  const shaped = courses.map((c) => {
    const completed = c.lessons.filter((l) => progressByLesson.has(l.id)).length;
    const quizScores = c.lessons
      .map((l) => progressByLesson.get(l.id))
      .filter(Boolean) as Array<{ quizScore: number; quizTotal: number }>;
    return {
      id: c.id,
      slug: c.slug,
      title: c.title,
      subject: c.subject,
      level: c.level,
      summary: c.summary,
      objectives: JSON.parse(c.objectives || "[]"),
      estimatedMin: c.estimatedMin,
      lessonCount: c.lessons.length,
      lessons: c.lessons.map((l) => ({
        id: l.id,
        slug: l.slug,
        title: l.title,
        completed: progressByLesson.has(l.id),
        quiz: progressByLesson.get(l.id)
          ? { score: progressByLesson.get(l.id)!.quizScore, total: progressByLesson.get(l.id)!.quizTotal }
          : null,
      })),
      completedCount: completed,
      quizScoreSum: quizScores.reduce((n, q) => n + q.quizScore, 0),
      quizTotalSum: quizScores.reduce((n, q) => n + q.quizTotal, 0),
    };
  });

  return NextResponse.json({ courses: shaped, signedIn: Boolean(userId) });
}
