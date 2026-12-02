'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Loader2 } from 'lucide-react'

/**
 * V3 Phase 12: the real interest form behind the honest pricing and donor
 * pages. Submits to /api/pricing/interest, which stores the request in the
 * live database for admin follow-up. There is no payment processor anywhere
 * on the site and the pages say so verbatim; this form records genuine
 * intent instead of pretending to sell anything.
 */
export function InterestForm({ kind }: { kind: 'classroom' | 'donor' }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [org, setOrg] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const r = await fetch('/api/pricing/interest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, org, kind, message }),
      })
      const d = (await r.json().catch(() => null)) as { ok?: boolean; error?: string } | null
      if (!r.ok || !d?.ok) throw new Error(d?.error ?? `HTTP ${r.status}`)
      setDone(`Request recorded in the live database. We read every submission and reply by email; nothing was charged because no payment processor is wired yet.`)
      setName('')
      setEmail('')
      setOrg('')
      setMessage('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed')
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <div className="rounded-lg border border-emerald-600/40 bg-emerald-500/5 p-4">
        <p className="text-sm font-medium">Request recorded</p>
        <p className="mt-1 text-xs text-muted-foreground">{done}</p>
        <Button size="sm" variant="outline" className="mt-3" onClick={() => setDone(null)}>
          Submit another request
        </Button>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border p-4">
      <p className="text-sm font-medium">
        {kind === 'classroom' ? 'Register interest: classroom license' : 'Supporter and donor interest'}
      </p>
      <p className="text-xs text-muted-foreground">
        This form writes a real row into the EARTH COMMONS database. No payment happens here: nothing is charged,
        nothing is subscribed, and the page will never pretend otherwise.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${kind}-name`}>Your name</Label>
          <Input id={`${kind}-name`} value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} placeholder="Amara Okafor" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${kind}-email`}>Email</Label>
          <Input id={`${kind}-email`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={200} placeholder="you@school.edu" />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${kind}-org`}>{kind === 'classroom' ? 'School or organization (optional)' : 'Organization (optional)'}</Label>
        <Input id={`${kind}-org`} value={org} onChange={(e) => setOrg(e.target.value)} maxLength={160} placeholder="Greenfield High School" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${kind}-message`}>Message (optional)</Label>
        <Textarea
          id={`${kind}-message`}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={1000}
          rows={3}
          placeholder={kind === 'classroom' ? 'How many classrooms, which subjects, when would you start?' : 'What would you like your support to fund?'}
        />
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
      <Button type="submit" disabled={busy} className="w-full sm:w-auto">
        {busy ? <Loader2 className="mr-2 h-3 w-3 animate-spin" /> : null}
        {kind === 'classroom' ? 'Send license interest' : 'Send supporter interest'}
      </Button>
    </form>
  )
}
