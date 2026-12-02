import { ImageResponse } from 'next/og'
import { db } from '@/lib/db'
import { ensureShareTables } from '@/lib/db-bootstrap'
import { parseSummary, isShareKind, SHARE_KIND_META } from '@/lib/share'

export const dynamic = 'force-dynamic'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

const TOKEN_RE = /^[A-HJ-NP-Z2-9]{12}$/

/**
 * Per-artifact Open Graph image so shared links preview beautifully in chat
 * apps and social cards. Rendered with next/og (satori) from the stored
 * snapshot; no external font fetch (system default), no fake data.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params
  if (!TOKEN_RE.test(token)) {
    return new Response('Not found', { status: 404 })
  }
  try {
    await ensureShareTables()
  } catch {
    return new Response('Not found', { status: 404 })
  }
  const row = await db.shareArtifact.findUnique({
    where: { token },
    select: { kind: true, title: true, summary: true },
  })
  if (!row || !isShareKind(row.kind)) {
    return new Response('Not found', { status: 404 })
  }

  const meta = SHARE_KIND_META[row.kind]
  const s = parseSummary<Record<string, unknown>>(row.summary) ?? {}
  const sharedBy = typeof s.sharedBy === 'string' && s.sharedBy ? s.sharedBy : null
  const title = row.title.length > 110 ? `${row.title.slice(0, 109)}...` : row.title

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: 64,
          backgroundColor: '#0d1512',
          color: '#eef5f1',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '10px 24px',
              borderRadius: 999,
              backgroundColor: '#059669',
              color: '#ffffff',
              fontSize: 26,
              fontWeight: 700,
              letterSpacing: 2,
            }}
          >
            {meta.short.toUpperCase()}
          </div>
          <div style={{ display: 'flex', fontSize: 30, fontWeight: 800, letterSpacing: 3, color: '#9fd6bd' }}>
            EARTH COMMONS
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            fontSize: sharedBy ? 56 : 64,
            fontWeight: 700,
            lineHeight: 1.15,
            maxWidth: 1040,
          }}
        >
          {title}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', fontSize: 26, color: '#b9cfc2' }}>
              {sharedBy ? `shared by ${sharedBy}` : meta.label}
            </div>
            <div style={{ display: 'flex', fontSize: 22, color: '#7d948a' }}>
              snapshot on the free web GIS for geography education
            </div>
          </div>
          <div style={{ display: 'flex', fontSize: 24, color: '#7d948a' }}>
            earth-commons-ruby.vercel.app
          </div>
        </div>
      </div>
    ),
    size,
  )
}
