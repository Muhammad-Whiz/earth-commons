// EARTH COMMONS, env-aware db push
// The canonical prisma/schema.prisma targets Postgres (EARTH_DATABASE_URL + directUrl
// EARTH_DIRECT_URL). The sandbox runs SQLite via prisma/schema.sqlite.prisma with
// EARTH_DATABASE_URL=file:./db/custom.db and has no EARTH_DIRECT_URL, so a bare
// `prisma db push` aborted before `next dev` ever started on every sandbox boot.
// This wrapper picks the schema by the URL protocol so one command works in both worlds.
import { execSync } from "node:child_process";

const url = process.env.EARTH_DATABASE_URL ?? process.env.DATABASE_URL ?? "";
const schema = url.startsWith("file:")
  ? "prisma/schema.sqlite.prisma"
  : "prisma/schema.prisma";

console.log(`db:push: EARTH_DATABASE_URL=${url ? url.split("@")[0].split("//")[0] + "..." : "(missing)"}`);
console.log(`db:push: using ${schema}`);
execSync(`npx prisma db push --accept-data-loss --schema ${schema}`, { stdio: "inherit" });
