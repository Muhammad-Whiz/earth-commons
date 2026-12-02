# Task 4-d — Earth Solutions (40 GIS industry verticals catalog) — work record

Agent: solutions dept coder. Date: 2026-11-21. All work in /home/z/my-project.

## Files created (ONLY these — no existing file was edited; no git commands)

| Path | Lines | Purpose |
|---|---|---|
| `src/lib/solutions-data.ts` | 777 | exports `Industry`, `IndustryCategory`, `PlatformStatus`, `CATEGORIES` (5), `INDUSTRIES` (40). Static data, zero API calls. |
| `src/components/earth/solutions-view.tsx` | 310 | `export function SolutionsView()` client view for dept id `'solutions'`. Top-of-file integration comment included. |

## View behaviour

- Shell identical to coverage-view: `flex-1 min-h-0 overflow-y-auto scroll-slim p-4`, max-w-6xl.
- Header: "Earth Solutions — 40 industries, one platform" + honest subtitle ("nothing here is faked").
- Search Input (type=search, aria-label) filters name + blurb (lowercase includes).
- Category chips: All + 5 categories with per-category counts, `aria-pressed`, `bg-primary` active state, min-h 28px touch targets.
- Stats row (`role="status"`, computed from data, never hardcoded): 40 industries · 9 live · 20 partial · 11 next · showing N of 40.
- Grid: `grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4`; Cards `p`-padded via CardHeader/CardContent, icon tile `bg-primary/10 text-primary`.
- Status badges: LIVE `bg-emerald-600 text-white`, PARTIAL `bg-amber-500 text-amber-950`, NEXT `variant="outline"`. No indigo/blue anywhere; token-based dark-mode safe.
- Platform box per card: "via {platform.via}" + honest note. Tools = compact external-link chips (`target="_blank" rel="noreferrer"`, ExternalLink icon).
- Empty state with "Clear search and filters"; legend/honesty footer explains LIVE/PARTIAL/NEXT.
- Icons rendered from the icon NAME string via a typed `Record<string, LucideIcon>` map of exactly the 40 used icons (compile-time validity guarantee) + runtime guard `?? MapPin`. Deliberately NOT `import { icons }` (would pull the full 1500-icon barrel into the client bundle).

## Status mapping (all 40, name → status via) — counts 9 live / 20 partial / 11 next

Infrastructure (10): Urban & Regional Planning → live Earth Builder MCDA · Transportation & Traffic → partial Data Library + Earth Atlas · Public Transit → partial Data Library + Earth Atlas · Water & Wastewater → partial Earth Watch + Earth Futures · Electric Utilities & Smart Grids → partial Data Library + Earth Atlas (OpenInfraMap renders OSM power live; dedicated Atlas overlay honestly "next") · Telecommunications → next Earth Atlas (planned overlay) · Oil & Gas Pipelines → partial Data Library + Earth Atlas (OpenInfraMap; same honest overlay note) · Renewable Energy Siting → partial Earth Builder MCDA · Civil Engineering & Construction → partial Earth Builder MCDA (screening-grade, stated) · Aviation & Airports → next Data Library (planned).
Environment & Earth (10): Environmental Conservation → partial Data Library + Earth Watch · Forestry → partial Data Library + Earth Watch · Hydrology & Watersheds → live Earth Futures + Earth Watch · Climate Change & Meteorology → live Earth Watch + Earth Futures · Mining & Geology → partial Data Library · Marine & Coastal → partial Data Library + Earth Futures · Agriculture & Precision Farming → partial Data Library + Earth Watch · Wildlife & Ecology → partial Data Library · Waste Management → next Data Library (planned) · Soil Science → partial Data Library.
Safety & Defense (6): Emergency Management → live Earth Watch · Flood Risk → live Earth Watch + Earth Futures · Wildfire Management → live Earth Watch · Law Enforcement & Crime Analysis → next Data Library (planned) · Fire & Rescue → live Earth Watch · Defense & Military Intelligence → partial Earth 3D (honest note: ellipsoid today, terrain-accurate LOS + MilSymbol later).
Society & Economy (11): Cadastral & Land Surveying → partial Earth Atlas + Earth Builder MCDA (measure/sketch live) · Census & Demographics → partial Data Library · Public Health & Epidemiology → partial Data Library · Parks & Recreation → partial Data Library · Real Estate → next Data Library (planned) · Retail & Site Selection → next Data Library (planned) · Supply Chain & Logistics → next Data Library (planned) · Insurance & Risk → next Data Library (planned) · Banking & Financial → partial Data Library · Archaeology & Heritage → next Data Library (planned) · Tourism → next Earth Atlas (planned).
Geospatial Science (3): Remote Sensing & Photogrammetry → live Earth Time Machine · 3D City Modeling & Digital Twins → live Earth 3D (honest ellipsoid note) · Indoor Mapping → next Earth Atlas (planned).

113 tool links total (2–4 per vertical), all real URLs from the owner's list, official domains.

## Honesty corrections vs the owner's raw mapping (integrator, read this)

The Data Library catalogue (checked `scripts/seed-catalogue.mjs` + `/api/catalogue` DB source) does NOT actually contain Macrostrat, SoilGrids, GBIF, WHO GHO, USGS Water, WDPA, OpenAQ, RIDB, NOAA tides, FIRMS, OpenCelliD or OpenSky. It DOES contain World Bank WDI, WorldPop, GHSL, ESA WorldCover, Dynamic World, Global Forest Watch, OpenTopography, GEBCO, GLiM/OneGeology, Sentinel-1/2, Landsat, ERA5/WorldClim, SRTM, OSM + "Overpass POI queries", Overture, UN Data, HDX. So notes were worded to cite only real catalogue contents (e.g. Mining cites GLiM/OneGeology/GEBCO and marks Macrostrat as "the deeper open stratigraphy API to catalogue next") while keeping the owner's live/partial/next statuses. Same for Electric/Oil&Gas: OpenInfraMap is NOT an Atlas basemap (basemaps are osm/maptiler/gibs) — the note says OSM geometry is queryable via Overpass in the Data Library today and OpenInfraMap renders it live, with a dedicated Atlas overlay honestly "next". Earth 3D is ellipsoid-only (ion token lost — see globe-3d-view.tsx header), so Defense LOS is worded "not terrain-accurate yet". These keep the owner's status mapping while making every sentence true.

## URL fixes from the owner's raw list

- CropScape: used the owner's corrected URL `https://nassgeodata.gmu.edu/CropScape/` (not cropland.cropland.cornell.edu).
- FIRMS: kept owner's API-reference URL `https://firms.modaps.eosdis.nasa.gov/api/area/` verbatim (valid page, no change).
- MacroStrat: kept `https://macrostrat.org/api` verbatim.
- All 58 distinct owner URLs used at least once; every other URL copied verbatim (verified official domains: github.com orgs UDST/eclipse-sumo/USEPA/PyPSA/VROOM-Project/cell2fire/spatialillusions/uber/google/valhalla/CLIMADA-project/OpenDroneMap/3dcitydb all exist; nrel.gov, noaa.gov, usgs.gov, epa.gov, who.int, worldbank.org, copernicus.eu, gdacs.org, etc.).

## Icon validation result

Throwaway check `scripts/check-solutions-icons.ts` (bun, imported `icons` from lucide-react 0.525.0 + INDUSTRIES from the data file): "checked 40 industries (113 tool links) — invalid icons: 0 / ALL ICON NAMES VALID". One fix made during development: `Home` is NOT a valid lucide-react 0.525.0 export (renamed) → Real Estate uses `House`. Throwaway file DELETED. The view's typed ICONS map additionally guarantees compile-time validity; tsc confirmed.

## Verification results

1. `bun run lint` — clean (exit 0, no output).
2. `bunx tsc --noEmit` — zero errors in solutions files. (Pre-existing/unrelated errors exist in `src/app/api/watch/{climate,flood,forecast}/route.ts` from a parallel agent — `fetchedAt` missing in response objects; NOT from this task, left untouched.)
3. `curl http://localhost:3000/` → HTTP 200; dev.log shows no compile errors for the new files.
4. Runtime API calls: none — view is 100% static data per spec.

## Integration notes (for the agent wiring nav)

- In `src/app/page.tsx`: `import { SolutionsView } from '@/components/earth/solutions-view'`, add `{ id: 'solutions', label: 'Solutions' }` to NAV, add `case 'solutions': return <SolutionsView />`; extend `DeptId` union in `src/lib/store.ts` with `'solutions'`. The view fits the existing `<main class="flex-1 flex flex-col min-h-0">` shell exactly like CoverageView (owns its own scroll container; no props).
- Nothing else needed: no env vars, no DB, no new packages, no mini services, no CSP changes (no runtime network calls — external links are plain anchors).
- To add/adjust verticals later, edit `src/lib/solutions-data.ts` only; the icon map in the view must gain the new icon import (tsc will enforce it). Stats recompute automatically.
