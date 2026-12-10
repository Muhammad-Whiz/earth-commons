/* PWA v2 E2E verification (real Chromium, honest failure paths only).
 * Network failure is simulated by SIGSTOP-ing the dev server process itself:
 * the strongest available fidelity for "server unreachable", because CDP
 * offline emulation is known to NOT intercept service worker network fetches
 * (observed live this run: the SW answered fresh while the page was emulated
 * offline, so the CDP method would have false-passed the whole feature).
 * A: online fetch answers fresh (no X-EC-LKG header) and stores the LKG copy.
 * B: server paused, same endpoint hangs then times out inside the worker and
 *    is served from the emergency cache WITH X-EC-LKG: 1 and a real age; the
 *    page renders the cached data and the shell banner labels it as last
 *    known good with the endpoint and age listed.
 * C: an endpoint that was never fetched before stays honestly unavailable
 *    (fetch rejects after the timeout, no fake data is invented).
 * D: server resumed, the same endpoint answers fresh again (no LKG header).
 */
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
const require = createRequire('/home/z/.npm-global/lib/node_modules/')
const { chromium } = require('playwright')

const BASE = 'http://localhost:3000'
const EXEC = `${process.env.HOME}/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome`
let pass = 0
let fail = 0
function check(name, cond, detail = '') {
 if (cond) { pass++; console.log(`PASS ${name}${detail ? ' | ' + detail : ''}`) }
 else { fail++; console.log(`FAIL ${name}${detail ? ' | ' + detail : ''}`) }
}

// locate the next dev server process (next-server holds port 3000)
function serverPid() {
 try {
  const out = execSync('ss -tlnp | grep ":3000" | head -1').toString()
  const m = out.match(/pid=(\d+)/)
  return m ? Number(m[1]) : null
 } catch { return null }
}

const browser = await chromium.launch({ executablePath: EXEC, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const context = await browser.newContext({ viewport: { width: 412, height: 823 } })
const page = await context.newPage()
const pageErrors = []
page.on('pageerror', (e) => pageErrors.push(String(e)))

await page.goto(BASE + '/', { waitUntil: 'load', timeout: 60000 })
const controlled = await page
 .waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30000 })
 .then(() => true)
 .catch(() => false)
if (!controlled) {
 await page.reload({ waitUntil: 'load' })
 await page
  .waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 30000 })
  .catch(() => {})
}
check('SW controls the page', await page.evaluate(() => navigator.serviceWorker.controller !== null))

// A: online fetch, fresh answer, no LKG header, cached for later
const onlineFetch = await page.evaluate(async () => {
 const r = await fetch('/api/alerts/digest', { cache: 'no-store' })
 return { ok: r.ok, lkg: r.headers.get('X-EC-LKG'), status: r.status }
})
check('online digest ok', onlineFetch.ok === true, `status ${onlineFetch.status}`)
check('online answer has no LKG header', onlineFetch.lkg === null, `lkg=${onlineFetch.lkg}`)
const cacheStore = await page.evaluate(async () => {
 const c = await caches.open('ec-api-lkg-v1')
 const keys = await c.keys()
 return keys.map((k) => new URL(k.url).pathname)
})
check('LKG copy stored for /api/alerts/digest', cacheStore.includes('/api/alerts/digest'), cacheStore.join(','))

// B: pause the server process: every network fetch from the worker now hangs
const pid = serverPid()
check('found dev server pid to pause', pid !== null, `pid=${pid}`)
if (pid) {
 execSync(`kill -STOP ${pid}`)
 try {
  const lkgFetch = await page.evaluate(async () => {
   try {
    const r = await fetch('/api/alerts/digest', { cache: 'no-store' })
    return { ok: r.ok, lkg: r.headers.get('X-EC-LKG'), age: r.headers.get('X-EC-LKG-AGE') }
   } catch (e) {
    return { threw: String(e) }
   }
  })
  check('paused-server digest served (no throw)', !lkgFetch.threw, JSON.stringify(lkgFetch))
  check('unreachable-server answer flagged X-EC-LKG: 1', lkgFetch.lkg === '1')
  check('answer carries a real age', Number(lkgFetch.age) >= 1, `age=${lkgFetch.age}s`)

  // the honest banner appears with the endpoint listed (the paused-server
  // fetch first hangs until the worker timeout, so poll up to 15 s)
  await page.click('[aria-label="Open the hazard alert digest"]')
  await page
   .waitForFunction(
    () => document.body.innerText.includes('last known good cache'),
    null,
    { timeout: 15000 },
   )
   .catch(() => {})
  const bannerText = await page.evaluate(() => document.body.innerText)
  check('stale banner visible', bannerText.includes('last known good cache'), '')
  check('banner lists the endpoint', bannerText.includes('/api/alerts/digest'), '')
  check('banner states the age', /cached|just cached/.test(bannerText), '')
  // the popover's own LKG fetch resolves after the worker timeout; poll for
  // its render separately instead of assuming the earlier wait covered it
  const digestRendered = await page
   .waitForFunction(
    () => document.body.innerText.includes('GDACS Red/Orange') || document.body.innerText.includes('No Red/Orange'),
    null,
    { timeout: 15000 },
   )
   .then(() => true)
   .catch(() => false)
  check('digest content renders from cache', digestRendered, '')
  const finalText = await page.evaluate(() => document.body.innerText)
  check('no fetch error shown for LKG answer', !finalText.includes('digest HTTP'), '')

  // C: an endpoint never fetched before stays honestly unavailable
  const uncached = await page.evaluate(async () => {
   try {
    const r = await fetch('/api/intel/place?lat=1.1&lon=1.1&radiusKm=1', { cache: 'no-store' })
    return { status: r.status, lkg: r.headers.get('X-EC-LKG') }
   } catch (e) {
    return { threw: true }
   }
  })
  check('never-cached endpoint fails honestly', uncached.threw === true, JSON.stringify(uncached))
 } finally {
  execSync(`kill -CONT ${pid}`)
 }
}

// D: server resumed, fresh again
await page.waitForTimeout(1000)
const backOnline = await page.evaluate(async () => {
 const r = await fetch('/api/alerts/digest', { cache: 'no-store' })
 return { ok: r.ok, lkg: r.headers.get('X-EC-LKG') }
})
check('resumed server answers fresh again', backOnline.ok === true && backOnline.lkg === null, JSON.stringify(backOnline))

check('zero page errors during the whole flow', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '))

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
await browser.close()
process.exit(fail > 0 ? 1 : 0)
