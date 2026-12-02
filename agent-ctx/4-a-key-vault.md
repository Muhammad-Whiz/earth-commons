# Task 4-a — Key Vault (Integrations) — Work Record

Agent: key-vault agent. Date: 2026-11-21. Status: COMPLETE (code verified; one environment note for the integrator — see "Restart required").

## Files created / edited

| File | Action | Notes |
|---|---|---|
| `prisma/schema.prisma` | EDIT | Appended one model `IntegrationKey` (service @unique, value, label?, enabled default true, updatedBy?, createdAt, updatedAt @updatedAt). Portability rules preserved (no Json, no scalar lists). |
| `src/lib/integrations-catalog.ts` | CREATE | `CATALOG` (31 services) + `CatalogEntry` type + `CATALOG_SERVICES`. envVar set ONLY where the name actually exists in code/.env (verified by grep) — see env-var table below. Real signup docsUrls, honest freeTier text, testHint per service. |
| `src/lib/keys.ts` | CREATE | `getApiKey(service)` — env var from catalog first, then enabled DB row; module-level Map cache, 60 s TTL; never throws. Plus `invalidateKeyCache(service?)` (called on every vault write/delete so saves are instant) and `resolveSource(service)` ('env' \| 'db' \| 'missing') used by the admin listing. |
| `src/app/api/integrations/route.ts` | CREATE | GET (admin: catalog + stored rows with values masked first-6+last-4 + resolution map), PUT (admin, zod `{service, value?, label?, enabled?}` → upsert; unknown service → 400 pointing at the catalog file; first save requires a value), DELETE (admin, `?service=` → 404 if absent). All non-admins get 403 with honest message. |
| `src/app/api/integrations/test/route.ts` | CREATE | POST (admin) `{service}` → real 8 s-timeout provider ping for openweather, opentopography, maptiler, cesium_ion, openrouter, semantic_scholar, openaq, nrel. Returns `{ok, status, detail}` with verbatim provider message on failure. Unknown/untestable → `{ok:null, detail:'No automatic test for this service — save the key and exercise its feature'}`. No key configured → `{ok:null, …}` with hint. |
| `src/app/api/config/public/route.ts` | CREATE | PUBLIC GET → `{maptilerKey, cesiumToken}` only; env (NEXT_PUBLIC_MAPTILER_KEY → MAPTILER_KEY → DB row; NEXT_PUBLIC_CESIUM_ION_TOKEN → DB row); 60 s cache; never throws; never includes other secrets. |
| `src/components/earth/coverage-view.tsx` | EDIT | ONE line added to the Data services `<ul>` exactly as specified. Nothing else touched. |
| `src/components/earth/integrations-view.tsx` | CREATE | `'use client'`, named export `IntegrationsView`. Admin-gated (useSession role check → honest restricted Card + Sign in button via `useUI.setAuthOpen`). Security note card, search filter, category-grouped scroll list (`max-h` + `overflow-y-auto scroll-slim`), per-row: name, category badge, free-tier note, ENV/DB/missing source badge, masked value, enabled Switch (PUT `{service,enabled}`, only shown when a DB row exists), Edit dialog (value + label → PUT; Remove stored key → DELETE), Test button (spinner → emerald OK / destructive FAILED / neutral N/A + verbatim detail), docs link. Emerald/amber accents, token-based dark mode, no indigo/blue. Integration comment on line 1. |

`bun run db:push` exit code **0** (pushed to production Supabase `postgres` at aws-1-ap-southeast-2…, table `IntegrationKey` created); `bun run db:generate` exit **0**; verification `bunx prisma db push` exit code **0**.

## Verification (curl, dev server port 3000)

`/api/config/public`:
```
HTTP 200  {"maptilerKey":null,"cesiumToken":null}   ← sandbox has no map keys; nulls are success
```

Admin gate without session (all honest 403s):
```
GET    /api/integrations                          → 403 {"error":"Integrations are restricted to administrators. Sign in with an admin account to manage the Key Vault."}
PUT    /api/integrations {service,value}          → 403 (same message)
POST   /api/integrations/test {service}           → 403
DELETE /api/integrations?service=maptiler         → 403
```

`bun run lint` — clean. `bunx tsc --noEmit` — zero errors in my files (pre-existing errors exist in watch/climate, watch/flood, watch/forecast routes and solutions-view.tsx from other tasks; not mine).

DB round-trip proven against Supabase with a temporary row (create → read → disable → re-enable → delete → 0 rows remain). All 13 resolution branches of `keys.ts` verified directly (env branch: axforge key resolved from env; DB branch: temp maptiler row; missing/unknown → null; disabled → null; delete → null). Temp test scripts removed afterwards.

## Env-var names found IN USE per catalog service (grep of `process.env.*` in src/ + .env*)

| Catalog service | envVar in CATALOG | Found in code? |
|---|---|---|
| openweather | `OPENWEATHER_API_KEY` | yes — src/ |
| maptiler | `NEXT_PUBLIC_MAPTILER_KEY` | yes — src/ (`MAPTILER_KEY` fallback also checked by /api/config/public) |
| cesium_ion | `NEXT_PUBLIC_CESIUM_ION_TOKEN` | yes — src/ |
| axforge | `AXFORGE_API_KEY` | yes — src/ + .env.local (set, working) |
| openrouter | `OPENROUTER_API_KEY` | yes — src/ (key lost per credentials doc; re-paste in vault) |
| gemini | `GEMINI_API_KEY` | yes — src/ (not currently in .env.local) |
| opentopography | none | NOT in code (Futures DEM is keyless via Copernicus S3; placeholder text only) → DB-only |
| firms | none | no `FIRMS_MAP_KEY` anywhere → DB-only |
| earthdata | none | no `NASA_EARTHDATA_TOKEN` anywhere → DB-only |
| all other 24 services | none | DB-only until code adopts them |
| (not in catalog) | `GEONAMES_USERNAME` | .env.local — used by geocoding; no catalog row; mention to owner |
| (not in catalog) | `GROQ_API_KEY` | src/lib/ai/providers.ts keeps it as legacy failover slot; catalog has no 'groq' per spec |

## IMPORTANT notes for the integrator

1. **Restart required for live DB-key reads.** The long-running dev server (started before the schema change) still holds the Prisma client generated before `IntegrationKey` existed — confirmed `typeof db.integrationKey === 'undefined'` in the live process. That is why `/api/config/public` returns nulls even with a DB row present (my routes degrade honestly instead of crashing). After ANY dev-server (or deploy) restart, the regenerated client makes every DB-backed path live. No code change needed.
2. **Nav wiring:** import `IntegrationsView` from `@/components/earth/integrations-view` and render for dept id `'integrations'`. `'integrations'` is not yet in `DeptId` in `src/lib/store.ts` (I was not allowed to edit it) — add it to the union + nav (consider gating the nav button to `session?.user?.role === 'admin'`). My view self-guards regardless.
3. **No admin account exists yet** in production DB (only `verify-supabase@earthcommons.test`). Sign-ups default to role `student`. The owner must promote his account (SQL: `UPDATE "User" SET role='admin' WHERE email='…'`) before the panel is reachable in-app — until then the UI shows the honest restricted card.
4. **Test button does real provider pings** (8 s timeout, 30/min rate limit) — safe, read-only endpoints only. OpenWeather keys freshly created often 401 for ~10 min–2 h; the verbatim provider message surfaces in the UI so that's diagnosable.
5. **Masking:** listings show first 6 + last 4 (values ≤ 14 chars are fully hidden). PUT never returns the raw value. `/api/config/public` is the ONLY public surface and only ever returns the two client-safe map tokens by design.
6. **Precedence:** server features prefer the env var when present; a vault key is used when the env var is absent (the Edit dialog tells the owner this per service). `invalidateKeyCache` makes saves/disables effective immediately (no 60 s wait).
7. Two catalog entries I could not double-source-check deeply: `axforge` docsUrl points at the API base `https://api.axforge.ai/v1` (that's all the code reveals); `us_census` freeTier text kept conservative. All other docsUrls are the providers' real signup/key pages.
8. Constraints respected: `page.tsx`, `store.ts`, `auth.ts`, `next.config.ts`, `package.json` untouched; no admin users created; no git commands; dev server not restarted; only `coverage-view.tsx` gained a single line among *-view files.
