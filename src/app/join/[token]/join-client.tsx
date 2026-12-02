'use client'

import { useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Loader2, Users, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'

/**
 * Client half of the invite landing: joins via POST /api/collab/invite/{token}.
 * Signed-out visitors get an honest two-step: sign in on the main app, come
 * back to this link, join. No silent redirects, no fake states.
 */
export function JoinClient({ token, projectTitle }: { token: string; projectTitle: string }) {
  const { data: session, status: sessionStatus } = useSession()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [joined, setJoined] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const join = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`/api/collab/invite/${token}`, { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
      setJoined(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Join failed')
    } finally {
      setBusy(false)
    }
  }

  if (sessionStatus === 'loading') {
    return (
      <div className="flex items-center justify-center py-3 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
      </div>
    )
  }

  if (joined) {
    return (
      <div className="space-y-3 py-2">
        <p className="flex items-center justify-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400">
          <Check className="h-4 w-4" /> You joined {projectTitle}
        </p>
        <Button className="w-full" onClick={() => router.push('/')}>
          Open it in the app
        </Button>
      </div>
    )
  }

  if (!session?.user) {
    return (
      <div className="space-y-3 py-2">
        <p className="text-sm text-muted-foreground">
          Sign in first, then come back to this link to join. The platform opens in the same browser.
        </p>
        <Button className="w-full" onClick={() => router.push('/')}>
          Sign in on EARTH COMMONS
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-3 py-2">
      <p className="text-sm text-muted-foreground">
        Joining as <span className="font-medium text-foreground">{session.user.name ?? session.user.email}</span>
      </p>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button className="w-full gap-1.5" onClick={join} disabled={busy}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Users className="h-4 w-4" />}
        Join {projectTitle}
      </Button>
      <p className="text-[11px] text-muted-foreground">
        Collaborators share notes, map pins and the activity log.{' '}
        <Link href="/" className="underline">
          Learn what the app does
        </Link>
      </p>
    </div>
  )
}
