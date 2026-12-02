# EARTH COMMONS — System Architecture

Version 1.0 | 2026-11-20 | Diagrams: `diagrams/system_architecture.png`, `diagrams/data_flow.png`, `diagrams/ai_tool_execution.png`

## 1. Architecture Style: Modular Monolith + Workers (not microservices)

Rationale: a startup-scale team cannot operate 15 microservices; but GIS processing must never run inside the web server. Therefore:

| Unit | Technology | Notes |
|---|---|---|
| **Web app (BFF)** | Next.js 16 App Router (TypeScript) | UI + thin API routes; no heavy GIS work here |
| **Core API** | FastAPI (Python) | Catalogue, projects, authz decisions, search, connectors |
| **Job engine** | FastAPI + Redis-class queue + workers | All geoprocessing, tiling, reports, AI calls |
| **Geospatial workers** | Python containers: GDAL, Rasterio, GeoPandas, GRASS subprocess, OTB (later) | Horizontally scaled; GPU pool optional (Stage 3) |
| **Tile/imagery service** | TiTiler-class (Python) | COG → tiles on demand; cached at CDN |
| **Spatial DB** | Postgres + PostGIS (Supabase → self-managed) | Metadata + spatial queries |
| **Object storage + CDN** | Supabase Storage → S3/R2 + Cloudflare | COGs, PMTiles, exports |
| **Search** | Postgres FTS → Meilisearch | Catalogue/notes/entity search |
| **AI gateway** | Provider-agnostic router (see 13) | Tool-calling, rate limits, cost meters |
| **Observability** | OpenTelemetry + Grafana-class stack | Logs, metrics, traces |

**When to split services later:** tile service (if traffic scale diverges), OGC endpoint service (institutional), AI inference (if self-hosted GPU pool), photogrammetry (AGPL isolation). Trigger metrics in `09_CLOUD_INFRASTRUCTURE.md`.

## 2. Component Map

```
[Browser: MapLibre 2D + CesiumJS 3D + workspace UI]
      │ HTTPS (JWT)
      ▼
[BFF Next.js API routes] ──► [Core FastAPI]
      │                            │
      │                      ┌─────┴─────────────────────────┐
      │                      │ Redis queue                    │
      │                      ▼                                ▼
      │              [GIS workers]                       [AI gateway]
      │         (GDAL/GRASS/OTB/ml)                     (LLM+tools, sandbox)
      │                      │                                │
      ▼                      ▼                                ▼
[PostGIS]◄──────────[Object storage (COG/PMTiles)]────►[CDN edge]
                             ▲
      [External data connectors]: CDSE STAC · NASA CMR/GIBS · USGS · WorldPop · Overture/OSM · CDS
```

## 3. API Architecture (versioned REST, OpenAPI-first)

- `/api/v1/catalogue/*` datasets, layers, licences (GET; admin POST)
- `/api/v1/entities/*` geo entities, search, country pages
- `/api/v1/projects/*` research projects, notes, members
- `/api/v1/jobs/*` submit/status/cancel; idempotency keys
- `/api/v1/models/*` registry, runs, scenarios
- `/api/v1/historical/*` time machine items
- `/api/v1/ai/*` chat, tool sessions (scoped tokens)
- `/api/v1/tiles/*` (BFF proxy → tile service; CDN in front)
- `/api/v1/billing/*` plans, usage (internal)
AuthN: Supabase JWT → verified at BFF; service-to-service via mTLS/network rules + signed internal tokens.
AuthZ: policy service (RBAC + ownership + org membership) — evaluated in Core API, enforced by RLS as defense-in-depth.

## 4. Authentication Flow
1. Browser → Supabase Auth (email/password, OAuth providers, TOTP MFA) → JWT (15 min) + refresh.
2. BFF validates JWT, forwards claims to Core API.
3. Core API resolves effective permissions (role + org + resource ownership).
4. Sensitive ops (delete project, publish, export org data) require step-up (MFA freshness) + audit event.
5. AI tool calls get short-lived, tool-scoped tokens bound to a session and job.

## 5. GIS Processing Workflow (job lifecycle)
submit (validated JSON spec) → quota check → enqueue (priority by plan) → worker picks (leases) → execute in sandbox container (no egress except allow-listed connectors) → write outputs to storage → register provenance (inputs checksums, versions, params) → notify (websocket + webhook) → results cached.
Failure policy: retry ×2 idempotent ops; dead-letter + user-visible error report; every run's logs retained 30 days.

## 6. AI Tool Execution Workflow
1. User message → AI gateway with conversation context + **tool manifest** (scoped by user permissions).
2. Planner (LLM) emits tool calls: `catalogue.search`, `layer.stats`, `geometry.measure`, `model.explain`, `sql.draft` (never auto-execute), `script.draft` (sandboxed later, user-approved).
3. Gateway executes tools via internal API **with the user's effective permissions** (no privilege escalation).
4. Results (JSON + citations) returned to planner → grounded answer.
5. Every interaction + tool call stored (`ai_interactions`) with cost accounting.
6. Hard blocks: no write/delete/publish tools without explicit `authorization` flag; prompt-injection defenses per `10_SECURITY_AND_THREAT_MODEL.md`.

## 7. Provider Independence
Connectors implement: `discover/describe/stream/stat/licence/health`. Logical dataset IDs everywhere in code (e.g., `dem.copernicus.glo30`), resolved via connector registry config. Provider swap = config + connector implementation; zero UI/API changes.
