/* PWA v3 E2E verification (real Chromium, honest failure paths only).
 * Network failure is simulated by SIGSTOP-ing the dev server process itself
 * (the documented strongest-fidelity method: CDP offline emulation does NOT
 * intercept service worker network fetches in this Chromium build).
 *
 * A: online fetch answers fresh (no X-EC-LKG) and stores the LKG copy; the
 *    stored X-EC-LKG-AT timestamp is recorded (at1).
 * B: server paused, the endpoint is served stale WITH X-EC-LKG: 1 and a real
 *    age; the shell banner lists the endpoint (v2 contract regression).
 * C: still paused, a page-requested revalidation sweep FAILS honestly: the
 *    worker replies ok=false and the banner keeps the label (a failed
 *    revalidation must never clear the truth).
 * D: server resumed, a manual sweep is asked for; the worker replies ok=true,
 *    the banner clears, and the stored X-EC-LKG-AT moved forward (at2 > at1),
 *    proving the stored copy was truly replaced by a fresh fetch.
 * E: server paused again, the endpoint is served stale with an age measured
 *    from the NEW copy (smaller than the age in B), proving the revalidated
 *    entry is the one being served.
 * F: page-driven background sweeper: with a stale label present and the
 *    server resumed, the page's own machinery (30 s interval tick or an
 *    in-flight sweep completing) clears the banner with NO manual message
 *    and NO page refetch.
 * G: a never-cached endpoint still fails honestly while paused (no invented
 *    data).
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

// A: online fetch, fresh answer, stored. The first hit on a cold dev server
// compiles the route and the worker's honest 5 s timeout aborts it, so retry
// until the route is warm (a real network failure would still fail all tries).
let onlineFetch = null
for (let i = 0; i < 6; i++) {
 onlineFetch = await page.evaluate(async () => {
  try {
   const r = await fetch('/api/alerts/digest', { cache: 'no-store' })
   return { ok: r.ok, lkg: r.headers.get('X-EC-LKG'), status: r.status }
  } catch (e) {
   return { threw: true }
  }
 })
 if (onlineFetch.ok === true) break
 await page.waitForTimeout(2500)
}
check('A online digest ok', onlineFetch.ok === true, `status ${onlineFetch.status}`)
check('A online answer has no LKG header', onlineFetch.lkg === null, `lkg=${onlineFetch.lkg}`)
const readAt = () => page.evaluate(async () => {
 const c = await caches.open('ec-api-lkg-v1')
 const keys = await c.keys()
 const k = keys.find((x) => new URL(x.url).pathname === '/api/alerts/digest')
 if (!k) return null
 const hit = await c.match(k)
 return Number(hit.headers.get('X-EC-LKG-AT') || 0)
})
const at1 = await readAt()
check('A stored copy has a timestamp', typeof at1 === 'number' && at1 > 0, `at1=${at1}`)
await page.waitForTimeout(6000) // make the B age comfortably larger than D's

const pid = serverPid()
check('found dev server pid to pause', pid !== null, `pid=${pid}`)

const bannerHas = () => page.evaluate(() => document.body.innerText.includes('/api/alerts/digest') && document.body.innerText.includes('last known good cache'))

try {
 if (pid) {
  execSync(`kill -STOP ${pid}`)

  // B: stale serve while paused
  const lkgFetch = await page.evaluate(async () => {
   try {
    const r = await fetch('/api/alerts/digest', { cache: 'no-store' })
    return { ok: r.ok, lkg: r.headers.get('X-EC-LKG'), age: r.headers.get('X-EC-LKG-AGE') }
   } catch (e) {
    return { threw: String(e) }
   }
  })
  check('B paused-server digest served (no throw)', !lkgFetch.threw, JSON.stringify(lkgFetch))
  check('B answer flagged X-EC-LKG: 1', lkgFetch.lkg === '1')
  const ageB = Number(lkgFetch.age)
  check('B answer carries a real age >= 6 s', ageB >= 6, `age=${ageB}s`)
  await page
   .waitForFunction(() => document.body.innerText.includes('last known good cache'), null, { timeout: 15000 })
   .catch(() => {})
  check('B stale banner visible', await bannerHas())

  // C: sweep while still paused fails honestly, label stays
  await page.evaluate(() => {
   navigator.serviceWorker.controller.postMessage({
    type: 'ec-lkg-revalidate', paths: ['/api/alerts/digest'],
   })
  })
  const cResult = await page
   .waitForFunction(() => new Promise((resolve) => {
    navigator.serviceWorker.addEventListener('message', function h(e) {
     if (e.data && e.data.type === 'ec-lkg-revalidated') {
      navigator.serviceWorker.removeEventListener('message', h)
      resolve({ ok: e.data.ok })
     }
    })
   }), null, { timeout: 45000 })
   .then((h) => h.jsonValue())
   .catch(() => null)
  check('C sweep while paused replies ok=false', cResult !== null && cResult.ok === false, JSON.stringify(cResult))
  await page.waitForTimeout(1000)
  check('C label still shown after failed sweep', await bannerHas())

  // D: server resumed, sweep succeeds, stored copy truly refreshed
  execSync(`kill -CONT ${pid}`)
  await page.waitForTimeout(800)
  await page.evaluate(() => {
   navigator.serviceWorker.controller.postMessage({
    type: 'ec-lkg-revalidate', paths: ['/api/alerts/digest'],
   })
  })
  const dResult = await page
   .waitForFunction(() => new Promise((resolve) => {
    navigator.serviceWorker.addEventListener('message', function h(e) {
     if (e.data && e.data.type === 'ec-lkg-revalidated' && e.data.path === '/api/alerts/digest') {
      navigator.serviceWorker.removeEventListener('message', h)
      resolve({ ok: e.data.ok })
     }
    })
   }), null, { timeout: 30000 })
   .then((h) => h.jsonValue())
   .catch(() => null)
  check('D sweep after resume replies ok=true', dResult !== null && dResult.ok === true, JSON.stringify(dResult))
  await page.waitForTimeout(600)
  check('D banner cleared after successful sweep', !(await bannerHas()))
  const at2 = await readAt()
  check('D stored timestamp moved forward', typeof at2 === 'number' && at2 > at1 + 3000, `at1=${at1} at2=${at2}`)

  // E: paused again, stale serve comes from the REVALIDATED copy (small age)
  execSync(`kill -STOP ${pid}`)
  await page.waitForTimeout(500)
  const lkgFetch2 = await page.evaluate(async () => {
   try {
    const r = await fetch('/api/alerts/digest', { cache: 'no-store' })
    return { ok: r.ok, lkg: r.headers.get('X-EC-LKG'), age: r.headers.get('X-EC-LKG-AGE') }
   } catch (e) {
    return { threw: String(e) }
   }
  })
  check('E paused-server digest served again', !lkgFetch2.threw, JSON.stringify(lkgFetch2))
  check('E answer flagged X-EC-LKG: 1', lkgFetch2.lkg === '1')
  const ageE = Number(lkgFetch2.age)
  check('E age measured from the refreshed copy (smaller than B)', ageE < ageB, `ageB=${ageB}s ageE=${ageE}s`)
  await page
   .waitForFunction(() => document.body.innerText.includes('last known good cache'), null, { timeout: 15000 })
   .catch(() => {})
  check('E stale banner visible again', await bannerHas())

  // G: never-cached endpoint fails honestly while paused
  const uncached = await page.evaluate(async () => {
   try {
    await fetch('/api/intel/place?lat=1.1&lon=1.1&radiusKm=1', { cache: 'no-store' })
    return { threw: false }
   } catch (e) {
    return { threw: true }
   }
  })
  check('G never-cached endpoint fails honestly', uncached.threw === true, JSON.stringify(uncached))

  // F: page-driven background sweep clears the label with NO manual message
  // and NO page refetch, once the network is back
  execSync(`kill -CONT ${pid}`)
  const cleared = await page
   .waitForFunction(() => !document.body.innerText.includes('last known good cache'), null, { timeout: 50000 })
   .then(() => true)
   .catch(() => false)
  check('F page-driven background sweep cleared the banner', cleared, 'waited up to 50 s, no manual message, no refetch')
 }
} finally {
 try { execSync(`kill -CONT ${pid}`) } catch {}
}

// final regression: fresh answer flows again
await page.waitForTimeout(1000)
const finalFetch = await page.evaluate(async () => {
 const r = await fetch('/api/alerts/digest', { cache: 'no-store' })
 return { ok: r.ok, lkg: r.headers.get('X-EC-LKG') }
})
check('final resumed server answers fresh again', finalFetch.ok === true && finalFetch.lkg === null, JSON.stringify(finalFetch))

check('zero page errors during the whole flow', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '))

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
await browser.close()
process.exit(fail > 0 ? 1 : 0)
