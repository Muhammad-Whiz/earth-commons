// A/B: homepage TBT with the default department switched before load.
// localStorage key ec-last-dept decides the first mounted department, so we
// can measure the shell alone (notes) vs the shell + map stack (atlas).
// Usage: node scripts/tbt-dept-ab.mjs <url>
import { createRequire } from 'node:module'
const require = createRequire('/home/z/.npm-global/lib/node_modules/')
const { chromium } = require('playwright')

const url = process.argv[2]
if (!url) {
  console.error('usage: node scripts/tbt-dept-ab.mjs <url>')
  process.exit(1)
}
const EXEC = `${process.env.HOME}/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome`
const browser = await chromium.launch({ executablePath: EXEC, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const context = await browser.newContext({
  viewport: { width: 412, height: 823 },
  userAgent:
    'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
})

async function measure(dept) {
  const page = await context.newPage()
  await page.addInitScript((d) => {
    try { localStorage.setItem('ec-last-dept', d) } catch (e) {}
    window.__longtasks = []
    const obs = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) window.__longtasks.push({ start: e.startTime, dur: e.duration })
    })
    obs.observe({ entryTypes: ['longtask'] })
  }, dept)
  const t0 = Date.now()
  await page.goto(url, { waitUntil: 'load', timeout: 90000 })
  await page.waitForTimeout(12000)
  const tasks = await page.evaluate(() => window.__longtasks.slice())
  const fcp = await page.evaluate(() => {
    const e = performance.getEntriesByName('first-contentful-paint')[0]
    return e ? Math.round(e.startTime) : -1
  })
  await page.close()
  const tbt = tasks.reduce((s, t) => s + Math.max(0, t.dur - 50), 0)
  return { dept, fcp, longtasks: tasks.length, tbt: Math.round(tbt), wall: Date.now() - t0 }
}

for (const dept of ['atlas', 'notes', 'atlas', 'notes']) {
  const r = await measure(dept)
  console.log(`dept=${r.dept} fcp=${r.fcp}ms longtasks=${r.longtasks} TBT=${r.tbt}ms wall=${r.wall}ms`)
}
await browser.close()
