# EARTH COMMONS — End-to-End User Workflows

Version 1.0 | 2026-11-20 | Each workflow: user input → technical journey → final result. These are the blueprint for integration testing in Phase 1+.

## W1 — Student research: "How has the population of Abbottabad changed over time?"
1. Student searches "Abbottabad" → entity search returns settlement + admin context (GeoNames/OSM/Overture seed).
2. Country page (Pakistan) shows available themes and their licences; population theme lists WorldPop (CC-BY 4.0) + GHSL with years available — **gaps shown honestly**.
3. Student pins an AOI; "Population in AOI" tool runs zonal sums across available years (serverless job on raster COGs via rasterio) → chart.
4. Student adds a note (auto-linked to AOI + datasets), uses AI assistant to explain dasymetric methods (answer cites WorldPop method papers + metadata records only).
5. Report builder: chart + maps + auto-generated citations (CSL) + "data limitations" section (uncertainty layers).
**Technical path:** search API → catalogue metadata API → job queue (zonal stats worker) → object storage (cached results) → report renderer.
**Ground truth:** no fabricated pre-dataset years; timeline starts at first verified dataset year.

## W2 — Flood analysis (researcher)
1. Researcher selects region; Data Catalogue suggests: Copernicus DEM GLO-30, HydroSHEDS rivers (verify), ERA5 precipitation, WorldPop, OSM roads.
2. Earth Futures: "Flood susceptibility" model panel — parameters (rainfall intensity proxy, slope, curvature, TWI, drainage density, land cover) each map to a named input layer with version + licence.
3. Job runs in worker container (GRASS/Python); model registry stores version, code hash, assumptions, validation plan (e.g., historical flood points from public records where licensed).
4. Output: susceptibility map with class breaks + ROC/validation metrics + uncertainty notes; **explicit label: "Susceptibility — screening model output, not a prediction of flooding."**
5. Compare baseline vs custom scenarios; export report (PDF) with full provenance appendix.
**Technical path:** parameter UI → validated job spec → queue → CPU workers (scaled) → results to object storage + tiles → UI + report.

## W3 — Historical geography (student/teacher)
1. Time Machine: pick region (e.g., Central Europe); timeline shows **only** layers with verified coverage: Natural Earth modern (PD), CShapes-class post-WWII boundaries (licence-gated), digitized historical maps (per-item licence).
2. Each item card: typology badge (Original map / Reconstruction / Modelled), date range, author, method, coverage, licence, uncertainty.
3. Swipe compare 1914 map overlay (Rumsey item, licence-checked) vs modern boundaries; georeferencing residuals displayed.
4. Teacher saves a lesson view; students open via class link.
**Technical path:** time-indexed layer service + georeferencing pipeline (GDAL GCP warp) + overlay renderer.

## W4 — Urban planning (planner)
1. Earth Builder: draw AOI for a new town site; choose scenario template (new settlement).
2. Screening pack auto-computes: slope (DEM), flood-prone intersection (screening), land-cover conflicts (WorldCover), accessibility (OSRM isochrones to nearest city), population served (WorldPop), water context (HydroSHEDS, ERA5) — each result carries source + licence + "screening only" flag.
3. Scenario compare table: baseline vs optimistic vs adverse (density/water assumptions).
4. Hard-coded banner: "Not an engineering, regulatory or environmental-approval instrument. Professional review required."
**Technical path:** scenario spec → multi-job orchestration → indicator aggregator → comparison UI → report.

## W5 — Satellite research (forest loss)
1. AOI over forest region; Sentinel-2 scene picker (cloud threshold, date range) via CDSE STAC.
2. NDVI/NBR time series (TiTiler-class band math); change detection wizard: two-date NBR difference → classified change layer.
3. Cross-check with GFW loss layers (CC-BY) + ESA WorldCover classes.
4. Export: change map + statistics + citations + method notes.
**Technical path:** STAC search → COG streaming → serverless band math → classification job → export.

## W6 — GIS professional (upload & analyze without desktop)
1. Uploads GeoPackage (roads) + GeoTIFF (project DEM) via resumable manager; CRS auto-detected; licence/ownership form completed.
2. Files validated (GDAL), tiled to PMTiles/COG; attribute table opens in pro view.
3. Runs: buffer → intersect → zonal stats → export GeoPackage/PDF; every op versioned in provenance graph.
4. Adds teammate (editor role); audit log records all actions.
**Technical path:** chunked upload → validation pipeline → tile generation → PostGIS/vector-tile serving → recipe engine → export.

## W7 — Humanitarian mapping (team)
1. Org creates campaign AOI (e.g., flood-affected district); task grid generated; validation workflow (mapper → validator roles).
2. Data policy choice presented explicitly: (a) EC-private layer (org data, licence controlled) or (b) contribute to OSM via sanctioned pathways (ODbL + OSM community policies respected; no unsanctioned bulk imports).
3. Live context layers: Sentinel pre/post imagery, population (WorldPop), roads (OSM).
4. Situation map exported with sources bar + timestamp; alerts subscription for AOI updates (USGS/GDACS-class feeds where licensed).
**Technical path:** task manager service + role-based edit API + imagery connector + export renderer.

## Cross-cutting guarantees (all workflows)
- Every step writes to the provenance graph (inputs, versions, parameters, user, timestamp).
- Every map/export carries an attribution footer generated from connector licence metadata.
- Errors surface data gaps honestly ("no verified dataset for this theme in this region") instead of silent empty layers.
