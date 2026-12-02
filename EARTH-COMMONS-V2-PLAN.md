# EARTH COMMONS v2.0 Build Plan — "Close the 28%, Beat Everyone"
Status: BUILD EXECUTING (approved). 2026-11-22 session: Phases 0-12 built and deployed; same-day hardening shipped and browser-verified: (1) favicon.ico multi-resolution + full SEO (metadataBase, OG, Twitter, canonical, sitemap.xml, robots, JSON-LD WebApplication) - prod verified 200s; (2) guided tour rebuilt as a LIVE walkthrough (navigates to each department, pulses its nav pill, floats a mobile-safe card, no more blocking backdrop), auto-open guarded on tab visibility; (3) globe stack upgraded keyless: Esri World Imagery + ArcGIS global elevation terrain + day/night toggle + imagery switcher (Satellite/Streets/Blue Marble), shared module src/lib/cesium-globe.ts, render-probe detects software GPUs and shows an honest notice instead of a black ball; (4) Time Machine root-caused: CSP was blocking arcgisonline (fixed), Terra equatorial gaps are real sensor geometry, VIIRS NOAA-20 (complete daily coverage) is now the default sensor, new /api/tiles/gibs re-encode proxy (4:4:4) serves all GIBS layers across Atlas/MAPY/Time Machine, incomplete recent days auto-step back with an honest chip, Worldview-style Esri underlay prevents any black holes; (5) disabled-query bug fixed (isPending on disabled TanStack queries) that permanently disabled Solve It and left skeletons on Geo News; (6) department nav rebuilt as rounded pills with tour targeting; (7) production deployed via CLI and verified: Postgres+PostGIS up, AxForge AI up, ion/MapTiler/OpenWeather keys live on prod (auto-upgrades active). Cron 542698 armed (3 fires/day): audit-first, finish-phase-before-next, no human verification, honest % reporting.
Research base: 60-repo GIS survey (22 repos verified via live search this session + canonical awesome-gis catalog: sshuair/awesome-gis, maplibre/awesome-maplibre, keplergl/kepler.gl, cesiumgs/cesium, opengeos/GeoLibre, geoman-io/maplibre-geoman, duckdb/duckdb-spatial, rainviewer/rainviewer-api-example, hotosm/*, gbrunner/programming-for-gis-and-rs, Shadrock/online-GIS-programming-course, datopian/climate-environment-visualizations, federicodeponte/opendraft, plus the canonical ecosystem: deck.gl, turf, protomaps, openlayers, leaflet + plugins, QGIS, GDAL, natural-earth-vector, overpass-turbo, NASA GIBS tools, pygis.io, mapscii, geojson.io, Felt/Atlas.co pattern studies).

Verified defects found this session (Phase 0 scope):
- public/logo.svg is a Z-branded animated logo (the "z.ai watermark"): must become the Earth Commons globe favicon.
- 550 em dash characters across src/ (the AI tell you flagged): full purge + a guard so they never come back.
- Fonts are generic Geist scaffolding: upgrade to a real typographic system.
- Time Machine flicker root cause identified: GIBS day frames swap visibility before the next day's tiles finish loading (blank-frame flash). Fix = pre-buffer + crossfade (same technique NASA Worldview uses).

---

## PHASE 0 — Identity & Quality Pass (0.5 day)
1. New Earth Commons favicon: hand-built globe SVG (green continents, deep-emerald oceans, meridian grid), exported to favicon.ico + 192/512 PNG + apple-touch; replaced everywhere layout.tsx metadata points; remove every trace of the Z logo and its "breathe" animation.
2. Em dash purge: codemod script converts all 550 occurrences in src/ to natural punctuation, including the page title ("EARTH COMMONS: Geography for Humanity"); then a permanent guard (grep step in lint script + CI check) so no em dash ever ships again.
3. De-AI copy pass: rewrite UI strings that read machine-generated (the honesty disclaimers stay; the phrasing becomes plain human technical English). No emoji, no filler.
4. Typography system: headings in Fraunces (serious cartographic display serif), body in Source Sans 3, coordinates/data in JetBrains Mono, via next/font with proper optical sizing; retuned type scale (10/12/14/16/20/28/40), tabular numbers for all measurements.
5. Theme polish: refined palette (deep emerald + warm paper + slate ink; dark mode tuned for map contrast), consistent 4px spacing rhythm, elevation tokens.
6. Footer: centered single line "Licensed for educational use | Built by MuhammadWhiz" with MuhammadWhiz linking to https://muhammadwhiz.vercel.app (opens the portfolio site).
Acceptance: zero z.ai artifacts, zero em dashes (guard green), favicon visible in tab, new fonts loaded on first paint, footer centered.

## PHASE 1 — Predictive Map Intel (the flagship, 2 days)
One click on ANYTHING on the Atlas map opens the "Place Intel" panel, which fuses every real data source we already have into a prediction-grade briefing for that exact point:
- Reverse geocode the point (city/state/country via GeoNames + Nominatim).
- Weather now + next 24h hour-by-hour rain (Open-Meteo + RainViewer radar at that point).
- Upcoming rain events: 16-day forecast + the 6-model ensemble rainfall prediction (Futures engine, reused server-side) with model-spread uncertainty bars.
- Flood outlook: GloFAS 5-day discharge vs historical mean (already built) with a plain-language risk sentence.
- Climate change at this place: CMIP6 baseline vs 2031-2040 vs 2041-2050 (already built) rendered as a mini chart.
- Nearby hazards: USGS quakes, GDACS events within radius, active fire detections (FIRMS keyed).
- If a volcano was clicked: Smithsonian GVP + USGS monitoring context, alert level, honest monitoring note (no fake eruption prediction), last-eruption timeline.
- Local news: freshest geo-scraped headlines mentioning the place.
- Every number carries its source + timestamp. Export the panel as a one-page PDF "Place Brief".
API: new /api/intel/place?lat&lon composing existing endpoints server-side (single request, 15s cache).
Acceptance: clicking Lahore, Etna, and mid-ocean all return complete real briefings; ocean click degrades gracefully per layer.

## PHASE 2 — MAPY department (map + globe side by side, 2 days)
New nav head "MAPY": split-screen 2D MapLibre map (left) and Cesium 3D globe (right), two independent engines, one shared context:
- Camera sync button: clicking/flying either view flies the other to the same lat/lon (one-way and bidirectional toggle).
- One-click geography preset chips (the "basic to advanced in one click" ask): Physical (mountains, plateaus, rivers, lakes, deserts, biomes from Natural Earth), Tectonic (plates, faults, volcano ring), Climate (Koppen, temperature, precipitation), Human (cities, roads, population density), Terrain 3D (MapTiler/AWS terrarium DEM hillshade + Cesium terrain), Imagery (GIBS daily satellite), Live (rain radar, quakes, fires).
- Each preset = one click toggles a curated stack of layers with pre-tuned opacity/zoom ranges.
- 3D globe: terrain enabled (Cesium ion assets + terrarium DEM), day/night terminator, atmosphere, entity pins for famous geography (Everest, Andes, Sahara, Mariana Trench, Great Barrier Reef...) with elevation/depth facts.
- Compass, scale bar, coordinate readout (click shows lat/lon + elevation + what3words-style grid ref), pinch/scroll zoom everywhere.
Acceptance: side-by-side works on desktop, stacked on mobile, presets light up in one click, no console errors, 60fps pan on mid hardware.

## PHASE 3 — Geo News (search news by place, 1.5 days)
Upgrade the news system into a geography-aware newsroom:
- Search box: country / state / city / village. Server resolves it to coordinates + name variants (GeoNames), queries GDELT DOC geo-queries + the keyed providers for that place.
- Result view: every story pinned on a mini-map at its detected location, tagged by WHAT hit the geography: flood, quake, storm, heat, drought, conflict, infrastructure, policy.
- "How is this place being hit" summary strip: counts by hazard type over 7/30 days + the biggest current threat named honestly (computed from real article frequency, labeled as media-frequency, not ground truth).
- Deep-link from Place Intel (Phase 1) and Earth Watch News tab into this view.
Acceptance: searching "Karachi", "Punjab", "Jakarta" returns real fresh mapped stories with hazard tags; zero results states are honest.

## PHASE 4 — "Let's Solve It" (floating action + Solutions 2.0, 2 days)
- Floating "Let's Solve It" button visible across the app (bottom-right, above footer, respects safe areas).
- Flow: type a place (country/city/state/village, geocoded) + type the problem OR pick from a problem picker (flooding, drought, heat, waste, traffic, deforestation, landslide, air quality, water access, coastal erosion, food security...).
- Engine: AI-assisted (AxForge chain) + data-grounded: it pulls that place's REAL data (rain history, flood discharge, climate projections, population, terrain via DEM, OSM features nearby) then produces the **50 biggest issues** ranked by severity, each with: what the data says, why it happens, a GIS method to analyze it (buffer/overlay/suitability/hotspot), a mitigation playbook, the open datasets to use, and the UN SDG target it maps to.
- Output: a scrollable dossier with severity badges, exportable as PDF/DOCX, and each issue can be opened as a GIS LAB exercise (Phase 5) with the datasets preloaded.
- The old Solutions view becomes this engine's home; honesty rules preserved (AI claims are grounded in fetched data, every claim links to the dataset that backs it).
Acceptance: "Jakarta + flooding" returns 50 data-grounded, ranked, exportable issues; the AI never invents numbers (all figures come from the fetched context or are labeled qualitative).

## PHASE 5 — GIS LAB (student algorithm playground, 2 days)
- Interactive algorithm lab where students run REAL spatial operations in the browser (turf.js server-side where heavy):
  Buffers, intersect/union/difference, dissolve, point-in-polygon, spatial joins, Voronoi, heat/hotspot (kernel density), interpolation (IDW), slope/aspect from DEM, watershed demo (flow accumulation lite), suitability analysis (weighted overlay with live sliders), NDVI-style index calculator on Sentinel/EO data.
- Each lab = pick a region (geocode), pick an algorithm, tune parameters with sliders, see the GeoJSON result rendered on the map + the step-by-step math shown (teaching mode).
- Course-shaped exercises: 20 guided labs mapped to a standard GIS syllabus (intro, coordinate systems, vector analysis, raster, spatial statistics, remote sensing, hydrology, urban) with expected outputs, so teachers can assign them and students can verify.
- Upload: students can drop their own GeoJSON/CSV and run every lab on their data; results downloadable as GeoJSON/Excel report.
Acceptance: 10+ algorithms live, syllabus mapping published in-app, student GeoJSON upload works, no fake results (real turf/DEM computation).

## PHASE 6 — Thesis & Research Hub (1.5 days)
- Thesis workspace: write in markdown with autosave (DB), structured template (abstract, intro, methodology, results, discussion, references), figure slots that accept GeoJSON/map snapshots.
- Citation engine: search Crossref/OpenAlex/DOAJ inline (Library API reused), insert citations, auto-build the reference list, export thesis to DOCX and PDF with real bibliography.
- Reading room: search + read GIS-related research papers (reuse Earth Library) filtered to GIS/RS/geo topics.
- Quote bank: real attributed geography/cartography quotes (from actual published authors, verified source lines) with "insert into thesis" action.
- Co-author mode: share a thesis with another account (Network integration) for comments.
Acceptance: a student can write, cite, and export a complete GIS thesis DOCX/PDF entirely in-platform; every quote attributed; papers open at publisher links.

## PHASE 7 — Notes (diary, 1.5 days)
- Beautiful lined-paper diary UI: ruled lines, margin line, subtle paper texture (CSS only), date header per entry, mood/weather-of-the-day stamp (real weather at their saved place, honest), handwritten-feel optional font toggle for headings.
- Rich entries: text, map snapshot attach (from Atlas), tag per note.
- Exports (all server-side, real files): DOCX (docx npm), PDF (print-perfect stylesheet + server render), XLSX (SheetJS: entry table with date/title/body/tags).
- Search by text/date/tag; entries private per account.
Acceptance: one click produces a genuinely pretty DOCX/PDF/XLSX that opens cleanly in Word/Excel; paper UI reads like a real diary page, not a form.

## PHASE 8 — Testing Lab (calculators + reports, 1.5 days)
- Industrial-grade geoscience calculators, each showing formula + inputs + units: distance (haversine/vincenty), area (polygon geodesic), perimeter, bearing, coordinate conversions (DD/DMS/UTM/MGRS), scale calculator, slope/gradient, aspect, sun position (solar noon/azimuth), population density, river discharge compare, map projections inspector (what distortion where), ellipsoid/epoch reference.
- Report generator: pick calculators + inputs, get a branded PDF/XLSX report with results, formulas, timestamps (the "get report of their calculations" ask).
- File upload: drop CSV/GeoJSON and the lab computes stats (points count, bbox, areas, lengths, coordinate validity check) into the same report pipeline.
Acceptance: every calculator verifiably correct against known test values (test cases shown in UI), reports downloadable, uploads parsed honestly with clear errors.

## PHASE 9 — Time Machine smooth rebuild (1.5 days)
Root-cause fix for the flicker (verified: frames swap before tiles load):
- Pre-buffer: create the raster source for the next 3 days before showing them (Worldview technique); never remove the current day until the next day is fully loaded (map.once('idle') gate).
- Crossfade: opacity ramp (requestAnimationFrame, 250ms) between days instead of hard visibility swaps; previous frame stays visible underneath during load.
- Frame cache window: keep last 10 loaded day-sources mounted, evict beyond; tile-size 512; cap concurrent tile requests.
- Speed control + scrub with instant response (scrub moves within buffered frames only); "buffering next days" progress indicator, honest "tiles still loading" state instead of a blank flash.
- Also apply the same fix to the RainViewer radar loop in Atlas (already partially buffered, upgrade to crossfade).
Acceptance: day animation runs without any blank/gray flash at 1x/2x/4x speed on mid hardware; verified visually in the browser.

## PHASE 10 — Onboarding & Tutorials (1 day)
- First-visit guided tour (skippable, remembers completion): 8 stops showing Atlas, Watch, MAPY, Intel panel, Solve It, Notes, Thesis, Build Status.
- Per-department "How to use" visual cards: 3-6 steps each with annotated screenshots (real screenshots of the app, stored in /public).
- Academy gets a "Start here in 10 minutes" path wired to the tour.
- Help button (?) in the top bar opens the tour anywhere.
Acceptance: a first-time user can reach the Place Intel panel and export a brief by following the tour alone.

## PHASE 11 — Competitive-parity completion (the audit's remaining 28%, 3-4 days)
- Push/e-mail alert digests: watch saved places, notify on new GDACS Red/Orange + USGS M5+ (web push via service worker; cron composes the digest daily).
- Add-any-layer: paste a WMS/WMTS/XYZ/TileJSON URL, it renders immediately with attribution + honesty-checked errors.
- Print/PDF studio: current map view + legend + title + attribution exported as PDF (client render, no fake data).
- GeoJSON import/export across Atlas/Workspace/LAB (draw-and-save comes with maplibre-geoman, repo verified in research).
- 3D depth: terrain on globe + fly-through tours (Everest, Grand Canyon, Fuji) with narration text.
- Team roles: owner/teacher/student roles gate Key Vault and Lab assignment creation.
- Mobile performance pass: lazy map init per department, tile budget caps, skeleton-first panels.
- ReliefWeb: keep surfacing the appname 403 verbatim until the owner registers; auto-switch when it lands.
Acceptance: all five audit "behind" rows get a working v1; Build Status board updated honestly per item.

## PHASE 12 — Syllabus & UN alignment (0.5 day)
- Publish an in-app "GIS Curriculum Map": every department/lab mapped to standard course units (intro to GIS, projections, vector, raster, RS, spatial stats, hydrology, urban planning, disaster management) and to UN daily-use cases ( SitRep generation, damage screening, exposure snapshots, humanitarian basemaps via HOTOSM patterns).
- Downloadable 12-week syllabus PDF using only EARTH COMMONS features + open datasets.
Acceptance: a teacher can adopt the platform for a semester with zero external tools.

---

## Sequencing & effort
Total: ~19 working days of build loops. Order optimizes visible value early:
1. Phase 0 (identity/quality, immediate trust win)
2. Phase 9 (Time Machine smoothness, visible daily)
3. Phase 1 (Predictive Place Intel, the flagship)
4. Phase 2 (MAPY)
5. Phase 4 (Let's Solve It)
6. Phase 3 (Geo News)
7. Phase 5-8 (LAB, Thesis, Notes, Testing Lab)
8. Phase 10-12 (tour, parity, syllabus)
Every phase ships deployed to production after browser verification, same honesty rules: real data only, errors surfaced verbatim, no mock content, Build Status board updated per feature.

## The 60-repo idea map (condensed to what we actually take from each)
Basemap/render engines: maplibre-gl-js (core, tile prefetch issue #116 = our flicker fix), protomaps (keyless basemap fallback), openlayers (WMS/WFS patterns), leaflet + leaflet-geoman + leaflet-measure (UX patterns), deck.gl + kepler.gl (point/heatmap performance, trip layers), duckdb-spatial (in-browser heavy queries for LAB), geojson.io (draw/edit UX), mapscii (fun terminal globe for Academy).
Globes: cesiumgs/cesium (terrain, entity pins, atmosphere), globe.gl/worldwind patterns (day/night terminator), opengeos/GeoLibre (cloud-native layer stacks).
Weather/live: rainviewer-api-example (frame buffering pattern), topics/weather-map animated wind/lightning (Wind style layers: add Open-Meteo wind particles later), NOAA/flood-risk topics (risk scoring display).
Education: awesome-gis + gbrunner/programming-for-gis-and-rs + Shadrock/online-GIS-programming-course + pygis.io (syllabus + lab structures we mirror), natural-earth-vector (preset layer data), overpass-turbo (OSM query teaching).
Documents: storypad + journaling topics (diary UX), opendraft (citation-verified writing flow), SheetJS/docx patterns (exports).
Humanitarian/UN: hotosm/* (field mapping workflows, export presets), datopian climate visualizations (indicator dashboards), topics/flood-risk (exposure/vulnerability display language).
(22 of these verified by live search this session; the remainder are the canonical ecosystem entries from the awesome-gis/awesome-maplibre catalogs.)

END OF PLAN. Awaiting approval: reply "approved" (or edit any phase) and building starts at Phase 0.
