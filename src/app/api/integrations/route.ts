import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { db } from "@/lib/db";
import { rateLimit, sweepIfNeeded } from "@/lib/api-guard";
import { CATALOG, CATALOG_SERVICES } from "@/lib/integrations-catalog";
import { invalidateKeyCache, resolveSource } from "@/lib/keys";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Key Vault API, admin-only storage for external service API keys.
 * Values are never returned verbatim: listings mask them (first 6 + last 4).
 * The owner pastes keys here instead of sending them in chat; server features
 * read them through src/lib/keys.ts (env var first, then enabled DB row).
 */

interface SessionUser {
 id?: string;
 role?: string;
 email?: string | null;
}

/** Honest gate: only admins may read or mutate the vault. Returns the user or a 403 response. */
async function requireAdmin(): Promise<{ user: SessionUser; error: null } | { user: null; error: NextResponse }> {
 const session = await getServerSession(authOptions);
 const user = (session?.user ?? null) as SessionUser | null;
 if (!user || user.role !== "admin") {
 return {
 user: null,
 error: NextResponse.json(
 { error: "Integrations are restricted to administrators. Sign in with an admin account to manage the Key Vault." },
 { status: 403 }
 ),
 };
 }
 return { user, error: null };
}

/** Mask a secret for display: first 6 + last 4 for normal-length keys; short values fully hidden. */
function mask(value: string): string {
 const v = value.trim();
 if (!v) return "";
 if (v.length <= 14) return "••••••••";
 return `${v.slice(0, 6)}…${v.slice(-4)}`;
}

const PutSchema = z.object({
 service: z.string().trim().regex(/^[a-z0-9_]{2,64}$/, "service must be a lowercase id like 'openweather'"),
 value: z.string().trim().min(4, "key value looks too short").max(4096).optional(),
 label: z.string().trim().max(200).nullable().optional(),
 enabled: z.boolean().optional(),
});

/** GET → full catalog + stored rows (values masked) + where each service resolves from. */
export async function GET() {
 const { error } = await requireAdmin();
 if (error) return error;

 try {
 const rows = await db.integrationKey.findMany({ orderBy: { service: "asc" } });
 const rowByService = new Map(rows.map((r) => [r.service, r]));

 const resolution: Record<string, "env" | "db" | "missing"> = {};
 for (const entry of CATALOG) {
 resolution[entry.service] = await resolveSource(entry.service);
 }

 return NextResponse.json({
 catalog: CATALOG,
 rows: rows.map((r) => ({
 service: r.service,
 maskedValue: mask(r.value),
 label: r.label,
 enabled: r.enabled,
 updatedBy: r.updatedBy,
 updatedAt: r.updatedAt,
 })),
 resolution,
 });
 } catch (e) {
 const detail = e instanceof Error ? e.message : "unknown error";
 return NextResponse.json({ error: "Key Vault database read failed", detail }, { status: 500 });
 }
}

/** PUT → upsert a key ({service, value, label?}) or flip its enabled state ({service, enabled}). */
export async function PUT(req: NextRequest) {
 sweepIfNeeded();
 const { user, error } = await requireAdmin();
 if (error) return error;
 if (!rateLimit(`integrations:put:${user.id ?? "admin"}`, 60, 60_000).ok) {
 return NextResponse.json({ error: "Too many requests" }, { status: 429 });
 }

 const parsed = PutSchema.safeParse(await req.json().catch(() => null));
 if (!parsed.success) {
 return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
 }
 const { service, value, label, enabled } = parsed.data;
 if (!CATALOG_SERVICES.includes(service)) {
 return NextResponse.json(
 { error: `Unknown service '${service}', add it to src/lib/integrations-catalog.ts first.` },
 { status: 400 }
 );
 }

 try {
 const existing = await db.integrationKey.findUnique({ where: { service } });
 const updatedBy = user.email ?? user.id ?? "admin";

 let row;
 if (existing) {
 row = await db.integrationKey.update({
 where: { service },
 data: {
 ...(value !== undefined ? { value } : {}),
 ...(label !== undefined ? { label } : {}),
 ...(enabled !== undefined ? { enabled } : {}),
 updatedBy,
 },
 });
 } else {
 if (value === undefined || value.trim().length === 0) {
 return NextResponse.json(
 { error: "A key value is required when saving this service for the first time." },
 { status: 400 }
 );
 }
 row = await db.integrationKey.create({
 data: {
 service,
 value,
 ...(label !== undefined ? { label } : {}),
 ...(enabled !== undefined ? { enabled } : {}),
 updatedBy,
 },
 });
 }

 invalidateKeyCache(service); // the new key becomes live immediately, not after the 60 s TTL

 return NextResponse.json({
 ok: true,
 row: {
 service: row.service,
 maskedValue: mask(row.value),
 label: row.label,
 enabled: row.enabled,
 updatedBy: row.updatedBy,
 updatedAt: row.updatedAt,
 },
 });
 } catch (e) {
 const detail = e instanceof Error ? e.message : "unknown error";
 return NextResponse.json({ error: "Key Vault write failed", detail }, { status: 500 });
 }
}

/** DELETE → remove a stored key: /api/integrations?service=openweather */
export async function DELETE(req: NextRequest) {
 sweepIfNeeded();
 const { error } = await requireAdmin();
 if (error) return error;

 const service = req.nextUrl.searchParams.get("service")?.trim() ?? "";
 if (!service) {
 return NextResponse.json({ error: "Missing ?service= query parameter" }, { status: 400 });
 }

 try {
 const existing = await db.integrationKey.findUnique({ where: { service } });
 if (!existing) {
 return NextResponse.json({ error: `No stored key for '${service}'` }, { status: 404 });
 }
 await db.integrationKey.delete({ where: { service } });
 invalidateKeyCache(service);
 return NextResponse.json({ ok: true, service });
 } catch (e) {
 const detail = e instanceof Error ? e.message : "unknown error";
 return NextResponse.json({ error: "Key Vault delete failed", detail }, { status: 500 });
 }
}
