# EARTH COMMONS — Geography & GIS Curriculum Matrix

Version 1.0 | 2026-11-20
**Method:** structure informed by established GIS&T bodies of knowledge and mainstream university course descriptions, rewritten as original learning experiences using only open/licensed materials and live platform data. No copyrighted course content is reproduced.

## Levels
**L1 Foundation** (school / intro university) · **L2 Intermediate** (GIS minors, early professionals) · **L3 Advanced** (specialists, researchers).

## Curriculum Matrix (25 subject areas)

| # | Subject | L1 | L2 | L3 | Core datasets/exercises on EC | Assessment |
|---|---|---|---|---|---|---|
| 1 | Geography foundations | What is geography; place & space; maps as arguments | Regional synthesis project | Research question design | Atlas country pages; WorldPop; ERA5 | Map-essay + quiz |
| 2 | Physical geography | Earth systems tour; landforms from DEM | Process linkages (climate–landform) | Landscape evolution mini-study | Copernicus DEM, slope/aspect tools | Lab reports |
| 3 | Human geography | Population/density maps | Migration & urbanization indicators | Spatial inequality study | WorldPop, GHSL, UN/WB indicators | Data-essay |
| 4 | Regional geography | Continent deep-dives | Country comparative study | Region boundary critique | Atlas coverage panel (gaps!) | Portfolio page |
| 5 | Economic geography | Resources/industry maps | Trade corridors & accessibility | Location modelling screen | OSM roads, WB indicators | Report |
| 6 | Political geography | States & borders tour | Boundary disputes gallery (status labels) | Geopolitics of data (ODbL case) | Boundary layers + Time Machine | Reflective analysis |
| 7 | Population geography | Density vs distribution | Gridded population methods (WorldPop paper reading) | Uncertainty-aware estimates | WorldPop + uncertainty layers | Methods memo |
| 8 | Cultural geography | Language/heritage mapping basics | Place-name change mapping | Ethnicity data ethics | OSM names, historical gazetteer | Project |
| 9 | Urban geography | City growth GHSL animation | Urban form metrics | Informal settlement case study | GHSL, OSM buildings | Comparative report |
| 10 | Rural geography | Land use mosaics | Agricultural change tracking | Rural accessibility study | WorldCover, roads | Lab |
| 11 | Development geography | Indicator mapping | Composite indices critique | Aid/exposure targeting screen | WB/UN data | Policy brief |
| 12 | Environmental geography | Ecosystems & threats overview | Forest/land-cover change | Environmental impact scenario | GFW, WorldCover | Scenario memo |
| 13 | GIS fundamentals | Interface, layers, save/share | Data models (vector/raster) | Data quality & metadata | Upload hub + attribute tables | Skills checklist |
| 14 | Spatial data models | Points/lines/polygons | Rasters, TIN, networks | Spatio-temporal data models | Sample packs | Concept maps |
| 15 | Coordinate reference systems | Lat/lon intuition | Reprojection practice | CRS pitfalls & datum science | Coordinate tools + proj sandbox | Fix-the-map challenge |
| 16 | Map projections | Distortion games (Tissot) | Choosing projections | Projection design critique | Projection preview tool | Quiz + report |
| 17 | Cartographic design | Color/contrast basics | Symbology & classification | Map critique + redesign | Style editor, palettes | Peer-reviewed map |
| 18 | Spatial databases | Tables & queries intro | PostGIS spatial SQL | Spatial indexing & performance | SQL copilot (review-gated) | Query portfolio |
| 19 | Spatial analysis | Buffer/select workflows | Overlay & Suitability MCDA | Spatial statistics (Moran/LISA) | Analysis recipes | Reproducible project |
| 20 | Geostatistics | Interpolation intuition | IDW vs kriging practice | Semivariogram modelling | Interpolation toolkit | Methods report |
| 21 | Network analysis | Route/isochrone basics | Service areas | Accessibility modelling | OSRM/Valhalla tools | Case study |
| 22 | Terrain analysis | Hillshade/slope | Watershed delineation | Hydrological modelling screen | GRASS tools, DEM | Lab series |
| 23 | Remote sensing | Reading satellite images | Indices + change detection | Classification + accuracy | Sentinel-2 browser, CDSE | Accuracy report |
| 24 | Geospatial programming | Scratch-style map tasks | Python+GeoPandas notebooks | Tool automation & CI for maps | Sandbox notebooks | Code portfolio |
| 25 | Spatial ML & AI | What AI sees in maps | scikit-learn classification | Geospatial deep learning survey; AI tool ethics | Classification lab; Earth Intelligence | Project + critique |

## Module Template (each subject × level is a module)
1. Learning objectives (3–5, measurable)
2. Prerequisites & required knowledge
3. Concept lecture (original text + open references)
4. **Hands-on exercise on live EC data** (the differentiator: no "sample data" downloads; students query the real atlas)
5. Dataset sheet (source, licence, uncertainty, citation string auto-generated)
6. Assessment rubric (map quality, method validity, citations, reflection)
7. Portfolio artifact (auto-published, verifiable page with provenance)
8. References (open textbooks: e.g., *Geocomputation with Open Source Software* (geocompx), *Geographic Data Science with Python* (Arribas-Bel et al.) — verify licences before bundling; link out otherwise)

## Portfolio Verification System
Each completed exercise stores: student ID, timestamps, input snapshots (hashes), parameter values, output map hash, and rubric scores → a **verifiable, tamper-evident portfolio entry**. Public portfolio pages show method + data + citations, not just pretty maps. This is the "verifiable portfolios" requirement, implemented without blockchain dependencies.

## Academic Integrity Rules
- All lessons are original; external materials only via link or explicit open licence (check per resource).
- Student AI use is visible: Earth Intelligence interactions in graded work are logged and must be cited like any tool.
- Data citation is enforced by the platform (exports carry source lists automatically).
