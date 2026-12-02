// EARTH COMMONS: Earth Atlas layer catalog (data-only module).
//
// Consumed by atlas-view.tsx (map wiring) and atlas-layer-panel.tsx (UI).
// Keyless entries carry `tiles`; key-backed entries carry `keyProvider` +
// `tilesWithKey(key)` and only activate when /api/config/public serves that
// key (env var first, then the admin Key Vault, pasting a key upgrades the
// map at runtime, no redeploy).
//
// Tile URL facts verified against each provider (2026-11-21):
// - GIBS MODIS_Terra_Cloud_Fraction_Day serves PNG at GoogleMapsCompatible_Level6
// - GIBS MODIS fire vector tiles 404 upstream -> global fire rasters use
// GOES-East_ABI_FireTemp (keyless) + FIRMS WMS VIIRS 24h (needs MAP_KEY)
// - OpenRailwayMap/OpenInfraMap may be unreachable from datacenter IPs; the
// map surfaces per-source errors honestly instead of hiding them.

import type { HazardKind } from './earth-watch-types'

export type BasemapGroup = 'Standard' | 'Terrain' | 'Satellite' | 'Minimal' | 'Dark' | 'Space'
export type OverlayGroup = 'Reference' | 'Weather' | 'Hazards' | 'Infrastructure' | 'Terrain' | 'Street-level'

export const BASEMAP_GROUPS: BasemapGroup[] = ['Standard', 'Terrain', 'Satellite', 'Minimal', 'Dark', 'Space']
export const OVERLAY_GROUPS: OverlayGroup[] = ['Reference', 'Weather', 'Hazards', 'Infrastructure', 'Terrain', 'Street-level']

/** localStorage key remembering the user's basemap choice. */
export const BASEMAP_STORAGE_KEY = 'ec.atlas.basemap'

/** Theme-driven defaults (used only until the user picks one explicitly).
 * NOTE: CARTO raster tiles now watermark "API KEY REQUIRED" without a key:
 * removed from the catalog; defaults use OSM (keyless) and Stadia (key in vault). */
export const THEME_DEFAULT_BASEMAP: { light: string; dark: string; darkKeyless: string } = {
 light: 'osm',
 dark: 'stadia_alidade_dark',
 darkKeyless: 'esri_imagery',
}

/** Providers whose keys live in /api/config/public (env -> Key Vault). */
export type TileKeyProviders = 'maptiler' | 'stadia' | 'geoapify' | 'tomtom' | 'openweather' | 'firms' | 'mapillary'
export type TileKeys = Partial<Record<TileKeyProviders, string>>

// ------------------------------------------------------------------ attributions

const OSM_ATTR =
 '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
const CARTO_ATTR =
 '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noreferrer">CARTO</a>'
const ESRI_IMAGERY_ATTR =
 'Tiles &copy; Esri: Source: Esri, Maxar, Earthstar Geographics'
const ESRI_TOPO_ATTR = 'Tiles &copy; Esri: Source: Esri, USGS, NOAA'
const ESRI_HILLSHADE_ATTR = 'Hillshade: Esri, USGS, NOAA, NASA | <a href="https://www.arcgis.com/home/item.html?id=1b24d435bd1f4e5f8f2867ec3f5eb2d7" target="_blank" rel="noreferrer">Esri World Hillshade</a>'
const OPENTOPOMAP_ATTR =
 '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors, SRTM | &copy; <a href="https://opentopomap.org" target="_blank" rel="noreferrer">OpenTopoMap</a> (CC-BY-SA)'
const WIKIMEDIA_ATTR =
 '<a href="https://maps.wikimedia.org" target="_blank" rel="noreferrer">Wikimedia maps</a> | Map data &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
const MAPTILER_ATTR =
 '&copy; <a href="https://www.maptiler.com/copyright/" target="_blank" rel="noreferrer">MapTiler</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
const STADIA_ATTR =
 '&copy; <a href="https://stadiamaps.com/" target="_blank" rel="noreferrer">Stadia Maps</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
const STAMEN_ATTR =
 '&copy; <a href="https://stadiamaps.com/" target="_blank" rel="noreferrer">Stadia Maps</a> &copy; <a href="https://stamen.com/" target="_blank" rel="noreferrer">Stamen Design</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
const GEOAPIFY_ATTR =
 '&copy; <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Geoapify</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
const TOMTOM_ATTR =
 '&copy; 2024 <a href="https://www.tomtom.com/" target="_blank" rel="noreferrer">TomTom</a>'
const CYCLOSM_ATTR =
 '&copy; <a href="https://www.cyclosm.org/" target="_blank" rel="noreferrer">CyclOSM</a> | Map data &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
const GIBS_ATTR =
 'Imagery courtesy <a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noreferrer">NASA EOSDIS GIBS</a>'
const RAINVIEWER_ATTR =
 '<a href="https://www.rainviewer.com" target="_blank" rel="noreferrer">RainViewer</a>'
const OWM_ATTR =
 '<a href="https://openweathermap.org/" target="_blank" rel="noreferrer">OpenWeatherMap</a> tile layer'
const FIRMS_ATTR =
 '<a href="https://firms.modaps.eosdis.nasa.gov/" target="_blank" rel="noreferrer">NASA FIRMS</a> active fires (VIIRS S-NPP + NOAA-20, past 24 h)'
const MAPILLARY_ATTR =
 '<a href="https://www.mapillary.com" target="_blank" rel="noreferrer">Mapillary</a> street imagery (CC-BY-SA, © Mapillary contributors)'
const OPENINFRAMAP_ATTR =
 '&copy; <a href="https://openinframap.org" target="_blank" rel="noreferrer">OpenInfraMap</a> (CC-BY), &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
const OPENRAILWAYMAP_ATTR =
 '&copy; <a href="https://www.openrailwaymap.org" target="_blank" rel="noreferrer">OpenRailwayMap</a> (CC-BY-SA), &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
const OPENSEAMAP_ATTR =
 '&copy; <a href="https://www.openseamap.org" target="_blank" rel="noreferrer">OpenSeaMap</a> contributors'
const USGS_ATTR =
 '<a href="https://earthquake.usgs.gov" target="_blank" rel="noreferrer">USGS Earthquake Hazards Program</a>'
const GDACS_ATTR =
 '<a href="https://www.gdacs.org" target="_blank" rel="noreferrer">GDACS</a> (European Commission JRC)'

// ------------------------------------------------------------------ basemaps

export interface BasemapDef {
 id: string
 label: string
 group: BasemapGroup
 /** one-line note shown under the label */
 note: string
 attribution: string
 /** keyless raster tile URL templates; null => needs a key (keyProvider) */
 tiles: string[] | null
 maxZoom: number
 keyless: boolean
 /** present => tiles are built at runtime with the provider key */
 keyProvider?: TileKeyProviders
 tilesWithKey?: (key: string) => string[]
 /** preview dot color (earth palette) */
 dot: string
}

export const BASEMAPS: BasemapDef[] = [
 // ---- Standard
 {
 id: 'osm',
 label: 'OSM Standard',
 group: 'Standard',
 note: 'OpenStreetMap raster, keyless, ODbL',
 attribution: OSM_ATTR,
 tiles: ['https://a.tile.openstreetmap.org/{z}/{x}/{y}.png', 'https://b.tile.openstreetmap.org/{z}/{x}/{y}.png', 'https://c.tile.openstreetmap.org/{z}/{x}/{y}.png'],
 maxZoom: 19,
 keyless: true,
 dot: '#eae6da',
 },
 {
 id: 'esri_topo',
 label: 'Esri World Topo',
 group: 'Standard',
 note: 'Esri topographic, keyless',
 attribution: ESRI_TOPO_ATTR,
 tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}'],
 maxZoom: 19,
 keyless: true,
 dot: '#dfe3d0',
 },
 {
 id: 'wikimedia',
 label: 'Wikimedia',
 group: 'Standard',
 note: 'Wikimedia intl style, shared IPs may be throttled (429)',
 attribution: WIKIMEDIA_ATTR,
 tiles: ['https://maps.wikimedia.org/osm-intl/{z}/{x}/{y}.png'],
 maxZoom: 19,
 keyless: true,
 dot: '#f4f2ec',
 },
 {
 id: 'cyclosm',
 label: 'CyclOSM',
 group: 'Standard',
 note: 'Cycling-oriented OSM style, keyless',
 attribution: CYCLOSM_ATTR,
 tiles: [
 'https://a.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png',
 'https://b.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png',
 'https://c.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png',
 ],
 maxZoom: 19,
 keyless: true,
 dot: '#e0e8d8',
 },
 {
 id: 'maptiler_streets',
 label: 'Streets (MapTiler)',
 group: 'Standard',
 note: 'Vector-style raster, needs key',
 attribution: MAPTILER_ATTR,
 tiles: null,
 maxZoom: 18,
 keyless: false,
 keyProvider: 'maptiler',
 tilesWithKey: (key) => [`https://api.maptiler.com/maps/streets-v4/{z}/{x}/{y}.png?key=${encodeURIComponent(key)}`],
 dot: '#e9e4d8',
 },
 {
 id: 'stadia_alidade',
 label: 'Alidade Smooth (Stadia)',
 group: 'Standard',
 note: 'Clean modern style, needs key',
 attribution: STADIA_ATTR,
 tiles: null,
 maxZoom: 18,
 keyless: false,
 keyProvider: 'stadia',
 tilesWithKey: (key) => [`https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}.png?api_key=${encodeURIComponent(key)}`],
 dot: '#f0efe9',
 },
 {
 id: 'tomtom_streets',
 label: 'TomTom Streets',
 group: 'Standard',
 note: 'Commercial-grade cartography, needs key',
 attribution: TOMTOM_ATTR,
 tiles: null,
 maxZoom: 20,
 keyless: false,
 keyProvider: 'tomtom',
 // TomTom uses {z}/{y}/{x} order, note the y before x
 tilesWithKey: (key) => [`https://api.tomtom.com/map/1/tile/basic/main/{z}/{y}/{x}.png?key=${encodeURIComponent(key)}`],
 dot: '#e6e2da',
 },
 // ---- Terrain
 {
 id: 'opentopomap',
 label: 'OpenTopoMap',
 group: 'Terrain',
 note: 'Contour terrain, rate-limited, be gentle',
 attribution: OPENTOPOMAP_ATTR,
 tiles: ['https://a.tile.opentopomap.org/{z}/{x}/{y}.png', 'https://b.tile.opentopomap.org/{z}/{x}/{y}.png', 'https://c.tile.opentopomap.org/{z}/{x}/{y}.png'],
 maxZoom: 17,
 keyless: true,
 dot: '#e7ddc4',
 },
 {
 id: 'maptiler_outdoor',
 label: 'Outdoor (MapTiler)',
 group: 'Terrain',
 note: 'Hiking style, needs key',
 attribution: MAPTILER_ATTR,
 tiles: null,
 maxZoom: 18,
 keyless: false,
 keyProvider: 'maptiler',
 tilesWithKey: (key) => [`https://api.maptiler.com/maps/outdoor-v4/{z}/{x}/{y}.png?key=${encodeURIComponent(key)}`],
 dot: '#e2dfc6',
 },
 {
 id: 'stamen_terrain',
 label: 'Stamen Terrain (Stadia)',
 group: 'Terrain',
 note: 'Classic hillshade terrain look, needs key',
 attribution: STAMEN_ATTR,
 tiles: null,
 maxZoom: 18,
 keyless: false,
 keyProvider: 'stadia',
 tilesWithKey: (key) => [`https://tiles.stadiamaps.com/tiles/stamen_terrain/{z}/{x}/{y}.png?api_key=${encodeURIComponent(key)}`],
 dot: '#e5dcc3',
 },
 // ---- Satellite
 {
 id: 'esri_imagery',
 label: 'Esri World Imagery',
 group: 'Satellite',
 note: 'High-res satellite, keyless',
 attribution: ESRI_IMAGERY_ATTR,
 tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
 maxZoom: 19,
 keyless: true,
 dot: '#414d38',
 },
 {
 id: 'maptiler_satellite',
 label: 'Satellite (MapTiler)',
 group: 'Satellite',
 note: 'Global imagery, needs key',
 attribution: MAPTILER_ATTR,
 tiles: null,
 maxZoom: 18,
 keyless: false,
 keyProvider: 'maptiler',
 tilesWithKey: (key) => [`https://api.maptiler.com/maps/satellite/{z}/{x}/{y}.jpg?key=${encodeURIComponent(key)}`],
 dot: '#38402f',
 },
 // ---- Minimal
 {
 id: 'geoapify_positron',
 label: 'Positron (Geoapify)',
 group: 'Minimal',
 note: 'Light minimal alt, needs key',
 attribution: GEOAPIFY_ATTR,
 tiles: null,
 maxZoom: 19,
 keyless: false,
 keyProvider: 'geoapify',
 tilesWithKey: (key) => [`https://maps.geoapify.com/v1/tile/positron/{z}/{x}/{y}.png?apiKey=${encodeURIComponent(key)}`],
 dot: '#efefec',
 },
 // ---- Dark
 {
 id: 'stadia_alidade_dark',
 label: 'Alidade Dark (Stadia)',
 group: 'Dark',
 note: 'Dark with subtle terrain, key in vault',
 attribution: STADIA_ATTR,
 tiles: null,
 maxZoom: 18,
 keyless: false,
 keyProvider: 'stadia',
 tilesWithKey: (key) => [`https://tiles.stadiamaps.com/tiles/alidade_smooth_dark/{z}/{x}/{y}.png?api_key=${encodeURIComponent(key)}`],
 dot: '#14161a',
 },
 {
 id: 'geoapify_dark',
 label: 'Dark Matter (Geoapify)',
 group: 'Dark',
 note: 'Dark minimal alt, needs key',
 attribution: GEOAPIFY_ATTR,
 tiles: null,
 maxZoom: 19,
 keyless: false,
 keyProvider: 'geoapify',
 tilesWithKey: (key) => [`https://maps.geoapify.com/v1/tile/dark-matter/{z}/{x}/{y}.png?apiKey=${encodeURIComponent(key)}`],
 dot: '#16181b',
 },
 {
 id: 'maptiler_terraindark',
 label: 'Terrain-Dark (MapTiler)',
 group: 'Dark',
 note: 'Dark terrain shading, needs key',
 attribution: MAPTILER_ATTR,
 tiles: null,
 maxZoom: 18,
 keyless: false,
 keyProvider: 'maptiler',
 tilesWithKey: (key) => [`https://api.maptiler.com/maps/dark/{z}/{x}/{y}.png?key=${encodeURIComponent(key)}`],
 dot: '#1c1f22',
 },
 // ---- Space
 {
 id: 'gibs_bluemarble',
 label: 'Blue Marble (NASA)',
 group: 'Space',
 note: 'GIBS next-generation mosaic, keyless',
 attribution: GIBS_ATTR,
 tiles: ['/api/tiles/gibs?layer=blue_marble&z={z}&x={x}&y={y}'],
 maxZoom: 8,
 keyless: true,
 dot: '#2c3a42',
 },
 {
 id: 'gibs_viirs',
 label: 'VIIRS Daily (NASA)',
 group: 'Space',
 note: "Yesterday's true color, daily, keyless",
 attribution: GIBS_ATTR,
 // NOTE: the legacy `best` snapshot layer (VIIRS_SNPP_...) is frozen upstream
 // (404 since 2026-04-28); the live daily mosaic is NOAA-20 v2.1 in the nrt snapshot.
 tiles: ['/api/tiles/gibs?layer=viirs_noaa20&date=' + yesterdayUTC() + '&z={z}&x={x}&y={y}'],
 maxZoom: 9,
 keyless: true,
 dot: '#333d33',
 },
]

/** Basemap definition lookup. */
export function basemapById(id: string): BasemapDef | undefined {
 return BASEMAPS.find((b) => b.id === id)
}

// ------------------------------------------------------------------ overlays

export type OverlayKind = 'raster' | 'reference' | 'events' | 'rain' | 'mapillary'

export interface OverlayDef {
 id: string
 label: string
 group: OverlayGroup
 kind: OverlayKind
 note: string
 attribution: string
 keyless: boolean
 /** LIVE = refreshes on its own (radar / daily / feed); STATIC = fixed cartography */
 live: boolean
 defaultOpacity: number
 /** keyless raster tile templates (raster kind); GIBS layers take a UTC date */
 tiles?: (dateUTC: string) => string[]
 /** key-backed raster tiles (raster kind), registered only when the key resolves */
 keyProvider?: TileKeyProviders
 tilesWithKey?: (key: string) => string[]
 maxZoom?: number
 /** events kind: which hazard kinds this row renders from /api/watch/events */
 eventsKinds?: HazardKind[]
 /** row accent + legend dot color */
 dot: string
 /** legend hint dots shown in the panel */
 legend?: { color: string; label: string }[]
}

export const OVERLAYS: OverlayDef[] = [
 // ---- Reference (existing Natural Earth layers, kept feature-parity)
 {
 id: 'ne_countries',
 label: 'Country borders',
 group: 'Reference',
 kind: 'reference',
 note: 'Natural Earth 110m, public domain',
 attribution: 'Natural Earth (naturalearthdata.com)',
 keyless: true,
 live: false,
 defaultOpacity: 1,
 dot: '#2f5e3c',
 },
 {
 id: 'ne_places',
 label: 'Major cities',
 group: 'Reference',
 kind: 'reference',
 note: 'Natural Earth populated places',
 attribution: 'Natural Earth (naturalearthdata.com)',
 keyless: true,
 live: false,
 defaultOpacity: 1,
 dot: '#b4632c',
 },
 // ---- Weather
 {
 id: 'rain',
 label: 'Rain radar (animated)',
 group: 'Weather',
 kind: 'rain',
 note: 'RainViewer past 6 frames + nowcast, animated',
 attribution: RAINVIEWER_ATTR,
 keyless: true,
 live: true,
 defaultOpacity: 0.55,
 dot: '#2f9e5f',
 legend: [
 { color: '#7ac665', label: 'light' },
 { color: '#f5c342', label: 'moderate' },
 { color: '#d33a2f', label: 'heavy' },
 ],
 },
 {
 id: 'owm_precip',
 label: 'Precipitation (OWM)',
 group: 'Weather',
 kind: 'raster',
 note: 'Live precipitation intensity: OpenWeatherMap tiles',
 attribution: OWM_ATTR,
 keyless: false,
 live: true,
 keyProvider: 'openweather',
 tilesWithKey: (key) => [`https://tile.openweathermap.org/map/precipitation_new/{z}/{x}/{y}.png?appid=${encodeURIComponent(key)}`],
 defaultOpacity: 0.6,
 maxZoom: 18,
 dot: '#1d7fd4',
 legend: [
 { color: '#7ac665', label: 'light' },
 { color: '#f5c342', label: 'moderate' },
 { color: '#d33a2f', label: 'heavy' },
 ],
 },
 {
 id: 'owm_clouds',
 label: 'Clouds (OWM)',
 group: 'Weather',
 kind: 'raster',
 note: 'Live cloud cover: OpenWeatherMap tiles',
 attribution: OWM_ATTR,
 keyless: false,
 live: true,
 keyProvider: 'openweather',
 tilesWithKey: (key) => [`https://tile.openweathermap.org/map/clouds_new/{z}/{x}/{y}.png?appid=${encodeURIComponent(key)}`],
 defaultOpacity: 0.5,
 maxZoom: 18,
 dot: '#8b8f96',
 legend: [{ color: '#c9cdd3', label: 'cloud cover' }],
 },
 {
 id: 'owm_temp',
 label: 'Temperature (OWM)',
 group: 'Weather',
 kind: 'raster',
 note: 'Live surface temperature: OpenWeatherMap tiles',
 attribution: OWM_ATTR,
 keyless: false,
 live: true,
 keyProvider: 'openweather',
 tilesWithKey: (key) => [`https://tile.openweathermap.org/map/temp_new/{z}/{x}/{y}.png?appid=${encodeURIComponent(key)}`],
 defaultOpacity: 0.45,
 maxZoom: 18,
 dot: '#d97706',
 legend: [
 { color: '#2dd4bf', label: 'cold' },
 { color: '#fbbf24', label: 'warm' },
 { color: '#dc2626', label: 'hot' },
 ],
 },
 {
 id: 'owm_wind',
 label: 'Wind (OWM)',
 group: 'Weather',
 kind: 'raster',
 note: 'Live wind speed field: OpenWeatherMap tiles',
 attribution: OWM_ATTR,
 keyless: false,
 live: true,
 keyProvider: 'openweather',
 tilesWithKey: (key) => [`https://tile.openweathermap.org/map/wind_new/{z}/{x}/{y}.png?appid=${encodeURIComponent(key)}`],
 defaultOpacity: 0.45,
 maxZoom: 18,
 dot: '#0d9488',
 legend: [{ color: '#5eead4', label: 'speed gradient' }],
 },
 {
 id: 'owm_pressure',
 label: 'Pressure (OWM)',
 group: 'Weather',
 kind: 'raster',
 note: 'Live sea-level pressure isobars: OpenWeatherMap tiles',
 attribution: OWM_ATTR,
 keyless: false,
 live: true,
 keyProvider: 'openweather',
 tilesWithKey: (key) => [`https://tile.openweathermap.org/map/pressure_new/{z}/{x}/{y}.png?appid=${encodeURIComponent(key)}`],
 defaultOpacity: 0.45,
 maxZoom: 18,
 dot: '#7c3aed',
 legend: [{ color: '#c4b5fd', label: 'isobars (hPa)' }],
 },
 {
 id: 'owm_snow',
 label: 'Snow (OWM)',
 group: 'Weather',
 kind: 'raster',
 note: 'Live snow cover: OpenWeatherMap tiles',
 attribution: OWM_ATTR,
 keyless: false,
 live: true,
 keyProvider: 'openweather',
 tilesWithKey: (key) => [`https://tile.openweathermap.org/map/snow_new/{z}/{x}/{y}.png?appid=${encodeURIComponent(key)}`],
 defaultOpacity: 0.6,
 maxZoom: 18,
 dot: '#94a3b8',
 legend: [{ color: '#e2e8f0', label: 'snow' }],
 },
 {
 id: 'cloud',
 label: 'Cloud cover (MODIS Terra)',
 group: 'Weather',
 kind: 'raster',
 note: 'Daily cloud fraction, yesterday (UTC)',
 attribution: GIBS_ATTR,
 keyless: true,
 live: true,
 defaultOpacity: 0.6,
 maxZoom: 6,
 tiles: (dateUTC) => [
 `/api/tiles/gibs?layer=cloud_fraction&date=${dateUTC}&z={z}&x={x}&y={y}`,
 ],
 dot: '#8b8f96',
 legend: [{ color: '#c9cdd3', label: 'cloud fraction' }],
 },
 // ---- Hazards
 {
 id: 'quakes',
 label: 'Earthquakes 24h (M2.5+)',
 group: 'Hazards',
 kind: 'events',
 note: 'USGS feed via server proxy, sized by magnitude',
 attribution: USGS_ATTR,
 keyless: true,
 live: true,
 defaultOpacity: 0.9,
 eventsKinds: ['earthquake'],
 dot: '#f59e0b',
 legend: [
 { color: '#f59e0b', label: 'M2.5' },
 { color: '#f97316', label: 'M5' },
 { color: '#dc2626', label: 'M7+' },
 ],
 },
 {
 id: 'fires',
 label: 'Active fires (GOES-East)',
 group: 'Hazards',
 kind: 'raster',
 note: 'Fire temperature, daily: GOES-East disk (Americas & Atlantic). GIBS MODIS fire vectors are dead upstream (404).',
 attribution: GIBS_ATTR + ' (GOES-East ABI)',
 keyless: true,
 live: true,
 defaultOpacity: 0.9,
 maxZoom: 7,
 tiles: (dateUTC) => [
 `/api/tiles/gibs?layer=goes_fire&date=${dateUTC}&z={z}&x={x}&y={y}`,
 ],
 dot: '#ea580c',
 legend: [{ color: '#ff4d1c', label: 'fire temperature' }],
 },
 {
 id: 'firms_fires',
 label: 'Active fires (FIRMS VIIRS)',
 group: 'Hazards',
 note: 'Global VIIRS hotspots, past 24 h, via WMS, needs FIRMS MAP_KEY',
 attribution: FIRMS_ATTR,
 kind: 'raster',
 keyless: false,
 live: true,
 keyProvider: 'firms',
 tilesWithKey: (key) => [
 `https://firms.modaps.eosdis.nasa.gov/mapserver/wms/fires/${encodeURIComponent(key)}?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=VIIRS_SNPP_NRT_24h%2CVIIRS_NOAA20_NRT_24h&STYLES=&FORMAT=image%2Fpng&TRANSPARENT=true&SRS=EPSG%3A3857&WIDTH=256&HEIGHT=256&BBOX={bbox-epsg-3857}`,
 ],
 defaultOpacity: 0.85,
 dot: '#ff4d00',
 legend: [
 { color: '#ff4d00', label: 'S-NPP hotspot' },
 { color: '#ffb700', label: 'NOAA-20 hotspot' },
 ],
 },
 {
 id: 'gdacs',
 label: 'GDACS disaster alerts',
 group: 'Hazards',
 kind: 'events',
 note: 'Volcanoes, floods, cyclones, wildfires, droughts, live alert feed',
 attribution: GDACS_ATTR,
 keyless: true,
 live: true,
 defaultOpacity: 0.9,
 eventsKinds: ['volcano', 'flood', 'cyclone', 'wildfire', 'drought'],
 dot: '#dc2626',
 legend: [
 { color: '#dc2626', label: 'volcano' },
 { color: '#f97316', label: 'flood' },
 { color: '#e11d48', label: 'cyclone' },
 { color: '#ea580c', label: 'wildfire' },
 { color: '#a16207', label: 'drought' },
 ],
 },
 // ---- Infrastructure
 {
 id: 'power',
 label: 'Power grid',
 group: 'Infrastructure',
 kind: 'raster',
 note: 'Lines, substations, plants (OpenInfraMap)',
 attribution: OPENINFRAMAP_ATTR,
 keyless: true,
 live: false,
 defaultOpacity: 0.7,
 maxZoom: 19,
 tiles: () => ['https://tiles.openinframap.org/power/{z}/{x}/{y}.png'],
 dot: '#eab308',
 },
 {
 id: 'pipelines',
 label: 'Pipelines',
 group: 'Infrastructure',
 kind: 'raster',
 note: 'Oil & gas pipelines (OpenInfraMap)',
 attribution: OPENINFRAMAP_ATTR,
 keyless: true,
 live: false,
 defaultOpacity: 0.7,
 maxZoom: 19,
 tiles: () => ['https://tiles.openinframap.org/pipelines/{z}/{x}/{y}.png'],
 dot: '#f97316',
 },
 {
 id: 'railways',
 label: 'Railways',
 group: 'Infrastructure',
 kind: 'raster',
 note: 'Global rail network (OpenRailwayMap standard style, z≤19)',
 attribution: OPENRAILWAYMAP_ATTR,
 keyless: true,
 live: false,
 defaultOpacity: 0.75,
 maxZoom: 19,
 // OpenRailwayMap now requires the style name in the tile path
 // (verified /standard/ 200 on 2026-11-21; bare path 404s).
 tiles: () => [
 'https://a.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png',
 'https://b.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png',
 'https://c.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png',
 ],
 dot: '#d97706',
 },
 {
 id: 'seamark',
 label: 'Sea marks (nautical)',
 group: 'Infrastructure',
 kind: 'raster',
 note: 'Buoys, lights, hazards, designed for nautical use',
 attribution: OPENSEAMAP_ATTR,
 keyless: true,
 live: false,
 defaultOpacity: 0.85,
 maxZoom: 18,
 tiles: () => ['https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png'],
 dot: '#0f766e',
 },
 // ---- Terrain
 {
 id: 'hillshade',
 label: 'World hillshade',
 group: 'Terrain',
 kind: 'raster',
 note: 'Classic 3D terrain shading, works over any base',
 attribution: ESRI_HILLSHADE_ATTR,
 keyless: true,
 live: false,
 defaultOpacity: 0.35,
 maxZoom: 16,
 tiles: () => ['https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}'],
 dot: '#a8a29e',
 },
 // ---- Street-level
 {
 id: 'mapillary',
 label: 'Street photos (Mapillary)',
 group: 'Street-level',
 kind: 'mapillary',
 note: 'Crowdsourced street-level imagery, click a dot for the photo. Needs Mapillary token.',
 attribution: MAPILLARY_ATTR,
 keyless: false,
 live: false,
 defaultOpacity: 0.9,
 dot: '#059669',
 legend: [{ color: '#059669', label: 'photo location' }],
 },
]

/** Overlay definition lookup. */
export function overlayById(id: string): OverlayDef | undefined {
 return OVERLAYS.find((o) => o.id === id)
}

// ------------------------------------------------------------------ volcano spotlight

export interface VolcanoSpot {
 id: string
 name: string
 region: string
 lng: number
 lat: number
 zoom: number
 /** honest one-liner shown in the toast */
 note: string
}

/** Quick-jump presets for the "Volcano spotlight" bar (coordinates: Smithsonian GVP). */
export const VOLCANO_SPOTS: VolcanoSpot[] = [
 { id: 'etna', name: 'Etna', region: 'Italy', lng: 14.997, lat: 37.751, zoom: 10, note: 'Europe\u2019s most active volcano, near-continuous Strombolian activity; eruptions are monitored, not predictable.' },
 { id: 'stromboli', name: 'Stromboli', region: 'Italy', lng: 15.213, lat: 38.789, zoom: 11, note: 'The "lighthouse of the Mediterranean", persistent mild explosions for centuries.' },
 { id: 'kilauea', name: 'K\u012blauea', region: 'Hawai\u2018i, USA', lng: -155.287, lat: 19.407, zoom: 10, note: 'One of the world\u2019s most active shield volcanoes; HVO monitors it in real time.' },
 { id: 'popocatepetl', name: 'Popocat\u00e9petl', region: 'Mexico', lng: -98.628, lat: 19.023, zoom: 10, note: 'Very active stratovolcano near Mexico City: 20M+ people in ashfall range.' },
 { id: 'sakurajima', name: 'Sakurajima', region: 'Japan', lng: 130.658, lat: 31.585, zoom: 11, note: 'Near-daily explosive eruptions; Kagoshima city lives with regular ashfall.' },
 { id: 'fuji', name: 'Fuji', region: 'Japan', lng: 138.727, lat: 35.361, zoom: 10, note: 'Dormant since 1707 but closely watched, a re-awakening would threaten Tokyo metro.' },
 { id: 'eyjafjallajokull', name: 'Eyjafjallaj\u00f6kull', region: 'Iceland', lng: -19.62, lat: 63.631, zoom: 10, note: 'Its 2010 ash cloud halted European aviation for a week.' },
 { id: 'merapi', name: 'Merapi', region: 'Indonesia', lng: 110.442, lat: -7.541, zoom: 11, note: 'Dangerously active near Yogyakarta, pyroclastic flows are the main hazard.' },
 { id: 'krakatau', name: 'Krakatau', region: 'Indonesia', lng: 105.423, lat: -6.102, zoom: 11, note: '1883 explosion was the loudest sound in recorded history; Anak Krakatau\u2019s 2018 collapse triggered a deadly tsunami.' },
 { id: 'yellowstone', name: 'Yellowstone', region: 'Wyoming, USA', lng: -110.588, lat: 44.428, zoom: 9, note: 'Restless supervolcano caldera, hydrothermal activity, geysers and earthquakes; no eruption is expected or predictable.' },
 { id: 'ertaale', name: 'Erta Ale', region: 'Ethiopia', lng: 40.67, lat: 13.601, zoom: 11, note: '"Smoking mountain", one of Earth\u2019s few persistent lava lakes.' },
 { id: 'villarrica', name: 'Villarrica', region: 'Chile', lng: -71.93, lat: -39.42, zoom: 11, note: 'Glaciated stratovolcano with an open lava lake and near-constant glow.' },
]

// ------------------------------------------------------------------ helpers

/** Yesterday's date in UTC as YYYY-MM-DD (GIBS "latest complete day"). */
export function yesterdayUTC(): string {
 return new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)
}

/** Distinct colors for GDACS kinds (shared by map layers + popups). */
export const GDACS_COLORS: Record<string, string> = {
 volcano: '#dc2626',
 flood: '#f97316',
 cyclone: '#e11d48',
 wildfire: '#ea580c',
 drought: '#a16207',
}
