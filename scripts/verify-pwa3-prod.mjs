/* PWA v3 prod verification (real Chromium against production).
 * Production cannot be SIGSTOP-paused, so the full offline paths stay
 * dev-verified (22/22). What IS verifiable on prod: the v3 worker is the one
 * being served and controlling the page, a read API stores an LKG copy, the
 * page-driven message sweep answers honestly with ok=true while the network
 * is up, and the stored timestamp moves forward after the sweep.
 */
import { createRequire } from 'node:module'
const require = createRequire('/home/z/.npm-global/lib/node_modules/')
const { chromium } = require('playwright')

const BASE = 'https://earth-commons-ruby.vercel.app'
const EXEC = `${process.env.HOME}/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome`
let pass = 0
let fail = 0
function check(name, cond, detail = '') {
 if (cond) { pass++; console.log(`PASS ${name}${detail ? ' | ' + detail : ''}`) }
 else { fail++; console.log(`FAIL ${name}${detail ? ' | ' + detail : ''}`) }
}

const browser = await chromium.launch({ executablePath: EXEC, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const context = await browser.newContext({ viewport: { width: 412, height: 823 } })
const page = await context.newPage()
const pageErrors = []
page.on('pageerror', (e) => pageErrors.push(String(e)))

await page.goto(BASE + '/', { waitUntil: 'load', timeout: 90000 })
const controlled = await page
 .waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 45000 })
 .then(() => true)
 .catch(() => false)
if (!controlled) {
 await page.reload({ waitUntil: 'load' })
 await page
  .waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 45000 })
  .catch(() => {})
}
check('SW controls the page on prod', await page.evaluate(() => navigator.serviceWorker.controller !== null))

// the served worker carries the v3 revalidation code
const swHasV3 = await page.evaluate(async () => {
 const r = await fetch('/sw.js')
 const text = await r.text()
 return { revalidate: text.includes('sweepApiLkg'), message: text.includes('ec-lkg-revalidate'), sync: text.includes("addEventListener('sync'") }
})
check('served sw.js contains the v3 sweep', swHasV3.revalidate === true, JSON.stringify(swHasV3))
check('served sw.js contains the message contract', swHasV3.message === true)
check('served sw.js contains the sync handler', swHasV3.sync === true)

// online fetch stores an LKG copy (retry for prod cold paths)
let onlineFetch = null
for (let i = 0; i < 5; i++) {
 onlineFetch = await page.evaluate(async () => {
  try {
   const r = await fetch('/api/alerts/digest', { cache: 'no-store' })
   return { ok: r.ok, lkg: r.headers.get('X-EC-LKG') }
  } catch (e) {
   return { threw: true }
  }
 })
 if (onlineFetch.ok === true) break
 await page.waitForTimeout(3000)
}
check('online digest ok on prod', onlineFetch.ok === true, JSON.stringify(onlineFetch))
check('online answer has no LKG header', onlineFetch.lkg === null)

const readAt = () => page.evaluate(async () => {
 const c = await caches.open('ec-api-lkg-v1')
 const keys = await c.keys()
 const k = keys.find((x) => new URL(x.url).pathname === '/api/alerts/digest')
 if (!k) return null
 const hit = await c.match(k)
 return Number(hit.headers.get('X-EC-LKG-AT') || 0)
})
const at1 = await readAt()
check('LKG copy stored on prod with timestamp', typeof at1 === 'number' && at1 > 0, `at1=${at1}`)
await page.waitForTimeout(4000)

// message-driven sweep against the live prod network: honest ok=true reply
// and the stored timestamp moves forward
await page.evaluate(() => {
 navigator.serviceWorker.controller.postMessage({
  type: 'ec-lkg-revalidate', paths: ['/api/alerts/digest'],
 })
})
const sweep = await page
 .waitForFunction(() => new Promise((resolve) => {
  navigator.serviceWorker.addEventListener('message', function h(e) {
   if (e.data && e.data.type === 'ec-lkg-revalidated' && e.data.path === '/api/alerts/digest') {
    navigator.serviceWorker.removeEventListener('message', h)
    resolve({ ok: e.data.ok })
   }
  })
 }), null, { timeout: 45000 })
 .then((h) => h.jsonValue())
 .catch(() => null)
check('prod sweep replies ok=true', sweep !== null && sweep.ok === true, JSON.stringify(sweep))
const at2 = await readAt()
check('stored timestamp moved forward on prod', typeof at2 === 'number' && at2 > at1 + 3000, `at1=${at1} at2=${at2}`)

check('zero page errors on prod flow', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '))

console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
await browser.close()
process.exit(fail > 0 ? 1 : 0)
