// Guard: no em dash ever ships. Runs before eslint.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
const roots = ['src', 'prisma', 'scripts', 'mini-services', 'server'];
const exts = new Set(['.ts', '.tsx', '.js', '.mjs', '.css', '.json', '.prisma', '.md', '.sh']);
let bad = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const p = join(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) walk(p);
    else if (exts.has(name.slice(name.lastIndexOf('.')))) {
      const txt = readFileSync(p, 'utf8');
      if (txt.includes('\u2014')) bad.push(p);
    }
  }
}
for (const r of roots) { try { walk(r); } catch {} }
if (bad.length) {
  console.error('EM DASH FOUND (forbidden in this project):');
  bad.forEach((b) => console.error('  ' + b));
  process.exit(1);
}
console.log('em-dash guard: clean');
