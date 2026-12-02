# EARTH COMMONS — Production Deploy Checklist (Phase 12)

**Status 2026-11-20 19:30 PKT:** all code work for v1.0 is shipped (Phases 0–11, commits up to
`40249da` on `main`). The actual Vercel + Supabase deployment is **blocked on two user-supplied
credentials** (see "Blocked on you" below). Everything that can be prepared without them is
prepared and listed here.

---

## 1. Blocked on you (updated 2026-11-21)

| # | Item | Why it blocks | How to supply |
|---|---|---|---|
| 1 | ~~Supabase DB access~~ **RESOLVED 2026-11-21** — owner supplied the DB password; `earth_app` password rotated via `ALTER ROLE` from the `postgres` pooler role; canonical schema pushed; PostGIS 3.3.7 verified; reference data re-seeded; persistence browser-verified | — | done |
| 2 | **Vercel token re-paste** (`vcp_…`) — **THE ONLY REMAINING DEPLOY BLOCKER** | Deploy + env-var setup needs a token; the previous one was lost in sandbox recycle #3 | https://vercel.com/account/tokens → create → paste |

Optional but recommended at the same time: MapTiler key, Cesium ion JWT, NASA Earthdata JWT,
OpenWeather keys ×2, Gemini key, OpenRouter key, Groq key (full values — masked prefixes are not
usable). Each one upgrades a feature the moment it lands; none of them blocks the deploy.

## 2. Environment variables for Vercel (exact names from the codebase)

**Required:**

| Name | Value | Notes |
|---|---|---|
| `NEXTAUTH_URL` | `https://<your-domain>.vercel.app` | set after first deploy, then redeploy |
| `NEXTAUTH_SECRET` | 32-byte random | generate `openssl rand -base64 32` |
| `EARTH_DATABASE_URL` | Supabase **transaction pooler** URL (port 6543) **+ `?pgbouncer=true`** | missing `pgbouncer=true` causes Prisma 42P05 (verified in research) |
| `EARTH_DIRECT_URL` | Supabase **session pooler** URL (port 5432) | for `db push`/migrations |

**Optional (feature upgrades, honest degradation without them):**

| Name | Upgrades |
|---|---|
| `NEXT_PUBLIC_MAPTILER_KEY` | MapTiler vector basemaps in Earth Atlas |
| `NEXT_PUBLIC_CESIUM_ION_TOKEN` | Earth 3D terrain + OSM buildings (auto-upgrades, no code change) |
| `OPENWEATHER_API_KEY` | Intelligence weather tool (currently honestly disabled) |
| `AXFORGE_API_KEY` | Earth Intelligence production LLM (OpenAI-compatible gateway, api.axforge.ai, tool-calling verified live 2026-11-21; default model `glm-5.3-flash`, override with `AXFORGE_MODEL`) |
| `AI_PROVIDER` + `OPENROUTER_API_KEY`/`GEMINI_API_KEY`/`GROQ_API_KEY` | optional failover providers behind the same OpenAI-compatible adapter (`src/lib/ai/providers.ts`: AxForge → OpenRouter → Gemini → Groq → z-ai sandbox SDK) |
| `GEONAMES_USERNAME` | gazetteer (needs the web-services enablement click on the GeoNames account) |

**Never set on Vercel:** `EARTH_DB_ENGINE` (that is a sandbox-only honest-health label).

## 3. Deploy steps (the exact sequence once the two blockers clear)

1. ~~Rotate/repair `earth_app` password~~ **DONE 2026-11-21** — password supplied by owner, `earth_app` rotated via `ALTER ROLE` from the `postgres` pooler role, canonical schema pushed, PostGIS verified, reference data re-seeded (43/30 catalogue, 8 courses, 6 challenges). Re-seed commands remain idempotent if ever needed: `node scripts/seed-catalogue.mjs`, `node scripts/seed-academy.mjs`, `node scripts/seed-network.mjs`.
2. Set the Vercel env vars from §2, import the GitHub repo, deploy.
3. Set `NEXTAUTH_URL` to the real URL and redeploy.
4. Create the first admin user (sign up, then flip `role` to `admin` in SQL).
5. Delete the sandbox verification accounts (`whiz@earthcommons.test`, `phase9-test@earthcommons.test`, `verify-supabase@earthcommons.test`).
6. Verify: sign-up → all 10 departments → one export per department (banner intact) → coverage
   panel truthful.

## 4. Security baseline — done vs pending

**Done (v1):**
- All secrets server-side only; no key ever ships in client bundles
- Zod validation on every API route; user-scoped queries everywhere
- In-memory fixed-window rate limits on all public/user API routes (documented: swap to a shared
  store when running multiple instances)
- Security headers + pragmatic CSP in `next.config.ts` (tiles/glyphs hosts allow-listed,
  `frame-ancestors 'self'`, `object-src 'none'`, nosniff, referrer policy, permissions policy)
- AI tool whitelist (7 read-only geo tools), citation enforcement, no arbitrary code execution
- NextAuth v4 credentials + scrypt hashing in sandbox; JWT HTTP-only cookie sessions

**Pending (documented, needs the real deploy + optionally a domain):**
- CSP nonce-hardening (remove `'unsafe-eval'`/`'unsafe-inline'` where possible — Next.js nonce docs
  step-by-step; Cesium may still need a relaxed `worker-src`)
- OAuth providers (Google/GitHub) + magic-link email — needs OAuth app registrations + a domain
  for callbacks + Resend key
- Shared rate-limit store (Upstash) when Vercel scales beyond one instance
- Full Network moderation suite (report queue, admin actions) — v1 ships rules + honest labels
- OWASP ASVS L1 checklist pass (research doc 10) as a formal review before public launch
- No SOC 2 / ISO claims until real audits exist (ground rule 5)

## 5. Infrastructure notes

- **socket.io mini-service**: `server/network-service.mjs` (port 3003, gateway `XTransformPort=3003`)
  is written and ready; it is NOT run in the build sandbox (background processes are reaped) —
  start it in production next to the Next.js server. The Network view works without it (30 s
  polling, honestly labeled) and can upgrade to live events when it is reachable.
- **Rasters never in Postgres**: catalogue keeps metadata only; DEM sampling proxies live reads
  from Copernicus AWS COGs (`/api/futures/dem`, rate-limited, 30-min cache).
- **Hosting honesty**: Vercel Hobby is personal/non-commercial — for a commercial launch move to
  Vercel Pro or Cloudflare (decision recorded in CREDENTIALS.md; revisit at launch).
