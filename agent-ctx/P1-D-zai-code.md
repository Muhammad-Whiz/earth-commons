# P1-D work record (agent: Z.ai Code, 2026-11-23)

Task: batch D (live-data departments) student/ease-of-use features: Watch NEW-since-last-look badges, Geo News copy citations, Network copy project link, Futures copy run summary, Integrations read-only key status chips + refresh timestamp, Build Status pulse uptime trend sparkline. Scope honored: only earth-watch-view.tsx, geo-news-view.tsx, network-view.tsx, futures-view.tsx, integrations-view.tsx, coverage-view.tsx, plus one new shared helper src/lib/clipboard.ts. No API routes created or modified; page.tsx untouched; no dev server/build/deploy/commit run.

## Files changed and why

1. src/components/earth/earth-watch-view.tsx (flat 1-space indent, style preserved)
   - New module-level helpers: WATCH_SEEN_KEY = 'ec-watch-seen', WATCH_SEEN_CAP = 2000, WatchSeenState, readWatchSeen(). Reading is wrapped in try/catch; on ANY failure (storage disabled, corrupt JSON, SecurityError) it returns storageOk=false and the UI treats everything as seen (no NEW badges, nothing guessed).
   - Component state `seen` loaded once at mount via effect (never during SSR render, so no hydration mismatch). `markSeen(items)` folds the displayed HazardItem ids into the set, caps at 2000 (oldest dropped), persists the JSON array, and flips storageOk=false if the write throws (quota/disabled), keeping the session honest.
   - `newIds` useMemo: feed items whose id is not in the seen set (empty set when storage unavailable). `hazardCard` now renders a small primary-colored NEW Badge (bg-primary, text-[10px], title="First time this entry appeared in your feed") next to the existing alert-level badge; wrapper span keeps the old layout. Applies to volcanoes/earthquakes/storms tabs via the same card renderer.
   - 8-second timer effect: after a feed load settles, current ids are marked seen (badges clear). handleRefresh marks the currently displayed ids seen BEFORE refetching, so the next response re-flags only genuinely new ids. Legend and attribution untouched.

2. src/components/earth/geo-news-view.tsx (1-space-per-level indent + semicolon imports, style preserved)
   - New copyCitations(d): numbered Markdown list `[n] title. domain. YYYY-MM-DD (or 'date unknown'). url` plus place/fetched header and the feed's own attribution line; every field comes from the loaded response, nothing invented.
   - "Copy citations" Button in the results header row (replacing the bare count paragraph with a flex row): disabled when zero articles, aria-label, success toast "Citations copied" with article count, destructive toast when the clipboard is unavailable. Imports added: Copy icon, toast, copyText.

3. src/components/earth/network-view.tsx (flat 1-space indent, style preserved)
   - copyItemLink(id): copies `${location.origin}/#${id}` (the app has NO existing hash/share shape, verified by grep; no id is ever faked). Toast "Link copied" with the URL as description; destructive toast on clipboard failure.
   - Ghost icon-button (Copy icon, h-6 w-6, aria-labels) on every feed activity item that has a stable DB id (confirmed /api/network/feed selects id) and on every public project card in the shelf (stable project id). Guarded with `{x.id && ...}` so items without a stable id get no button.

4. src/components/earth/futures-view.tsx (flat 1-space indent, style preserved)
   - Shared copyRunSummary(title, lines) + toastRunCopy(ok) helpers next to download().
   - Per-completed-run "Copy run summary (Markdown)" secondary buttons beside the existing Export JSON buttons in all four tools: SeaLevel (stats min/median/max, per-level percentages exactly as the table shows, inputs incl. tile-coverage text, method/assumptions/uncertainty/sources copied verbatim from the same strings MetaBlock renders), Precip (climatology mean/spread, recent total, anomaly %, z-score with the same reading thresholds), Pop (observed pop via fmtPop, CAGR, 2050 mid and low-high band), Ensemble (point, modelsCount/total, per-source ok/error chips text, per-day mean/spread/agreement + per-model values as charted, note, fetchedAt). All buttons render only when a run exists and carry disabled guards. No invented numbers; unicode strings reuse the file's own characters (≤, −, ±, –), none of which are em dashes.

5. src/components/earth/integrations-view.tsx (flat 1-space indent, style preserved)
   - New admin-only "Client-side key status (read-only)" Card in the Key Vault (the whole view is already admin-gated; non-admin early return unchanged): per-category rows for maptiler/cesium/openweather, each with an ok/missing chip + a per-category Test button that re-runs the check.
   - Data comes ONLY from the two existing public endpoints: /api/health (env-only booleans at keys.*) and /api/config/public (env or enabled vault row). env=true renders "ok (env)", resolved-but-not-env renders "ok (vault)", neither renders "missing" (destructive). The endpoints do return key values by design, but this panel renders booleans only and never displays/stores a value; no new endpoints created.
   - Refresh timestamp: chips show "checked HH:MM:SS" (+ "checking…" while loading); the existing header key-status line now reads "N/M services resolving · as of HH:MM:SS" using query.dataUpdatedAt, plus a small ghost Refresh button (invalidates the integrations query).

6. src/components/earth/coverage-view.tsx (flat 1-space indent, style preserved)
   - trend useMemo: last up to 15 SystemPulse rows from the existing GET /api/cron/pulse?mode=latest (route returns take:10; the honest count fetched is what renders), reversed oldest-to-newest, ratio = okCount/totalCount.
   - Pure-SVG inline sparkline (no new deps) inside the System pulse card: one bar per run, emerald when fully green, amber otherwise, <title> tooltip with timestamp and okCount/totalCount. aria-hidden svg + sr-only fallback paragraph "Uptime trend, last N pulses, X of N fully green". Visible caption states "X of N runs fully green · showing the N run(s) the pulse store returned (capped at 15)" so a short history is stated, never padded. Endpoint errors still surface via the existing pulse.error line.

7. src/lib/clipboard.ts (new, additive)
   - copyText(text): navigator.clipboard.writeText with try/catch, fallback to the hidden-textarea execCommand pattern already used in earth-library-view. Shared by geo-news/network/futures so each view does not duplicate it.

## localStorage keys
- ec-watch-seen: JSON array of hazard item ids, capped at 2000 (oldest dropped on overflow). Written only on user-visible feed state changes (8 s after load / Refresh click). All reads and writes wrapped in try/catch; on any storage failure everything is treated as seen.

## Endpoints consumed (all pre-existing, none created or modified)
- GET /api/health (Integrations chips: keys booleans; Build Status already used it)
- GET /api/config/public (Integrations chips: env-or-vault resolution; read the route first, panel renders booleans only)
- GET /api/cron/pulse?mode=latest (Build Status trend; JSON shape confirmed: { pulses: [{ ranAt, trigger, okCount, totalCount, durationMs, results }], cronEnabled, schedule, error? }, take:10)
- GET /api/network/feed, /api/network/projects, /api/network/projects/[id] (ids only, unchanged)

## Verification
- bunx tsc --noEmit: zero errors in all six scope files + clipboard.ts. The only remaining errors are 2 pre-existing ones in timemachine-view.tsx (batch E, out of my scope, untouched).
- bun run lint: clean, em-dash guard passes ("em-dash guard: clean"); no emojis added anywhere.
- dev.log after edits: repeated successful compiles, GET / 200, GET /api/config/public 200, no compile or runtime errors found by grep.
- Indentation of every edit matches each file's existing style (flat 1-space in watch/network/futures/integrations/coverage; 1-space-per-level with semicolon imports in geo-news).

## Risks
- Clipboard requires a secure context; all copy paths toast honestly on failure instead of pretending success.
- ec-watch-seen persists per browser+device only; a cleared storage re-flags everything currently in the feed as NEW once (honest, bounded by the 2000 cap).
- Network copy links are `${origin}/#${id}` anchors per task spec; the SPA does not currently deep-link from the hash, so links land on the platform with the anchor in the URL (no id is fabricated; no routing behavior was changed).
- Integrations chips distinguish env vs vault resolution using two endpoints fetched together; if /api/health is down (503 on DB failure) the panel shows the verbatim error and keeps the last timestamp rather than guessing.
- Build Status trend length is bounded by the endpoint (10 rows today); caption states the honest fetched count, so it self-corrects if the route ever returns more.
