# Task 3-a — Earth Library department (open-access article reading room)

Agent: library dept coder. Date: 2026-11-21. All work in /home/z/my-project.

## Files created (ONLY these — no existing file was edited)

| Path | Lines | Purpose |
|---|---|---|
| `src/app/api/library/articles/route.ts` | 414 | GET search over OpenAlex + DOAJ + Crossref (all keyless) |
| `src/components/earth/earth-library-view.tsx` | 474 | `EarthLibraryView` client component for dept id 'library' |
| `src/components/earth/earth-library-types.ts` | 43 | shared `LibraryItem` / `LibrarySearchResponse` / `LibrarySource` types |

## Conventions followed (found by reading existing code)

- Rate limiting: **reused** `rateLimit(key, limit, windowMs)` + `sweepIfNeeded()` from `src/lib/api-guard.ts` (existing shared helper; imported, not edited). Key `library:{ip}`, 30 req/min.
- Cache: module-level `Map<string, { t, data }>` with 10-min TTL + `cache.clear()` at cap 60 — identical pattern to `src/app/api/futures/dem/route.ts` / geocode route.
- Error shape: `{ error, detail?, hint? }` with `NextResponse.json` 400/429/502, zod v4 `safeParse` with `issues[0].message` — mirrors dem route.
- Exports `export const dynamic = "force-dynamic"` and `export const runtime = "nodejs"`.
- Toast: `import { toast } from '@/hooks/use-toast'` (same as workspace-view.tsx; Toaster is mounted in layout.tsx). No TanStack Query provider exists → plain fetch + useState/useCallback as instructed.
- Layout: root `flex-1 flex flex-col min-h-0 px-2 sm:px-4 pb-4 gap-3` (same shell as research-view tabs), results area `flex-1 min-h-0 overflow-y-auto scroll-slim` (scroll-slim is defined in globals.css).

## API behaviour

- Params (zod): `q` 2..200 chars, `source` enum all|openalex|doaj|crossref (default all), `page` int >=1 (default 1), pageSize 20.
- source='all': 3 parallel fetches, 10 s AbortController timeout each, per-source try/catch → failing source skipped into `sourceErrors`; 502 `{error:'all requested literature sources failed', detail, hint}` only if ALL requested sources fail.
- Mappers: OpenAlex (short W-id, display_name, authorships, primary_location.source, best_oa_location.pdf_url ?? open_access.oa_url, cited_by_count, abstract reconstructed from abstract_inverted_index, top 3 topics); DOAJ (bibjson title/authors [exact-duplicate names collapsed — DOAJ repeats per affiliation]/year/venue, doi from identifier[], fulltext link, keywords); Crossref (title[0], given+family, issued date-parts, container-title, is-referenced-by-count, JATS tags + entities stripped from abstract).
- Dedupe: normalized DOI (lowercase, strip https://doi.org/ and doi: prefixes), fallback normalized title for DOI-less records. First occurrence wins.
- Cache key `${q}|${source}|${page}`; response also carries `fetchedAt`, `attribution` and per-source `totals`.
- Upstream non-JSON handled: read text → JSON.parse, else throw `non-JSON response: <first 100 chars>` (caught per-source).

## Frontend behaviour

- Header: Input + Search button + source Select + hint "Open-access literature · 300M+ works indexed"; Enter or button triggers search; 8 preset collection chips set canned queries.
- Cards: line-clamp-2 title, authors (first 3 + "+N more"), year · venue, citations badge (Quote icon), source badge, emerald "Open access" badge when pdfUrl, max 3 topic badges, abstract line-clamp-3 with Show more/less (>260 chars), Read (pdfUrl ?? url, disabled "No open-access copy" when neither), Copy citation (APA-ish) + Copy BibTeX (slugged @article key) with success/failure toasts (clipboard API + execCommand fallback).
- Pagination: Prev/Next + "Page N"; Next disabled when items.length < pageSize (honest last-page heuristic); Prev disabled at page 1.
- Honest states: amber Alert listing sourceErrors ("Partial results ... incomplete — not a full picture"), destructive Alert for API errors, zero-result message, intro panel before first search. Attribution footer: "Data: OpenAlex · DOAJ · Crossref — free, open APIs. Full texts open at publishers' open-access links; EARTH COMMONS hosts no PDFs."
- No indigo/blue classes; emerald/amber tokens only; dark-mode friendly (bg-card, text-muted-foreground, border tokens).

## Test results (all against running dev server, port 3000)

1. `GET /api/library/articles?q=volcano&page=1` → 200, 40 items (20 DOAJ + 20 Crossref), totals `{doaj: 5835, crossref: 22264}`, sourceErrors `['OpenAlex']` — real data, correct shape.
2. `?q=k&source=openalex` → 400 `{"error":"query too short — enter at least 2 characters"}`; also `page=0` → 400 "page must be >= 1".
3. `?q=volcanic%20hazard&source=doaj&page=1` → 200, 20 items, totals doaj 946, real records (Copernicus GI etc.).
4. Cache: cold 1.00 s → warm 0.02 s, byte-identical payloads; dev.log shows 1029 ms → 6 ms for repeat.
5. Source reachability from this sandbox: **DOAJ live, Crossref live (1.17M matches for mangrove carbon), OpenAlex BLOCKED** — upstream returned `{"error":"Rate limit exceeded","message":"Insufficient budget. This request has no API key, so it counts against the free daily budget shared by everyone on your network's IP address... resets at midnight UTC"}`. Handled honestly via sourceErrors; NOT faked. A free OpenAlex API key was requested via their official agent flow (POST /api-keys with the project contact email muhammadwhizz@gmail.com) but requires clicking an emailed activation link, so it is unused and the route stays 100% keyless as specced.
6. Page 2 differs from page 1; no duplicate DOIs in merged output; rate limiter burst test: 30 × 200 then 429s.
7. `bun run lint` clean; `bunx tsc --noEmit` shows no errors mentioning the new files.

## Integration notes

- Wire-up only: add `EarthLibraryView` to the NAV/dept switch in `src/app/page.tsx` for a dept id like `'library'` — `<EarthLibraryView />` takes no props and fits the existing `<main className="flex-1 flex flex-col min-h-0">` shell exactly like the other views. Note there is an unrelated existing `LibraryView` (Data Library inside Research tabs) — do not confuse the two.
- No CSP concerns: all upstream fetches are server-side (route is `runtime = "nodejs"`).
- OpenAlex will start contributing items automatically once the shared-IP daily budget resets (midnight UTC) or if the integrator later opts into a free OpenAlex API key; until then the amber "Partial results: OpenAlex" banner shows honestly whenever the budget is exhausted.
- Nothing else needed: no env vars, no DB, no new packages, no mini services.
