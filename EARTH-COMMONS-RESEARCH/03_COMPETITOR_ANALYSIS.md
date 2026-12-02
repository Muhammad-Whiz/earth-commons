# EARTH COMMONS — Competitor & Ecosystem Analysis (23-Project Investigation)

Version 1.0 | 2026-11-20 | Method: official websites, documentation, public repository metadata and READMEs, prior technical knowledge; licence facts verified via targeted web search (log: `research_json/`). **Repository inspection depth note:** this Phase-0 study did not clone and file-by-file audit every repository; it documents architecture from official documentation and repo structure where published. Any claim not directly confirmed is marked *verify*.

---

## Part 1 — Project-by-Project Investigation

### 1. QGIS
- **Website:** https://qgis.org/ | **Repo:** https://github.com/qgis/QGIS
- **What it is:** The leading open-source desktop GIS; full analysis, cartography, layouts, 3D view, plugin ecosystem (several thousand plugins).
- **Stack:** C++/Qt core; Python (PyQGIS) plugin API; processing framework wrapping GRASS/SAGA/OTB/Whitebox.
- **Architecture lessons:** plugin/processing registry pattern (algorithm metadata + providers) is the model for our analysis-service registry; layer-tree + render-caching architecture informs our client layer manager.
- **Licence:** GNU GPL v2-or-later with Qt exception (verified via qgis.org/docs). Commercial *use* is fine; derivative distribution must be GPL.
- **Limits:** desktop-bound; collaboration/reproducibility weak; not multi-user.
- **EC stance:** **learn from**; do not fork. Integrate its ecosystem indirectly (tools it wraps: GRASS/SAGA).

### 2. GRASS GIS
- **Website:** https://grass.osgeo.org/ | **Repo:** https://github.com/OSGeo/grass
- **What it is:** The original scientific GIS (US Army CERL origin). Modular `r.*`/`v.*`/`t.*` command architecture; strong terrain, hydrology (r.watershed), temporal framework, spatial interpolation.
- **Stack:** C core, Python, wxPython UI.
- **Lessons:** module CLI discipline + temporal dataset model (space-time cubes) directly inspire our job-based processing service and Time Machine temporal store.
- **Licence:** GPL (v2+) (verified via osgeo project page *verify exact version at packaging time*).
- **EC stance:** **integrate via subprocess** in isolated worker containers (execution, not linkage). Legal review flag for server-side invocation of GPL tools in a proprietary SaaS (common practice; document rationale).

### 3. SAGA GIS
- **Website:** https://saga-gis.sourceforge.io/ | **Repo:** https://github.com/saga-gis/saga-gis
- **What it is:** Geoscientific toolset; terrain (wetness index, watershed, slope stability), hydrology, climate tools; API library used by QGIS.
- **Stack:** C++; SourceForge-primary distribution.
- **Licence:** GPL v2 (some libraries LGPL) (verified via SourceForge/official FAQ).
- **EC stance:** optional provider for terrain algorithms behind GRASS; same subprocess pattern.

### 4. WhiteboxTools
- **Website:** https://www.whiteboxgeo.com/ | **Repo:** https://github.com/jblindsay/whitebox-tools
- **What it is:** High-performance geospatial analysis library (Rust): LiDAR, hydrology, terrain, stream extraction; 700+ tools; excellent documentation.
- **Licence (verified 2026-11-20):** moved to an **open-core model**: free "Whitebox Open Core" toolset (Python/R/QGIS plugin access, no license key), paid **Pro** tiers for bundles/enterprise workflows and governance. Historic versions were MIT — historic MIT releases can be legally self-hosted, but **feature-fresh commercial use requires the Pro model**.
- **EC stance:** **evaluate** Open Core for internal prototyping; budget Pro licensing if its hydrology/LiDAR pipeline becomes product-critical; otherwise prefer GRASS + in-house implementations.

### 5. Orfeo ToolBox (OTB)
- **Website:** https://www.orfeo-toolbox.org/ | **Repo:** https://github.com/orfeotoolbox/OTB
- **What it is:** CNES remote-sensing image processing: classification, segmentation, pansharpening, radiometric corrections; QGIS-integrated.
- **Licence:** Apache-2.0 since OTB 6.0 (verified on orfeo-toolbox.org FAQ/Download).
- **EC stance:** **adopt-candidate** for satellite image pipelines (permissive licence makes it the safest heavy RS toolkit).

### 6. QField
- **Website:** https://qfield.org/ | **Repo:** https://github.com/opengisch/QField
- **What it is:** Mobile field-data collection for QGIS projects; offline-first; QFieldCloud sync (freemium hosted).
- **Licence:** GPL v2-or-later (verified on qfield.org).
- **Lessons:** offline sync, delta editing, mobile UX patterns for our future field module.
- **EC stance:** **learn from**; do not fork (GPL).

### 7. GeoLibre
- **Website:** https://geolibre.app/ | **Repo:** https://github.com/opengeos/GeoLibre
- **What it is (verified 2026-11-20):** active project by the opengeos team (Qiusheng Wu ecosystem): "a lightweight, cloud-native GIS platform for visualizing, exploring, and analyzing geospatial data. Runs in the web browser, on the desktop..." — recent releases (v1.5.0 → v3.2.0 referenced in search results).
- **Licence:** *verify in repo at integration time* (opengeos projects are typically MIT/Apache but per-project confirmation required).
- **EC stance:** **monitor**; closest philosophical competitor to "browser GIS, easy-first"; study its UX onboarding; not a dependency.

### 8. PostGIS
- **Website:** https://postgis.net/ | **Repo:** https://github.com/postgis/postgis
- **What it is:** The spatial extension for PostgreSQL: geometry/geography types, GiST/SP-GiST indexes, raster, topology, 3D; routing via pgRouting.
- **Licence:** GPLv2 for PostGIS code — **and the official FAQ states that applications using a PostgreSQL/PostGIS server via SQL are not forced to GPL** (verified postgis.net FAQ). Our proprietary app talking SQL is safe.
- **EC stance:** **adopt** (core spatial database; see `07_DATABASE_ARCHITECTURE.md`).

### 9. GeoServer
- **Website:** https://geoserver.org/ | **Repo:** https://github.com/geoserver/geoserver
- **What it is:** Java OGC services hub: WMS/WFS/WCS/WMTS/OGC API, GeoWebCache tile caching, REST config API, security layers.
- **Licence:** GPL v2 (verified geoserver.org).
- **Lessons:** OGC conformance as a product feature (institutional customers ask for WMS/WFS endpoints); layer group security model.
- **EC stance:** **optional Stage-2/3 component** for OGC endpoints over our PostGIS, or use lighter stack (TiTiler/pygeoapi). JVM ops cost is real; decide in Phase 2.

### 10. GDAL
- **Website:** https://gdal.org/ | **Repo:** https://github.com/OSGeo/gdal
- **What it is:** The universal raster/vector translator: 200+ drivers, gdalwarp/ogr2ogr, /vsicurl/ remote access, COG driver, PMTiles support (3.9+ *verify at pin time*).
- **Licence:** MIT/X11-style (verified gdal.org/license).
- **EC stance:** **adopt** — the ingestion backbone.

### 11. MapLibre
- **Website:** https://maplibre.org/ | **Org:** https://github.com/maplibre
- **What it is:** Community fork of Mapbox GL JS v1.13; MapLibre GL JS (web) + Native (Android/iOS); style spec; vector tiles; 3D terrain (raster-DEM); **globe projection in v5.0 (January 2025, verified)**.
- **Licence:** BSD-3-Clause.
- **EC stance:** **adopt** as the 2D/globe-lite engine (no per-load fees; vendor-neutral).

### 12. OpenLayers
- **Website:** https://openlayers.org/ | **Repo:** https://github.com/openlayers/openlayers
- **What it is:** Veteran full-featured web mapping: many projections (proj4js), WMS/WFS/WMTS/COG/vector tiles, editing/measure interactions.
- **Licence:** BSD-2-Clause.
- **EC stance:** **alternative/secondary**; stronger OGC + projection breadth, heavier; keep as fallback if MapLibre gaps appear (e.g., advanced OGC editing).

### 13. GeoNode
- **Website:** https://geonode.org/ | **Repo:** https://github.com/GeoNode/geonode
- **What it is:** Open-source spatial data infrastructure: Django + PostGIS + GeoServer + pycsw; metadata catalogues (ISO 19115), uploads, permissions, maps composition.
- **Licence:** GPL-3.0.
- **Lessons:** metadata-first catalogue UX; per-layer permission matrices; heavy ops burden (multi-service) validates our modular-monolith + worker approach over adopting it whole.
- **EC stance:** **learn from**; build our own catalogue with ISO-19115-inspired metadata.

### 14. OpenDroneMap (ODM)
- **Website:** https://www.opendronemap.org/ | **Repo:** https://github.com/OpenDroneMap/ODM
- **What it is:** Photogrammetry pipeline from drone imagery → orthophotos, DEMs, point clouds, textured models; NodeODM API; WebODM UI (hosted Lightning is paid).
- **Licence:** **AGPL-3.0 (verified on repo)** — network copyleft: embedding ODM-derived code into our hosted service would obligate source disclosure of the combined work.
- **EC stance:** **do not fork/embed**. Offer "bring-your-own ODM/NodeODM endpoint" integration (user-run service) so processing stays in the user's AGPL domain, or purchase commercial arrangement if demand justifies.

### 15. Kepler.gl
- **Website:** https://kepler.gl/ | **Repo:** https://github.com/keplergl/keplergl
- **What it is:** Uber's browser geo-visualization for large CSV/GeoJSON: aggregation layers (hexbin/heat), trips, time playback, filters; embeddable React component on MapLibre.
- **Licence:** MIT (verified repo LICENSE).
- **EC stance:** **integrate-candidate** for the "explore my uploaded tabular data" fast path (embed as an Atlas analysis view), if product direction accepts a second render stack.

### 16. Copernicus Browser (CDSE)
- **Website:** https://browser.dataspace.copernicus.eu/
- **What it is:** ESA/CloudFerro-hosted browser for Sentinel-1/2/3/5P + Contributing Missions; temporal comparison; APIs: OData, STAC, openEO, WMS/WMTS (sentinelhub-compatible).
- **Status:** hosted service (not an open-source app) on free accounts with documented quotas (documentation.dataspace.copernicus.eu — "Quotas and Limitations"; openEO credit/transfer limits). Data: free & open incl. commercial use, attribution required (verified dataspace.copernicus.eu).
- **EC stance:** **adopt via connector** (STAC/OData) — our imagery backbone; never scrape the portal UI.

### 17. Google Earth Engine
- **Website:** https://earthengine.google.com/
- **What it is:** Petabyte-scale catalog (Landsat/Sentinel/MODIS), JS/Python APIs, server-side computation; Code Editor.
- **Licence (verified 2026-11-20):** **free for noncommercial** (research/education/nonprofit); **commercial use requires a commercial registration** (developers.google.com "Noncommercial tiers", "Transition to commercial projects"). Imagery/results subject to Google terms; bulk dataset redistribution not allowed.
- **EC stance:** **optional user-supplied research path only**; never the commercial backbone. Results derived in GEE used in EC must comply with Google ToS.

### 18. OpenStreetMap
- **Website:** https://www.openstreetmap.org/ | **Org:** https://github.com/openstreetmap
- **What it is:** Community-maintained global vector database; APIs (main API, Overpass), planet/region extracts, Nominatim geocoder.
- **Licence (verified):** data **ODbL 1.0** (share-alike + attribution "© OpenStreetMap contributors"); **public tile servers are NOT for bulk/production use** (OSMF Tile Usage Policy: heavy-use forbidden; Nominatim public instance ≤ 1 req/s).
- **EC stance:** **adopt data** (via extracts/Overture-derived sources) + **self-host** Nominatim/Overpass or use commercial providers at scale; never depend on OSMF tiles.

### 19. HOT (Humanitarian OpenStreetMap Team)
- **Website:** https://www.hotosm.org/ | **Tasking Manager:** https://tasks.hotosm.org/ | **Org:** https://github.com/hotosm
- **What it is:** Humanitarian mapping coordination: Tasking Manager (project tiles, validation workflow), fAIr (AI-assisted mapping), FMTM (field mapping), RawData API.
- **Licence:** Tasking Manager is **BSD-2-Clause** (verified via GitHub org listing) — *verify LICENSE.md at integration time*; other repos vary.
- **EC stance:** **learn from + interoperate**: Earth Network challenges can reference TM-style campaigns; integrate OSM data via standard paths.

### 20. NASA Earthdata
- **Website:** https://www.earthdata.nasa.gov/
- **What it is:** EOSDIS portal: CMR (Common Metadata Repository) API for discovery (public search; no auth for public queries — verified), Earthdata Login (free) for downloads; LP DAAC/PO.DAAC/... product holdings; GIBS WMTS tiles (~450 layers, free); Harmony subsetting.
- **Licence:** NASA open data policy (free, unrestricted reuse, cite source).
- **EC stance:** **adopt via connector** (CMR + GIBS + Harmony).

### 21. USGS
- **Website:** https://www.usgs.gov/
- **What it is:** EarthExplorer (Landsat archive, free account, public domain), The National Map APIs (3DEP elevation, NHD hydrography, NLCD land cover), Earthquake Hazards Program real-time feeds (free API), StreamStats.
- **Licence:** USGS-authored data generally public domain (verify per product).
- **EC stance:** **adopt via connector** (USGS is our primary hazard + Landsat reference).

### 22. WorldPop
- **Website:** https://www.worldpop.org/
- **What it is:** University of Southampton gridded population: top-down/bottom-up dasymetric models, 100 m global products, age/sex structures, migration, UN-aligned counts; uncertainty layers.
- **Licence:** **CC-BY 4.0 (verified worldpop.org FAQ + hub)**.
- **EC stance:** **adopt** (primary global population layer; teach uncertainty honestly).

### 23. Kaggle Datasets
- **Website:** https://www.kaggle.com/datasets
- **What it is:** Aggregated community datasets + notebooks; convenient discovery for teaching examples.
- **Licence:** **per-dataset** (CC0/CC-BY/"other"/unknown) — **no blanket commercial rights**; Kaggle API requires account with published usage limits (docs; *verify current limits*).
- **EC stance:** **optional teaching index only**; every Kaggle-sourced asset must pass the licence gate before platform use.

---

## Part 2 — Commercial Competitor Matrix

| Platform | Primary users | Strengths | Weaknesses | Pricing (approx; verify current) | EC opportunity |
|---|---|---|---|---|---|
| **ArcGIS Online** | Enterprises, governments | Deep ecosystem, hosted layers, StoryMaps, support | Cost, lock-in, complexity for beginners | User types from ~$100 (Viewer) to ~$2,600+/yr (GIS Pro); Creator ~$700/yr (esri.com; regional variance) | Free student tier + transparent provenance + integrated history/AI |
| **ArcGIS Pro** | Professionals | Full desktop analysis, cartography | Desktop-bound, licence cost, learning curve | Included with GIS Professional user type; ~$2,300–2,800/yr standalone (approx) | Browser-first equivalent for common workflows |
| **QGIS** | Professionals, academia | Free, powerful, plugins | Desktop; no cloud collab; UI density | $0 | Cloud-native workflows + persistence |
| **Google Earth / Earth Pro** | Consumers | Simple 3D globe, imagery | No analysis layers, no uploads at scale | Free | Analysis-grade globe with real layers |
| **Google Earth Engine** | Researchers | Catalog + parallel compute, time series | Noncommercial-only free tier; JS/Python skills needed; no cartographic print path | Free noncommercial; commercial via Google Cloud registration (verified) | Free/open data path + commercial-legal clarity |
| **Google Maps Platform** | App developers | Basemaps, geocoding, routing quality | Cost at scale, provider lock-in | Pay-as-you-go; free monthly allowances per SKU changed March 2025 (verify per product) | MapLibre + open-data stack avoids per-load fees |
| **Cesium (ion)** | 3D apps | Best-in-class 3D tiles ecosystem | ion hosting paid beyond free tier | ion free: individual non-commercial (5 GB storage); paid individual $149/mo; team tiers (verified cesium.com pricing) | CesiumJS (Apache-2.0) with self-hosted terrain |
| **Mapbox** | App developers | Polished GL maps, tooling | Per-load cost at scale; licence complexity | Free ≤ 50,000 map loads/mo, then ~$5/1,000 loads (verified mapbox.com pricing page) | MapLibre eliminates per-load billing |
| **MapLibre ecosystem** | OSS developers | Free, globe in v5 | You assemble hosting/tiles | $0 + infra | We productize what they leave as glue |
| **GeoServer / GeoNode** | SDI operators | OGC standards, catalogues | Ops-heavy JVM/Django stacks | $0 + ops | Managed equivalent for non-SDI users |
| **Kepler.gl** | Data analysts | Big-data viz UX | Not a GIS (no CRCS/print/collab) | $0 (MIT) | Wrap inside full workflow |
| **Copernicus Browser** | EO users | Free Sentinel access + temporal tools | No analysis workflow/reporting; quotas | Free with quotas | EO → analysis → report pipeline |
| **NASA Earthdata / USGS** | Scientists | Authoritative data | Portal-centric, little integration | Free | Unified catalogue + teaching framing |
| **WorldPop** | Population science | Best-in-class gridded population | Single-theme | Free CC-BY | Theme within integrated atlas |
| **Kaggle** | ML/data community | Dataset discovery | Licences vary; no geo tooling | Free | Licence-screened geo catalogue |

**Features every serious GIS platform needs** (parity list): projection handling, layer management, streaming tiles, measurement, attribute tables, search, export/print, uploads, auth/permissions, APIs.
**Well-served by competitors today:** basemaps/imagery streaming (Google/Esri/CDSE), desktop analysis depth (QGIS/ArcGIS), OGC publishing (GeoServer), population data (WorldPop).
**Poorly served / fragmented:** historical geography as an integrated timeline (archives vs. analysis), scenario modelling with provenance in-browser, AI that executes audited GIS tools, education wired to live global data, free student-grade platform with professional upgrade path, transparent licence/gap surfacing.
**EC differentiation = integration + provenance + pedagogy, honestly framed** — not "features nobody has."

## Part 3 — Cross-Project Technology Map

| Capability | Projects | EC pick |
|---|---|---|
| Ingest/convert | GDAL, OGR | GDAL (MIT) |
| Spatial DB | PostGIS, GeoNode (uses it) | PostGIS |
| Terrain/hydrology algorithms | GRASS, SAGA, Whitebox | GRASS subprocess + own code; Whitebox optional |
| RS classification | OTB, GEE | OTB (Apache-2.0) + scikit-learn/PyTorch |
| 2D render | MapLibre, OpenLayers, Kepler.gl | MapLibre v5 (+ Kepler embed optional) |
| 3D render | CesiumJS, Google Earth (closed) | CesiumJS |
| Services/OGC | GeoServer, pygeoapi-class | Start TiTiler/pygeoapi-style Python; GeoServer later if institutional demand |
| Photogrammetry | ODM | External BYO endpoint (AGPL isolation) |
| Population | WorldPop | Connector |
| EO data | CDSE, NASA, USGS, GEE | CDSE/NASA/USGS connectors; GEE optional noncommercial |

**Incompatibilities/risks noted:** AGPL (ODM) vs proprietary core; GPL tool subprocess pattern (documented legal rationale required); GEE noncommercial boundary; per-dataset Kaggle licences; OSMF tile policy.
