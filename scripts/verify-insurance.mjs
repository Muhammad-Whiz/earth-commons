// E2E verification for the insurance vertical (Place Intel section, PDF rows,
// share snapshot fields). API assertions first, then a real Chromium golden
// path at 1440 and 390, then the signed-in share flow and the public snapshot.
// Both sub-sources (USGS FDSN, Open-Meteo ERA5 archive) are keyless and
// reliable, so the strict pass expects REAL data; failures must surface
// verbatim and are recorded, never faked as success.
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

// ---------- phase 1: API assertions (Tokyo: real seismic zone) ----------
async function apiPhase() {
  const r1 = await fetch(`${BASE}/api/intel/place?lat=35.68&lon=139.69&radiusKm=300`).then((r) => r.json())
  const ins = r1.insurance
  record('api: insurance object present at Tokyo', !!ins && typeof ins === 'object')
  if (ins) {
    const s = ins.seismicity
    record('api: seismicity answered', !s.error && typeof s.counts?.m45 === 'number', s.error ? `error: ${String(s.error).slice(0, 120)}` : JSON.stringify(s.counts))
    record('api: Tokyo seismicity is REAL (measured 214 M4.5+ on 2026-12-10)', !s.error && (s.counts?.m45 ?? 0) > 50, `m45=${s.counts?.m45} m60=${s.counts?.m60} m70=${s.counts?.m70}`)
    record('api: strongest event present with magnitude and place', !s.error && s.strongest != null && typeof s.strongest.mag === 'number' && typeof s.strongest.place === 'string', s.strongest ? `M${s.strongest.mag} ${s.strongest.place} ${s.strongest.date}` : 'none')
    const x = ins.extremes
    record('api: ERA5 extremes present', !!x && Array.isArray(x.annualMaxPrecipMm) && x.annualMaxPrecipMm.length >= 19, x ? `${x.annualMaxPrecipMm.length} precip years` : 'missing')
    record('api: record precip is a real number with date', !!(x?.recordPrecipMm != null && x?.recordPrecipDate), x ? `${x.recordPrecipMm} mm on ${x.recordPrecipDate}` : 'missing')
    record('api: record gust is a real number with date (Tokyo cell has gust history)', !!(x?.recordGustKmh != null && x?.recordGustDate), x ? `${x.recordGustKmh} km/h on ${x.recordGustDate}` : 'missing')
    record('api: grid note honest (cell average, archive lag stated)', typeof x?.gridNote === 'string' && x.gridNote.includes('cell average') && x.gridNote.includes('5-7 days'))
    record('api: live overlay attached from the same-wave hazards fetch', ins.live != null && typeof ins.live.quakes24h === 'number' && typeof ins.live.gdacs === 'number', ins.live ? `quakes24h=${ins.live.quakes24h} gdacs=${ins.live.gdacs}` : 'null (hazards failed this compute)')
    record('api: coverage note honest (not a quote, not a forecast)', typeof ins.coverageNote === 'string' && ins.coverageNote.includes('not a forecast') && ins.coverageNote.includes('a quote, a coverage decision'))
  }
  const r3 = await fetch(`${BASE}/api/intel/place?lat=999`)
  record('api: bad params rejected 400', r3.status === 400, `status=${r3.status}`)
}

// ---------- phase 2: account for the share flow ----------
async function ensureAccount() {
  const body = JSON.stringify({ name: 'Insurance Verify', email: 'insurance-verify@earthcommons.test', password: 'InsuranceVerify2026!' })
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
  await page.fill('#si-email', 'insurance-verify@earthcommons.test')
  await page.fill('#si-pass', 'InsuranceVerify2026!')
  await page.locator('button[type="submit"]', { hasText: 'Sign in' }).first().click()
  const dialogGone = await page.waitForSelector('#si-email', { state: 'hidden', timeout: 20000 }).then(() => true).catch(() => false)
    || await page.waitForTimeout(4000).then(async () => (await page.locator('#si-email').count()) === 0)
  record('browser: signed in (dialog closed)', dialogGone)

  // open the Atlas, fly to Tokyo (real seismic zone, real typhoon history)
  await page.locator('button', { hasText: /^Atlas$/ }).first().click()
  await page.waitForTimeout(6000)
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent('ec:flyto', { detail: { lng: 139.69, lat: 35.68, zoom: 11 } }))
  })
  await page.waitForTimeout(3500)
  await page.locator('canvas.maplibregl-canvas').first().click({ position: { x: 720, y: 430 } })
  await page.waitForSelector('.place-intel-panel', { timeout: 30000 })
  await page.waitForSelector('text=composing briefing', { state: 'hidden', timeout: 90000 }).catch(() => null)
  await page.waitForTimeout(2500)

  const panelNorm = (await page.locator('.place-intel-panel').innerText()).replace(/\s+/g, ' ')
  record('browser: insurance section rendered', /insurance and risk screening, seismicity 100 km/i.test(panelNorm))
  const seismoReal = /\d+ quakes M4\.5\+/.test(panelNorm)
  const seismoFail = panelNorm.includes('Seismicity failed this request')
  record('browser: seismicity real data or honest failure line', seismoReal || seismoFail, seismoReal ? (panelNorm.match(/(\d+) quakes M4\.5\+/) || [])[1] + ' M4.5+ quakes shown' : 'verbatim failure shown')
  record('browser: strongest event rendered', /strongest M\d/.test(panelNorm))
  record('browser: base-rate honesty line shown', panelNorm.includes('Historical base rate from USGS, not a forecast'))
  record('browser: record extremes line rendered', /Record daily rain \d+(\.\d+)? mm/.test(panelNorm) && /record gust (\d+(\.\d+)? km\/h|n\/a km\/h)/i.test(panelNorm))
  record('browser: annual maxima series rendered', panelNorm.includes('Annual max daily rain, last 10 years'))
  record('browser: ERA5 grid honesty note shown', panelNorm.includes('cell average') && panelNorm.includes('5-7 days'))
  record('browser: live overlay rendered', panelNorm.includes('Live overlay:') && /\d+ quakes M2\.5\+ in the 24 h feed/.test(panelNorm))
  record('browser: coverage note shown (not a quote)', panelNorm.includes('nothing here is a quote, a coverage decision'))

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
    const tn = (await p2.innerText('body')).replace(/\s+/g, ' ')
    record('share: public page reachable signed out', p2.url().includes('/s/'))
    // dt/dd innerText renders as "label value nextLabel ...", so take the
    // text right after each label and require honest n/a or digit-prefixed.
    const rowVal = (label) => {
      const i = tn.indexOf(label)
      return i < 0 ? null : tn.slice(i + label.length, i + label.length + 130).trim()
    }
    const seismoVal = rowVal('Seismicity base rate (10y, 100 km)')
    const rainVal = rowVal('Record daily rain (ERA5 20y)')
    const gustVal = rowVal('Record daily gust (ERA5 20y)')
    const honest = (v) => v !== null && (/^n\/a/.test(v) || /^\d/.test(v))
    record('share: seismicity row rendered honest', honest(seismoVal), seismoVal === null ? 'row missing' : `value: "${seismoVal.slice(0, 80)}"`)
    record('share: record rain row rendered honest', honest(rainVal), rainVal === null ? 'row missing' : `value: "${rainVal.slice(0, 60)}"`)
    record('share: record gust row rendered honest', honest(gustVal), gustVal === null ? 'row missing' : `value: "${gustVal.slice(0, 60)}"`)
    record('share: disclaimer present', tn.includes('Screening-grade briefing from open data'))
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
    window.dispatchEvent(new CustomEvent('ec:flyto', { detail: { lng: 139.69, lat: 35.68, zoom: 11 } }))
  })
  await p3.waitForTimeout(3000)
  await p3.locator('canvas.maplibregl-canvas').first().click({ position: { x: 200, y: 400 } })
  await p3.waitForSelector('.place-intel-panel', { timeout: 30000 })
  await p3.waitForSelector('text=composing briefing', { state: 'hidden', timeout: 90000 }).catch(() => null)
  await p3.waitForTimeout(2500)
  const t3 = (await p3.locator('.place-intel-panel').innerText()).replace(/\s+/g, ' ')
  record('mobile: insurance section rendered', /insurance and risk screening, seismicity 100 km/i.test(t3))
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
