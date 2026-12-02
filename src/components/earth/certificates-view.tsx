'use client'

import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { ShareLinkButton } from '@/components/earth/share-button'
import { copyText } from '@/lib/clipboard'
import { toast } from '@/hooks/use-toast'
import {
 Award, Copy, ExternalLink, Loader2, Printer, ShieldCheck,
} from 'lucide-react'

interface CertificateView {
 id: string
 code: string
 courseSlug: string
 courseTitle: string
 lessonsDone: number
 lessonsTotal: number
 quizScore: number
 quizTotal: number
 issuedAt: string
}

/** Module-level fetcher: pure data, no React state, so effects stay in the subscribe pattern. */
async function fetchCertificates(): Promise<{ certs: CertificateView[]; error?: string }> {
 try {
 const res = await fetch('/api/academy/certificates')
 if (res.ok) {
 const data = await res.json()
 return { certs: data.certificates ?? [] }
 }
 const data = await res.json().catch(() => ({}))
 return { certs: [], error: data.error ?? 'Failed to load certificates' }
 } catch {
 return { certs: [], error: 'Network error' }
 }
}

/**
 * Academy certificates: issued only after the server re-verifies from the
 * database that every lesson quiz of the course was completed. Each
 * certificate carries a public verification code that anyone can check at
 * the verify endpoint (printed on the PDF), so the credential is honest:
 * verifiable against the live registry, not a screenshot.
 */
export function CertificatesView() {
 const { data: session } = useSession()
 const signedIn = Boolean(session?.user)
 const [certs, setCerts] = useState<CertificateView[] | null>(null)
 const [error, setError] = useState<string | null>(null)
 const [reloadKey, setReloadKey] = useState(0)

 useEffect(() => {
 // signed-out users never reach the loader: the honest signed-out card renders instead
 if (!signedIn) return
 let alive = true
 fetchCertificates().then((r) => {
 if (!alive) return
 setCerts(r.certs)
 setError(r.error ?? null)
 })
 return () => {
 alive = false
 }
 }, [signedIn, reloadKey])

 /** Print-perfect certificate via the same hidden-iframe pattern as the dossier PDF. */
 function printCertificate(c: CertificateView) {
 const esc = (s: unknown) => String(s ?? '').replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch] as string))
 const verifyPath = `/api/academy/certificates/verify?code=${encodeURIComponent(c.code)}`
 const html = `<!doctype html><html><head><meta charset="utf-8"><title>Certificate ${esc(c.code)}</title><style>
 @page { size: A4 landscape; margin: 0; }
 body { font-family: Georgia, serif; color: #16301f; margin: 0; }
 .sheet { width: 277mm; height: 190mm; margin: 4mm auto; padding: 14mm; box-sizing: border-box;
 border: 3px solid #0f6e52; outline: 1px solid #0f6e52; outline-offset: -9mm; text-align: center;
 display: flex; flex-direction: column; justify-content: center; background: #fbfdfb; }
 .crest { font-size: 13px; letter-spacing: 4px; color: #0f6e52; text-transform: uppercase; }
 h1 { font-size: 40px; margin: 10mm 0 4mm; font-weight: normal; }
 .name { font-size: 26px; margin: 6mm 0; }
 .course { font-size: 17px; margin: 4mm 14mm; font-style: italic; }
 .stats { font-size: 12px; color: #41564a; margin-top: 5mm; }
 .code { font-family: 'Courier New', monospace; font-size: 13px; margin-top: 8mm; letter-spacing: 1px; }
 .verify { font-size: 10px; color: #5a6b60; margin-top: 2mm; }
 .footer { font-size: 10px; color: #5a6b60; margin-top: 10mm; }
 </style></head><body><div class="sheet">
 <div class="crest">Earth Commons Academy</div>
 <h1>Certificate of Completion</h1>
 <p>This certifies that the account holder</p>
 <p class="name">${esc(session?.user?.name || session?.user?.email?.split('@')[0] || 'Earth Commons student')}</p>
 <p>has completed every lesson of the course</p>
 <p class="course">&ldquo;${esc(c.courseTitle)}&rdquo;</p>
 <p class="stats">${c.lessonsDone} of ${c.lessonsTotal} lessons completed · quiz score ${c.quizScore}/${c.quizTotal} · issued ${new Date(c.issuedAt).toLocaleDateString()}</p>
 <p class="code">${esc(c.code)}</p>
 <p class="verify">Verify this certificate at ${esc(verifyPath)} on the issuing platform.</p>
 <p class="footer">Educational credential of EARTH COMMONS, generated from verified in-platform lesson progress. Licensed for educational use. Built by MuhammadWhiz.</p>
 </div></body></html>`
 const iframe = document.createElement('iframe')
 iframe.style.position = 'fixed'
 iframe.style.right = '0'
 iframe.style.bottom = '0'
 iframe.style.width = '0'
 iframe.style.height = '0'
 iframe.style.border = '0'
 document.body.appendChild(iframe)
 iframe.srcdoc = html
 iframe.onload = () => {
 iframe.contentWindow?.focus()
 iframe.contentWindow?.print()
 setTimeout(() => iframe.remove(), 4000)
 }
 }

 if (!signedIn) {
 return (
 <Card>
 <CardContent className="py-6 space-y-2 text-center">
 <Award className="h-6 w-6 text-muted-foreground mx-auto" aria-hidden />
 <p className="text-sm font-medium">Certificates need an account</p>
 <p className="text-xs text-muted-foreground max-w-md mx-auto">
 A certificate is a verifiable claim: it is issued against your account after the server
 re-checks that every lesson quiz of the course is genuinely completed. Browse the courses
 freely without one.
 </p>
 </CardContent>
 </Card>
 )
 }

 if (certs === null) {
 return (
 <div className="flex-1 flex items-center justify-center">
 <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
 </div>
 )
 }

 return (
 <div className="space-y-4">
 <div>
 <h2 className="text-sm font-semibold flex items-center gap-2">
 <Award className="h-4 w-4 text-primary" /> Certificates
 </h2>
 <p className="text-xs text-muted-foreground mt-1">
 Issued only after the server re-verifies your lesson progress in the database. Every
 certificate carries a public verification code anyone can check, so the credential is
 verifiable, not decorative.
 </p>
 </div>

 {error && <p className="text-xs text-destructive">{error}</p>}

 {certs.length === 0 ? (
 <Card>
 <CardContent className="py-6 text-center text-sm text-muted-foreground">
 No certificates yet. Finish every lesson quiz of a course, then claim its certificate
 from that course page.
 </CardContent>
 </Card>
 ) : (
 <ScrollArea className="max-h-96">
 <div className="space-y-3 pr-2">
 {certs.map((c) => (
 <Card key={c.id}>
 <CardHeader className="pb-1">
 <CardTitle className="text-sm flex items-start justify-between gap-2 min-w-0">
 <span className="truncate min-w-0" title={c.courseTitle}>{c.courseTitle}</span>
 <Badge variant="default" className="shrink-0 gap-1">
 <ShieldCheck className="h-3 w-3" /> verified
 </Badge>
 </CardTitle>
 </CardHeader>
 <CardContent className="space-y-2">
 <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
 <span className="font-mono text-foreground/80">{c.code}</span>
 <span>quiz {c.quizScore}/{c.quizTotal}</span>
 <span>{c.lessonsDone}/{c.lessonsTotal} lessons</span>
 <span>issued {new Date(c.issuedAt).toLocaleDateString()}</span>
 </div>
 <div className="flex flex-wrap items-center gap-2">
 <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => printCertificate(c)}>
 <Printer className="h-3 w-3" /> Print / PDF
 </Button>
 <ShareLinkButton
 kind="certificate"
 label="Share public link"
 buildPayload={() => ({ certificateId: c.id })}
 />
 <a
 href={`/api/academy/certificates/verify?code=${encodeURIComponent(c.code)}`}
 target="_blank"
 rel="noreferrer"
 className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground h-7"
 >
 <ExternalLink className="h-3 w-3" /> Public verification
 </a>
 </div>
 <div className="rounded-md border bg-muted/40 p-2.5">
 <div className="flex items-center justify-between gap-2">
 <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Embeddable badge (V3)</p>
 <Button
 size="sm"
 variant="ghost"
 className="h-6 text-[10px] gap-1"
 onClick={() => {
 void copyText(`<img src="https://earth-commons-ruby.vercel.app/api/academy/certificates/badge?code=${encodeURIComponent(c.code)}" width="420" height="112" alt="Earth Commons verified certificate" />`)
 toast({ title: 'Badge embed snippet copied', description: 'Paste it into any website HTML to show the live-verified badge.' })
 }}
 >
 <Copy className="h-3 w-3" /> copy embed snippet
 </Button>
 </div>
 <img
 src={`/api/academy/certificates/badge?code=${encodeURIComponent(c.code)}`}
 width="420"
 height="112"
 alt={`Live-verified Earth Commons badge for certificate ${c.code}`}
 className="mt-1.5 rounded border"
 loading="lazy"
 />
 <p className="mt-1 text-[10px] text-muted-foreground">
 Rendered live from the same registry as public verification, so the badge stays honest.
 </p>
 </div>
 </CardContent>
 </Card>
 ))}
 </div>
 </ScrollArea>
 )}
 </div>
 )
}
