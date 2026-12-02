# EARTH COMMONS — Product Requirements Document (PRD)

Version 1.0 | 2026-11-20 | Phase 0 (no implementation)

---

## 1. Product Vision

EARTH COMMONS is a global geographical intelligence platform: **one integrated, browser-based environment** where a school student, a university researcher, a government analyst and a professional GIS consultant can all work — at different depths — on the same Earth. It combines the roles that today require 5–10 disconnected products: web atlas, desktop GIS, Earth-observation portal, historical map archive, modelling environment, learning platform, research workspace and collaboration network.

**Quality ambition:** enterprise-grade, scientifically defensible, globally useful. "UN-grade" describes our quality aspiration only; no affiliation or endorsement is claimed or implied.

## 2. Users and Jobs-to-be-Done

| Segment | Primary jobs | Success measure |
|---|---|---|
| School students (13–18) | Explore a place, complete map-based assignments, understand geography concepts | First useful map in < 60 s; guided lessons completed |
| University students / GIS students | Learn GIS practically; build verifiable portfolios; run real analyses on real data | Portfolio projects published with citations |
| Teachers / lecturers | Prepare lessons, dashboards and datasets; track student progress | Lesson creation time < 30 min |
| GIS analysts / cartographers / remote-sensing specialists | Ingest data, style maps, run spatial analysis, export print-quality outputs | Replaces 2+ desktop tools for common tasks |
| Scientists (climate, hydrology, environment) | Reproducible workflows, provenance, uncertainty, publication-ready exports | Analysis re-runs bit-identical |
| Planners / engineers (early design) | Site suitability, exposure screening, scenario comparison | Screening-grade outputs with explicit "requires professional review" boundaries |
| Governments / NGOs / humanitarian teams | Coordinated mapping, validated contributions, shared situational maps | Interoperable with OSM/HOT ecosystems |
| Businesses / researchers | Location intelligence, reports, AI-assisted queries | Grounded answers with citations |

## 3. Product Principles

1. **Science first.** Every layer and model carries source, method, date, licence, resolution and uncertainty. Observations, reconstructions, modelled estimates and hypothetical scenarios are visually and metadata-separated.
2. **Provenance everywhere.** A result without citations is not shipped.
3. **Provider independence.** No map/API provider is hardcoded; connectors are swappable.
4. **Progressive complexity.** The same map workspace serves a beginner (presets) and a professional (full control) without mode fragmentation.
5. **Honest limits.** No fabricated coverage; data gaps are displayed, not hidden. No deceptive "unlimited free compute" promises.
6. **Security from day one.** OWASP-aligned controls, tenant isolation, audit logging.
7. **Proprietary core, open integration.** Our code stays proprietary; third-party licences are respected individually.

## 4. Scope — Departments

### A. Earth Atlas (see §4.A feature list in `02_FEATURE_INVENTORY.md`)
Interactive 2D map + 3D globe; global search (country, city, coordinates, address, feature); layer manager with transparency/styling; satellite imagery; terrain/topo/elevation; hydrography; settlements; transport; boundaries; land cover; climate; geology; hazards; user uploads; map comparison (swipe/lens); measurement (distance/area); coordinate conversion; spatial selection/filtering; export and print layouts (PDF/SVG/PNG with scale bar, legend, north arrow, attribution).

**Architecture requirement:** streaming-first. Raster via COG + dynamic tile server (TiTiler-class); vector via generated vector tiles (PMTiles/MBTiles); large static layers pre-generated; user layers tiled on ingest. Nothing loads a global raw file into the browser.

### B. Earth Time Machine
Timeline navigation (continuous and step epochs); date-based layer switching; side-by-side and overlay comparison with opacity; catalogue of historical items with mandatory metadata (date/range, source, author, method, coverage, licence, uncertainty); animation of change (urban growth, coastline, boundaries) where data exists; explicit typology enforced by the data model: **original historical map / digitized record / scientific reconstruction / modelled estimate / modern observation**. No fabricated continuous annual coverage; gaps rendered as gaps.

Candidate sources to integrate (licence checked individually): David Rumsey Map Collection (terms vary per item — verify), Library of Congress maps (many PD/no known restrictions), OldMapsOnline (aggregator/index), national archives, academic boundary datasets (e.g. CShapes 2.0 for post-WWII state borders — academic licence, verify), paleogeography plate reconstructions (e.g. GPlates/PALEOMAP-derived data — verify terms per dataset).

### C. Earth 3D
CesiumJS-based globe with terrain (self-hosted quantized-mesh or 3D tiles; e.g. from open DEMs), OSM/Overture buildings (fill-extrusion in 2D; 3D Tiles where datasets permit), time-dynamic layers, 3D measurement, scene saving. Cost rule: CesiumJS is Apache-2.0 (verified); Cesium ion hosted assets are a paid service — self-hosted terrain pipeline is the default plan.

### D. Earth Futures
Scenario-based modelling (baseline / optimistic / adverse / custom) for: flood susceptibility, landslide susceptibility, drought indices, climate scenario summaries (CMIP6-derived), urban expansion, population projections, groundwater change, agricultural productivity, forest loss/restoration, desertification, coastal erosion, wildfire risk, accessibility, land-use change. Stack: Python services (NumPy/SciPy/GeoPandas/Rasterio/GDAL, scikit-learn/PyTorch where justified), GRASS via subprocess for validated algorithms. Every run stores: inputs, parameters, model version, code commit, assumptions, uncertainty, validation metrics, limitations. Outputs are labelled **model outputs**, never predictions of events.

### E. Earth Academy
Curriculum mapped to established frameworks (e.g. GIS&T Body of Knowledge concepts — referenced, not copied). 25+ subject areas from physical/human geography foundations to spatial ML. Levels: foundation / intermediate / advanced. Each module: objectives, prerequisites, hands-on exercises on live platform data, datasets, assessment rubric, references (open textbooks such as Geocomputation with Open Source Software; Geographic Data Science with Python; open university materials where licensed). Portfolios: completed exercises become verifiable, timestamped, shareable project pages with method + data + citations.

### F. Earth Research
Projects; dataset discovery (unified catalogue); upload with metadata forms; analysis workspaces (map + notebook-style steps); notes; citations (export BibTeX/CSL); reproducible workflows (parameters + environment versions stored); version history; collaboration (org projects, roles); report builder → PDF/PNG exports with automatic attribution appendices.

### G. Earth Builder
Planning design studio: sketch scenarios (settlement, road, solar/wind farm, forest restoration) over real terrain; screening analytics: slope, accessibility, population within catchments, water availability (screening-grade), flood exposure overlay, land-use conflict, environmental exposure; alternatives comparison table. Hard-coded guardrails: outputs labelled "screening only — not an engineering, regulatory or environmental-approval instrument."

### H. Earth Intelligence
AI assistant with **tool execution**: search catalogue (metadata only), fetch layer statistics, run approved calculations (zonal stats, area, distance, NDVI on user-selected rasters), generate spatial SQL drafts (user-executed), draft Python snippets (sandboxed, user-approved), explain model outputs with citations. Architecture in `13_AI_ARCHITECTURE.md`. Rules: no arbitrary code execution, no data mutation/deletion/publishing without explicit authorization; grounded citations; rate limits and cost controls; user-provided keys optional; self-host open-weight option (Ollama + Qwen/DeepSeek/Llama) documented.

### I. My Workspace
Notes (rich text, tables, equations via KaTeX-class rendering, images), floating sticky-note panel available in every department (pin, minimize, move, reopen), folders/tags, autosave, full-text search, links to projects/datasets/map locations/research; reminders; personal tasks. Recommendation engine suggests only from the user's own saved content and activity history (no invented history).

### J. Earth Network
Profiles (student/researcher/professional), public portfolio pages, published maps and reports, collaboration requests, research challenges (e.g. humanitarian mapping campaigns aligned with HOT-style workflows), dataset contributions with licence declarations. Anti-low-quality design: portfolios are backed by actual platform work; skills are demonstrated via completed, reviewable projects.

## 5. Non-Functional Requirements

| Area | Requirement |
|---|---|
| Availability | ≥ 99.5% monthly at Stage 2 (early commercial) |
| Latency | Interactive map tile p95 < 300 ms (cached); API p95 < 400 ms; search p95 < 500 ms |
| Scale design point | 100k registered users; 10k concurrent sessions; burst tile traffic via CDN |
| Browsers | Evergreen Chrome/Edge/Firefox/Safari; iOS/Android tablets & phones |
| Accessibility | WCAG 2.1 AA target; keyboard map navigation; reduced-motion mode |
| Data residency | Configurable region selection roadmap for institutional customers |
| i18n | UI strings externalized from day one; EN first, RTL-ready layout |
| Observability | Structured logs, metrics, traces; error tracking |
| Backups | Daily DB snapshots + PITR (Stage 2+); RPO ≤ 1 h, RTO ≤ 4 h |
| Sustainability | Per-user compute quotas; free tier backed by honest limits |

## 6. Global Coverage Commitment

The platform covers the entire planet: 193 UN member states + 2 observer states + dependencies/territories/SARs + disputed regions + polar regions. Geographic entity model distinguishes sovereign state / UN observer state / territory / dependency / administrative region / disputed territory / historical entity / geographic feature / marine region. Disputed boundaries are never presented as universally agreed: alternative representations, source attribution and status descriptions are first-class data (entity model in `07_DATABASE_ARCHITECTURE.md`).

Coverage matrix per theme (boundaries, population, elevation, hydrography, climate, land cover, geology, hazards, transport, imagery, historical) with resolution/dates/licence/gaps: `04_GLOBAL_COVERAGE.md`.

## 7. Commercial Model (summary; detail in `15_COST_AND_SCALING_PLAN.md`)

| Tier | Target | Honest limits |
|---|---|---|
| Free Explorer | Students, curious public | Fair-use quotas: storage, monthly analysis compute, export caps |
| Free Classroom | Verified teachers | Class project quotas |
| Scholar (paid) | Researchers | Higher quotas, reproducibility features |
| Professional (paid) | GIS professionals | Full analysis, larger uploads, print exports |
| Institutional (paid) | Universities, NGOs, government | Org admin, SSO roadmap, audit, support |
| Enterprise (contract) | Large orgs | Private deployment options, data agreements |

No unlimited free compute. AI inference and heavy geoprocessing are metered with transparent dashboards.

## 8. Acceptance Criteria for Phase 1 (foundation)

1. Auth + org/RBAC + audit log operational; MFA available.
2. PostGIS schema deployed with core entities and RLS; migration tooling.
3. Provider-independent connector framework with 3 reference connectors (Natural Earth, OSM-derived, Sentinel-2 STAC).
4. MapLibre workspace renders global basemap + 3 connectors; layer manager; measurement; coordinate tools.
5. Upload pipeline validates and tiles GeoJSON/Shapefile/GeoTIFF with licence capture.
6. Security baseline: CSP, rate limiting, input validation, secret management, dependency scanning.
7. Design system shipped (tokens, components, map UI kit); dark/light themes.
8. Lighthouse perf ≥ 85 on atlas route (desktop), a11y ≥ 90.
