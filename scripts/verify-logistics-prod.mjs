// Prod browser verification for the logistics golden path (1440 + 390):
// the section renders with real marine + ops weather and the census shows
// either real counts or its verbatim honest failure, never a fake success.
import { createRequire } from 'node:module'
const require = createRequire('/home/z/.npm-global/lib/node_modules/')
const { chromium } = require('playwright')
const EXEC = '/home/z/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome'
const BASE = 'https://earth-commons-ruby.vercel.app'

const browser = await chromium.launch({ executablePath: EXEC, args: ['--no-sandbox'] })
const errors = []
const results = []
const record = (name, ok, detail = '') => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` | ${detail}` : ''}`)
}

const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
await ctx.addInitScript(() => localStorage.setItem('ec-tour-done', '1'))
const page = await ctx.newPage()
page.on('pageerror', (e) => errors.push(String(e)))
await page.goto(BASE + '/', { waitUntil: 'load', timeout: 120000 })
await page.waitForTimeout(3000)
await page.locator('button', { hasText: /^Atlas$/ }).first().click()
await page.waitForTimeout(7000)
await page.evaluate(() => window.dispatchEvent(new CustomEvent('ec:flyto', { detail: { lng: 3.98, lat: 51.96, zoom: 10 } })))
await page.waitForTimeout(3500)
await page.locator('canvas.maplibregl-canvas').first().click({ position: { x: 720, y: 430 } })
await page.waitForSelector('.place-intel-panel', { timeout: 30000 })
await page.waitForSelector('text=composing briefing', { state: 'hidden', timeout: 120000 }).catch(() => null)
await page.waitForTimeout(2500)
const t = await page.locator('.place-intel-panel').innerText()
record('prod: logistics section rendered', /logistics and freight within 15 km/i.test(t))
const real = /\d+ warehouses|\d+ port areas|\d+ ferry terminals|\d+ rail yards|\d+ airfields/.test(t)
const fail = t.includes('Infrastructure census failed this request')
const zero = t.includes('not zero reality')
record('prod: census real or honest failure', real || fail || zero, real ? 'real counts' : fail ? 'verbatim failure' : 'honest zero')
record('prod: real ops weather line', t.includes('Ops weather:') && /\d+ km\/h/.test(t))
record('prod: real marine line', t.includes('Sea state, nearest marine grid cell') && /wave 0\.\d+ m|wave \d+ m/.test(t))
record('prod: heuristics labeled', t.includes('generic heuristic'))
const ov = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }))
record('prod: 1440 no overflow', ov.s === ov.c, JSON.stringify(ov))

// pixel probe regression: the shipped Phase 11 capability still works on prod
const probeBtn = page.locator('button', { hasText: 'Probe pixel' }).first()
let clicked = false
for (let i = 0; i < 5 && !clicked; i++) {
  try { await probeBtn.click({ timeout: 3000 }); clicked = true } catch { await page.keyboard.press('Escape').catch(() => null); await page.waitForTimeout(500) }
}
const probeOutcome = await Promise.race([
  page.waitForSelector('.place-intel-panel span[aria-hidden="true"][style*="rgb"]', { timeout: 90000 }).then(() => 'swatch'),
  page.waitForSelector('.place-intel-panel p.text-amber-600', { timeout: 90000 }).then(() => 'honest-reason'),
]).catch(() => 'timeout')
record('prod: pixel probe golden path intact', probeOutcome === 'swatch' || probeOutcome === 'honest-reason', probeOutcome)

// mobile 390
const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 } })
await ctx3.addInitScript(() => localStorage.setItem('ec-tour-done', '1'))
const p3 = await ctx3.newPage()
p3.on('pageerror', (e) => errors.push(`mobile: ${e}`))
await p3.goto(BASE + '/', { waitUntil: 'load', timeout: 120000 })
await p3.waitForTimeout(3000)
await p3.locator('button', { hasText: /^Atlas$/ }).first().click()
await p3.waitForTimeout(7000)
await p3.evaluate(() => window.dispatchEvent(new CustomEvent('ec:flyto', { detail: { lng: 3.98, lat: 51.96, zoom: 10 } })))
await p3.waitForTimeout(3000)
await p3.locator('canvas.maplibregl-canvas').first().click({ position: { x: 200, y: 380 } })
await p3.waitForSelector('.place-intel-panel', { timeout: 30000 })
await p3.waitForSelector('text=composing briefing', { state: 'hidden', timeout: 120000 }).catch(() => null)
await p3.waitForTimeout(2500)
const t3 = await p3.locator('.place-intel-panel').innerText()
record('prod mobile: logistics section rendered', /logistics and freight within 15 km/i.test(t3))
const ov3 = await p3.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }))
record('prod mobile: 390 no overflow', ov3.s === ov3.c, JSON.stringify(ov3))

record('prod: zero page errors', errors.length === 0, errors.slice(0, 3).join(' | '))
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} prod checks passed`)
process.exit(passed === results.length ? 0 : 1)
