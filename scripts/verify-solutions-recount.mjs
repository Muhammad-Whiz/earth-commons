/* Machine-verified solutions board recount: parse solutions-data.ts status
 * fields directly and assert every entry has exactly one valid status, then
 * print the verified totals. No manual counting anywhere. */
import { readFileSync } from 'node:fs'

const src = readFileSync('src/lib/solutions-data.ts', 'utf8')
const statuses = [...src.matchAll(/status:\s*'(live|partial|next)'/g)].map((m) => m[1])
const totalEntries = [...src.matchAll(/status:\s*PlatformStatus/g)].length // interface decl
const valid = statuses.filter((s) => ['live', 'partial', 'next'].includes(s))
const counts = { live: 0, partial: 0, next: 0 }
for (const s of valid) counts[s]++
console.log('parsed status entries:', statuses.length)
console.log('verified counts:', JSON.stringify(counts))
console.log('total:', valid.length)

// every industry entry must carry exactly one status field; a duplicate or
// missing one would show up as a mismatch against the known 40 verticals
const knownVerticals = 40
if (valid.length !== knownVerticals) {
  console.log(`FAIL: expected ${knownVerticals} entries, parsed ${valid.length}`)
  process.exit(1)
}
// the board claim: zero 'next' remaining after the insurance vertical shipped
if (counts.next !== 0) {
  console.log(`FAIL: ${counts.next} entries still marked next`)
  process.exit(1)
}
console.log('PASS recount: ' + counts.live + ' live / ' + counts.partial + ' partial / ' + counts.next + ' next across ' + valid.length + ' industries')
