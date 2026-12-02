// EARTH COMMONS, production AI provider layer (server-only).
//
// All providers speak the standard OpenAI-compatible /chat/completions protocol
// with function/tool calling, so one adapter covers all of them:
// AxForge AXFORGE_API_KEY https://api.axforge.ai/v1 (glm-5.3-flash default: 500k ctx, tools, image input)
// xAI XAI_API_KEY https://api.x.ai/v1 (grok-3-mini default, fast, tool-calling)
// OpenRouter OPENROUTER_API_KEY https://openrouter.ai/api/v1
// Gemini GEMINI_API_KEY https://generativelanguage.googleapis.com/v1beta/openai (OpenAI-compatible surface)
// Cohere COHERE_API_KEY https://api.cohere.ai/compatibility/v1 (OpenAI-compatible surface, command-r)
// Groq GROQ_API_KEY https://api.groq.com/openai/v1 (kept for compatibility)
//
// The built-in z-ai SDK (this sandbox) is always the last-resort fallback so the
// Intelligence department keeps working even when every external key fails.
//
// Fallback order: AI_PROVIDER env forces one; otherwise first configured wins.
// All env names are audited in EARTH-COMMONS-DEPLOY-CHECKLIST.md §2.

export interface ProviderMsg {
 role: "system" | "user" | "assistant" | "tool";
 content: string;
 tool_calls?: Array<{ id: string; type: "function"; function: { name: string; arguments: string } }>;
 tool_call_id?: string;
}

export interface ProviderTool {
 type: "function";
 function: { name: string; description: string; parameters: Record<string, unknown> };
}

export interface ProviderCompletion {
 content: string;
 tool_calls?: Array<{ id: string; type: "function"; function: { name: string; arguments: string } }>;
 model: string; // display label, e.g. "axforge:glm-5.3-flash"
}

export interface Provider {
 id: string;
 baseUrl: string;
 apiKey: string;
 model: string;
 headers?: Record<string, string>;
 /** sandbox SDK path, bypasses HTTP fetch */
 sdk?: "zai";
}

const TIMEOUT_MS = 45_000;

export function getProviderChain(): Provider[] {
 const forced = (process.env.AI_PROVIDER ?? "").trim().toLowerCase();

 const axforge: Provider | null = process.env.AXFORGE_API_KEY
 ? {
 id: "axforge",
 baseUrl: "https://api.axforge.ai/v1",
 apiKey: process.env.AXFORGE_API_KEY,
 model: process.env.AXFORGE_MODEL ?? "glm-5.3-flash",
 }
 : null;

 const xai: Provider | null = process.env.XAI_API_KEY
 ? {
 id: "xai",
 baseUrl: "https://api.x.ai/v1",
 apiKey: process.env.XAI_API_KEY,
 model: process.env.XAI_MODEL ?? "grok-3-mini",
 }
 : null;

 const cohere: Provider | null = process.env.COHERE_API_KEY
 ? {
 id: "cohere",
 baseUrl: "https://api.cohere.ai/compatibility/v1",
 apiKey: process.env.COHERE_API_KEY,
 model: process.env.COHERE_MODEL ?? "command-r-08-2024",
 }
 : null;

 const openrouter: Provider | null = process.env.OPENROUTER_API_KEY
 ? {
 id: "openrouter",
 baseUrl: "https://openrouter.ai/api/v1",
 apiKey: process.env.OPENROUTER_API_KEY,
 model: process.env.OPENROUTER_MODEL ?? "meta-llama/llama-3.3-70b-instruct",
 headers: {
 "HTTP-Referer": process.env.NEXTAUTH_URL ?? "https://earthcommons.app",
 "X-Title": "EARTH COMMONS",
 },
 }
 : null;

 const gemini: Provider | null = process.env.GEMINI_API_KEY
 ? {
 id: "gemini",
 baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
 apiKey: process.env.GEMINI_API_KEY,
 model: process.env.GEMINI_MODEL ?? "gemini-2.0-flash",
 }
 : null;

 const groq: Provider | null = process.env.GROQ_API_KEY
 ? {
 id: "groq",
 baseUrl: "https://api.groq.com/openai/v1",
 apiKey: process.env.GROQ_API_KEY,
 model: process.env.GROQ_MODEL ?? "llama-3.3-70b-versatile",
 }
 : null;

 const httpChain = [axforge, xai, openrouter, gemini, cohere, groq].filter(Boolean) as Provider[];

 if (forced && forced !== "zai") {
 const hit = httpChain.find((p) => p.id === forced);
 // forced provider missing config → fall through to whatever exists
 return hit ? [hit, ...httpChain.filter((p) => p !== hit)] : httpChain;
 }
 return httpChain;
}

/** One completion through an HTTP (OpenAI-compatible) provider. */
async function httpCompletion(
 provider: Provider,
 messages: ProviderMsg[],
 tools: ProviderTool[]
): Promise<ProviderCompletion> {
 const res = await fetch(`${provider.baseUrl}/chat/completions`, {
 method: "POST",
 headers: {
 Authorization: `Bearer ${provider.apiKey}`,
 "Content-Type": "application/json",
 ...(provider.headers ?? {}),
 },
 body: JSON.stringify({
 model: provider.model,
 messages: messages.map((m) => ({
 role: m.role,
 ...(m.content !== undefined ? { content: m.content } : {}),
 ...(m.tool_calls ? { tool_calls: m.tool_calls } : {}),
 ...(m.tool_call_id ? { tool_call_id: m.tool_call_id } : {}),
 })),
 tools,
 tool_choice: "auto",
 }),
 signal: AbortSignal.timeout(TIMEOUT_MS),
 });

 if (!res.ok) {
 const body = await res.text().catch(() => "");
 throw new Error(`HTTP ${res.status} ${body.slice(0, 180)}`);
 }
 const json = (await res.json()) as {
 choices?: Array<{
 message?: {
 content?: string | null;
 tool_calls?: Array<{ id: string; type: "function"; function: { name: string; arguments: string } }>;
 };
 }>;
 };
 const msg = json.choices?.[0]?.message;
 if (!msg) throw new Error("empty completion payload");
 return {
 content: (msg.content ?? "").trim(),
 tool_calls: msg.tool_calls?.length ? msg.tool_calls : undefined,
 model: `${provider.id}:${provider.model}`,
 };
}

/**
 * Run one completion against the ordered provider chain; the built-in z-ai SDK
 * is always appended as the last-resort candidate. Sticks to whichever provider
 * answers (stored in `stickTo`) so tool-call rounds stay on one model.
 */
export async function callModelWithFailover(
 chain: Provider[],
 messages: ProviderMsg[],
 tools: ProviderTool[],
 stickTo: { provider: Provider | null } // mutated; null = z-ai
): Promise<ProviderCompletion> {
 const candidates: Array<Provider | null> = stickTo.provider
 ? [stickTo.provider] // rounds after the first stay on the provider that worked
 : [...chain, null]; // null = z-ai sandbox SDK last resort

 const errors: string[] = [];
 for (const p of candidates) {
 try {
 if (p) {
 const out = await httpCompletion(p, messages, tools);
 stickTo.provider = p;
 return out;
 }
 // z-ai SDK path (sandbox; never bundled client-side)
 const ZAI = (await import("z-ai-web-dev-sdk")).default;
 const zai = await ZAI.create();
 const completion = await zai.chat.completions.create({
 messages: messages as unknown as Array<{ role: "system" | "user" | "assistant"; content: string }>,
 tools,
 thinking: { type: "disabled" },
 });
 const msg = completion.choices?.[0]?.message;
 if (!msg) throw new Error("empty completion");
 stickTo.provider = null;
 return {
 content: (msg.content ?? "").trim(),
 tool_calls: msg.tool_calls?.length
 ? msg.tool_calls.map((tc: { id: string; type: "function"; function: { name: string; arguments: string } }) => ({
 id: tc.id,
 type: "function" as const,
 function: { name: tc.function.name, arguments: tc.function.arguments },
 }))
 : undefined,
 model: "zai-sandbox",
 };
 } catch (e) {
 errors.push(`${p?.id ?? "zai"}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200));
 }
 }
 throw new Error(`All AI providers failed, ${errors.join(" | ")}`);
}
