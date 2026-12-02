# EARTH COMMONS — Global Dataset & API Register

Version 1.0 | 2026-11-20 | All "verified" entries cite sources found on 2026-11-20 (log: `research_json/`). Pricing/quotas change frequently — every entry must be re-verified before contract-phase integration.

## Register format
Provider · Dataset/API · Official URL · Type · Coverage · Resolution · Auth · Free access · Commercial use · Attribution · API limits · Integration · **Recommendation**

---

## 1. Open Geographical Data

| # | Entry | Key verified facts | Recommendation |
|---|---|---|---|
| 1 | **OpenStreetMap** — osm.org · API/Overpass/extracts | Data ODbL 1.0 (share-alike); **OSMF tile usage policy: tile servers not for bulk/production** (operations.osmfoundation.org, V); Nominatim public instance strict limits (≤1 req/s policy) | ADOPT data via extracts/Overture; SELF-HOST geocoder/tiles; AVOID public tile dependence |
| 2 | **Natural Earth** — naturalearthdata.com | Public domain; 1:10m/50m/110m vector themes | ADOPT (foundational overview layers) |
| 3 | **GeoNames** — geonames.org | CC-BY 4.0 data; free API with hourly limits by account (verify exact); commercial ops need self-host or tier | ADOPT (gazetteer seed) |
| 4 | **GADM** — gadm.org | **"Freely available for academic use and other non-commercial use. Redistribution or commercial use is not allowed without prior permission."** (V, gadm.org/license) | **AVOID commercially** unless permission granted; use geoBoundaries/SALB/OSM alternatives |
| 5 | **WorldPop** — worldpop.org | CC-BY 4.0 (V); 100 m global grids; method papers + uncertainty layers | ADOPT (primary population) |
| 6 | **HDX** (UN OCHA) — data.humdata.org | Per-dataset licences (CC/other); humanitarian theme | INVESTIGATE per-dataset |
| 7 | **OpenTopography** — opentopography.org | LiDAR/DEM hosting; API key tiers; per-dataset CC-BY/other (verify per set) | INVESTIGATE (LiDAR module) |
| 8 | **GEBCO** — gebco.net | Global bathymetric grid; free with attribution (verify latest terms) | ADOPT (ocean basemap) |
| 9 | **Overture Maps** — overturemaps.org | Buildings 2B+ footprints; per-theme licensing: buildings ODbL-class; CDLA-Permissive/other per theme (docs.overturemaps.org, V pages); released monthly via S3/Azure | ADOPT (buildings/divisions/places) |
| 10 | **Microsoft Building Footprints** — github.com/microsoft | ODbL licence (V, repo + Planetary Computer pages) | ADOPT (via Overture or direct) |

## 2. Satellite & Earth Observation

| # | Entry | Key verified facts | Recommendation |
|---|---|---|---|
| 11 | **Copernicus Data Space Ecosystem** — dataspace.copernicus.eu | Sentinel-1/2/3/5P + Contributing Missions; "systematic and free of charge... including the general public, scientific and commercial users" (V); APIs: OData, STAC, openEO, WMS/WMTS; account quotas documented (documentation.dataspace.copernicus.eu "Quotas and Limitations", V page exists; exact numbers re-verify) | **ADOPT — primary imagery backbone** |
| 12 | **NASA Earthdata / CMR** — earthdata.nasa.gov | CMR public search without auth (V); Earthdata Login (free) for download; api.nasa.gov default hourly limit 1,000 req/key (V, api.nasa.gov); GIBS WMTS free tiles | ADOPT (connector) |
| 13 | **USGS EarthExplorer / M2M** — earthexplorer.usgs.gov | Landsat archive free, public domain; machine-to-machine API with account (verify current terms) | ADOPT (Landsat path) |
| 14 | **NASA GIBS** — worldview.earthdata.nasa.gov | ~450 WMTS layers, daily refresh; no auth | ADOPT (live layers) |
| 15 | **Google Earth Engine** — earthengine.google.com | Noncommercial free (research/education/nonprofit, V); **commercial requires registration** (developers.google.com, V) | OPTIONAL user research path; NOT our backbone |

## 3. Environmental & Climate

| # | Entry | Key verified facts | Recommendation |
|---|---|---|---|
| 16 | **Copernicus Climate Data Store (CDS/ERA5)** — cds.climate.copernicus.eu | Licence to use Copernicus Products: "free of charge, worldwide, non-exclusive, royalty free and perpetual" (V); migration to CC-BY announced 2025-07-02 (ECMWF forum, V); API key account | ADOPT (climate engine) |
| 17 | **ESA WorldCover** — esa-worldcover.org | "provided free of charge, without restriction of use" under CC-BY 4.0 (V) | ADOPT (land cover) |
| 18 | **Dynamic World** — dynamicworld.app | Near-real-time 10 m land cover (Google/TFRC); free use w/ attribution (verify) | INVESTIGATE (recency) |
| 19 | **Global Forest Watch** — data.globalforestwatch.org | Portal datasets CC-BY 4.0 (V); UMD GLAD layers with citation requirements | ADOPT (forest module) |
| 20 | **WorldClim / CHELSA** — worldclim.org / chelsa-climate.org | Free research data w/ terms (verify each version) | INVESTIGATE (bioclim layers) |
| 21 | **NOAA / NCEI** — ncei.noaa.gov | Open climate/weather archives; API key (verify tiers) | INVESTIGATE |
| 22 | **FAO / UNEP portals** — fao.org / unep.org | Mixed licences per dataset | INVESTIGATE per-dataset |

## 4. Geology & Hazards

| # | Entry | Key verified facts | Recommendation |
|---|---|---|---|
| 23 | **USGS Earthquake Hazards** — earthquake.usgs.gov | Public feeds/API, free, PD-class (verify) | ADOPT (live quakes) |
| 24 | **Smithsonian GVP** — volcano.si.edu | Global volcano database; terms per use (verify) | INVESTIGATE |
| 25 | **GEM Foundation** — globalquakemodel.org | Open hazard/ exposure tools; licence varies per product (verify) | INVESTIGATE |
| 26 | **GLiM / OneGeology** — portals | Patchwork of national geological maps; per-provider licences (verify) | INVESTIGATE per-country |
| 27 | **EM-DAT** — emdat.be | Disaster database; registration; free for non-commercial (verify) | INVESTIGATE (display-only) |

## 5. Population & Development

| # | Entry | Key verified facts | Recommendation |
|---|---|---|---|
| 28 | **UN Data** — data.un.org | Free UN statistics; terms per dataset | ADOPT (indicator panels) |
| 29 | **World Bank API** — data.worldbank.org | Open API, CC-BY 4.0-class terms (verify) | ADOPT (indicators) |
| 30 | **Our World in Data** — ourworldindata.org | CC-BY 4.0 for charts/data where stated (verify per grapher) | INVESTIGATE (education context) |
| 31 | **UN WPP (population projections)** — population.un.org | Free w/ terms (verify) | INVESTIGATE |
| 32 | **GHSL (JRC)** — ghsl.jrc.ec.europa.eu | Open built-up/population time series (verify licence text) | ADOPT (urban growth) |

## 6. Historical Maps

| # | Entry | Key verified facts | Recommendation |
|---|---|---|---|
| 33 | **David Rumsey Map Collection** — davidrumsey.com | 150k+ digitized maps; usage terms vary per item (many non-commercial/attribution; verify per item) | INVESTIGATE — per-item gate + display via API where allowed |
| 34 | **Library of Congress Maps** — loc.gov/collections/general-maps | Many items "no known restrictions" (verify per item) | ADOPT (PD subset) |
| 35 | **OldMapsOnline** — oldmapsonline.org | Aggregator/index; data via their API terms (verify) | INVESTIGATE (discovery index) |
| 36 | **National archives/agencies** (e.g., British Library, national mapping agencies) | Varied | Per-country register (E-class workstream) |

## 7. Geocoding / Routing / Basemap Services (commercial)

| # | Entry | Key verified facts | Recommendation |
|---|---|---|---|
| 37 | **Mapbox** — mapbox.com | Free ≤ 50,000 map loads/mo then ~$5/1,000 (V pricing page); vector tiles proprietary | AVOID default; optional premium basemap for paid tiers |
| 38 | **Google Maps Platform** — mapsplatform.google.com | Pay-as-you-go; March 2025 pricing restructure (Essentials free calls/SKU — verify per product) | AVOID default; enterprise customers may BYO keys |
| 39 | **MapTiler / Stadia / protomaps** | MapLibre-compatible basemaps; free dev tiers (verify) | INVESTIGATE as premium basemap providers |
| 40 | **Protomaps (PMTiles)** — protomaps.com | Open-source PMTiles + planet builds (licence: ODbL-derived data; code BSD/Apache — verify) | ADOPT pattern (self-host tiles) |
| 41 | **Nominatim self-host** — nominatim.org | ODbL data; self-hosting fully supported | ADOPT (geocoder) |
| 42 | **OSRM / Valhalla self-host** | OSS routing engines; OSM data constraints | ADOPT (network analysis) |

## 8. Standards to Implement

| Standard | Use in EC |
|---|---|
| **STAC** | Unified catalogue for EO + our own datasets |
| **OGC API — Features/Tiles/Coverages (and WMS/WMTS/WFS)** | Institutional endpoints (Stage 2/3; pygeoapi/GeoServer option) |
| **COG (Cloud-Optimized GeoTIFF)** | Raster storage format of record |
| **PMTiles / MBTiles / MVT** | Vector + raster tile delivery without tile-server sprawl |
| **GeoJSON / GeoParquet** | Interchange + analytical columnar store |
| **Zarr / NetCDF / HDF5** | Climate/EO scientific array storage |
| **ISO 19115-class metadata** | Dataset metadata model (simplified profile) |
| **CSL/BibTeX** | Citation export |

## 9. Provider-Independent Connector Design (mandatory)

```
Connector interface: discover() · describe() · stream_bbox(time, bands) · statistics() · licence_info() · health()
Registry: connectors declare adapter schema (STAC/OData/OGC/API-key); catalog stores licence + attribution strings.
Rule: application code references logical dataset IDs only ("pop.worldpop.v2020", "dem.copernicus.glo30").
```
No UI or service may call a provider URL directly; everything goes through the connector registry, so a provider swap is a config change, not a rewrite. **Every connector must surface licence + attribution metadata to the UI automatically.**

## 10. Cost Snapshot for Data (Stage-1/2 assumptions)

| Item | Cost basis |
|---|---|
| Sentinel/Landsat/ERA5/WorldPop/GFW/GHSL data | $0 (open licences, attribution required) |
| Storage of derived COGs/PMTiles (Stage 2) | ~$15–25/TB-month object storage + CDN egress (provider-dependent; verify) |
| Geocoder/routing (self-hosted) | VM cost only (~$25–80/mo) |
| Commercial basemap option (premium tier) | per-provider; budget from vendor quotes only |
