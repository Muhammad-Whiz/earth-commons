// EARTH COMMONS, sandbox DB switcher
// Generates prisma/schema.sqlite.prisma from the canonical prisma/schema.prisma
// (identical except the datasource block), pushes it to db/custom.db and
// regenerates the Prisma client for the sandbox. Production keeps the canonical
// Postgres schema (scripts/db-prod note below).
//
// Usage: node scripts/prisma-sqlite.mjs (switch sandbox to SQLite)
// node scripts/prisma-postgres.mjs (switch back when Supabase creds return)
import { readFileSync, writeFileSync } from "node:fs";

const SRC = "prisma/schema.prisma";
const OUT = "prisma/schema.sqlite.prisma";

let schema = readFileSync(SRC, "utf8");
const sqliteDatasource = `datasource db {
 provider = "sqlite"
 url = env("EARTH_DATABASE_URL")
}`;

const replaced = schema.replace(
 /datasource db \{[\s\S]*?\}/,
 sqliteDatasource
);
if (replaced === schema) {
 console.error("datasource block not found, check prisma/schema.prisma");
 process.exit(1);
}
// guard: SQLite variant must not carry postgres-only datasource bits
if (/directUrl/.test(replaced)) {
 console.error("directUrl survived the swap, aborting");
 process.exit(1);
}
writeFileSync(OUT, replaced);
console.log(`generated ${OUT} (provider: sqlite, url: env EARTH_DATABASE_URL)`);
console.log("next: bunx prisma db push --schema prisma/schema.sqlite.prisma && bunx prisma generate --schema prisma/schema.sqlite.prisma");
