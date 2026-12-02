import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { rateLimit, sweepIfNeeded } from "@/lib/api-guard";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Earth Futures, sea-level exposure sampler.
 * Server-side reads of Copernicus DEM GLO-30 COGs hosted keyless on AWS S3
 * (browser cannot fetch them directly: no CORS headers on that bucket).
 *
 * v2: windows that cross a whole-degree tile boundary are now STITCHED from all
 * intersecting tiles (GLO-30 is tiled per degree, 3600x3600 px each). Each tile
 * contributes its exact geographic share of the output grid, resampled bilinear,
 * so pieces align seamlessly at 30 m native resolution. Tiles that fail to fetch
 * (deep-ocean gaps) leave their piece unfilled and the response honestly reports
 * the covered fraction instead of silently clamping like v1 did.
 *
 * Returns a resampled elevation grid + basic stats; the flood-threshold
 * interpretation ("bathtub screening") stays on the client and is presented
 * with its own honesty/uncertainty panel there.
 */

const DemQuerySchema = z.object({
 lat: z.number().min(-85).max(85),
 lon: z.number().min(-180).max(180),
 windowDeg: z.number().min(0.02).max(0.5).default(0.1),
});

// in-memory cache keyed by rounded params (same pattern as the geocode route)
const cache = new Map<string, { t: number; data: unknown }>();
const CACHE_TTL = 30 * 60 * 1000;
const CACHE_MAX = 40;

const W = 160;
const H = 160;

function tileBase(latIdx: number, lonIdx: number): string {
 const ns = latIdx >= 0 ? "N" : "S";
 const ew = lonIdx >= 0 ? "E" : "W";
 return `Copernicus_DSM_COG_10_${ns}${String(Math.abs(latIdx)).padStart(2, "0")}_00_${ew}${String(Math.abs(lonIdx)).padStart(3, "0")}_00_DEM`;
}

/** all whole-degree tile indices whose cell intersects the window (SW-corner convention) */
function tilesForWindow(minLat: number, maxLat: number, minLon: number, maxLon: number) {
 const laStart = Math.floor(minLat + 1e-9);
 const laEnd = Math.ceil(maxLat - 1e-9) - 1;
 const loStart = Math.floor(minLon + 1e-9);
 const loEnd = Math.ceil(maxLon - 1e-9) - 1;
 const out: Array<{ la: number; lo: number }> = [];
 for (let la = laStart; la <= laEnd; la++) {
 for (let lo = loStart; lo <= loEnd; lo++) {
 if (la < -90 || la > 89 || lo < -180 || lo > 179) continue; // antimeridian wrap honestly unsupported at window scale
 out.push({ la, lo });
 }
 }
 return out;
}

interface Piece {
 la: number;
 lo: number;
 tile: string;
 ok: boolean;
 /** geographic slice of the full window this tile covers */
 lonMin: number;
 lonMax: number;
 latMin: number;
 latMax: number;
}

export async function GET(req: NextRequest) {
 const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
 if (!rateLimit(`dem:${ip}`, 20, 60_000).ok) {
 return NextResponse.json({ error: "rate limited" }, { status: 429 });
 }

 const sp = req.nextUrl.searchParams;
 const parsed = DemQuerySchema.safeParse({
 lat: parseFloat(sp.get("lat") ?? ""),
 lon: parseFloat(sp.get("lon") ?? ""),
 windowDeg: sp.get("windowDeg") ? parseFloat(sp.get("windowDeg") as string) : 0.1,
 });
 if (!parsed.success) {
 return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "invalid params" }, { status: 400 });
 }
 const { lat, lon, windowDeg } = parsed.data;

 const half = windowDeg / 2;
 const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)},${windowDeg}`;
 const hit = cache.get(cacheKey);
 if (hit && Date.now() - hit.t < CACHE_TTL) {
 return NextResponse.json(hit.data);
 }

 const lonMin = lon - half;
 const lonMax = lon + half;
 const latMin = lat - half;
 const latMax = lat + half;
 const lonSpan = lonMax - lonMin;
 const latSpan = latMax - latMin;

 const tileIdxs = tilesForWindow(latMin, latMax, lonMin, lonMax);

 try {
 const { fromUrl } = await import("geotiff");

 // geographic slice each tile contributes to the window (clipped to window)
 const pieces: Piece[] = tileIdxs.map(({ la, lo }) => ({
 la,
 lo,
 tile: tileBase(la, lo),
 ok: false,
 lonMin: Math.max(lonMin, lo),
 lonMax: Math.min(lonMax, lo + 1),
 latMin: Math.max(latMin, la),
 latMax: Math.min(latMax, la + 1),
 }));

 const grid = new Float64Array(W * H).fill(NaN);
 const fetchedTiles: string[] = [];
 const failedTiles: string[] = [];

 for (const piece of pieces) {
 const url = `https://copernicus-dem-30m.s3.amazonaws.com/${piece.tile}/${piece.tile}.tif`;
 try {
 const tif = await fromUrl(url);
 const img = await tif.getImage();
 const [originX, originY] = img.getOrigin() as [number, number];
 const [resX, resY] = img.getResolution() as [number, number];

 // output-grid slice covered by this tile piece (exact, so pieces align)
 const gx0 = Math.floor(((piece.lonMin - lonMin) / lonSpan) * W);
 const gx1 = Math.ceil(((piece.lonMax - lonMin) / lonSpan) * W);
 const gy0 = Math.floor(((latMax - piece.latMax) / latSpan) * H);
 const gy1 = Math.ceil(((latMax - piece.latMin) / latSpan) * H);
 const pw = Math.max(1, gx1 - gx0);
 const ph = Math.max(1, gy1 - gy0);

 // piece bbox -> pixel window inside this tile
 const px = [
 Math.max(0, Math.floor((piece.lonMin - originX) / resX)),
 Math.max(0, Math.floor((originY - piece.latMax) / Math.abs(resY))),
 Math.min(img.getWidth(), Math.ceil((piece.lonMax - originX) / resX)),
 Math.min(img.getHeight(), Math.ceil((originY - piece.latMin) / Math.abs(resY))),
 ];
 if (px[2] <= px[0] || px[3] <= px[1]) {
 failedTiles.push(piece.tile);
 continue;
 }

 const raster = await img.readRasters({
 window: px,
 width: pw,
 height: ph,
 resampleMethod: "bilinear",
 });
 const raw = raster[0] as Float32Array;
 for (let y = 0; y < ph; y++) {
 for (let x = 0; x < pw; x++) {
 const v = raw[y * pw + x];
 if (v !== undefined && v > -1000) grid[(gy0 + y) * W + (gx0 + x)] = Math.round(v * 10) / 10;
 }
 }
 piece.ok = true;
 fetchedTiles.push(piece.tile);
 } catch {
 // tile missing (deep-ocean gap) or transiently unreachable, piece stays NaN, reported honestly
 failedTiles.push(piece.tile);
 }
 }

 // NaN → -1000 sentinel (matches v1 client contract: values <= -999 = water/no-data)
 const samples = Array.from(grid).map((v) => (Number.isNaN(v) ? -1000 : v));
 const valid = samples.filter((v) => v > -999);
 if (valid.length === 0) {
 return NextResponse.json(
 {
 error: "no valid elevation samples in window",
 detail: "None of the intersecting DEM tiles returned data (deep ocean or source unreachable).",
 },
 { status: 422 }
 );
 }
 const sorted = [...valid].sort((a, b) => a - b);

 // backward-compatible flag: true whenever the full window was not covered
 const clampedToTile = failedTiles.length > 0;
 const coveredFraction = valid.length / (W * H);

 const data = {
 lat,
 lon,
 windowDeg,
 width: W,
 height: H,
 bbox: [lonMin, latMin, lonMax, latMax] as [number, number, number, number],
 clampedToTile,
 coveredFraction: Math.round(coveredFraction * 1000) / 1000,
 tiles: fetchedTiles,
 failedTiles,
 stitchedTiles: fetchedTiles.length,
 samples,
 stats: {
 count: valid.length,
 min: sorted[0],
 p25: sorted[Math.floor(sorted.length * 0.25)],
 median: sorted[Math.floor(sorted.length * 0.5)],
 p75: sorted[Math.floor(sorted.length * 0.75)],
 max: sorted[sorted.length - 1],
 },
 source: {
 dataset: "Copernicus DEM GLO-30 (30 m)",
 attribution: "Contains modified Copernicus data (2022): ESA/DLR, processed by E2ES",
 endpoint: "https://copernicus-dem-30m.s3.amazonaws.com (keyless public S3)",
 license: "free use with attribution (Copernicus licence)",
 resolutionM: 30,
 stitching: "windows crossing tile boundaries are stitched from all intersecting degree tiles; unfetched tiles leave honest no-data gaps",
 },
 };
 if (cache.size >= CACHE_MAX) cache.clear();
 cache.set(cacheKey, { t: Date.now(), data });
 return NextResponse.json(data);
 } catch (e) {
 const msg = String(e && e instanceof Error ? e.message : e);
 return NextResponse.json(
 {
 error: "DEM unavailable for this location",
 detail: msg.slice(0, 200),
 hint: "The Copernicus GLO-30 tiles may not exist here (deep ocean) or the source is temporarily unreachable.",
 },
 { status: 502 }
 );
 } finally {
 sweepIfNeeded();
 }
}
