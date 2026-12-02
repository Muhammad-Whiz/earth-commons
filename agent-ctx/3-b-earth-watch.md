# Task 3-b — Earth Watch department (work record)

Agent: Earth Watch builder
Date: 2026-11-21

## Files created (no existing files edited)
1. `src/app/api/watch/events/route.ts` (348 lines) — USGS quakes M2.5+/24h + GDACS + CISA KEV; 10-min cache; per-source 12s AbortController; sourceErrors; 502 only if ALL fail; optional `kinds` CSV filter; `volcanoPredictabilityNote`.
2. `src/app/api/watch/news/route.ts` (233 lines) — `?topic=disasters|world` (zod enum, default disasters); ReliefWeb v2 (15) / GDELT artlist (15); GDELT HTML-error-page detection; verbatim provider errors.
3. `src/app/api/watch/rain/route.ts` (221 lines) — `?lat&lon` zod; Open-Meteo current+hourly (next-24h aligned to current hour) + RainViewer host/frames passthrough; `openMeteoError`/`radarError` verbatim; 0.5°-grid cache; 502 only if both fail.
4. `src/components/earth/earth-watch-view.tsx` (1010 lines) — own MapLibre map (OSM raster, same conventions as map-canvas incl. `setWorkerUrl('/maplibre-gl-worker.mjs')`, CSS import, cleanup on unmount), per-kind GeoJSON sources+circle layers, popups, flyTo zoom 5 on feed hover/click, RainViewer raster toggle, legend card, Tabs panel (Volcanoes/Earthquakes/Storms & Floods/Cyber/Rain/News), amber sourceError banners, volcano predictability note + GVP/USGS links, KEV honesty note, rain sparkline (emerald divs), news sub-toggle, attribution footer.
5. `src/components/earth/earth-watch-types.ts` (121 lines) — shared types + `HAZARD_KINDS`.

## IMPORTANT deviations discovered live (integrator, please read)
- **GDACS**: `geteventlist/geojson` (spec URL) now returns HTTP 404 from GDACS itself. Live API is `geteventlist/MAP?eventtype={VO|TC|FL|WF|DR}` per type (GeoJSON). Route fetches all 5 types in parallel (allSettled), dedups Point vs Polygon/LineString features by eventid+episodeid (Point preferred; polygon/track shapes get a ring centroid). GDACS `severitytext` actually lives in `severitydata.severitytext`; `url` is an object `{geometry, report, details}` → reportUrl. `iso3date` often absent; `fromdate` used.
- **ReliefWeb**: API **v1 decommissioned (HTTP 410)**; v2 requires an **approved appname allowlist** — `appname=earthcommons` currently gets 403 with message "You are not using an approved appname. Kindly request an appname from ReliefWeb here: https://apidoc.reliefweb.int/parameters#appname". Route surfaces this verbatim in sourceErrors. ACTION: register an appname at ReliefWeb and update `RELIEFWEB_URL` in `src/app/api/watch/news/route.ts` (also note v2 dropped `primary_country.location` field include — I include `primary_country` and read `.location` if present).
- **CISA KEV**: HTTP 403 from this sandbox egress (host-level block). Works on normal networks; surfaced honestly in sourceErrors.
- **GDELT**: HTTP 429 throttle (shared sandbox IP, "one request every 5 seconds") or 12s abort; verbatim text surfaced. Code is correct; will work from a clean IP.
- **RainViewer inside Next runtime**: dual-stack host caused `fetch failed (ETIMEDOUT)` (IPv6-first). Fixed with `dns.setDefaultResultOrder("ipv4first")` in the rain route. Reuse this trick for other dual-stack feeds in this sandbox.

## Live counts from this sandbox (events endpoint, 200)
earthquake 58 (USGS) · cyclone 2 · flood 4 · wildfire 7 · drought 13 · volcano 0 (no live GDACS VO alerts at test time) = 84 items. sourceErrors: `cisa-kev: cisa kev HTTP 403`. `kinds=volcano,earthquake` filter verified. Rain: Karachi 0.0mm clear, 24 hourly entries, tz Asia/Karachi, radar host `https://tilecache.rainviewer.com`, 6 past frames / 0 nowcast.

## Integration notes
- Nav wiring in `src/app/page.tsx`: import `{ EarthWatchView } from '@/components/earth/earth-watch-view'`, add `{ id: 'watch', label: 'Watch' }` to NAV, add `case 'watch': return <EarthWatchView />` (DeptId type lives in `src/lib/store.ts`).
- CSP: add `https://tilecache.rainviewer.com` to `img-src` + `connect-src` in `next.config.ts` (radar tiles are built client-side: `${host}${path}/256/{z}/{x}/{y}/2/1_1.png`).
- No npm packages added, no DB, no edits to shared files; `bun run lint` and `tsc --noEmit` clean; dev.log shows no compile errors for watch routes.
