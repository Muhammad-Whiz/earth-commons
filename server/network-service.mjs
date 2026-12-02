// EARTH COMMONS: Earth Network realtime mini-service (Phase 11/12)
//
// Runs beside the Next.js app (port 3003 behind the gateway XTransformPort=3003)
// and provides presence + chat rooms for Earth Network. The app works without
// it (30 s polling fallback, honestly labeled in the UI); when this service is
// reachable the Network view can upgrade to live events.
//
// Production deployment (Vercel/Node): run alongside the Next.js standalone
// server, e.g. `node server/network-service.mjs` with PORT=3003. It is NOT run
// inside the build sandbox because the sandbox reaps background processes.
//
// Security: CORS restricted to the app origin (APP_ORIGIN env), same auth
// token gate as the app (NEXTAUTH-shared session cookie forwarded by the
// gateway), v1 trusts the gateway cookie check; harden with signed events in
// the moderation phase.
import { Server } from "socket.io";
import { createServer } from "node:http";

const PORT = Number(process.env.PORT || 3003);
const APP_ORIGIN = process.env.APP_ORIGIN || "http://localhost:3000";

const httpServer = createServer((req, res) => {
 // plain HTTP health probe for the gateway
 if (req.url === "/health") {
 res.writeHead(200, { "Content-Type": "application/json" });
 res.end(JSON.stringify({ status: "ok", service: "earth-network-realtime" }));
 return;
 }
 res.writeHead(404);
 res.end();
});

const io = new Server(httpServer, {
 cors: { origin: APP_ORIGIN, methods: ["GET", "POST"], credentials: true },
 path: "/socket.io",
});

// room = network lobby; future: per-project rooms
const PRESENCE = new Map(); // socketId -> { name, joinedAt }

io.on("connection", (socket) => {
 socket.join("lobby");

 socket.on("presence:join", (payload) => {
 const name = String(payload?.name ?? "member").slice(0, 60);
 PRESENCE.set(socket.id, { name, joinedAt: Date.now() });
 io.to("lobby").emit("presence:list", [...PRESENCE.values()].map((p) => p.name));
 });

 socket.on("chat:message", (payload) => {
 const text = String(payload?.text ?? "").slice(0, 500).trim();
 const who = PRESENCE.get(socket.id);
 if (!who || !text) return;
 io.to("lobby").emit("chat:message", {
 from: who.name,
 text,
 at: new Date().toISOString(),
 });
 });

 socket.on("disconnect", () => {
 PRESENCE.delete(socket.id);
 io.to("lobby").emit("presence:list", [...PRESENCE.values()].map((p) => p.name));
 });
});

httpServer.listen(PORT, () => {
 console.log(`earth-network realtime service listening on :${PORT} (origin ${APP_ORIGIN})`);
});
