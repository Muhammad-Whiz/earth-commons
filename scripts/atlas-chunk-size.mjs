#!/usr/bin/env node
/**
 * Follows webpack dynamic-import chunk references one level deep from the
 * homepage HTML-referenced chunks and finds the atlas view chunk (contains
 * the identify popup markup). Prints sizes. Usage: node scripts/atlas-chunk-size.mjs <base-url>
 */
const base = process.argv[2] || 'https://earth-commons-ruby.vercel.app'
const r = await fetch(base + '/')
const html = await r.text()
const seen = new Map()
const queue = [...new Set([...html.matchAll(/\/_next\/static\/[^"'\\]+\.js/g)].map((m) => m[0]))]
const initial = new Set(queue)
while (queue.length) {
  const u = queue.shift()
  if (seen.has(u)) continue
  const rr = await fetch(base + u)
  const t = await rr.text()
  seen.set(u, t.length)
  // one level deep: chunk refs inside chunk bodies (dynamic imports)
  if (initial.has(u)) {
    for (const m of t.matchAll(/\/_next\/static\/[^"'\\]+\.js/g)) {
      const nu = m[0]
      if (!seen.has(nu)) queue.push(nu)
    }
  }
}
let atlas = null
let totalInitial = 0
let totalDeep = 0
for (const [u, size] of seen) {
  if (initial.has(u)) totalInitial += size
  else totalDeep += size
}
for (const [u, size] of seen) {
  if (u.includes('efcc31a5988fde42')) atlas = size
}
// find by content marker in the deep chunks: refetch the deep ones and check
for (const [u, size] of seen) {
  if (initial.has(u)) continue
  const t = (await (await fetch(base + u)).text())
  if (t.includes('ec-ident-title')) atlas = size
}
console.log(`base=${base}`)
console.log(`initial chunks: ${initial.size}, ${Math.round(totalInitial / 1024)} KB`)
console.log(`dynamic chunks reached: ${seen.size - initial.size}, ${Math.round(totalDeep / 1024)} KB`)
console.log(`atlas chunk: ${atlas ? Math.round(atlas / 1024) + ' KB' : 'not found'}`)
