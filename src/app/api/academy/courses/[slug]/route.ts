import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUserId } from "@/lib/api-guard";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const userId = await requireUserId();
  const { slug } = await params;
  const course = await db.course.findUnique({
    where: { slug },
    include: {
      lessons: {
        orderBy: { order: "asc" },
        include: { quiz: { orderBy: { order: "asc" } } },
      },
    },
  });
  if (!course) return NextResponse.json({ error: "Course not found" }, { status: 404 });

  const progress = userId
    ? await db.lessonProgress.findMany({
        where: { userId, lessonId: { in: course.lessons.map((l) => l.id) } },
      })
    : [];
  const progressByLesson = new Map(progress.map((p) => [p.lessonId, p]));

  return NextResponse.json({
    course: {
      id: course.id,
      slug: course.slug,
      title: course.title,
      subject: course.subject,
      level: course.level,
      summary: course.summary,
      objectives: JSON.parse(course.objectives || "[]"),
      estimatedMin: course.estimatedMin,
      lessons: course.lessons.map((l) => ({
        id: l.id,
        slug: l.slug,
        title: l.title,
        order: l.order,
        body: l.body,
        exercise: l.exercise,
        exerciseDept: l.exerciseDept,
        datasetRefs: JSON.parse(l.datasetRefs || "[]"),
        completed: progressByLesson.has(l.id),
        quizScore: progressByLesson.get(l.id)?.quizScore ?? null,
        quizTotal: progressByLesson.get(l.id)?.quizTotal ?? null,
        quiz: l.quiz.map((q) => ({
          id: q.id,
          prompt: q.prompt,
          options: JSON.parse(q.options || "[]"),
          // answerIdx + explain withheld until grading (POST /progress)
          order: q.order,
        })),
      })),
    },
    signedIn: Boolean(userId),
  });
}
