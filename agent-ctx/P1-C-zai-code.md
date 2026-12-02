# P1-C work record (agent: Z.ai Code, 2026-11-23)

Task: Notes writing stats + streak, GIS LAB bbox honesty fix + Copy result GeoJSON, Testing Lab per-calculation Copy. Scope honored: only notes-view.tsx, gislab-view.tsx, testinglab-view.tsx, and (method/description strings + numeric key names only) src/app/api/gislab/run/route.ts. No dev server/build/deploy/commit run; page.tsx and other routes untouched.

## Files changed and why

1. src/components/earth/notes-view.tsx (2-space indent, no semicolons, style preserved)
   - Added `countWords()` and `writingStreak()` helpers next to `todayStr()`.
   - `NotesView` computes a `stats` useMemo from the loaded entries only: today's words (title+body), total words, and streak (consecutive days with at least one non-empty entry, walking back from today; if today has none it walks from yesterday and flags includesToday=false).
   - One small muted line added in the diary sidebar header area, directly under the New entry / Export all row:
     - zero entries: `no entries yet`
     - otherwise: `today: N words · all entries: N words · X day streak`
     - streak with no entry today: `X day streak, write today to extend`
     - entries exist but no consecutive days: `no streak yet`
   - No new imports needed; stats refresh when the diary query refetches after autosave.

2. src/app/api/gislab/run/route.ts (numeric values unchanged, keys + copy only)
   - bbox numeric keys renamed honestly: `widthKm` -> `widthKmAtMinLat`, `heightKm` -> `heightKmAtMinLon`. The values still come from the same haversine computations (width measured along the min-latitude parallel, height along the min-longitude meridian); I deliberately did NOT use the suggested "widthKmAtMeanLat" name because the computation is at the south edge, not the mean latitude, and mislabeling would repeat the original dishonesty. Comment added in the case block explaining this.
   - FORMULAS.bbox method text now states the edges explicitly and ends with the required sentence verbatim: "for datasets spanning more than 180 degrees of longitude this width figure is not meaningful; read spanLonDeg instead".

3. src/components/earth/gislab-view.tsx (semicolons style preserved)
   - `NUMERIC_LABELS` map: widthKmAtMinLat -> "width at min lat (km)", heightKmAtMinLon -> "height at min lon (km)". Applied in the results footer numeric row (key kept as title attribute) and in buildReport numeric lines. Unknown keys still fall back to the raw key.
   - Lab copy updated so no stale widthKm/heightKm references remain: intro-extent prompt/expected/honestNote and coord-bbox-km prompt/honestNote now describe the edge measurement and point to spanLonDeg for >180-degree spans.
   - New "copy result GeoJSON" Button in the results footer row, placed between "result to B" and the "result GeoJSON" download; disabled={!resp.result}; copies JSON.stringify(resp.result, null, 2) via navigator.clipboard.writeText; success toast "Result GeoJSON copied" with feature count, failure toast variant destructive. Imports added: Copy icon + toast from '@/hooks/use-toast'.

4. src/components/earth/testinglab-view.tsx (no-semicolons style preserved)
   - New async `copyResultOneLiner()` builds `<calculator name>: <display value + unit> (<run formula>)` using the run response exactly as displayed (display ?? valueText, unit appended when present, formula as the method note), copies via navigator.clipboard.writeText, success toast "Calculation copied" with the copied line as description, failure toast destructive.
   - Copy Button wired into the existing button row between "Add to report cart" and the server-time label; disabled={!runResult}; aria-label "Copy the calculation result as a one-line summary". Imports added: Copy icon + toast.

## Verification
- bunx tsc --noEmit: only 2 pre-existing errors in timemachine-view.tsx (untouched, out of scope); zero errors in the four files above.
- bun run lint: clean, em-dash guard clean (no em dash, no emojis added).
- Runtime curl/bun-fetch verification of the API was attempted but the dev server was not listening on port 3000 during the check (prisma db:push env validation failed inside the auto dev script per .zscripts/dev.log); dev.log did show successful compiles + GET / 200 after the edits. Logic verified by reading the routes: keys/copy are additive, no value changes.

## Risks
- MD report and numeric panel of any previously cached GIS LAB response would show old keys until a new run; no other consumer of widthKm/heightKm exists in src (grepped).
- Streak/word counts reflect saved server state only: an in-flight unsaved draft counts after autosave (800 ms) refetch, not before.
- Clipboard buttons need a secure context (https); failure path toasts honestly instead of silently failing.
- Testing Lab copy for object-valued results falls back to JSON.stringify of the result as the value (long but honest).
