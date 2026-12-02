// Populate the LOCAL Key Vault (sqlite IntegrationKey table) from the pulled
// Vercel production env values (.env.vercel-local) so local dev matches prod.
//
// Safety rules:
// - reads env values but NEVER prints them (only service names + lengths)
// - skips [SENSITIVE] placeholders (e.g. CRON_SECRET is not pullable)
// - upsert (idempotent), safe to re-run
//
// Run: bun scripts/populate-key-vault.mjs
import { PrismaClient } from "@prisma/client";
import { readFileSync } from "node:fs";

const db = new PrismaClient();

function parseEnvFile(path) {
 const out = {};
 for (const line of readFileSync(path, "utf8").split("\n")) {
 const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line.trim());
 if (!m) continue;
 let v = m[2];
 if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
 v = v.slice(1, -1);
 }
 if (v === "[SENSITIVE]" || v.length === 0) continue; // un-pullable placeholder
 out[m[1]] = v;
 }
 return out;
}

function parseCatalog(path) {
 const src = readFileSync(path, "utf8");
 const blocks = src.split(/\{\s*\n\s*service:/).slice(1);
 const entries = [];
 for (const b of blocks) {
 const svc = /^\s*"([^"]+)"/.exec(b);
 const env = /envVar:\s*"([^"]+)"/.exec(b);
 const alt = /altEnvVars:\s*\[([^\]]*)\]/.exec(b);
 if (!svc) continue;
 const altVars = alt
 ? [...alt[1].matchAll(/"([^"]+)"/g)].map((x) => x[1])
 : [];
 entries.push({
 service: svc[1],
 envVars: [...(env ? [env[1]] : []), ...altVars].filter(Boolean),
 });
 }
 return entries;
}

async function main() {
 const env = parseEnvFile(".env.vercel-local");
 const catalog = parseCatalog("src/lib/integrations-catalog.ts");
 let seeded = 0;
 const report = [];

 for (const { service, envVars } of catalog) {
 const value = envVars.map((e) => env[e]).find((v) => typeof v === "string" && v.length > 3);
 if (!value) continue;
 const existing = await db.integrationKey.findUnique({ where: { service } });
 if (existing?.value === value) {
 report.push(` = ${service} (${value.length} chars, unchanged)`);
 continue;
 }
 await db.integrationKey.upsert({
 where: { service },
 update: { value, enabled: true, updatedBy: "env-sync-script" },
 create: { service, value, enabled: true, updatedBy: "env-sync-script" },
 });
 seeded++;
 report.push(` ${existing ? "~" : "+"} ${service} (${value.length} chars)`);
 }

 // Special case: GFW fishing JWT (catalog entry has no envVar). If the pulled
 // GFW_API_TOKEN value is a JWT (eyJ...) it is the Global Fishing Watch token
 // per the credentials log, seed gfw_fishing from it without inventing data.
 const gfw = env.GFW_API_TOKEN;
 if (gfw && gfw.startsWith("eyJ")) {
 const existing = await db.integrationKey.findUnique({ where: { service: "gfw_fishing" } });
 if (existing?.value !== gfw) {
 await db.integrationKey.upsert({
 where: { service: "gfw_fishing" },
 update: { value: gfw, enabled: true, updatedBy: "env-sync-script" },
 create: { service: "gfw_fishing", value: gfw, enabled: true, updatedBy: "env-sync-script" },
 });
 seeded++;
 report.push(` ${existing ? "~" : "+"} gfw_fishing (${gfw.length} chars, JWT from GFW_API_TOKEN)`);
 } else {
 report.push(` = gfw_fishing (${gfw.length} chars, unchanged)`);
 }
 }

 console.log(`Key Vault local sync: ${seeded} seeded/updated, ${catalog.length} catalog services scanned`);
 for (const line of report) console.log(line);
}

main()
 .catch((e) => {
 console.error("FAILED:", e.message);
 process.exitCode = 1;
 })
 .finally(() => db.$disconnect());
