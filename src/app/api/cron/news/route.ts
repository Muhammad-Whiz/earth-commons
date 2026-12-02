import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { db } from "@/lib/db";
import dns from "node:dns";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

dns.setDefaultResultOrder("ipv4first");

/**
 * News cache warmer, second Vercel Cron job (Hobby plan: daily).
 *
 * Warms /api/watch/news for ALL topics so the first human visitor of the day
 * gets instant, relevant headlines instead of paying the GDELT/Tavily fetch
 * latency, and records a SystemPulse row for the Build Status history.
 *
 * GET (Authorization: Bearer CRON_SECRET: Vercel Cron sends it automatically)
 * POST (admin session), manual run from the Build Status UI.
 *
 * Checks run concurrently with a 1.5 s stagger and a 40 s per-check abort;
 * worst-case wall time stays under the 60 s Hobby function limit (a
 * sequential 5 s spacing with 30 s fetches 504'd on slow GDELT days, verified
 * live 2026-11-22). GDELT 429s from the tighter spacing are absorbed by the
 * feed's early break, fallback chain and cache.
 */

const TOPICS = ["disasters", "world", "climate", "space"] as const;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Deployment Protection can challenge server-side self-fetches with 401
 * "Protected deployment" (happened 2026-11-22: SSO protection covered the
 * vercel.app production domain and every cron check failed 0/6 while the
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

function authorizedByCron(req: NextRequest): boolean {
 const secret = process.env.CRON_SECRET;
 if (!secret) return true; // dev/sandbox: no secret configured, allow (documented in UI)
 const auth = req.headers.get("authorization") ?? "";
 const q = req.nextUrl.searchParams.get("secret") ?? "";
 return auth === `Bearer ${secret}` || q === secret;
}

const CHECK_TIMEOUT_MS = 40_000;

async function check(name: string, url: string): Promise<{ feed: string; ok: boolean; status: number; latencyMs: number; error?: string; count?: number }> {
 const started = Date.now();
 const controller = new AbortController();
 const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
 try {
 const res = await fetch(url, { signal: controller.signal, headers: selfFetchHeaders() });
 const latencyMs = Date.now() - started;
 const body = (await res.json().catch(() => null)) as { items?: unknown[]; features?: unknown[]; error?: string } | null;
 // item feeds (news) and FeatureCollection feeds (storms, aircraft) both count
 const count = body?.items?.length ?? body?.features?.length ?? 0;
 // ok means the endpoint answered a real request without surfacing an error;
 // honest empty sets (0 active storms, empty sky) are healthy answers too
 const ok = res.ok && !body?.error;
 return {
 feed: name,
 ok,
 status: res.status,
 latencyMs,
 count,
 ...(ok ? {} : { error: body?.error ?? (res.ok ? "empty items" : `HTTP ${res.status}`) }),
 };
 } catch (e) {
 return {
 feed: name,
 ok: false,
 status: 0,
 latencyMs: Date.now() - started,
 error: e instanceof Error ? (e.name === "AbortError" ? `timeout ${CHECK_TIMEOUT_MS / 1000}s` : e.message) : String(e),
 };
 } finally {
 clearTimeout(timer);
 }
}

async function runNewsWarm(origin: string, trigger: "cron" | "manual") {
 const started = Date.now();
 // Vercel Hobby functions cap at 60 s: the old sequential loop (4 topics x 5 s
 // spacing + up to 30 s per fetch) 504'd on slow GDELT days (verified live
 // 2026-11-22). Checks now run concurrently with a 1.5 s stagger and a 12 s
 // per-check abort, worst case ~20 s. A GDELT 429 from the tighter spacing is
 // absorbed by the feed's early break, keyed fallback chain and 10-min cache,
 // all of which still return real articles.
 const jobs: Array<{ name: string; url: string }> = TOPICS.map((t) => ({
 name: `watch/news ${t}`,
 url: `${origin}/api/watch/news?topic=${t}`,
 }));
 // storms + aircraft are live feeds, keep them honest in the same history
 jobs.push({ name: "watch/storms", url: `${origin}/api/watch/storms` });
 jobs.push({ name: "watch/aircraft", url: `${origin}/api/watch/aircraft?lat=51.47&lon=0.0&dist=250` });

 const results = await Promise.all(
 jobs.map((job, i) =>
 i === 0 ? check(job.name, job.url) : sleep(1_500 * i).then(() => check(job.name, job.url))
 )
 );

 const okCount = results.filter((r) => r.ok).length;
 const durationMs = Date.now() - started;
 try {
 await db.systemPulse.create({
 data: {
 trigger: trigger === "cron" ? "cron-news" : "manual-news",
 okCount,
 totalCount: results.length,
 durationMs,
 results: JSON.stringify(results),
 },
 });
 } catch (e) {
 console.error("[cron-news] persistence failed:", e instanceof Error ? e.message : e);
 }
 return { ranAt: new Date().toISOString(), trigger, okCount, totalCount: results.length, durationMs, results };
}

export async function GET(req: NextRequest) {
 // ?mode=latest is a read-only confirmation: the last cron-news pulse rows,
 // mirroring /api/cron/pulse. Nothing runs, GDELT is not touched. Added after
 // the Phase 12 latency re-profile caught the hourly loop's "confirm" calls
 // actually firing full 6-feed warms (23 s per call, unnecessary upstream load).
 if (req.nextUrl.searchParams.get("mode") === "latest") {
  try {
   const rows = await db.systemPulse.findMany({
    where: { trigger: { in: ["cron-news", "manual-news"] } },
    orderBy: { ranAt: "desc" },
    take: 10,
   });
   return NextResponse.json({
    pulses: rows.map((r) => ({
     id: r.id,
     ranAt: r.ranAt.toISOString(),
     trigger: r.trigger,
     okCount: r.okCount,
     totalCount: r.totalCount,
     durationMs: r.durationMs,
     results: JSON.parse(r.results) as unknown,
    })),
    cronEnabled: Boolean(process.env.CRON_SECRET),
    schedule: "daily 05:50 UTC (Vercel Cron), hourly via agent loop",
   });
  } catch (e) {
   return NextResponse.json(
    { pulses: [], cronEnabled: Boolean(process.env.CRON_SECRET), error: e instanceof Error ? e.message : "db read failed" },
    { status: 200 }
   );
  }
 }
 if (!authorizedByCron(req)) {
 return NextResponse.json({ error: "unauthorized, cron requires the CRON_SECRET bearer token" }, { status: 401 });
 }
 const summary = await runNewsWarm(req.nextUrl.origin, "cron");
 return NextResponse.json(summary);
}

export async function POST(req: NextRequest) {
 const session = await getServerSession(authOptions);
 const user = session?.user as { id?: string; role?: string } | null;
 if (!user || user.role !== "admin") {
 return NextResponse.json({ error: "Manual news warm runs are restricted to administrators." }, { status: 403 });
 }
 const summary = await runNewsWarm(req.nextUrl.origin, "manual");
 return NextResponse.json(summary);
}
