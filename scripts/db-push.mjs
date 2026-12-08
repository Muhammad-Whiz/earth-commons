// EARTH COMMONS, env-aware db push
// The canonical prisma/schema.prisma targets Postgres (EARTH_DATABASE_URL + directUrl
// EARTH_DIRECT_URL). The sandbox runs SQLite via prisma/schema.sqlite.prisma with
// EARTH_DATABASE_URL=file:./db/custom.db and has no EARTH_DIRECT_URL, so a bare
// `prisma db push` aborted before `next dev` ever started on every sandbox boot.
// This wrapper picks the schema by the URL protocol so one command works in both worlds.
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

// Fall back to reading the .env file when the var is missing from the actual
// environment (sandbox restores run with env -u DATABASE_URL to defeat the
// shell-export trap, and node does not auto-load .env). 2026-12-08: without
// this the resolver saw an empty string and always picked the Postgres schema.
function envFromDotEnv(name) {
  try {
    for (const line of readFileSync(".env", "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && m[1] === name) return m[2].trim().replace(/^["']|["']$/g, "");
    }
  } catch {
    // no .env file: fall through
  }
  return undefined;
}

const url =
  process.env.EARTH_DATABASE_URL ??
  envFromDotEnv("EARTH_DATABASE_URL") ??
  process.env.DATABASE_URL ??
  envFromDotEnv("DATABASE_URL") ??
  "";
const schema = url.startsWith("file:")
  ? "prisma/schema.sqlite.prisma"
  : "prisma/schema.prisma";

console.log(`db:push: EARTH_DATABASE_URL=${url ? url.split("@")[0].split("//")[0] + "..." : "(missing)"}`);
console.log(`db:push: using ${schema}`);
execSync(`npx prisma db push --accept-data-loss --schema ${schema}`, { stdio: "inherit" });
