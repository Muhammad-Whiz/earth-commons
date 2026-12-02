/**
 * Phase 6 competitor comparison: 20 real products, honestly assessed.
 *
 * Every entry states what the competitor genuinely does better than EARTH
 * COMMONS, what we do better than them, and the business question the owner
 * asked: why users pay them, why companies buy them. No straw men: the
 * "they win" column names real, specific gaps. Rendered by the Build Status
 * department as a filterable board with a Markdown export.
 */

export interface CompetitorEntry {
 id: string
 name: string
 category: 'GIS suite' | 'Map viewer' | 'EO platform' | 'Dashboards' | 'Education' | 'Community map'
 whatItIs: string
 /** where they genuinely beat us */
 theyWin: string
 /** what we do better than them */
 weWin: string
 /** why individual users pay them (or donate / why free) */
 whyUsersPay: string
 /** why companies buy them */
 whyCompaniesBuy: string
 priceModel: string
}

export const COMPETITORS: CompetitorEntry[] = [
 {
  id: 'arcgis-online',
  name: 'ArcGIS Online (Esri)',
  category: 'GIS suite',
  whatItIs: 'The enterprise GIS platform: hosted layers, analysis, dashboards, field apps, and a century of cartographic trust.',
  theyWin: 'End-to-end enterprise pipeline (data hosting, geometry services, vector tiles, dashboards, field apps) and official support SLAs we cannot offer.',
  weWin: 'Zero cost entry, no seat licensing, every layer carries its licence, and the honesty discipline (verbatim errors, no fake predictions) is more transparent than Esri marketing pages.',
  whyUsersPay: 'Course credit, institutional access, and the credential weight of "Esri trained" on a CV.',
  whyCompaniesBuy: 'Support contracts, security review, integration with their existing Esri estate, and legal accountability when a map drives a real decision.',
  priceModel: 'Seat subscriptions (Creator/GIS Professional tiers), annual five-figure org deals.',
 },
 {
  id: 'qgis-cloud',
  name: 'QGIS (+ QFieldCloud)',
  category: 'GIS suite',
  whatItIs: 'The open-source desktop GIS: the deepest free toolbox in existence, with server sync for field work.',
  theyWin: 'Desktop-grade depth: 1000+ plugins, offline editing, print composer, reprojection of anything, a 20-year plugin ecosystem.',
  weWin: 'Runs in a browser with nothing to install; live data feeds (quakes, radar, floods) are wired in rather than downloaded; guided courses are built in.',
  whyUsersPay: 'QGIS itself is free; users pay QFieldCloud for sync hosting and donate to the project because they rely on it professionally.',
  whyCompaniesBuy: 'They buy hosting, training and support contracts around free software (QGIS.org service network).',
  priceModel: 'Free core; paid cloud sync and support services.',
 },
 {
  id: 'google-earth',
  name: 'Google Earth / Earth Studio',
  category: 'Map viewer',
  whatItIs: 'Consumer 3D globe with cinematic export, 40-year historical imagery, and unbeatable smoothness.',
  theyWin: 'Imagery archive depth (1984 onward), rendering smoothness on weak hardware, and a brand people already know how to use.',
  weWin: 'Measurement honesty (stated method + error), live data layers (today radar, quakes, floods), and an educational layer Google Earth has never offered.',
  whyUsersPay: 'It is free; Pro users pay indirectly through the Google ecosystem.',
  whyCompaniesBuy: 'They generally do not: Enterprise versions existed but the consumer product drives engagement, not revenue.',
  priceModel: 'Free (web/mobile), Earth Studio free with attribution requirements.',
 },
 {
  id: 'nasa-worldview',
  name: 'NASA Worldview',
  category: 'EO platform',
  whatItIs: 'The reference tool for browsing near-real-time NASA satellite imagery, 800+ layers, daily frames.',
  theyWin: 'Breadth and authority of the GIBS catalogue, rigorous provenance, and the calm trust of a science institution.',
  weWin: 'Time Machine adds pre-buffered crossfade playback Worldview lacks, radar overlays from multiple providers, and place-intel that fuses imagery with weather, flood and climate context.',
  whyUsersPay: 'Free (public mission). Users "pay" attention; nothing else.',
  whyCompaniesBuy: 'Not sold; it exists because US law funds it.',
  priceModel: 'Free, taxpayer funded.',
 },
 {
  id: 'copernicus-browser',
  name: 'Copernicus Browser (Sentinel Hub)',
  category: 'EO platform',
  whatItIs: 'Free browser for full Sentinel-1/2/3/5P archive with custom scripts and statistical analysis.',
  theyWin: 'Direct pixel access to the entire Sentinel archive, custom band math scripts, and scene-level downloads we do not host.',
  weWin: 'For learners: guided interpretation, plain-language honesty about what imagery cannot show, and zero account creation.',
  whyUsersPay: 'The browser is free; power users graduate to paid Sentinel Hub (Copernicus Data Space) subscriptions for API access.',
  whyCompaniesBuy: 'Production EO pipelines: dedicated processing clusters, rate limits, SLAs.',
  priceModel: 'Free tier; API subscriptions from tens to thousands of euros per month.',
 },
 {
  id: 'sentinel-hub-eob',
  name: 'EO Browser (Sentinel Hub)',
  category: 'EO platform',
  whatItIs: 'Visual Sentinel/Landsat explorer with 15 ready-made band combinations and pin-sharing.',
  theyWin: 'One-click NDVI/NDWI/urban composites and side-by-side pin comparison of two scenes.',
  weWin: 'Our imagery reading course teaches WHY a combination works, not just which buttons to press; plus the live-feed fusion layer.',
  whyUsersPay: 'Free; it is the funnel for Sentinel Hub paid tiers.',
  whyCompaniesBuy: 'Same as above: it sells the API underneath.',
  priceModel: 'Free marketing surface for paid APIs.',
 },
 {
  id: 'felt',
  name: 'Felt',
  category: 'Dashboards',
  whatItIs: 'Collaborative map workspace: drop data, comment, share beautiful maps in minutes.',
  theyWin: 'Real-time multiplayer editing, polished sharing links, and CSV/dataset onboarding smoother than anything we ship.',
  weWin: 'Analysis depth (buffers, overlays, MCDA, DEM screening) and honesty tooling (per-layer licences, grounded AI citations).',
  whyUsersPay: 'Collaboration is the product: shared maps replace slide decks.',
  whyCompaniesBuy: 'Teams pay for workspace features, SSO, and admin control over shared geodata.',
  priceModel: 'Free tier; team workspaces at per-editor pricing.',
 },
 {
  id: 'atlas-co',
  name: 'Atlas.co',
  category: 'Dashboards',
  whatItIs: 'Browser-native geospatial workbench pitched as "the Felt alternative" with strong styling.',
  theyWin: 'Modern vector-tile styling UX and instant collaboration, both more refined than our Builder.',
  weWin: 'Structured courses + certificates + spaced repetition: Atlas has no learning engine at all.',
  whyUsersPay: 'Pretty, fast shared maps for consultants.',
  whyCompaniesBuy: 'Brand-safe client deliverables without installing anything.',
  priceModel: 'Free tier; per-seat subscriptions.',
 },
 {
  id: 'kepler-gl',
  name: 'kepler.gl (Uber, open source)',
  category: 'Dashboards',
  whatItIs: 'Powerful in-browser geodata visualizer for huge CSVs/GeoJSON, embeddable, open source.',
  theyWin: 'Handles million-point datasets in-browser better than we do; hexbin/trip arcs are one click.',
  weWin: 'We are a full curriculum and monitoring platform, not a viewer: courses, labs, alerts, thesis and diary workflows.',
  whyUsersPay: 'Nothing: it is open source (the strategic funnel for Uber vis tooling).',
  whyCompaniesBuy: 'They self-host kepler for internal analytics dashboards at zero licence cost.',
  priceModel: 'Free, Apache 2.0.',
 },
 {
  id: 'carto',
  name: 'CARTO',
  category: 'Dashboards',
  whatItIs: 'Location intelligence platform: cloud-native spatial analysis on BigQuery/Snowflake with apps on top.',
  theyWin: 'Enterprise spatial SQL at scale, database-backed live dashboards, and serious sales engineering.',
  weWin: 'Cost and accessibility: a student with no procurement office gets 90% of the learning value for free.',
  whyUsersPay: 'Analysts pay per seat for hosted workspaces.',
  whyCompaniesBuy: 'Direct warehouse integration (their data never leaves their cloud) and compliance.',
  priceModel: 'Enterprise SaaS, five-six figures per year.',
 },
 {
  id: 'mapbox-studio',
  name: 'Mapbox Studio',
  category: 'Map viewer',
  whatItIs: 'The de-facto commercial map stack: custom styles, routing, geocoding, and developer APIs.',
  theyWin: 'World-class geocoding/routing APIs and vector-tile styling depth; developer docs that onboard in minutes.',
  weWin: 'No usage meters: a classroom can hammer our maps all day without a bill shock event.',
  whyUsersPay: 'Developers pay per API call once free tiers run out.',
  whyCompaniesBuy: 'Product-critical infrastructure (their app IS a map) with reliability guarantees.',
  priceModel: 'Usage-based API pricing; enterprise contracts.',
 },
 {
  id: 'esri-story-maps',
  name: 'Esri StoryMaps',
  category: 'Education',
  whatItIs: 'Narrative map publishing: scroll-driven stories mixing maps, text and media.',
  theyWin: 'Story presentation polish and an audience gallery we have no equivalent for.',
  weWin: 'Assessment: quizzes, graded progress, spaced repetition and verifiable certificates; StoryMaps teaches passively and measures nothing.',
  whyUsersPay: 'Included with ArcGIS seats; authors pay for the platform access.',
  whyCompaniesBuy: 'Public-facing communication (planning consultations, reports) inside their Esri estate.',
  priceModel: 'Bundled with ArcGIS Online subscriptions.',
 },
 {
  id: 'esri-academy',
  name: 'Esri Academy / Coursera GIS MOOCs',
  category: 'Education',
  whatItIs: 'Structured GIS training: Esri courses and university MOOCs with certificates.',
  theyWin: 'Accredited certificates recognised by employers, instructor grading, and course breadth.',
  weWin: 'Free forever, no enrolment gates, exercises run on live data inside the same platform the student analyses with; certificates verify against real lesson records rather than attendance.',
  whyUsersPay: 'The certificate is the product: signal to employers.',
  whyCompaniesBuy: 'Bulk staff training seats with completion tracking.',
  priceModel: 'Subscriptions or per-course fees (tens to thousands of dollars).',
 },
 {
  id: 'global-forest-watch',
  name: 'Global Forest Watch',
  category: 'EO platform',
  whatItIs: 'WRI deforestation monitoring platform with alerts (GLAD/RADD) and country dashboards.',
  theyWin: 'Single-domain depth: near-real-time deforestation alerts at global scale with rigorous peer-reviewed methods.',
  weWin: 'Breadth across hazards and climate plus a teaching layer; GFW teaches nothing about the data it shows.',
  whyUsersPay: 'Free (philanthropy funded).',
  whyCompaniesBuy: 'Supply-chain compliance teams buy commercial services built on similar data (e.g. Satelligence), not GFW itself.',
  priceModel: 'Free; API keys for heavy users.',
 },
 {
  id: 'osm-id',
  name: 'OpenStreetMap (osm.org + iD editor)',
  category: 'Community map',
  whatItIs: 'The global community map: free data under ODbL with a built-in editor.',
  theyWin: 'Data completeness, local knowledge, and a global volunteer community updating it every second.',
  weWin: 'We consume their tiles with correct attribution and add the analysis/monitoring/education layers they deliberately do not do (they map, we interpret).',
  whyUsersPay: 'Free; the community pays in contributed labour.',
  whyCompaniesBuy: 'Companies buy commercial OSM derivatives (Mapbox, Maptiler) for support and uptime.',
  priceModel: 'Free data; commercial value extracted by hosting companies.',
 },
 {
  id: 'overpass-turbo',
  name: 'Overpass Turbo',
  category: 'Community map',
  whatItIs: 'Ad-hoc OSM query IDE: write a query, get live features on a map.',
  theyWin: 'Arbitrary structured querying of the entire OSM database; our Data Library only exposes curated layers.',
  weWin: 'Guided exercises around queries with teaching text, plus caching and mirror-racing that hide Overpass rate limits from learners.',
  whyUsersPay: 'Free, volunteer-run.',
  whyCompaniesBuy: 'They deploy their own Overpass instances for internal feature search.',
  priceModel: 'Free; self-hosting paid in servers.',
 },
 {
  id: 'google-my-maps',
  name: 'Google My Maps',
  category: 'Dashboards',
  whatItIs: 'Simple personal map pinning/sharing inside Google Drive.',
  theyWin: 'Frictionless for non-specialists: draw, pin, share in one minute with Google login.',
  weWin: 'Actual analysis (measurements with stated methods, buffers, suitability) versus pin collection.',
  whyUsersPay: 'Free (Google ecosystem play).',
  whyCompaniesBuy: 'They usually do not: it is a consumer feature.',
  priceModel: 'Free.',
 },
 {
  id: 'geojson-io',
  name: 'geojson.io',
  category: 'Map viewer',
  whatItIs: 'The classic quick GeoJSON editor: draw features, edit properties, copy the file.',
  theyWin: 'Raw editing speed for small GeoJSON; the tool every developer keeps bookmarked.',
  weWin: 'GIS LAB turns those geometries into graded exercises with real turf operations and teaching steps.',
  whyUsersPay: 'Free, open source.',
  whyCompaniesBuy: 'Forked into internal tools rather than bought.',
  priceModel: 'Free, MIT.',
 },
 {
  id: 'umap',
  name: 'uMap (OSM)',
  category: 'Community map',
  whatItIs: 'Community atlas builder: make shareable maps from OSM data with markers and routes.',
  theyWin: 'Anonymous, instant, embeddable community maps with zero signup.',
  weWin: 'Persistence with accounts, real data feeds, and the educational scaffolding around maps.',
  whyUsersPay: 'Free (community hosted).',
  whyCompaniesBuy: 'They self-host uMap instances for community engagement pages.',
  priceModel: 'Free; self-hosting common.',
 },
 {
  id: 'windy',
  name: 'Windy.com',
  category: 'Map viewer',
  whatItIs: 'Consumer weather visualization: wind, rain, temperature layers with gorgeous animation.',
  theyWin: 'Particle wind animation and forecast model switching polished to a level our Futures tools do not attempt.',
  weWin: 'We state model spread and uncertainty honestly (ensemble predictions with agreement bars) where Windy shows one smooth story; plus the full geography curriculum around the weather.',
  whyUsersPay: 'Free for consumers; Windy Premium subscription removes ads and adds layers.',
  whyCompaniesBuy: 'Windy sells API access (Point forecast API) to businesses.',
  priceModel: 'Freemium + API subscriptions.',
 },
]

/** Owner-mandated honest summary: where we genuinely lag and what it would take. */
export const HONEST_GAPS = [
 {
  title: 'Real-time multiplayer map editing is missing',
  detail: 'V3 Phase 10 shipped collaboration lite: invite links, shared projects, notes, map pins with threads and an activity log. True multiplayer map-state editing (multi-user layer toggles and sketches syncing live, Felt-style) still does not exist; it needs a shared document model for map states on top of the existing collab socket.',
 },
 {
  title: 'No raw archive pixel access',
  detail: 'Copernicus Browser streams any Sentinel scene; we only render pre-styled tile layers (GIBS, radar) and deep-link the archives honestly. Scene search + COG streaming is a big build (storage or proxy budget).',
 },
 {
  title: 'No mobile app or offline mode',
  detail: 'The web app is responsive and installable, but QField-level offline field data collection does not exist. A PWA with offline basemap caching is the credible first step.',
 },
 {
  title: 'Self-serve dataset upload covers CSV and GeoJSON only',
  detail: 'V3 Phase 11 added database-stored CSV/GeoJSON upload with server-side validation, Atlas layers and GIS LAB handoff. Shapefile, GeoPackage and KML still need conversion to GeoJSON first; hosted-layer drag-and-drop of any format is not built.',
 },
 {
  title: 'Homepage first-load cost is the known performance weakness',
  detail: 'The single-page app hydrates all departments on load, so homepage Total Blocking Time stays high (Lighthouse 42, recorded baseline 2026-11-25). The honest fix is lazy per-department hydration; deliberately deferred to avoid destabilizing verified golden paths, and queued as the next engineering item.',
 },
]

export function competitorsMarkdown(): string {
 const lines: string[] = [
  '# EARTH COMMONS: competitor comparison (20 products)',
  '',
  'Honest assessment generated by the platform itself. Column 4/5 answer the owner questions: why users pay, why companies buy.',
  '',
  '| Product | What it is | Where it beats us | What we do better | Why users pay | Why companies buy | Pricing |',
  '| --- | --- | --- | --- | --- | --- | --- |',
 ]
 for (const c of COMPETITORS) {
  lines.push(
   `| ${c.name} | ${c.whatItIs} | ${c.theyWin} | ${c.weWin} | ${c.whyUsersPay} | ${c.whyCompaniesBuy} | ${c.priceModel} |`,
  )
 }
 lines.push('', '## Honest gaps (where we lag, what it would take)', '')
 for (const g of HONEST_GAPS) lines.push(`- **${g.title}**: ${g.detail}`)
 lines.push('', 'Generated from the in-app comparison board; all products are real and publicly documented.')
 return lines.join('\n')
}
