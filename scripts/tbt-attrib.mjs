// One-off: TBT with long-task attribution (which scripts cause the long tasks).
// Usage: node scripts/tbt-attrib.mjs <url> [label]
import { createRequire } from 'node:module'
const require = createRequire('/home/z/.npm-global/lib/node_modules/')
const { chromium } = require('playwright')

const url = process.argv[2]
const label = process.argv[3] || 'attrib'
if (!url) {
  console.error('usage: node scripts/tbt-attrib.mjs <url> [label]')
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
await page.addInitScript(() => {
  window.__longtasks = []
  try {
    const obs = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        const a = e.attribution && e.attribution[0]
        window.__longtasks.push({
          start: Math.round(e.startTime),
          dur: Math.round(e.duration),
          type: a ? a.containerType : '?',
          src: a && a.containerSrc ? a.containerSrc.split('/').pop() : '',
          name: a ? a.containerName || '' : '',
        })
      }
    })
    obs.observe({ entryTypes: ['longtask'] })
  } catch (e) {}
})
await page.goto(url, { waitUntil: 'load', timeout: 90000 })
await page.waitForTimeout(12000)
const tasks = await page.evaluate(() => window.__longtasks.slice())
await browser.close()

const tbt = tasks.reduce((s, t) => s + Math.max(0, t.dur - 50), 0)
console.log(`TBT[${label}] longtasks=${tasks.length} TBT=${Math.round(tbt)}ms`)
// aggregate by src
const bySrc = {}
for (const t of tasks) {
  const k = t.type === 'script' ? (t.src || t.name || 'inline') : t.type
  bySrc[k] = bySrc[k] || { count: 0, tbt: 0, worst: 0 }
  bySrc[k].count++
  bySrc[k].tbt += Math.max(0, t.dur - 50)
  bySrc[k].worst = Math.max(bySrc[k].worst, t.dur)
}
console.log('BY CONTAINER:')
for (const [k, v] of Object.entries(bySrc).sort((a, b) => b[1].tbt - a[1].tbt)) {
  console.log(`  ${k}: ${v.count} tasks, tbt ${Math.round(v.tbt)}ms, worst ${v.worst}ms`)
}
// timeline buckets: where does TBT land?
const buckets = {}
for (const t of tasks) {
  const b = Math.floor(t.start / 2000) * 2
  buckets[b] = (buckets[b] || 0) + Math.max(0, t.dur - 50)
}
console.log('TIMELINE (2 s buckets):')
for (const [b, v] of Object.entries(buckets).sort((a, c) => a[0] - c[0])) {
  console.log(`  t+${b}s: ${Math.round(v)}ms`)
}
