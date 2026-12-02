// EARTH COMMONS: Earth Intelligence chat route (server-only).
//
// The LLM is called through z-ai-web-dev-sdk (sandbox): NEVER from the client.
// It can only act via the whitelisted read-only tool layer in src/lib/ai/tools.ts.
// Every assistant answer carries:
// - toolCalls: the executed whitelisted tools + args + result summaries (full trace)
// - citations: numbered sources derived from the tool results it used
// Conversation persistence: signed-in users only (anonymous chats are ephemeral).
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUserId, rateLimit, sweepIfNeeded } from "@/lib/api-guard";
import { executeTool, toolDefsForProvider, type ToolSource } from "@/lib/ai/tools";
import { callModelWithFailover, getProviderChain, type Provider, type ProviderMsg } from "@/lib/ai/providers";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ChatRequestSchema = z.object({
 conversationId: z.string().trim().max(64).optional(),
 content: z.string().trim().min(1).max(2000),
});

const HISTORY_LIMIT = 16; // last messages sent to the model
const MAX_TOOL_ROUNDS = 6; // room for honest retries after failed lookups (e.g. ambiguous place names)

const SYSTEM_PROMPT = `You are Earth Intelligence, the AI assistant of EARTH COMMONS ("Geography for Humanity"), an honest educational web-GIS platform.

STRICT RULES:
1. You may ONLY discover facts through your whitelisted tools (all read-only). Never invent coordinates, distances, country facts, dataset names, or weather. If tools fail or are missing, say so honestly.
2. When you state a fact retrieved by a tool, mark it with a citation marker like [1], [2] matching the order of tool results given to you. Computed results (measure_distance) cite "Turf.js computation".
3. Never claim EARTH COMMONS is affiliated with the UN or any agency. Never claim certifications. Present Natural Earth data as public domain, OpenStreetMap as ODbL with attribution.
4. If a question needs data the platform does not have (heavy satellite processing, simulation), say plainly what the platform cannot do yet and point to the Data Library catalogue when relevant.
5. Keep answers compact and factual (max ~200 words unless the user asks for depth). Use plain text, no markdown headers.
6. The user's language: reply in the language the user writes in.
7. You can end your answer with an optional last line starting with "MAP:" plus a JSON object {"lng":..,"lat":..,"zoom":..,"label":".."} when a single map location is clearly relevant, the UI will offer to fly the Atlas there.`;

/** provider payload type, unified across HTTP providers and the sandbox SDK */
type ChatMsg = ProviderMsg;

export async function POST(req: NextRequest) {
 sweepIfNeeded();
 const userId = await requireUserId();
 const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";

 // anonymous chats allowed but stricter (honest zero-friction demo; not persisted)
 const limitKey = userId ? `ai:user:${userId}` : `ai:ip:${ip}`;
 const limit = userId ? 20 : 8;
 if (!rateLimit(limitKey, limit, 60_000).ok) {
 return NextResponse.json(
 { error: "Rate limit reached, wait a minute. Sign in for a higher limit." },
 { status: 429 }
 );
 }

 const parsed = ChatRequestSchema.safeParse(await req.json().catch(() => null));
 if (!parsed.success) {
 return NextResponse.json({ error: "Invalid request" }, { status: 400 });
 }
 const { content, conversationId } = parsed.data;

 // ownership check when continuing a conversation
 let conversation = null as null | { id: string };
 if (conversationId && userId) {
 const found = await db.aiConversation.findFirst({
 where: { id: conversationId, userId },
 });
 if (found) conversation = { id: found.id };
 }

 // ---- create or reuse conversation (signed-in only) ----
 let convoId: string | null = conversation?.id ?? null;
 if (userId && !convoId) {
 const created = await db.aiConversation.create({
 data: {
 userId,
 title: content.slice(0, 60),
 },
 });
 convoId = created.id;
 }

 // ---- history ----
 const history: ChatMsg[] = [
 { role: "system", content: SYSTEM_PROMPT },
 ];
 if (convoId) {
 const prev = await db.aiMessage.findMany({
 where: { conversationId: convoId },
 orderBy: { createdAt: "asc" },
 take: HISTORY_LIMIT,
 });
 for (const m of prev) {
 history.push({ role: m.role as ChatMsg["role"], content: m.content });
 }
 }
 history.push({ role: "user", content });

 // persist user message
 if (convoId) {
 await db.aiMessage.create({
 data: { conversationId: convoId, role: "user", content },
 });
 }

 // ---- tool loop ----
 // Provider chain: AxForge → OpenRouter → Gemini → Groq → z-ai sandbox SDK.
 // First round probes the chain in order; later rounds stay on the winner.
 const chain = getProviderChain();
 const stickTo: { provider: Provider | null } = { provider: null };
 const executedTools: Array<{
 name: string;
 args: unknown;
 summary: string;
 ok: boolean;
 }> = [];
 const sources: Omit<ToolSource, "n">[] = [];
 let mapTarget: { lng: number; lat: number; zoom?: number; label?: string } | null = null;
 let answer = "";
 let providerModel = "unresolved";

 try {
 for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
 const completion = await callModelWithFailover(
 chain,
 history as ProviderMsg[],
 toolDefsForProvider(),
 stickTo
 );
 const msg = {
 content: completion.content,
 tool_calls: completion.tool_calls,
 };
 providerModel = completion.model;

 if (msg.tool_calls?.length) {
 history.push({
 role: "assistant",
 content: msg.content ?? "",
 tool_calls: msg.tool_calls.map((tc) => ({
 id: tc.id,
 type: "function" as const,
 function: { name: tc.function.name, arguments: tc.function.arguments },
 })),
 });
 for (const tc of msg.tool_calls) {
 let args: unknown = null;
 try {
 args = JSON.parse(tc.function.arguments || "{}");
 } catch {
 args = { _raw: tc.function.arguments };
 }
 const result = await executeTool(tc.function.name, args);
 executedTools.push({
 name: tc.function.name,
 args,
 summary: result.summary,
 ok: result.ok,
 });
 for (const s of result.sources) {
 if (!sources.some((x) => x.url === s.url && x.title === s.title)) sources.push(s);
 }
 if (result.mapTarget) mapTarget = result.mapTarget;
 history.push({
 role: "tool",
 tool_call_id: tc.id,
 content: `TOOL RESULT (${tc.function.name}, ${result.ok ? "ok" : "failed"}): ${result.summary}\nDATA: ${JSON.stringify(result.data ?? null).slice(0, 1200)}`,
 });
 }
 continue; // let the model speak with tool results in context
 }

 answer = (msg.content ?? "").trim();
 break;
 }
 } catch (e) {
 console.error("[intelligence] provider error:", e instanceof Error ? e.message : e);
 return NextResponse.json(
 { error: "The AI provider is unavailable right now. Please try again shortly." },
 { status: 502 }
 );
 }

 if (providerModel === "unresolved") providerModel = "unknown";

 if (!answer) {
 answer =
 "I reached the tool-round limit without a final answer. Here is what I executed: " +
 (executedTools.length
 ? executedTools.map((t) => `${t.name} → ${t.ok ? "ok" : "failed"}`).join("; ")
 : "nothing") +
 ". Please rephrase or split your question.";
 }

 // ---- citation enforcement: number the sources, verify markers ----
 const citations: ToolSource[] = sources.map((s, i) => ({ ...s, n: i + 1 }));
 const referenced = new Set(
 Array.from(answer.matchAll(/\[(\d{1,2})\]/g)).map((m) => Number(m[1]))
 );
 const dangling = [...referenced].filter((n) => !citations.some((c) => c.n === n));
 const grounded = executedTools.length > 0 && dangling.length === 0;

 if (dangling.length) {
 answer += `\n\n(Note: citation markers ${dangling.join(", ")} had no matching source, treat those claims as unverified.)`;
 }

 // parse optional MAP: directive from the model (max one, validated)
 const mapMatch = answer.match(/MAP:\s*(\{[^}]+\})\s*$/);
 if (mapMatch) {
 answer = answer.slice(0, mapMatch.index).trim();
 try {
 const p = JSON.parse(mapMatch[1]) as { lng: number; lat: number; zoom?: number; label?: string };
 if (Number.isFinite(p.lng) && Number.isFinite(p.lat) && Math.abs(p.lng) <= 180 && Math.abs(p.lat) <= 90) {
 mapTarget = mapTarget ?? { lng: p.lng, lat: p.lat, zoom: p.zoom, label: p.label };
 }
 } catch {
 // ignore malformed directive
 }
 }

 // ---- persist assistant message ----
 if (convoId) {
 await db.aiMessage.create({
 data: {
 conversationId: convoId,
 role: "assistant",
 content: answer,
 toolsCalled: JSON.stringify(executedTools),
 citations: JSON.stringify(citations),
 },
 });
 await db.aiConversation.update({ where: { id: convoId }, data: { model: providerModel } });
 }

 return NextResponse.json({
 conversationId: convoId,
 answer,
 grounded,
 toolCalls: executedTools,
 citations,
 mapTarget,
 model: providerModel,
 persisted: Boolean(convoId),
 });
}
