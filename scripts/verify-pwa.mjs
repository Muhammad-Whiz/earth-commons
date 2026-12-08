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

// 3. service worker active and controlling the page
const sw = await page.evaluate(async () => {
  const reg = await navigator.serviceWorker.ready
  return {
    script: reg.active && reg.active.scriptURL,
    state: reg.active && reg.active.state,
    controlling: !!navigator.serviceWorker.controller,
  }
})
check(
  'service worker active',
  sw.script && sw.script.endsWith('/sw.js') && sw.state === 'activated',
  JSON.stringify(sw),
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

const banner = await page.evaluate(() => {
  const el = document.querySelector('[role="status"][aria-live="polite"]')
  return el ? el.textContent.trim().replace(/\s+/g, ' ') : null
})
check(
  'offline banner honest copy',
  !!banner &&
    banner.includes('You are offline') &&
    banner.includes('live feeds') &&
    banner.includes('network connection'),
  banner || 'banner missing',
)

// 6. API bypass honesty: /api requests are never served from cache
const apiOffline = await page.evaluate(async () => {
  try {
    await fetch('/api/health', { cache: 'no-store' })
    return 'served'
  } catch (err) {
    return 'rejected (network-only, correct)'
  }
})
check('api bypass offline', apiOffline.startsWith('rejected'), apiOffline)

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
