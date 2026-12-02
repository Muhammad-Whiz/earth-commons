import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUserId } from '@/lib/api-guard'
import { ensureClassTables } from '@/lib/db-bootstrap'
import { buildClassDetail, canManage } from '@/lib/classroom'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'

export const dynamic = 'force-dynamic'

async function sessionRole(): Promise<string | undefined> {
 const session = await getServerSession(authOptions)
 return (session?.user as { role?: string } | undefined)?.role
}

/**
 * GET: one class. Teachers/admins get the full roster with per-student
 * progress computed from real records; enrolled students get their own row
 * only (privacy is enforced here, not just in the UI).
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ classId: string }> }) {
 await ensureClassTables()
 const userId = await requireUserId()
 if (!userId) {
  return NextResponse.json({ error: 'Sign in to view a class.' }, { status: 401 })
 }
 const { classId } = await params
 const detail = await buildClassDetail(classId, userId, await sessionRole())
 if (!detail) {
  return NextResponse.json({ error: 'Class not found, or you are neither its teacher nor an enrolled student.' }, { status: 404 })
 }
 return NextResponse.json({ class: detail })
}

/** DELETE: the class teacher (or an admin) deletes the class. Cascades. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ classId: string }> }) {
 await ensureClassTables()
 const userId = await requireUserId()
 if (!userId) {
  return NextResponse.json({ error: 'Sign in first.' }, { status: 401 })
 }
 const { classId } = await params
 const klass = await db.class.findUnique({ where: { id: classId }, select: { id: true, name: true, teacherId: true } })
 if (!klass) {
  return NextResponse.json({ error: 'Class not found.' }, { status: 404 })
 }
 if (!canManage(await sessionRole(), klass.teacherId, userId)) {
  return NextResponse.json({ error: 'Only the class teacher or an administrator can delete a class.' }, { status: 403 })
 }
 await db.class.delete({ where: { id: klass.id } })
 return NextResponse.json({ deleted: { id: klass.id, name: klass.name } })
}
