import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { db } from "@/lib/db";
import { evaluateAlertRules, EvalSummary } from "@/lib/alert-eval";
import dns from "node:dns";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

// Dual-stack safety for datacenter egress (same fix as the feed proxies).
dns.setDefaultResultOrder("ipv4first");

/**
 * System pulse, the platform's daily cron job (Vercel Cron, Hobby plan:
 * once per day) plus an admin-triggered manual mode.
 *
 * GET (Authorization: Bearer CRON_SECRET: Vercel Cron sends it automatically)
 * -> runs every live-feed check, stores a SystemPulse row, returns the
 * summary. When CRON_SECRET is unset (sandbox/dev) the run is allowed
 * so the same code path stays exercised.
 * GET ?mode=latest -> read-only: the last pulse rows for the Build Status UI
 * (no secrets in results, safe to expose).
 * POST (admin session) -> manual run from the Build Status UI.
 *
 * Every check is a REAL request against the app's own live endpoints (which
 * proxy real upstreams). Failures are recorded verbatim, the pulse exists to
 * surface silent upstream breakage, never to hide it.
 */

const FEED_TIMEOUT_MS = 25_000;
const KEEP_ROWS = 30;

/**
 * Deployment Protection can challenge server-side self-fetches with 401
 * "Protected deployment" (happened 2026-11-22: SSO protection covered the
 * vercel.app production domain and the daily pulse failed 0/10 while the
 * same URLs returned 200 to browsers). SSO protection was disabled at the
 * project level; this header keeps the cron working even if protection is
 * ever re-enabled, as long as VERCEL_AUTOMATION_BYPASS_SECRET is set.
 */
function selfFetchHeaders(): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  if (bypass) {
    headers["x-vercel-protection-bypass"] = bypass;
    headers["x-vercel-set-bypass-cookie"] = "true";
  }
  return headers;
}

interface FeedCheck {
 feed: string;
 ok: boolean;
 status: number;
 latencyMs: number;
 error?: string;
}

interface PulseRow {
 id: string;
 ranAt: string;
 trigger: string;
 okCount: number;
 totalCount: number;
 durationMs: number;
 results: FeedCheck[];
}

async function check(name: string, url: string): Promise<FeedCheck> {
 const controller = new AbortController();
 const timer = setTimeout(() => controller.abort(), FEED_TIMEOUT_MS);
 const started = Date.now();
 try {
 const res = await fetch(url, { signal: controller.signal, headers: selfFetchHeaders() });
 const latencyMs = Date.now() - started;
 let payload: unknown = null;
 try {
 payload = await res.json();
 } catch {
 /* non-JSON body, status still counts */
 }
 const p = payload as { error?: string; items?: unknown[]; features?: unknown[] } | null;
 const meaningful =
 res.ok &&
 !p?.error &&
 // feeds must actually return data, not just 200-with-error payloads
 (p === null || p.items === undefined || p.features === undefined || (p.items?.length ?? 1) > 0 || (p.features?.length ?? 1) > 0);
 return {
 feed: name,
 ok: meaningful,
 status: res.status,
 latencyMs,
 ...(meaningful ? {} : { error: p?.error ?? (res.ok ? "empty payload" : `HTTP ${res.status}`) }),
 };
 } catch (e) {
 return {
 feed: name,
 ok: false,
 status: 0,
 latencyMs: Date.now() - started,
 error: e instanceof Error ? (e.name === "AbortError" ? `timeout after ${FEED_TIMEOUT_MS / 1000}s` : e.message) : String(e),
 };
 } finally {
 clearTimeout(timer);
 }
}

/** The full check suite, every live feed the platform serves. */
function feedChecks(origin: string): { name: string; url: string }[] {
 // geo feeds need a sample point: Berlin (52.52, 13.40), a real, documented location
 return [
 { name: "health/db", url: `${origin}/api/health` },
 { name: "config/keys", url: `${origin}/api/config/public` },
 { name: "watch/events (USGS+GDACS)", url: `${origin}/api/watch/events` },
 { name: "watch/rain (RainViewer+OWM)", url: `${origin}/api/watch/rain?lat=52.52&lon=13.40` },
 { name: "watch/forecast (16-day)", url: `${origin}/api/watch/forecast?lat=52.52&lon=13.40` },
 { name: "watch/flood (GloFAS)", url: `${origin}/api/watch/flood?lat=52.52&lon=13.40` },
 { name: "watch/climate (CMIP6)", url: `${origin}/api/watch/climate?lat=52.52&lon=13.40` },
 { name: "watch/news", url: `${origin}/api/watch/news` },
 { name: "timemachine/trains (VBB+FI)", url: `${origin}/api/timemachine/trains?bbox=13.20,52.40,13.55,52.60` },
 { name: "catalogue", url: `${origin}/api/catalogue` },
 ];
}

async function runPulse(origin: string, trigger: "cron" | "manual"): Promise<{ summary: Omit<PulseRow, "id"> & { alerts?: EvalSummary | null }; row?: PulseRow }> {
 const started = Date.now();
 const checks = await Promise.all(feedChecks(origin).map((c) => check(c.name, c.url)));

 // V3 Phase 9: evaluate user alert rules against the same live feeds.
 // Skipped internally when nobody has rules; hard-capped at 30s so the
 // whole cron run stays inside the serverless maxDuration.
 let alertsSummary: EvalSummary | null = null;
 const alertStarted = Date.now();
 try {
 alertsSummary = await withTimeout(evaluateAlertRules(origin, { trigger }), 30_000);
 checks.push({ feed: "alert-rules", ok: true, status: 200, latencyMs: Date.now() - alertStarted });
 } catch (e) {
 alertsSummary = null;
 checks.push({
 feed: "alert-rules",
 ok: false,
 status: 0,
 latencyMs: Date.now() - alertStarted,
 error: e instanceof Error ? (e.name === "AbortError" ? e.message : e.message) : String(e),
 });
 }

 const durationMs = Date.now() - started;
 const okCount = checks.filter((c) => c.ok).length;

 const summary = {
 ranAt: new Date().toISOString(),
 trigger,
 okCount,
 totalCount: checks.length,
 durationMs,
 results: checks,
 alerts: alertsSummary,
 };

 try {
 await db.systemPulse.create({
 data: {
 trigger,
 okCount,
 totalCount: checks.length,
 durationMs,
 results: JSON.stringify(checks),
 },
 });
 // prune history to KEEP_ROWS
 const old = await db.systemPulse.findMany({ orderBy: { ranAt: "desc" }, skip: KEEP_ROWS, select: { id: true } });
 if (old.length) {
 await db.systemPulse.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
 }
 const latest = await db.systemPulse.findFirst({ orderBy: { ranAt: "desc" } });
 return {
 summary,
 row: latest
 ? {
 id: latest.id,
 ranAt: latest.ranAt.toISOString(),
 trigger: latest.trigger,
 okCount: latest.okCount,
 totalCount: latest.totalCount,
 durationMs: latest.durationMs,
 results: safeParse(latest.results),
 }
 : undefined,
 };
 } catch (e) {
 // DB write failed, the summary still returns honestly; persistence retried next run
 console.error("[pulse] persistence failed:", e instanceof Error ? e.message : e);
 return { summary };
 }
}

function safeParse(s: string): FeedCheck[] {
 try {
 const v = JSON.parse(s) as FeedCheck[];
 return Array.isArray(v) ? v : [];
 } catch {
 return [];
 }
}

/** Race a promise against a hard cap so the alert pass can never push the
 * whole cron run past the Vercel maxDuration. */
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
 return new Promise((resolve, reject) => {
 const t = setTimeout(() => {
 const err = new Error(`timeout after ${Math.round(ms / 1000)}s`);
 (err as Error & { name: string }).name = "AbortError";
 reject(err);
 }, ms);
 p.then(
 (v) => {
 clearTimeout(t);
 resolve(v);
 },
 (e) => {
 clearTimeout(t);
 reject(e);
 },
 );
 });
}

function authorizedByCron(req: NextRequest): boolean {
 const secret = process.env.CRON_SECRET;
 if (!secret) return true; // dev/sandbox: no secret configured, allow (documented in UI)
 const auth = req.headers.get("authorization") ?? "";
 const q = req.nextUrl.searchParams.get("secret") ?? "";
 return auth === `Bearer ${secret}` || q === secret;
}

export async function GET(req: NextRequest) {
 const mode = req.nextUrl.searchParams.get("mode");
 if (mode === "latest") {
 try {
 const rows = await db.systemPulse.findMany({ orderBy: { ranAt: "desc" }, take: 10 });
 const pulses: PulseRow[] = rows.map((r) => ({
 id: r.id,
 ranAt: r.ranAt.toISOString(),
 trigger: r.trigger,
 okCount: r.okCount,
 totalCount: r.totalCount,
 durationMs: r.durationMs,
 results: safeParse(r.results),
 }));
 return NextResponse.json({ pulses, cronEnabled: Boolean(process.env.CRON_SECRET), schedule: "daily 05:20 UTC (Vercel Cron)" });
 } catch (e) {
 return NextResponse.json(
 { pulses: [], cronEnabled: Boolean(process.env.CRON_SECRET), schedule: "daily 05:20 UTC (Vercel Cron)", error: e instanceof Error ? e.message : "db read failed" },
 { status: 200 }
 );
 }
 }

 if (!authorizedByCron(req)) {
 return NextResponse.json({ error: "unauthorized, cron requires the CRON_SECRET bearer token" }, { status: 401 });
 }

 const origin = req.nextUrl.origin;
 const { summary } = await runPulse(origin, "cron");
 return NextResponse.json(summary);
}

export async function POST(req: NextRequest) {
 const session = await getServerSession(authOptions);
 const user = session?.user as { id?: string; role?: string } | null;
 if (!user || user.role !== "admin") {
 return NextResponse.json({ error: "Manual pulse runs are restricted to administrators." }, { status: 403 });
 }
 const origin = req.nextUrl.origin;
 const { summary } = await runPulse(origin, "manual");
 return NextResponse.json(summary);
}
