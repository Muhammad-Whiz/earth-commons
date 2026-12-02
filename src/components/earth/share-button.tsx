'use client'

// Reusable "Share public link" action (V3 Phase 8).
// Posts a kind-specific payload to /api/share, receives the stable public
// token URL, copies it to the clipboard and toasts the honest moderation
// state (live link now, gallery listing after admin approval).

import { useState } from 'react'
import { Link2, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toast } from '@/hooks/use-toast'
import { copyText } from '@/lib/clipboard'
import type { ShareKind } from '@/lib/share'

interface ShareLinkButtonProps {
  kind: ShareKind
  /** Returns the POST body WITHOUT the kind field; throw to abort with the error message. */
  buildPayload: () => Promise<Record<string, unknown>> | Record<string, unknown>
  label?: string
  size?: 'sm' | 'default' | 'xs'
  className?: string
  /** Icon-only compact mode for tight headers; aria-label keeps it accessible. */
  iconOnly?: boolean
  onShared?: (url: string) => void
}

export function ShareLinkButton({
  kind,
  buildPayload,
  label = 'Share public link',
  size = 'sm',
  className,
  iconOnly = false,
  onShared,
}: ShareLinkButtonProps) {
  const [busy, setBusy] = useState(false)

  const share = async () => {
    if (busy) return
    setBusy(true)
    try {
      const payload = await buildPayload()
      const res = await fetch('/api/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, ...payload }),
      })
      const data = (await res.json().catch(() => null)) as
        | { url?: string; galleryNote?: string; error?: string }
        | null
      if (!res.ok || !data?.url) {
        throw new Error(data?.error ?? `Share failed (HTTP ${res.status})`)
      }
      const absolute = `${window.location.origin}${data.url}`
      const copied = await copyText(absolute)
      onShared?.(absolute)
      toast({
        title: copied ? 'Public link copied' : 'Public link ready',
        description: `${absolute} ${data.galleryNote ?? ''}`.trim(),
      })
    } catch (e) {
      toast({
        title: 'Could not share',
        description: e instanceof Error ? e.message : 'Unknown error',
        variant: 'destructive',
      })
    } finally {
      setBusy(false)
    }
  }

  if (iconOnly) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={className}
        onClick={share}
        disabled={busy}
        aria-label={label}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Link2 className="h-4 w-4" aria-hidden="true" />}
      </Button>
    )
  }

  return (
    <Button
      type="button"
      size={size === 'xs' ? 'sm' : size}
      variant="outline"
      className={`h-7 text-xs gap-1 ${className ?? ''}`}
      onClick={share}
      disabled={busy}
      aria-label={label}
    >
      {busy ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <Link2 className="h-3 w-3" aria-hidden="true" />}
      {label}
    </Button>
  )
}
