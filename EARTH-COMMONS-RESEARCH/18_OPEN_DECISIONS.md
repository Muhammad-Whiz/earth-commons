# EARTH COMMONS — Unresolved Decisions & Research Gaps

Version 1.0 | 2026-11-20 | Each item: decision needed → options → recommendation → owner → deadline.

## Decisions Pending (must close before/at coding start)

| # | Decision | Options | Recommendation |
|---|---|---|---|
| D1 | GPL subprocess legal posture | (a) written counsel memo; (b) avoid GPL tools in prod; (c) accept common practice documented | (a)+(c): counsel memo documenting server-side execution; GRASS isolated in containers; AGPL never embedded |
| D2 | Boundary dataset spine | OSM-derived (ODbL) vs geoBoundaries (verify) vs UN SALB (verify) vs licensed set | dual-source: Natural Earth overview (PD) + OSM-derived detail (ODbL); verify geoBoundaries licence as alternative; GADM excluded |
| D3 | Commercial basemap strategy | none / MapTiler-class premium tier / BYO provider keys | ship open stack first; add premium basemap add-on when paying users ask |
| D4 | Historical maps pipeline scope for Phase 3 | PD-only launch (LoC + national PD) vs licence-negotiated Rumsey inclusion | PD-only launch; negotiate later |
| D5 | AI provider contract set | multi-vendor gateway vs single vendor + self-host | multi-vendor gateway w/ BYO keys; self-host guide for enterprise |
| D6 | Supabase commit horizon | commit to Phase 5 vs early abstraction only | abstraction-only commit; revisit at trigger metrics (09) |
| D7 | Whitebox adoption | Open Core eval now vs GRASS-only | GRASS-only for Phase 1–7; Whitebox Pro evaluation only if hydrology quality gap is measured |
| D8 | Kepler.gl embed | integrate vs build own explore view | decide in Phase 2 with UX spike; lean own-view to avoid second render stack |
| D9 | Earth Network moderation model | teacher-mediated only vs full open | teacher-mediated defaults; open with verification later |
| D10 | Pricing exact numbers | set final tiers | per 15 skeleton; A/B after pilot |

## Research Gaps (UNVERIFIED — must be closed before dependent phases)

| # | Gap | Blocks | Action |
|---|---|---|---|
| U1 | Exact current CDSE quota numbers per API | Phase 2 EO browser | read Quotas & Limitations doc at build time |
| U2 | geoBoundaries / SALB / WDPA exact licence texts | boundary + protected-area layers | fetch licence pages, file in register |
| U3 | Rumsey/LoC per-item licence metadata machine-readability | Time Machine | sample 50 items; design per-item gate |
| U4 | WorldClim/CHELSA/SoilGrids/ HydroSHEDS licence text versions | climate/soil/hydro modules | verify per dataset before ingestion |
| U5 | GEM hazard maps, EM-DAT, GVP redistribution terms | hazard modules | direct permission queries |
| U6 | CMIP6 scenario data licensing per model | Futures climate runs | ESGF per-model check |
| U7 | Current Kaggle API rate limits + per-dataset licence spread | teaching index | API docs + sample audit |
| U8 | GRASS GPL version exactness (v2+/v3 mix) | legal memo | repo license audit |
| U9 | Whitebox Open Core exact per-tool licence text | optional adoption | vendor confirmation email |
| U10 | MapLibre v5+ globe + Cesium interop constraints (2D⇄3D sync UX) | Earth 3D | UX spike Phase 1–2 |
| U11 | Copernicus DEM licence text (attribution format) | DEM pipeline | verify before Phase 2 ingestion |
| U12 | Supabase PITR pricing at our scale | Stage-2 budget | quote at Stage 2 start |
| U13 | Institutional SSO market requirement depth (SAML vs OIDC share) | Phase 10 | sales discovery interviews |
| U14 | Open-weight model function-calling reliability at target scale (Qwen/DeepSeek/Llama tool-use benchmarks) | self-host AI path | benchmark in Phase 6 spike |

## Deliberately Out of Scope (documented so nobody "rediscovers" them)
Real-time collaboration editing (Google-Docs-style) · marketplace payouts · mobile native apps (PWA first) · on-prem deployments (hosted private tenancy instead) · blockchain-verified credentials (hash-chained evidence is enough).
