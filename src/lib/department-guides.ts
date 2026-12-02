/**
 * Shared department guide data (V3 Phase 8 help center).
 *
 * Single source of truth consumed by two renderers:
 * - the in-app collapsible "How to use" card (client, department-help.tsx)
 * - the server-rendered /help center page (public, SEO landing content)
 *
 * The steps are written from the actual view implementations (button labels,
 * real sources, real limits), so they teach what each department truly does.
 * Departments without a dedicated guide use the honest generic steps.
 */

export interface DeptGuide {
  steps: string[]
  /** One-line summary used on /help and in meta descriptions. */
  summary: string
}

export type GuideDept =
  | 'atlas'
  | 'mapy'
  | 'geonews'
  | 'gislab'
  | 'thesis'
  | 'notes'
  | 'testinglab'
  | 'solutions'
  | 'workspace'
  | 'academy'
  | 'builder'
  | 'network'
  | 'watch'
  | 'futures'

export const DEPT_GUIDES: Record<GuideDept, DeptGuide> = {
  atlas: {
    summary: 'Global web atlas: 21 basemaps, live rain radar, fires, quakes, hazards and a per-point intelligence briefing.',
    steps: [
      'Type a city, mountain, river or country into the search box ("City, mountain, river, country...") and press Enter or the search button; Nominatim resolves it and the map flies there.',
      'Click anywhere on the map: the identify popup resolves country and nearby places, and the Place Intel panel opens with weather, elevation, flood outlook, hazards, volcanoes and local news for that exact point.',
      'Open the Layers panel to switch among 21 basemaps in 6 groups and live overlays: the animated RainViewer rain radar (play, scrub or refresh the frames), OpenWeatherMap tiles, NASA FIRMS fires, GIBS clouds, USGS quakes and GDACS hazards; failed sources show as red chips.',
      'Use the volcano spotlight to fly to 12 famous volcanoes in one click; GDACS volcano alerts turn on automatically.',
      'Press the ruler to enter measure mode and click point by point for geodesic distances, then clear the measurement when done.',
    ],
  },
  mapy: {
    summary: 'Side-by-side MapLibre 2D map and Cesium 3D globe with synced cameras and one-click curated geography presets.',
    steps: [
      'The left pane is a MapLibre 2D map, the right pane is a Cesium 3D globe; each loads independently and reports its own errors honestly.',
      'Click a preset chip (Physical, Tectonic, Climate, Human, Terrain 3D, Imagery, Live) to stack a curated geography layer in one click; a note about each preset and its data source appears in the status strip below.',
      'Keep "cameras synced" on so moving the 2D map flies the globe to match, or switch to "cameras free" to drive the two engines separately.',
      'Click the 2D map to read exact coordinates in the badge, and hover the globe pins for 12 famous places with reference elevations and depths.',
      'Press "place intel" to jump to the Atlas, where the per-point Place Intel briefing lives.',
    ],
  },
  geonews: {
    summary: 'Geographic news search: GDELT stories for any place with an honest keyword-based hazard summary.',
    steps: [
      'Type a place name (try the examples: Karachi, Punjab, Jakarta, California) and search; Nominatim resolves the place and GDELT returns the freshest news window with stories about it.',
      'Read the hazard summary: tags like flood, quake, storm, fire, drought and landslide are counted from headline keywords, so they are media frequency, not ground truth.',
      'The mini-map flies to the resolved place with a single pin; stories are tagged at place level because GDELT has no per-article coordinates.',
      'Open any story at its publisher with the external-link icon, press refresh to re-query, or export the full list with sources and caveats as a Markdown file.',
    ],
  },
  solutions: {
    summary: 'Problem solver and the 40-vertical GIS industry catalog: ranked issues grounded in live data with mitigation playbooks.',
    steps: [
      'Type a place and a problem (or tap an example like "Karachi flooding" or "Punjab drought").',
      'Press "Solve it": the engine gathers live context first, weather and forecast, flood discharge, climate projections, elevation, nearby quakes and GDACS hazards, and population.',
      'Get 50 ranked issues, rank 1 the most urgent; each shows severity, what the data says, why it happens, a GIS method, a mitigation playbook, datasets and the SDG it maps to.',
      'Every figure comes from the grounded context and AI failures surface verbatim; export the whole briefing as Markdown.',
      'Below the separator sits the static Earth Solutions catalog of curated problem profiles, and every industry dossier there can be shared as a public link.',
    ],
  },
  gislab: {
    summary: 'Algorithm playground: 20 guided labs from first GeoJSON contact through projections, vector analysis and spatial statistics.',
    steps: [
      'Pick a guided lab from the "lab picker (standard GIS syllabus)"; twenty labs run from first GeoJSON contact through projections, vector analysis and spatial statistics.',
      'Inputs A and B come preloaded with honest sample data (Natural Earth, PB2002 plates); geocode a place into an input, upload your own GeoJSON into input A, or reload the samples.',
      'Press "Run the lab": geometry executes server-side with real turf.js via /api/gislab/run and the result draws on the map with toggleable layers.',
      'Chain the result into input A or B for multi-step analysis, download the result GeoJSON, or download the lab report, which prints the actual method used (meta.formula) and labels approximations like geodesic buffers.',
    ],
  },
  thesis: {
    summary: 'Account-backed thesis workspace with autosaving sections, live OpenAlex and Crossref citations, and DOCX export.',
    steps: [
      'Sign in first: the thesis workspace is account-backed, so signed-out visitors see a sign-in card instead of a fake editor.',
      'Structure the thesis as title, abstract and reorderable sections; edits autosave after a short debounce.',
      'Open the Citations tab and search live OpenAlex and Crossref metadata, then add real references to your list; references can be reordered or removed.',
      'Pull an opening line from the verified quote bank, or follow the Reading room into the Earth Library route.',
      'Press "Export DOCX" to download the whole thesis as a structured document with numbered references.',
    ],
  },
  notes: {
    summary: 'Field diary: dated entries with mood stamps, tags, honest weather lines and DOCX, XLSX and PDF exports.',
    steps: [
      'Sign in, then start a new dated entry from the entry list.',
      'Write on the lined paper, stamp a mood (calm, busy, stormy, focused) and add comma-separated tags; the entry autosaves as you type.',
      'Press the weather button to write an honest "weather of the day" line from the Open-Meteo forecast for the entry date.',
      'Export the entry as DOCX or XLSX, or open the print-ready PDF; the PDF opens a browser print dialog, so choose Save as PDF there.',
      'Search past entries from the list; deleting an entry is permanent and exports do not keep a copy.',
    ],
  },
  testinglab: {
    summary: 'Geoscience calculators with published verification cases, a report cart and a CSV/GeoJSON file analyzer.',
    steps: [
      'Pick a calculator from the catalog on the left, grouped by discipline; the catalog is self-describing and fetched from the Testing Lab API.',
      'Fill the labeled inputs and run it; the result card shows the formula, the assumptions and the attribution next to the big tnum result.',
      'Expand "Verification: verified against known values" to see the exact published or identity-anchored test cases each calculator is checked against.',
      'Press "Add to report cart" to collect runs, then export the cart as one calculation report in Markdown.',
      'Drop a CSV or GeoJSON file into the analyzer for structural stats and warnings, and add those file stats to the report cart too.',
    ],
  },
  workspace: {
    summary: 'Your saved places, diary notes and projects, all account-backed, with public share links for any saved view.',
    steps: [
      'Sign in to open your workspace; everything in it is stored in the platform database against your account.',
      'Save a place from the Atlas with the "Save place" action; it lands here with coordinates, zoom and an optional note.',
      'Press "Share public link" on a saved place to publish a snapshot page that works for signed-out visitors; the link is yours and can be revoked any time.',
      'Notes and projects live here too; deleting anything here is permanent.',
    ],
  },
  academy: {
    summary: 'Structured learning: verified courses with graded quizzes, SM-2 flashcards, auto-verified learning paths, certificates and classrooms.',
    steps: [
      'Start in Courses: every lesson ends with a graded quiz scored on the server; completion is recorded, never self-marked.',
      'Drill flashcards with the SM-2 spaced-repetition scheduler; the due queue is computed from your real review history.',
      'Learning paths chain courses and action steps; path steps auto-verify from your real records, and finishing a path course flips the path step instantly.',
      'Claim a certificate when every lesson of a course is complete; the platform re-reads your progress server side, then you can print it, verify it publicly, or share it as a public link.',
      'Teachers create a class in the Classes tab, share the join code, assign courses or paths, and watch per-student progress update from real records; export the roster as CSV.',
    ],
  },
  builder: {
    summary: 'Site screening with a transparent 4-factor MCDA (settlement access, population reach, capacity, compactness) on real geodata.',
    steps: [
      'Draw a site polygon on the map; area and perimeter compute geodesically as you draw.',
      'Tune the four factor weights (0 to 5 each); the MCDA recomputes live and every factor shows its own score, weight and contribution.',
      'Save the site to your workspace, then export GeoJSON or the full report; every export carries the mandatory professional-review disclaimer.',
      'Press "Share public link" to publish the screening as a snapshot page with its weights and scores; the public page labels it screening support, not a suitability certification.',
    ],
  },
  network: {
    summary: 'Community: live chat with presence, near-live honest fallback polling, and DB-backed message history.',
    steps: [
      'Sign in to chat under your account name, or join as a guest with a display name; guests are rate limited.',
      'The status badge tells the truth: realtime with presence count when the socket is healthy, near-live 5-second polling when it is not.',
      'Messages persist in the database; reload the page and the history comes back.',
      'Report and block controls live in the message log; be kind, this is a learning community.',
    ],
  },
  watch: {
    summary: 'Multi-hazard watch desk: real USGS quakes, GDACS events, flood outlooks, storm tracking and honest per-feed status chips.',
    steps: [
      'Browse the hazard feed cards; every card names its live source and shows a green or red status chip, never a silent failure.',
      'Filter by hazard type or severity; the numbers come from the same feeds the platform cron refreshes hourly.',
      'Push notifications use the browser VAPID pipeline; subscribe and a real push fires when the digest triggers.',
      'Threshold-based personal alert rules arrive in the alerts engine; until then the digest bell is the honest baseline.',
    ],
  },
  futures: {
    summary: 'Forward-looking climate views: Open-Meteo seasonal outlooks and CMIP6-aligned projections with honest uncertainty notes.',
    steps: [
      'Search a place; the futures engine pulls seasonal and long-range climate signals from keyless open APIs.',
      'Read the trend cards with their uncertainty notes; projections are model output, not predictions of specific events.',
      'Export the briefing as Markdown for coursework.',
      'Combine with Time Machine historical imagery for past-versus-future comparisons.',
    ],
  },
}

export const GENERIC_GUIDE: DeptGuide = {
  summary: 'A platform department with live open-data sources, honest status chips and exports.',
  steps: [
    'Open this department from the top navigation; the title above the view tells you what it does.',
    'Explore the panels and controls; every data panel names its live sources and surfaces failures verbatim instead of hiding them.',
    'Anything you create that needs an account, like saved places, notes or theses, links to your workspace once you sign in.',
  ],
}

export function guideFor(dept: string): DeptGuide {
  return (DEPT_GUIDES as Record<string, DeptGuide | undefined>)[dept] ?? GENERIC_GUIDE
}

/** Ordered department list for the /help center, grouped by audience. */
export const HELP_SECTIONS: { title: string; blurb: string; depts: GuideDept[] }[] = [
  {
    title: 'Maps and intelligence',
    blurb: 'Where you look at the Earth and pull per-point answers.',
    depts: ['atlas', 'mapy', 'watch', 'geonews', 'futures'],
  },
  {
    title: 'Analysis and fieldwork',
    blurb: 'Where you run methods, calculate, sketch sites and write.',
    depts: ['gislab', 'builder', 'testinglab', 'thesis', 'notes', 'workspace'],
  },
  {
    title: 'Learning and community',
    blurb: 'Where you learn structured GIS and meet the community.',
    depts: ['academy', 'solutions', 'network'],
  },
]

export const DEPT_LABELS_HELP: Record<GuideDept, string> = {
  atlas: 'Atlas',
  mapy: 'MAPY: Map + Globe',
  geonews: 'Geo News',
  gislab: 'GIS LAB',
  thesis: 'Thesis and Research Hub',
  notes: 'Notes: field diary',
  testinglab: 'Testing Lab',
  solutions: 'Earth Solutions',
  workspace: 'My Workspace',
  academy: 'Earth Academy',
  builder: 'Earth Builder',
  network: 'Earth Network',
  watch: 'Earth Watch',
  futures: 'Earth Futures',
}
