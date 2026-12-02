# EARTH COMMONS — Cost & Scaling Plan

Version 1.0 | 2026-11-20 | All figures are planning estimates from verified vendor list prices where available (see `research_json/`); treat as assumptions to re-verify quarterly. **No free-tier fantasy: every free plan has limits and every paid tier is budgeted.**

## 1. Development Phase (pre-launch, 6–9 months)

| Item | Monthly |
|---|---|
| Infrastructure Stage 1 (per 09) | $25–60 |
| Domain, email, misc SaaS | $30–50 |
| AI during development (build/eval) | $50–200 |
| Optional: designer/dev contractor capacity | project-defined |
| **Core burn (solo/tiny team)** | **≈ $105–310/mo** |

## 2. Launch & Early Commercial (Stage 2)

| Item | Monthly |
|---|---|
| Infrastructure Stage 2 (per 09) | $260–960 |
| Monitoring/security extras | included above |
| Legal (EULA/ToS review, amortized) | ~$200/mo × first year |
| Pen test (amortized) | ~$150/mo × first year |
| AI serving (10k MAU, metered) | $100–800 (budget-capped per plan) |
| **Total** | **≈ $700–2,100/mo** |

## 3. Unit Economics Model (drivers)

| Driver | Free tier | Scholar | Professional | Institutional |
|---|---|---|---|---|
| Storage quota | 1 GB | 25 GB | 100 GB | 1 TB+ |
| Compute credits (jobs) | 10/mo | 200/mo | 1,000/mo | custom |
| AI tokens | 20k/mo | 200k/mo | 1M/mo | pooled/self-host |
| Tiles/API calls | fair-use | 500k/mo | 2M/mo | custom |
| Price (annual) | $0 | ~$4/mo | ~$12/mo | $2k–20k+/org |

Estimated marginal costs per active user at Stage 2 scale: storage ≈ $0.02–0.10/user-mo; jobs ≈ $0.01–0.05 per typical run; AI ≈ $0.01–0.10 per active session (metered). **Free tier is capped so its cost ≤ 30% of revenue** (enforced by quotas, not hopes).

Break-even sketch: 1,100 paid Pro-equivalents ≈ $13k MRR ≈ Stage-2 costs × 6 + runway margin. Institutional contracts (5–10 orgs at $5k+/yr) accelerate profitability.

## 4. Scaling Levers (in order)
1. CDN absorption (tiles/static) — cheapest capacity.
2. PMTiles static pre-generation for popular regions (kill dynamic-tile cost).
3. Queue autoscaling on spot/preemptible workers.
4. Storage tiering (old imagery → cold tier).
5. Open-weight AI for volume tiers (fixed-cost GPUs replace per-token).
6. Regional caches at enterprise customers (data gravity + latency).

## 5. Cost Guardrails
- Hard per-plan quotas (storage/compute/AI/tiles) with transparent usage dashboards.
- Anomaly alerts: AI spend > 120% forecast, egress spikes, queue depth SLO breaches.
- Annual vendor price review; connector abstraction keeps provider swaps cheap.
