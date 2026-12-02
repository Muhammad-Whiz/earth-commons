import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { rateLimit, sweepIfNeeded } from '@/lib/api-guard'

export const dynamic = 'force-dynamic'

const RoleSchema = z.object({
 userId: z.string().trim().min(4).max(64),
 role: z.enum(['student', 'teacher', 'professional', 'admin']),
})

/**
 * Team roles management, admin-only.
 *
 * Roles mirror the User.role column: student | teacher | professional | admin.
 * Bootstrap path on a fresh deployment: put the first admin's email in the
 * ADMIN_EMAILS env, they sign in once (the NextAuth jwt callback promotes
 * them), then every further role change happens here. A admin cannot demote
 * themselves, which prevents the one-admin account from locking the panel.
 */
async function requireAdmin() {
 const session = await getServerSession(authOptions)
 const user = session?.user
 if (!user || user.role !== 'admin') {
  return { user: null, res: NextResponse.json(
   { error: 'Team roles are restricted to administrators. Set ADMIN_EMAILS on the deployment and sign in with that account once to bootstrap.' },
   { status: 403 },
  ) }
 }
 return { user, res: null }
}

export async function GET() {
 sweepIfNeeded()
 const { user, res } = await requireAdmin()
 if (!user) return res

 const users = await db.user.findMany({
  select: { id: true, name: true, email: true, role: true, createdAt: true },
  orderBy: { createdAt: 'asc' },
 })
 return NextResponse.json({
  users: users.map((u) => ({
   id: u.id,
   name: u.name,
   email: u.email,
   role: u.role,
   createdAt: u.createdAt.toISOString(),
  })),
 })
}

export async function POST(req: NextRequest) {
 sweepIfNeeded()
 const { user, res } = await requireAdmin()
 if (!user) return res
 if (!rateLimit(`roles:post:${user.id ?? 'admin'}`, 30, 60_000).ok) {
  return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
 }

 const body: unknown = await req.json().catch(() => null)
 const parsed = RoleSchema.safeParse(body)
 if (!parsed.success) {
  return NextResponse.json({ error: 'userId and a valid role (student, teacher, professional, admin) are required' }, { status: 400 })
 }
 const { userId, role } = parsed.data

 if (user.id && user.id === userId && role !== 'admin') {
  return NextResponse.json({ error: 'You cannot demote your own account; another admin must do that.' }, { status: 400 })
 }

 const target = await db.user.findUnique({ where: { id: userId }, select: { id: true, email: true } })
 if (!target) return NextResponse.json({ error: 'User not found' }, { status: 404 })

 const updated = await db.user.update({ where: { id: userId }, data: { role }, select: { id: true, email: true, role: true } })
 return NextResponse.json({ ok: true, user: updated })
}
