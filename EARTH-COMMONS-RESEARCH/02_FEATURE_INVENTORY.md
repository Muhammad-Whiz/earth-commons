# EARTH COMMONS — Feature Inventory (255 Proposals, 25 Categories)

Version 1.0 | 2026-11-20
**Class labels:** A = Essential (a serious GIS platform needs it) · B = Competitive (match/improve existing market capability) · C = Differentiating (significantly better experience opportunity) · D = Experimental (needs validation) · E = Long-term (needs data/compute/partnerships).
**Difficulty:** L <1 wk·dev-equivalent, M = 1–4 wk, H = 1–3 mo, XL = >3 mo or research-grade.
**Scores:** composite of user impact, scientific value, feasibility, cost, competitiveness (1–5, higher = stronger priority).

---

## C1. Global Geographical Atlas

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| A1 | Global 2D map workspace | One interactive map with vector/raster/tiling layers, gestures, keyboard nav | All | MapLibre, basemap connectors | H | A | 5.0 |
| A2 | 3D globe view (shared engine) | CesiumJS globe with terrain; synced camera with 2D | All | CesiumJS + self-host terrain | H | A | 4.6 |
| A3 | Global entity search | Find countries, cities, features, coords, addresses; fuzzy + typo-tolerant | All | Natural Earth + OSM geocoder (self-host Nominatim or commercial) | M | A | 5.0 |
| A4 | Coordinate tools | Decimal/DMS/MGRS/UTM conversion, crosshair readout, geolocation | All | proj4js | L | A | 4.7 |
| A5 | Layer manager | Add/remove/reorder, opacity, blending, filter expressions, legend | All | internal | H | A | 5.0 |
| A6 | Basemap switcher | Streets, satellite, topo, ocean, dark, blank | All | OSM-derived, EO basemaps, own styles | M | A | 4.8 |
| A7 | Satellite imagery browser | Sentinel-2 recent scenes by date/cloud; NDVI quick-view | Analysts | CDSE STAC/OData | H | B | 4.7 |
| A8 | Elevation profiles | Draw line → elevation profile + terrain stats | All | Copernicus DEM GLO-30 | M | A | 4.6 |
| A9 | Map compare (swipe/lens) | Side-by-side or lens comparison of any two layers/dates | All | internal | M | C | 4.5 |
| A10 | Country/region pages | Auto-generated pages per entity: key stats, maps, datasets, gaps | All | internal catalogue | M | C | 4.8 |
| A11 | Measurement suite | Distance, area, bearing, perimeter; geodesic accuracy | All | turf/GRASS | M | A | 4.7 |
| A12 | Spatial selection & filter | Box/polygon/radius select; attribute + spatial filters feeding analysis | Analysts | PostGIS | M | A | 4.8 |
| A13 | Print & export layouts | PDF/SVG/PNG with scale bar, legend, north arrow, attribution, CRS info | Cartographers | internal + pdf libs | H | A | 4.6 |
| A14 | Share map views | URL-encoded map state; embeddable iframe; view permissioning | All | internal | M | A | 4.5 |
| A15 | Offline map packs | Regional tiles for low-connectivity use (student field trips) | Students, field | own tile store | H | C | 3.6 |

## C2. Historical Geography

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| H1 | Historical timeline navigator | Scrub across centuries; layers bound to date ranges | All | Time Machine schema | H | C | 4.8 |
| H2 | Historical map catalogue | Curated digitized maps with full provenance metadata | Researchers | Rumsey/LoC/national archives (per-item licence) | H | C | 4.6 |
| H3 | Georeferenced map overlay | Warp historical scans onto modern basemaps (user or precomputed) | Researchers | GDAL gdalwarp + GCP tool | H | C | 4.5 |
| H4 | Boundary time series | Country/admin boundaries through time (post-WWII academic sets first) | Students, researchers | CShapes-class academic data (verify licence) | H | C | 4.4 |
| H5 | Source typology badges | Original map / digitized record / reconstruction / modelled estimate / observation labels everywhere | All | metadata model | M | C | 5.0 |
| H6 | Historical place gazetteer | Historical names → coordinates + period of validity | Researchers | OSM historical tags, WHG-class (verify) | H | C | 4.2 |
| H7 | Change animation | Animated urban growth / coastline / boundary change where data exists | Students, media | GHSL built-up time series, coastlines | H | C | 4.3 |
| H8 | Dual-era compare view | Split 1450 vs 2026 for a region with sync tools | Educators | internal | M | C | 4.4 |
| H9 | Historical events layer | Battles, treaties, expeditions as sourced events with citations | Educators | curated + Wikidata-class open (verify) | M | D | 3.6 |
| H10 | Provenance dispute flags | Items marked contested/uncertain with alternative views | Researchers | metadata model | M | C | 4.3 |

## C3. Geological Time & Paleogeography

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| G1 | Deep-time slider | Plate positions/landmasses across geological eras | Students | plate model datasets (e.g., GPlates-derived; verify terms) | H | D | 4.0 |
| G2 | Paleogeographic maps | Global facies/land-sea through Phanerozoic (licensed reconstructions) | Educators | curated academic (verify) | H | E | 3.5 |
| G3 | Plate boundary layers | Current tectonic boundaries, motion vectors | All | USGS/open tectonics (verify) | M | B | 4.2 |
| G4 | Earthquake catalogue explorer | Filter historic+real quakes by space/time/magnitude | All | USGS API (free) | M | B | 4.7 |
| G5 | Volcano layers | Global volcanoes + alert levels | All | USGS/Smithsonian GVP (verify) | M | B | 4.3 |
| G6 | Geological basemap switch | Surficial lithology / age basemaps (e.g., GLiM-class; verify) | Geologists | academic/open (verify) | M | B | 4.0 |
| G7 | Stratigraphic column viewer | Click map → local stratigraphy summary | Students | MacroStrat-class (verify) | M | D | 3.6 |
| G8 | Continental drift animation | Gif/web-anim of drifting continents with era labels | Schools | same as G1 | M | D | 3.8 |
| G9 | Mineral/energy resource maps | Global deposits overview (public datasets only) | Researchers | USGS-class (verify coverage) | H | B | 3.7 |
| G10 | Geologic time scale reference | Interactive ICS time scale linked to map eras | Educators | ICS chart (public reference) | L | A | 3.9 |

## C4. Satellite Imagery & Remote Sensing

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| S1 | STAC discovery panel | Unified search across STAC catalogs (CDSE, NASA) | Analysts | STAC API | M | A | 4.8 |
| S2 | Sentinel-2 streamer | On-the-fly COG tiles + band math preview | Analysts | CDSE (free, quota) | H | A | 4.8 |
| S3 | Spectral index calculator | NDVI/NDWI/NBR/EVI presets + custom formulas | Researchers | TiTiler-class | M | B | 4.6 |
| S4 | Change detection wizard | Two-date differencing → change map with stats | Researchers | same | M | C | 4.5 |
| S5 | Cloud-screening filter | Scene picker with cloud % threshold | Analysts | CDSE metadata | M | B | 4.4 |
| S6 | Landsat deep archive access | 50-year Landsat browse/download links | Researchers | USGS EE/M2M (verify API terms) | M | A | 4.5 |
| S7 | SAR quick view | Sentinel-1 backshop preview + flood-risk hints | Hydrologists | CDSE | H | C | 4.0 |
| S8 | Image classification lab | Supervised (RF/SVM) classification in-browser on sampled pixels | Students, researchers | own service (scikit-learn) | H | C | 4.3 |
| S9 | Accuracy assessment tool | Confusion matrix, kappa, sample management | Researchers | own | M | C | 4.2 |
| S10 | Time-series animator | Monthly NDVI/urban animation per AOI | Researchers | GIBS/CDSE | M | C | 4.3 |

## C5. Cartography & Map Design

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| K1 | Style editor | MapLibre style JSON editor with live preview + tokens | Cartographers | internal | H | A | 4.5 |
| K2 | Color-brewer palettes | Vetted choropleth ramps incl. colorblind-safe | Cartographers | internal | L | A | 4.6 |
| K3 | Classification picker | Jenks/quantile/equal-interval/natural breaks with histogram | Cartographers | own stats | M | A | 4.5 |
| K4 | Label collision control | Placement engine tuned for thematic maps | Cartographers | MapLibre + tuning | H | B | 4.0 |
| K5 | Figure-ground presets | Monochrome/emphasis basemap modes for reports | Cartographers | style tokens | M | B | 4.1 |
| K6 | Projection preview | Choose projection; see distortion (Tissot) | Educators | proj4/d3-geo | M | C | 4.2 |
| K7 | Small multiples generator | Multi-panel maps of one variable across time | Researchers | internal | M | C | 4.0 |
| K8 | Map export API | Headless rendering of saved map specs | Developers | internal | H | B | 4.1 |
| K9 | Accessibility checker | Contrast/size warnings for exported maps | Educators | internal | M | C | 4.0 |
| K10 | Layout templates | Journal/report/publisher presets with attribution block | Researchers | internal | M | B | 4.2 |

## C6. Spatial Analysis

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| X1 | Buffer/intersect/union tools | Core vector geoprocessing in-app | Analysts | PostGIS | M | A | 5.0 |
| X2 | Attribute join & calc | Join tables by key; expression fields | Analysts | PostGIS | M | A | 4.8 |
| X3 | Spatial statistics pack | Moran's I, LISA, hot/cold spots | Researchers | own (PySAL-class) | M | C | 4.4 |
| X4 | Point pattern analysis | Kernel density, clustering (DBSCAN) | Researchers | own | M | B | 4.3 |
| X5 | Geocoding batch | CSV addresses → points (self-host/commercial) | Professionals | Nominatim-class | M | B | 4.4 |
| X6 | Network analysis lite | Isochrones, closest facility on OSM roads | Planners | Valhalla/OSRM-class (own instance) | H | B | 4.4 |
| X7 | Raster zonal statistics | Mean/sum/hist per polygon per layer | Analysts | rasterio | L | A | 4.9 |
| X8 | Raster algebra | Map algebra expressions on stacked rasters | Researchers | own service | M | A | 4.6 |
| X9 | Interpolation toolkit | IDW, kriging, TIN for point samples | Researchers | GRASS/own | H | B | 4.2 |
| X10 | Analysis recipe builder | Chain tools into saved, re-runnable workflows | Professionals | job engine | H | C | 4.7 |

## C7. Terrain & Hydrology

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| T1 | Slope/aspect/hillshade | Standard derivatives on demand | All | GDAL/GRASS | M | A | 4.8 |
| T2 | Watershed delineation | Click outlet → catchment, stream network | Hydrologists | GRASS r.watershed / Whitebox-eval | H | B | 4.6 |
| T3 | Flow accumulation & streams | D8/Dinf accumulation layers | Hydrologists | same | H | B | 4.4 |
| T4 | TWI & landform classes | Wetness index, landform classification | Soil/ecology | same | H | B | 4.1 |
| T5 | Cut/fill & volume calc | Compare DEMs; estimate volumes | Engineers | own | M | B | 4.2 |
| T6 | Viewshed analysis | Visibility from point/line | Planners | GRASS | M | B | 4.0 |
| T7 | River network explorer | HydroSHEDS/MERIT-class basins & rivers browse | Hydrologists | HydroSHEDS (verify licence) | M | B | 4.3 |
| T8 | Lake/reservoir atlas | Global water bodies with seasonal dynamics (JRC-class; verify) | Researchers | JRC Global Surface Water (verify) | M | B | 4.4 |
| T9 | Floodplain screening | Simple DEM-based inundation scenarios (labeled screening) | Planners | DEM + own | H | C | 4.5 |
| T10 | LiDAR point-cloud viewer | Browse public LiDAR tiles (OpenTopography; verify API) | Specialists | OpenTopography API | H | C | 3.9 |

## C8. Climate & Environmental Intelligence

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| E1 | Climate normals explorer | Temp/precip normals maps + charts per region | All | ERA5/CDS (free licence) | M | B | 4.6 |
| E2 | ERA5 downloader/subsetter | Area+variable+period subsets via CDS API | Researchers | CDS API (account) | M | A | 4.6 |
| E3 | Drought indicators | SPI/SPEI time series per region | Researchers | ERA5-derived | M | C | 4.4 |
| E4 | Land cover change tracker | ESA WorldCover epochs + Dynamic World recent | Researchers | WorldCover CC-BY, Dynamic World | M | B | 4.6 |
| E5 | Forest loss monitor | GFW-class tree cover loss queries | NGOs | GFW CC-BY (verify per dataset) | M | B | 4.5 |
| E6 | Air quality layers | Sentinel-5P NO2/AOD browse | Researchers | CDSE | M | B | 4.3 |
| E7 | Climate scenario summaries | CMIP6-derived regional summaries (labeled model outputs) | Researchers | CMIP6 open | H | C | 4.2 |
| E8 | Bioclimate variables | WorldClim-class bioclim layers explorer | Ecologists | WorldClim (verify terms) | M | B | 4.2 |
| E9 | Soil property explorer | SoilGrids pH/texture/OC maps | Agronomists | SoilGrids CC-BY (verify) | M | B | 4.3 |
| E10 | Emissions & socio data panels | World Bank/OWID indicators mapped | Researchers | WB API (open) | M | B | 4.2 |

## C9. Population & Demographic Geography

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| P1 | Population density layers | WorldPop 100 m; per-country counts | All | WorldPop CC-BY | M | A | 4.8 |
| P2 | Population within area | Zonal counts for any drawn polygon | All | own | L | A | 4.8 |
| P3 | Urban growth timeline | GHSL built-up change per city | Planners | GHSL (open) | M | C | 4.5 |
| P4 | Age/sex structure maps | WorldPop structures per admin unit | Health planners | WorldPop | M | C | 4.1 |
| P5 | Settlement catalog | Cities/settlements with population, ranks | All | GeoNames (CC-BY)/Overture | M | A | 4.6 |
| P6 | Migration indicators | UN/WB migration stats mapped | Researchers | UN/WB open | M | B | 4.0 |
| P7 | Population projection viewer | UN WPP-class scenarios per country (labeled projections) | Researchers | UN data (verify terms) | M | C | 4.1 |
| P8 | Accessibility to services | Travel time to nearest hospital/school (screening) | Planners | OSM + own network | H | C | 4.4 |
| P9 | Density gradient charts | Density vs distance-from-center profiles | Researchers | own | M | D | 3.8 |
| P10 | Enumeration-area helper | Admin boundary drilldown with population context | NGOs | GADM-free alternatives (see 04) | M | A | 4.4 |

## C10. Urban Planning

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| U1 | Suitability mapper | Weighted overlay MCDA on user criteria | Planners | own | H | C | 4.6 |
| U2 | Land-use conflict check | Overlay proposed use vs existing zoning/covers | Planners | internal layers | M | C | 4.3 |
| U3 | 3D city sketch | Extrude massing blocks on parcels; sun/shadow hints | Planners | Cesium | H | D | 3.8 |
| U4 | Catchment population tool | Population served within X min of a site | Planners | P8 engine | M | C | 4.5 |
| U5 | Scenario compare table | Up to 4 scenarios side-by-side on all indicators | Planners | internal | M | C | 4.6 |
| U6 | Green space access audit | % residents within 300 m of park | Municipal | OSM + population | M | C | 4.3 |
| U7 | Heat exposure screening | LST/heat index vs vulnerable groups (screening) | Municipal | ERA5/Landsat LST | H | C | 4.2 |
| U8 | Informal settlement mapping aid | Digitization + attribute forms over imagery | NGOs | OSM workflow | M | C | 3.9 |
| U9 | Development constraint stack | Flood, slope, protected areas, noise overlays | Planners | internal | M | C | 4.4 |
| U10 | Report builder for planning | Auto sectioned screening reports | Planners | report engine | M | C | 4.4 |

## C11. Transportation & Infrastructure

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| N1 | Road/rail/air/port layers | Global transport inventory browse | All | OSM/Overture | M | A | 4.6 |
| N2 | Route comparison | 2–5 routes with terrain profile + population served | Engineers | OSRM/Valhalla | H | C | 4.3 |
| N3 | Least-cost path | Cost surface routing (slope, land cover weights) | Engineers | GRASS r.cost/r.drain | H | B | 4.2 |
| N4 | Service area maps | Drive-time catchments for any facility | Planners | OSRM isochrones | M | B | 4.4 |
| N5 | Infrastructure exposure scan | Assets within flood/quake/landslide zones (screening) | Insurers, gov | internal + hazards | M | C | 4.5 |
| N6 | Port connectivity view | Ports + shipping lanes context (public AIS subsets verify) | Researchers | open sources (verify) | M | D | 3.7 |
| N7 | Airport catchment stats | Population within drive-time of airports | Analysts | OSM+population | M | C | 4.0 |
| N8 | Road quality proxy | Imagery-derived condition hints (experimental) | Engineers | own ML | XL | E | 3.3 |
| N9 | Logistics site finder | Criteria search for warehouses (access+zone+cost proxies) | Business | internal | M | C | 4.0 |
| N10 | Utility corridor sketcher | Linear projects with land-cover crossing stats | Engineers | internal | M | C | 4.1 |

## C12. Agriculture & Food Security

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| F1 | Cropland layers | Global cropland intensity maps browse | Agronomists | public (verify: e.g., MIRCA/GFSAD) | M | B | 4.3 |
| F2 | NDVI crop calendar view | Seasonal NDVI curves per parcel | Agronomists | Sentinel-2 | M | C | 4.4 |
| F3 | Drought watch for farms | SPEI + soil moisture (screening) per farm AOI | Farmers, NGOs | ERA5/GLEAM-class (verify) | H | C | 4.3 |
| F4 | Yield proxy mapping | NPP/fAPAR proxies labeled non-yield | Researchers | MODIS-class | H | D | 3.8 |
| F5 | Irrigation suitability screen | Water availability + soil + slope composite | Planners | internal | H | C | 4.1 |
| F6 | Pest/climate risk notes | Rule-based alerts from climate anomalies | Extension officers | ERA5 | M | D | 3.6 |
| F7 | Food security dashboards | IPC-class public indicators mapped (verify terms) | NGOs | public IPC (verify) | M | B | 4.2 |
| F8 | Livestock density layers | Gridded livestock (public; verify) | Researchers | FAO-class (verify) | M | B | 3.9 |
| F9 | Farm report generator | Parcel report: soil, climate, NDVI history | Agronomists | report engine | M | C | 4.3 |
| F10 | Land tenure context notes | Available public tenure datasets links (with caveats) | NGOs | curated links | L | C | 3.6 |

## C13. Natural Disaster Intelligence

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| D1 | Live hazard dashboard | Quakes/volcano/weather alerts on one map | Responders | USGS, GDACS-class (verify) | M | B | 4.7 |
| D2 | Flood exposure checker | Population/assets vs flood-prone zones (screening) | Responders, planners | DEM+hydro layers | M | C | 4.6 |
| D3 | Landslide susceptibility model | Parameterized susceptibility map (labeled) | Planners | own model + validation | H | C | 4.4 |
| D4 | Wildfire risk screen | Fuel+climate+topography composite (screening) | Planners | public layers | H | C | 4.3 |
| D5 | Cyclone tracker | Active storms tracks+forecasts (official sources) | Responders | NOAA/official (verify) | M | B | 4.4 |
| D6 | Historical disaster database browse | EM-DAT-class events mapped (verify terms) | Researchers | EM-DAT (registration; verify) | M | B | 4.2 |
| D7 | Exposure & vulnerability profile | Population/infra stats per affected admin unit | Responders | WorldPop+OSM | M | C | 4.6 |
| D8 | Situation map templates | Pre-built crisis map layouts with sources bar | Humanitarian | internal | M | C | 4.4 |
| D9 | Post-event imagery compare | Before/after Sentinel scenes with change hints | Responders | CDSE | M | C | 4.4 |
| D10 | Alert subscriptions | Email/webhook for AOI + hazard type | Professionals | internal | M | C | 4.2 |

## C14. Water & Groundwater Intelligence

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| W1 | Watershed explorer | Navigate basins→sub-basins with stats | Hydrologists | HydroSHEDS-class | M | B | 4.5 |
| W2 | Groundwater level context | Public GWML-class datasets browse (verify) | Hydrologists | open (verify) | M | C | 4.0 |
| W3 | GRACE water storage trends | NASA GRACE-FO anomalies per basin (labeled) | Researchers | NASA (open) | M | C | 4.3 |
| W4 | Water stress indicators | Baseline water stress maps (WRI-class; verify) | Planners | public (verify) | M | B | 4.2 |
| W5 | River discharge stations | GRDC-class gauge finder (verify terms) | Hydrologists | GRDC (verify) | M | B | 4.0 |
| W6 | Precip-runoff mini model | Simple rainfall-runoff screening per basin | Students | ERA5+DEM | H | D | 3.8 |
| W7 | Irrigation demand screen | Crop+climate water demand estimate (screening) | Agronomists | internal | H | D | 3.8 |
| W8 | Aquifer context layers | WHYMAP-class global aquifer maps (verify) | Hydrogeologists | BGR/WHYMAP (verify) | M | B | 4.0 |
| W9 | Water quality data links | National open water-quality portals index | Researchers | curated | L | C | 3.7 |
| W10 | Dam/reservoir atlas | GRand-class reservoir database browse (verify) | Researchers | GRand (verify) | M | B | 4.0 |

## C15. Geology & Natural Resources

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| R1 | Global geology basemaps | Lithology/age (GLiM/OneGeology-class; verify) | Geologists | open (verify) | M | B | 4.1 |
| R2 | Soil atlas | SoilGrids multi-property explorer | Agronomists | SoilGrids | M | B | 4.3 |
| R3 | Seismic hazard context | GEM-class hazard maps (verify terms) | Engineers | GEM (verify) | M | B | 4.2 |
| R4 | Resource deposits explorer | Public mineral occurrence databases (USGS-class) | Geologists | USGS (verify) | M | B | 3.9 |
| R5 | Terrain ruggedness suite | TRI/VRM/relief tools | Geologists | GRASS | M | B | 4.0 |
| R6 | Borehole log templates | Standardized digital borehole records (user data) | Engineers | internal | M | C | 3.8 |
| R7 | Geotechnical screening pack | Slope+seismic+soil composite report (screening) | Engineers | internal | M | C | 4.2 |
| R8 | Renewable resource maps | Solar/wind resource atlases (Global Solar Atlas; verify) | Planners | WorldBank GSA (verify) | M | B | 4.3 |
| R9 | Paleoseismology notes | Fault databases (GEM/USGS fault layers) | Geologists | open (verify) | M | B | 3.8 |
| R10 | Mining footprint monitor | Land-cover change around mine polygons (user AOI) | NGOs | GFW+WorldCover | H | C | 4.1 |

## C16. GIS Education & Learning

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| ED1 | Structured curriculum | 25 subject areas, 3 levels (see 05) | Students | internal content | H | C | 4.8 |
| ED2 | Interactive lessons | Guided map tasks with checkpoints | Students | internal | H | C | 4.7 |
| ED3 | Concept glossary | Linked definitions in every module | Students | internal | L | A | 4.3 |
| ED4 | Exercise datasets library | Licence-cleared teaching data packs | Teachers | curated | M | C | 4.5 |
| ED5 | Progress & badges | Module completion with evidence | Students | internal | M | C | 4.2 |
| ED6 | Assignment workbench | Teacher assigns task → student submits map+notes | Teachers | internal | H | C | 4.5 |
| ED7 | Coordinate systems tutor | Visual CRS/projection sandbox | Students | proj4 | M | C | 4.3 |
| ED8 | Field exercise packs | Printable/mobile data capture sheets | Teachers | QField-pattern UX | M | C | 4.0 |
| ED9 | Peer review flows | Students review peer maps with rubric | Teachers | internal | M | C | 4.1 |
| ED10 | Open textbook shelf | Linked open texts (Geocomputation, GDSP; verify licences) | Students | external links | L | A | 4.4 |

## C17. Scientific Research & Reproducibility

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| RS1 | Project workspaces | Projects bundle data, layers, analyses, notes | Researchers | internal | H | C | 4.8 |
| RS2 | Version history | Immutable analysis + dataset versions | Researchers | internal | H | C | 4.7 |
| RS3 | Provenance graph | Auto-captured lineage: input→operation→output | Researchers | job engine | H | C | 5.0 |
| RS4 | Environment pinning | Library versions recorded per run | Researchers | container metadata | M | C | 4.5 |
| RS5 | Citation manager | Dataset/layer citations auto-formatted (CSL) | Researchers | internal | M | C | 4.6 |
| RS6 | DOI-ready exports | Exportable method+data section (Zenodo-class links; verify) | Researchers | external (verify) | M | D | 4.0 |
| RS7 | Re-run any analysis | Replay saved recipe on same/updated inputs | Researchers | job engine | H | C | 4.7 |
| RS8 | Research notes & methods | Structured methods sections in projects | Researchers | internal | M | C | 4.4 |
| RS9 | Report publication | Public project pages with embedded live maps | Researchers | internal | M | C | 4.5 |
| RS10 | Peer dataset review | Community QA flags on contributed datasets | Researchers | internal | M | D | 3.8 |

## C18. AI-Powered Geographical Intelligence

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| AI1 | Tool-using assistant | Answers by calling catalogue/search/stats tools (see 13) | All | LLM + tool layer | H | C | 4.9 |
| AI2 | Dataset finder | NL → ranked catalogue results with licences | All | catalogue embeddings | M | C | 4.7 |
| AI3 | Map explainer | Describes visible layers + data sources + caveats | Students | internal | M | C | 4.5 |
| AI4 | Spatial SQL copilot | Drafts PostGIS SQL for user review/execution | Professionals | LLM | M | C | 4.6 |
| AI5 | Python geo snippets | Drafts geopandas/rasterio scripts in sandbox | Developers | LLM + sandbox | H | C | 4.4 |
| AI6 | Model output narrator | Explains Future runs incl. uncertainty | Researchers | internal | M | C | 4.5 |
| AI7 | Citation-grounded answers | Every factual claim links to source record | All | RAG over catalogue | H | C | 4.8 |
| AI8 | Scenario summarizer | Compares Futures runs in plain language | Planners | internal | M | C | 4.3 |
| AI9 | Field question assistant | Concept help tuned to curriculum | Students | LLM+glossary | M | C | 4.3 |
| AI10 | Self-host model option | Ollama/Qwen/DeepSeek deployment guide | Institutions | own GPUs | M | C | 4.0 |

## C19. Prediction & Simulation

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| M1 | Scenario framework | Baseline/optimistic/adverse/custom presets | Planners | job engine | M | C | 4.6 |
| M2 | Flood susceptibility model | Physiographic-factor weighted model + validation | Planners | DEM+layers | H | C | 4.5 |
| M3 | Landslide susceptibility | LR/RF susceptibility with ROC validation | Researchers | own | H | C | 4.4 |
| M4 | Urban growth simulation | CA/ML-based growth scenarios (labeled) | Planners | GHSL+road network | XL | E | 4.0 |
| M5 | Population projection maps | Gridded projections under scenarios (labeled) | Researchers | WorldPop+WPP | XL | E | 3.9 |
| M6 | Drought monitoring service | Rolling SPI/SPEI per AOI | Governments | ERA5 | M | C | 4.3 |
| M7 | Coastal erosion screening | Shoreline change proxy (public shorelines; verify) | Planners | open shorelines | H | D | 3.7 |
| M8 | Wildfire scenario runs | Parameterized risk scenarios | Planners | own | H | C | 4.1 |
| M9 | Model registry | Versioned models w/ docs, assumptions, metrics | Scientists | internal | M | C | 4.7 |
| M10 | Uncertainty visualizer | Bands/ensembles/chance maps not single truth | Scientists | own | H | C | 4.6 |

## C20. Collaboration & Humanitarian Mapping

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| CM1 | Team projects | Orgs, roles, shared layers/maps | Teams | internal | H | A | 4.7 |
| CM2 | Mapping campaigns | Task-grid assignment like TM (data stays in EC or OSM via policy) | Humanitarian | internal + HOT patterns | H | C | 4.4 |
| CM3 | Validation workflow | Second-mapper checks with diff view | Humanitarian | internal | H | C | 4.3 |
| CM4 | Contribute-to-OSM guide | Proper OSM import/remote-mapping pathways (policy-compliant) | Humanitarian | OSM API | M | B | 4.2 |
| CM5 | Public portfolio pages | Verified project pages as evidence of skill | Students | internal | M | C | 4.5 |
| CM6 | Collaboration requests | Skill-tagged research collaboration board | Researchers | internal | M | C | 4.0 |
| CM7 | Research challenges | Themed calls with judging rubrics | Institutions | internal | M | C | 4.1 |
| CM8 | Dataset contributions | Uploads with licence declaration workflow | Community | internal | M | C | 4.3 |
| CM9 | Change notifications | Watch projects/layers/AOIs | Teams | internal | M | C | 4.0 |
| CM10 | Discussion threads | Contextual comments on maps/projects | Teams | internal | M | B | 4.1 |

## C21. Personal Research Workspace

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| WS1 | Sticky notes panel | Global floating panel in every department | All | internal | M | C | 4.5 |
| WS2 | Rich notes | Text, tables, equations, images, code blocks | Researchers | internal | M | C | 4.4 |
| WS3 | Location-linked notes | Notes pinned to map coordinates, open on visit | All | internal | M | C | 4.5 |
| WS4 | Dataset/project-linked notes | Contextual notes surfacing when items open | Researchers | internal | M | C | 4.4 |
| WS5 | Folders & tags | Organize notes/maps/projects | All | internal | L | A | 4.5 |
| WS6 | Full-text search | Search across own notes/projects/datasets | All | search index | M | A | 4.7 |
| WS7 | Reminders & tasks | Due dates, checklists, nudges | Students | internal | L | C | 4.0 |
| WS8 | Idea recommendation engine | Suggests from user's own saved items/activity only | Researchers | internal signals | M | C | 4.4 |
| WS9 | Autosave + history | Every edit versioned | All | internal | M | A | 4.6 |
| WS10 | Export workspace | Notes+projects export pack | Researchers | internal | M | C | 4.1 |

## C22. Professional GIS Productivity

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| PR1 | Format ingestion hub | GeoJSON/Shapefile/GeoPackage/KML/CSV/GeoTIFF/COG | Professionals | GDAL | M | A | 4.9 |
| PR2 | CRS handling | Auto-detect + reprojection on ingest | Professionals | GDAL/proj | M | A | 4.8 |
| PR3 | Batch geoprocessing | Queue multiple ops across layers | Professionals | job engine | M | C | 4.4 |
| PR4 | Attribute table pro | Sort/filter/edit/calc fields with schema view | Professionals | PostGIS | M | A | 4.6 |
| PR5 | Topology validator | Slivers/dangles/overlap checks | Professionals | PostGIS/own | H | B | 4.1 |
| PR6 | Symbology presets | Shared org styles | Teams | internal | M | B | 4.1 |
| PR7 | Keyboard-first commands | Command palette for all tools | Professionals | internal | M | C | 4.3 |
| PR8 | API keys & webhooks | Users integrate EC outputs into own stack | Developers | internal | M | C | 4.2 |
| PR9 | Large-upload manager | Resumable chunked uploads with virus/validity scan | Professionals | internal | M | A | 4.5 |
| PR10 | Audit-ready exports | Exports include provenance appendix automatically | Institutions | internal | M | C | 4.4 |

## C23. Government & Institutional Tools

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| GO1 | Org administration | Users, roles, quotas, SSO-ready IdP hooks | Institutions | internal | H | A | 4.6 |
| GO2 | Audit trail UI | Searchable immutable audit log | Institutions | internal | M | A | 4.6 |
| GO3 | Data classification | Public/internal/restricted tagging with controls | Institutions | internal | M | A | 4.4 |
| GO4 | Public transparency portals | Publish official map/indicator pages | Governments | internal | M | C | 4.3 |
| GO5 | Standard-boundary registry | Approved admin boundary sets with version + status | Governments | SALB/NE/OSM (per licence) | M | C | 4.5 |
| GO6 | Bulk user provisioning | CSV/SCIM-class onboarding | Institutions | internal | M | B | 4.0 |
| GO7 | Compliance export pack | GDPR-class data export/deletion tools | Institutions | internal | M | A | 4.4 |
| GO8 | SLA monitoring page | Uptime/incident transparency | Institutions | internal | M | B | 4.0 |
| GO9 | Custom branding | Org-branded portals | Institutions | internal | M | B | 3.8 |
| GO10 | Data agreements module | Terms/licence attachments per dataset | Institutions | internal | M | C | 4.2 |

## C24. Geospatial Developer Tools

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| DV1 | Public REST API | Catalogue, layers, analyses via documented API | Developers | internal | H | A | 4.7 |
| DV2 | API keys & scopes | Scoped tokens, rate limits per plan | Developers | internal | M | A | 4.6 |
| DV3 | STAC endpoint | Our catalogue as STAC | Developers | STAC | M | C | 4.3 |
| DV4 | OGC endpoint set | WMS/WFS/WMTS (later OGC API) | Institutions | pygeoapi-class | H | B | 4.2 |
| DV5 | Webhooks | Job completion callbacks | Developers | internal | M | C | 4.1 |
| DV6 | Python SDK | Official client library | Developers | generated | M | C | 4.2 |
| DV7 | Sandbox notebooks | Hosted JupyterHub-class env with SDK | Researchers | own infra | H | C | 4.2 |
| DV8 | API explorer | In-app OpenAPI playground | Developers | internal | L | A | 4.3 |
| DV9 | Data pipelines docs | Recipes to sync EC exports to user stacks | Developers | docs | L | C | 3.9 |
| DV10 | Plugin events | Webhook/extension points registry | Developers | internal | H | D | 3.7 |

## C25. Global Future Planning

| # | Feature | Solves / how | Users | Data & APIs | Diff. | Class | Score |
|---|---|---|---|---|---|---|---|
| GF1 | SDG-class indicator mapper | Map UN SDG indicator public data (verify terms) | Governments, NGOs | UN data (verify) | M | B | 4.3 |
| GF2 | City comparison atlas | Standard indicator panels across 100+ cities | Planners | internal | M | C | 4.2 |
| GF3 | Energy transition screens | Solar/wind siting screening packs | Planners | GSA-class | H | C | 4.3 |
| GF4 | Sea-level rise viewer | Inundation scenarios under SLR presets (labeled) | Educators, planners | public DEM+science presets | M | C | 4.5 |
| GF5 | Reforestation planner | Restoration suitability + monitoring baselines | NGOs | WorldCover+DEM | H | C | 4.2 |
| GF6 | Protected areas context | WDPA-class layers (verify terms) | Researchers | WDPA (registration; verify) | M | B | 4.2 |
| GF7 | Climate migration stories | Curated, sourced narrative maps | Educators | curated + open data | M | D | 3.8 |
| GF8 | Infrastructure gap mapper | Access deficits (roads/electricity proxies; public data) | Governments | open (verify) | H | D | 4.0 |
| GF9 | participatory mapping mode | Community-submitted points with moderation | Communities | internal | H | C | 4.1 |
| GF10 | Long-term archive promise | Published retention policy for public projects | Institutions | internal | L | C | 4.0 |

**Count check:** category C1 (Atlas) contains 15 proposals; the other 24 categories contain 10 each = **255 proposals** (requirement: 200+).

---

## Top 25 Priority Opportunities (ranked)

| Rank | Feature | Why it deserves priority |
|---|---|---|
| 1 | A1 Global 2D map workspace | The platform's heart; every department depends on it |
| 2 | A5 Layer manager | Core UX for all map work; differentiator is transparency+styling quality |
| 3 | P2 Population within area + X7 zonal stats | The single most-requested real-world operation; fast visible value |
| 4 | A3 Global entity search | First-touch UX; must feel instant and global |
| 5 | A10 Country/region pages | Unique integration glue: stats+maps+data+gaps per entity; SEO value |
| 6 | H5 Source typology badges | Our scientific-credibility promise made visible; cheap, high-impact |
| 7 | RS3 Provenance graph | The differentiator powering trust, reproducibility and citations |
| 8 | AI1 Tool-using assistant | Headline capability; grounded tools separate us from chatbots |
| 9 | PR1 Format ingestion hub | Professional adoption gate; GDAL makes it tractable |
| 10 | A2 3D globe view | Table-stakes wow factor; CesiumJS free licence makes it safe |
| 11 | ED1 Structured curriculum | Education is our volume engine and moat (integration with live data) |
| 12 | A7 Satellite imagery browser | Taps free Sentinel data; huge perceived value |
| 13 | T2 Watershed delineation | Signature hydrology capability; GRASS makes it feasible |
| 14 | M2 Flood susceptibility model | Highest-demand Futures model for NGOs/planners; teaching-friendly |
| 15 | WS1 Sticky notes panel | Lightweight but beloved; keeps users in-product |
| 16 | A9 Map compare | Time Machine + imagery storytelling; visible differentiator |
| 17 | RS7 Re-run any analysis | Reproducibility promise, technically enabled by recipe engine |
| 18 | CM1 Team projects | Institutional revenue prerequisite |
| 19 | GO1+GO2 Org admin + audit | Enterprise sales gates |
| 20 | A13 Print & export layouts | Professional + education deliverable need; drives upgrades |
| 21 | K2+K3 Palettes + classification | Cartographic quality signal; cheap to build, visible quality |
| 22 | DV1 Public REST API | Developer ecosystem and institutional integration enabler |
| 23 | E4 Land cover change tracker | Strong NGO/research demand on free open data |
| 24 | D2 Flood exposure checker | Humanitarian relevance; builds on T2/P2 stack |
| 25 | AI7 Citation-grounded answers | Converts AI from liability to credibility engine |

**Explicitly deferred (E-class, wait for scale/partnerships):** paleogeography reconstructions, urban growth CA models, gridded population projections, road-quality ML, hosted notebooks at scale, plugin marketplace.
