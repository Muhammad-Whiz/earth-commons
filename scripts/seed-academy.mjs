// EARTH COMMONS: Academy seed (Phase 5)
// All lesson text is ORIGINAL content written for this platform (academic-integrity
// rule from research doc 05). Exercises use live EARTH COMMONS tools only.
// Datasets referenced are already in the catalogue with real licenses.
// Idempotent: upserts by slug. Run: node scripts/seed-academy.mjs
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

const COURSES = [
 // ================= L1 =================
 {
 slug: "geography-foundations-l1",
 title: "What Is Geography? Place, Space and Maps as Arguments",
 subject: "geography_foundations",
 level: "L1",
 estimatedMin: 35,
 order: 1,
 summary:
 "Start thinking like a geographer: what makes a question geographic, how maps encode arguments, and why 'where' always changes 'what'.",
 objectives: JSON.stringify([
 "Define geography as the study of place and space and give two original examples",
 "Distinguish absolute location from relative situation using a real place",
 "Explain how cartographic choices (extent, symbol, classification) change a map's message",
 "Use Earth Atlas to build and defend one map-based claim",
 ]),
 lessons: [
 {
 slug: "geo-found-place-space",
 title: "Place and Space: the Two Questions Geography Always Asks",
 body: `Geography asks two complementary questions about everything: WHERE is it (space) and WHY does it matter THERE (place). Space is the abstract frame, coordinates, distances, regions. Place is the human meaning layered onto a location: the Indus Delta is a coordinate set, but it is also a home, a fishery, a flood zone, and a disappearing landscape.\n\nConsider Karachi. Its absolute location is roughly 24.86°N, 67.00°E. But its situation, where it sits relative to the Arabian Sea, the Indus River mouth, and the passes into the interior, explains why it became Pakistan's largest city and port. Move the same city 200 km inland and everything about it changes: trade, climate exposure, water supply.\n\nGeographers separate site (the local physical characteristics of a place) from situation (its position relative to other places). Site explains soil, drainage, climate. Situation explains connections, trade, power. Every serious map answers one of these two questions, and every good analysis uses both.\n\nThis is why a GIS platform is not just a pretty map viewer: it is a machine for asking where-questions precisely and testing whether spatial patterns are real.`,
 exercise:
 "Open Earth Atlas and search for Karachi. Zoom until you can see the harbour, then pan and notice the Indus Delta to the east. Write two sentences: one about Karachi's SITE (what you see around it locally) and one about its SITUATION (what it is near). Use the measure tool to measure roughly how far the city centre is from the delta coastline.",
 exerciseDept: "atlas",
 datasetRefs: JSON.stringify([
 { title: "OSM raster tiles", source: "OpenStreetMap", license: "ODbL 1.0, © OpenStreetMap contributors", url: "https://www.openstreetmap.org" },
 ]),
 },
 {
 slug: "geo-found-maps-arguments",
 title: "Maps Are Arguments, Not Photographs",
 body: `A map is a claim about the world, made by a person, with choices. Choosing a scale, an extent, a colour scheme, a classification cut-off, each choice emphasizes something and hides something else. A population map of Pakistan built with equal-interval classes will look calm; the same data with quantile classes will scream inequality. Neither is 'wrong', but neither is neutral.\n\nThree choices matter most for beginners:\n1. EXTENT, what gets included. Draw only Karachi province boundaries and you tell a city story; include the whole Indus basin and you tell a river story.\n2. CLASSIFICATION, how continuous values get sorted into buckets. Change the buckets, change the pattern.\n3. SYMBOLISATION, what the eye sees first gets read as most important.\n\nProfessional practice is to state these choices openly. That is why every layer in EARTH COMMONS carries its licence and attribution, and why honest platforms show their sources. When you read any map, in a newspaper, a textbook, an app, ask: what choice did the author make, and what argument does it serve?`,
 exercise:
 "In Earth Atlas, switch basemaps between OpenStreetMap and NASA Blue Marble over the same region (try the Indus Delta). Notice what each basemap makes visible and invisible: streets vs land cover. Write one sentence on what argument each basemap naturally supports, and check the attribution text shown for each layer.",
 exerciseDept: "atlas",
 datasetRefs: JSON.stringify([
 { title: "OSM raster tiles", source: "OpenStreetMap", license: "ODbL 1.0, © OpenStreetMap contributors", url: "https://www.openstreetmap.org" },
 { title: "NASA GIBS Blue Marble", source: "NASA EOSDIS GIBS", license: "NASA open data (keyless)", url: "https://earthdata.nasa.gov/gibs" },
 ]),
 },
 {
 slug: "geo-found-scale-matters",
 title: "Scale Changes the Story",
 body: `The same phenomenon looks different at different scales, this is the modifiable areal unit problem in its everyday form. From space, the Indus Delta is a green fan against desert. At city scale, Karachi is a dense coastal metropolis. At street scale, it is neighbourhoods, traffic, and the daily geography of millions of lives.\n\nScale affects what patterns are detectable. At global scale, you can see climate zones and continental coastlines but not deforestation of a single valley. At local scale, you can map individual buildings but lose the regional context that explains them. Choosing a scale is choosing which questions become answerable.\n\nA practical rule: match your scale to your claim. If your claim is about monsoon dynamics, national-scale maps mislead. If your claim is about walking access to a school, continental maps are useless. The zoom level of your map is not a technical detail, it is part of your argument.`,
 exercise:
 "In Earth Atlas, search for 'Thatta' (a town at the edge of the Indus Delta). Zoom out to see the whole delta region, then zoom in to the town. Note one pattern visible at each scale that is invisible at the other. Then ask Earth Intelligence: 'What country and nearest city is the Indus Delta in?' and compare its cited answer with what you see.",
 exerciseDept: "intelligence",
 datasetRefs: JSON.stringify([
 { title: "OSM raster tiles", source: "OpenStreetMap", license: "ODbL 1.0, © OpenStreetMap contributors", url: "https://www.openstreetmap.org" },
 { title: "Natural Earth populated places (110m)", source: "Natural Earth", license: "Public domain", url: "https://www.naturalearthdata.com" },
 ]),
 },
 ],
 quiz: [
 {
 prompt: "Which pair of questions defines the geographic perspective?",
 options: JSON.stringify(["When and how much", "Where is it, and why does it matter there", "Who made it and when", "How much does it cost"]),
 answerIdx: 1,
 explain: "Geography combines the spatial question (where) with the place question (why there), site and situation together.",
 },
 {
 prompt: "Changing the class-breaks of a choropleth map changes…",
 options: JSON.stringify(["nothing, the data is the same", "only the legend text", "the visible spatial pattern, i.e. the map's argument", "the underlying database"]),
 answerIdx: 2,
 explain: "Classification is an authorial choice: same data, different buckets, different visible pattern.",
 },
 {
 prompt: "Situation of a city refers to…",
 options: JSON.stringify(["its local soil and drainage", "its position relative to other places", "its population size", "its zip code"]),
 answerIdx: 1,
 explain: "Site = local characteristics; situation = relative position, which explains connections and importance.",
 },
 ],
 },
 {
 slug: "gis-fundamentals-l1",
 title: "GIS Fundamentals: Layers, Attributes and the Map Sandwich",
 subject: "gis_fundamentals",
 level: "L1",
 estimatedMin: 40,
 order: 2,
 summary:
 "How a GIS actually works: stacked layers, attribute tables, vector vs raster, and how to read a real GIS interface without getting lost.",
 objectives: JSON.stringify([
 "Explain the layer model of GIS and name example layers on a real map",
 "Distinguish vector (point/line/polygon) from raster data with local examples",
 "Read an attribute table and connect it to what is drawn on screen",
 "Toggle and order real layers in Earth Atlas and explain the result",
 ]),
 lessons: [
 {
 slug: "gis-fund-layers",
 title: "The Layer Model: Transparency Stacks for the Real World",
 body: `A GIS stores the world as a stack of themed layers, like transparent sheets on a light table: one sheet for coastlines, one for rivers, one for cities, one for elevation. Stack them and you get a map; separate them and you can analyse each theme alone. Earth Atlas is exactly this: country borders (Natural Earth, public domain), city points (Natural Earth), street tiles (OpenStreetMap), satellite imagery (NASA GIBS), all layers you can toggle and reorder.\n\nWhy does the stack matter? Because analysis lives BETWEEN layers. 'Which cities lie inside flood-prone lowlands?' is a question about the cities layer OVERLAPPING the lowland layer. Every spatial-analysis technique you will ever learn, buffers, overlays, spatial joins, is a controlled way of combining layers.\n\nLayer ORDER also matters visually: drawing satellite imagery above streets hides the streets entirely. In any GIS, the topmost layer wins the pixels. When a map looks 'empty' or 'wrong', the first debugging step is always: what order are my layers in?`,
 exercise:
 "In Earth Atlas, find the layer toggles for country borders and cities. Turn both off, observe the bare basemap, then turn them back on one at a time. Notice that cities draw above countries. Which layer order would make the country borders unreadable, and why?",
 exerciseDept: "atlas",
 datasetRefs: JSON.stringify([
 { title: "Natural Earth countries & populated places (110m)", source: "Natural Earth", license: "Public domain", url: "https://www.naturalearthdata.com" },
 ]),
 },
 {
 slug: "gis-fund-vector-raster",
 title: "Vector vs Raster: Two Languages for Space",
 body: `GIS speaks two data languages. VECTOR data records geometry precisely: points (a city marker), lines (a road), polygons (a country boundary), each with attributes in a table (name, population, class). RASTER data records the world as a grid of cells, each cell holding a value: satellite images, elevation models, land-cover rasters.\n\nThey suit different questions. Vectors are perfect for boundaries and networks, 'which district does this road cross?' Rasters are perfect for continuous phenomena, elevation, temperature, land cover: 'what is the elevation at THIS cell?' The Natural Earth layers in Earth Atlas are vector (drawn borders and points); the NASA imagery is raster (a grid of coloured pixels).\n\nFormats follow function: GeoJSON is the everyday vector exchange format of the web; GeoTIFF is the standard raster container. A working rule: if you can draw it with a pen as shapes, think vector; if you would paint it with varying colours, think raster. Real projects constantly convert between the two.`,
 exercise:
 "In Earth Atlas over the Nile delta, identify a vector feature (a country border, crisp lines) and a raster one (NASA Blue Marble imagery, pixel grid; zoom in until pixels blur). Open Earth Intelligence and ask 'What map layers are available in the Atlas right now?', its cited answer separates vector overlays from raster basemaps. Compare with your observation.",
 exerciseDept: "intelligence",
 datasetRefs: JSON.stringify([
 { title: "NASA GIBS Blue Marble", source: "NASA EOSDIS GIBS", license: "NASA open data (keyless)", url: "https://earthdata.nasa.gov/gibs" },
 { title: "Natural Earth countries (110m)", source: "Natural Earth", license: "Public domain", url: "https://www.naturalearthdata.com" },
 ]),
 },
 {
 slug: "gis-fund-attributes",
 title: "Every Feature Carries a Story: Attribute Tables",
 body: `In vector GIS, geometry is only half the story. Each point, line or polygon carries a row in an attribute table: the country polygon for Brazil holds its name, ISO code, estimated population; the city point for Cairo holds its name and class. The map is the geometry; the table is the meaning. Click a feature in any honest GIS and you should see that row.\n\nAttributes come in types: numbers (population, you can average them), text (capital name, you can search them), categories (feature type, you can group by them). Analysis means asking the table questions: which countries have population over 100 million? Which cities are capitals? Then highlighting their geometry on the map.\n\nThe EARTH COMMONS Data Library applies the same logic to data itself: each catalogue entry is a row of metadata, provider, licence, geom type, whether it is live in the app. Learning to read attribute rows is learning to read any GIS, including the catalogue that powers this platform.`,
 exercise:
 "In the Research department, open the Data Library. Browse the catalogue rows: notice each source has provider, licence and recommendation badges (ADOPT / INVESTIGATE / AVOID). This IS an attribute table. Find one ADOPT source and one AVOID source and read their notes, write down why they differ.",
 exerciseDept: "research",
 datasetRefs: JSON.stringify([
 { title: "EARTH COMMONS Data Library catalogue", source: "In-app register", license: "Compiled from verified public sources", url: "https://github.com/Muhammad-Whiz/earth-commons" },
 ]),
 },
 ],
 quiz: [
 {
 prompt: "The layer model of GIS means…",
 options: JSON.stringify(["files stored in folders", "themed datasets stacked so they can be analysed in combination", "photos of transparent sheets", "compression of maps"]),
 answerIdx: 1,
 explain: "Layers make combinations (overlaps, joins, buffers) the core of spatial analysis.",
 },
 {
 prompt: "Which is raster data?",
 options: JSON.stringify(["a country border GeoJSON", "a city point dataset", "a NASA satellite image", "a list of street names"]),
 answerIdx: 2,
 explain: "Satellite imagery is a pixel grid, raster. Borders and points are vector.",
 },
 {
 prompt: "An attribute table row corresponds to…",
 options: JSON.stringify(["one map tile", "one feature on the map", "one zoom level", "one colour"]),
 answerIdx: 1,
 explain: "Each feature's geometry links to one attribute row, click a feature, read its story.",
 },
 ],
 },
 {
 slug: "coordinate-systems-l1",
 title: "Latitude, Longitude and the Wrinkles of Earth",
 subject: "coordinate_reference_systems",
 level: "L1",
 estimatedMin: 35,
 order: 3,
 summary:
 "How a pair of numbers pins a point on a sphere, what datum means, and why flat maps must lie a little.",
 objectives: JSON.stringify([
 "Interpret latitude/longitude pairs correctly (order, range, hemisphere signs)",
 "Explain what a datum is in one sentence and why it matters",
 "Describe why any flat map distorts area, shape or distance",
 "Test coordinate understanding by identifying real locations in the Atlas",
 ]),
 lessons: [
 {
 slug: "crs-lat-lon",
 title: "Two Numbers, One Point",
 body: `Latitude measures angle north or south of the equator: from −90° (South Pole) through 0° (equator) to +90° (North Pole). Longitude measures angle east or west of the prime meridian through Greenwich: −180° to +180°. Together they pin one point on the sphere, every coordinate pair in Earth Intelligence and Earth Atlas speaks this language.\n\nConventions matter. The common order is (latitude, longitude) in human speech but (longitude, latitude) in most GIS file formats: GeoJSON, for instance, is strictly [lng, lat]. Mixing the order sends you to the wrong hemisphere: (67.0, 24.86) is somewhere in the Arctic Ocean; (24.86, 67.0) is Karachi. Always check the convention before blaming the data.\n\nPrecision is a separate axis: 24.9°N is ~1 km wide; 24.86°N is ~100 m; 24.860000°N pretends to ~1 cm, which no measurement chain justifies. Quote coordinates with the precision you can defend.`,
 exercise:
 "In Earth Intelligence, ask: 'What country is at lat 24.86, lng 67.00?' and check the cited Natural Earth answer. Then deliberately swap the order and ask about 'lat 67.00, lng 24.86'. Write down the two different places the same numbers describe when reordered.",
 exerciseDept: "intelligence",
 datasetRefs: JSON.stringify([
 { title: "Natural Earth countries (110m)", source: "Natural Earth", license: "Public domain", url: "https://www.naturalearthdata.com" },
 ]),
 },
 {
 slug: "crs-datum",
 title: "Datums: Where the Grid Meets the Lumpy Earth",
 body: `Coordinates need a definition of 'where the centre of the Earth is and how big it is', that definition is the datum. The Earth is not a perfect sphere: it bulges at the equator, and continents carry mass imbalances. Geodesists approximate this lumpy reality with an ellipsoid plus a fitted origin. WGS84, the GPS standard, is one such fit; older national datums (NAD27, ED50) fit their regions slightly differently.\n\nSame place, different datum → coordinates that differ by tens to hundreds of metres. Most modern web mapping quietly standardises on WGS84, but historical maps, national survey data and engineering drawings may not. If two datasets disagree by a small, systematic offset, a datum mismatch is the classic suspect.\n\nFor this course you do not need geodesy math, you need the habit of asking: WHAT frame were these coordinates defined in? EARTH COMMONS keeps all its working data in WGS84 and says so openly; the honesty rules of the platform extend to coordinate frames.`,
 exercise:
 "Use Earth Atlas search to find 'Greenwich' and identify the prime meridian line area. Then use Earth Intelligence to ask what country is at lat 51.4779, lng 0.0015. The cited answer shows the datum's home. Note which organisation's data provides it (check the Sources list).",
 exerciseDept: "intelligence",
 datasetRefs: JSON.stringify([
 { title: "OSM Nominatim", source: "OpenStreetMap", license: "ODbL 1.0, © OpenStreetMap contributors", url: "https://nominatim.openstreetmap.org" },
 ]),
 },
 {
 slug: "crs-projection-lies",
 title: "All Flat Maps Lie (Choose Your Lie)",
 body: `You cannot flatten an orange peel without tearing it. Same with Earth: any flat map must distort area, shape, distance or direction, no projection escapes all four. The Mercator projection preserves local shapes and directions (why sailors loved it) but inflates areas near the poles: Greenland looks Africa-sized, though Africa is ~14 times larger.\n\nProjections are tools, not truths. Equal-area projections (like Albers or Mollweide) compare sizes fairly, use them for population or deforestation maps. Conformal projections preserve angles, use them for navigation. The 'right' projection depends on the question, which is why serious maps state their projection in the margin.\n\nWeb maps (including Earth Atlas) use Web Mercator because tiles compute fast and local zooms look right, accepting the polar-area lie in exchange. When you zoom to a world view in any web map, remember you are looking at a convenient distortion, and compare Greenland against Africa by eye.`,
 exercise:
 "In Earth Atlas, zoom out to the world view (Web Mercator) and compare the apparent size of Greenland vs Africa by eye. Then ask Earth Intelligence 'How far is it from Cairo to Cape Town?' and read the computed distance with its Turf.js citation. Reflect: does the Mercator view make Africa's internal distances feel smaller than the measured ~7,000 km?",
 exerciseDept: "intelligence",
 datasetRefs: JSON.stringify([
 { title: "OSM raster tiles (Web Mercator)", source: "OpenStreetMap", license: "ODbL 1.0, © OpenStreetMap contributors", url: "https://www.openstreetmap.org" },
 { title: "Turf.js computation", source: "Computed in-app", license: "Computed result: MIT (Turf.js)", url: "https://turfjs.org" },
 ]),
 },
 ],
 quiz: [
 {
 prompt: "In GeoJSON, coordinate order is…",
 options: JSON.stringify(["[lat, lng]", "[lng, lat]", "either, GeoJSON does not care", "always in degrees-minutes-seconds"]),
 answerIdx: 1,
 explain: "GeoJSON is strictly [longitude, latitude], swapping sends you to the wrong hemisphere.",
 },
 {
 prompt: "A datum defines…",
 options: JSON.stringify(["the map's colour palette", "how the coordinate grid fits the real, lumpy Earth", "the zoom level", "the file format"]),
 answerIdx: 1,
 explain: "Same place, different datum → coordinates differ by tens to hundreds of metres.",
 },
 {
 prompt: "Web Mercator distorts…",
 options: JSON.stringify(["nothing at all", "directions", "areas near the poles", "only the oceans"]),
 answerIdx: 2,
 explain: "Mercator preserves angles but inflates high-latitude areas: Greenland vs Africa.",
 },
 ],
 },
 {
 slug: "population-geography-l1",
 title: "Mapping People: Density, Distribution and Honest Uncertainty",
 subject: "population_geography",
 level: "L1",
 estimatedMin: 35,
 order: 4,
 summary:
 "Where humans live, how gridded population data is made, and why every population map carries uncertainty you must respect.",
 objectives: JSON.stringify([
 "Distinguish population distribution from population density",
 "Explain in outline how gridded population products like WorldPop are built",
 "Interpret a population-pattern description with attention to uncertainty",
 "Use the Data Library to check what population datasets are licensed and live",
 ]),
 lessons: [
 {
 slug: "pop-distribution-density",
 title: "Distribution vs Density: Two Different Maps",
 body: `Population DISTRIBUTION describes where people are: coastal South Asia's huge continuous belt, the empty Sahara, the dense Nile ribbon through desert. Density is distribution made numeric: persons per square kilometre, averaged over an area. A density map answers 'how crowded'; a distribution map answers 'how spread'.\n\nAverages hide as much as they reveal. Egypt averaged over its whole area looks sparse, under 100 people/km², because most of it is empty desert, while the Nile valley holds some of the densest rural populations on Earth. The administrative unit you average over (province, district, 100 m grid cell) is part of the answer. This is again the modifiable areal unit problem, and it is why gridded products exist.\n\nWhen you describe a population pattern, always name the unit and the source. 'Dense' means nothing without 'dense per what, counted how, by whom'.`,
 exercise:
 "In the Research department's Data Library, search 'population'. Compare the three population sources (WorldPop, GHSL, UN WPP): what geometry type is each (raster or table), and which are live in the app today? Write one sentence on why census tables and grids answer different questions.",
 exerciseDept: "research",
 datasetRefs: JSON.stringify([
 { title: "WorldPop population grids", source: "WorldPop", license: "CC-BY 4.0", url: "https://www.worldpop.org" },
 { title: "GHSL", source: "EC JRC", license: "EU open data", url: "https://ghsl.jrc.ec.europa.eu" },
 ]),
 },
 {
 slug: "pop-gridded-methods",
 title: "How Gridded Population Is Made (and Why It's Not Magic)",
 body: `Censuses count people per administrative unit, a village, a district. Gridded population products (WorldPop, GHSL) redistribute those counts onto small square cells using ancillary evidence: settlements detected in satellite imagery, roads, night lights, topography. The result looks like a photograph of humanity, cell by cell.\n\nBut the grid is a MODEL of the census, not a count. Two limitations follow. First, error in the census propagates: if a census undercounts a district, every cell in it inherits the error. Second, the redistribution weights are assumptions: if the settlement layer misses informal settlements, people get redistributed wrongly.\n\nHonest products publish uncertainty layers and methodology papers: WorldPop does. The honest user cites the product, names the year, and does not pretend cell values are exact counts. When this platform shows modelled data, it labels it as modelled; carry the same habit into your own work.`,
 exercise:
 "Ask Earth Intelligence: 'What datasets are live in the app for population?' Read its cited catalogue answer, then open each named source in the Data Library and check its licence and recommendation badge. Which source would you ADOPT for a school mapping project, and why?",
 exerciseDept: "intelligence",
 datasetRefs: JSON.stringify([
 { title: "WorldPop", source: "University of Southampton & partners", license: "CC-BY 4.0", url: "https://www.worldpop.org" },
 ]),
 },
 {
 slug: "pop-uncertainty",
 title: "Reading Population Claims Like a Geographer",
 body: `A population claim without a source, year and unit is a rumour. Practice interrogating three common formats:\n1. 'Karachi has 20 million people', city proper? metropolitan region? which census year, projected forward how? Estimates vary by millions depending on the boundary.\n2. 'Country X is densely populated', dense where? A density map of Australia shows almost nobody lives inland; the average is meaningless.\n3. 'Population will double by 2050', projection, not prophecy. Projections carry assumptions (fertility, migration) that must be stated; the UN publishes several variant scenarios for exactly this reason.\n\nThe habit to build: for every number, ask SOURCE (who counted), VINTAGE (which year), UNIT (per what area), and UNCERTAINTY (how wrong could it be). Platforms that hide these four answers are asking for your trust without earning it, this platform's honesty rules exist so you can always check.`,
 exercise:
 "Use Earth Intelligence to ask about a place you know: 'How many people live in <your city>?', then critically read the answer: does it cite a source with a year and boundary definition? If the tools cannot answer honestly, the assistant will say so, that is the expected behaviour, not a failure. Note what was and was not verifiable.",
 exerciseDept: "intelligence",
 datasetRefs: JSON.stringify([
 { title: "UN World Population Prospects", source: "United Nations DESA", license: "UN open data", url: "https://population.un.org/wpp/" },
 ]),
 },
 ],
 quiz: [
 {
 prompt: "Population density differs from distribution because density…",
 options: JSON.stringify(["names the places people live", "averages count per unit area", "is always more accurate", "only applies to cities"]),
 answerIdx: 1,
 explain: "Density = count/area for a chosen unit; distribution describes the spatial pattern itself.",
 },
 {
 prompt: "Gridded population rasters are built by…",
 options: JSON.stringify(["counting people from space directly", "redistributing census counts onto cells using settlement evidence", "asking mobile operators", "counting rooftops only"]),
 answerIdx: 1,
 explain: "The grid is a model of the census, census error and weighting assumptions both propagate.",
 },
 {
 prompt: "The four questions to ask of any population number are…",
 options: JSON.stringify(["who, what, when, where", "source, vintage, unit, uncertainty", "min, max, mean, median", "north, south, east, west"]),
 answerIdx: 1,
 explain: "Without source, year, unit and uncertainty, a number is a rumour.",
 },
 ],
 },
 {
 slug: "cartographic-design-l1",
 title: "Cartographic Design: Making Maps People Can Read",
 subject: "cartographic_design",
 level: "L1",
 estimatedMin: 30,
 order: 5,
 summary:
 "Colour, hierarchy and honesty in symbology, the craft choices that make a map trustworthy and legible.",
 objectives: JSON.stringify([
 "Apply a figure-ground hierarchy when judging any map",
 "Choose sequential vs diverging colour schemes appropriately",
 "Explain why attribution and legends are part of design, not decoration",
 "Critique one real map interface constructively",
 ]),
 lessons: [
 {
 slug: "cart-hierarchy",
 title: "Figure and Ground: What the Eye Reads First",
 body: `Every map makes an implicit promise: THIS is the important thing. Visual hierarchy delivers the promise. The figure is what the map is about, the data layer; the ground is context, basemaps, boundaries, water. Strong maps push the ground back (muted colours, thin lines) and pull the figure forward (saturated colours, heavier strokes, larger symbols).\n\nEarth Atlas demonstrates the pattern: basemaps are pale and quiet, so country borders and city markers read first. Watch what happens when you switch to the NASA Blue Marble basemap, suddenly the imagery competes with the overlays, and the overlays must work harder. Neither is wrong; each basemap changes the hierarchy and therefore the reading.\n\nDesign rule of thumb: one map, one message, one visual star. If everything is emphasised, nothing is. When you build your own maps in later courses, decide first what the figure is.`,
 exercise:
 "In Earth Atlas, toggle the country borders and cities layers on the plain OSM basemap, then on the Blue Marble imagery. Under which basemap do the vector overlays read more clearly? Write one sentence on why (think: figure-ground contrast).",
 exerciseDept: "atlas",
 datasetRefs: JSON.stringify([
 { title: "NASA GIBS Blue Marble", source: "NASA EOSDIS GIBS", license: "NASA open data (keyless)", url: "https://earthdata.nasa.gov/gibs" },
 { title: "OSM raster tiles", source: "OpenStreetMap", license: "ODbL 1.0, © OpenStreetMap contributors", url: "https://www.openstreetmap.org" },
 ]),
 },
 {
 slug: "cart-color-schemes",
 title: "Colour Schemes: Sequential, Diverging, Categorical",
 body: `Colour in data maps follows the data's structure. SEQUENTIAL schemes (light-to-dark single hue) suit ordered, one-directional data: population density from low to high. DIVERGING schemes (two hues meeting at a neutral middle) suit data with a meaningful centre: temperature anomalies around zero, or gains and losses around a baseline. CATEGORICAL palettes (distinct hues of similar weight) suit unordered classes: land-cover types, language families.\n\nTwo traps. First, rainbow palettes on sequential data create fake edges where colours step, the eye sees boundaries that do not exist in the data. Second, red-green schemes fail for colour-blind readers (roughly 1 in 12 men); safe pairs include blue-orange and viridis-style ramps.\n\nAlso respect the platform's own constraint: EARTH COMMONS uses an earth green/amber identity palette, chosen to be brandable and readable rather than the default blue of every other web app, a reminder that colour identity is also a design argument.`,
 exercise:
 "Look at the EARTH COMMONS interface itself: the primary green is used for active states and the brand, never as data noise. Find three places where colour signals state (active nav item, badges in the Data Library, layer toggles) and note what each colour choice tells you to do.",
 exerciseDept: "research",
 datasetRefs: JSON.stringify([
 { title: "EARTH COMMONS UI", source: "In-app", license: "Proprietary platform", url: "https://github.com/Muhammad-Whiz/earth-commons" },
 ]),
 },
 {
 slug: "cart-attribution",
 title: "Attribution Is Design: Legends, Licences and Trust",
 body: `A map without its data sources is incomplete, and in many cases, illegally so. OpenStreetMap data carries the ODbL share-alike obligation and demands visible attribution; NASA imagery asks for courtesy lines; Natural Earth asks nothing but deserves credit. EARTH COMMONS places attribution in the map footer and per-layer badges, that placement is design: it keeps trust visible without cluttering the map.\n\nThe same logic applies to legends and status labels. A historical map must say whether it is an ORIGINAL historical map or a modern reconstruction; a model output must say it is a model. Honest platforms label what is real, what is simplified, and what is not yet built, you can verify this on this platform's Build Status panel, which publishes exactly what works and what does not.\n\nWhen you produce maps, carry the full stack of honesty: data source, licence, date, projection, author, and what the map does NOT show. This is not bureaucracy; it is what separates a trustworthy map from a pretty lie.`,
 exercise:
 "Read the footer attribution line of Earth Atlas and the Build Status panel. List one keyless data source and one commercial service catalogued as AVOID in the Data Library. Write two sentences: why does the platform show licences this prominently, and what would a reader lose without them?",
 exerciseDept: "research",
 datasetRefs: JSON.stringify([
 { title: "OSM ODbL licence", source: "OSMF", license: "ODbL 1.0 (share-alike)", url: "https://osmfoundation.org/wiki/Licence" },
 { title: "Natural Earth", source: "NACIS", license: "Public domain", url: "https://www.naturalearthdata.com" },
 ]),
 },
 ],
 quiz: [
 {
 prompt: "On a well-designed map, the data layer should be…",
 options: JSON.stringify(["the quietest element", "the visual figure the eye reads first", "always red", "hidden under the basemap"]),
 answerIdx: 1,
 explain: "Figure-ground hierarchy: push context back, pull the message forward.",
 },
 {
 prompt: "Population density from low to high should use a…",
 options: JSON.stringify(["diverging red-blue scheme", "sequential light-to-dark scheme", "random rainbow", "categorical palette"]),
 answerIdx: 1,
 explain: "Ordered one-directional data → sequential ramp; diverging needs a meaningful midpoint.",
 },
 {
 prompt: "Visible attribution on maps exists to…",
 options: JSON.stringify(["decorate the footer", "fulfil licences and let readers judge trustworthiness", "slow down the page", "hide the data"]),
 answerIdx: 1,
 explain: "Many open licences require visible attribution; it also lets readers evaluate sources.",
 },
 ],
 },
 {
 slug: "remote-sensing-l1",
 title: "Reading Satellite Images: What the Eye in Orbit Sees",
 subject: "remote_sensing",
 level: "L1",
 estimatedMin: 30,
 order: 6,
 summary:
 "How satellites image the Earth, what true colour and false colour composites reveal, and how to interrogate imagery honestly.",
 objectives: JSON.stringify([
 "Explain what a satellite image pixel represents (spatial, spectral, temporal resolution)",
 "Read true-colour imagery: water, vegetation, urban, cloud signatures",
 "State why daily imagery differs from annual composites",
 "Use the Atlas imagery basemaps to find one land feature and describe it",
 ]),
 lessons: [
 {
 slug: "rs-pixels-resolution",
 title: "Every Pixel Is a Measurement",
 body: `A satellite image is a grid of measurements, not a photograph. Each pixel records reflected light in one or more wavelength bands. Its meaning depends on three resolutions: SPATIAL (how big is one pixel on the ground: 10 m Sentinel-2 vs 250 m MODIS vs ~500 m GIBS layers), SPECTRAL (how many and which wavelength bands), and TEMPORAL (how often the satellite revisits, daily for MODIS/VIIRS, about every 5 days for Sentinel-2).\n\nThese resolutions trade off: finer spatial detail usually means less frequent coverage and more data. Choose by question, daily coarse imagery tracks fires and floods; fine imagery maps buildings. The NASA GIBS layers in Earth Atlas (Blue Marble composite, VIIRS daily) differ exactly this way: Blue Marble is a beautiful stitched composite; VIIRS is yesterday's real observation, clouds and all.\n\nThe sensor that saw the ground also shapes what can be known: radar penetrates clouds, thermal sees heat, and optical bands see colour. No single sensor answers everything, honest analysis states which sensor answered what.`,
 exercise:
 "In Earth Atlas, switch basemaps between Blue Marble (composite) and VIIRS Daily (yesterday's true colour). Zoom to the Indus Delta in both. Notice: clouds present in VIIRS but not Blue Marble, and sharper detail in Blue Marble. Write down which you would use to map a flood LAST WEEK, and why.",
 exerciseDept: "atlas",
 datasetRefs: JSON.stringify([
 { title: "NASA GIBS VIIRS true color", source: "NASA EOSDIS GIBS", license: "NASA open data (keyless)", url: "https://earthdata.nasa.gov/gibs" },
 { title: "NASA GIBS Blue Marble", source: "NASA EOSDIS GIBS", license: "NASA open data (keyless)", url: "https://earthdata.nasa.gov/gibs" },
 ]),
 },
 {
 slug: "rs-true-false-color",
 title: "True Colour and Beyond: Reading Signatures",
 body: `True-colour images show the world as eyes would: vegetation green, water dark blue, cities grey-blue, clouds white. That familiarity makes them perfect for orientation. But colour-as-seen is only one band combination, sensors record much more spectrum than we see.\n\nSignature logic works even in true colour: clear deep water absorbs almost all light (dark), shallow or sediment-rich water reflects (light turquoise), healthy vegetation reflects near-infrared strongly (green here), urban surfaces mix grey tones, clouds and snow are bright white. Coastlines, irrigation belts along rivers, and deforestation edges become readable with practice.\n\nFalse-colour composites swap bands to highlight phenomena: vegetation blazes red when near-infrared maps to red display, that is how irrigation schemes and deforestation pop out. When you move to L2 courses you will compute indices like NDVI; for now, train the eye: what SURFACE is each tone consistent with, and could something else look similar? Cloud shadows look like water; bare soil looks like cities at coarse resolution. Doubt is a skill.`,
 exercise:
 "Zoom Earth Atlas (Blue Marble) to a delta or estuary you know, the Indus, Nile, or Ganges delta. Identify: deep water, shallow/sediment water, irrigated green ribbon, bare desert, one cloud. Then check the attribution note, which NASA system provided this imagery, and is it a single day or a composite?",
 exerciseDept: "atlas",
 datasetRefs: JSON.stringify([
 { title: "NASA GIBS Blue Marble", source: "NASA EOSDIS GIBS", license: "NASA open data (keyless)", url: "https://earthdata.nasa.gov/gibs" },
 ]),
 },
 {
 slug: "rs-honest-imagery",
 title: "Imagery Honesty: Dates, Composites and What a Picture Cannot Say",
 body: `A satellite image proves what a sensor saw at one moment, nothing more. Three honesty habits. First, DATE: imagery composites are stitched from many passes over weeks or months (Blue Marble), so 'this is where the city is TODAY' claims need daily imagery, not composites. Second, INTERPRETATION: pixels constrain but do not prove, a grey patch may be industry, bare soil or haze; confirmation needs another source (this is why identify/ground-truthing exists). Third, LIMITS: optical sensors are blind under cloud; small objects vanish at coarse resolution; and imagery tells you WHAT is there, rarely WHY.\n\nEARTH COMMONS is deliberately honest about scale limits: heavy processing (large-scene classification, long time-series analysis) is NOT claimed by this platform in v1, the catalogue points you to the raw sources instead. That honesty is the difference between an educational platform and an overpromising one.\n\nInterpret imagery as strong evidence for orientation questions (where is the delta, where is the irrigation belt) and weak evidence for causal ones (why did the shoreline move). Cause needs fieldwork, censuses, and time.`,
 exercise:
 "Ask Earth Intelligence: 'What is the weather at lat 24.86, lng 67.00?' Read the answer carefully, the weather tool is NOT configured in this environment right now, and the assistant must say so honestly instead of inventing data. Note how the platform behaves when a tool cannot answer, and why that matters for trust.",
 exerciseDept: "intelligence",
 datasetRefs: JSON.stringify([
 { title: "OpenWeatherMap (tool currently unconfigured)", source: "OpenWeatherMap", license: "Free tier, key pending", url: "https://openweathermap.org/current" },
 ]),
 },
 ],
 quiz: [
 {
 prompt: "VIIRS Daily differs from Blue Marble because VIIRS is…",
 options: JSON.stringify(["a stitched multi-month composite", "yesterday's single observation including clouds", "false colour only", "higher resolution than any sensor"]),
 answerIdx: 1,
 explain: "Daily layers are real single-day observations; composites trade time-accuracy for beauty.",
 },
 {
 prompt: "Deep, clear water appears DARK in true colour because it…",
 options: JSON.stringify(["reflects all light", "absorbs most light", "is always cold", "contains sediment"]),
 answerIdx: 1,
 explain: "Absorption makes clear deep water dark; sediment or shallowness brightens it.",
 },
 {
 prompt: "A satellite image alone can best answer…",
 options: JSON.stringify(["why a shoreline moved", "where a delta's vegetated areas are", "who owns the land", "what the population earns"]),
 answerIdx: 1,
 explain: "Imagery is strong for 'what/where', weak for 'why', cause needs other evidence.",
 },
 ],
 },
 // ================= L2 =================
 {
 slug: "spatial-analysis-l2",
 title: "Spatial Analysis I: Measurement You Can Defend",
 subject: "spatial_analysis",
 level: "L2",
 estimatedMin: 40,
 order: 7,
 summary:
 "From eyeballing to measuring: great-circle distance, buffers-in-principle, and how to state a measurement result with its assumptions.",
 objectives: JSON.stringify([
 "Compute and interpret great-circle distances between real places",
 "Explain why 'distance' differs by method (straight, spherical, route)",
 "State measurement results with units, precision and method",
 "Use Earth Intelligence measurements as cited, reproducible results",
 ]),
 lessons: [
 {
 slug: "analysis-distance-methods",
 title: "What Does 'Distance' Even Mean?",
 body: `Ask 'how far from Karachi to Lahore' and the honest answer begins with 'by which method?'. Three candidates: STRAIGHT-LINE on a flat map (misleading, flat maps distort), GREAT-CIRCLE on the sphere (the aircraft's path, ~1,000 km for Karachi–Lahore), and ROUTE distance along roads (longer, maybe 1,200+ km, but what you actually drive).\n\nEarth Intelligence's measure tool computes the great-circle path with Turf.js over waypoints you give it, and cites the computation. That is a real, reproducible result, but still one definition of distance. For travel planning you need routing engines (OSRM/Valhalla, catalogued for self-hosting in the Data Library); for accessibility studies you need networks and time, not kilometres.\n\nMethod transparency is the difference between a measurement and a guess. Whenever you report a distance in this course, write the method in brackets: 'Karachi–Lahore, great-circle, 1,033 km (Turf.js)'.`,
 exercise:
 "Ask Earth Intelligence: 'How far is Karachi from Islamabad?' Verify the answer cites Nominatim geocoding and a Turf.js computation, and note the exact number. Then re-ask in miles. Write one line reporting both results with their method, as a scientist would.",
 exerciseDept: "intelligence",
 datasetRefs: JSON.stringify([
 { title: "OSM Nominatim", source: "OpenStreetMap", license: "ODbL 1.0, © OpenStreetMap contributors", url: "https://nominatim.openstreetmap.org" },
 { title: "Turf.js computation", source: "Computed in-app", license: "Computed result: MIT (Turf.js)", url: "https://turfjs.org" },
 ]),
 },
 {
 slug: "analysis-buffers-thinking",
 title: "Buffers and Zones: Distance Made Spatial",
 body: `A buffer answers 'what is within X of this feature?', a 5 km zone around a river, a 500 m walkshed around a school. Conceptually it is distance turned into a polygon; computationally it is one of the oldest and most-used analysis operations (Turf and PostGIS both provide it; PostGIS arrives with the production database).\n\nBuffers are assumptions wearing polygons. A 3 km buffer assumes crow-flies distance matters, but children cross barriers: rivers, highways, gated land. A real walkshed follows the street network. That is why buffer analysis is a FIRST screen, not a final answer: it shortlists candidate sites for closer study.\n\nTwo parameters define every buffer and must be reported: the radius (and its unit, projected or geodesic) and the source features. Change either and the result changes, report both, and justify them: '5 km chosen because district health guidelines define catchments that way', not '5 km seemed reasonable'.`,
 exercise:
 "Ask Earth Intelligence: 'How far is it from Multan to Sukkur, and what places are within roughly that distance of Multan?' (The tools answer the measurable part and will be honest about what they cannot do, note exactly what was computed vs not.) Then open the Data Library and find which catalogue entry provides self-hostable routing engines.",
 exerciseDept: "intelligence",
 datasetRefs: JSON.stringify([
 { title: "Self-hosted OSRM / Valhalla", source: "EARTH COMMONS catalogue", license: "OSS engines: ODbL data", url: "https://nominatim.org" },
 ]),
 },
 {
 slug: "analysis-reproducibility",
 title: "Reproducible Results: State Everything, Trust Everything You Wrote",
 body: `A spatial result is only scientific if someone else can redo it. Reproducibility for a measurement means recording: the INPUT data (which geocoder, which coordinates, which version of the place matching), the METHOD (great-circle vs route; formula implementation), the PARAMETERS (waypoints, radii, units), and the TIMESTAMP (places and tools change).\n\nThis platform enforces the pattern mechanically: every Earth Intelligence answer carries its tool trace, which tools ran, with what arguments, what they returned, plus numbered citations. The trace IS the reproducibility record of that answer. When you use an AI-assisted measurement in coursework, cite the answer with its tool trace, exactly as the platform shows it.\n\nThe same discipline extends to your own work: save your inputs, script your methods, date your outputs. The Academy's integrity rules mirror this: AI assistance is logged and must be cited like any other tool. Analysis you cannot reproduce is analysis you cannot defend.`,
 exercise:
 "Ask Earth Intelligence any measurement question of your choice. Then open the conversation history (it persists if you are signed in), reopen the answer, and copy its tool trace + citations verbatim into your notes. That block is what a reproducible result citation looks like, keep the template for your own reports.",
 exerciseDept: "intelligence",
 datasetRefs: JSON.stringify([
 { title: "Earth Intelligence tool traces", source: "In-app", license: "Platform feature", url: "https://github.com/Muhammad-Whiz/earth-commons" },
 ]),
 },
 ],
 quiz: [
 {
 prompt: "The Karachi–Lahore great-circle distance is approximately…",
 options: JSON.stringify(["~300 km", "~1,000 km", "~2,500 km", "~7,000 km"]),
 answerIdx: 1,
 explain: "About 1,000–1,050 km great-circle; road distance is longer. Verify with the measure tool and cite it.",
 },
 {
 prompt: "A buffer is best described as…",
 options: JSON.stringify(["a satellite image", "a zone of specified distance around features, a first screen", "a census table", "a route over streets"]),
 answerIdx: 1,
 explain: "Buffers encode crow-flies distance; real accessibility needs network analysis.",
 },
 {
 prompt: "A reproducible measurement must record…",
 options: JSON.stringify(["only the final number", "inputs, method, parameters and timestamp", "a screenshot", "the author's opinion"]),
 answerIdx: 1,
 explain: "The platform's tool traces model exactly this record.",
 },
 ],
 },
 {
 slug: "political-geography-l1",
 title: "States, Borders and Disputed Lines",
 subject: "political_geography",
 level: "L1",
 estimatedMin: 30,
 order: 8,
 summary:
 "How countries are drawn, why border datasets disagree, and how honest platforms label disputed territory.",
 objectives: JSON.stringify([
 "Define state, nation and territory and give one example of each distinction",
 "Explain why different border datasets show different lines",
 "Describe how honest platforms label disputed areas (status text, sources)",
 "Inspect one real border in the Atlas and describe its data source",
 ]),
 lessons: [
 {
 slug: "pol-states-borders",
 title: "The State as a Map Object",
 body: `A state (country) is a political claim with defined territory, population, government and, crucially, recognition by other states. A nation is a people with shared identity, which may or may not have its own state (Kurds, Catalans). A territory is land under some jurisdiction without being a state in full form (Greenland is not a state; it is part of the Kingdom of Denmark). Every border dataset must encode these distinctions somehow.\n\nNatural Earth, the bundled, public-domain dataset behind Earth Atlas's borders, types each feature: sovereign country, dependency, disputed area, and so on. That is why the Atlas can honestly draw 177 countries at 110m scale while a different dataset might draw 195, 201 or 249 'countries': they answer different questions about recognition and status.\n\nBorders are also historical, they move. Kashmir lines, the Kashmir LoC, the Kashmir de-facto boundaries: the same space can be drawn several legitimate ways depending on the dataset's stance. No map of borders is view-from-nowhere; the honest ones declare their stance.`,
 exercise:
 "In Earth Atlas, turn on the country borders layer and zoom to the Kashmir region. Notice where lines stop, run dashed or shift. Then open Earth Intelligence and ask: 'Which country is at lat 34.08, lng 74.80?' Compare the cited Natural Earth answer with what the map visually shows around that point.",
 exerciseDept: "atlas",
 datasetRefs: JSON.stringify([
 { title: "Natural Earth countries (110m)", source: "Natural Earth", license: "Public domain", url: "https://www.naturalearthdata.com" },
 ]),
 },
 {
 slug: "pol-disputed-data",
 title: "When Datasets Disagree: Disputed Territory in Data",
 body: `Two reputable border datasets can disagree, not because one is 'wrong' but because they encode different positions. Kashmir: Natural Earth draws de-facto control with status notes; many national datasets draw full national claims. Crimea: datasets differ by publisher position. Western Sahara: sovereignty is disputed; datasets type it as disputed territory or as a state depending on policy.\n\nHonest platforms handle this with three practices: STATUS TEXT (label disputed areas explicitly, never silently pick a side), SOURCES (state which dataset and which stance), and NO UN-AFFILIATION CLAIMS (the UN has no official world map stance on every dispute; platforms must not borrow UN authority they do not have). EARTH COMMONS carries these rules from its research phase into every map layer: the coverage panel and per-layer licences exist so you can check what stance the data takes.\n\nFor your work: when mapping a disputed area, name the dataset, quote its status field, and state the date. The map can be honest only if its lineage is visible.`,
 exercise:
 "In the Data Library, open the Natural Earth entry and read its notes and licence. Then check one commercial service catalogued as AVOID (e.g. Mapbox or Google Maps) and read why it was avoided. Write: what does a public-domain dataset allow that a commercial one does not, for someone building a borders map?",
 exerciseDept: "research",
 datasetRefs: JSON.stringify([
 { title: "Natural Earth", source: "NACIS", license: "Public domain", url: "https://www.naturalearthdata.com" },
 { title: "Data Library AVOID entries", source: "EARTH COMMONS catalogue", license: "Register of verified facts", url: "https://github.com/Muhammad-Whiz/earth-commons" },
 ]),
 },
 {
 slug: "pol-odbl-politics",
 title: "The Politics of the Map Data Itself",
 body: `Map data is made by people and institutions with positions. OpenStreetMap, the largest open map, is maintained by volunteers under ODbL: its borders, place names and even road classifications embed community decisions. Some states restrict what their territory may look like on maps published within them (genuine laws in several countries). Historical names carry politics: Derry/Londonderry, Peking/Beijing, Bombay/Mumbai, each choice signals something.\n\nEARTH COMMONS respects OSM's share-alike licence and names it; uses Natural Earth's typed status fields rather than inventing stances; and refuses to claim neutrality it cannot prove. This is applied epistemology: the platform's honesty rules (no fake data, labels on every layer, sources citable) exist because map DATA is political, not just map MAKERS.\n\nYour takeaway as a student: every layer you load has an author and a licence. Reading the attribution is reading the map's politics at the data level, do it before you make claims with the data.`,
 exercise:
 "Read the footer attribution of Earth Atlas and the licence badges of its layers (OSM ODbL, NASA keyless, Natural Earth public domain). Ask Earth Intelligence 'What licences apply to the map layers in this app?' and check its cited answer against the footer text. Report one thing the AI answer got right and one thing you would verify yourself.",
 exerciseDept: "intelligence",
 datasetRefs: JSON.stringify([
 { title: "OSM ODbL licence", source: "OSMF", license: "ODbL 1.0 (share-alike)", url: "https://osmfoundation.org/wiki/Licence" },
 ]),
 },
 ],
 quiz: [
 {
 prompt: "Natural Earth types its country features by…",
 options: JSON.stringify(["colour aesthetics", "status: sovereign, dependency, disputed, etc.", "population size", "alphabetical order"]),
 answerIdx: 1,
 explain: "Status typing lets honest maps distinguish recognition levels without picking sides.",
 },
 {
 prompt: "When border datasets disagree, an honest platform should…",
 options: JSON.stringify(["pick the prettiest one", "label status, cite the dataset, and state its stance", "hide all borders", "average the datasets"]),
 answerIdx: 1,
 explain: "Status text + sources + no borrowed authority, the platform's honesty rules.",
 },
 {
 prompt: "OSM data is licensed under…",
 options: JSON.stringify(["private ownership", "ODbL 1.0 share-alike with attribution", "public domain with no conditions", "UN mandate"]),
 answerIdx: 1,
 explain: "ODbL requires attribution and share-alike, visible in the platform's footer.",
 },
 ],
 },
 // ================= L2/L3 EXPANSION (2026-11-21) =================
 {
 slug: "buffers-overlays-influence-l2",
 title: "Buffers, Overlays and the Geometry of Influence",
 subject: "spatial_analysis",
 level: "L2",
 estimatedMin: 40,
 order: 9,
 summary:
 "Go one level deeper on the two workhorse operations of vector GIS: buffers that turn points into influence areas, and overlays that combine layers into new evidence.",
 objectives: JSON.stringify([
 "Explain what a geodesic buffer is and why buffer distance semantics matter",
 "Predict what an overlay (intersect/union/difference) does to two real layers",
 "Compute buffer area analytically and verify it against a GIS tool",
 "Critique a naive 'distance-based claim' using units, projection and edge effects",
 ]),
 lessons: [
 {
 slug: "buf-ov-buffer-semantics",
 title: "A Buffer Is a Question, Not a Shape",
 body: `A buffer says: 'everything within X of this feature'. That sounds innocent, but the question you are really asking determines everything: within X of a school, walking distance, or straight-line? Within X of a river, the channel centreline, or the bank? A straight-line buffer assumes frictionless movement in every direction, which is almost never true. It is still the right first tool for screening, as long as you say what it assumes.\n\nBuffer distance also interacts with map units. A naive tool might treat 5 as '5 degrees' (over 550 km at the equator!) or '5 metres'. Professional GIS keeps geographic units explicit. EARTH COMMONS computes buffers geodesically, on the sphere, in metres, so a 10 km buffer over Karachi and a 10 km buffer over Oslo both mean 10 km, not two different pixel counts.\n\nThe honest habit: every time you draw a buffer, state (1) the feature it centres on, (2) the distance and its unit, (3) whether it is straight-line or network-based, and (4) what the buffer is a proxy FOR. '10 km around the port' is a proxy for 'plausibly port-linked employment', say so.`,
 exercise:
 "In Earth Research, open the 'Buffer area' notebook and compute the exact spherical-cap area of a 15 km buffer around any point, then open Earth Builder, sketch a small site and compare its influence buffer behaviour. Note in one sentence what a 15 km buffer around your chosen point would plausibly capture (commuters? farmland? conservation area?).",
 exerciseDept: "research",
 datasetRefs: JSON.stringify([
 { title: "Turf.js computation", source: "Turf.js (client-side)", license: "MIT (tool)", url: "https://turfjs.org" },
 { title: "OSM raster tiles", source: "OpenStreetMap", license: "ODbL 1.0, © OpenStreetMap contributors", url: "https://www.openstreetmap.org" },
 ]),
 },
 {
 slug: "buf-ov-overlay-ops",
 title: "Overlay: Where Two Truths Intersect",
 body: `An overlay operation answers questions no single layer can. Where are BOTH the flood-prone areas AND the residential areas? Where is farmland NOT yet protected? Intersect keeps only shared territory; union keeps everything; difference (erase) keeps one layer minus the other. Each operation manufactures new geometry, and therefore new claims.\n\nOverlays inherit the weaknesses of both parents. If your flood layer is a coarse 110 m-resolution polygon and your land-use layer is municipal zoning from a survey, the result carries BOTH errors, and the finer layer usually misleads you about precision. A veteran's rule: the output is exactly as honest as the least honest input.\n\nOverlays are also where topology bites. Slivers, microscopic slivers of geometry along shared boundaries, appear when two layers digitised the same line slightly differently. Real GIS workflows clean topology first. When you see an overlay result with thousands of tiny polygons, do not trust the area sums; investigate first.`,
 exercise:
 "Ask Earth Intelligence: 'Which datasets are live in the app for boundaries and population?' and read its citations. Then, in Earth Atlas, toggle country borders over the NASA Blue Marble layer and identify one region where the political border and the visible physical feature (river, coastline) disagree. That disagreement is a real-world overlay problem, write down which layer you would trust for which question.",
 exerciseDept: "intelligence",
 datasetRefs: JSON.stringify([
 { title: "Natural Earth countries (110m)", source: "Natural Earth", license: "Public domain", url: "https://www.naturalearthdata.com" },
 { title: "NASA GIBS Blue Marble", source: "NASA EOSDIS GIBS", license: "NASA open data (keyless)", url: "https://earthdata.nasa.gov/gibs" },
 ]),
 },
 {
 slug: "buf-ov-edge-effects",
 title: "Edge Effects and the Lies of Small Windows",
 body: `Any analysis with a window has an edge problem. Measure the 'average elevation' of a coastal city using a window that stops at the coast, and you include the sea floor or exclude the hills, depending on where the edge falls. Run a density calculation on a district and the true catchment of its roads may extend beyond the district boundary. Analysts call these edge effects, and they are the quiet killers of small-area statistics.\n\nThree defences: (1) extend your window beyond the study area and clip at the end; (2) report the window explicitly, every EARTH COMMONS analysis shows its exact bbox for this reason; (3) when a window is clamped or stitched, say so. This platform's DEM sampler, for example, stitches together every satellite tile your window touches and reports exactly which tiles contributed, because a silent clamp would silently bias your histogram.\n\nEdge effects interact dangerously with classification. A histogram computed near a boundary can flip a screening decision from 'mostly high ground' to 'significant low ground' with a 500 m shift of the window. Always re-run a key number with a slightly different window before you believe it.`,
 exercise:
 "In Earth Futures, run the sea-level exposure tool twice for the same coastal city with different window sizes (e.g. 0.1° and 0.3°). Compare the median elevation and the percentage below 2 m. Write one sentence on which number you would defend in a report, and why the honest answer is 'neither, they measure different windows'.",
 exerciseDept: "futures",
 datasetRefs: JSON.stringify([
 { title: "Copernicus DEM GLO-30", source: "ESA/DLR Copernicus", license: "free use with attribution", url: "https://spacedata.copernicus.eu" },
 ]),
 },
 ],
 quiz: [
 {
 prompt: "A straight-line (Euclidean) 5 km buffer around a school is a proxy for…",
 options: JSON.stringify(["exactly the school's catchment area", 'everything within 5 km of the school gate, ignoring barriers', "the legal planning zone", "the school's walk-in zone"]),
 answerIdx: 1,
 explain: "Straight-line buffers ignore roads, rivers and barriers; they are screening proxies, not catchments.",
 },
 {
 prompt: "You intersect a coarse flood polygon with a fine zoning layer. The output's precision is limited by…",
 options: JSON.stringify(["the zoning layer, since it is finer", "the flood polygon, the least precise input", "the overlay algorithm", "the coordinate system"]),
 answerIdx: 1,
 explain: "Overlays inherit the error of both parents; output honesty = least honest input.",
 },
 {
 prompt: "The same coastal window shifted 500 m flips 'mostly high ground' to 'significant low ground'. The professional response is…",
 options: JSON.stringify(["pick the more dramatic result", "average the two and round", "report the sensitivity: the metric is window-dependent, re-run and disclose", "zoom out until the result is stable and stop asking"]),
 answerIdx: 2,
 explain: "Edge effects demand sensitivity checks and disclosure, not a silent choice of the convenient answer.",
 },
 ],
 },
 {
 slug: "satellite-imagery-reading-l2",
 title: "Reading Satellite Imagery Honestly",
 subject: "remote_sensing",
 level: "L2",
 estimatedMin: 40,
 order: 10,
 summary:
 "What a satellite pixel actually records, why daily global imagery looks the way it does, and how to interpret, and misinterpret, what you see from orbit.",
 objectives: JSON.stringify([
 "Distinguish spatial, spectral and temporal resolution and name the trade-off between them",
 "Explain why a daily global sensor like MODIS produces hazy, blocky images",
 "Interpret a true-colour scene: clouds, sediment, deserts, snow, cities",
 "State what satellite imagery can NOT tell you without extra processing",
 ]),
 lessons: [
 {
 slug: "sat-res-triangle",
 title: "The Resolution Triangle: You Cannot Maximize All Three",
 body: `Every sensor negotiates three resolutions: SPATIAL (how small a pixel: 30 m, 250 m, 10 m), SPECTRAL (how many colour bands: 3 for true colour, dozens for science), TEMPORAL (how often it revisits, daily, weekly, decades). Physics and orbit mechanics force a trade: a sensor that sees the whole planet every day at 250 m (MODIS) cannot also see 10 m detail; a 10 m sensor (Sentinel-2) revisits a place every ~5 days at best, weather permitting.\n\nThis is why EARTH COMMONS offers daily true-colour imagery (MODIS Terra since 2000, VIIRS since 2012) as a *context* layer, not a mapping layer. At 250-375 m per pixel, a city is a grey smear; a river plume, a dust storm or a burning front are unmistakable. Choose your sensor for your question: daily-and-coarse for weather and season, weekly-and-fine for land use, and decades-old archives for change.\n\nThe trap beginners fall into: seeing a crisp image and assuming it is 'the truth'. Every image is a measurement with a timestamp, a footprint, and processing, not a photograph of reality.`,
 exercise:
 "Open Earth Time Machine, pick today's date, and compare MODIS Terra with VIIRS over the Arabian Sea. Then step back two weeks and watch the haze and cloud patterns move. Note one thing each sensor resolves better, and confirm the dates shown are real observation dates, not composites.",
 exerciseDept: "timemachine",
 datasetRefs: JSON.stringify([
 { title: "NASA GIBS MODIS Terra", source: "NASA EOSDIS GIBS", license: "NASA open data (keyless)", url: "https://earthdata.nasa.gov/gibs" },
 { title: "NASA GIBS VIIRS SNPP", source: "NASA EOSDIS GIBS", license: "NASA open data (keyless)", url: "https://earthdata.nasa.gov/gibs" },
 ]),
 },
 {
 slug: "sat-true-colour-cues",
 title: "True Colour Is a Language: Reading What You See",
 body: `A true-colour composite arranges red, green and blue bands so the scene looks natural to your eye, which is exactly why your eye can read it. Turbid water (sediment plumes) appears tan or milky along deltas; deep clear water is nearly black; dense vegetation is dark green; bare desert is beige; snow and clouds are white, and that ambiguity is a classic beginner's error, because a snowfield and a cloud deck look identical in true colour. Cities are grey-blue smudges; their edges are where the interesting human geography is.\n\nAtmosphere is always in the shot. Haze brightens and desaturates everything; smoke veils whole provinces; the sun's angle changes ocean colour with the season. When you compare two dates, you are comparing two atmospheres as much as two landscapes, which is precisely why the Time Machine labels its layers 'satellite observation' and not 'map'.\n\nReading scenes well is a skill of humility: identify what you are confident about (coastlines, rivers, deserts), what you suspect (urban growth, flood extent), and what you cannot know without other data (depth, land ownership, causes).`,
 exercise:
 "In Earth Time Machine, enable the OSM modern-reference toggle and pick a clear day over the Indus mouth. Identify the sediment plume, one cloud system and one urban area. Write a three-line 'scene log': what you are sure of, what you suspect, what you cannot tell, and keep that structure for every image you ever read.",
 exerciseDept: "timemachine",
 datasetRefs: JSON.stringify([
 { title: "OSM raster tiles", source: "OpenStreetMap", license: "ODbL 1.0, © OpenStreetMap contributors", url: "https://www.openstreetmap.org" },
 { title: "NASA GIBS MODIS Terra", source: "NASA EOSDIS GIBS", license: "NASA open data (keyless)", url: "https://earthdata.nasa.gov/gibs" },
 ]),
 },
 {
 slug: "sat-what-imagery-cannot",
 title: "What Imagery Cannot Tell You (Without More Work)",
 body: `A true-colour scene shows reflected sunlight, one moment, one viewing geometry. It does NOT show: elevation (that is a DEM, a different measurement), temperature (that needs thermal bands), land ownership (no sensor reads deeds), or causes (imagery shows a flooded field, not why). Every jump from 'the pixel is dark' to 'the neighbourhood is poor' is an inference that needs data the image does not contain, and a professional must label it as such.\n\nThis is why honest platforms separate observation from interpretation. EARTH COMMONS' flood screening, for instance, takes an actual elevation measurement (Copernicus DEM), applies a stated assumption (a uniform water level), and reports a fraction with uncertainty, it never claims the image 'shows' flooding. The satellite layer and the analysis layer are different tools with different evidence values.\n\nThe professional discipline: for each claim you make from imagery, ask which measurement supports it, what its resolution is, and what alternative explanation fits. If you cannot answer, downgrade your claim to 'candidate pattern, unverified'.`,
 exercise:
 "Ask Earth Intelligence: 'What is the elevation range around Gwadar?' and read its citations. Then compare with the sea-level exposure tool in Earth Futures for the same area. Notice how one answers with measured elevation statistics and the other with a stated-assumption screening, write down which claims each can honestly support.",
 exerciseDept: "futures",
 datasetRefs: JSON.stringify([
 { title: "Copernicus DEM GLO-30", source: "ESA/DLR Copernicus", license: "free use with attribution", url: "https://spacedata.copernicus.eu" },
 ]),
 },
 ],
 quiz: [
 {
 prompt: "MODIS sees the whole Earth daily at ~250 m. Sentinel-2 sees 10 m but revisits every ~5 days. This trade-off is between…",
 options: JSON.stringify(["spatial and temporal resolution", "spectral and spatial resolution", "cost and quality", "orbit altitude and colour depth"]),
 answerIdx: 0,
 explain: "Daily global coverage forces coarse pixels; fine pixels force sparse revisits, the resolution triangle.",
 },
 {
 prompt: "In true colour, snow and clouds look alike. The professional response is…",
 options: JSON.stringify(["assume the white areas are clouds", "treat the distinction as unverified without another band or source", "use a sharper basemap", "only map in summer"]),
 answerIdx: 1,
 explain: "Ambiguity in true colour is real; resolving it needs other spectral bands or ancillary data, label it unverified.",
 },
 {
 prompt: "An image shows a flooded field. Which claim is directly supported by the imagery alone?",
 options: JSON.stringify(["the field will flood again next year", "the water came from a river breach", "water covered the field on that date, at that resolution", "the field is now worthless"]),
 answerIdx: 2,
 explain: "Imagery evidences one observation; recurrence, cause and consequence need other measurements, and honest labels.",
 },
 ],
 },
 {
 slug: "terrain-flood-screening-l3",
 title: "Terrain and Flood Screening from Real DEMs",
 subject: "environmental_modeling",
 level: "L3",
 estimatedMin: 45,
 order: 11,
 summary:
 "A rigorous, honest introduction to elevation-based screening: what a DEM measures, how histograms and thresholds turn terrain into exposure numbers, and every way such numbers can mislead.",
 objectives: JSON.stringify([
 "Describe how a DEM is built and what its vertical accuracy means in practice",
 "Compute and interpret an elevation histogram for a real coastal window",
 "Explain the bathtub assumption and enumerate what it excludes",
 "Report a screening result with its uncertainty instead of a false-precision flood map",
 ]),
 lessons: [
 {
 slug: "ter-fl-dem-nature",
 title: "A DEM Is a Measurement, Not the Ground",
 body: `A Digital Elevation Model stores one elevation value per grid cell: Copernicus GLO-30 stores one per ~30 m square, derived from radar interferometry (TanDEM-X). That value is the best single estimate of the surface height in that cell, measured around 2011-2015. It is not the ground truth in any legal sense: radar returns can misread dense urban cores, water surfaces and steep slopes, vertical accuracy is typically 1-4 m depending on terrain, and a city built after the measurement window does not exist in the model at all.\n\nThe practical consequence: at a coastal flat where everything is between 0 and 3 m, vertical error is the same order as the signal. A cell reading '1.2 m' might truthfully be 0.4 m or 2.4 m. Any screening built on such data must carry that uncertainty forward, or it manufactures false precision, the cardinal sin of applied GIS.\n\nReading a DEM well therefore starts with three questions: how was it measured, when, and what does one cell represent? Only then do numbers like 'median elevation 11.5 m' mean anything.`,
 exercise:
 "In Earth Futures, run the sea-level exposure tool for Karachi with the default window and read the full metadata block: dataset, attribution, resolution, and the 'what is not modeled' list. Then re-run for a hilly inland location and compare the histograms, note how coastal flats compress the distribution toward zero.",
 exerciseDept: "futures",
 datasetRefs: JSON.stringify([
 { title: "Copernicus DEM GLO-30", source: "ESA/DLR Copernicus", license: "free use with attribution", url: "https://spacedata.copernicus.eu" },
 ]),
 },
 {
 slug: "ter-fl-histogram-threshold",
 title: "From Histogram to Exposure Fraction",
 body: `An elevation histogram turns thousands of pixels into one interpretable shape. A coastal city shows a long low shoulder (beaches, ports, tidal flats), a dense mid-range bulge (the built city), and a tail (hills). The exposure question, 'what share of the window sits at or below X metres?', is simply a read-off from that histogram's cumulative curve, and its honesty depends on two disclosures: the exact window (edge effects, lesson learned) and the cell treatment (open-water cells read 0 m and are counted, inflating the 'exposed' share).\n\nThe threshold itself deserves scrutiny. 'Below 2 m' is a scenario level, not a prophecy: it assumes the sea rises uniformly 2 m and nothing else changes. Real flood extent depends on tides, storm surge, drainage, defenses, and how water moves, none of which a static DEM contains. That is why the platform calls the output 'bathtub screening' and labels it NOT a flood map.\n\nThe professional pattern you should internalise: measurement (DEM) → stated assumption (uniform level) → computed fraction (with cell semantics disclosed) → honest uncertainty statement. Every step is explicit; none is hidden in a pretty map.`,
 exercise:
 "Run sea-level exposure for a delta city (try 22.3, 91.8: Khulna region) and a cliff city (try 36.1, 5.35: Gibraltar). For each, note the percentage below 1 m and below 3 m. Write two sentences explaining why the same threshold produces wildly different fractions, and which disclosure matters most in each case.",
 exerciseDept: "futures",
 datasetRefs: JSON.stringify([
 { title: "Copernicus DEM GLO-30", source: "ESA/DLR Copernicus", license: "free use with attribution", url: "https://spacedata.copernicus.eu" },
 ]),
 },
 {
 slug: "ter-fl-reporting",
 title: "Reporting a Screening Without Lying",
 body: `A screening number is only as useful as its honesty budget. A report that says '34.7% of the area is below 2 m' implies a precision the data cannot carry; the defensible phrasing is 'roughly a third of the sampled cells sit at or below 2 m, within a DEM whose vertical error (1-4 m) is comparable to the threshold itself'. Notice what changed: the claim became a range, the uncertainty became part of the sentence, and nobody can quote you a fake number.\n\nThe complete report carries: (1) the exact window and its stitching/clamping status; (2) the DEM name, resolution and measurement era; (3) the assumption list, including the bathtub simplification and the counting of open-water cells; (4) the exclusion list, surge, tides, drainage, defenses, future construction; (5) the recommendation boundary: screening supports a feasibility conversation, not an engineering decision. Every export on this platform embeds exactly these blocks.\n\nThis is what 'honest GIS' means operationally: not fewer numbers, but numbers that carry their own conditions of validity. When you present terrain numbers to a decision-maker, you are not selling certainty, you are pricing ignorance.`,
 exercise:
 "Run sea-level exposure for any coastal location of your choice and export the JSON. Open it and find the disclaimer, the whatIsNotModeled list and the fraction table. Then write, in three sentences, how you would present this result to a non-technical audience without overstating it.",
 exerciseDept: "futures",
 datasetRefs: JSON.stringify([
 { title: "Copernicus DEM GLO-30", source: "ESA/DLR Copernicus", license: "free use with attribution", url: "https://spacedata.copernicus.eu" },
 ]),
 },
 ],
 quiz: [
 {
 prompt: "Copernicus GLO-30 says a coastal cell is 1.2 m. Its true elevation is…",
 options: JSON.stringify(["exactly 1.2 m", "between roughly 0.4 and 2.4 m, given 1-4 m vertical error", "always 0 m near the sea", "unknown: DEMs never apply to coasts"]),
 answerIdx: 1,
 explain: "DEM vertical error (1-4 m) is the same order as the threshold on coastal flats, uncertainty must be carried forward.",
 },
 {
 prompt: "In a flood-screening fraction, open-water cells (elevation ~0 m)…",
 options: JSON.stringify(["are excluded automatically", "are counted in the 'below threshold' share, so the fraction can overstate land exposure", "are counted as hills", "make the DEM invalid"]),
 answerIdx: 1,
 explain: "A 0 m cell may be sea, tidal flat or low land, the platform discloses this cell semantics explicitly.",
 },
 {
 prompt: "Which sentence reports a screening result most honestly?",
 options: JSON.stringify(["'34.7% of the city will flood at +2 m'", "'the flood risk is high'", "'roughly a third of sampled cells sit at or below 2 m; DEM vertical error is comparable to the threshold; this is screening, not a flood map'", "'2 m rise is safe'"]),
 answerIdx: 2,
 explain: "Range + uncertainty + stated assumption + purpose boundary, the four-part honest report.",
 },
 ],
 },
 {
 slug: "transparent-mcda-l3",
 title: "Transparent Site Suitability: MCDA Without the Black Box",
 subject: "spatial_planning",
 level: "L3",
 estimatedMin: 45,
 order: 12,
 summary:
 "Multi-criteria decision analysis is where GIS meets judgement. Learn to build a suitability score whose every factor, normalization and weight is visible, and to defend its limits.",
 objectives: JSON.stringify([
 "Structure a siting problem into explicit factors with stated directions",
 "Normalize heterogeneous factor values to a common scale without distorting them",
 "Apply weighted aggregation and defend each weight as a judgement, not a fact",
 "Run a sensitivity check and present results with their decision boundary",
 ]),
 lessons: [
 {
 slug: "mcda-factor-honesty",
 title: "Factors Are Judgements Wearing Numbers",
 body: `Every suitability model starts by choosing factors: distance to settlements, population within reach, available area, shape compactness. Each choice is a judgement about what matters, and each factor has a direction (more is better, or less is better) and a proxy quality. 'Distance to nearest settlement' is a proxy for access; 'population within a 10 km buffer' is a proxy for workforce or market. The map can compute the proxy perfectly and the model can still be wrong, because the judgement behind the proxy is the weak link.\n\nHonest practice states the chain out loud: goal → factor → proxy → measurement → resolution. A factor like 'settled-area access' computed against Natural Earth's 110 m populated places is honest at regional scale and absurd at neighbourhood scale, the dataset simply does not know about a village of 200 people. This is why EARTH COMMONS' Builder labels the dataset resolution next to every factor it computes.\n\nThe deliverable of this lesson is a discipline: for any factor you ever use, be able to say what it is a proxy FOR, what data it came from, and at what scale that proxy breaks.`,
 exercise:
 "Open Earth Builder and read the factor list shown beside a new sketch. For each of the four factors, write its proxy chain: what it measures, which dataset it uses, and one scale where that proxy would mislead. Keep the list, you will use it in the exercise of lesson 3.",
 exerciseDept: "builder",
 datasetRefs: JSON.stringify([
 { title: "Natural Earth populated places (110m)", source: "Natural Earth", license: "Public domain", url: "https://www.naturalearthdata.com" },
 { title: "OSM raster tiles", source: "OpenStreetMap", license: "ODbL 1.0, © OpenStreetMap contributors", url: "https://www.openstreetmap.org" },
 ]),
 },
 {
 slug: "mcda-normalization-weights",
 title: "Normalization and Weights: Where Models Quietly Decide",
 body: `Factors live on incompatible scales: an area in km², a distance in km, a share in percent. To combine them you must first force them onto a common scale, normalization, and every normalization embeds an opinion. Min-max ('worst becomes 0, best becomes 1') is simple but lets one extreme stretch everything; a threshold curve ('anything above 20 km scores 0') encodes a real-world cut-off; z-scores assume a bell-shaped world. The choice is not mathematical taste, it changes rankings.\n\nThen weights: S = Σ(w·s)/Σw looks neutral, but w=(0.7, 0.1, 0.1, 0.1) has decided the outcome before any geometry was drawn. A weight is an ethics statement about whose priorities count. The professional defence is transparency (publish every weight), justification (say why 0.7), and sensitivity analysis (does the winner change if the top weight drops to 0.5? If yes, your conclusion is fragile and must be presented as such).\n\nBlack-box scoring hides all three decisions. Transparent scoring shows the raw value, the formula, and the weight for every factor, which is exactly what the Builder's MCDA panel does, raw values and all.`,
 exercise:
 "In Earth Builder, sketch a site and move the weight sliders while watching the score. Find a weight configuration where the ranking explanation in the panel changes meaning, then reset to equal weights. Write down the score at equal weights and at your strongest weighting, and state in one sentence which configuration you would defend and why.",
 exerciseDept: "builder",
 datasetRefs: JSON.stringify([
 { title: "Turf.js computation", source: "Turf.js (client-side)", license: "MIT (tool)", url: "https://turfjs.org" },
 ]),
 },
 {
 slug: "mcda-boundaries-review",
 title: "Decision Boundaries and the Review Banner",
 body: `A suitability score ranks options; it does not approve them. The moment a screening score leaves your notebook and enters a decision meeting, its role must be restated: this is a structured comparison of geodata proxies, not an engineering conclusion. That is why serious planning outputs carry a review boundary, on this platform, every Builder export is stamped REQUIRES PROFESSIONAL ENGINEERING REVIEW, and the honest exclusion list (no terrain modeling, no hazard layers, no tenure check) travels with it.\n\nThe mature workflow pairs the score with its sensitivity: report the winner AND the runner-up, the weight set AND the weight set that would flip the ranking, the data resolution AND the scale where the model breaks. If a 10% weight shift changes the winner, say 'the top two sites are statistically tied under this model', that sentence is more useful than a false champion.\n\nFinally, remember what MCDA cannot see: cost, politics, law, ecology on the ground, or the opinions of the people who live there. A model is a way to structure an argument between humans, never a replacement for the argument itself.`,
 exercise:
 "Sketch two candidate sites in Earth Builder (make one deliberately tiny and one large), score both with equal weights, then export the Markdown of the better-scoring one. Find the banner, the formula line (S = Σ(w·s)/Σw) and the exclusion list in the export. Write a 100-word executive summary of the result that a decision-maker could read without being misled.",
 exerciseDept: "builder",
 datasetRefs: JSON.stringify([
 { title: "Natural Earth countries (110m)", source: "Natural Earth", license: "Public domain", url: "https://www.naturalearthdata.com" },
 ]),
 },
 ],
 quiz: [
 {
 prompt: "'Distance to nearest settlement' as a factor is best described as…",
 options: JSON.stringify(["a fact about the land", "a proxy for access, valid at the scale of its source data", "a legal criterion", "an output of the model"]),
 answerIdx: 1,
 explain: "Factors are proxies for goals; their validity is bounded by the source dataset's resolution.",
 },
 {
 prompt: "You assign weight 0.7 to area capacity and 0.1 to the rest. The honest presentation is…",
 options: JSON.stringify(["hide the weights, they are technical", "publish every weight, justify it, and check whether the ranking survives a weight change", "let the software choose weights", "use equal weights so nobody is blamed"]),
 answerIdx: 1,
 explain: "Weights are judgements: transparency + justification + sensitivity is the professional standard.",
 },
 {
 prompt: "A Builder export says REQUIRES PROFESSIONAL ENGINEERING REVIEW because…",
 options: JSON.stringify(["the math might be wrong", "the score compares data proxies only, terrain, hazards, tenure and costs are not modeled, so it cannot be an engineering decision", "exports are legally binding", "the platform is not confident in its geometry"]),
 answerIdx: 1,
 explain: "The banner states the boundary of validity: structured screening supports decisions, it is not one.",
 },
 ],
 },
];

async function main() {
 let courses = 0, lessons = 0, quiz = 0;
 for (const c of COURSES) {
 const { lessons: ls, quiz: qs, ...course } = c;
 const row = await db.course.upsert({
 where: { slug: course.slug },
 update: { ...course },
 create: { ...course },
 });
 courses += 1;
 let li = 0;
 for (const l of ls) {
 li += 1;
 const lessonRow = await db.lesson.upsert({
 where: { slug: l.slug },
 update: {
 courseId: row.id,
 title: l.title,
 body: l.body,
 exercise: l.exercise,
 exerciseDept: l.exerciseDept,
 datasetRefs: l.datasetRefs,
 order: li,
 },
 create: {
 courseId: row.id,
 slug: l.slug,
 title: l.title,
 body: l.body,
 exercise: l.exercise,
 exerciseDept: l.exerciseDept,
 datasetRefs: l.datasetRefs,
 order: li,
 },
 });
 lessons += 1;
 // quiz: replace-all per lesson (idempotent)
 await db.quizQuestion.deleteMany({ where: { lessonId: lessonRow.id } });
 let qi = 0;
 for (const q of qs) {
 qi += 1;
 await db.quizQuestion.create({
 data: {
 lessonId: lessonRow.id,
 prompt: q.prompt,
 options: q.options,
 answerIdx: q.answerIdx,
 explain: q.explain,
 order: qi,
 },
 });
 quiz += 1;
 }
 }
 }
 const counts = {
 courses: await db.course.count(),
 lessons: await db.lesson.count(),
 quiz: await db.quizQuestion.count(),
 };
 console.log(`seeded ${courses} course defs, ${lessons} lessons, ${quiz} quiz questions`);
 console.log("totals:", JSON.stringify(counts));

 // flashcards (Phase 3): global content, upserted by (deckSlug, front) so
 // card ids stay stable and per-user CardReview rows keep pointing at them
 let cardCount = 0;
 for (const card of FLASHCARD_ROWS) {
 await db.flashcard.upsert({
 where: { deckSlug_front: { deckSlug: card.deckSlug, front: card.front } },
 update: { back: card.back, source: card.source, deckTitle: card.deckTitle, order: card.order },
 create: {
 deckSlug: card.deckSlug,
 deckTitle: card.deckTitle,
 front: card.front,
 back: card.back,
 source: card.source,
 order: card.order,
 },
 });
 cardCount += 1;
 }
 console.log(`seeded ${cardCount} flashcards`);
}


// ---------- Flashcards (Phase 3): one deck per course, every card cites its lesson ----------
// Single source of truth is src/data/flashcards.json (also consumed by the
// runtime content bootstrap on production, so the registry can never go empty).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const FLASHCARDS_FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "data", "flashcards.json");
const FLASHCARD_ROWS = JSON.parse(readFileSync(FLASHCARDS_FILE, "utf8"));

main().finally(() => db.$disconnect());
