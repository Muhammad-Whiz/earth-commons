import { db } from '@/lib/db'
import { ensureCollabTables } from '@/lib/db-bootstrap'

export { ensureCollabTables }

/**
 * V3 Phase 10: collaboration lite helpers.
 *
 * Membership model: a Project has one owner (project.ownerUserId, the
 * workspace creator) plus ProjectMember rows. The owner always gets an
 * implicit membership: ensureOwnerMembership backfills the row lazily so
 * projects created before Phase 10 work without a migration. Access checks
 * accept owner-or-member; owner-only actions (invite creation, member
 * removal) check the explicit role.
 *
 * Every mutation writes a ProjectActivity row so the team panel shows an
 * honest activity log.
 */

/** Same read-aloud-safe alphabet as share tokens and certificate codes: no I, O, 0, 1. */
const TOKEN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function newCollabToken(length = 12): string {
  let s = ''
  for (let i = 0; i < length; i += 1) {
    s += TOKEN_ALPHABET[Math.floor(Math.random() * TOKEN_ALPHABET.length)]
  }
  return s
}

export type ProjectRole = 'owner' | 'collaborator'

export interface ProjectAccess {
  ok: boolean
  role: ProjectRole | null
  projectId?: string
  title?: string
  isOwner: boolean
}

/**
 * Membership check for a project. Backfills the owner membership row when the
 * project owner accesses it (lazy migration for pre-Phase-10 projects).
 */
export async function projectAccess(projectId: string, userId: string): Promise<ProjectAccess> {
  await ensureCollabTables()
  const project = await db.project.findUnique({ where: { id: projectId } })
  if (!project) return { ok: false, role: null, isOwner: false }

  if (project.ownerUserId === userId) {
    await ensureOwnerMembership(projectId, userId)
    return { ok: true, role: 'owner', projectId, title: project.title, isOwner: true }
  }
  const member = await db.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
  })
  if (!member) return { ok: false, role: null, projectId, isOwner: false }
  return { ok: true, role: 'collaborator', projectId, title: project.title, isOwner: false }
}

/** Idempotently ensure the owner has a ProjectMember row with role owner. */
export async function ensureOwnerMembership(projectId: string, userId: string): Promise<void> {
  await db.projectMember.upsert({
    where: { projectId_userId: { projectId, userId } },
    update: { role: 'owner' },
    create: { projectId, userId, role: 'owner' },
  })
}

export async function logActivity(input: {
  projectId: string
  userId: string | null
  actorName: string | null
  action: string
  detail?: string
}): Promise<void> {
  await db.projectActivity.create({
    data: {
      projectId: input.projectId,
      userId: input.userId,
      actorName: input.actorName,
      action: input.action,
      detail: input.detail?.slice(0, 300) ?? null,
    },
  })
  // keep the log bounded: last 200 rows per project
  const extra = await db.projectActivity.count({ where: { projectId: input.projectId } })
  if (extra > 200) {
    const old = await db.projectActivity.findMany({
      where: { projectId: input.projectId },
      orderBy: { createdAt: 'desc' },
      skip: 200,
      select: { id: true },
    })
    if (old.length > 0) {
      await db.projectActivity.deleteMany({ where: { id: { in: old.map((o) => o.id) } } })
    }
  }
}

/** Strip control characters from user text at the API boundary (chat convention). */
export function sanitizeText(v: string): string {
  return v.replace(/[\x00-\x1F\x7F]/g, ' ').trim()
}
