# EARTH COMMONS — Implementation Readiness Assessment

Version 1.0 | 2026-11-20

## Readiness Scorecard

| Dimension | Status | Evidence |
|---|---|---|
| Product definition | READY | PRD with users, departments, NFRs, acceptance criteria (01) |
| Market & competitors | READY | 23-project investigation + commercial matrix (03) |
| Feature scope | READY | 255 proposals, classified, prioritized top 25 (02) |
| Data strategy | READY | 40-entry dataset/API register + connector design (06) |
| Coverage honesty | READY | coverage matrix + gap-display rule (04) |
| Architecture | READY | modular monolith + workers; diagrams (08) |
| Database | READY | Supabase→self-managed path; schema; ERD (07) |
| Infrastructure | READY | 3 costed stages + migration triggers (09) |
| Security | READY | controls + STRIDE + AI-specific threats (10) |
| Licensing | CONDITIONAL | register complete; **external legal review pending** (11) |
| UI/UX & brand | READY | tokens, shell, wireframes, brand strategy (12) |
| AI | READY | tool-layer architecture, cost controls, eval plan (13) |
| Performance | READY | budgets + test plan (measure at Phase-1 exit) (14) |
| Costs | READY | Stage 1 ≈ $25–60/mo; Stage 2 ≈ $700–2,100/mo incl. ops (15) |
| Roadmap | READY | 10 phases, gates, dependencies (16) |
| Risks | READY | 20 risks scored; top risks are discipline risks (17) |
| Open decisions | ACTION REQUIRED | 10 decisions + 14 research gaps with owners (18) |

## FINAL ASSESSMENT — GO WITH CONDITIONS

**Feasible?** Yes. Every required capability maps to verified, licence-compatible technology; the differentiators are integration, provenance and pedagogy — buildable by a small senior team with discipline.

**Strongest initial architecture:** Next.js BFF + FastAPI core + Redis queue + containerized GIS workers (GDAL/Rasterio/GeoPandas + GRASS subprocess) + PostGIS + object storage/CDN + MapLibre/CesiumJS front end + provider-agnostic connectors.

**Start database:** Supabase (Postgres+PostGIS) behind an abstraction layer; migration triggers defined.

**First APIs to integrate:** Natural Earth (seed layers) → Overture/OSM-derived (boundaries/buildings/places) → CDSE STAC (imagery) → NASA CMR/GIBS → USGS hazards → WorldPop → CDS/ERA5.

**Map engines:** MapLibre GL JS v5+ (2D/globe) + CesiumJS (3D); OpenLayers as fallback for OGC-heavy needs.

**Biggest infrastructure costs:** tile/imagery delivery at scale, worker compute, AI serving, storage growth — all metered and cache-fronted.

**Biggest technical risks:** free-tier cost abuse, global map performance, AI grounding integrity — mitigated by quotas, budgets, PMTiles-first design and the citation checker.

**Build first (Phase 1–2):** foundation + Atlas with 3 connectors, upload pipeline, country pages.

**Wait (E-class):** paleogeography, growth simulations, gridded population projections, hosted notebooks at scale, marketplace, native apps.

**Genuine differentiation:** integrated atlas+history+EO+models+education under one provenance graph; tool-using AI with citations; honest gap display; student-to-scientist continuity; verifiable portfolios.

**Must resolve before coding:** D1–D3 (legal memo, boundary spine, basemap strategy), U1–U4 licence texts, budget sign-off (15), and the science-claims policy acceptance criteria.

**Sign-off checklist:**
- [ ] Architecture review meeting held
- [ ] Legal memo (GPL subprocess + ODbL) received
- [ ] Stage-1 budget approved
- [ ] Decision log D1–D10 assigned with owners/dates
- [ ] Science-claims policy accepted into PRD
