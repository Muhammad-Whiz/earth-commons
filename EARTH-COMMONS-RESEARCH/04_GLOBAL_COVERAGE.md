# EARTH COMMONS — Global Geographical Coverage Matrix

Version 1.0 | 2026-11-20
**Status legend:** V = verified this research (source noted in 06) · P = published & widely known, verify exact current terms at integration · U = UNVERIFIED, must confirm.

## 1. Political & Administrative Coverage

| Theme | Primary sources | Resolution | Coverage | Licence | Status | Known gaps / risks |
|---|---|---|---|---|---|---|
| Country boundaries (simplified, world maps) | Natural Earth | 1:10m / 1:50m / 1:110m | Global incl. Antarctica | Public Domain | V (naturalearthdata.com) | Low detail; use for overview only |
| Admin-0/1 detail | OSM-based extracts / Overture divisions | ~1 m–10 m | Global | ODbL (attribution+share-alike) | V (osm policy pages) | Disputed edges follow community consensus — must display status notes |
| Admin boundaries (all levels, free) | geoBoundaries (verify), UN SALB (verify) | varies | Global | open but per-project terms | P/U | GADM is **NOT** usable commercially (V: "not allowed without prior permission") — excluded |
| Disputed territories representation | Natural Earth "disputed" flags + curated notes | — | Global | PD + editorial | P | Requires ongoing editorial review policy |
| Dependencies/SARs | Natural Earth admin-0 + sovereign/dependency fields | as above | Global | PD | P | Verify iso coding completeness |
| Historical states (post-WWII) | CShapes 2.0-class academic sets | country-level | 1946–present | academic licence — verify | U | Pre-1946 requires curated sources (E-class feature) |
| Cities & settlements | GeoNames (CC-BY), Overture places, OSM | point | Global | per source | P | GeoNames free API key with hourly caps (verify) |
| Population | WorldPop (V: CC-BY 4.0), GHSL (open) | 100 m–1 km | Global, 2000–present | CC-BY 4.0 | V | Uncertainty in low-data countries; cite model version |
| Roads/rail/airports/ports | OSM, Overture transport theme | full | Global | ODbL | P | Remote areas sparse |

## 2. Physical Geography Coverage

| Theme | Primary sources | Resolution | Coverage | Licence | Status | Known gaps |
|---|---|---|---|---|---|---|
| Global elevation DEM | Copernicus DEM GLO-30 | 30 m | Global land | free w/ attribution (verify text) | P | Poles/ice use other DEMs; bathymetry absent |
| Bathymetry | GEBCO grid | ~15 arc-sec | Global ocean | free w/ attribution (verify) | P | Coastline resolution varies |
| LiDAR point clouds | OpenTopography | cm–m | Regional (project-based) | varies per dataset | U | Not global; per-project licence check |
| Hydrography (basins/rivers) | HydroSHEDS / HydroRIVERS (verify) | 3–15 arc-sec derived | Global | open w/ terms (verify) | P | Derived from SRTM (2000-era); small streams missing |
| Surface water dynamics | JRC Global Surface Water (verify) | 30 m | 1984–present | CC-BY 4.0-class (verify) | P | Permanent vs seasonal classification uncertainty |
| Land cover | ESA WorldCover 10 m (V: CC-BY 4.0); Dynamic World 10 m near-real-time (verify) | 10 m | Global | CC-BY 4.0 | V | Class scheme is coarse; annual snapshots |
| Forest change | Global Forest Watch (V: CC-BY 4.0 on portal) | 30 m | Global, 2000–present | CC-BY 4.0 | V | Plantations vs natural forest caveats |
| Climate reanalysis | ERA5 / ERA5-Land (CDS) | 31 km / 9 km | 1940–present, hourly | Copernicus licence → CC-BY transition (V) | V | Model data — not observations; biases at complex terrain |
| Bioclimatics | WorldClim / CHELSA (verify) | ~1 km | Global | free w/ terms (verify) | P | Derived products; cite method papers |
| Soils | SoilGrids (verify) | 250 m | Global | CC-BY-class (verify) | P | Modelled predictions w/ uncertainty layers |
| Geology/lithology | GLiM / OneGeology portals (verify) | ~1 km / national | Global (patchwork) | varies | U | National map licences differ — per-country register needed |
| Seismicity | USGS earthquake API | catalogue | Global 1900–now | USGS PD | P | Catalogue completeness varies by era/region |
| Volcanoes | Smithsonian GVP / USGS (verify) | point | Global | per source | U | Verify redistribution terms |
| Tectonic boundaries | public compilations (verify) | — | Global | varies | U | Choose dataset after licence review |
| Protected areas | WDPA (verify) | polygon | Global | registration + terms (verify) | U | Restricted redistribution — display via API instead |
| Solar/wind resource | Global Solar Atlas / Global Wind Atlas (verify) | ~1 km | Global | free w/ terms (verify) | P | Modelled resource — cite methodology |

## 3. Earth Observation Coverage

| Theme | Sources | Resolution | Revisit | Licence | Status |
|---|---|---|---|---|---|
| Optical imagery (free) | Sentinel-2 (10 m, 5-day); Landsat 1–9 (30/15 m, 16-day) | — | — | Copernicus open (V); Landsat PD (P) | V/P |
| Radar | Sentinel-1 (C-band SAR) | ~5–20 m | 6–12 day | Copernicus open | V |
| Atmosphere | Sentinel-5P (NO2, CO, O3, aerosol) | ~5.5×7 km | daily | Copernicus open | V |
| Fire/hotspots | VIIRS/MODIS active fire (NASA/NOAA) | 375 m–1 km | 2× daily | open | P |
| Daily basemaps | NASA GIBS WMTS layers (~450) | varies | daily | NASA open | P |
| Commercial imagery (later) | Planet / Maxar / Airbus | sub-m–1.5 m | tasking | commercial licence — quote-based | U (future) |

## 4. Historical & Thematic Archives

| Theme | Sources | Coverage | Licence | Status |
|---|---|---|---|---|
| Historical maps (digitized scans) | David Rumsey (150k+ items), Library of Congress, national libraries via OldMapsOnline index | 15th–20th c. | per-item; many NC or PD — verify each item | U per item |
| Historical boundaries | CShapes-class; curated national sets | 1946–now (sys.) | academic — verify | U |
| Paleogeography | GPlates/PALEOMAP-derived (verify) | 600 Ma–now | per dataset | U |
| Historical population | HYDE-class (verify), national censuses | 1700–now | per dataset | U |
| Historical climate proxies | PAGES 2k-class (verify) | 2000 yr | academic | U |

## 5. Coverage Honesty Statement (product rule)

The platform must render **what exists** per entity: a country page shows a "data coverage" panel listing every theme's source, date, resolution, licence and known gaps. For entities where a theme has no verified open data (e.g., detailed geology for many countries; LiDAR outside surveyed regions), the panel says so explicitly. **No dataset is ever invented to fill a gap; no historical annual continuity is fabricated where evidence is sparse.**
