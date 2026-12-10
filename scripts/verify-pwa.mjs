// Offline PWA v1 verification (real Chromium, real service worker, real offline).
// Checks: manifest route + link, SW activation, shell cache, offline reload
// with the app shell intact and the honest banner visible, API bypass honesty,
// recovery on reconnect, and 1440/390 horizontal overflow.
// Usage: node scripts/verify-pwa.mjs [baseUrl]
import { createRequire } from 'node:module'
const require = createRequire('/home/z/.npm-global/lib/node_modules/')
const { chromium } = require('playwright')

const BASE = process.argv[2] || 'http://localhost:3000'
const EXEC = '/home/z/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome'

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' | ' + detail : ''}`)
}

const browser = await chromium.launch({ executablePath: EXEC, args: ['--no-sandbox'] })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await context.newPage()
const pageErrors = []

page.on('pageerror', (err) => pageErrors.push(String(err)))

// 1. initial load with SW registration + shell cache warm-up
await page.goto(BASE + '/', { waitUntil: 'load', timeout: 120000 })
await page.waitForTimeout(4000) // hydration + SW install/activate + precache

const title = await page.title()
check('initial load', title.includes('EARTH COMMONS'), `title="${title}"`)

// 2. manifest: link present, route serves real JSON, icon files exist
const manifestLink = await page.evaluate(() => {
  const el = document.querySelector('link[rel="manifest"]')
  return el ? el.getAttribute('href') : null
})
check('manifest link in HTML', manifestLink === '/manifest.webmanifest', `href=${manifestLink}`)

const manifestJson = await page.evaluate(async () => {
  const res = await fetch('/manifest.webmanifest')
  const json = await res.json().catch(() => null)
  return { status: res.status, json }
})
check(
  'manifest route JSON',
  manifestJson.status === 200 &&
    manifestJson.json &&
    typeof manifestJson.json.name === 'string' &&
    Array.isArray(manifestJson.json.icons) &&
    manifestJson.json.icons.length >= 2,
  `status=${manifestJson.status} name=${manifestJson.json && manifestJson.json.name}`,
)

for (const icon of ['/icons/icon-192.png', '/icons/icon-512.png']) {
  const st = await page.evaluate(async (p) => (await fetch(p)).status, icon)
  check(`icon ${icon}`, st === 200, `status=${st}`)
}

// 3. service worker active and controlling the page (v2 installs the shell
// precache plus the API last-known-good cache; poll up to 20 s for activated)
let swState = null
for (let i = 0; i < 40; i++) {
  swState = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready
    return {
      script: reg.active && reg.active.scriptURL,
      state: reg.active && reg.active.state,
      controlling: !!navigator.serviceWorker.controller,
    }
  })
  if (swState.script && swState.script.endsWith('/sw.js') && swState.state === 'activated' && swState.controlling) break
  await page.waitForTimeout(500)
}
check(
  'service worker active',
  swState && swState.script && swState.script.endsWith('/sw.js') && swState.state === 'activated' && swState.controlling,
  JSON.stringify(swState),
)

// 4. shell cache content
const cacheInfo = await page.evaluate(async () => {
  const names = await caches.keys()
  const shell = names.find((n) => n.startsWith('ec-shell'))
  if (!shell) return { names, entries: 0, hasRoot: false }
  const cache = await caches.open(shell)
  const keys = await cache.keys()
  const hasRoot = keys.some((k) => new URL(k.url).pathname === '/')
  return { names, entries: keys.length, hasRoot }
})
check(
  'shell cache warmed with /',
  cacheInfo.hasRoot,
  `caches=${JSON.stringify(cacheInfo.names)} entries=${cacheInfo.entries}`,
)

// 5. OFFLINE: reload must serve the cached shell + show the honest banner
// FIRST reload online while the worker controls the page: assets fetched
// before the worker took control were never cached by it, so the cached
// shell would reference uncached chunks and could not hydrate offline
// (observed live: 504 offline-and-not-cached on chunks, no hydration, no
// banner; the real user flow is the same: visit, revisit, then go offline)
await page.reload({ waitUntil: 'load', timeout: 60000 }).catch(() => null)
await page.waitForTimeout(2000)
await context.setOffline(true)
await page.reload({ waitUntil: 'load', timeout: 30000 }).catch(() => null)
await page.waitForTimeout(2500) // hydration + banner

const offlineShell = await page.evaluate(() => ({
  title: document.title,
  hasHeader: !!document.querySelector('header, [class*="header"]'),
  navPills: document.querySelectorAll('button').length,
}))
check(
  'offline reload serves cached shell',
  offlineShell.title.includes('EARTH COMMONS') && offlineShell.navPills > 5,
  JSON.stringify(offlineShell),
)

// the shell mounts at idle (TBT step 3) so poll for it instead of a fixed wait
let banner = null
for (let i = 0; i < 20; i++) {
  banner = await page.evaluate(() => {
    const el = document.querySelector('[role="status"][aria-live="polite"]')
    return el ? el.textContent.trim().replace(/\s+/g, ' ') : null
  })
  if (banner) break
  await page.waitForTimeout(500)
}
check(
  'offline banner honest copy',
  !!banner &&
    banner.includes('You are offline') &&
    banner.includes('network connection'),
  banner || 'banner missing',
)

// 6. API honesty (v2): with the server truly unreachable (SIGSTOP; CDP
// offline emulation does not intercept service worker network fetches), an
// /api answer must either fail outright OR be served with the explicit
// X-EC-LKG marker; anything served without the marker is a hard fail
const { execSync } = await import('node:child_process')
const pid = (() => {
  try {
    const out = execSync('ss -tlnp | grep ":3000" | head -1').toString()
    const m = out.match(/pid=(\d+)/)
    return m ? Number(m[1]) : null
  } catch { return null }
})()
check('found dev server pid for api honesty check', pid !== null, `pid=${pid}`)
let apiOffline = null
if (pid) {
  // store a fresh copy first so the LKG path itself is exercised
  await page.evaluate(async () => { await fetch('/api/health', { cache: 'no-store' }).catch(() => null) })
  execSync(`kill -STOP ${pid}`)
  try {
    apiOffline = await page.evaluate(async () => {
      try {
        const r = await fetch('/api/health', { cache: 'no-store' })
        return { served: true, lkg: r.headers.get('X-EC-LKG') }
      } catch (err) {
        return { served: false }
      }
    })
  } finally {
    execSync(`kill -CONT ${pid}`)
  }
}
check(
  'api offline honesty',
  apiOffline === null || apiOffline.served === false || apiOffline.lkg === '1',
  JSON.stringify(apiOffline),
)

// 7. overflow at 1440 while offline (banner mounted)
const overflow1440 = await page.evaluate(() => ({
  scroll: document.documentElement.scrollWidth,
  client: document.documentElement.clientWidth,
}))
check('1440 no horizontal overflow', overflow1440.scroll === overflow1440.client, JSON.stringify(overflow1440))

// 8. 390 with banner visible
await page.setViewportSize({ width: 390, height: 844 })
await page.waitForTimeout(500)
const overflow390 = await page.evaluate(() => ({
  scroll: document.documentElement.scrollWidth,
  client: document.documentElement.clientWidth,
  bannerVisible: !!document.querySelector('[role="status"][aria-live="polite"]'),
}))
check('390 no horizontal overflow with banner', overflow390.scroll === overflow390.client, JSON.stringify(overflow390))

// 9. recovery: back online, banner disappears
await context.setOffline(false)
await page.reload({ waitUntil: 'load', timeout: 60000 }).catch(() => null)
await page.waitForTimeout(2000)
const recovered = await page.evaluate(() => ({
  banner: !!document.querySelector('[role="status"][aria-live="polite"]'),
  title: document.title,
}))
check('online recovery hides banner', !recovered.banner && recovered.title.includes('EARTH COMMONS'), JSON.stringify(recovered))

// 10. zero uncaught page errors across the whole session
check('zero pageerrors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '))

await browser.close()

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
