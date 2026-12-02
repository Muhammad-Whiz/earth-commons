#!/usr/bin/env node
/**
 * Loads the homepage in real Chromium and lists EVERY JS resource actually
 * fetched (initial + dynamic chunks), then identifies the atlas chunk by its
 * content marker and prints sizes. Usage: node scripts/resource-audit.mjs <base-url> <label>
 */
import { createRequire } from 'node:module'
const require = createRequire('/home/z/.npm-global/lib/node_modules/')
const { chromium } = require('playwright')

const base = process.argv[2]
const label = process.argv[3] || 'run'
if (!base) {
  console.error('usage: node scripts/resource-audit.mjs <base-url> <label>')
  process.exit(1)
}
const EXEC = `${process.env.HOME}/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome`
const browser = await chromium.launch({ executablePath: EXEC, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
const page = await browser.newPage()
await page.goto(base + '/', { waitUntil: 'load', timeout: 120000 })
await page.waitForTimeout(9000)
const entries = await page.evaluate(() =>
  performance
    .getEntriesByType('resource')
    .filter((e) => e.name.endsWith('.js') && e.transferSize > 0)
    .map((e) => ({ url: e.name.split('/').pop(), kb: Math.round(e.transferSize / 1024) })),
)
let total = 0
let atlas = null
for (const e of entries) {
  total += e.kb
}
for (const e of entries) {
  const t = await (await fetch(base + '/_next/static/chunks/' + e.url)).text()
  if (t.includes('ec-ident-title')) atlas = { chunk: e.url, kb: e.kb, raw: Math.round(t.length / 1024) }
  if (t.includes('rhumbBearing')) console.log(`turf-monolith chunk: ${e.url} ${e.kb} KB transfer`)
}
console.log(`[${label}] ${base}`)
console.log(`js resources fetched at load: ${entries.length}, total transfer ${total} KB`)
console.log(`atlas chunk: ${atlas ? `${atlas.chunk} ${atlas.kb} KB transfer / ${atlas.raw} KB raw` : 'not found'}`)
await browser.close()
