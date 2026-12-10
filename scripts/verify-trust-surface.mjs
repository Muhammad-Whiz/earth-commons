/* Trust surface E2E (real Chromium): pricing page renders with the badge
 * widget demo showing the honest NOT VERIFIED state, donor page renders, the
 * badge SVG endpoint answers for an unknown code with the honest label, the
 * verify JSON endpoint rejects unknown codes, zero overflow at 1440 and 390. */
import { createRequire } from 'node:module'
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

const browser = await chromium.launch({ executablePath: EXEC, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await context.newPage()
const pageErrors = []
page.on('pageerror', (e) => pageErrors.push(String(e)))

// land on the app first so relative fetches resolve
await page.goto(BASE + '/', { waitUntil: 'load', timeout: 60000 })

// badge SVG: unknown code must be honestly labeled
const badgeSvg = await page.evaluate(async () => {
 const r = await fetch('/api/academy/certificates/badge?code=EC-00000000')
 return { status: r.status, type: r.headers.get('content-type') || '', body: await r.text() }
})
check('badge endpoint 200 svg', badgeSvg.status === 200 && badgeSvg.type.includes('svg'), badgeSvg.type)
check('unknown code badge says NOT VERIFIED', badgeSvg.body.includes('NOT VERIFIED'), '')

// verify JSON: unknown code rejected honestly
const verifyJson = await page.evaluate(async () => {
 const r = await fetch('/api/academy/certificates/verify?code=EC-00000000')
 return { status: r.status, body: await r.json() }
})
// a malformed code is a client error: HTTP 400 with valid:false is the honest contract
check('verify endpoint honest rejection', verifyJson.status === 400 && verifyJson.body.valid === false, `status=${verifyJson.status} ${JSON.stringify(verifyJson.body).slice(0, 80)}`)

// pricing page renders with the badge widget section
await page.goto(BASE + '/pricing', { waitUntil: 'load', timeout: 60000 })
const pricingText = await page.evaluate(() => document.body.innerText)
check('pricing page title', pricingText.toLowerCase().includes('pricing'), '')
check('pricing badge section present', pricingText.includes('Verifiable certificate badge'), '')
check('pricing embeddable snippet shown', pricingText.includes('/api/academy/certificates/badge'), '')
check('pricing free tier honest', /free/i.test(pricingText), '')

// donor page renders
await page.goto(BASE + '/donor', { waitUntil: 'load', timeout: 60000 })
const donorText = await page.evaluate(() => document.body.innerText)
check('donor page renders', donorText.length > 200, `chars=${donorText.length}`)

// overflow at 1440 and 390 on pricing (the revenue-critical page)
for (const w of [1440, 390]) {
 await page.setViewportSize({ width: w, height: 900 })
 await page.goto(BASE + '/pricing', { waitUntil: 'load', timeout: 60000 })
 await page.waitForTimeout(800)
 const o = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }))
 check(`pricing ${w} no horizontal overflow`, o.scroll <= o.client, JSON.stringify(o))
}

check('zero page errors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '))
console.log(`\nRESULT: ${pass} passed, ${fail} failed`)
await browser.close()
process.exit(fail > 0 ? 1 : 0)
