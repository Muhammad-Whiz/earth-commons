// EARTH COMMONS, seed the Key Vault (IntegrationKey table) with the owner's
// delivered API keys. Run against the sandbox SQLite by default; pass
// --prod to seed the production Supabase Postgres (earth_app user).
//
// Usage:
// EARTH_DATABASE_URL="file:/home/z/my-project/db/custom.db" node scripts/seed-key-vault.mjs
// node scripts/seed-key-vault.mjs --prod
//
// Values come from scripts/key-vault-seed.json (gitignored) so the secrets do
// not live in code. Already-present rows are updated (owner re-delivery wins).
import { readFileSync, existsSync } from "node:fs";
import { Client } from "pg";

const prod = process.argv.includes("--prod");
const REF = "hiwokiqjummpmbhjuchp";
const SEED_FILE = "scripts/key-vault-seed.json";

if (!existsSync(SEED_FILE)) {
 console.error(`missing ${SEED_FILE}`);
 process.exit(1);
}
const entries = JSON.parse(readFileSync(SEED_FILE, "utf8"));

let connectionString;
if (prod) {
 const pass = process.env.EARTH_DB_PASSWORD;
 if (!pass) {
 console.error("EARTH_DB_PASSWORD missing (production postgres password)");
 process.exit(1);
 }
 // postgres role on the direct connection (5432), earth_app's password was
 // rotated; postgres role is available and owns the public schema.
 connectionString =
 `postgresql://postgres.${REF}:${encodeURIComponent(pass)}@aws-1-ap-southeast-2.pooler.supabase.com:5432/postgres`;
} else {
 connectionString = process.env.EARTH_DATABASE_URL;
 if (!connectionString) {
 console.error("EARTH_DATABASE_URL missing (sandbox sqlite)");
 process.exit(1);
 }
}

const label = "owner-delivered 2026-11-21 (chat batch: AI search + weather + GIS)";
let ok = 0;
let fail = 0;

if (prod) {
 const c = new Client({ connectionString, ssl: { rejectUnauthorized: false } });
 await c.connect();
 const ping = await c.query("select postgis_version() as v").catch(() => null);
 console.log("postgis:", ping ? ping.rows[0].v : "not installed");
 for (const [service, value] of Object.entries(entries)) {
 try {
 await c.query(
 `INSERT INTO "IntegrationKey" (id, "service", value, label, enabled, "updatedAt")
 VALUES (md5(random()::text || clock_timestamp()::text), $1, $2, $3, true, now())
 ON CONFLICT ("service") DO UPDATE
 SET value = EXCLUDED.value, label = EXCLUDED.label, enabled = true, "updatedAt" = now()`,
 [service, value, label],
 );
 console.log(` ✓ ${service}`);
 ok++;
 } catch (e) {
 console.error(` ✗ ${service}: ${e.message}`);
 fail++;
 }
 }
 const count = await c.query('select count(*)::int as n from "IntegrationKey"');
 console.log(`IntegrationKey rows in production: ${count.rows[0].n}`);
 await c.end();
} else {
 const { PrismaClient } = await import("@prisma/client");
 const db = new PrismaClient({ datasources: { db: { url: connectionString } } });
 for (const [service, value] of Object.entries(entries)) {
 try {
 await db.integrationKey.upsert({
 where: { service },
 create: { service, value, label, enabled: true },
 update: { value, label, enabled: true },
 });
 console.log(` ✓ ${service}`);
 ok++;
 } catch (e) {
 console.error(` ✗ ${service}: ${e.message}`);
 fail++;
 }
 }
 await db.$disconnect();
}

console.log(`seeded ${ok} keys${fail ? `, FAILED ${fail}` : ""}`);
if (fail) process.exit(2);
