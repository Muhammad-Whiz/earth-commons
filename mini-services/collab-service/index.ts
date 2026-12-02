import { createServer } from 'http'
import { Server, type Socket } from 'socket.io'

/**
 * EARTH COMMONS: Collaboration realtime layer (V3 Phase 10).
 *
 * Responsibilities (deliberately small and honest, same shape as the chat
 * service):
 * - rooms: one room per shared project (`project:{projectId}`)
 * - instant fanout: rebroadcast collab events (note added/edited, pin added,
 *   thread comment, activity) to everyone in the room
 * - heartbeat so clients can tell a dead socket from a live one
 *
 * The DATABASE is the source of truth: clients persist via the /api/collab
 * routes first (auth + rate limits + validation live there), then emit here
 * with the saved record. Clients that cannot reach this service fall back to
 * 5 s polling with the honest near-live badge, exactly like the chat panel.
 * This service keeps no durable state and trusts no payload: it only
 * forwards already-persisted events to room subscribers.
 */

const PORT = 3004

const httpServer = createServer((req, res) => {
  // plain HTTP health probe for the gateway and the cron loop
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ status: 'ok', service: 'earth-collab-service', port: PORT }))
    return
  }
  res.writeHead(404)
  res.end()
})

const io = new Server(httpServer, {
  // DO NOT change the path, it is used by Caddy to forward the request to the correct port
  path: '/',
  cors: { origin: '*', methods: ['GET', 'POST'] },
  pingTimeout: 60000,
  pingInterval: 25000,
})

const ROOM_PREFIX = 'project:'
const MAX_ROOMS_PER_SOCKET = 5

// Per-socket rate limit: 20 fanout emissions per 10 s (persistence is rate
// limited at the API boundary; this protects rooms from floods).
const RATE_LIMIT = 20
const RATE_WINDOW_MS = 10_000
const sends = new Map<string, number[]>()

function underRateLimit(socketId: string): boolean {
  const now = Date.now()
  const list = (sends.get(socketId) ?? []).filter((t) => now - t < RATE_WINDOW_MS)
  if (list.length >= RATE_LIMIT) {
    sends.set(socketId, list)
    return false
  }
  list.push(now)
  sends.set(socketId, list)
  return true
}

function roomName(projectId: unknown): string | null {
  if (typeof projectId !== 'string' || projectId.length < 10 || projectId.length > 40) return null
  return ROOM_PREFIX + projectId
}

io.on('connection', (socket: Socket) => {
  socket.on('collab:join', (payload: { projectId?: unknown; name?: unknown }) => {
    const room = roomName(payload?.projectId)
    if (!room) return
    // a client only joins a bounded number of rooms per socket
    const rooms = [...socket.rooms].filter((r) => r.startsWith(ROOM_PREFIX))
    if (rooms.length >= MAX_ROOMS_PER_SOCKET && !rooms.includes(room)) return
    socket.join(room)
    io.to(room).emit('collab:presence', {
      event: 'join',
      name: typeof payload?.name === 'string' ? payload.name.slice(0, 60) : 'Member',
      at: new Date().toISOString(),
    })
  })

  socket.on('collab:leave', (payload: { projectId?: unknown }) => {
    const room = roomName(payload?.projectId)
    if (room) socket.leave(room)
  })

  // fanout only: the client posts to /api/collab first, then emits the saved record
  socket.on('collab:event', (payload: { projectId?: unknown; type?: unknown; data?: unknown }) => {
    const room = roomName(payload?.projectId)
    if (!room || !socket.rooms.has(room)) return
    if (!underRateLimit(socket.id)) return
    const type = typeof payload?.type === 'string' ? payload.type.slice(0, 40) : 'unknown'
    io.to(room).emit('collab:event', {
      type,
      data: payload?.data ?? null,
      at: new Date().toISOString(),
    })
  })

  socket.on('disconnect', () => {
    sends.delete(socket.id)
  })
})

// heartbeat for the client liveness watchdog (same pattern as chat service)
setInterval(() => {
  io.emit('collab:hb', { t: Date.now() })
}, 20_000)

httpServer.listen(PORT, () => {
  console.log(`earth-collab-service listening on :${PORT} (rooms: ${ROOM_PREFIX}{projectId})`)
})
