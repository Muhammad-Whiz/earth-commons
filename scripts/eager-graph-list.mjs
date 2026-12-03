// List every JS resource fetched during homepage load with transfer size.
// Usage: node scripts/eager-graph-list.mjs <base-url>
import { createRequire } from 'node:module'
const require = createRequire('/home/z/.npm-global/lib/node_modules/')
const { chromium } = require('playwright')

const base = process.argv[2] || 'http://localhost:3000'
const exe = process.env.CHROME_PATH || '/home/z/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome'
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const rows = []
page.on('response', async (r) => {
  const ct = r.headers()['content-type'] || ''
  if (!ct.includes('javascript')) return
  const isInitiator = true // playwright cannot see initiator easily; rely on order + html refs below
  rows.push({ url: r.url(), size: (await r.body().catch(() => Buffer.alloc(0))).length })
})
await page.goto(base + '/', { waitUntil: 'networkidle', timeout: 60000 })
// Which scripts does the initial HTML reference directly (eager graph)?
await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 60000 })
const html = await page.content()
await page.waitForLoadState('networkidle').catch(() => {})
const htmlRefs = [...html.matchAll(/\/_next\/static\/[a-z0-9/]+\/([a-z0-9]+)\.js/g)].map((m) => m[1])
await browser.close()
rows.sort((a, b) => b.size - a.size)
let eagerTotal = 0
console.log('HTML-referenced chunk ids:', new Set(htmlRefs).size)
for (const r of rows) {
  const id = r.url.split('/').pop().replace('.js', '')
  const eager = htmlRefs.includes(id)
  if (eager) eagerTotal += r.size
  console.log(`${eager ? 'EAGER' : 'lazy '} ${(r.size / 1024).toFixed(1).padStart(7)} KB  ${id}${eager && htmlRefs.filter((x) => x === id).length > 1 ? ' (x' + htmlRefs.filter((x) => x === id).length + ')' : ''}`)
}
console.log(`TOTAL transfer ${(rows.reduce((s, r) => s + r.size, 0) / 1024).toFixed(0)} KB; HTML-referenced approx ${(eagerTotal / 1024).toFixed(0)} KB`)
