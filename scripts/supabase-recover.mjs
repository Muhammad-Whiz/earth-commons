// One-off recovery: fetch Supabase API keys via Management API, rotate the
// earth_app DB password (old one leaked into git history), rewrite env files.
// Secrets are written ONLY to .env.local / .env (gitignored). Output is masked.
// Usage: SBP_TOKEN=... node scripts/supabase-recover.mjs
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const REF = "hiwokiqjummpmbhjuchp";
const TOKEN = process.env.SBP_TOKEN;
if (!TOKEN) {
  console.error("SBP_TOKEN missing");
  process.exit(1);
}
const H = { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" };
const mask = (s = "") => (s.length > 18 ? `${s.slice(0, 12)}...${s.slice(-4)}` : "****");
const log = (...a) => console.log(...a);

// 1. Fetch API keys
const keysRes = await fetch(`https://api.supabase.com/v1/projects/${REF}/api-keys`, { headers: H });
if (!keysRes.ok) {
  console.error("api-keys fetch failed:", keysRes.status, await keysRes.text());
  process.exit(1);
}
const keys = await keysRes.json();
const pick = (name, type) => keys.find((k) => k.name === name && k.type === type)?.api_key;
const anon = pick("anon", "legacy");
const serviceRole = pick("service_role", "legacy");
const publishable = pick("default", "publishable");
const secret = pick("default", "secret");
for (const [n, v] of [["anon", anon], ["service_role", serviceRole], ["publishable", publishable], ["secret", secret]]) {
  log(`recovered ${n}:`, mask(v));
  if (!v) { console.error(`MISSING ${n}`); process.exit(1); }
}

// 2. Rotate earth_app password
const crypto = await import("node:crypto");
const newPass = crypto.randomBytes(24).toString("hex");
const qRes = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
  method: "POST",
  headers: H,
  body: JSON.stringify({ query: `ALTER ROLE earth_app WITH PASSWORD '${newPass}';` }),
});
if (!qRes.ok) {
  console.error("password rotation failed:", qRes.status, await qRes.text());
  process.exit(1);
}
log("earth_app password rotated: OK (new:", mask(newPass) + ")");

// 3. Rewrite .env with new password
let env = readFileSync(".env", "utf8");
const oldPass = env.match(/earth_app\.hiwokiqjummpmbhjuchp:([^@]+)@/)?.[1];
env = env.split(oldPass).join(newPass);
writeFileSync(".env", env);
log(".env rewritten with rotated password");

// 4. Merge recovered values into .env.local
const wanted = {
  NEXT_PUBLIC_SUPABASE_URL: `https://${REF}.supabase.co`,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: anon,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishable,
  SUPABASE_SERVICE_ROLE_KEY: serviceRole,
  SUPABASE_SECRET_KEY: secret,
  SUPABASE_ACCESS_TOKEN: TOKEN,
  SUPABASE_PROJECT_REF: REF,
};
let local = existsSync(".env.local") ? readFileSync(".env.local", "utf8") : "";
const lines = local.split("\n").filter((l) => l.trim() && !l.trim().startsWith("#"));
const existing = new Map(lines.map((l) => [l.slice(0, l.indexOf("=")), l]));
for (const [k, v] of Object.entries(wanted)) existing.set(k, `${k}=${v}`);
writeFileSync(".env.local", [...existing.values()].sort().join("\n") + "\n");
log(".env.local updated:", Object.keys(wanted).join(", "));

// 5. Connectivity + PostGIS check with the NEW password (direct, 5432)
const { Client } = await import("pg");
const directUrl = `postgresql://earth_app.${REF}:${newPass}@aws-1-ap-southeast-2.pooler.supabase.com:5432/postgres`;
const c = new Client({ connectionString: directUrl, ssl: { rejectUnauthorized: false } });
await c.connect();
const pg = await c.query("select version() as v");
const gis = await c.query("select postgis_version() as p").catch(() => null);
const tables = await c.query(
  "select count(*)::int as n from information_schema.tables where table_schema='public'"
);
const users = await c.query('select count(*)::int as n from "User"').catch(() => null);
log("postgres:", String(pg.rows[0].v).split(" ").slice(0, 2).join(" "));
log("postgis:", gis ? gis.rows[0].p : "NOT INSTALLED");
log("public tables:", tables.rows[0].n, "| User rows:", users ? users.rows[0].n : "n/a");
await c.end();
log("DONE");
