#!/usr/bin/env node
/**
 * V3 Phase 12 performance re-profile: honest prod numbers.
 * Downloads the live JS chunks referenced by the prod homepage, sums their
 * transfer sizes, and times a set of real routes. No estimates: every number
 * comes from a real HTTP fetch printed with its value.
 * Usage: node scripts/perf-profile.mjs <label>
 */
const BASE = 'https://earth-commons-ruby.vercel.app'
const label = process.argv[2] || 'profile'

async function timed(path, auth) {
  const t0 = Date.now()
  const headers = auth ? { Authorization: `Bearer ${auth}` } : {}
  const r = await fetch(BASE + path, { headers, redirect: 'manual' })
  let bodyLen = 0
  try { const b = await r.text(); bodyLen = b.length } catch {}
  return { path, status: r.status, ms: Date.now() - t0, bodyLen }
}

async function bundleKb() {
  const r = await fetch(BASE + '/')
  const html = await r.text()
  const urls = [...new Set([...html.matchAll(/\/_next\/static\/[^"']+\.js/g)].map((m) => m[0]))]
  let total = 0
  let count = 0
  const sizes = []
  // limited parallelism to be kind to the edge
  for (let i = 0; i < urls.length; i += 6) {
    const slice = urls.slice(i, i + 6)
    const rs = await Promise.all(slice.map((u) => fetch(BASE + u)))
    for (const rr of rs) {
      const t = await rr.text()
      total += t.length
      count += 1
      sizes.push([rr.url.split('/').pop().slice(0, 40), Math.round(t.length / 1024)])
    }
  }
  sizes.sort((a, b) => b[1] - a[1])
  return { chunks: count, kb: Math.round(total / 1024), top: sizes.slice(0, 6) }
}

const CRON = process.env.CRON_SECRET
const routes = [
  { p: '/', auth: false },
  { p: '/api/health', auth: false },
  { p: '/api/academy/flashcards', auth: false },
  { p: '/api/academy/paths', auth: false },
  { p: '/gallery', auth: false },
  { p: '/api/cron/pulse?mode=latest', auth: CRON },
  { p: '/api/cron/news?mode=latest', auth: CRON },
]

console.log(`== PERF PROFILE ${label} @ ${new Date().toISOString()} ==`)
const b = await bundleKb()
console.log(`homepage JS bundle: ${b.chunks} chunks, ${b.kb} KB total`)
for (const [n, kb] of b.top) console.log(`  top chunk ${n}: ${kb} KB`)
for (const rt of routes) {
  const t = await timed(rt.p, rt.auth)
  console.log(`route ${rt.p}: ${t.status} in ${t.ms} ms (${Math.round(t.bodyLen / 1024)} KB body)`)
}
