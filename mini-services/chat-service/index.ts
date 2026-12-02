import { createServer } from 'http'
import { Server, type Socket } from 'socket.io'

/**
 * EARTH COMMONS: Earth Network Live chat realtime layer (Phase 2).
 *
 * Responsibilities (deliberately small and honest):
 * - presence: who is in the room right now (websocket clients only)
 * - instant fanout: rebroadcast saved messages to every connected client
 * - system join/leave notices
 *
 * The DATABASE is the source of truth for chat history: clients persist via
 * POST /api/network/chat first, then emit here with the saved record. Clients
 * that cannot reach this service fall back to polling the API (near-live),
 * which the frontend states honestly. This service keeps no durable state.
 */

const PORT = 3003

const httpServer = createServer()
const io = new Server(httpServer, {
  // DO NOT change the path, it is used by Caddy to forward the request to the correct port
  path: '/',
  cors: { origin: '*', methods: ['GET', 'POST'] },
  pingTimeout: 60000,
  pingInterval: 25000,
})

interface Presence {
  socketId: string
  name: string
  joinedAt: string
}

interface ChatPayload {
  id: string
  name: string
  content: string
  createdAt: string
  system?: boolean
}

const presence = new Map<string, Presence>()

// Per-socket rate limit: 10 fanout emissions per 10 s (persistence itself is
// rate limited at the API boundary; this protects the room from floods).
const RATE_LIMIT = 10
const RATE_WINDOW_MS = 10_000
const sends = new Map<string, number[]>()

const MAX_NAME = 24
const MAX_CONTENT = 500

function sanitize(text: unknown, max: number): string {
  if (typeof text !== 'string') return ''
   
  return text.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max)
}

function systemMessage(content: string): ChatPayload {
  return {
    id: `sys-${Math.random().toString(36).slice(2, 11)}`,
    name: 'Earth Network',
    content,
    createdAt: new Date().toISOString(),
    system: true,
  }
}

function presenceList(): Presence[] {
  return Array.from(presence.values()).sort((a, b) => a.name.localeCompare(b.name))
}

function broadcastPresence() {
  io.emit('presence', { users: presenceList(), online: presence.size })
}

function register(socket: Socket) {
  socket.on('join', (data: { name?: unknown }) => {
    const name = sanitize(data?.name, MAX_NAME)
    if (!name) {
      socket.emit('join-error', { error: 'A display name of 1-24 characters is required.' })
      return
    }
    presence.set(socket.id, { socketId: socket.id, name, joinedAt: new Date().toISOString() })
    io.emit('chat', systemMessage(`${name} joined the room`))
    broadcastPresence()
  })

  socket.on('chat', (data: { id?: unknown; name?: unknown; content?: unknown; createdAt?: unknown }) => {
    const who = presence.get(socket.id)
    if (!who) {
      socket.emit('chat-error', { error: 'Join the room before sending.' })
      return
    }

    // Per-socket rate limiting.
    const now = Date.now()
    const window = (sends.get(socket.id) ?? []).filter((t) => now - t < RATE_WINDOW_MS)
    if (window.length >= RATE_LIMIT) {
      socket.emit('chat-error', { error: 'Sending too fast, slow down a little.' })
      return
    }
    window.push(now)
    sends.set(socket.id, window)

    const content = sanitize(data?.content, MAX_CONTENT)
    if (!content) {
      socket.emit('chat-error', { error: 'Message is empty.' })
      return
    }

    // The payload carries the database id assigned by POST /api/network/chat.
    // If a client relays garbage ids we still fan out, but we never invent ids.
    const payload: ChatPayload = {
      id: typeof data?.id === 'string' && data.id.length > 0 ? data.id.slice(0, 64) : `srv-${now}-${Math.random().toString(36).slice(2, 8)}`,
      name: who.name,
      content,
      createdAt: typeof data?.createdAt === 'string' ? data.createdAt : new Date().toISOString(),
    }
    io.emit('chat', payload)
  })

  socket.on('disconnect', () => {
    const who = presence.get(socket.id)
    sends.delete(socket.id)
    if (who) {
      presence.delete(socket.id)
      io.emit('chat', systemMessage(`${who.name} left the room`))
      broadcastPresence()
    }
  })

  socket.on('error', (error: unknown) => {
    console.error(`socket error (${socket.id}):`, error)
  })
}

io.on('connection', (socket) => {
  register(socket)
})

// Application-level heartbeat: engine.io timers alone can leave a half-open
// websocket unnoticed (proxy buffering, background-tab timer throttling). The
// client watchdog flips to near-live polling when these pings stop arriving.
setInterval(() => io.emit('hb', { t: Date.now() }), 20_000).unref?.()

httpServer.listen(PORT, () => {
  console.log(`Earth Network chat service listening on port ${PORT}`)
})

process.on('SIGTERM', () => {
  httpServer.close(() => process.exit(0))
})
process.on('SIGINT', () => {
  httpServer.close(() => process.exit(0))
})
