// Phase 11 parity: geoman draw toolbar for the Earth Atlas.
//
// Isolated in its own module so a geoman failure can never break the atlas
// init: setupGeoman catches everything, degrades honestly to "no toolbar"
// with a console.warn, and never throws.
//
// API notes (verified against @geoman-io/maplibre-geoman-free 0.10.10 dist
// types): `new Geoman(map, options)` attaches itself as `map.gm`, the toolbar
// DOM is added at `settings.controlsPosition`, and created shapes fire a
// `gm:create` map event with `{ shape, feature }`.

import type { Map as MaplibreMap } from 'maplibre-gl'

type Notify = (opts: { title: string; description: string }) => void

interface GeomanInstanceLike {
 destroy(options?: { removeSources?: boolean }): Promise<void> | void
}

type GeomanCtorLike = new (map: object, options?: Record<string, unknown>) => GeomanInstanceLike

const TOOLBAR_CSS = `
.geoman-controls {
 background: var(--card);
 color: var(--card-foreground);
 border: 1px solid var(--border);
 border-radius: 10px;
 box-shadow: 0 8px 24px rgba(0, 0, 0, 0.16);
 overflow: hidden;
 margin: 0 0 10px 10px;
}
.geoman-controls .maplibregl-ctrl-group { border: 0; box-shadow: none; background: transparent; }
.geoman-controls button.gm-control-button { color: var(--foreground); }
.geoman-controls button.gm-control-button:hover, .geoman-controls button.gm-control-button.active {
 color: var(--primary); background: color-mix(in srgb, var(--primary) 14%, transparent);
}
`

let styleInjected = false
function injectToolbarCss(): void {
 if (styleInjected || typeof document === 'undefined') return
 const el = document.createElement('style')
 el.setAttribute('data-ec-geoman', '1')
 el.textContent = TOOLBAR_CSS
 document.head.appendChild(el)
 styleInjected = true
}

/**
 * Pre-register the "default-marker" sprite geoman needs for point features.
 *
 * Why: geoman's onMapLoad does map.loadImage(<data:image/png>) for this
 * sprite, but the app CSP (next.config.ts connect-src) does not allow data:,
 * so the fetch throws AJAXError and geoman's load sequence never completes
 * (gm.loaded stays false and gm:create never fires). Registering an
 * equivalent sprite synchronously makes geoman's hasImage() check pass, so it
 * skips the blocked fetch entirely. The sprite is drawn to match geoman's own
 * default marker design (blue pin, white hole) at the size its layer style
 * expects (200x200, rendered at icon-size 0.18, anchor bottom).
 */
function preRegisterGeomanMarker(map: MaplibreMap): void {
 try {
 if (map.hasImage('default-marker')) return
 const canvas = document.createElement('canvas')
 canvas.width = 200
 canvas.height = 200
 const ctx = canvas.getContext('2d')
 if (!ctx) return
 ctx.fillStyle = '#278cda'
 ctx.beginPath()
 ctx.moveTo(100, 196)
 ctx.quadraticCurveTo(38, 118, 38, 82)
 ctx.arc(100, 82, 62, Math.PI, 0)
 ctx.quadraticCurveTo(162, 118, 100, 196)
 ctx.closePath()
 ctx.fill()
 ctx.fillStyle = '#ffffff'
 ctx.beginPath()
 ctx.arc(100, 82, 27, 0, Math.PI * 2)
 ctx.fill()
 map.addImage('default-marker', ctx.getImageData(0, 0, 200, 200))
 } catch {
 // honest degrade: if registration fails, geoman falls back to its own fetch
 }
}

// minimal toolbar: draw polygon / line / marker + delete; everything else off
function geomanOptions(): Record<string, unknown> {
 const off = { uiEnabled: false }
 const draw: Record<string, unknown> = {}
 for (const mode of ['circle', 'circle_marker', 'ellipse', 'text_marker', 'rectangle', 'freehand', 'custom_shape']) {
 draw[mode] = off
 }
 draw['marker'] = { uiEnabled: true }
 draw['line'] = { uiEnabled: true }
 draw['polygon'] = { uiEnabled: true }
 const edit: Record<string, unknown> = {}
 for (const mode of ['drag', 'change', 'rotate', 'scale', 'copy', 'cut', 'split', 'union', 'difference', 'line_simplification', 'lasso']) {
 edit[mode] = off
 }
 edit['delete'] = { uiEnabled: true }
 const helper: Record<string, unknown> = {}
 for (const mode of ['shape_markers', 'pin', 'snapping', 'snap_guides', 'measurements', 'auto_trace', 'geofencing', 'zoom_to_features', 'click_to_edit']) {
 helper[mode] = off
 }
 return {
 settings: {
 useControlsUi: true,
 controlsPosition: 'bottom-left',
 controlsUiEnabledByDefault: false,
 controlsCollapsible: true,
 },
 controls: { draw, edit, helper },
 }
}

/**
 * Wire the geoman draw toolbar into an already-created map.
 * Resolves with a disposer (never rejects, never throws into atlas init).
 */
export async function setupGeoman(map: MaplibreMap, notify: Notify): Promise<() => void> {
 try {
 const mod = (await import('@geoman-io/maplibre-geoman-free')) as unknown as {
 Geoman?: GeomanCtorLike
 default?: GeomanCtorLike
 }
 const GeomanCtor = mod.Geoman ?? mod.default
 if (!GeomanCtor) {
 throw new Error('unexpected export shape: no Geoman constructor found')
 }
 preRegisterGeomanMarker(map)
 const gm = new GeomanCtor(map, geomanOptions())
 injectToolbarCss()

 // shapes land in the live view only; persistence stays in Builder (honest)
 const loose = map as unknown as {
 on: (type: string, handler: (e: unknown) => void) => void
 off: (type: string, handler: (e: unknown) => void) => void
 }
 const onCreate = (e: unknown) => {
 const shape = (e as { shape?: string }).shape ?? 'shape'
 notify({
 title: `Shape saved to view (${shape})`,
 description: 'Export via Builder for persistence.',
 })
 }
 loose.on('gm:create', onCreate)

 return () => {
 try {
 loose.off('gm:create', onCreate)
 void gm.destroy({ removeSources: false })
 } catch {
 /* map is being torn down anyway */
 }
 }
 } catch (err) {
 console.warn('[atlas] geoman draw toolbar unavailable:', err instanceof Error ? err.message : err)
 return () => {}
 }
}
