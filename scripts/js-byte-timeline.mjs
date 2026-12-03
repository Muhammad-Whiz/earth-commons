// JS byte-arrival timeline: which JS bytes land in the hydration-critical
// window, and when each big chunk arrives. Real Chromium, no throttling.
// Usage: node scripts/js-byte-timeline.mjs <url>
import { createRequire } from 'node:module'
const require = createRequire('/home/z/.npm-global/lib/node_modules/')
const { chromium } = require('playwright')

const url = process.argv[2]
if (!url) {
  console.error('usage: node scripts/js-byte-timeline.mjs <url>')
  process.exit(1)
}
const EXEC = `${process.env.HOME}/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome`
const browser = await chromium.launch({ executablePath: EXEC, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const context = await browser.newContext({
  viewport: { width: 412, height: 823 },
  userAgent:
    'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
})
const page = await context.newPage()
const rows = []
let fcp = -1
page.on('response', async (r) => {
  const ct = r.headers()['content-type'] || ''
  if (!ct.includes('javascript')) return
  const size = (await r.body().catch(() => Buffer.alloc(0))).length
  rows.push({ url: r.url().split('/').pop(), size, t: Date.now() })
})
page.on('domcontentloaded', () => {})
await page.goto(url, { waitUntil: 'load', timeout: 90000 })
await page.waitForTimeout(9000)
fcp = await page.evaluate(() => {
  const e = performance.getEntriesByName('first-contentful-paint')[0]
  return e ? e.startTime : -1
})
// normalize arrival times to the navigation start (performance.now equivalent)
const navStart = Date.now() - (await page.evaluate(() => performance.now()))
await browser.close()
const t0 = navStart
let sum3 = 0
let sumFcp = 0
const seen = new Map()
for (const r of rows) {
  const rel = (r.t - t0) / 1000
  const prev = seen.get(r.url)
  if (prev) { continue }
  seen.set(r.url, rel)
  if (rel <= 3) sum3 += r.size
  if (fcp >= 0 && rel * 1000 <= fcp) sumFcp += r.size
}
console.log(`fcp=${fcp >= 0 ? Math.round(fcp) + 'ms' : 'n/a'} js-unique-chunks=${seen.size}`)
console.log(`JS bytes arrived by 3.0s: ${(sum3 / 1024).toFixed(0)} KB`)
if (fcp >= 0) console.log(`JS bytes arrived by FCP:   ${(sumFcp / 1024).toFixed(0)} KB`)
const big = [...seen.entries()].filter(([, t]) => true)
console.log('big chunk arrivals (>=200KB):')
for (const [name, rel] of big.sort((a, b) => a[1] - b[1])) {
  const sz = rows.find((r) => r.url === name)?.size || 0
  if (sz >= 200 * 1024) console.log(`  t+${rel.toFixed(2)}s ${(sz / 1024).toFixed(0)} KB ${name}`)
}
