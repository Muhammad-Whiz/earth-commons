// EARTH COMMONS, catalogue seed from EARTH-COMMONS-RESEARCH/06_DATASETS_AND_APIS.md
// Idempotent: upserts every source + dataset. Run: node scripts/seed-catalogue.mjs
// Honest data: license, attribution, recommendation and notes come verbatim from
// the verified research register (2026-11-20).
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

const SOURCES = [
 // ---------- 1. Open geographical data ----------
 {
 slug: "osm", title: "OpenStreetMap", provider: "OSMF / contributors",
 officialUrl: "https://www.openstreetmap.org", licenseName: "ODbL 1.0 (share-alike)",
 attributionText: "© OpenStreetMap contributors", category: "open_geodata", recommendation: "adopt",
 notes: "Data ODbL 1.0 (share-alike). OSMF tile usage policy: public tile servers not for bulk/production use. Nominatim public instance has a strict ≤1 req/s policy. Adopt data via extracts/Overture; avoid dependence on public tiles.",
 datasets: [
 { slug: "osm-tiles", title: "OSM raster tiles", geomType: "raster", liveInApp: true, description: "Global street basemap used in Earth Atlas (usage-policy compliant).", tags: ["basemap", "live"] },
 { slug: "osm-nominatim", title: "Nominatim geocoding", geomType: "point", liveInApp: true, description: "Search & reverse geocoding powering Atlas search and identify.", tags: ["geocoder", "live"] },
 { slug: "osm-overpass", title: "Overpass POI queries", geomType: "point", liveInApp: false, description: "On-demand OpenStreetMap feature queries (planned in Atlas v2).", tags: ["poi"] },
 ],
 },
 {
 slug: "natural-earth", title: "Natural Earth", provider: "NACIS",
 officialUrl: "https://www.naturalearthdata.com", licenseName: "Public domain",
 attributionText: "Natural Earth (public domain, naturalearthdata.com)", category: "open_geodata", recommendation: "adopt",
 notes: "Public domain; 1:10m / 50m / 110m vector themes. Foundational overview layers.",
 datasets: [
 { slug: "ne-countries", title: "Countries (110m)", geomType: "polygon", liveInApp: true, description: "Country polygons used for borders + point-in-polygon identify.", tags: ["boundaries", "bundled", "live"] },
 { slug: "ne-populated-places", title: "Populated places (110m)", geomType: "point", liveInApp: true, description: "Major cities overlay in Earth Atlas.", tags: ["cities", "bundled", "live"] },
 ],
 },
 {
 slug: "geonames", title: "GeoNames", provider: "GeoNames",
 officialUrl: "https://www.geonames.org", licenseName: "CC-BY 4.0",
 attributionText: "Data © GeoNames", category: "open_geodata", recommendation: "adopt",
 notes: "CC-BY 4.0 data; free API with hourly limits by account. Commercial ops need self-host or paid tier. Username Mwhiz, free web services must be enabled in the account.",
 datasets: [
 { slug: "geonames-gazetteer", title: "Global gazetteer search", geomType: "point", liveInApp: false, description: "Alternate search backend (enabled once free web services are activated).", tags: ["gazetteer"] },
 ],
 },
 {
 slug: "gadm", title: "GADM administrative boundaries", provider: "GADM",
 officialUrl: "https://gadm.org", licenseName: "Academic/non-commercial only",
 attributionText: "GADM (gadm.org), non-commercial use only", category: "open_geodata", recommendation: "avoid",
 notes: "Freely available for academic and other non-commercial use. Redistribution or commercial use not allowed without prior permission. Use geoBoundaries / SALB / OSM alternatives instead.",
 datasets: [],
 },
 {
 slug: "worldpop", title: "WorldPop", provider: "University of Southampton & partners",
 officialUrl: "https://www.worldpop.org", licenseName: "CC-BY 4.0",
 attributionText: "WorldPop (CC-BY 4.0)", category: "population", recommendation: "adopt",
 notes: "100 m global population grids with method papers and uncertainty layers. Primary population source.",
 datasets: [
 { slug: "worldpop-population", title: "Population count grids (100 m)", geomType: "raster", liveInApp: false, description: "Planned: population density overlay in Atlas / Research.", tags: ["population", "raster"] },
 ],
 },
 {
 slug: "hdx", title: "HDX (Humanitarian Data Exchange)", provider: "UN OCHA",
 officialUrl: "https://data.humdata.org", licenseName: "Per-dataset (CC / other)",
 attributionText: "Per-dataset, see each HDX entry", category: "population", recommendation: "investigate",
 notes: "Per-dataset licences; humanitarian theme.",
 datasets: [],
 },
 {
 slug: "opentopography", title: "OpenTopography", provider: "OpenTopography Facility",
 officialUrl: "https://portal.opentopography.org", licenseName: "Per-dataset (CC-BY / other)",
 attributionText: "OpenTopography + source dataset attribution", category: "open_geodata", recommendation: "investigate",
 notes: "LiDAR/DEM hosting with API key tiers. API key verified with a real SRTM request (Karachi test grid).",
 datasets: [
 { slug: "opentopo-srtm", title: "SRTM global DEM (30 m)", geomType: "raster", liveInApp: false, description: "Elevation sampling for 3D/flood experiments.", tags: ["dem", "elevation"] },
 ],
 },
 {
 slug: "gebco", title: "GEBCO bathymetry", provider: "GEBCO",
 officialUrl: "https://www.gebco.net", licenseName: "Free with attribution",
 attributionText: "GEBCO Compilation Group", category: "open_geodata", recommendation: "adopt",
 notes: "Global bathymetric grid, free with attribution.",
 datasets: [
 { slug: "gebco-grid", title: "Global ocean bathymetry grid", geomType: "raster", liveInApp: false, description: "Ocean floor depth for the Atlas basemap.", tags: ["ocean", "raster"] },
 ],
 },
 {
 slug: "overture", title: "Overture Maps", provider: "Overture Maps Foundation",
 officialUrl: "https://overturemaps.org", licenseName: "Per-theme (ODbL-class / CDLA-Permissive)",
 attributionText: "© Overture Maps Foundation", category: "open_geodata", recommendation: "adopt",
 notes: "Buildings 2B+ footprints; per-theme licensing; monthly releases via S3/Azure.",
 datasets: [
 { slug: "overture-buildings", title: "Building footprints", geomType: "polygon", liveInApp: false, description: "Building extraction for 3D / planning modules.", tags: ["buildings"] },
 { slug: "overture-divisions", title: "Administrative divisions", geomType: "polygon", liveInApp: false, description: "Alternative boundary source.", tags: ["boundaries"] },
 ],
 },
 {
 slug: "msft-buildings", title: "Microsoft Building Footprints", provider: "Microsoft",
 officialUrl: "https://github.com/microsoft/GlobalMLBuildingFootprints", licenseName: "ODbL",
 attributionText: "© Microsoft Building Footprints (ODbL)", category: "open_geodata", recommendation: "adopt",
 notes: "ODbL licence; adoptable via Overture or direct.",
 datasets: [],
 },

 // ---------- 2. Satellite & EO ----------
 {
 slug: "copernicus-cdse", title: "Copernicus Data Space Ecosystem", provider: "ESA / ECMWF",
 officialUrl: "https://dataspace.copernicus.eu", licenseName: "Free & open (Copernicus licence)",
 attributionText: "Contains modified Copernicus Sentinel data", category: "satellite", recommendation: "adopt",
 notes: "Sentinel-1/2/3/5P + Contributing Missions, free of charge to the general public, scientific and commercial users. APIs: OData, STAC, openEO, WMS/WMTS. Account quotas documented.",
 datasets: [
 { slug: "sentinel-2", title: "Sentinel-2 MSI (10 m optical)", geomType: "raster", liveInApp: false, description: "Primary imagery backbone: true color + NDVI analyses.", tags: ["sentinel", "imagery"] },
 { slug: "sentinel-1", title: "Sentinel-1 SAR", geomType: "raster", liveInApp: false, description: "Radar, clouds & night independent.", tags: ["sentinel", "radar"] },
 ],
 },
 {
 slug: "nasa-earthdata", title: "NASA Earthdata / CMR", provider: "NASA EOSDIS",
 officialUrl: "https://earthdata.nasa.gov", licenseName: "Free (NASA open data)",
 attributionText: "NASA EOSDIS", category: "satellite", recommendation: "adopt",
 notes: "CMR public search without auth; Earthdata Login free for download; api.nasa.gov default 1,000 req/h/key.",
 datasets: [],
 },
 {
 slug: "nasa-gibs", title: "NASA GIBS", provider: "NASA EOSDIS",
 officialUrl: "https://worldview.earthdata.nasa.gov", licenseName: "Free, no auth",
 attributionText: "Imagery courtesy NASA EOSDIS GIBS", category: "satellite", recommendation: "adopt",
 notes: "~450 WMTS layers with daily refresh, no authentication.",
 datasets: [
 { slug: "gibs-bluemarble", title: "Blue Marble Next Generation", geomType: "raster", liveInApp: true, description: "Global true-color basemap in Atlas.", tags: ["basemap", "live"] },
 { slug: "gibs-viirs", title: "VIIRS daily true color", geomType: "raster", liveInApp: true, description: "Yesterday's imagery, daily refresh.", tags: ["daily", "live"] },
 ],
 },
 {
 slug: "usgs-landsat", title: "USGS Landsat (EarthExplorer / M2M)", provider: "USGS",
 officialUrl: "https://earthexplorer.usgs.gov", licenseName: "Public domain",
 attributionText: "Landsat data courtesy U.S. Geological Survey", category: "satellite", recommendation: "adopt",
 notes: "Landsat archive free and public domain; machine-to-machine API with account.",
 datasets: [
 { slug: "landsat-archive", title: "Landsat 5–9 archive", geomType: "raster", liveInApp: false, description: "50-year optical archive for change studies.", tags: ["landsat", "imagery"] },
 ],
 },
 {
 slug: "gee", title: "Google Earth Engine", provider: "Google",
 officialUrl: "https://earthengine.google.com", licenseName: "Noncommercial free / commercial registration",
 attributionText: "Datasets per provider", category: "satellite", recommendation: "optional",
 notes: "Noncommercial use free; commercial requires registration. Optional user research path, not our backbone.",
 datasets: [],
 },

 // ---------- 3. Environmental & climate ----------
 {
 slug: "cds-era5", title: "Copernicus Climate Data Store (ERA5)", provider: "ECMWF",
 officialUrl: "https://cds.climate.copernicus.eu", licenseName: "Free & open (CC-BY migration 2025-07)",
 attributionText: "Copernicus Climate Change Service (C3S)", category: "climate", recommendation: "adopt",
 notes: "Licence: free of charge, worldwide, non-exclusive, royalty free, perpetual. Migration to CC-BY announced 2025-07-02.",
 datasets: [
 { slug: "era5-reanalysis", title: "ERA5 reanalysis", geomType: "raster", liveInApp: false, description: "Temperature/precipitation time series for Futures models.", tags: ["climate", "era5"] },
 ],
 },
 {
 slug: "esa-worldcover", title: "ESA WorldCover", provider: "ESA",
 officialUrl: "https://esa-worldcover.org", licenseName: "CC-BY 4.0",
 attributionText: "ESA WorldCover project (CC-BY 4.0)", category: "climate", recommendation: "adopt",
 notes: "Provided free of charge, without restriction of use, under CC-BY 4.0.",
 datasets: [
 { slug: "worldcover-10m", title: "Land cover 10 m (2020/2021)", geomType: "raster", liveInApp: false, description: "Global land cover classes.", tags: ["landcover", "raster"] },
 ],
 },
 {
 slug: "dynamic-world", title: "Dynamic World", provider: "Google / WRI / TFRC",
 officialUrl: "https://dynamicworld.app", licenseName: "Free with attribution (verify)",
 attributionText: "Dynamic World (Google/WRI)", category: "climate", recommendation: "investigate",
 notes: "Near-real-time 10 m land cover; verify licence terms.",
 datasets: [],
 },
 {
 slug: "global-forest-watch", title: "Global Forest Watch", provider: "WRI",
 officialUrl: "https://data.globalforestwatch.org", licenseName: "CC-BY 4.0 (per-dataset)",
 attributionText: "Global Forest Watch / UMD (citation required)", category: "climate", recommendation: "adopt",
 notes: "Portal datasets CC-BY 4.0; UMD GLAD layers have citation requirements.",
 datasets: [
 { slug: "gfw-tree-cover", title: "Tree cover & loss", geomType: "raster", liveInApp: false, description: "Forest change for the environment module.", tags: ["forest", "change"] },
 ],
 },
 {
 slug: "worldclim", title: "WorldClim / CHELSA", provider: "WorldClim / CHELSA",
 officialUrl: "https://www.worldclim.org", licenseName: "Free research use (verify per version)",
 attributionText: "WorldClim / CHELSA", category: "climate", recommendation: "investigate",
 notes: "Bioclimatic variables; verify terms per version.",
 datasets: [
 { slug: "worldclim-bioclim", title: "Bioclim variables (19)", geomType: "raster", liveInApp: false, description: "Species distribution & climate teaching layers.", tags: ["bioclim", "raster"] },
 ],
 },
 {
 slug: "noaa-ncei", title: "NOAA NCEI", provider: "NOAA",
 officialUrl: "https://www.ncei.noaa.gov", licenseName: "Open archives (verify tiers)",
 attributionText: "NOAA NCEI", category: "climate", recommendation: "investigate",
 notes: "Open climate/weather archives; API key with tiers.",
 datasets: [],
 },
 {
 slug: "fao-unep", title: "FAO / UNEP portals", provider: "FAO / UNEP",
 officialUrl: "https://www.fao.org", licenseName: "Mixed per dataset",
 attributionText: "Per-dataset", category: "climate", recommendation: "investigate",
 notes: "Mixed licences per dataset.",
 datasets: [],
 },

 // ---------- 4. Geology & hazards ----------
 {
 slug: "usgs-quakes", title: "USGS Earthquake Hazards Program", provider: "USGS",
 officialUrl: "https://earthquake.usgs.gov", licenseName: "Free, public-domain class (verify)",
 attributionText: "U.S. Geological Survey", category: "hazards", recommendation: "adopt",
 notes: "Public feeds/API, free.",
 datasets: [
 { slug: "usgs-quakes-live", title: "Live earthquake feeds (24 h / 7 d)", geomType: "point", liveInApp: false, description: "Planned: live quake overlay in Atlas.", tags: ["earthquakes", "live-data"] },
 ],
 },
 {
 slug: "smithsonian-gvp", title: "Smithsonian Global Volcanism Program", provider: "Smithsonian",
 officialUrl: "https://volcano.si.edu", licenseName: "Terms per use (verify)",
 attributionText: "Smithsonian GVP", category: "hazards", recommendation: "investigate",
 notes: "Global volcano database.",
 datasets: [],
 },
 {
 slug: "gem", title: "GEM Foundation", provider: "GEM",
 officialUrl: "https://www.globalquakemodel.org", licenseName: "Varies per product (verify)",
 attributionText: "GEM Foundation", category: "hazards", recommendation: "investigate",
 notes: "Open hazard/exposure tools.",
 datasets: [],
 },
 {
 slug: "glim-onegeology", title: "GLiM / OneGeology", provider: "Global consortium",
 officialUrl: "https://www.onegeology.org", licenseName: "Per-provider (verify)",
 attributionText: "Per national provider", category: "hazards", recommendation: "investigate",
 notes: "Patchwork of national geological maps.",
 datasets: [],
 },
 {
 slug: "emdat", title: "EM-DAT disaster database", provider: "UCLouvain",
 officialUrl: "https://www.emdat.be", licenseName: "Non-commercial (registration)",
 attributionText: "EM-DAT, UCLouvain", category: "hazards", recommendation: "investigate",
 notes: "Disaster database; registration; free for non-commercial use.",
 datasets: [],
 },

 // ---------- 5. Population & development ----------
 {
 slug: "un-data", title: "UN Data", provider: "United Nations",
 officialUrl: "https://data.un.org", licenseName: "Free (terms per dataset)",
 attributionText: "United Nations Statistics Division", category: "population", recommendation: "adopt",
 notes: "Free UN statistics; terms per dataset.",
 datasets: [
 { slug: "un-indicators", title: "UN statistical indicators", geomType: "table", liveInApp: false, description: "Indicator panels per country.", tags: ["indicators"] },
 ],
 },
 {
 slug: "world-bank", title: "World Bank Open Data API", provider: "World Bank",
 officialUrl: "https://data.worldbank.org", licenseName: "CC-BY 4.0 class (verify)",
 attributionText: "World Bank Open Data (CC-BY 4.0)", category: "population", recommendation: "adopt",
 notes: "Open API, CC-BY 4.0-class terms.",
 datasets: [
 { slug: "wb-indicators", title: "WDI indicators", geomType: "table", liveInApp: false, description: "Country development indicators.", tags: ["indicators"] },
 ],
 },
 {
 slug: "owid", title: "Our World in Data", provider: "OWID",
 officialUrl: "https://ourworldindata.org", licenseName: "CC-BY 4.0 (per grapher, verify)",
 attributionText: "Our World in Data (CC-BY 4.0)", category: "population", recommendation: "investigate",
 notes: "CC-BY 4.0 for charts/data where stated.",
 datasets: [],
 },
 {
 slug: "un-wpp", title: "UN World Population Prospects", provider: "UN DESA",
 officialUrl: "https://population.un.org/wpp", licenseName: "Free with terms (verify)",
 attributionText: "United Nations DESA, Population Division", category: "population", recommendation: "investigate",
 notes: "Population projections, input for Earth Futures (with uncertainty).",
 datasets: [
 { slug: "wpp-projections", title: "Population projections", geomType: "table", liveInApp: false, description: "Futures module input (uncertainty bounds included).", tags: ["projections", "futures"] },
 ],
 },
 {
 slug: "ghsl", title: "GHSL (Global Human Settlement Layer)", provider: "EC JRC",
 officialUrl: "https://ghsl.jrc.ec.europa.eu", licenseName: "Open (verify licence text)",
 attributionText: "EC JRC GHSL", category: "population", recommendation: "adopt",
 notes: "Open built-up/population time series.",
 datasets: [
 { slug: "ghsl-builtup", title: "Built-up area time series", geomType: "raster", liveInApp: false, description: "Urban growth studies.", tags: ["urban", "raster"] },
 ],
 },

 // ---------- 6. Historical maps ----------
 {
 slug: "david-rumsey", title: "David Rumsey Map Collection", provider: "David Rumsey / Cartography Associates",
 officialUrl: "https://www.davidrumsey.com", licenseName: "Per item (many non-commercial)",
 attributionText: "David Rumsey Map Collection", category: "historical", recommendation: "investigate",
 notes: "150k+ digitized maps; usage terms vary per item; per-item gate.",
 datasets: [],
 },
 {
 slug: "loc-maps", title: "Library of Congress Maps", provider: "Library of Congress",
 officialUrl: "https://www.loc.gov/collections/general-maps", licenseName: "Many items: no known restrictions",
 attributionText: "Library of Congress", category: "historical", recommendation: "adopt",
 notes: "Many items 'no known restrictions', verify per item.",
 datasets: [
 { slug: "loc-pd-maps", title: "Public-domain historical maps (subset)", geomType: "raster", liveInApp: false, description: "Time Machine overlay sources, strictly typed as original historical maps.", tags: ["historical", "maps"] },
 ],
 },
 {
 slug: "open-historical-map", title: "OpenHistoricalMap (OHM)", provider: "OHM community",
 officialUrl: "https://www.openhistoricalmap.org", licenseName: "ODbL 1.0 (share-alike)",
 attributionText: "© OpenHistoricalMap contributors", category: "historical", recommendation: "investigate",
 notes: "Community-curated historical vector map (ODbL). Time Machine integration PENDING: tile endpoint could not be verified from the build environment (tiles.openhistoricalmap.org DNS NXDOMAIN, 2026-11-20), no fake layer shown; revisit from a different environment.",
 datasets: [
 { slug: "ohm-vector-tiles", title: "Historical vector tiles", geomType: "polygon", liveInApp: false, description: "Historical borders layer, integration pending endpoint verification.", tags: ["historical", "borders"] },
 ],
 },
 {
 slug: "mapwarper", title: "MapWarper (georeferenced public-domain scans)", provider: "MapWarper community / David Rumsey collection",
 officialUrl: "https://mapwarper.net", licenseName: "Per-map (mostly public domain, verify each)",
 attributionText: "MapWarper + source archive per map", category: "historical", recommendation: "adopt",
 notes: "Community georeferencing of public-domain historical maps; tile endpoint /maps/tile/{id}/{z}/{x}/{y}.png verified reachable 2026-11-20. Used in Time Machine as strictly-typed 'original historical map scan' overlays. Verify each map's licence.",
 datasets: [
 { slug: "mapwarper-scans", title: "Georeferenced historical map scans", geomType: "raster", liveInApp: true, description: "Overlay original historical map scans in Time Machine by map ID (strictly typed as original scans).", tags: ["historical", "maps", "live"] },
 ],
 },
 {
 slug: "oldmapsonline", title: "OldMapsOnline", provider: "OldMapsOnline",
 officialUrl: "https://oldmapsonline.org", licenseName: "API terms (verify)",
 attributionText: "OldMapsOnline + partner archives", category: "historical", recommendation: "investigate",
 notes: "Aggregator/index for historical maps.",
 datasets: [],
 },
 {
 slug: "national-archives", title: "National archives & mapping agencies", provider: "Various",
 officialUrl: "https://en.wikipedia.org/wiki/List_of_national_archives", licenseName: "Varies per country",
 attributionText: "Per agency", category: "historical", recommendation: "investigate",
 notes: "Per-country register (E-class workstream).",
 datasets: [],
 },

 // ---------- 7. Commercial services (catalogued for honesty) ----------
 {
 slug: "mapbox", title: "Mapbox", provider: "Mapbox Inc.",
 officialUrl: "https://www.mapbox.com", licenseName: "Commercial (free ≤50k loads/mo)",
 attributionText: "© Mapbox © OpenStreetMap", category: "services", recommendation: "avoid",
 notes: "Free ≤50,000 map loads/mo then ~$5/1,000. Vector tiles proprietary. Avoided as default; optional premium basemap for paid tiers.",
 datasets: [],
 },
 {
 slug: "google-maps", title: "Google Maps Platform", provider: "Google",
 officialUrl: "https://mapsplatform.google.com", licenseName: "Commercial pay-as-you-go",
 attributionText: "© Google", category: "services", recommendation: "avoid",
 notes: "Pay-as-you-go; March 2025 pricing restructure. Avoided as default; enterprise customers may BYO keys.",
 datasets: [],
 },
 {
 slug: "maptiler", title: "MapTiler", provider: "MapTiler AG",
 officialUrl: "https://www.maptiler.com", licenseName: "Commercial free dev tier",
 attributionText: "© MapTiler © OpenStreetMap contributors", category: "services", recommendation: "investigate",
 notes: "MapLibre-compatible basemaps with a free dev tier, used for the Streets/Satellite basemaps in Atlas when the key is configured.",
 datasets: [
 { slug: "maptiler-streets", title: "Streets basemap", geomType: "raster", liveInApp: true, description: "Optional higher-quality streets basemap (needs key).", tags: ["basemap", "live"] },
 { slug: "maptiler-satellite", title: "Satellite basemap", geomType: "raster", liveInApp: true, description: "Optional imagery basemap (needs key).", tags: ["basemap", "live"] },
 ],
 },
 {
 slug: "protomaps", title: "Protomaps (PMTiles)", provider: "Protomaps",
 officialUrl: "https://protomaps.com", licenseName: "Code BSD/Apache; data ODbL-derived",
 attributionText: "© Protomaps © OpenStreetMap contributors", category: "services", recommendation: "adopt",
 notes: "Open-source PMTiles + planet builds; the self-host tile pattern we adopt.",
 datasets: [],
 },
 {
 slug: "self-host-geo", title: "Self-hosted Nominatim / OSRM / Valhalla", provider: "EARTH COMMONS (self-host)",
 officialUrl: "https://nominatim.org", licenseName: "ODbL data; OSS engines",
 attributionText: "© OpenStreetMap contributors", category: "services", recommendation: "adopt",
 notes: "Self-hosting the geocoder and routing engines is fully supported, the production path for scale.",
 datasets: [],
 },
];

async function main() {
 let sources = 0, datasets = 0;
 for (const s of SOURCES) {
 const { datasets: ds, ...src } = s;
 const row = await db.dataSource.upsert({
 where: { slug: src.slug },
 update: { ...src },
 create: { ...src },
 });
 sources += 1;
 for (const d of ds) {
 const { tags, ...rest } = d;
 const data = { ...rest, tags: JSON.stringify(tags ?? []) };
 await db.dataset.upsert({
 where: { slug: d.slug },
 update: { ...data, dataSourceId: row.id },
 create: { ...data, dataSourceId: row.id },
 });
 datasets += 1;
 }
 }
 const counts = {
 sources: await db.dataSource.count(),
 datasets: await db.dataset.count(),
 live: await db.dataset.count({ where: { liveInApp: true } }),
 };
 console.log(`seeded ${sources} source definitions, ${datasets} dataset definitions`);
 console.log("totals:", JSON.stringify(counts));
}

main().finally(() => db.$disconnect());
