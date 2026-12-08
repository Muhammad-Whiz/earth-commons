// E2E verification for the logistics vertical (Place Intel section, PDF rows,
// share snapshot fields). API assertions first, then a real Chromium golden
// path at 1440 and 390, then the signed-in share flow and the public snapshot.
// Honesty rules: the strict pass accepts REAL census data or the VERBATIM
// honest error line (mirrors down is recorded, never faked as success).
import { createRequire } from 'node:module'
const require = createRequire('/home/z/.npm-global/lib/node_modules/')
const { chromium } = require('playwright')
const EXEC = '/home/z/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome'
const BASE = process.argv[2] || 'http://localhost:3000'

const results = []
const record = (name, ok, detail = '') => {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` | ${detail}` : ''}`)
}

// ---------- phase 1: API assertions ----------
async function apiPhase() {
  const r1 = await fetch(`${BASE}/api/intel/place?lat=51.9494&lon=4.06`).then((r) => r.json())
  const lg = r1.logistics
  record('api: logistics object present at Rotterdam', !!lg && typeof lg === 'object')
  if (lg) {
    record('api: marine available coastal', lg.marine?.available === true, `wave=${lg.marine?.current?.waveHeightM} sst=${lg.marine?.current?.seaSurfaceTempC}`)
    record('api: marine wave is a real number', typeof lg.marine?.current?.waveHeightM === 'number' && lg.marine.current.waveHeightM >= 0)
    record('api: ops weather available', lg.opsWeather?.available === true, `gustsNow=${lg.opsWeather?.current?.gustsKmh}`)
    const gusts = (lg.opsWeather?.days ?? []).slice(0, 3).map((d) => d.gustsMaxKmh)
    record('api: 3-day gust rows present', gusts.length === 3 && gusts.every((g) => typeof g === 'number'), JSON.stringify(gusts))
    record('api: infra census answered (counts or verbatim error)', typeof lg.infra?.total === 'number' || typeof lg.infra?.error === 'string', lg.infra?.error ? `error: ${String(lg.infra.error).slice(0, 120)}` : `total=${lg.infra?.total} counts=${JSON.stringify(lg.infra?.counts)}`)
    record('api: coverage note honest', typeof lg.coverageNote === 'string' && lg.coverageNote.includes('zero mapped features'))
  } else {
    record('api: logistics object present at Rotterdam', false, 'missing')
  }
  const r2 = await fetch(`${BASE}/api/intel/place?lat=52.52&lon=13.405`).then((r) => r.json())
  const lg2 = r2.logistics
  record('api: Berlin marine honestly unavailable', lg2?.marine?.available === false && String(lg2?.marine?.reason ?? '').includes('No marine model grid cell covers'))
  const r3 = await fetch(`${BASE}/api/intel/place?lat=999`)
  record('api: bad params rejected 400', r3.status === 400, `status=${r3.status}`)
}

// ---------- phase 2: account for the share flow ----------
async function ensureAccount() {
  const body = JSON.stringify({ name: 'Logistics Verify', email: 'logistics-verify@earthcommons.test', password: 'LogisticsVerify2026!' })
  const r = await fetch(`${BASE}/api/auth/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })
  if (r.status === 201 || r.status === 409) return true
  console.log('signup status:', r.status, await r.text().then((t) => t.slice(0, 140)))
  return false
}

// ---------- phase 3: browser golden path ----------
async function browserPhase() {
  const browser = await chromium.launch({ executablePath: EXEC, args: ['--no-sandbox'] })
  const errors = []
  let shareUrl = null

  const ctx1440 = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx1440.addInitScript(() => localStorage.setItem('ec-tour-done', '1'))
  const page = await ctx1440.newPage()
  page.on('pageerror', (e) => errors.push(String(e)))

  await page.goto(BASE + '/', { waitUntil: 'load', timeout: 120000 })
  await page.waitForTimeout(2500)

  // sign in through the real dialog (the seeded E2E account)
  await page.locator('button', { hasText: 'Sign in' }).first().click()
  await page.waitForSelector('#si-email', { timeout: 15000 })
  await page.fill('#si-email', 'logistics-verify@earthcommons.test')
  await page.fill('#si-pass', 'LogisticsVerify2026!')
  await page.locator('button[type="submit"]', { hasText: 'Sign in' }).first().click()
  const dialogGone = await page.waitForSelector('#si-email', { state: 'hidden', timeout: 20000 }).then(() => true).catch(() => false)
    || await page.waitForTimeout(4000).then(async () => (await page.locator('#si-email').count()) === 0)
  record('browser: signed in (dialog closed)', dialogGone)

  // open the Atlas, fly the map to the Port of Rotterdam (Hook of Holland edge)
  await page.locator('button', { hasText: /^Atlas$/ }).first().click()
  await page.waitForTimeout(6000)
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent('ec:flyto', { detail: { lng: 3.98, lat: 51.96, zoom: 10 } }))
  })
  await page.waitForTimeout(3500)
  await page.locator('canvas.maplibregl-canvas').first().click({ position: { x: 720, y: 430 } })
  await page.waitForSelector('.place-intel-panel', { timeout: 30000 })
  await page.waitForSelector('text=composing briefing', { state: 'hidden', timeout: 90000 }).catch(() => null)
  await page.waitForTimeout(2500)

  const panelText = await page.locator('.place-intel-panel').innerText()
  record('browser: logistics section rendered', /logistics and freight within 15 km/i.test(panelText))
  // a real count badge is a digit before the label; the honest-zero paragraph
  // ("No mapped warehouses...") has no digits and must not match
  const censusReal = /\d+ warehouses|\d+ port areas|\d+ ferry terminals|\d+ rail yards|\d+ airfields/.test(panelText)
  const censusHonestFail = panelText.includes('Infrastructure census failed this request')
  const censusHonestZero = panelText.includes('not zero reality')
  record('browser: census real data or honest failure line', censusReal || censusHonestFail || censusHonestZero, censusReal ? 'real counts shown' : censusHonestFail ? 'verbatim mirror failure shown' : 'honest zero shown')
  record('browser: ops weather line with gusts', panelText.includes('Ops weather:') && panelText.includes('km/h'))
  record('browser: coastal marine line at Rotterdam point', panelText.includes('Sea state, nearest marine grid cell') && /wave \d/.test(panelText))
  record('browser: heuristic notes labeled', panelText.includes('generic heuristic'))
  record('browser: coverage note shown', panelText.includes('zero mapped features here, not zero reality'))

  // share the brief and capture the public link
  const respPromise = page.waitForResponse((r) => r.url().includes('/api/share') && r.request().method() === 'POST', { timeout: 30000 })
  const shareBtn = page.locator('button[aria-label="Share Place Brief as a public link"]').first()
  let clicked = false
  for (let i = 0; i < 5 && !clicked; i++) {
    try { await shareBtn.click({ timeout: 3000 }); clicked = true } catch { await page.keyboard.press('Escape').catch(() => null); await page.waitForTimeout(500) }
  }
  if (!clicked) await shareBtn.click({ force: true })
  const resp = await respPromise.catch(() => null)
  const data = resp ? await resp.json().catch(() => null) : null
  record('browser: share POST succeeded', !!(resp?.ok() && data?.url), data?.error ?? `status=${resp?.status()}`)
  if (data?.url) shareUrl = `${BASE}${data.url}`

  const ov = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }))
  record('browser: 1440 no horizontal overflow', ov.s === ov.c, JSON.stringify(ov))

  // public snapshot page, signed out
  if (shareUrl) {
    const anon = await browser.newContext({ viewport: { width: 1280, height: 900 } })
    const p2 = await anon.newPage()
    p2.on('pageerror', (e) => errors.push(`share page: ${e}`))
    await p2.goto(shareUrl, { waitUntil: 'load', timeout: 60000 })
    await p2.waitForTimeout(1500)
    const t = await p2.innerText('body')
    record('share: public page reachable signed out', p2.url().includes('/s/'))
    record('share: logistics row rendered', t.includes('Logistics facilities nearby'), t.includes('n/a (census unavailable)') ? 'census was unavailable at snapshot time (honest n/a)' : 'census total frozen in snapshot')
    record('share: ops gusts row rendered', t.includes('Ops gusts max (3 days)'))
    record('share: marine row rendered', t.includes('Sea state (marine grid)'))
    record('share: disclaimer present', t.includes('Screening-grade briefing from open data'))
    await anon.close()
  }

  // mobile 390 golden path
  const ctx390 = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await ctx390.addInitScript(() => localStorage.setItem('ec-tour-done', '1'))
  const p3 = await ctx390.newPage()
  p3.on('pageerror', (e) => errors.push(`mobile: ${e}`))
  await p3.goto(BASE + '/', { waitUntil: 'load', timeout: 120000 })
  await p3.waitForTimeout(2500)
  await p3.locator('button', { hasText: /^Atlas$/ }).first().click()
  await p3.waitForTimeout(6000)
  await p3.evaluate(() => {
    window.dispatchEvent(new CustomEvent('ec:flyto', { detail: { lng: 3.98, lat: 51.96, zoom: 10 } }))
  })
  await p3.waitForTimeout(3000)
  await p3.locator('canvas.maplibregl-canvas').first().click({ position: { x: 200, y: 400 } })
  await p3.waitForSelector('.place-intel-panel', { timeout: 30000 })
  await p3.waitForSelector('text=composing briefing', { state: 'hidden', timeout: 90000 }).catch(() => null)
  await p3.waitForTimeout(2500)
  const t3 = await p3.locator('.place-intel-panel').innerText()
  record('mobile: logistics section rendered', /logistics and freight within 15 km/i.test(t3))
  const ov3 = await p3.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }))
  record('mobile: 390 no horizontal overflow', ov3.s === ov3.c, JSON.stringify(ov3))

  record('browser: zero page errors', errors.length === 0, errors.slice(0, 3).join(' | '))
  await browser.close()
}

await apiPhase()
const accountOk = await ensureAccount()
record('account: E2E account ready', accountOk)
await browserPhase()

const passed = results.filter((r) => r.ok).length
console.log(`\n${passed}/${results.length} checks passed`)
process.exit(passed === results.length ? 0 : 1)
