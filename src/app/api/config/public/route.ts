import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Public runtime config: ONLY the tokens that are designed to be used
 * client-side (basemap tiles / live weather-fire layers / globe). No auth:
 * these are publicly renderable by design (every map viewer can read them), so
 * exposing them via this endpoint does not widen the blast radius. All other
 * vault secrets stay server-only and are never included here.
 *
 * Resolution order: build-time env first, then an enabled Key Vault row, so
 * pasting a key in the admin panel upgrades the client maps at runtime without
 * a redeploy. Cached in memory for 60 s. Never throws.
 */

const TTL_MS = 60_000;

interface PublicConfig {
 maptilerKey: string | null;
 cesiumToken: string | null;
 stadiaKey: string | null;
 geoapifyKey: string | null;
 tomtomKey: string | null;
 openweatherKey: string | null;
 firmsMapKey: string | null;
 mapillaryToken: string | null;
 vapidPublicKey: string | null;
}

let cached: { value: PublicConfig; at: number } | null = null;

function trim(v: string | undefined | null): string | null {
 const t = typeof v === "string" ? v.trim() : "";
 return t.length > 0 ? t : null;
}

function envAny(names: string[]): string | null {
 for (const n of names) {
 const hit = trim(process.env[n]);
 if (hit) return hit;
 }
 return null;
}

async function dbValue(service: string): Promise<string | null> {
 try {
 const row = await db.integrationKey.findUnique({ where: { service }, select: { value: true, enabled: true } });
 return row && row.enabled ? trim(row.value) : null;
 } catch {
 return null;
 }
}

export async function GET() {
 if (cached && Date.now() - cached.at < TTL_MS) {
 return NextResponse.json(cached.value);
 }

 const config: PublicConfig = {
 maptilerKey:
 envAny(["NEXT_PUBLIC_MAPTILER_KEY", "MAPTILER_KEY"]) ?? (await dbValue("maptiler")),
 cesiumToken: envAny(["NEXT_PUBLIC_CESIUM_ION_TOKEN"]) ?? (await dbValue("cesium_ion")),
 stadiaKey: envAny(["STADIA_API_KEY", "NEXT_PUBLIC_STADIA_API_KEY"]) ?? (await dbValue("stadia")),
 geoapifyKey: envAny(["GEOAPIFY_API_KEY", "NEXT_PUBLIC_GEOAPIFY_API_KEY"]) ?? (await dbValue("geoapify")),
 tomtomKey: envAny(["TOMTOM_API_KEY", "NEXT_PUBLIC_TOMTOM_API_KEY"]) ?? (await dbValue("tomtom")),
 openweatherKey: envAny(["OPENWEATHER_API_KEY", "NEXT_PUBLIC_OPENWEATHER_API_KEY"]) ?? (await dbValue("openweather")),
 firmsMapKey: envAny(["NASA_FIRMS_MAP_KEY", "NEXT_PUBLIC_FIRMS_MAP_KEY"]) ?? (await dbValue("firms")),
 mapillaryToken: envAny(["MAPILLARY_TOKEN", "NEXT_PUBLIC_MAPILLARY_TOKEN"]) ?? (await dbValue("mapillary")),
 // VAPID public half: designed to be public (every browser subscribing to
 // push reads it); the private half stays server-only. Null means push is
 // not configured on this deployment and the UI says so honestly.
 vapidPublicKey: trim(process.env.VAPID_PUBLIC_KEY),
 };

 cached = { value: config, at: Date.now() };
 return NextResponse.json(config);
}
