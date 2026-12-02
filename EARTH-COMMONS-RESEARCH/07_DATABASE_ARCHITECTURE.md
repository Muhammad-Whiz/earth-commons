# EARTH COMMONS — Database & Storage Architecture

Version 1.0 | 2026-11-20

## 1. Provider Evaluation

| Provider | Spatial support | Auth/Storage bundle | Free tier (verified 2026-11-20) | Paid entry | Strengths | Risks | Verdict |
|---|---|---|---|---|---|---|---|
| **Supabase** supabase.com | Postgres + **PostGIS supported** | Built-in Auth, Storage, Realtime, RLS | 500 MB DB, 5 GB egress, 50k MAU, 2 active projects (V) | Pro $25/mo first project (V) | Fastest start; RLS matches our RBAC; storage integrated | Free tier pauses after inactivity; heavier GIS compute belongs outside; egress limits | **ADOPT for Stage 1** |
| **Neon** neon.com | Postgres + PostGIS (extension enable) | DB-only (auth separate) | Free plan: 100 projects, 100 CU-hours each, 1 GB storage (V) | Usage-based | Branching, scale-to-zero, great DX | No auth/storage bundle; separate pieces needed | **Backup option / Stage-2 candidate** |
| Managed Postgres (RDS/Cloud SQL/Azure) | PostGIS full control | none | rarely | ~$25–100+/mo | Full control, VPC, PITR | Ops burden | **Stage 3 target** |
| Self-hosted Postgres | full | none | VM cost | — | Cost at scale, no vendor limits | Ops/backup discipline | Stage 3 option with staff |

**Decision: start on Supabase (Postgres+PostGIS+Auth+Storage), architect for migration.** All application SQL is standard Postgres; Supabase-specific features (Auth, RLS-as-policy host) are isolated behind an interface layer. Migration trigger points defined in `09_CLOUD_INFRASTRUCTURE.md`.

**What must never live in Postgres:** satellite imagery, raw raster archives, global vector dumps, tile caches. Those live in object storage as COG/PMTiles/GeoParquet with metadata rows only in Postgres.

## 2. Storage Tier Model

| Tier | Technology | Contents |
|---|---|---|
| Metadata & transactional | Supabase Postgres + PostGIS | Users, orgs, projects, catalogue, jobs, notes, audit, billing |
| Object storage | Supabase Storage (Stage 1) → S3/R2 (Stage 2+) | Uploads, COGs, PMTiles, exports, report PDFs |
| Cache | Redis-class (Upstash/Dragonfly) | Tiles hot-cache, rate limits, sessions, job queues |
| Search | Postgres FTS (Stage 1) → Meilisearch/OpenSearch (Stage 2) | Catalogue, notes, entity search |
| Analytics | Postgres + columnar reads (Stage 2); warehouse later | Usage records, job metrics |

## 3. Initial Schema (core entities)

```sql
-- Identity & tenancy
users(id PK, email, name, locale, created_at, deleted_at)
organizations(id PK, name, plan, created_at)
org_members(org_id FK, user_id FK, role ENUM owner|admin|editor|viewer)
roles/permissions(role_id, permission_code)          -- fine-grained
api_keys(id, user_id/org_id, scopes[], hash, created_at, revoked_at)
sessions/mfa_secrets(...)                            -- TOTP secrets encrypted

-- Geography domain
geo_entities(id PK, kind ENUM sovereign_state|un_observer|territory|dependency|
             admin_region|disputed_territory|historical_entity|geographic_feature|marine_region,
             names(jsonb), geometry GEOMETRY(MultiPolygon,4326) NULL, status_text, sources(jsonb))
geo_entity_aliases(entity_id FK, alias, lang, valid_period daterange)
datasets(id PK, slug, title, provider_id FK, licence_id FK, geom_type, bbox GEOMETRY,
         temporal_extent daterange, resolution, update_freq, stac_url, docs_url,
         status ENUM verified|unverified|restricted, gaps jsonb)
dataset_versions(id, dataset_id FK, version, released_at, checksum, storage_uri)
data_sources(id PK, provider, official_url, licence_id, attribution_text)
licences(id PK, name, spdx_or_text, commercial_use bool, attribution_required bool,
         redistribution ENUM allowed|restricted|unclear, review_required bool)

-- Catalogue & layers
map_layers(id PK, project_id NULL, dataset_version_id NULL, user_upload_id NULL,
           style jsonb, visibility, opacity, z_order)
projects(id PK, owner_user_id/org_id, kind ENUM atlas|research|builder|academy, title, settings jsonb)
project_members(project_id, user_id, role)
notes(id, owner, parent_kind ENUM project|dataset|entity|location, parent_id,
      body jsonb, location GEOMETRY(Point,4326) NULL, tags[], updated_at)   -- workspace

-- Processing & science
jobs(id PK, kind, params jsonb, status, requested_by, worker_version, started/finished, error)
model_registry(id, name, version, method_text, assumptions jsonb, validation jsonb, limitations)
model_runs(id, model_id FK, job_id FK, inputs jsonb(versions+checksums), params jsonb,
           outputs jsonb(storage_uris), metrics jsonb, uncertainty jsonb,
           disclaimer ENUM observation|reconstruction|model_output|scenario) -- mandatory
scenarios(id, run_id FK, kind ENUM baseline|optimistic|adverse|custom)

-- Historical
historical_items(id PK, typology ENUM original_map|digitized_record|reconstruction|
                 modelled_estimate|modern_observation, date_start, date_end,
                 source_id FK, author, method_text, coverage GEOMETRY, licence_id,
                 uncertainty_text, georef_params jsonb, status ENUM published|disputed)

-- AI
ai_interactions(id, user_id, model_id, tools_called jsonb, citations jsonb, cost_cents, created_at)

-- Commercial & audit
subscriptions(id, org/user, plan, status, period)
usage_records(id, subject, metric ENUM storage|compute_credits|ai_tokens|tiles, amount, at)
audit_events(id, actor, action, object_type, object_id, before/after jsonb, ip, created_at)  -- append-only
```

## 4. Spatial Indexing & Query Strategy

- GiST on all geometry columns; BRIN on time-series tables (usage, audit).
- Geometry stored EPSG:4326 (web delivery) + on-the-fly transforms; analysis rasters referenced by storage URI, not loaded into DB.
- Vector tiles pre-generated at ingest (zoom 0–14 typical; 15+ on-demand) — Postgres never serves tiles at runtime.
- Row-Level Security policies in Supabase mirror the RBAC matrix; same policies migrated to raw Postgres grants at Stage 3.
- Partitioning: `audit_events`, `usage_records`, `jobs` monthly partitions; retention in §6.

## 5. Entity Relationship Overview (diagram: `diagrams/erd.png`)

users ──< org_members >── organizations ──< projects ──< map_layers ──> dataset_versions >── datasets >── licences & data_sources
projects ──< jobs ──< model_runs >── model_registry ; model_runs ──< scenarios
projects ──< notes ; geo_entities ──< historical_items ; jobs ──< audit_events (actor actions)

## 6. Backup, Retention, DR

| Item | Policy |
|---|---|
| DB backups | Supabase daily snapshots Stage 1; PITR from Stage 2 (RPO ≤ 1 h) |
| Object storage | Versioning on; lifecycle: uploads 90-day trash, outputs until deleted |
| Audit events | Append-only; retained ≥ 24 months (institutional contracts may extend) |
| Account deletion | GDPR-class: soft-delete 30 days → purge; exports offered |
| DR drills | Restore test quarterly (documented in 14) |
| Migrations | Alembic/Drizzle-class versioned migrations; forward-only; staged rollout |
