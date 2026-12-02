# EARTH COMMONS — Performance, Reliability & Testing Plan

Version 1.0 | 2026-11-20 | **No target below is claimed as achieved until measured** (Phase 1 exit gate).

## 1. Performance Budgets (targets to verify)

| Metric | Target | Method |
|---|---|---|
| Atlas first contentful paint (desktop) | ≤ 1.5 s on 4G mid-tier | Lighthouse CI |
| LCP atlas route | ≤ 2.5 s | Lighthouse CI |
| Basemap tile p95 (CDN-cached) | ≤ 300 ms | synthetic + RUM |
| Dynamic COG tile p95 (TiTiler) | ≤ 600 ms (cached ≤ 300 ms) | load tests |
| Entity search p95 | ≤ 500 ms | API tests |
| Zonal stats (10k km², 30 m raster) | ≤ 20 s (queued job) | benchmark suite |
| Vector layer click-through | ≤ 100 ms hover response | perf tracing |
| Web worker budget | main thread < 50 ms/frame during pan | Chrome tracing |
| Memory (atlas tab) | < 500 MB typical session | heap snapshots |
| API p95 general | ≤ 400 ms | k6 suite |
| Job queue wait p95 (paid) | ≤ 30 s | queue metrics |

Techniques: vector tiles + PMTiles static-first; COG overviews; CDN cache-headers (immutable tiles); lazy department bundles; Web Workers for client geometry; PostGIS prepared statements + spatial indexes (GiST) + BRIN time tables; debounce/throttle map ops; WebGL layer caps; virtualized attribute tables; skeleton+streaming for slow panels.

## 2. Reliability
- Uptime SLO 99.5% (Stage 2); error budget policy — feature freezes when budget burned.
- Graceful degradation: tiles fallback → lower zoom overviews; AI unavailable → all tools remain; job queue backlog → visible queue position + SLA messaging.
- Chaos-lite drills quarterly: worker kill, DB failover, provider connector outage (circuit breaker + stale-cache display with "last updated" stamps).

## 3. Test Plan

| Layer | Coverage |
|---|---|
| Unit | connectors, geometry ops, quota math, licence resolver (≥ 80% on core libs) |
| Contract | OpenAPI schema tests per endpoint; connector adapters vs fixtures |
| Spatial correctness | golden datasets: known answers for buffers/intersects/zonal stats/watershed delineation (GRASS cross-check vs in-house) |
| Integration | upload→tile→analyze→export happy paths (workflows W1–W7 automated) |
| E2E | Playwright: auth, atlas nav, run flood model (fixture), notes sync, AI tool run (mocked LLM) |
| Load | k6: 10k concurrent map sessions, 1k API rps, 100 concurrent jobs; find saturation point |
| Stress | burst tiles 50k rps via CDN replay; queue flood 10k jobs (priority fairness) |
| Security | OWASP ZAP baseline, dependency audit, fuzz upload endpoints, AI injection suite |
| A11y | axe-core CI on shell + key routes; manual screen-reader pass per release |
| Backup/DR | monthly restore drill with timing report |
| Cross-browser/device | Chrome/Firefox/Safari/Edge; iOS/Android tablet+phone matrix (BrowserStack-class) |
| Data pipeline integrity | checksum verification on all ingested datasets; provenance replay tests |

## 4. Benchmarks as Products
Spatial query benchmark suite (PostGIS): point-in-polygon 1M rows, nearest-neighbor 100k, intersection 50k×50k — results published internally each release; regressions block merges.
