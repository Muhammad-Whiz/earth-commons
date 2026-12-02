# EARTH COMMONS — Build Plan (v1.0)

**Tagline:** Geography for Humanity
**Status:** BUILD IN PROGRESS — Phases 0–3 shipped & browser-verified. 2026-11-20 17:45 PKT: another sandbox recycle killed Supabase credentials → sandbox switched to portable SQLite (plan-sanctioned §2), catalogue re-seeded identical (41/28/8), Supabase re-link pending user token or password reset (see CREDENTIALS.md blocker section). Phase 4 Earth Intelligence SHIPPED & browser-verified 2026-11-20 18:30 PKT: native tool-calling via z-ai SDK (server-only), 7 whitelisted read-only tools, citation enforcement + grounding badge, conversation persistence (signed-in), cross-department fly-to. Phase 5 Earth Academy SHIPPED & browser-verified 2026-11-20 ~19:20 PKT: 8 original courses / 24 lessons / 72 quiz questions seeded, server-side-graded quizzes, per-account progress, lesson player with live-platform exercises. Phase 6 Earth Research Notebooks SHIPPED & browser-verified 2026-11-20 ~19:50 PKT: 3 reproducible recipes (distance, buffer area, country profile) with in-browser Turf/Nominatim/NaturalEarth execution, saved parameter chains + citations + JSON export, signed-in autosave. Phase 7 Earth 3D SHIPPED (degraded honestly) & browser-verified 2026-11-20 ~20:05 PKT: CesiumJS globe keyless on OSM imagery via static build in /cesium (script-tag loader; Turbopack cannot bundle the npm ESM), ellipsoid terrain until ion token returns — auto-upgrade wired. Phase 8 Time Machine SHIPPED (satellite era) & canvas-verified 2026-11-20 ~20:30 PKT: GIBS daily-imagery time engine (MODIS Terra 2002→ / VIIRS 2015→) with slider + animation + two-date compare, strict typology labels, MapWarper scan overlays (endpoint verified), OHM borders honestly pending (endpoint unverifiable from sandbox). Phase 9 Earth Builder SHIPPED & browser-verified 2026-11-20 19:35 PKT: map polygon sketching (click vertices, live area/perimeter, undo/cancel/Enter/Esc), influence buffer, transparent MCDA — 4 real factors (settlement access, population reach within buffer, area capacity, Polsby-Popper compactness) with every raw value + normalization formula + user weight shown, S = Σ(w·s)/Σw; per-account sites in DB with debounced autosave; GeoJSON + Markdown exports both carrying the mandatory professional-review banner; honest labels (NE 110m resolution, no terrain/hazard/tenure modeling, >1M km² sites rejected with clear message). Also fixed during this session: env restore after sandbox recycle #4 (fresh SQLite client + .env.local re-created), stale `sqlite-sandbox` engine check in coverage panel. Phase 10 Earth Futures SHIPPED & browser-verified 2026-11-20 ~21:00 PKT: three documented low-claim screening models on keyless public data — (1) sea-level exposure via server-side /api/futures/dem sampling real Copernicus DEM GLO-30 COGs from keyless AWS S3 (geotiff v3 pixel-window conversion; honest tile-edge clamping), (2) precipitation anomaly (ERA5-Land via Open-Meteo vs 1991-2020 climatology, z-score; quota errors surfaced verbatim), (3) population extrapolation (World Bank to 2050, trailing CAGR ±0.5pp, explicitly not official). Inputs/method/assumptions/uncertainty/exclusions shown with every run; exports carry professional-review disclaimers. DEM cross-tile merge SHIPPED 2026-11-21 (v2 stitching: all intersecting tiles fetched + assembled, coveredFraction/failedTiles reported honestly; verified 4-tile Karachi window). Phase 11 Earth Network SHIPPED & browser-verified 2026-11-20 19:19 PKT: activity feed (30 s polling, socket.io mini-service honestly deferred to production deploy — stated in-app), public project shelf (owner-controlled publish/unpublish with summary), original challenges board (6 challenges seeded, all runnable on live platform data, self-reported completions labeled), community rules; v1 moderation = rules + labels (full suite later, stated in-app). Phase 12 PREPARED (2026-11-20 19:35 PKT, commit 31dd71b): security baseline shipped (CSP + security headers live and verified non-breaking, env audit, deploy checklist with exact env names + sequence), socket.io mini-service written for production, README published. The physical Vercel+Supabase deploy is BLOCKED ON 2 OWNER ITEMS — (1) Supabase DB access (fresh sbp_ personal token OR transaction-pooler password) and (2) Vercel token re-paste — both detailed in EARTH-COMMONS-DEPLOY-CHECKLIST.md §1. Everything buildable without them is built; remaining owner re-paste items (MapTiler/Cesium/NASA/OpenWeather/Gemini/OpenRouter/Groq keys) are optional upgrades the moment they land. v1.0 definition-of-done status: 7/7 items met except item 5 (deployed on Vercel). **2026-11-21 UPDATE — DATABASE RE-LINKED:** owner supplied the Supabase DB password + new-format secret key; `earth_app` role password rotated (`ALTER ROLE` via the `postgres` pooler role), stale Phase-1-era tables dropped (owner: earth_app; PostGIS `spatial_ref_sys` kept intact), canonical portable schema pushed to production Supabase Postgres 17 + PostGIS 3.3.7 (`aws-1-ap-southeast-2` pooler, tenant-suffixed username `earth_app.hiwokiqjummpmbhjuchp`), reference data re-seeded identical (43 sources/30 datasets/9 live, 8 courses/24 lessons/72 quiz, 6 challenges), sandbox dev server now runs against the REAL production DB, and sign-up + workspace note persistence were browser-verified end-to-end (v1.0 doD item 3 now verified on production DB). Groq is retired: owner supplied an **AxForge AI key** (`orx_live_…`, OpenAI-compatible gateway at api.axforge.ai with tool-calling — verified live); `src/lib/ai/providers.ts` implements the production failover chain AxForge → OpenRouter → Gemini → Groq → z-ai sandbox SDK, wired into the Intelligence route (verified: grounded cited answer via identify + reverse-geocode tools) and `/api/health` now reports the real active provider (`axforge`). The ONLY remaining v1.0 blocker is the **Vercel token re-paste** (deploy checklist §1 item 2) — everything else that can be built without it is built.
**Recovery note:** after the 2026-11-20 sandbox recycle all credentials were restored; see the recovery log at the bottom of `EARTH-COMMONS-CREDENTIALS.md`.
**Research basis:** `EARTH-COMMONS-RESEARCH/` (22 verified docs) + `EARTH_COMMONS_FUTURE_OF_GIS_RESEARCH_REPORT.pdf`

---

## 1. Ground Rules (locked)

1. **100% real, no fake demos.** Every map layer, dataset, dataset link, AI answer and computation must come from a real source or a real computation. Anything unverifiable is marked UNVERIFIED in-app, exactly like the research.
2. **Free-first stack.** Everything runs on free tiers + keyless open data at launch. Total launch cost target: **$0/month**.
3. **Single-route app shell.** In this sandbox the user only sees `/` (`src/app/page.tsx`), so the whole app is an internal-view SPA shell (state-based navigation). On Vercel it stays one deployable route unless we later split it — this is a feature, not a limitation: one codebase works in both places.
4. **API routes, never server actions.** All backend logic lives in `/src/app/api/*` route handlers.
5. **Honesty rules from the research carry over into the product:** no UN-affiliation claims, no SOC 2 / ISO claims until actually certified, OSM ODbL attribution and share-alike respected, historical maps strictly typed as "original historical map" vs "scientific reconstruction", Earth Futures outputs always carry uncertainty + disclaimer metadata.
6. **Rasters and imagery never go in Postgres.** Object storage (Supabase Storage now, Cloudflare R2 later) with COG/PMTiles; metadata rows only in the DB.
7. **AI executes through tools, not free text.** Earth Intelligence can only act via a whitelisted read-only tool layer (geocode, layer load, measure, catalogue search, identify). No arbitrary code execution.

---

## 2. Architecture (what we build)

| Layer | Technology | Notes |
|---|---|---|
| Frontend | Next.js 16 + TypeScript + Tailwind 4 + shadcn/ui (New York) + Zustand + TanStack Query | Single `/` route SPA shell, sticky footer, light/dark |
| 2D maps | MapLibre GL JS (install `maplibre-gl`) | Basemaps: OSM raster (keyless) + MapTiler vector (key) + NASA GIBS overlays (keyless) |
| 3D globe | CesiumJS (install `cesium` / vite plugin) | Cesium ion token (free) for terrain; graceful fallback to MapLibre if token absent |
| Spatial math | Turf.js (client-side) | Buffers, measure, area, length, point-in-polygon — no server needed for v1 analyses |
| Raster reads | geotiff.js + COG in browser | NDVI, stats, elevation sampling client-side where possible |
| Backend | Next.js API routes | Connector registry, catalogue, auth, AI gateway, jobs |
| AI | z-ai-web-dev-sdk in sandbox (zero config) → pluggable provider in prod (Z.ai / Google AI / Groq / OpenRouter via env) | Tool-calling layer, citation-enforced |
| Database | Prisma ORM → SQLite (`db/`) in sandbox → Supabase Postgres + PostGIS in production (research decision, doc 07) | PostGIS via `$queryRaw` for spatial SQL; Prisma schema stays portable |
| Auth | NextAuth v4 | Sandbox: demo credentials provider. Prod: Google + GitHub OAuth + email magic links |
| Realtime | socket.io mini service (port 3003, gateway `XTransformPort=3003`) | Earth Network chat/presence; polling fallback on Vercel |
| Storage | Supabase Storage (uploads, exports) | Never Postgres |
| Deploy | GitHub → Vercel | Env vars via Vercel dashboard (names fixed in checklist) |

---

## 3. Build Phases (mapped to the research roadmap)

The research roadmap (doc 16) assumed a human team: 12–18 months. As an AI build agent I compress this drastically, but I do **not** fake it in one shot. Phases below each end with a working, verifiable increment.

| Phase | Department(s) | What ships | Est. agent sessions* |
|---|---|---|---|
| **P0 — Foundations** | — | App shell, design system, 10-department navigation, theme, Prisma schema v1 (from doc 07), API health, zero-key map smoke test | 1 |
| **P1 — Earth Atlas v1** | Atlas | MapLibre workspace: OSM + GIBS layers, Natural Earth (countries/cities/rivers, bundled public-domain GeoJSON), Nominatim search, Overpass POI queries, measure tools, pins, feature info, layer opacity/order, share view state | 2 |
| **P2 — Auth + My Workspace v1** | Workspace | NextAuth (Google/GitHub in prod), profiles, projects, notes + sticky notes, saved places, tags, autosave — persisted in Supabase Postgres | 1–2 |
| **P3 — Data Library + Catalogue** | Atlas/Research | Dataset register from doc 06 as real browsable catalogue (provider, license, attribution shown in-app), COG/tile layer adding, upload GeoJSON/CSV pipeline | 1–2 |
| **P4 — Earth Intelligence v1** | Intelligence | Chat + whitelisted geo tools (geocode, load layer, measure, identify, catalogue search), citation-enforced answers, conversation history in DB | 1–2 |
| **P5 — Earth Academy v1** | Academy | Curriculum CMS (lessons + quizzes + progress tracking in DB), 6–12 original GIS/geography modules seeded, lesson player with live map exercises | 2 |
| **P6 — Earth Research v1** | Research | Analysis notebooks (reproducible saved parameter chains), client-side analyses (buffer/intersect/stats/NDVI), export results + citations | 2 |
| **P7 — Earth 3D** | 3D | CesiumJS globe, ion terrain + OSM buildings (free), camera sync with 2D view, elevation sampling | 1–2 |
| **P8 — Earth Time Machine v1** | Time Machine | Timeline engine, OpenHistoricalMap + public-domain historical map layers (per doc 06 register), strict typology labels, overlay/compare | 1–2 |
| **P9 — Earth Builder v1** | Builder | Sketch zones on map, buffers/constraint stacks, suitability scoring (MCDA, transparent formulas), mandatory "requires professional engineering review" banners in exports | 1–2 |
| **P10 — Earth Futures v1** | Futures | Real, documented, low-claim models: sea-level/DEM flood demo, drought monitor from public indices, population projections from published datasets — every run shows inputs/assumptions/uncertainty/disclaimer | 2 |
| **P11 — Earth Network v1** | Network | Profiles, public project publishing, challenges board, moderated activity feed, realtime via socket.io mini service | 1–2 |
| **P12 — Production deploy** | All | Vercel + Supabase + real auth + LLM key wired, env audit, security baseline (rate limits, CSP, input validation), honest coverage panel | 1–2 |

\* One "agent build session" = one continuous build block in this environment (roughly 1–3 hours wall time, often several tool iterations). I can run multiple sessions back-to-back in a day.

**Total: ~16–22 sessions to full v1.0.**

---

## 3b. Queue for next sessions (honest backlog — no fabricated "done")

Autonomous queue (no user input needed, in priority order):
1. DEM cross-tile merge in `/api/futures/dem` (windows spanning a whole-degree boundary currently clamp; fetch adjacent tiles and stitch).
2. ~~Earth Academy L2/L3 course expansion~~ DONE 2026-11-21: +4 original courses (2x L2, 2x L3) — 12 courses / 36 lessons / 108 quiz questions seeded to production Supabase, browser-verified.
3. Intelligence production provider wiring behind `AI_PROVIDER` (code path ready to add; needs the OpenRouter key re-paste to actually switch).
4. ~~Network: per-project public detail views~~ DONE 2026-11-21: /api/network/projects/[id] (public-only, aggregate builder-site stats ONLY — geometry/weights/notes private per the Builder UI promise), shelf "Details" button + inline detail panel with sites table + review banner + privacy note; verified in browser (publish -> details -> table; nonexistent id 404s).
5. Workspace: link builder sites into projects (Project.kind='builder' exists).
6. ~~Mobile polish pass~~ DONE 2026-11-21: fixed Academy course-grid title overflow on mobile (shadcn CardHeader is itself a CSS container + grid — CardTitle as grid item needed min-w-0 so the nowrap truncate cannot force the track wide; verified ellipsis), nav scroll affordance fade on overflowing viewports, programmatic audit of all 11 departments at 390px = zero horizontal overflow.

Blocked queue (needs owner items — see EARTH-COMMONS-DEPLOY-CHECKLIST.md §1):
A. Physical Vercel + Supabase deploy → then OAuth providers, NEXTAUTH_URL, admin bootstrap.
B. MapTiler basemaps + Cesium terrain/buildings + OpenWeather tool — auto-upgrade on key re-paste.
C. GeoNames gazetteer — needs the manageAccount web-services click.

---

## 4. Time Estimate — the honest answer

| Milestone | What it includes | Time |
|---|---|---|
| **v0.1 — Working demo (zero keys needed)** | P0 + P1 + demo-auth Workspace + basic Earth Intelligence, running on real OSM/GIBS/Natural Earth data, visible in preview | **1–3 sessions — I can start immediately, today** |
| **v1.0 — Full platform on your keys** | All 10 departments usable, real Supabase DB + auth, AI on real LLM key, deployed to Vercel | **16–22 sessions ≈ 4–8 days of consecutive building once you provide credentials** |
| **PDF-parity + hardening** | Advanced Futures models, georeferencing tool, portfolio verifier, moderation suite, billing-ready Phase 10 items | **+2–4 weeks, staged, tracked** |
| Comparison | The research (doc 16) estimated **12–18 months** for a 1–3 person senior human team. AI-assisted building compresses that ~10x, but not to zero. | — |

Rule: I work in numbered phases with a public coverage tracker. Nothing from the PDF is silently skipped; anything not yet built stays explicitly listed as "not yet built".

---

## 5. What works with ZERO keys (launch today if you say GO)

- OpenStreetMap raster tiles + Overpass API + Nominatim geocoding (keyless, usage-policy compliant, attributed in-app)
- NASA GIBS satellite tile layers (keyless)
- Natural Earth global vector data (public domain, bundled)
- Earth Intelligence chat via the built-in Z.ai SDK in this sandbox (no key needed here)
- Local SQLite via Prisma (demo auth, all persistence works locally)
- All client-side spatial math (Turf) and COG raster reads

So: **even before you give me anything, a real working platform can go up.** Your keys then upgrade DB, auth, AI, basemap quality, 3D terrain and weather.

---

## 6. Database decision — why NOT Turso (already researched, doc 07)

- **Turso** = libSQL (SQLite family) at the edge. Great for caching, but **no PostGIS spatial engine**, so it cannot do real GIS queries (spatial joins, GiST indexes, geometry types). Wrong primary DB for a GIS platform.
- **Decision (verified in research): Supabase Postgres + PostGIS** — free tier (500 MB DB, 50k MAU, auth + storage bundled; verified 2026-11-20), and the whole research schema (doc 07) is written for it.
- **Neon** (neon.com, free Postgres + PostGIS) = backup option if Supabase ever fails us.
- Turso/Upstash can come later as an edge cache if we need one.

---

## 7. Student coverage promise ("they never need to leave")

| What students use today | Replaced by (in EARTH COMMONS) | Phase |
|---|---|---|
| Google Maps / Google Earth | Earth Atlas + Earth 3D | P1, P7 |
| ChatGPT for geography questions | Earth Intelligence (tool-grounded, cited answers) | P4 |
| Random YouTube GIS tutorials | Earth Academy (structured courses + live map exercises + progress) | P5 |
| Notion / Google Docs notes | My Workspace (notes, stickies, saved places, all linked to map objects) | P2 |
| Scattered dataset hunting | Data Library (curated, licensed, attributed catalogue) | P3 |
| Excel statistics on country data | Earth Research notebooks + export | P6 |
| Wikipedia history of borders | Earth Time Machine (typed, sourced historical layers) | P8 |
| Guessing about city planning | Earth Builder (with honest professional-review banners) | P9 |
| Curiosity about the future | Earth Futures (real models, uncertainty shown) | P10 |
| LinkedIn/Discord communities | Earth Network (professional, moderated) | P11 |

Honest limits (stated in-app): heavy satellite processing ( Sentinel-2 large scenes, big NDVI time series) and heavy simulation run simplified or queued in v1 — the free serverless compute can't match Google Earth Engine; the catalogue and paths to the raw sources are provided instead. This is documented in the research (doc 09/15).

---

## 8. Security baseline (from doc 10, carried into v1)

- All secrets server-side only (API routes), never in client bundles; `NEXT_PUBLIC_*` only for keys designed to be public (MapTiler, Cesium ion are domain-restricted public keys)
- Rate limiting on all public API routes; input validation with Zod on every route
- NextAuth sessions, HTTP-only cookies; RBAC roles from doc 07 schema
- AI prompt-injection defenses: tool whitelist, output citation checks, no tool call without user-scoped permission (doc 13)
- OWASP ASVS L1 checklist applied before production deploy; no SOC 2 / ISO claims until real audits exist

---

## 9. Definition of done for v1.0

1. All 10 departments reachable and usable from `/`
2. Every map layer shows correct attribution and license
3. Auth + persistence work on Supabase; a user can return and find their workspace intact
4. Earth Intelligence answers only via tools, with citations, on a real LLM key
5. Deployed on Vercel from the GitHub repo; preview URL shared
6. Zero fabricated data anywhere; coverage panel states exactly what is real, what is simplified, what is not yet built
7. Browser-verified end-to-end: every core flow clicked and confirmed working

---

*Prepared as the master execution plan. Companion file: `EARTH-COMMONS-ACCESS-CHECKLIST.md` — the fill-in list of everything I need from you.*
