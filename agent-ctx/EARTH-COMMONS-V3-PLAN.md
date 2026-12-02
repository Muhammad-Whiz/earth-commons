# EARTH COMMONS V3 PLAN: FROM WORKS TO OUTSTANDING

Status: DRAFT, awaiting owner approval. Nothing in this file is built until the owner approves it in the IM thread.
Ground truth: the Phase 6 audit found the platform is 100% built per the v2 mandate, roughly 65-70% complete as a product versus the market, and 0% as a business (zero users, zero revenue). The five brutal gaps: no users, no collaboration, no data hosting depth, no offline, thin dataset upload. This plan closes what can be closed inside Vercel Hobby + Supabase constraints and creates the adoption loop that moves worth.

## Strategy: 3 levers that double the worth

1. ADOPTION LOOP: shareable public artifacts + classrooms give the platform a way to acquire and retain users. Worth follows users.
2. RETENTION LOOP: user-defined alert rules make the platform return value daily without the user opening it. This is the feature no free competitor ships.
3. MOAT: the learning engine stays the differentiator; classrooms + verifiable certificates turn it into something schools pay for.

## Phase 7: Classroom engine (the school moat)
Build:
- Class model: teacher creates a class, gets a join code; students join with the code at sign-in.
- Teacher dashboard: per-student progress (lessons done, quiz scores, flashcards due, paths, certificates), CSV export.
- Assignments: teacher assigns a course or path to the class; server tracks completion per student; honest states (assigned, in progress, done).
- Departments touched: Academy (Classes tab for teachers), Workspace, Integrations (role gating already exists).
Verify: full e2e in browser (teacher create class, student join, assignment flip to done on real lesson completion, CSV export), 1440px + 390px.
Why it doubles worth: teachers are the buyer persona; class codes plus a progress dashboard is the smallest feature set that makes a school say yes.

## Phase 8: Public share layer + gallery (the adoption loop)
Build:
- Public share URLs for artifacts: Solutions dossiers, Builder screenings, Place Briefs, Atlas saved views, certificates. Server-rendered summary pages with OG meta so links preview beautifully.
- Copy-public-link actions wired next to every existing copy action.
- Public gallery: moderated showcase of shared artifacts (admin approval toggle), single route section.
- SEO: per-department landing content, expanded sitemap, a real help center per department (replaces scattered notes).
Verify: share URL renders for signed-out visitors, OG tags present, gallery moderation states honest, 1440px + 390px.
Why: zero-to-user loop starts with a link a student can paste into a group chat.

## Phase 9: Alert rules engine (the retention loop)
Build:
- User-defined rules: watch area (draw on Atlas or radius around a point), hazard types, thresholds (M>=, storm category, flood return period), delivery via the existing VAPID web-push pipeline.
- Hourly evaluation inside the existing cron refresh loop against the real feeds already flowing; honest rate limiting and dedup so no spam.
- Rules dashboard in Watch: create, pause, delete, last-triggered history with the verbatim feed values that fired it.
Verify: a real rule fires a real push in sandbox against real feed data; prod fires verified via the cron path; honest states when push unsupported.
Why: turns the push plumbing into a daily-return product. Global Forest Watch has this for one domain; nobody free has it across hazards.

## Phase 10: Collaboration lite (the biggest gap, built for Hobby)
Build:
- Shared projects: project owner invites by link; multi-user notes on a project; activity log.
- Map annotations: pins with comment threads on saved views.
- Transport: DB-backed sync, near-live polling on prod (same honest badge pattern as chat), socket.io realtime in sandbox.
Verify: two users, one project: invite, note co-edit, annotation thread; badge states honest; 1440px + 390px.
Why: closes the Felt/Atlas collaboration gap within platform limits, honest about what Hobby cannot do.

## Phase 11: Data depth
Build:
- Dataset upload: CSV/GeoJSON drag-drop onto a project (size-capped, validated, stored in DB), rendered as an Atlas layer, usable in GIS LAB operations.
- Historical time series: Open-Meteo archive API (keyless, real) wired into Time Machine and Place Intel for past climate.
- Honest archive links: Copernicus Browser / NASA Earthdata deep-link cards for scenes around a point (real link-outs, no fake pixel hosting claims).
Verify: upload a real GeoJSON, render it, run a buffer on it in GIS LAB; time series endpoint returns real history; link-outs resolve.
Why: answers thin dataset upload and archive access honestly without pretending to be Copernicus.

## Phase 12: Trust, polish, revenue foundation
Build:
- Privacy-first analytics: page-level counts, no cookies, self-hosted, admin view in Build Status.
- Visual polish pass: every department, mobile perfection, consistent spacing/typography, dark mode audit.
- Pricing page: free for learners, school license tier (classrooms), certificate verification public badge widget (embeddable HTML), donor page.
- Performance re-profile with before/after numbers (bundle, Lighthouse, route latency).
Verify: Lighthouse run recorded, pricing page honest, badge widget verifiable against the public verify API.
Why: trust + a visible business model is what makes an asset appraisable.

## Execution rules (same discipline as v2)
- Order: 7 -> 8 -> 9 -> 10 -> 11 -> 12. One phase at a time, never half-built.
- Every deliverable browser-verified at 1440px and 390px before marked done.
- 100% real data, zero mock, no em dashes, no emoji in UI, API routes not server actions, single / route SPA, footer intact.
- Deploy after each verified phase; ledger updated every run; hourly prod refresh continues in parallel.
- Platform constraints respected: no fake websockets on prod, no fake push without VAPID envs, external approvals skipped honestly.

## Owner parallel track (not buildable by the agent)
1. Set real ADMIN_EMAILS on Vercel and sign in once (unlocks prod admin + push send + roles).
2. Request ReliefWeb appname approval at apidoc.reliefweb.int (external human approval).
3. Optional cost decision: Vercel Pro or Supabase Realtime would unlock true websockets in prod; Hobby keeps honest near-live polling. Not required for any phase above.

## Success metrics
- Phase 7: class code e2e green, CSV export, per-student states verified.
- Phase 8: signed-out share URL renders with OG tags; gallery moderation honest.
- Phase 9: one real rule fires one real push from real feed data, dedup proven.
- Phase 10: two-user collaboration verified on one project.
- Phase 11: uploaded dataset rendered and analyzed; time series real.
- Phase 12: Lighthouse before/after recorded; pricing page live.
