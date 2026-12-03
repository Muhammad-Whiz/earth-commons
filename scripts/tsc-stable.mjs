// Stable tsc for the hourly loop: Next 16's dev server regenerates
// .next/dev/types/routes.d.ts with concurrent-write races that corrupt the
// file tail (valid content + dangling docblock fragment), and the incremental
// tsconfig.tsbuildinfo can pin stale program state. The tsconfig exclude does
// not fully protect against it, so remove both artifacts before checking.
// The dev server regenerates what it needs on the next compile; nothing is
// lost. Usage: node scripts/tsc-stable.mjs
import { execFileSync } from 'node:child_process'
import { rmSync, existsSync } from 'node:fs'

const root = process.cwd()
const devRoutes = `${root}/.next/dev/types/routes.d.ts`
if (existsSync(devRoutes)) rmSync(devRoutes)
const buildInfo = `${root}/tsconfig.tsbuildinfo`
if (existsSync(buildInfo)) rmSync(buildInfo)

try {
  execFileSync('npx', ['tsc', '--noEmit'], { stdio: 'inherit', cwd: root })
} catch (e) {
  process.exit(e.status ?? 1)
}
