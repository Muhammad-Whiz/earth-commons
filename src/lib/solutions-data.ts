// Earth Solutions data: 40 GIS industry verticals. Static, data-driven: no API calls.
// Statuses are honest: 'live' = a named department serves this vertical today,
// 'partial' = a real capability runs today and the free/open stack listed completes it,
// 'next' = planned with the free/open tools linked. Nothing is faked.

export type IndustryCategory =
 | 'Infrastructure'
 | 'Environment & Earth'
 | 'Safety & Defense'
 | 'Society & Economy'
 | 'Geospatial Science'

export type PlatformStatus = 'live' | 'partial' | 'next'

export interface Industry {
 id: string
 name: string
 /** PascalCase lucide-react export name (validated against lucide-react 0.525.0) */
 icon: string
 category: IndustryCategory
 blurb: string
 platform: {
 status: PlatformStatus
 /** existing EARTH COMMONS department serving (or planned to serve) this vertical */
 via: string
 note: string
 }
 tools: { name: string; url: string }[]
}

export const CATEGORIES: IndustryCategory[] = [
 'Infrastructure',
 'Environment & Earth',
 'Safety & Defense',
 'Society & Economy',
 'Geospatial Science',
]

export const INDUSTRIES: Industry[] = [
 // ─── Infrastructure ────────────────────────────────────────────────────────
 {
 id: 'urban-planning',
 name: 'Urban & Regional Planning',
 icon: 'Building2',
 category: 'Infrastructure',
 blurb:
 'Zoning and land-use mapping, growth scenarios, walkability and transit access, site suitability for new development.',
 platform: {
 status: 'live',
 via: 'Earth Builder MCDA',
 note: 'Sketch site polygons with live area and perimeter, influence buffers, and a transparent 4-factor MCDA (settlement access, population reach, capacity, compactness) run on real data today.',
 },
 tools: [
 { name: 'Pandana (UrbanSim)', url: 'https://github.com/UDST/pandana' },
 { name: 'WorldPop', url: 'https://www.worldpop.org' },
 { name: 'OpenRouteService', url: 'https://openrouteservice.org' },
 ],
 },
 {
 id: 'transportation',
 name: 'Transportation & Traffic',
 icon: 'TrafficCone',
 category: 'Infrastructure',
 blurb:
 'Road network modeling, congestion analysis, accessibility studies and corridor planning.',
 platform: {
 status: 'partial',
 via: 'Data Library + Earth Atlas',
 note: 'Place Intel queries nearby amenities and rail stops on every map click and the Builder MCDA scores site access transparently; network simulation and live traffic APIs are the listed free/open stack to integrate next.',
 },
 tools: [
 { name: 'SUMO', url: 'https://github.com/eclipse-sumo/sumo' },
 { name: 'TomTom Traffic', url: 'https://developer.tomtom.com' },
 { name: 'Overpass', url: 'https://overpass-api.de' },
 ],
 },
 {
 id: 'public-transit',
 name: 'Public Transit',
 icon: 'BusFront',
 category: 'Infrastructure',
 blurb:
 'Stop and route mapping, service coverage gaps, catchment analysis and timetable-aware isochrones.',
 platform: {
 status: 'live',
 via: 'Earth Time Machine + Place Intel',
 note: 'LIVE: real train positions move in Time Machine right now (VBB Berlin-Brandenburg + Fintraffic Finland, 6-second refresh, motion trails, click for identity and speed) and Place Intel queries mapped rail stops near any point via Overpass; GTFS timetables and isochrone routing stay the linked free stack.'
 },
 tools: [
 { name: 'Mobility Database', url: 'https://mobilitydatabase.org' },
 { name: 'Valhalla', url: 'https://github.com/valhalla/valhalla' },
 { name: 'Overpass', url: 'https://overpass-api.de' },
 ],
 },
 {
 id: 'water-wastewater',
 name: 'Water & Wastewater',
 icon: 'Droplets',
 category: 'Infrastructure',
 blurb:
 'Pipe and pump network modeling, stormwater drainage, service-area and monitoring-site mapping.',
 platform: {
 status: 'partial',
 via: 'Earth Watch + Earth Futures',
 note: 'Rain radar, next-24h precipitation and multi-year rainfall anomaly screening run live today; hydraulic network models (EPANET/WNTR, SWMM) are the listed open stack to integrate.',
 },
 tools: [
 { name: 'EPANET / WNTR', url: 'https://github.com/USEPA/WNTR' },
 {
 name: 'SWMM',
 url: 'https://www.epa.gov/water-research/storm-water-management-model-swmm',
 },
 { name: 'USGS Water Services', url: 'https://waterservices.usgs.gov' },
 ],
 },
 {
 id: 'electric-utilities',
 name: 'Electric Utilities & Smart Grids',
 icon: 'Zap',
 category: 'Infrastructure',
 blurb:
 'Transmission and distribution mapping, substation siting, outage exposure and load-growth planning.',
 platform: {
 status: 'partial',
 via: 'Data Library + Earth Atlas',
 note: 'OSM power infrastructure (plants, substations, towers) is queryable near any point via Place Intel on every map click and OpenInfraMap renders it as a live map; a dedicated Atlas overlay and PyPSA grid modeling are next, stated honestly.',
 },
 tools: [
 { name: 'OpenInfraMap', url: 'https://openinframap.org' },
 { name: 'PyPSA', url: 'https://github.com/PyPSA/PyPSA' },
 { name: 'NREL APIs', url: 'https://developer.nrel.gov' },
 ],
 },
 {
 id: 'telecommunications',
 name: 'Telecommunications',
 icon: 'RadioTower',
 category: 'Infrastructure',
 blurb:
 'Cell-site siting, coverage and interference mapping, fiber routing and market coverage audits.',
 platform: {
 status: 'partial',
 via: 'Place Intel + Key Vault',
 note: 'Place Intel queries mapped masts and communication towers near any point via Overpass today, and the OpenCelliD cell-position key is already stored in the Key Vault; RF coverage modeling stays the listed stack.'
 },
 tools: [
 { name: 'OpenCelliD', url: 'https://www.opencellid.org' },
 { name: 'Overpass', url: 'https://overpass-api.de' },
 { name: 'Overture Maps', url: 'https://overturemaps.org' },
 ],
 },
 {
 id: 'oil-gas',
 name: 'Oil & Gas Pipelines',
 icon: 'Fuel',
 category: 'Infrastructure',
 blurb:
 'Pipeline route mapping, right-of-way buffers, facility and tank siting, spill exposure screening.',
 platform: {
 status: 'partial',
 via: 'Data Library + Earth Atlas',
 note: 'Pipeline geometry from OSM is queryable near any point via Place Intel (Overpass) today and OpenInfraMap renders it live; a dedicated Atlas overlay is next, stated honestly.',
 },
 tools: [
 { name: 'OpenInfraMap', url: 'https://openinframap.org' },
 { name: 'Global Energy Monitor', url: 'https://globalenergymonitor.org' },
 ],
 },
 {
 id: 'renewable-siting',
 name: 'Renewable Energy Siting',
 icon: 'Wind',
 category: 'Infrastructure',
 blurb:
 'Wind and solar resource screening, parcel-level site selection, grid-connection and constraint mapping.',
 platform: {
 status: 'partial',
 via: 'Earth Builder MCDA',
 note: 'Transparent MCDA site screening (access, population, capacity, compactness) runs live today on Natural Earth and WorldPop factors; resource-grade wind and solar atlases are the listed next data layer.',
 },
 tools: [
 { name: 'Global Wind Atlas', url: 'https://globalwindatlas.info' },
 { name: 'Global Solar Atlas', url: 'https://globalsolaratlas.info' },
 { name: 'NREL APIs', url: 'https://developer.nrel.gov' },
 { name: 'PyPSA', url: 'https://github.com/PyPSA/PyPSA' },
 ],
 },
 {
 id: 'civil-construction',
 name: 'Civil Engineering & Construction',
 icon: 'HardHat',
 category: 'Infrastructure',
 blurb:
 'Site screening, earthwork and corridor studies, haul routing, staging and access planning.',
 platform: {
 status: 'partial',
 via: 'Earth Builder MCDA',
 note: 'Screening-grade siting with sketch, live area, buffers and MCDA is honest today; construction-grade terrain comes from the linked OpenTopography DEMs and drone photogrammetry stack.',
 },
 tools: [
 { name: 'OpenTopography', url: 'https://opentopography.org' },
 { name: 'OpenDroneMap', url: 'https://github.com/OpenDroneMap/ODM' },
 { name: 'Overture Maps', url: 'https://overturemaps.org' },
 ],
 },
 {
 id: 'aviation',
 name: 'Aviation & Airports',
 icon: 'Plane',
 category: 'Infrastructure',
 blurb:
 'Airfield mapping, airspace and obstacle analysis, noise contours and ground-access planning.',
 platform: {
 status: 'partial',
 via: 'Earth Time Machine + Place Intel',
 note: 'Live ADS-B aircraft positions (callsign, altitude, ground speed, track) stream in Time Machine today from the adsb.lol community receiver network, and Place Intel queries mapped aerodromes near any point via Overpass; NOTAMs, gate maps and flight planning stay the listed stack.'
 },
 tools: [
 { name: 'OurAirports', url: 'https://ourairports.com/data/' },
 { name: 'OpenSky Network', url: 'https://opensky-network.org' },
 { name: 'Open-Meteo', url: 'https://open-meteo.com' },
 ],
 },

 // ─── Environment & Earth ───────────────────────────────────────────────────
 {
 id: 'conservation',
 name: 'Environmental Conservation',
 icon: 'Leaf',
 category: 'Environment & Earth',
 blurb:
 'Protected-area management, deforestation monitoring, air-quality exposure and habitat screening.',
 platform: {
 status: 'partial',
 via: 'Data Library + Earth Watch',
 note: 'Tree cover and loss, ESA WorldCover and Dynamic World land cover, Sentinel-2 imagery and live disaster feeds run in the platform today; WDPA and OpenAQ below are the next catalogue additions.',
 },
 tools: [
 { name: 'WDPA', url: 'https://www.protectedplanet.net' },
 { name: 'Global Forest Watch', url: 'https://www.globalforestwatch.org' },
 { name: 'OpenAQ', url: 'https://openaq.org' },
 { name: 'GBIF', url: 'https://www.gbif.org/developer/summary' },
 ],
 },
 {
 id: 'forestry',
 name: 'Forestry',
 icon: 'TreePine',
 category: 'Environment & Earth',
 blurb:
 'Forest cover and loss tracking, harvest-block planning, fire-risk screening and inventory mapping.',
 platform: {
 status: 'partial',
 via: 'Data Library + Earth Watch',
 note: 'Tree cover and loss layers plus Sentinel-2 monitoring run in the Data Library and live wildfire alerts in Earth Watch today; FIRMS hotspots and Cell2Fire spread modeling are the listed open stack.',
 },
 tools: [
 { name: 'Global Forest Watch', url: 'https://www.globalforestwatch.org' },
 { name: 'FIRMS', url: 'https://firms.modaps.eosdis.nasa.gov/api/area/' },
 { name: 'Cell2Fire', url: 'https://github.com/cell2fire/Cell2Fire' },
 ],
 },
 {
 id: 'hydrology',
 name: 'Hydrology & Watersheds',
 icon: 'Waves',
 category: 'Environment & Earth',
 blurb:
 'Watershed delineation, stream and gauge mapping, flood outlooks and drought screening.',
 platform: {
 status: 'live',
 via: 'Earth Futures + Earth Watch',
 note: 'Precipitation anomaly screening (ERA5-Land vs 1991-2020 climatology) and live flood alerts plus rain radar run today; gauge feeds and hydrological models integrate next.',
 },
 tools: [
 { name: 'USGS Water Services', url: 'https://waterservices.usgs.gov' },
 { name: 'Open-Meteo', url: 'https://open-meteo.com' },
 ],
 },
 {
 id: 'climate',
 name: 'Climate Change & Meteorology',
 icon: 'CloudSun',
 category: 'Environment & Earth',
 blurb:
 'Climatology mapping, anomaly and trend screening, hazard exposure and climate-context indicators.',
 platform: {
 status: 'live',
 via: 'Earth Watch + Earth Futures',
 note: 'Live weather and rain radar in Earth Watch plus precipitation anomaly and sea-level exposure screening in Earth Futures run today; NOAA historical archives integrate next.',
 },
 tools: [
 { name: 'Open-Meteo', url: 'https://open-meteo.com' },
 { name: 'NOAA CDO', url: 'https://www.ncdc.noaa.gov/cdo-web/webservices/v2' },
 ],
 },
 {
 id: 'mining',
 name: 'Mining & Geology',
 icon: 'Pickaxe',
 category: 'Environment & Earth',
 blurb:
 'Geology and mineral-context mapping, pit and tailings screening, terrain and claim visualization.',
 platform: {
 status: 'partial',
 via: 'Data Library',
 note: 'Geology layers (GLiM / OneGeology), global DEMs (SRTM, OpenTopography) and bathymetry are catalogued in the Data Library today; Macrostrat below is the deeper open stratigraphy API to catalogue next.',
 },
 tools: [
 { name: 'MacroStrat', url: 'https://macrostrat.org/api' },
 { name: 'OpenTopography', url: 'https://opentopography.org' },
 ],
 },
 {
 id: 'marine-coastal',
 name: 'Marine & Coastal',
 icon: 'Ship',
 category: 'Environment & Earth',
 blurb:
 'Bathymetry and shoreline mapping, coastal exposure, fishing-activity and marine-protected-area analysis.',
 platform: {
 status: 'partial',
 via: 'Data Library + Earth Futures',
 note: 'GEBCO bathymetry, Sentinel-1/2 coastal imagery and sea-level exposure screening run today; NOAA tides, Global Fishing Watch and WDPA marine records below are the next catalogue additions.',
 },
 tools: [
 {
 name: 'NOAA Tides & Currents',
 url: 'https://api.tidesandcurrents.noaa.gov/api/prod/',
 },
 {
 name: 'Global Fishing Watch',
 url: 'https://globalfishingwatch.org/our-apis/',
 },
 { name: 'WDPA', url: 'https://www.protectedplanet.net' },
 ],
 },
 {
 id: 'agriculture',
 name: 'Agriculture & Precision Farming',
 icon: 'Tractor',
 category: 'Environment & Earth',
 blurb:
 'Crop-type mapping, field zoning, vegetation-index scouting and input-planning overlays.',
 platform: {
 status: 'partial',
 via: 'Data Library + Earth Watch',
 note: 'Sentinel-2 10 m imagery, Dynamic World and land-cover layers run in the Data Library today; CropScape classification, NDVI scouting and soil grids below are the next integrations.',
 },
 tools: [
 { name: 'CropScape', url: 'https://nassgeodata.gmu.edu/CropScape/' },
 { name: 'AgroMonitoring', url: 'https://agromonitoring.com' },
 { name: 'SoilGrids', url: 'https://soilgrids.org' },
 { name: 'Open-Meteo', url: 'https://open-meteo.com' },
 ],
 },
 {
 id: 'wildlife',
 name: 'Wildlife & Ecology',
 icon: 'PawPrint',
 category: 'Environment & Earth',
 blurb:
 'Species occurrence and range mapping, animal tracking, habitat connectivity and corridor planning.',
 platform: {
 status: 'partial',
 via: 'Data Library',
 note: 'Land cover, terrain context and WorldPop population grids are catalogued in the Data Library today; GBIF occurrences and Movebank animal tracking below are the next catalogue additions.',
 },
 tools: [
 { name: 'GBIF', url: 'https://www.gbif.org/developer/summary' },
 { name: 'Movebank', url: 'https://www.movebank.org' },
 { name: 'WDPA', url: 'https://www.protectedplanet.net' },
 ],
 },
 {
 id: 'waste',
 name: 'Waste Management',
 icon: 'Recycle',
 category: 'Environment & Earth',
 blurb:
 'Collection-route optimization, facility and landfill siting, catchment and service audits.',
 platform: {
 status: 'partial',
 via: 'Data Library + Place Intel',
 note: 'Place Intel queries mapped recycling points and waste facilities near any point via Overpass today; VROOM collection routing and fill-level sensor stacks stay the listed open stack.'
 },
 tools: [
 { name: 'VROOM', url: 'https://github.com/VROOM-Project/vroom' },
 { name: 'Overpass', url: 'https://overpass-api.de' },
 ],
 },
 {
 id: 'soil',
 name: 'Soil Science',
 icon: 'Sprout',
 category: 'Environment & Earth',
 blurb:
 'Soil property mapping, erosion screening, land-capability classification and sampling design.',
 platform: {
 status: 'partial',
 via: 'Data Library',
 note: 'Land cover (ESA WorldCover, Dynamic World) and terrain context are catalogued in the Data Library today; SoilGrids below is the keyless open soil-grid API to catalogue next.',
 },
 tools: [
 { name: 'SoilGrids', url: 'https://soilgrids.org' },
 { name: 'CropScape', url: 'https://nassgeodata.gmu.edu/CropScape/' },
 ],
 },

 // ─── Safety & Defense ──────────────────────────────────────────────────────
 {
 id: 'emergency-mgmt',
 name: 'Emergency Management',
 icon: 'Siren',
 category: 'Safety & Defense',
 blurb:
 'Multi-hazard monitoring, situational awareness, exposure screening and response planning.',
 platform: {
 status: 'live',
 via: 'Earth Watch',
 note: 'Earthquakes, volcanoes, cyclones, floods, wildfires and drought feed a live map today (USGS + GDACS), with rain radar, next-24h precipitation and geo news alongside.',
 },
 tools: [
 { name: 'GDACS', url: 'https://www.gdacs.org' },
 { name: 'Copernicus EMS', url: 'https://emergency.copernicus.eu' },
 { name: 'OpenRouteService', url: 'https://openrouteservice.org' },
 ],
 },
 {
 id: 'flood-risk',
 name: 'Flood Risk',
 icon: 'CloudRain',
 category: 'Safety & Defense',
 blurb:
 'Flood outlooks, exposure screening, sea-level-rise scenarios and drainage analysis.',
 platform: {
 status: 'live',
 via: 'Earth Watch + Earth Futures',
 note: 'Live flood alerts and rain radar (Earth Watch) plus sea-level exposure on real Copernicus DEM GLO-30 cells (Earth Futures) run today; the GloFAS-derived flood database below deepens the stack.',
 },
 tools: [
 {
 name: 'GloFAS Flood Database',
 url: 'https://global-flood-database.cloudtostreet.info',
 },
 { name: 'Copernicus EMS', url: 'https://emergency.copernicus.eu' },
 { name: 'Open-Meteo', url: 'https://open-meteo.com' },
 ],
 },
 {
 id: 'wildfire',
 name: 'Wildfire Management',
 icon: 'Flame',
 category: 'Safety & Defense',
 blurb:
 'Active-fire detection, fire-risk screening, spread simulation and burn-area mapping.',
 platform: {
 status: 'live',
 via: 'Earth Watch',
 note: 'GDACS wildfire alerts render on the live map today with rain and drought context; NASA FIRMS hotspots and Cell2Fire spread modeling are the listed next integrations.',
 },
 tools: [
 { name: 'FIRMS', url: 'https://firms.modaps.eosdis.nasa.gov/api/area/' },
 { name: 'Cell2Fire', url: 'https://github.com/cell2fire/Cell2Fire' },
 { name: 'GDACS', url: 'https://www.gdacs.org' },
 ],
 },
 {
 id: 'law-enforcement',
 name: 'Law Enforcement & Crime Analysis',
 icon: 'Shield',
 category: 'Safety & Defense',
 blurb:
 'Hotspot mapping, patrol-area analysis, incident clustering and resource allocation.',
 platform: {
 status: 'partial',
 via: 'Place Intel',
 note: 'PARTIAL: street-level crime census runs today for any UK point in Place Intel (data.police.uk, keyless): 3-month totals, per-month trend, category breakdown, top streets and H3 res-9 hex-bin hotspot ranking with honest shares. England and Wales coverage only (Scotland and Northern Ireland report separately). Patrol routing, response-time isochrones and predictive mapping are the listed free stack to integrate next.',
 },
 tools: [
 { name: 'UK Police Data', url: 'https://data.police.uk' },
 { name: 'H3', url: 'https://github.com/uber/h3' },
 ],
 },
 {
 id: 'fire-rescue',
 name: 'Fire & Rescue',
 icon: 'Ambulance',
 category: 'Safety & Defense',
 blurb:
 'Station and coverage-area planning, incident mapping, response-time and hydrant-network context.',
 platform: {
 status: 'live',
 via: 'Earth Watch',
 note: 'Live wildfire and multi-hazard alerts (GDACS) render on the map today; response routing and drive-time isochrones (OpenRouteService) are the listed free stack to integrate.',
 },
 tools: [
 { name: 'GDACS', url: 'https://www.gdacs.org' },
 { name: 'OpenRouteService', url: 'https://openrouteservice.org' },
 ],
 },
 {
 id: 'defense',
 name: 'Defense & Military Intelligence',
 icon: 'Crosshair',
 category: 'Safety & Defense',
 blurb:
 'Terrain analysis, line-of-sight studies, base and installation mapping, operational overlays.',
 platform: {
 status: 'partial',
 via: 'Earth 3D',
 note: 'The CesiumJS 3D globe with fly-to and ArcGIS elevation terrain runs live today (ion token resolved 2026-11-21); line-of-sight tooling and MilSymbol tactical symbology come later. Stated honestly.',
 },
 tools: [
 { name: 'CesiumJS', url: 'https://cesium.com' },
 { name: 'MilSymbol', url: 'https://github.com/spatialillusions/milsymbol' },
 ],
 },

 // ─── Society & Economy ─────────────────────────────────────────────────────
 {
 id: 'cadastral',
 name: 'Cadastral & Land Surveying',
 icon: 'LandPlot',
 category: 'Society & Economy',
 blurb:
 'Parcel and tenure mapping, boundary and easement workflows, measurement records for land administration.',
 platform: {
 status: 'partial',
 via: 'Earth Atlas + Earth Builder MCDA',
 note: 'Identify, measure, sketch polygons with live area and perimeter, and buffers run today; authoritative parcel cadastres remain national registries: OSM, Overture and drone photogrammetry give open context.',
 },
 tools: [
 { name: 'Overpass', url: 'https://overpass-api.de' },
 { name: 'Overture Maps', url: 'https://overturemaps.org' },
 { name: 'OpenDroneMap', url: 'https://github.com/OpenDroneMap/ODM' },
 ],
 },
 {
 id: 'census',
 name: 'Census & Demographics',
 icon: 'Users',
 category: 'Society & Economy',
 blurb:
 'Population and housing mapping, demographic profiles, enumeration-geography joins and projections.',
 platform: {
 status: 'partial',
 via: 'Data Library',
 note: 'WorldPop grids, GHSL built-up, World Bank WDI and UN population projections are catalogued in the Data Library today; the US Census and WHO APIs below are the next catalogue additions.',
 },
 tools: [
 { name: 'US Census API', url: 'https://api.census.gov' },
 { name: 'WorldPop', url: 'https://www.worldpop.org' },
 { name: 'World Bank', url: 'https://data.worldbank.org' },
 ],
 },
 {
 id: 'public-health',
 name: 'Public Health & Epidemiology',
 icon: 'HeartPulse',
 category: 'Society & Economy',
 blurb:
 'Disease surveillance mapping, facility access analysis, exposure clustering and catchment planning.',
 platform: {
 status: 'partial',
 via: 'Data Library',
 note: 'World Bank and UN health/population indicators plus WorldPop denominators run today; the WHO GHO OData API below is the next catalogue addition.',
 },
 tools: [
 {
 name: 'WHO GHO API',
 url: 'https://www.who.int/data/gho/info/gho-odata-api',
 },
 { name: 'WorldPop', url: 'https://www.worldpop.org' },
 { name: 'World Bank', url: 'https://data.worldbank.org' },
 ],
 },
 {
 id: 'parks',
 name: 'Parks & Recreation',
 icon: 'TreeDeciduous',
 category: 'Society & Economy',
 blurb:
 'Park and trail inventories, access and equity analysis, visitor-management and amenity mapping.',
 platform: {
 status: 'partial',
 via: 'Data Library',
 note: 'Place Intel queries nearby amenities and leisure features on every map click plus Natural Earth context; the US recreation registry and WDPA protected areas below are the next catalogue additions.',
 },
 tools: [
 { name: 'RIDB', url: 'https://ridb.recreation.gov' },
 { name: 'WDPA', url: 'https://www.protectedplanet.net' },
 { name: 'Overpass', url: 'https://overpass-api.de' },
 ],
 },
 {
 id: 'real-estate',
 name: 'Real Estate',
 icon: 'House',
 category: 'Society & Economy',
 blurb:
 'Comparable-site analysis, walkability scores, parcel context and market-area mapping.',
 platform: {
 status: 'partial',
 via: 'Data Library + Place Intel',
 note: 'Place Intel queries building footprints, nearby amenities and live hazards for any parcel via Overpass + GDACS today, and the Builder MCDA transparently scores site suitability; Overture footprints at scale, Pandana walkability and listings data stay the listed stack.'
 },
 tools: [
 { name: 'Overture Maps', url: 'https://overturemaps.org' },
 { name: 'Pandana (UrbanSim)', url: 'https://github.com/UDST/pandana' },
 { name: 'Overpass', url: 'https://overpass-api.de' },
 ],
 },
 {
 id: 'retail',
 name: 'Retail & Site Selection',
 icon: 'Store',
 category: 'Society & Economy',
 blurb:
 'Trade-area delineation, competitor and demand mapping, hex-grid scoring and site ranking.',
 platform: {
 status: 'partial',
 via: 'Data Library + Place Intel',
 note: 'Place Intel counts nearby POIs and building density near any site via Overpass today, and the Foursquare places key is already in the Key Vault; H3 hex binning and WorldPop demand grids are the listed stack for demand modeling.'
 },
 tools: [
 { name: 'H3', url: 'https://github.com/uber/h3' },
 { name: 'Foursquare', url: 'https://developer.foursquare.com' },
 { name: 'Overture Maps', url: 'https://overturemaps.org' },
 ],
 },
 {
 id: 'logistics',
 name: 'Supply Chain & Logistics',
 icon: 'Truck',
 category: 'Society & Economy',
 blurb:
 'Fleet routing, depot and hub location, service-area analysis and network optimization.',
 platform: {
 status: 'partial',
 via: 'Place Intel',
 note: 'PARTIAL: the logistics context section runs today for any point in Place Intel (all keyless): a 15 km Overpass census of mapped warehouses, port land, ferry terminals, freight rail yards and airfields with honest truncation, plus real operations weather (current wind and gusts, 7-day gust and precipitation maximums) and, for coastal points, real marine conditions from the Open-Meteo Marine API (wave height, period, sea surface temperature) with clearly labeled heuristic screening notes. Zero mapped features is reported as zero mapped, not zero reality; no proprietary AIS or fleet feeds are claimed. Depot location scoring, fleet routing and VRP optimization (Valhalla, VROOM, OR-Tools) remain the listed free stack to integrate next.',
 },
 tools: [
 { name: 'Open-Meteo Marine', url: 'https://open-meteo.com/en/docs/marine-weather-api' },
 { name: 'Valhalla', url: 'https://github.com/valhalla/valhalla' },
 { name: 'VROOM', url: 'https://github.com/VROOM-Project/vroom' },
 { name: 'OR-Tools', url: 'https://github.com/google/or-tools' },
 ],
 },
 {
 id: 'insurance',
 name: 'Insurance & Risk',
 icon: 'Umbrella',
 category: 'Society & Economy',
 blurb:
 'Hazard-overlay underwriting, portfolio exposure aggregation, catastrophe-model screening.',
 platform: {
 status: 'partial',
 via: 'Place Intel',
 note: 'PARTIAL: the insurance and risk screening section runs today for any point in Place Intel (all keyless): the 10-year seismicity base rate from USGS FDSN (M4.5+ / M6+ / M7+ counts within 100 km plus the strongest event, aggregated server-side with no truncation), record daily precipitation and wind gusts with dates from the 20-year ERA5 archive via Open-Meteo reduced to annual maxima, and a live hazard overlay (24 h M2.5+ quakes and GDACS events within the request radius) computed from already-fetched data. Everything is labeled as screening from open data: base rates are not forecasts, ERA5 is coarse-grid reanalysis, not an insurer catastrophe model, and nothing here is a quote or coverage decision. Portfolio aggregation, exposure weighting and cat-model screening (CLIMADA, Copernicus EMS) remain the listed free stack to integrate next.',
 },
 tools: [
 { name: 'CLIMADA', url: 'https://github.com/CLIMADA-project/climada' },
 { name: 'Copernicus EMS', url: 'https://emergency.copernicus.eu' },
 { name: 'Open-Meteo', url: 'https://open-meteo.com' },
 ],
 },
 {
 id: 'banking',
 name: 'Banking & Financial',
 icon: 'Landmark',
 category: 'Society & Economy',
 blurb:
 'Branch and ATM network mapping, market demographics, risk context and compliance geography.',
 platform: {
 status: 'partial',
 via: 'Data Library',
 note: 'World Bank indicators, UN statistics and WorldPop demographics are live catalogue sources today; Overture places below map branch and ATM networks openly.',
 },
 tools: [
 { name: 'World Bank', url: 'https://data.worldbank.org' },
 { name: 'Overture Maps', url: 'https://overturemaps.org' },
 ],
 },
 {
 id: 'archaeology',
 name: 'Archaeology & Heritage',
 icon: 'Scroll',
 category: 'Society & Economy',
 blurb:
 'Site gazetteers, excavation-grid mapping, landscape context and heritage-impact screening.',
 platform: {
 status: 'partial',
 via: 'Data Library + Place Intel',
 note: 'Place Intel queries mapped historic features near any point via Overpass today and Earth Time Machine georeferences historical map scans honestly; Pleiades and OpenContext gazetteers below are the next catalogue additions.'
 },
 tools: [
 { name: 'Pleiades', url: 'https://pleiades.stoa.org' },
 { name: 'OpenContext', url: 'https://opencontext.org' },
 { name: 'OpenDroneMap', url: 'https://github.com/OpenDroneMap/ODM' },
 ],
 },
 {
 id: 'tourism',
 name: 'Tourism',
 icon: 'MapPinned',
 category: 'Society & Economy',
 blurb:
 'Attraction and trail mapping, visitor-flow context, itinerary corridors and destination analytics.',
 platform: {
 status: 'partial',
 via: 'Earth Atlas + Place Intel',
 note: 'Place Intel queries mapped attractions, hotels and heritage sites near any point via Overpass today and MAPY pairs the 2D and 3D views; OpenTripMap POI richness and itinerary engines stay the listed open stack.'
 },
 tools: [
 { name: 'OpenTripMap', url: 'https://opentripmap.io/product' },
 { name: 'Overpass', url: 'https://overpass-api.de' },
 { name: 'OpenRouteService', url: 'https://openrouteservice.org' },
 ],
 },

 // ─── Geospatial Science ────────────────────────────────────────────────────
 {
 id: 'remote-sensing',
 name: 'Remote Sensing & Photogrammetry',
 icon: 'Satellite',
 category: 'Geospatial Science',
 blurb:
 'Satellite imagery acquisition and change detection, ortho production, point-cloud and DEM workflows.',
 platform: {
 status: 'live',
 via: 'Earth Time Machine',
 note: 'NASA GIBS daily imagery (MODIS Terra since 2002, VIIRS SNPP since 2015) with date slider, animation and two-date compare runs live today; Landsat and Sentinel archives are in the Data Library catalogue.',
 },
 tools: [
 { name: 'OpenDroneMap', url: 'https://github.com/OpenDroneMap/ODM' },
 { name: 'OpenTopography', url: 'https://opentopography.org' },
 { name: 'Mapillary', url: 'https://www.mapillary.com' },
 ],
 },
 {
 id: 'city-3d',
 name: '3D City Modeling & Digital Twins',
 icon: 'Boxes',
 category: 'Geospatial Science',
 blurb:
 'City-scale 3D models, building volumes, digital-twin visualization and scenario simulation.',
 platform: {
 status: 'live',
 via: 'Earth 3D',
 note: 'Honest state: the CesiumJS globe runs live today on OSM imagery with an ellipsoid (no terrain or buildings) because the ion token was lost: 3D Tiles and 3DCityDB land when it is re-added.',
 },
 tools: [
 { name: 'CesiumJS', url: 'https://cesium.com' },
 { name: '3DCityDB', url: 'https://github.com/3dcitydb/3dcitydb' },
 { name: 'Overture Maps', url: 'https://overturemaps.org' },
 ],
 },
 {
 id: 'indoor',
 name: 'Indoor Mapping',
 icon: 'DoorOpen',
 category: 'Geospatial Science',
 blurb:
 'Floor-plan and indoor routing, positioning context, facility and asset mapping.',
 platform: {
 status: 'partial',
 via: 'Place Intel',
 note: 'PARTIAL: the indoor mapping context section runs today for any point in Place Intel (all keyless): a 10 km Overpass census of mapped airports, hospitals and clinics, malls, stadiums, universities and rail / PT stations (the facility classes indoor workflows start from) with honest truncation, plus a 500 m indoor detail probe counting real OSM indoor schema features (indoor=*, level=*, room=*) and mapped building levels with the deepest observed stack. Zero mapped features is reported as zero mapped, not zero reality; OSM indoor coverage is sparse worldwide and stated as such; no proprietary floor plans or indoor positioning feeds are claimed. Full floor-aware maps, indoor routing and positioning (Simple Indoor Tags, Mapillary imagery, Overture Maps buildings) remain the listed free stack to integrate next.',
 },
 tools: [
 { name: 'OSM Indoor Mapping', url: 'https://wiki.openstreetmap.org/wiki/Indoor_Mapping' },
 { name: 'Mapillary', url: 'https://www.mapillary.com' },
 { name: 'Overture Maps', url: 'https://overturemaps.org' },
 ],
 },
]
