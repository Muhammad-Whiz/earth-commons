# EARTH COMMONS — Executive Overview

**Tagline:** Geography for Humanity.
**Document type:** Master research, product definition and technical readiness package (Phase 0 deliverable)
**Version:** 1.0 | **Date of research access:** 2026-11-20 | **Status:** Research complete — awaiting architecture review

---

## 1. What EARTH COMMONS Is

EARTH COMMONS is a proposed global, cloud-hosted, browser-based geographical intelligence platform. It integrates, in one coherent environment:

- a worldwide **2D/3D atlas** (Earth Atlas),
- a **historical geography research environment** (Earth Time Machine),
- professional **3D Earth visualization** (Earth 3D),
- scientifically defensible **simulation and scenario modelling** (Earth Futures),
- a structured **GIS and geography curriculum** (Earth Academy),
- a **reproducible research workspace** (Earth Research),
- a **planning and design environment** (Earth Builder),
- an **AI assistant that operates authorized GIS tools** (Earth Intelligence),
- a persistent **personal workspace** (My Workspace), and
- a **collaboration and professional discovery network** (Earth Network).

It is **proprietary commercial software** that integrates open-source libraries and open datasets while respecting their individual licences. No affiliation with, or endorsement by, the United Nations or any institution is claimed anywhere in this package.

## 2. The Market Gap (evidence-based summary)

The GIS ecosystem is mature but fragmented. Detailed findings in `03_COMPETITOR_ANALYSIS.md`:

| Fragmentation problem | Evidence |
|---|---|
| Professional depth and ease of learning are separated | QGIS/ArcGIS Pro are powerful but steep; Google Earth is easy but analytical shallow |
| Historical geography is scattered | David Rumsey, OldMapsOnline, national archives, and academic boundary datasets (e.g. CShapes) live in disconnected silos with heterogeneous licences |
| Earth observation portals are data-rich but workflow-poor | Copernicus Data Space Ecosystem, NASA Earthdata and USGS expose free data via APIs but leave processing, reporting and teaching workflows to the user |
| Modelling tools require local installation and scripting | GRASS, SAGA, Whitebox, R/Python stacks are desktop/CLI; no mainstream cloud platform packages susceptibility/flood workflows with provenance and uncertainty built in |
| AI in GIS is text-first, not tool-first | Current assistants answer questions; few operate audited GIS tools against real data with citations |
| Education is decoupled from live data | GIS courses typically use downloaded sample data, not the live planetary catalogue |

EARTH COMMONS does not claim any single feature is unique without competitors. Its strategy is **integration with scientific provenance**: connect discovery, visualization, analysis, modelling, education, reporting and collaboration around one data catalogue with transparent licences, uncertainty and citation.

## 3. Recommended Strategy at a Glance

| Decision | Recommendation | Basis |
|---|---|---|
| 2D map engine | **MapLibre GL JS v5+** (BSD-3-Clause) | Verified: v5.0 (January 2025) introduced globe projection; vendor-neutral; no per-load cost |
| 3D globe engine | **CesiumJS** (Apache-2.0) | Verified: "free for both commercial and non-commercial use"; avoid Cesium ion hosted assets at scale unless budgeted |
| Vector/raster processing | **GDAL (MIT) + GeoPandas + Rasterio** | Verified licences; industry standard |
| Scientific terrain/hydrology | **GRASS GIS (GPL, subprocess)** + own implementations; **Whitebox Open Core free tier evaluated separately** | Whitebox moved to an open-core/Pro commercial model (verified 2026-11-20); GRASS runs as separate process — legal review flag |
| Spatial database | **PostgreSQL + PostGIS** — start on **Supabase**, migration path to self-managed | Supabase free tier verified (500 MB DB / 5 GB egress / 50,000 MAU / 2 active projects); Pro from $25/mo; PostGIS FAQ confirms server-side GPL use does not force our app GPL |
| Large files / imagery | **Object storage + CDN** (S3/R2 class) — never inside Postgres | Standard architecture |
| Tiles | Self-generated **vector tiles + PMTiles/COG**, own tile pipeline | Avoids public tile server policy violations (OSM tile policy verified: bulk downloads forbidden) |
| AI layer | Provider-agnostic router; tool-calling with allow-listed GIS tools; optional user-supplied keys; open-weight self-host option (Ollama/Qwen/DeepSeek/llama.cpp) | Cost control + privacy; no assumption of free inference |
| Backend | **FastAPI (Python)** workers + Next.js/React front end | Matches geospatial Python ecosystem |

## 4. Critical Licence Findings (verified 2026-11-20)

1. **GADM** boundaries: "freely available for academic use and other non-commercial use. Redistribution or commercial use is not allowed without prior permission" (gadm.org). → **Cannot be used in a commercial SaaS without written permission.** Alternatives: Natural Earth (public domain), OSM (ODbL), Overture (per-theme), UN SALB.
2. **OpenStreetMap data**: ODbL share-alike applies to **data**; the public **tile servers are not** for bulk/production use (OSMF Tile Usage Policy). → self-host tiles or use generated PMTiles.
3. **OpenDroneMap**: AGPL-3.0 — network copyleft. → Do **not** fork/embed in our proprietary service; run as an isolated external service or avoid.
4. **WhiteboxTools**: now distributed as free **Open Core** (700+ tools via Python/R/QGIS plugin) plus paid **Pro** tiers for bundles/enterprise workflows. → verify per-tool licence before shipping commercially; budget for Pro licence where needed.
5. **Sentinel/Copernicus data**: free and open including commercial use, attribution required. **ERA5/CDS**: Copernicus Products licence — free, worldwide, royalty-free, perpetual; transition to CC-BY announced for 2025-07-02.
6. **Landsat (USGS)**: free, public domain. **ESA WorldCover**: CC-BY 4.0. **Global Forest Watch**: CC-BY 4.0. **WorldPop**: CC-BY 4.0. **Microsoft Building Footprints / Overture buildings**: ODbL.
7. **Google Earth Engine**: free for noncommercial (research/education/nonprofit); commercial use requires a commercial registration via Google Cloud. → Use for internal prototyping only; never as the commercial backbone.

## 5. GO / NO-GO Assessment

**Recommendation: GO — WITH CONDITIONS** (full rationale in `19_IMPLEMENTATION_READINESS.md`).

The product is technically feasible with a phased build. Conditions that must be satisfied before coding:

1. Written legal review of the licence register (esp. GRASS subprocess pattern, ODbL share-alike boundaries, Whitebox tier terms).
2. GADM replacement confirmed for all commercial-facing boundary layers.
3. Stage-1 infrastructure (≤ ~$50/month) and Stage-2 budget (≈ $400–900/month) approved.
4. Data-provider-agnostic connector design locked (no provider hardcoded).
5. Scientific-claims policy (every model output labelled with method, version, uncertainty; never presented as prediction) written into the PRD as acceptance criteria.

## 6. What Was Produced

| Deliverable | File |
|---|---|
| Product requirements | `01_PRODUCT_REQUIREMENTS.md` |
| 200+ feature proposals (25 categories) | `02_FEATURE_INVENTORY.md` |
| 23-project investigation + competitor matrix | `03_COMPETITOR_ANALYSIS.md` |
| Global coverage matrix | `04_GLOBAL_COVERAGE.md` |
| Curriculum matrix | `05_GEOGRAPHY_GIS_CURRICULUM.md` |
| Dataset/API register | `06_DATASETS_AND_APIS.md` |
| Database architecture + schema | `07_DATABASE_ARCHITECTURE.md` |
| System architecture | `08_SYSTEM_ARCHITECTURE.md` |
| Cloud infrastructure scenarios | `09_CLOUD_INFRASTRUCTURE.md` |
| Security + threat model | `10_SECURITY_AND_THREAT_MODEL.md` |
| Licence/compliance register | `11_LICENSING_AND_COMPLIANCE.md` |
| UI/UX + brand system | `12_UI_UX_SPECIFICATION.md` |
| AI architecture | `13_AI_ARCHITECTURE.md` |
| Performance and testing plan | `14_PERFORMANCE_AND_TESTING.md` |
| Cost and scaling plan | `15_COST_AND_SCALING_PLAN.md` |
| Development roadmap | `16_DEVELOPMENT_ROADMAP.md` |
| Risk register | `17_RISK_REGISTER.md` |
| Open decisions | `18_OPEN_DECISIONS.md` |
| Implementation readiness | `19_IMPLEMENTATION_READINESS.md` |
| End-to-end user workflows | `20_USER_WORKFLOWS.md` |
| Future of GIS 2027–2045 | `21_FUTURE_OF_GIS.md` |
| Diagrams | `diagrams/` |
| Final PDF report | `../EARTH_COMMONS_FUTURE_OF_GIS_RESEARCH_REPORT.pdf` |

## 7. Verification Discipline

Every externally-facing claim in this package is either (a) verified against an official source on 2026-11-20 (search log in `research_json/`), (b) marked **approximate** where numbers vary by region/time, or (c) marked **UNVERIFIED** and scheduled for confirmation before implementation. No pricing, quota, licence or API endpoint has been invented.
