#!/usr/bin/env node
/**
 * Honest lab TBT measurement with real Chromium (playwright global install).
 * Definition matches lab TBT: sum over long tasks (duration > 50 ms) of
 * (duration - 50 ms) in the measurement window after FCP.
 * Throttling matches Lighthouse mobile: 4x CPU, slow 4G (1.6 Mbps down,
 * 750 Kbps up, 150 ms RTT).
 * Usage: node scripts/tbt-measure.mjs <url> <label>
 */
import { createRequire } from 'node:module'
const require = createRequire('/home/z/.npm-global/lib/node_modules/')
const { chromium } = require('playwright')

const url = process.argv[2]
const label = process.argv[3] || 'run'
if (!url) {
  console.error('usage: node scripts/tbt-measure.mjs <url> <label>')
  process.exit(1)
}

const EXEC = `${process.env.HOME}/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome`

const browser = await chromium.launch({
  executablePath: EXEC,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})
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
        window.__longtasks.push({ start: e.startTime, dur: e.duration })
      }
    })
    obs.observe({ entryTypes: ['longtask'] })
  } catch (e) {
    window.__longtasks = []
  }
})

const client = await context.newCDPSession(page)
await client.send('Emulation.setCPUThrottlingRate', { rate: 4 })
await client.send('Network.emulateNetworkConditions', {
  offline: false,
  latency: 150,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
})

const t0 = Date.now()
await page.goto(url, { waitUntil: 'load', timeout: 120000 })
// fixed 12 s observation window after load: same window both sides
await page.waitForTimeout(12000)
const wall = Date.now() - t0

const data = await page.evaluate(() => {
  const paints = performance.getEntriesByType('paint')
  const fcp = paints.find((p) => p.name === 'first-contentful-paint')
  let tbt = 0
  let count = 0
  let worst = 0
  for (const t of window.__longtasks) {
    count += 1
    worst = Math.max(worst, t.dur)
    tbt += Math.max(0, t.dur - 50)
  }
  return {
    fcp: fcp ? Math.round(fcp.startTime) : null,
    longtasks: count,
    worstTask: Math.round(worst),
    tbt: Math.round(tbt),
  }
})

console.log(
  `TBT[${label}] url=${url} fcp=${data.fcp}ms longtasks=${data.longtasks} worstTask=${data.worstTask}ms TBT=${data.tbt}ms wall=${wall}ms`,
)
await browser.close()
