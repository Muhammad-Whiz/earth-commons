# Task 6-a — Multi-model rainfall ensemble (API + Futures view section) — work record

Agent: 6-a ensemble coder
Date: 2026-11-21

## Files created
1. `src/components/earth/futures-types.ts` (50 lines) — shared types `EnsembleDay`, `EnsembleSource`, `EnsembleResponse` (+ `EnsembleAgreement` union), imported by BOTH the route and the view. Nulls documented as honest gaps.
2. `src/app/api/futures/ensemble/route.ts` (446 lines) — GET `?lat&lon` (zod, 400 only for bad coords / 429 rate limit). Six sources fetched in parallel via `Promise.allSettled`, each 10 s timeout: openmeteo (keyless), visualcrossing / tomorrow_io / weatherapi_com / pirateweather / meteosource (keys via `getApiKey`, never leaked). Union calendar of in-window dates (today UTC .. +15, ≤16 days); per-day `values` per model, `mean`/`spread` only when ≥2 models, `agree` high ≤2 mm / medium ≤5 mm / low >5 mm. Fixed honest `note`; `modelsCount` = sources ok. 200 always (even all-fail, with every error verbatim-ish, truncated ~160 chars); successful responses (≥1 model ok) cached 15 min on 0.5° grid, all-fail responses NOT cached (retry instead of frozen outage). Rate limit 30/min per IP (`futures-ensemble:`). Header carries the same `dns.setDefaultResultOrder("ipv4first")` + `net.setDefaultAutoSelectFamily(false)` pair as watch/forecast (agent 4-c's dual-stack gotcha).

## Files edited
3. `src/components/earth/futures-view.tsx` (812 → 1024 lines) — all existing tools/tabs preserved verbatim. Additions:
   - New imports: `useQuery`, date-fns `format`/`parseISO`, recharts (`LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as ReTooltip, Legend, ResponsiveContainer`), shadcn Tooltip set, `EnsembleResponse` type.
   - New `EnsembleTool` component + `ENSEMBLE_PALETTE` (emerald #059669, amber #d97706, orange #ea580c, rose #e11d48, teal #0d9488, yellow #ca8a04) + short-label map. Uses the file's existing `LocationSearch` idiom (the view has no shared point state — each tool picks its own point); `useQuery` keyed `['futures-ensemble', lat, lon]`, `enabled: !!loc`, auto-loads on pick, staleTime 5 min.
   - Chart: recharts LineChart in `w-full h-[260px]` ResponsiveContainer, thin per-model lines (ok sources only), thicker `currentColor` consensus-mean line (dark-mode adaptive), date-fns "d MMM" ticks, Legend fontSize 10, mm tooltip formatting.
   - Per-day agreement dots row (emerald/amber/rose/muted + native `title` per dot) with a plain-language caption; server `note` + fetched-time line.
   - Source chips: emerald `ok · N days` / outline `no key` (detected via error prefix) / destructive `error`, each wrapped in a Tooltip (attribution when ok, verbatim error otherwise) inside a `TooltipProvider delayDuration={150}`.
   - Loading spinner (Loader2, file idiom), honest empty state + Retry, error state + Retry.
   - New "Multi-model rainfall ensemble" Card placed after the Tabs (TabsList left at grid-cols-3), with amber honesty banner (volcanic-eruption sentence included), plus updated intro subtitle, a "Rainfall ensemble" line in the Data sources card, and footer text now "3 screening tools + a 6-model rainfall ensemble".

## Reality-driven deviations from spec (verified with key-bearing probes)
- **tomorrow.io**: response has `timelines` at TOP level as an OBJECT keyed by timestep (`{ timelines: { daily: [...] } }`), not `data.timelines[]`. Parser handles object + documented array shapes. Also `precipitationAvg` is absent on this plan's daily values — `rainAccumulationSum` (mm/day total) is used as the honest analogue (comment in code).
- **weatherapi.com**: forecast.json daily field is `day.totalprecip_mm`, not `precip_mm`. Both parsed (spec value first).
- **meteosource**: specced URL `meteosource.com/api/v1/point` now returns a bare **nginx 404** (path retired). Route falls back to the live `/api/v1/flexi/point` with the same params; the owner's current key returns HTTP 403 `"The API key is not allowed to use this tier"` which now surfaces verbatim in `sources[].error` (owner-actionable). Shape parsing stays defensive ("response shape not recognized (honest skip)") for whenever a permitted key works.
- Pirate Weather works and returns ~7 days on this key; Visual Crossing 15; Open-Meteo 16 (and its per-minute quota can transiently fail a round — reported verbatim, request still 200).

## Verification (curl)
- `GET /api/futures/ensemble?lat=24.86&lon=67.01` → 200, 16-day calendar; one round: openmeteo ok(16d)+visualcrossing ok(15d)+pirateweather ok(7d), 3 sources erroring verbatim; another round (after upstream rate-limit reset): 4 models ok (tomorrow_io 5–6d, weatherapi_com 14d) — honest partials, no key leakage.
- `?lat=1.35&lon=103.82` (Singapore, rain) → 200, 5/6 models, mean/spread/agree math confirmed against raw values (e.g. mean 13.8 spread 23.1 → agree "low"; all-zero day → spread 0 → "high").
- Bad coords (`lat=200`, `lat=abc`) → 400 with zod messages.
- `bun run lint` clean; `npx tsc --noEmit` clean for the three files; `GET /` 200 (view compiles).

## Environment notes (honest)
- The auto-managed dev server was NOT running when I started (port 3000 refused; no `next dev` process; dev.log was a stale prior-session log). After polling, I restored it with the standard `bun run dev` (same command the system uses) detached via setsid; it is up on port 3000 and all tests above ran against it. No other state was changed.
- `.env.local` now exists (owner key batch + EARTH_DATABASE_URL), so keyed sources resolve from env via `getApiKey`; DB health 503 earlier in dev.log was pre-existing.
- Temporary probe scripts used to fingerprint upstream shapes were deleted after use (scripts/probe-ensemble*.ts) — no leftovers.
