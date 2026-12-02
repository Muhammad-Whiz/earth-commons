import type { Metadata } from 'next'
import Link from 'next/link'
import { db } from '@/lib/db'
import { ensureCollabTables } from '@/lib/db-bootstrap'
import { JoinClient } from './join-client'

export const dynamic = 'force-dynamic'

/**
 * V3 Phase 10: public invite landing. /join/{token} shows what project the
 * link opens and lets the signed-in user join as a collaborator. Honest
 * states for revoked, expired and used-up invites; no secrets exposed.
 */

const TOKEN_RE = /^[A-HJ-NP-Z2-9]{12}$/

async function loadInvite(token: string) {
  if (!TOKEN_RE.test(token)) return null
  try {
    await ensureCollabTables()
  } catch {
    return null
  }
  return db.projectInvite.findUnique({
    where: { token },
    select: {
      usesRemaining: true,
      expiresAt: true,
      revoked: true,
      project: { select: { id: true, title: true, kind: true, description: true, owner: { select: { name: true, email: true } } } },
    },
  })
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>
}): Promise<Metadata> {
  const { token } = await params
  if (!TOKEN_RE.test(token)) return { title: 'Invite not found' }
  const invite = await loadInvite(token).catch(() => null)
  if (!invite || !invite.project) return { title: 'Invite not found' }
  return {
    title: `Join ${invite.project.title} on EARTH COMMONS`,
    description: invite.project.description
      ? `${invite.project.description.slice(0, 160)} | Shared project invite.`
      : `Collaborate on ${invite.project.title}, a shared EARTH COMMONS project.`,
  }
}

function fmtDate(d: Date | null): string {
  if (!d) return 'unknown'
  return new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  if (!TOKEN_RE.test(token)) {
    return <JoinShell><p className="text-sm text-muted-foreground">This invite link is malformed.</p></JoinShell>
  }
  const invite = await loadInvite(token).catch(() => null)

  if (!invite || !invite.project) {
    return (
      <JoinShell>
        <p className="text-sm font-medium">Invite not found</p>
        <p className="text-sm text-muted-foreground">The link may have been mistyped or deleted.</p>
      </JoinShell>
    )
  }

  const dead =
    invite.revoked ? 'revoked by the owner'
    : invite.expiresAt <= new Date() ? 'expired'
    : invite.usesRemaining <= 0 ? 'used up'
    : null

  if (dead) {
    return (
      <JoinShell>
        <p className="text-sm font-medium">This invite is {dead}</p>
        <p className="text-sm text-muted-foreground">
          Ask the project owner for a fresh link.
        </p>
      </JoinShell>
    )
  }

  return (
    <JoinShell>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Shared project invite</p>
      <h1 className="mt-1 text-2xl font-semibold">{invite.project.title}</h1>
      <p className="mt-1 text-xs text-muted-foreground">
        Owned by {invite.project.owner?.name ?? invite.project.owner?.email ?? 'the owner'} | expires{' '}
        {fmtDate(invite.expiresAt)} | {invite.usesRemaining} use{invite.usesRemaining === 1 ? '' : 's'} left
      </p>
      {invite.project.description && (
        <p className="mt-3 max-w-md text-sm text-muted-foreground">{invite.project.description}</p>
      )}
      <JoinClient token={token} projectTitle={invite.project.title} />
    </JoinShell>
  )
}

function JoinShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <div className="w-full space-y-3 rounded-xl border bg-card p-6 text-center shadow-sm">
          {children}
        </div>
        <p className="mt-6 text-center text-[11px] text-muted-foreground">
          EARTH COMMONS |{' '}
          <Link href="/" className="underline">
            open the platform
          </Link>
        </p>
      </main>
      <footer className="mt-auto border-t bg-background pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-3xl px-4 py-3 text-center text-[11px] text-muted-foreground">
          <span>
            EARTH COMMONS, the free web GIS for geography education &middot;{' '}
            <a href="https://muhammadwhiz.vercel.app" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">
              Built by MuhammadWhiz
            </a>
          </span>
        </div>
      </footer>
    </div>
  )
}
