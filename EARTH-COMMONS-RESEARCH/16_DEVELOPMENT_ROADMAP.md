# EARTH COMMONS — Development Roadmap (Phases 0–10)

Version 1.0 | 2026-11-20 | Durations assume 1–3 senior engineers + part-time design; the platform cannot be "built properly in days." Complexity: S/M/L/XL.

## Phase 0 — Research & Readiness (COMPLETE via this package)
Deliverables: this research suite, licence register, threat model, decision log.
Exit: architecture review + legal review of GPL-subprocess & ODbL strategy + budget approval.

## Phase 1 — Core Platform Foundation (8–10 wks)
Build: repo/monorepo, CI/CD, IaC; Supabase schema (07) + RLS; auth + orgs + RBAC + audit; FastAPI core + connector registry (3 connectors: Natural Earth, OSM/Overture-derived, CDSE STAC read-only); MapLibre workspace (layers, search, measure, compare); upload pipeline (validate→tile) for GeoJSON/Shapefile/GeoTIFF; design system v1 (tokens, shell, map kit); security baseline (CSP, rate limits, secret mgmt, scanning).
Acceptance: PRD §8 criteria; workflows W6 partial; perf targets measured.
Risks: connector scope creep (mitigate: read-only first).

## Phase 2 — Earth Atlas (8–10 wks)
Build: full catalogue + country pages; EO browser (Sentinel-2 scenes + NDVI); elevation profiles; DEM pipeline (Copernicus GLO-30 ingestion); basemap styles; export/print layouts v1; share views.
Acceptance: W1 path (minus AI) end-to-end; Lighthouse targets; coverage-panel honesty test.
Dependencies: Phase 1.

## Phase 3 — Earth Time Machine (6–8 wks)
Build: timeline engine + typology model; LoC PD map subset ingestion; georeferencing tool (GCP warp); boundary time-series pilot (licence-cleared academic set); split/overlay compare; provenance drawer.
Acceptance: W3; every item displays full metadata; no fabricated continuity (audit test).
Dependencies: Phase 2.

## Phase 4 — My Workspace (4–6 wks)
Build: notes CRUD (rich text, images, equations), sticky panel across departments, links to entities/projects/AOIs, tags/folders, autosave+history, search, reminders, recommendation engine v1 (own-content-only).
Acceptance: sticky panel parity in all departments; restore-from-history works.
Dependencies: Phase 1 (can overlap Phase 2–3).

## Phase 5 — Earth Academy + Research (8–10 wks)
Build: curriculum CMS + 12 flagship modules; lesson player with live map exercises; assignment/peer-review flows; portfolio verifier (hash-chained evidence); project workspaces, recipes, version history, citations.
Acceptance: ED1–ED10 subset; RS1–RS7 subset; pilot class (teacher + 30 students) completes a module.
Dependencies: Phases 1–2; overlaps 3–4.

## Phase 6 — Earth Intelligence (8–10 wks)
Build: AI gateway + 8 read-only tools; citation checker; sandbox (script.draft→run with approval); model routing + budgets; admin cost dashboards; self-host guide (Ollama+Qwen-class).
Acceptance: AI1–AI7 subset; injection red-team suite passes; p95 answer < 8 s; zero unauthorized tool calls in audit.
Dependencies: Phase 2 (catalogue), Phase 4 (workspace).

## Phase 7 — Earth Futures (10–12 wks)
Build: job engine hardening; model registry; flood & landslide susceptibility (with validation + ROC); drought monitor (SPI/SPEI); scenario framework (baseline/optimistic/adverse/custom); uncertainty viz; validation datasets policy.
Acceptance: W2 end-to-end; every run shows inputs/versions/assumptions/validation; disclaimers enforced by renderer.
Dependencies: Phase 2, workers from 1, catalogue.

## Phase 8 — Earth Builder (6–8 wks)
Build: sketch editor on terrain; suitability MCDA; constraint stacks; scenario compare; guardrail banners; planning report pack.
Acceptance: W4; banner cannot be dismissed in exports.
Dependencies: Phase 7 analytics reuse.

## Phase 9 — Earth Network (6–8 wks)
Build: profiles + verified portfolios; publishing (public maps/reports); challenges + campaign task-grid (TM-pattern); moderation toolkit; teacher-mediated contact defaults.
Acceptance: CM1–CM8 subset; trust & safety policy published.
Dependencies: Phases 5–6.

## Phase 10 — Commercial & Enterprise Readiness (8–12 wks)
Build: billing (plans/quotas/usage metering), org admin + SSO hooks, audit exports, SLA monitoring page, DR drills, pen test, DPA/EULA finalization, status page.
Acceptance: first paying institutional pilot; security checklist complete; DR drill timed ≤ RTO.
Dependencies: Phases 5–9.

## Sequencing Logic & Parallelism
- Phases 4 can run parallel to 3; Phase 6 after 2; Phase 7 after workers stable; Network last (needs content base).
- Total realistic calendar: **~12–18 months to Phase 10 with a small senior team**; MVP public pilot achievable after Phase 2 (~5–6 months).

## Gate Rule
No phase starts until previous phase's acceptance criteria pass **and** its listed dependencies are green. Each phase ends with a demo + retro + updated risk register.
