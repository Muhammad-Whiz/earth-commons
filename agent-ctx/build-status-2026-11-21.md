# EARTH COMMONS — Build Status 2026-11-21 (session: real-data + cron mandate)

## Deployed
- Production: https://earth-commons-ruby.vercel.app (project `earth-commons`, team `muhammad-whiz-s-projects`, Hobby plan)
- Deployed twice this session with Vercel CLI + token (token stored in `/home/z/my-project/.env` as VERCEL_TOKEN — REDACT in any report)
- vercel.json crons: `/api/cron/pulse` daily 05:20 UTC + `/api/cron/news` daily 05:50 UTC (Hobby = daily only)

## New this session
1. **News overhaul** (`/api/watch/news`): 4 topics (disasters/world/climate/space), per-topic GDELT queries,
   ReliefWeb v2 primary for disasters (still blocked on appname — surfaced honestly), keyed fallback chain
   Tavily → NewsAPI → Currents → Mediastack with a RELEVANCE GATE (title must contain topic keyword —
   fixes the sports-articles regression), article images, URL+title dedupe, 10-min cache.
2. **New routes**: `/api/watch/storms` (NOAA NHC live cyclones, motion trails) and `/api/watch/aircraft`
   (adsb.lol ADS-B, zoom-aware radius; includes DoH+pinned-IP https fallback because one of adsb.lol's
   A-records black-holes from this sandbox egress — plain fetch tried first, works on Vercel).
3. **Time Machine**: Live aircraft toggle (8 s refresh), Tropical cyclones toggle (5 min), quake sequence
   trail (amber dashed polyline, time-ordered), trains got a single-retry (removes spurious 502s).
4. **Atlas**: basemap auto-fallback — when the ACTIVE basemap's tiles error (expired key / domain not
   allow-listed), it switches once to keyless (Esri imagery dark / OSM light) + honest toast.
   This kills the "API key required / blank map" failure mode permanently.
5. **Watch UI**: 4 topic chips, thumbnails, LIVE badge + 90 s auto-refresh, source notes surfaced.
6. Sandbox `.env`: NEXTAUTH_SECRET/NEXTAUTH_URL added (silences next-auth warnings).

## Verified in browser (agent-browser)
- Atlas renders (OSM + NE layers, no key gate), mobile 390x844 responsive, footer sticky.
- Watch news: real relevant headlines (Peru M6.7 quake, LA wildfire, COP31) with images/sources.
- Time Machine: LIVE badge showed `200 trains · 26 aircraft · 0 storms` over Berlin; 309 aircraft over London.

## Live verification (production)
- `/api/watch/news` disasters + climate: relevant Tavily/GDELT articles (GDELT throttles shared IPs 429 →
  fallback chain fires by design). storms: 0 active (honest). aircraft London: 358. Pulse history 10/10 cron.
- Manual pulse GET is 401 by design (CRON_SECRET set on prod; Vercel Cron injects it automatically).

## Known open items (honest)
- ReliefWeb: needs an approved appname from UN OCHA (owner action) — error surfaced verbatim until then.
- xAI key: valid but team has no credits → voice/LLM stays on AxForge/Cohere until credits purchased.
- Mediastack key: 401 (expired/invalid) — chain skips it honestly. Meteosource: unreachable from sandbox.
- GDELT 429s on shared datacenter IPs → fallback chain covers it; per-topic 10-min cache.
- Session cron (job 541387): platform caps at ~3 executions/day (not hourly); cleanup job 541388 at 2026-11-22 11:05 PKT.
