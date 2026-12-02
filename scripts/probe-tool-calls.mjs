// Probe: does z-ai-web-dev-sdk support native tool-calling?
import ZAI from "z-ai-web-dev-sdk";

const tools = [
  {
    type: "function",
    function: {
      name: "geocode_place",
      description: "Find a place by name. Returns coordinates.",
      parameters: {
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"],
      },
    },
  },
];

try {
  const zai = await ZAI.create();
  const res = await zai.chat.completions.create({
    messages: [
      { role: "assistant", content: "You are a geo assistant. Use tools when needed." },
      { role: "user", content: "Where is Karachi? Call the geocode tool." },
    ],
    tools,
    thinking: { type: "disabled" },
  });
  console.log("NATIVE TOOLS OK");
  console.log(JSON.stringify(res.choices[0]?.message, null, 2).slice(0, 800));
} catch (e) {
  console.log("NATIVE TOOLS FAILED:", e instanceof Error ? e.message : String(e));
}
