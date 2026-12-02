// EARTH COMMONS: Key Vault integrations catalog (server + client shared).
//
// One entry per external API the platform can use. `envVar` is ONLY set for
// names that actually appear in this codebase or .env files (verified via
// `grep -rhoE 'process.env.[A-Z_]+' src/ | sort -u` on 2026-11-21) so runtime
// resolution in src/lib/keys.ts matches the code exactly. Services without an
// env var today resolve exclusively from the IntegrationKey table (Key Vault).
//
// `docsUrl` points at the real signup / key-management page for each provider.
// `freeTier` is the honest published tier at authoring time, verify before
// spending quota. `clientSide: true` marks tokens that are safe to expose in
// the browser (map tiles / globe); those are surfaced via /api/config/public.
// `testHint` explains what the Test button does, or how to exercise the key
// manually when no automatic provider ping exists.

export interface CatalogEntry {
 service: string;
 name: string;
 category: string;
 envVar?: string;
 /** legacy/alternate env var names that also resolve (checked after envVar) */
 altEnvVars?: string[];
 docsUrl: string;
 freeTier: string;
 clientSide?: boolean;
 testHint: string;
}

export const CATALOG: CatalogEntry[] = [
 // ---------- Basemaps ----------
 {
 service: "maptiler",
 name: "MapTiler",
 category: "Basemaps",
 envVar: "NEXT_PUBLIC_MAPTILER_KEY",
 altEnvVars: ["MAPTILER_KEY"],
 docsUrl: "https://cloud.maptiler.com/auth/signup",
 freeTier: "Free plan: 100k map views/mo + 5k geocoding requests (dev use, attribution required).",
 clientSide: true,
 testHint: "Ping api.maptiler.com tiles.json for the streets style, a 200 proves the key is valid.",
 },
 {
 service: "cesium_ion",
 name: "Cesium ion",
 category: "Basemaps",
 envVar: "NEXT_PUBLIC_CESIUM_ION_TOKEN",
 docsUrl: "https://ion.cesium.com/signup",
 freeTier: "Free tier: 5 GB of hosted assets + 500 streaming tokens worth of monthly usage for individuals.",
 clientSide: true,
 testHint: "GET ion.cesium.com/api/v1/assets with the token as Bearer, lists your hosted assets.",
 },

 {
 service: "stadia",
 name: "Stadia Maps",
 category: "Basemaps",
 envVar: "STADIA_API_KEY",
 docsUrl: "https://client.stadiamaps.com/signup/",
 freeTier: "Free tier: 200k tile loads/mo for non-commercial dev (alidade + stamen styles).",
 clientSide: true,
 testHint: "Fetches one alidade_smooth tile with the api_key: 200 PNG proves the key.",
 },
 {
 service: "geoapify",
 name: "Geoapify",
 category: "Basemaps",
 envVar: "GEOAPIFY_API_KEY",
 docsUrl: "https://www.geoapify.com/pricing/",
 freeTier: "Free: 3,000 geocoding credits/day + positron/dark-matter raster tiles (non-commercial attribution).",
 clientSide: true,
 testHint: "Geocoding ping for 'Karachi': 200 JSON proves the apiKey.",
 },
 {
 service: "tomtom",
 name: "TomTom",
 category: "Basemaps",
 envVar: "TOMTOM_API_KEY",
 docsUrl: "https://developer.tomtom.com/user/register",
 freeTier: "Free tier: 2,500 non-commercial requests/day (maps tiles, search, traffic).",
 clientSide: true,
 testHint: "Geocode ping for 'Karachi': 200 JSON proves the key.",
 },
 {
 service: "mapillary",
 name: "Mapillary (street imagery)",
 category: "Basemaps",
 envVar: "MAPILLARY_TOKEN",
 docsUrl: "https://www.mapillary.com/dashboard/developers",
 freeTier: "Free developer token: street-level photo tiles + graph API (non-commercial attribution).",
 clientSide: true,
 testHint: "GET graph.mapillary.com/me with the token: 200 proves the identity.",
 },

 // ---------- Weather ----------
 {
 service: "openweather",
 name: "OpenWeatherMap",
 category: "Weather",
 envVar: "OPENWEATHER_API_KEY",
 clientSide: true,
 docsUrl: "https://home.openweathermap.org/users/sign_up",
 freeTier: "Free plan: 60 calls/min, 1M calls/mo; current weather + 5-day forecast (new keys take ~10 min to 2 h to activate).",
 testHint: "Current-weather ping for Karachi: 200 proves the key works (401 = not activated yet).",
 },
 {
 service: "tomorrow_io",
 name: "Tomorrow.io",
 category: "Weather",
 envVar: "TOMORROW_IO_API_KEY",
 docsUrl: "https://app.tomorrow.io/signup",
 freeTier: "Free tier: 500 API calls/day, 25 requests/hour across core weather timelines.",
 testHint: "No automatic test, save the key and exercise a weather feature that uses it.",
 },
 {
 service: "weatherapi_com",
 name: "WeatherAPI.com",
 category: "Weather",
 envVar: "WEATHERAPI_COM_KEY",
 docsUrl: "https://www.weatherapi.com/signup.aspx",
 freeTier: "Free plan: 1M calls/month, 5k/day ceiling on free key.",
 testHint: "No automatic test, save the key and exercise a weather feature that uses it.",
 },
 {
 service: "visualcrossing",
 name: "Visual Crossing",
 category: "Weather",
 envVar: "VISUAL_CROSSING_API_KEY",
 docsUrl: "https://www.visualcrossing.com/sign-up",
 freeTier: "Free tier: 1,000 records/day of timeline weather + history queries.",
 testHint: "No automatic test, save the key and exercise a weather feature that uses it.",
 },
 {
 service: "accuweather",
 name: "AccuWeather",
 category: "Weather",
 envVar: "ACCUWEATHER_API_KEY",
 docsUrl: "https://developer.accuweather.com/user/register",
 freeTier: "Limited free plan: 50 calls/day (locations + 1-day forecasts) for non-commercial use.",
 testHint: "No automatic test, save the key and exercise a weather feature that uses it.",
 },
 {
 service: "pirateweather",
 name: "Pirate Weather",
 category: "Weather",
 envVar: "PIRATE_WEATHER_API_KEY",
 docsUrl: "https://pirate-weather.apiable.io/",
 freeTier: "Free tier: 20k calls/month (open-source Dark Sky replacement).",
 testHint: "No automatic test, save the key and exercise a weather feature that uses it.",
 },
 {
 service: "meteosource",
 name: "Meteosource",
 category: "Weather",
 envVar: "METEOSOURCE_API_KEY",
 docsUrl: "https://www.meteosource.com/",
 freeTier: "Free plan: 400 calls/day (point forecasts) for testing.",
 testHint: "No automatic test, save the key and exercise a weather feature that uses it.",
 },

 // ---------- Hazards ----------
 {
 service: "firms",
 name: "NASA FIRMS (fires)",
 category: "Hazards",
 envVar: "NASA_FIRMS_MAP_KEY",
 docsUrl: "https://firms.modaps.eosdis.nasa.gov/api/map_key/",
 freeTier: "Free MAP_KEY for active-fire/hotspot data after NASA Earthdata login; fair-use limits apply.",
 clientSide: true,
 testHint: "Fetches a tiny VIIRS area CSV over a Karachi bbox, a CSV header proves the MAP_KEY.",
 },
 {
 service: "otx",
 name: "AlienVault OTX (threat intel)",
 category: "Hazards",
 envVar: "OTX_API_KEY",
 docsUrl: "https://otx.alienvault.com/",
 freeTier: "Free OTX account key: pulses, indicators, subscribed threat intel (fair use).",
 testHint: "GET /api/v1/pulses/subscribed with X-OTX-API-KEY: 200 proves the key.",
 },
 {
 service: "shodan",
 name: "Shodan (device search)",
 category: "Hazards",
 docsUrl: "https://github.com/picatz/shodanz",
 freeTier: "Free Shodan account key (basic search); academic/non-commercial tiers exist.",
 testHint: "No key delivered yet, owner can paste one via Edit when available.",
 },

 // ---------- Satellite ----------
 {
 service: "earthdata",
 name: "NASA Earthdata",
 category: "Satellite",
 envVar: "NASA_EARTHDATA_TOKEN",
 docsUrl: "https://urs.earthdata.nasa.gov/users/new",
 freeTier: "Free: Earthdata Login account gives full CMR search + EDL data access (no paid tier exists).",
 testHint: "No automatic test (EDL JWT), exercise a satellite-data feature that uses it.",
 },

 // ---------- Terrain ----------
 {
 service: "opentopography",
 name: "OpenTopography",
 category: "Terrain",
 envVar: "OPENTOPOGRAPHY_API_KEY",
 docsUrl: "https://portal.opentopography.org/",
 freeTier: "Free API key for registered users (DEM downloads + Global Product API); quota tied to your account.",
 testHint: "USGS DEM products ping over a Karachi bbox: 200 JSON proves the API_Key is accepted.",
 },

 // ---------- Environment ----------
 {
 service: "globalforestwatch",
 name: "Global Forest Watch",
 category: "Environment",
 envVar: "GFW_API_TOKEN",
 docsUrl: "https://www.globalforestwatch.org/",
 freeTier: "GFW API token (free on request): forest-change datasets + analysis endpoints.",
 testHint: "GET data-api.globalforestwatch.org with the Bearer token: 200 proves it.",
 },
 {
 service: "openaq",
 name: "OpenAQ (air quality)",
 category: "Environment",
 docsUrl: "https://explore.openaq.org/account",
 freeTier: "Free API key: v3 data access with rate-limited requests (measurements, locations, averages).",
 testHint: "GET api.openaq.org/v3/locations with X-API-Key: 200 proves the key.",
 },
 {
 service: "wdpa",
 name: "WDPA (Protected Planet)",
 category: "Environment",
 docsUrl: "https://api.protectedplanet.net/",
 freeTier: "Free API token on request for non-commercial protected-area queries.",
 testHint: "No automatic test, save the key and exercise a protected-area feature that uses it.",
 },
 {
 service: "ambee",
 name: "Ambee",
 category: "Environment",
 docsUrl: "https://getambee.com/",
 freeTier: "Free sandbox plan: limited daily calls for air quality/pollen endpoints.",
 testHint: "No automatic test, save the key and exercise an environment feature that uses it.",
 },

 // ---------- Telecom ----------
 {
 service: "opencellid",
 name: "OpenCelliD",
 category: "Telecom",
 envVar: "OPENCELLID_API_KEY",
 docsUrl: "https://www.opencellid.org/",
 freeTier: "Free community tier: 1 API request/second for cell-tower lookups (requires active token).",
 testHint: "No automatic test, save the key and exercise a cell-tower feature that uses it.",
 },

 // ---------- Energy ----------
 {
 service: "nrel",
 name: "NREL (energy)",
 category: "Energy",
 docsUrl: "https://developer.nrel.gov/signup/",
 freeTier: "Free API key: 1,000 calls/hour across solar/wind/resource endpoints.",
 testHint: "Solar-resource ping for Karachi coords: 200 proves the api_key.",
 },

 // ---------- Climate ----------
 {
 service: "noaa_cdo",
 name: "NOAA CDO (climate)",
 category: "Climate",
 docsUrl: "https://www.ncdc.noaa.gov/cdo-web/token",
 freeTier: "Free token: 5 requests/second, 10k/day for historical climate records (GHCN etc.).",
 testHint: "No automatic test, save the key and exercise a climate feature that uses it.",
 },
 {
 service: "copernicus_cds",
 name: "Copernicus CDS (ERA5)",
 category: "Climate",
 docsUrl: "https://cds.climate.copernicus.eu/how-to-api",
 freeTier: "Free account + Personal Access Token; ERA5 downloads queued by shared platform capacity.",
 testHint: "No automatic test, save the key and exercise a climate feature that uses it.",
 },
 {
 service: "eumetsat",
 name: "EUMETSAT Data Store",
 category: "Climate",
 docsUrl: "https://data.eumetsat.int/",
 freeTier: "Free EO Portal account; Data Store downloads + API tokens at no cost.",
 testHint: "No automatic test, save the key and exercise a satellite/climate feature that uses it.",
 },

 // ---------- Marine ----------
 {
 service: "gfw_fishing",
 name: "Global Fishing Watch",
 category: "Marine",
 docsUrl: "https://docs.api.globalfishingwatch.org/",
 freeTier: "Free API token on request: fishing-apparent-effort & vessel identity endpoints (rate-limited).",
 testHint: "No automatic test, save the key and exercise a marine feature that uses it.",
 },

 // ---------- Agriculture ----------
 {
 service: "agromonitoring",
 name: "AgroMonitoring",
 category: "Agriculture",
 docsUrl: "https://agromonitoring.com/",
 freeTier: "Free tier: 150 API calls/day (satellite imagery, NDVI, weather for polygons).",
 testHint: "No automatic test, save the key and exercise an agriculture feature that uses it.",
 },

 // ---------- Tourism ----------
 {
 service: "opentripmap",
 name: "OpenTripMap",
 category: "Tourism",
 docsUrl: "https://opentripmap.io/",
 freeTier: "Free plan: 1 request/second + 1,000 requests/day for POI discovery.",
 testHint: "No automatic test, save the key and exercise a tourism feature that uses it.",
 },

 // ---------- Demographics ----------
 {
 service: "us_census",
 name: "US Census API",
 category: "Demographics",
 envVar: "CENSUS_API_KEY",
 docsUrl: "https://api.census.gov/data/key_signup.html",
 freeTier: "Free key, no paid tier: without a key you get 500 requests/day per IP; a registered key raises the daily ceiling.",
 testHint: "No automatic test, save the key and exercise a demographics feature that uses it.",
 },

 // ---------- Commerce ----------
 {
 service: "foursquare",
 name: "Foursquare Places",
 category: "Commerce",
 envVar: "FOURSQUARE_API_KEY",
 docsUrl: "https://foursquare.com/developers/apps",
 freeTier: "Free developer credits: Places API starter allotment refreshed monthly (non-commercial).",
 testHint: "No automatic test, save the key and exercise a places feature that uses it.",
 },

 // ---------- Library ----------
 {
 service: "semantic_scholar",
 name: "Semantic Scholar",
 category: "Library",
 docsUrl: "https://www.semanticscholar.org/product/api",
 freeTier: "Public (keyless) works at 1 req/sec; free API key form raises it to ~10 req/sec with live monitoring.",
 testHint: "Paper-search ping for 'volcano' with api_key: 200 proves the key.",
 },

 // ---------- News ----------
 {
 service: "newsapi",
 name: "NewsAPI.org",
 category: "News",
 envVar: "NEWSAPI_KEY",
 docsUrl: "https://newsapi.org/",
 freeTier: "Free developer plan: 100 requests/day, 1 month archive (dev attribution required; CORS-restricted to localhost).",
 testHint: "GET /v2/top-headlines?country=us: 200 proves the apiKey.",
 },
 {
 service: "currents",
 name: "Currents API",
 category: "News",
 envVar: "CURRENTS_API_KEY",
 docsUrl: "https://currentsapi.services/en/",
 freeTier: "Free plan: 200 requests/day for latest-news search.",
 testHint: "GET /v1/latest-news: 200 proves the apiKey.",
 },
 {
 service: "mediastack",
 name: "Mediastack (apilayer)",
 category: "News",
 envVar: "MEDIASTACK_API_KEY",
 docsUrl: "https://mediastack.com/",
 freeTier: "Free plan: 500 requests/month, live news from 50 countries.",
 testHint: "GET /v1/news?limit=1: 200 proves the access_key.",
 },
 {
 service: "reliefweb",
 name: "ReliefWeb (humanitarian news)",
 category: "News",
 docsUrl: "https://apidoc.reliefweb.int/",
 freeTier: "Keyless for standard queries; app registration (free) unlocks higher POST limits.",
 testHint: "No automatic test, save the key and exercise a news feature that uses it.",
 },

 // ---------- AI ----------
 {
 service: "xai",
 name: "xAI (Grok)",
 category: "AI",
 envVar: "XAI_API_KEY",
 docsUrl: "https://console.x.ai/",
 freeTier: "Pay-as-you-go credits; grok-3-mini default in code (fast, tool-calling).",
 testHint: "GET api.x.ai/v1/models with Bearer: 200 proves the key.",
 },
 {
 service: "cohere",
 name: "Cohere",
 category: "AI",
 envVar: "COHERE_API_KEY",
 docsUrl: "https://dashboard.cohere.com/api-keys",
 freeTier: "Free trial key: 1,000 API calls/month (command-r models, OpenAI-compatible endpoint).",
 testHint: "GET api.cohere.com/v1/check-api-key with Bearer, valid:true proves the key.",
 },
 {
 service: "tavily",
 name: "Tavily (web search)",
 category: "AI",
 envVar: "TAVILY_API_KEY",
 docsUrl: "https://app.tavily.com/home",
 freeTier: "Free plan: 1,000 credits/month (basic search); powers the Intelligence web_search tool.",
 testHint: "POST /search with {query:'Karachi'}: 200 JSON results prove the key.",
 },
 {
 service: "exa",
 name: "Exa (neural search)",
 category: "AI",
 envVar: "EXA_API_KEY",
 docsUrl: "https://dashboard.exa.ai/api-keys",
 freeTier: "Free $10 starting credit (~2,000 searches); neural/keyword search for AI agents.",
 testHint: "POST /search with {'query':'volcano'}: 200 results prove the key.",
 },
 {
 service: "jina",
 name: "Jina AI (reader/search)",
 category: "AI",
 envVar: "JINA_API_KEY",
 docsUrl: "https://jina.ai/reader/",
 freeTier: "Free tier: r.jina.ai URL reading (20 RPM without key, higher with key) + s.jina.ai search trials.",
 testHint: "GET r.jina.ai/https://example.com with Bearer: 200 markdown proves the key.",
 },
 {
 service: "openrouter",
 name: "OpenRouter",
 category: "AI",
 envVar: "OPENROUTER_API_KEY",
 docsUrl: "https://openrouter.ai/keys",
 freeTier: "Free model variants available (rate-limited); pay-as-you-go for the rest, keys scoped per credit.",
 testHint: "GET openrouter.ai/api/v1/models with Bearer: 200 proves the key.",
 },
 {
 service: "gemini",
 name: "Google Gemini",
 category: "AI",
 envVar: "GEMINI_API_KEY",
 docsUrl: "https://aistudio.google.com/app/apikey",
 freeTier: "Free tier in AI Studio: generous per-minute limits on flash models; pay-as-you-go beyond.",
 testHint: "No automatic test, the Intelligence department exercises this key directly.",
 },
 {
 service: "axforge",
 name: "AxForge",
 category: "AI",
 envVar: "AXFORGE_API_KEY",
 docsUrl: "https://api.axforge.ai/v1",
 freeTier: "Platform credits model (glm-5.3-flash default in code); quota follows your account balance.",
 testHint: "No automatic test, the Intelligence department exercises this key directly.",
 },
];

/** Valid service ids, used by the Key Vault API to reject typos. */
export const CATALOG_SERVICES = CATALOG.map((c) => c.service);

/**
 * Look up a catalog entry by any of its env var names (primary + alternates).
 * Used by /api/config/public so legacy env names (e.g. MAPTILER_KEY) still resolve.
 */
export function catalogByEnvVar(envName: string): CatalogEntry | undefined {
 return CATALOG.find(
 (c) => c.envVar === envName || (c.altEnvVars ?? []).includes(envName),
 );
}
