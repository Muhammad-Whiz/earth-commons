# Task P1-B, learning batch (Academy, Research, Library, Thesis)

Agent: batch B coder. Date: 2026-11-23. Scope honored: only the 5 files listed below plus one
verification-only env probe that was reverted (see Risks). No dev server started, no build,
no deploy, no commit.

## Files changed

| Path | Change |
|---|---|
| `src/app/api/academy/progress/route.ts` | Anonymous quiz grading bug fix + IP rate limit (details below) |
| `src/components/earth/academy-view.tsx` | Anonymous score hint + Continue where you left off card |
| `src/components/earth/research-view.tsx` | Copy result as Markdown button next to Export JSON |
| `src/components/earth/earth-library-view.tsx` | Reading list shelf (bookmark toggle + My shelf dropdown) |
| `src/components/earth/thesis-view.tsx` | Writing statistics strip above the sections editor |

Note: the plan names `library-view.tsx` but the Library department renders
`EarthLibraryView` (`src/app/page.tsx`: `activeDept === 'library'`), so the shelf feature went
into `earth-library-view.tsx` as instructed ("locate with rg"). `library-view.tsx` is the Data
Library catalog tab inside Research and is untouched.

Indentation: academy-view, research-view and earth-library-view use 1-space indent on every
line; thesis-view uses 2-space. Each edit matches its file. No export signatures changed.

## 1. Bug fix, anonymous quiz grading (highest priority)

- POST /api/academy/progress no longer returns 401 for signed-out visitors. Grading logic moved
  into a shared `gradeLesson(body, userId)` helper used by both paths, so anonymous students get
  the identical `{ score, total, grading }` response the signed-in path returns.
- Persistence stays signed-in only: `db.lessonProgress.upsert` runs only when `userId` is set.
- Response now carries `saved: boolean` (true only when persisted). Signed-in behavior is
  unchanged end to end (same schema validation, same 400/404/429 shapes, same upsert, same
  60 req/min per-user limit).
- Anonymous requests are rate limited per IP at 30 req/min, key `academy:anon:${ip}` using the
  existing `rateLimit` import. `clientIp()` reads `x-forwarded-for` (first hop), falls back to
  `x-real-ip`, then to a shared `"unknown"` bucket.
- UI: the score block was already ungated (renders for everyone). Added the honest suffix for
  signed-out users: "Score: x/y, sign in to save progress". The submit flow now calls
  `onGraded` only when `data.saved` is true, so anonymous sessions never show a fake
  "completed" state for progress that is not persisted. Existing error render kept.

## 2. Academy, continue where you left off

- localStorage key `ec-academy-last`, JSON `{ course, lesson, title, at }` (course slug, lesson
  slug, lesson title, epoch ms). Written whenever a lesson is open (effect on
  `[course, lesson]`); read once on mount; only entries younger than 30 days are eligible.
- Course list screen shows a small card above the grid: "Continue: <lesson title>" with a
  "Resume lesson" button that fetches the stored course and opens the stored lesson directly
  through the component's existing course/lesson state (no new routing mechanism). Corrupted
  or unavailable storage degrades to "card does not show".

## 3. Research, copy result as Markdown

- "Copy Markdown" button sits next to Export JSON in the Result card header. It serializes the
  current run exactly as displayed: run title, resolved recipe name, inputs (params), result
  summary, the same JSON block of result numbers shown on screen, method line, and citations
  with license and URL.
- Copies via `navigator.clipboard.writeText`, confirmation via the shared
  `toast({ title })` hook; destructive toast on clipboard failure.
- When no run exists the whole Result card (and therefore the button) is not rendered, same as
  Export JSON; the button also carries `disabled={!lastRun}` for the no-run contract.

## 4. Library, reading shelf

- Per-result bookmark toggle (BookmarkPlus / BookmarkCheck) appends to localStorage key
  `ec-library-shelf`: `{ id, title, year, doi, openalexId, source }` where openalexId is set
  only for OpenAlex records (their per-source id IS the OpenAlex id). Only real API-returned
  metadata is stored; undefined fields are dropped by JSON.
- "My shelf (n)" chip beside the search box opens a dropdown listing saved works with
  "Open DOI" links (https://doi.org/<doi>, new tab), a "No DOI on this record" label when the
  API returned no DOI, and remove buttons. Identity key: `doi:<doi>` when present, else
  `<source>:<id>`, so cross-source duplicates of the same DOI collapse to one shelf entry.

## 5. Thesis, writing statistics strip

- Compact strip between the abstract and the sections editor, `role="status"`: word count
  (abstract + section headings + bodies, whitespace-split) / section count / reference count,
  formatted like "1,482 words / 12 sections / 5 references", singular/plural aware.
- Pure derived state (`useMemo` on abstract + sections), updates live while typing, no API.

## localStorage keys introduced

- `ec-academy-last` (Academy resume card)
- `ec-library-shelf` (Library shelf)

## API behavior change description

- POST /api/academy/progress: signed-out callers now get 200 with
  `{ score, total, grading, saved: false }` instead of 401 `{ error: "Sign in to save progress" }`
  (subject to 30 req/min per IP, 429 beyond). Signed-in callers: unchanged response
  (`saved: true`) and unchanged persistence. GET route untouched.

## Verification

- `bunx tsc --noEmit`: zero errors in all 5 files. Project-wide output shows 2 pre-existing
  errors in `timemachine-view.tsx` (lines 732-733) from another batch's uncommitted work,
  untouched by this task.
- `bun run lint`: clean, including the em-dash guard.
- Browser pass could not be run from this agent (see Risks below); code paths were verified by
  reading the existing handlers they hook into.

## Risks and observations

1. BLOCKER (pre-existing, outside my scope, needs the orchestrator or the infra owner): the
   auto dev server is down and will stay down on every boot. `dev.sh` runs `bun run db:push`,
   which targets the canonical `prisma/schema.prisma` (provider postgresql with
   `directUrl = env("EARTH_DIRECT_URL")`). The sandbox `.env` has no `EARTH_DIRECT_URL` (the
   real value is a sensitive Supabase URL that only lives on Vercel), and no local Postgres
   exists, so `db:push` exits 1 and `set -e` aborts dev.sh before `bun run dev` ever starts
   (dev.log shows the loop from 05:30). The runtime Prisma client in node_modules is already
   the SQLite variant, so the app itself is fine; only the boot script is broken. Suggested
   fix: point the sandbox `db:push` script at `prisma/schema.sqlite.prisma`
   (`node scripts/prisma-sqlite.mjs` regenerates it from canonical), or run db:push only in
   production. I deliberately did not edit package.json or prisma files (outside scope,
   parallel agents active).
2. I appended `EARTH_DIRECT_URL=file:./db/custom.db` to `.env` during diagnosis, confirmed it
   did not unblock boot (canonical schema would then try postgres on localhost:5432), and
   reverted it. `.env` is back to its exact prior content.
3. Anonymous grading is public compute: capped at 30 req/min/IP via the in-memory limiter, and
   it never touches the DB write path. Behind a proxy that strips x-forwarded-for, all
   anonymous callers share the single "unknown" bucket.
4. The 30-day resume entry is per browser profile, never sent to any server; clearing site
   data removes it.
5. Research Copy Markdown uses the async clipboard API with no execCommand fallback (the
   Library view has one for citations); failure surfaces an honest destructive toast.
