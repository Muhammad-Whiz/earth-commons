# EARTH COMMONS — Cloud Infrastructure & Deployment Scenarios

Version 1.0 | 2026-11-20 | Pricing marked approximate — verify vendor pages before budget lock.

## Provider Comparison

| Provider | Frontend | Backend/workers | DB | Storage/CDN | Fit for EC |
|---|---|---|---|---|---|
| **Vercel** | Excellent (Next.js native) | serverless only — GIS jobs unsuitable | via integration | good | Stage-1 frontend + BFF only |
| **Cloudflare** | Pages/Workers | Workers (limited runtime) | Hyperdrive/Tunnel | R2 (zero egress fees) + CDN best-in-class | Stage-2 storage/CDN; tiles |
| **AWS** | via Amplify/CF | ECS/EKS full control | RDS Postgres+PostGIS, PITR | S3+CloudFront | Stage 3 standard |
| **Google Cloud** | Cloud Run | Cloud Run/GKE | Cloud SQL | GCS+CDN | Stage 3 alternative |
| **Azure** | Static Apps | Container Apps | Azure PG | Blob+FrontDoor | if institutional demand |
| **Hetzner/DO (EU)** | VM | cheap CPU workers | managed PG optional | volumes | Stage-2 worker value pick (≈€10–30/4vCPU-class; verify) |

**Separation enforced from day one:** web app ≠ API ≠ workers ≠ DB ≠ storage ≠ tiles ≠ AI ≠ monitoring. Nothing GIS-heavy ever runs on the web tier.

## Stage 1 — Development & Pilot (target ≤ ~$60/mo)

| Component | Choice | Est. cost |
|---|---|---|
| Frontend+BFF | Vercel Hobby | $0 |
| Database/Auth/Storage | Supabase Free | $0 (limits: 500MB DB/5GB egress — V) |
| Workers | 1× VM (2–4 vCPU, Hetzner/DO) running Docker (GDAL/GRASS stack) | ~$15–30 |
| Cache/queue | Upstash free tier / Redis on same VM | $0 |
| Storage growth | Cloudflare R2 10 GB free | $0 |
| Domain/DNS | Cloudflare | ~$10/yr |
| Monitoring | Grafana Cloud free / Better Stack free | $0 |
| **Total** | | **≈ $25–45/mo** |

Limits: 1 concurrent heavy job class; no PITR; Supabase pause risk on dev branch (mitigate: keep dev project active or Stage-2 early upgrade).

## Stage 2 — Early Commercial (target ≈ $400–900/mo, ≤ 10k MAU)

| Component | Choice | Est. cost |
|---|---|---|
| Frontend+BFF | Vercel Pro $20/user or Cloudflare Pages | $20–60 |
| Database | Supabase Pro $25 (+compute add-on) or Neon Launch/Scale | $25–100 |
| Workers | 2–4 VMs (4–8 vCPU) autoscaled by queue depth | $100–350 |
| Tile service | 2 small VMs (TiTiler) + CDN cache | $50–120 |
| Storage/CDN | R2 (~$15/TB-mo, zero egress) + Cloudflare CDN | $20–100 |
| Cache/queue | Managed Redis (Upstash/Dragonfly cloud) | $10–60 |
| Search | Meilisearch cloud or VM | $0–70 |
| Email/auth extras | Resend-class + TOTP | $10–20 |
| Monitoring/logs | Grafana Cloud / Sentry team | $0–60 |
| Security extras | WAF (Cloudflare), secrets manager | $0–20 |
| **Total** | | **≈ $260–960/mo** |

## Stage 3 — Enterprise Scale (10k–1M users)

| Component | Pattern |
|---|---|
| Frontend | CDN-static + edge; multi-region |
| API | ECS/EKS autoscaled services (or GCP Cloud Run) |
| DB | RDS/Aurora Postgres+PostGIS, read replicas, PITR, per-tenant RLS retained |
| Workers | K8s queue-driven autoscale 10–100 pods; GPU node pool for ML/AI inference |
| Tiles | Dedicated COG-tile fleet + aggressive CDN; PMTiles static for popular regions |
| Storage | S3/R2 multi-TB; lifecycle tiers |
| Analytics | Warehouse (BigQuery/Snowflake-class) for usage science |
| Security | WAF+DDoS, SIEM-class logging, SOC2 roadmap |
| Est. cost | **$5k–50k+/mo depending on traffic & compute** (coarse; refined with real telemetry) |

## Migration Triggers (measurable)
- Supabase→self-managed: DB > 100 GB, or > 200 concurrent spatial queries sustained, or PITR/compliance demands.
- Single-worker fleet → K8s: > 5k jobs/day sustained.
- Add GeoServer/pygeoapi OGC endpoints: first institutional contract requiring WMS/WFS.
- CDN strategy shift: tiles egress > 3 TB/mo (prefer R2/Cloudflare zero-egress economics).

## Disaster Recovery Targets
| Stage | RPO | RTO | Backups |
|---|---|---|---|
| 1 | 24 h | 1–3 days | daily snapshot + storage versioning |
| 2 | ≤ 1 h | ≤ 4 h | PITR + multi-AZ + IaC rebuild runbook |
| 3 | ≤ 15 min | ≤ 1 h | multi-region failover playbook, quarterly drills |
