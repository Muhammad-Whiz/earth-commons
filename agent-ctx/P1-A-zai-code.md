# P1-A: Map UX learning aids (Atlas cursor coords, Mapy captions, 3D camera readout)

Agent: Z.ai Code (P1-A)
Date: 2026-11-21
Status: DONE, verified (tsc clean for scope files, lint clean, em-dash guard clean)

## Files changed (scope only)

1. `src/components/earth/atlas-view.tsx`
2. `src/components/earth/mapy-view.tsx`
3. `src/components/earth/globe-3d-view.tsx`

No other files touched. No API routes, no page.tsx, no dev/build/deploy/commit.

## Change summaries

### 1. Atlas: live cursor coordinate readout (status area)

Added a small mono badge over the map at bottom-right (`absolute bottom-9 right-3 z-10`,
above the compact attribution; bottom-left is occupied by the geoman toolbar column and
the scale control, so bottom-right is the only free status corner). Mechanics:

- `map.on('mousemove')` stores `{lat, lng}` into `lastCursorRef` and schedules one
  `requestAnimationFrame`; the rAF callback writes the formatted string directly into
  `cursorSpanRef.current.textContent`. Zero React re-renders per mousemove.
- Clicking the badge toggles decimal (4 dp, hemisphere letter) and DMS
  (`24 deg 51' 36" N` style, implemented as `24deg 51' 36" N` using the degree symbol:
  `24 51' 36" N` with `°`, padded minutes/seconds, N/S/E/W hemisphere letters; negative
  input maps to S/W; 60s/60m rollover guarded). Toggle updates a `cursorDmsRef` mirror +
  state, then repaints the span immediately so no mouse move is needed; a tiny DD/DMS
  chip inside the badge shows the active format (state is only re-rendered on click).
- Copy button (`Button`, icon `Copy` -> `Check` for 2 s) copies exactly the shown format;
  without a reading yet it toasts an honest hint; clipboard failure toasts destructive.
- Mouseout cancels any pending rAF but keeps the last readout visible (so the user can
  still see what they are about to copy).

Exact labels: badge `aria-label="Cursor coordinates, click to switch format"` and
`title="Click to switch decimal / DMS format"`; copy button
`aria-label="Copy cursor coordinates"`. Toasts: "Coordinates copied", "No coordinates
yet", "Copy failed". Module helpers added: `pad2`, `toDMS`, `formatCursorCoords`
(`CursorCoords` type). Cleanup: rAF + copy timer cancelled in the map init effect return.

### 2. Mapy: educational captions for the 7 presets

Added a `teaches: string` field to `PresetDef` and one grounded one-liner per preset
(written after reading the real layer definitions in the file):

- Physical (ne-rivers + ne-lakes, Natural Earth 110m): watersheds and fresh water routes.
- Tectonic (plates = PB2002_boundaries.json): quake clusters line up along edges when
  Live is also on (honest: quakes live in the Live preset, not Tectonic).
- Climate (gibs-lst = MODIS Terra LST daily): surfaces heat and cool differently.
- Human (ne-cities = Natural Earth populated places): where people concentrate.
- Terrain 3D (terrain = AWS terrarium DEM): hillshade + 3D relief expose relief.
- Imagery (gibs-imagery = VIIRS NOAA-20 corrected reflectance, yesterday): real clouds.
- Live (rain = RainViewer past 2.5 h + quakes = USGS M2.5+ 24 h): weather moves, quakes
  cluster along plate edges.

Rendering: the preset chips row keeps its exact content and only lost its `border-b`
(moved to a wrapper `div`), then one `text-[11px] text-muted-foreground` line per active
preset renders directly under the row: `<span className="font-medium">{p.label}:</span>
{p.teaches}`. Existing `note` provenance lines in the bottom status strip are unchanged.
No new icons, no emojis, no fake data.

### 3. Globe 3D: camera position readout (controls overlay)

Added to the existing `status === 'ready'` top-left controls overlay (after the
Day/Night button): a mono badge (`font-mono text-[10px] tnum`) + ghost icon Button
(`Copy` -> `Check` 2 s). Mechanics:

- `viewer.scene.postRender.addEventListener` reads `camera.positionCartographic`,
  converts with `Cesium.Math.toDegrees`, height m -> km; guarded by a timestamp check
  (`camThrottleRef`, 250 ms ~= 4 updates/s); writes into `camReadoutRef` span textContent,
  no React re-render while flying. Wrapped in try/catch so teardown mid-frame degrades
  silently. If Cesium init fails, the readout never renders (it lives inside the
  `status === 'ready'` block) and the existing software-GPU notice is untouched.
- Copy handler writes `lat, lon, heightKm` (4 dp / 4 dp / 1 decimal, no unit in the
  clipboard text); silently no-ops when the viewer is gone or clipboard unavailable.

Exact labels: span `aria-label="Camera position: latitude, longitude, height in
kilometers"`; button `aria-label="Copy camera position"`. Module helper added:
`formatCameraReadout` (`CameraReading` type). Cleanup: postRender listener removed and
copy timer cleared before `viewer.destroy()` in the init effect return.

## Verification

- `bunx tsc --noEmit`: zero errors attributable to the three scope files (rg over the
  output matches nothing). Pre-existing errors exist only in
  `src/components/earth/timemachine-view.tsx` lines 732-733 (another department's file,
  not touched per scope rules).
- `bun run lint`: exit 0, prints `em-dash guard: clean`, eslint reports nothing.
- Dev server (`dev.log` tail): compiles clean, no errors after the changes.
- Browser behaviour cannot be verified from here; orchestrator to check visually
  (per task brief).

## Risks spotted, not changed (out of scope)

- Atlas: in fullscreen the map wrapper (`mapWrapRef`) is what goes fullscreen, so the
  new bottom-right readout (like every other floating stack: search, volcano spotlight,
  control column) is hidden during fullscreen. Consistent with existing behaviour.
- Atlas: clicking MapLibre's compact attribution expands it upward and can transiently
  cover the coordinate badge; user-triggered and transient, left as is.
- Atlas: `cursorDms` state lives alongside a ref mirror; only the click path re-renders
  (2 tiny spans), mousemove stays render-free as required.
- Mapy: the Live caption says quakes "line up along edges" only when Tectonic is also
  on; wording stays honest since the two presets are independent toggles.
- Globe: with software-GPU rasterization the camera readout still updates (it reads the
  camera, not pixels), which is honest; the render-unavailable notice is unchanged.
- Pre-existing `timemachine-view.tsx` tsc errors (732-733) remain; fixing them would
  touch another department's file and was out of scope.
