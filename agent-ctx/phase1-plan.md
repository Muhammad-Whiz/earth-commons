# EARTH COMMONS Phase 1: Per-Department 100% Readiness (mandate 2026-11-23)

Owner mandate: audit + fix EVERY department to 100%, fast, 100% working, plus one genuine
student-learning / ease-of-use feature per department. Zero remaining.

## Acceptance criteria (all must hold before Phase 1 is declared done)
1. All 21 departments browser-audited at 1440px: real content renders, golden-path interaction
   works, zero console errors, zero horizontal overflow, no stall >3s on primary action.
2. All 21 departments pass 390px overflow pass.
3. Every bug found during audit is fixed AND re-verified in the browser.
4. Every department ships at least one verified student/ease-of-use feature (honest, no fake data).
5. bun run lint clean including em-dash guard.
6. Deployed to production, prod spot-verified (home 200 + one API + one UI check).
7. Ledger updated with per-department result table.

## Rules for every change
- TypeScript strict, shadcn/ui components, Tailwind classes, 'use client' where needed.
- NO em dashes anywhere. NO emojis in UI. NO fake/placeholder data. API routes not server actions.
- Single '/' SPA. Footer stays sticky with Built by MuhammadWhiz link.
- Do not break existing exports/props; additive changes only.
- Dev server already runs on :3000. Never run build, never deploy from subagents.

## Batches (separate files per batch to avoid conflicts)
- A maps/3D: atlas-view.tsx, mapy-view.tsx, globe-3d-view.tsx
- B learning: academy-view.tsx, research-view.tsx, library-view.tsx, thesis-view.tsx
- C tools: notes-view.tsx, gislab-view.tsx, testinglab-view.tsx
- D live-data: watch-view.tsx, geo-news-view.tsx, network-view.tsx, futures-view.tsx,
  integrations-view.tsx, build-status-view.tsx
- E remaining: timemachine-view.tsx, builder-view.tsx, place-intel (intelligence), solve/solutions-view.tsx
(Exact filenames under src/components/earth/ may differ; agents locate with rg.)

## Audit findings (filled during audit wave)
See ledger entry 2026-11-23 for the results table.
