# EARTH COMMONS — Risk Register

Version 1.0 | 2026-11-20 | Scale: Likelihood (L) 1–5, Impact (I) 1–5, Score = L×I. Reviewed at each phase gate.

| # | Risk | L | I | Score | Mitigation | Owner |
|---|---|---|---|---|---|---|
| R1 | Legal challenge on GPL/AGPL/ODbL interpretation (GRASS subprocess, OSM-derived tiles) | 2 | 5 | 10 | external counsel review pre-launch; documented rationale; isolation architecture; AGPL never embedded | CTO+Legal |
| R2 | GADM-class licence violation (boundaries shipped commercially) | 2 | 5 | 10 | GADM blocked in code; licence gate in CI; connector attribution auto-render | Data lead |
| R3 | Provider dependency shock (CDSE/NASA quota/price change) | 3 | 4 | 12 | multi-provider connectors; cached mirrors of critical layers; contract monitoring | Backend lead |
| R4 | Free-tier cost explosion (AI/compute abuse) | 4 | 4 | 16 | hard quotas, budgets, anomaly kill-switches, metering from day one | Platform lead |
| R5 | Scientific credibility incident (model sold as prediction) | 2 | 5 | 10 | renderer-enforced disclaimers; model registry; publication review workflow; validation metrics mandatory | Science lead |
| R6 | Map performance fails at global scale (client/server) | 3 | 4 | 12 | budgets + perf CI; PMTiles-first; zoom-tier overviews; load tests before launch | Frontend lead |
| R7 | Team bandwidth vs 10-phase scope | 4 | 4 | 16 | ruthless phase gates; feature flags; E-class deferred; hire plan per phase | PM |
| R8 | Funding runway before institutional revenue | 3 | 5 | 15 | staged launch; Academy as low-cost growth engine; grants/education partnerships; lean Stage-1 costs | Founder |
| R9 | Security breach / data leak | 2 | 5 | 10 | 10-controls; pen test; IR plan; least privilege; audit | Security lead |
| R10 | Historical data licensing blocks Time Machine (NC archives) | 3 | 3 | 9 | PD-first curation (LoC, national PD sets); per-item gate; partnerships later | Data lead |
| R11 | AI liability (wrong guidance, injected content) | 3 | 4 | 12 | grounded tools only, citation checks, disclaimers, logs, red-team suite | AI lead |
| R12 | OSM community backlash (unfair reuse) | 2 | 4 | 8 | strict attribution, ODbL compliance, community contribution pathways, no unsanctioned imports | Community lead |
| R13 | Browser 3D/terrain cost explosion (self-hosted tiles) | 3 | 3 | 9 | precomputed terrain caches; region-on-demand; CDN; budget dashboards | Platform lead |
| R14 | Education content quality/accuracy complaints | 2 | 3 | 6 | expert review board (post-launch); versioned curriculum; errata workflow | Academy lead |
| R15 | Vendor lock-in (Supabase) | 3 | 3 | 9 | migration triggers defined; standard SQL; IaC; export paths | CTO |
| R16 | Humanitarian misuse (sensitive context maps) | 2 | 4 | 8 | org-level data classification; moderation; sector guidance (per Do-No-Harm practice) | Community lead |
| R17 | Currency/region price errors in cost plan | 3 | 2 | 6 | quarterly re-verification; 20% contingency in budgets | PM |
| R18 | Hiring gap: GIS+web hybrid skills scarce | 4 | 3 | 12 | docs-first culture (this package); internal training; phased contractor bench | Founder |
| R19 | Accessibility non-compliance claims | 2 | 3 | 6 | WCAG 2.1 AA target, axe CI, manual audits | Frontend lead |
| R20 | Scope drift from "serious science" into generic SaaS | 3 | 4 | 12 | PRD principles as review criteria; science lead veto on demos | Founder |

Top risks by score: **R4 (16), R7 (16), R8 (15)** — all are discipline problems, not technology problems: quotas, phase gates, and financial planning decide survival.
