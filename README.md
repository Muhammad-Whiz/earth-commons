# EARTH COMMONS

**Geography for Humanity** — a web GIS platform where students and professionals can explore,
analyze, learn, build and share without leaving the app. Ten departments, all live on real,
attributed data — never fake demos.

![status](https://img.shields.io/badge/build-v1.0_feature_complete-green) [![repo](https://img.shields.io/badge/repo-private-blue)](https://github.com/Muhammad-Whiz/earth-commons)

## Departments (all shipped, all browser-verified)

| Department | What it does | Data (keyless unless noted) |
|---|---|---|
| **Earth Atlas** | 2D world atlas: basemaps, overlays, search, identify, measure | OSM tiles, NASA GIBS, MapTiler (key), Natural Earth (bundled) |
| **My Workspace** | Accounts, notes, sticky notes, saved places, projects, autosave | NextAuth v4 + Prisma |
| **Earth Intelligence** | AI geo assistant — answers only via 7 whitelisted read-only tools, citation-enforced | z-ai SDK (sandbox); OpenRouter/Gemini/Groq chain in production |
| **Earth Academy** | 8 original courses, 24 lessons, 72 quiz questions, server-side grading, progress | own content |
| **Earth Research** | Reproducible analysis notebooks (distance, buffer area, country profile) + Data Library catalogue (43 providers / 30 datasets / 9 live) | Turf.js, Nominatim, Natural Earth |
| **Earth 3D** | CesiumJS globe on keyless OSM imagery; terrain auto-upgrades when the ion token is set | CesiumJS |
| **Earth Time Machine** | Daily satellite imagery time engine (MODIS 2002→, VIIRS 2015→), compare, strict typology labels, MapWarper scan overlays | NASA GIBS, MapWarper |
| **Earth Builder** | Sketch site polygons, influence buffers, fully transparent MCDA scoring; exports carry a mandatory professional-review banner | Turf.js, Natural Earth |
| **Earth Futures** | Three documented low-claim screening models: sea-level exposure (real Copernicus DEM GLO-30), precipitation anomaly (ERA5-Land), population extrapolation (World Bank) — every run shows inputs, method, assumptions, uncertainty | Copernicus DEM on AWS, Open-Meteo, World Bank API |
| **Earth Network** | Community: activity feed, public project shelf, challenges board, rules | NextAuth + Prisma, 30 s polling (socket.io mini-service ships with production) |

The **Build Status** view is the honest coverage panel — it states exactly what is real, what is
simplified, and what is not yet built. Nothing is faked.

## Architecture

- **Next.js 16** (App Router) + TypeScript + Tailwind 4 + shadcn/ui (New York) — single-route SPA
  shell (`src/app/page.tsx`), state-based navigation between departments
- **API routes only** (`src/app/api/*`) — no server actions; Zod validation + rate limits on all
  of them; secrets never leave the server
- **Prisma ORM**: Supabase Postgres 17 + PostGIS 3.3.7 in production; portable SQLite in the build
  sandbox (`scripts/prisma-sqlite.mjs` switches, same schema semantics)
- **MapLibre GL JS** for 2D, **CesiumJS** for 3D, **Turf.js** for client-side geodesic math,
  **geotiff.js** for COG raster reads
- **NextAuth v4** (credentials in sandbox; OAuth + magic links in production)
- **Security baseline**: CSP + security headers, AI tool whitelist, input validation,
  user-scoped queries, honest limitation labels everywhere

## Run locally

```bash
bun install
cp .env.example .env.local   # if provided; see EARTH-COMMONS-DEPLOY-CHECKLIST.md §2
bunx prisma db push --schema prisma/schema.sqlite.prisma
node scripts/seed-catalogue.mjs && node scripts/seed-academy.mjs && node scripts/seed-network.mjs
bun run dev                  # http://localhost:3000
```

Even with **zero keys** the platform works: OSM raster + Nominatim + NASA GIBS + Natural Earth +
Copernicus DEM (AWS) + Open-Meteo + World Bank are all keyless. Keys only upgrade basemap
quality, terrain, weather and the production LLM.

## Deploy

See **EARTH-COMMONS-DEPLOY-CHECKLIST.md** — exact env-var names, the deploy sequence, security
baseline status and the two items still needed from the owner (Supabase DB access + Vercel token).

## Honesty rules (project ground rules)

1. 100% real data and real computation — anything unverifiable is labeled UNVERIFIED, in-app.
2. Free-first: everything runs on free tiers and keyless open data at launch ($0/month).
3. Historical maps strictly typed (original scan vs reconstruction); AI acts only through
   whitelisted read-only tools with enforced citations.
4. Earth Builder / Earth Futures outputs always carry professional-review disclaimers.
5. No UN affiliation, SOC 2 or ISO claims until real. Attribution travels with every export.

## License & attribution

Proprietary software. Third-party data and services are attributed in-app and in every export:
© OpenStreetMap contributors (ODbL) · NASA EOSDIS GIBS · MapTiler · Natural Earth (public
domain) · Copernicus DEM (ESA/DLR) · ERA5-Land via Open-Meteo (CC BY 4.0) · World Bank Open Data
(CC BY 4.0).
