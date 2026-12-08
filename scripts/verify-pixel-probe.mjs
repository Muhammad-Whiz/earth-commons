import { createRequire } from 'node:module'
const require = createRequire('/home/z/.npm-global/lib/node_modules/')
const { chromium } = require('playwright')
const EXEC = '/home/z/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome'
const BASE = process.argv[2] || 'http://localhost:3000'

const browser = await chromium.launch({ executablePath: EXEC, args: ['--no-sandbox'] })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))

await page.goto(BASE + '/', { waitUntil: 'load', timeout: 120000 })
await page.waitForTimeout(2500)
await page.locator('button', { hasText: /^Atlas$/ }).first().click()
await page.waitForTimeout(5000)
await page.locator('canvas.maplibregl-canvas').first().click({ position: { x: 640, y: 420 } })
await page.waitForSelector('.place-intel-panel', { timeout: 30000 })
await page.waitForSelector('text=composing briefing', { state: 'hidden', timeout: 90000 }).catch(() => null)
await page.waitForTimeout(1500)
for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape').catch(() => null); await page.waitForTimeout(400) }

const probeBtn = page.locator('button', { hasText: 'Probe pixel' }).first()
let clicked = false
for (let i = 0; i < 5 && !clicked; i++) {
  try { await probeBtn.click({ timeout: 3000 }); clicked = true }
  catch { await page.keyboard.press('Escape').catch(() => null); await page.waitForTimeout(600) }
}
if (!clicked) await probeBtn.click({ force: true })
console.log('probe clicked:', clicked)

// STRICT: wait for the swatch (successful probe) OR the probe's own amber reason line
const outcome = await Promise.race([
  page.waitForSelector('.place-intel-panel span[aria-hidden="true"][style*="rgb"]', { timeout: 60000 }).then(() => 'swatch-rendered'),
  page.waitForSelector('.place-intel-panel p.text-amber-600:has-text("GIBS")', { timeout: 60000 }).then(() => 'honest-reason'),
]).catch(() => 'timeout')
console.log('strict outcome:', outcome)

if (outcome === 'swatch-rendered') {
  const style = await page.locator('.place-intel-panel span[aria-hidden="true"][style*="rgb"]').first().getAttribute('style')
  console.log('swatch:', style)
  const ndviShown = await page.locator('.place-intel-panel').innerText().then(t => /NDVI [\d.]+/.test(t))
  console.log('NDVI text visible:', ndviShown)
} else if (outcome === 'honest-reason') {
  const t = await page.locator('.place-intel-panel p.text-amber-600').first().innerText()
  console.log('honest reason:', t.slice(0, 160))
}

const ov = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }))
console.log('overflow:', JSON.stringify(ov), '| pageerrors:', errors.length)
await browser.close()
const ok = (outcome === 'swatch-rendered' || outcome === 'honest-reason') && errors.length === 0 && ov.s === ov.c
console.log(ok ? 'STRICT BROWSER PASS' : 'STRICT BROWSER FAIL')
process.exit(ok ? 0 : 1)
