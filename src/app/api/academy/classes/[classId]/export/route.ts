import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUserId } from '@/lib/api-guard'
import { ensureClassTables } from '@/lib/db-bootstrap'
import { buildClassDetail } from '@/lib/classroom'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'

export const dynamic = 'force-dynamic'

/**
 * GET: CSV export of the class roster with per-student progress.
 * Teacher or admin only. The CSV is generated from the same real records
 * the dashboard shows, so the export cannot disagree with the screen.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ classId: string }> }) {
 await ensureClassTables()
 const userId = await requireUserId()
 if (!userId) {
  return NextResponse.json({ error: 'Sign in first.' }, { status: 401 })
 }
 const { classId } = await params
 const session = await getServerSession(authOptions)
 const role = (session?.user as { role?: string } | undefined)?.role
 const detail = await buildClassDetail(classId, userId, role)
 if (!detail || !detail.canManage) {
  return NextResponse.json({ error: 'Only the class teacher or an administrator can export the roster.' }, { status: 403 })
 }

 const assignmentCols = detail.assignments
 const esc = (v: string | number | null) => {
  const s = v === null ? '' : String(v)
  return `"${s.replace(/"/g, '""')}"`
 }
 const header = ['name', 'email', 'joined', 'lessons done', 'quiz points earned', 'quiz points possible', 'certificates', ...assignmentCols.map((a) => `${a.kind}: ${a.title}`)]
 const lines = [header.map(esc).join(',')]
 for (const m of detail.members) {
  lines.push(
   [
    m.name,
    m.email ?? '',
    m.joinedAt,
    m.lessonsDone,
    m.quizScore,
    m.quizTotal,
    m.certificates,
    ...assignmentCols.map((a) => {
     const st = m.assignments.find((x) => x.assignmentId === a.id)
     return st ? `${st.status} (${st.detail})` : 'unassigned'
    }),
   ]
    .map(esc)
    .join(',')
  )
 }
 const csv = lines.join('\r\n')
 return new NextResponse(csv, {
  status: 200,
  headers: {
   'Content-Type': 'text/csv; charset=utf-8',
   'Content-Disposition': `attachment; filename="earth-commons-class-${detail.joinCode || detail.id}.csv"`,
   'Cache-Control': 'no-store',
  },
 })
}
