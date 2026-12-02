# EARTH COMMONS — UI/UX Specification & Brand Strategy

Version 1.0 | 2026-11-20 | Studied references (public interfaces, screenshots, docs): ArcGIS Online/Pro, QGIS, Google Earth, Cesium ion stories, Copernicus Browser, Kepler.gl, GeoNode, HOT Tasking Manager. **No logos, trademarks, or proprietary UI assets are copied.** Brand below is original.

## 1. Brand Strategy (original, not derived)

| Element | Direction |
|---|---|
| Positioning | "The world, understood together." Serious global platform for geographical knowledge — student to scientist |
| Personality | Credible, curious, generous, precise, calm. Never gamified, never cluttered |
| Voice | Plain, honest, scientific; admits uncertainty; celebrates sources |
| Naming system | Earth Atlas / Earth Time Machine / Earth 3D / Earth Futures / Earth Academy / Earth Research / Earth Builder / Earth Intelligence / My Workspace / Earth Network |
| Logo direction | Abstract earth-meridian mark: a circle intersected by elegant longitude arcs forming a subtle "C" (Commons). Single-weight geometry; works 16px–256px; monochrome-first |
| Color | **Land & Sea palette** — deep space navy (cover/dark UI), terrain green + ocean teal accents, warm sand highlight; light theme is paper-white with ink text. (Tokens §5.) |
| Typography | Sans: **Inter** (UI, dense data); Serif display: **Source Serif/Lora-class** (narrative moments, country pages); Mono: **JetBrains Mono-class** (coordinates, code) — all open-licensed |
| Iconography | 1.5px stroke line icons (Lucide-class), geographic glyphs (graticule, contour, watershed) |
| Map identity | Contour-line motif as decorative identity element; attribution bar always visible; graticule toggle as brand signature |
| Motion | 150–250 ms ease-out; restrained; reduced-motion mode honors OS setting |

## 2. Design Principles
1. **Data density without noise** — like QGIS's power with Copernicus Browser's calm.
2. **Source-first chrome** — every layer chip carries licence dot + provenance popover.
3. **Progressive disclosure** — beginners see presets; professionals expand every panel.
4. **Keyboard-first** — command palette (Ctrl/Cmd+K) covering all tools.
5. **Honest cartography** — uncertainty visualized, gaps drawn, scale bars present.
6. **Touch ≥ 44 px targets**; full responsive; tablet split-pane map+panel.

## 3. Global Application Shell

```
┌──────────────────────────────────────────────────────────────┐
│ Top bar: ◉ Earth Commons | department tabs | search ⌘K | ⚙ │
├────────────┬─────────────────────────────────┬───────────────┤
│ Left rail: │ Map/globe canvas (2D⇄3D synced) │ Right panel:  │
│ depts      │  [graticule · attribution bar]  │ context (layer│
│ + tools    │                                 │ manager, doc, │
│            ├─────────────────────────────────┤ AI, notes)    │
│ Sticky-    │ Bottom: timeline / status strip │               │
│ note toggle│                                 │               │
└────────────┴─────────────────────────────────┴───────────────┘
```
- Right panel is a **stack**: Layer Manager / Dataset details / Time Machine / AI Assistant / Notes — switchable, resizable; on mobile it becomes bottom sheet.
- Sticky notes: floating card, draggable, pin to edge, per-department context chip, global toggle.

## 4. Wireframes per Department (described)

**Earth Atlas:** map + layer manager (groups: Basemap/Boundaries/Physical/Human/EO/User); search overlays map; country page (hero map, key indicators, data coverage panel with gaps, related datasets, citation export).
**Time Machine:** timeline scrubber (epochs + continuous range), typology badges (Original/Reconstruction/Modelled/Observation), split-compare mode, provenance drawer per item, "no data here in this era" states.
**Earth 3D:** CesiumJS canvas; terrain slider; scene panel (saved views); measurement in 3D; layer sync indicator with 2D.
**Futures:** wizard — choose model → set AOI → parameters (each mapped to dataset + version) → run (progress, queue position) → results (map + charts + validation + uncertainty) → scenario compare table → report.
**Academy:** curriculum tree; lesson view (concepts + embedded live map exercise); assignment workbench; portfolio page with verification badge.
**Research:** project workspace (datasets tab, analyses tab with recipe graph, notes, versions, citations, collaborators).
**Builder:** sketch tools on terrain; constraint overlays; scenario comparison table; persistent "screening only" banner.
**Intelligence:** right-panel chat with tool-call cards (showing tool, params, sources), citation chips, permission requests ("run zonal stats on X?").
**Network:** profile with verified portfolio entries; challenges board with rubric; campaign map view.

## 5. Design Tokens (light/dark)

| Token | Light | Dark |
|---|---|---|
| bg | #FFFFFF | #0B1220 (space navy) |
| surface | #F6F7F9 | #111A2C |
| border | #E3E7EC | #22304A |
| text | #16202E | #E8EDF4 |
| muted | #5B6B7E | #8CA0B8 |
| accent (sea teal) | #0E7C86 | #3EC1CB |
| accent-2 (terrain green) | #2E7D4F | #6BC08B |
| highlight (sand) | #C89B3C | #E3C27E |
| danger/warn | #B4433A / #C89B3C | same |
| Map attribution bar | 60% bg blur, 11px | same |

Charts: single-hue ramps for continuous data; colorblind-safe categorical set (Okabe–Ito-class); never rainbow defaults.

## 6. Accessibility
WCAG 2.1 AA: contrast ≥ 4.5:1 body text; map palettes checked (colorblind simulation toggle); full keyboard map pan/zoom (arrow keys, +/-), ARIA live regions for job progress; screen-reader summaries for charts; focus visible everywhere; reduced-motion honored.

## 7. What we deliberately do NOT do
- No dashboard-template aesthetic; no decorative 3D blobs; no dark-pattern upgrade nags; no fake "AI magic" without visible tools/sources; no feature without defined function.
