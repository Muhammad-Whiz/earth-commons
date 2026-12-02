// EARTH COMMONS, server-side API key resolution for the Key Vault.
//
// getApiKey(service) resolves in this order (first hit wins):
// 1. exact env var from the integrations catalog (process.env)
// 2. IntegrationKey row in the database where service matches and enabled=true
// DB lookups are cached in a module-level Map with a 60 s TTL so hot paths
// (map tiles, weather proxies) never hammer Postgres. Never throws: any
// failure (missing client, DB down, bad service id) resolves to null and the
// calling feature degrades to its keyless path.

import { db } from "@/lib/db";
import { CATALOG } from "@/lib/integrations-catalog";

const TTL_MS = 60_000;

interface CacheSlot {
 value: string | null;
 at: number;
}

const cache = new Map<string, CacheSlot>();

/** Resolve the key for a service: env var first, then an enabled DB row. Null when absent. */
export async function getApiKey(service: string): Promise<string | null> {
 try {
 // 1) environment, cheap, checked every call
 const entry = CATALOG.find((c) => c.service === service);
 const envNames = [entry?.envVar, ...(entry?.altEnvVars ?? [])].filter(Boolean) as string[];
 for (const envName of envNames) {
 const envValue = process.env[envName];
 if (typeof envValue === "string" && envValue.trim().length > 0) {
 return envValue.trim();
 }
 }

 // 2) Key Vault row (60 s TTL cache)
 const now = Date.now();
 const hit = cache.get(service);
 if (hit && now - hit.at < TTL_MS) {
 return hit.value;
 }
 const row = await db.integrationKey.findUnique({ where: { service }, select: { value: true, enabled: true } });
 const value = row && row.enabled && row.value.trim().length > 0 ? row.value.trim() : null;
 cache.set(service, { value, at: now });
 return value;
 } catch {
 // DB unavailable / bad service id, honest null, never a crash.
 return null;
 }
}

/**
 * Drop cached DB lookups so a just-saved key takes effect immediately.
 * Called by the Key Vault write/delete routes (without it, edits would lag
 * behind the TTL).
 */
export function invalidateKeyCache(service?: string) {
 if (service === undefined) cache.clear();
 else cache.delete(service);
}

/**
 * Where a service's key currently resolves from, 'env' | 'db' | 'missing'.
 * Bypasses the TTL cache for a truthful snapshot (used by the admin listing).
 */
export async function resolveSource(service: string): Promise<"env" | "db" | "missing"> {
 const entry = CATALOG.find((c) => c.service === service);
 const envNames = [entry?.envVar, ...(entry?.altEnvVars ?? [])].filter(Boolean) as string[];
 for (const envName of envNames) {
 const envValue = process.env[envName];
 if (typeof envValue === "string" && envValue.trim().length > 0) return "env";
 }
 try {
 const row = await db.integrationKey.findUnique({ where: { service }, select: { value: true, enabled: true } });
 if (row && row.enabled && row.value.trim().length > 0) return "db";
 } catch {
 return "missing";
 }
 return "missing";
}
