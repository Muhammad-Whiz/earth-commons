'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import {
 Sparkles, Send, Loader2, Trash2, Plus, MapPin, Link2, Copy,
 Wrench, ShieldCheck, ShieldAlert, MessageSquare,
 Mic, MicOff, Volume2, VolumeX,
} from 'lucide-react'
import { useUI } from '@/lib/store'
import { toast } from '@/hooks/use-toast'

interface Citation { n: number; title: string; url: string; license: string }
interface ToolCall { name: string; args: unknown; summary: string; ok: boolean }
interface ChatMessage {
 id: string
 role: 'user' | 'assistant'
 content: string
 toolCalls?: ToolCall[]
 citations?: Citation[]
 grounded?: boolean
 model?: string
 mapTarget?: { lng: number; lat: number; zoom?: number; label?: string } | null
}
interface ConversationMeta {
 id: string
 title: string | null
 model: string | null
 updatedAt: string
}

/* --- Web Speech API (voice input): minimal local types; TS lib.dom lacks these --- */
interface SpeechRecognitionAlternativeLike { transcript: string; confidence: number }
interface SpeechRecognitionResultLike {
 readonly length: number
 readonly isFinal: boolean
 item(index: number): SpeechRecognitionAlternativeLike
 [index: number]: SpeechRecognitionAlternativeLike
}
interface SpeechRecognitionResultListLike {
 readonly length: number
 item(index: number): SpeechRecognitionResultLike
 [index: number]: SpeechRecognitionResultLike
}
interface SpeechRecognitionEventLike {
 readonly resultIndex: number
 readonly results: SpeechRecognitionResultListLike
}
interface SpeechRecognitionLike {
 lang: string
 interimResults: boolean
 continuous: boolean
 start(): void
 stop(): void
 onresult: ((e: SpeechRecognitionEventLike) => void) | null
 onend: (() => void) | null
 onerror: ((e: { error?: string }) => void) | null
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike

const SUGGESTIONS = [
 'Where is the Indus Delta? Show me on the map.',
 'What country is at lat 24.86, lng 67.00?',
 'How far is Karachi from Lahore?',
 'What datasets are live in the app for population?',
 'Which map layers are available in the Atlas right now?',
]

const TOOL_LABELS: Record<string, string> = {
 geocode_place: 'Geocode (OSM Nominatim)',
 reverse_geocode: 'Reverse geocode (OSM Nominatim)',
 identify_location: 'Identify (Natural Earth)',
 measure_distance: 'Measure (Turf.js)',
 search_data_catalogue: 'Catalogue search',
 list_map_layers: 'Layer registry',
 get_current_weather: 'Weather (OpenWeatherMap)',
}

const SPEAK_STORAGE_KEY = 'ec.intelligence.speak'
const MIC_SILENCE_TIMEOUT_MS = 8000
const INPUT_MAX_LENGTH = 2000

/** Reduce an assistant reply to plain speakable text (no citations / markdown / MAP JSON). */
function stripForSpeech(text: string): string {
 return text
 .split('\n')
 .filter((line) => !line.trim().toUpperCase().startsWith('MAP:'))
 .join('\n')
 .replace(/```[\s\S]*?```/g, ' ') // fenced code blocks, drop entirely
 .replace(/`([^`]*)`/g, '$1') // inline code, keep the inner text
 .replace(/\[\d+\]/g, ' ') // citation markers like [1] [2]
 .replace(/[#*_>~]/g, ' ') // stray markdown symbols
 .replace(/\s+/g, ' ')
 .trim()
}

/** Clipboard text for notes: the reply verbatim (keeps its [n] markers) plus
 * the numbered Sources list with license and URL so citations survive the paste. */
function answerToText(m: ChatMessage): string {
 const parts = [m.content]
 if (m.citations && m.citations.length > 0) {
 parts.push('', 'Sources')
 for (const c of m.citations) parts.push(`[${c.n}] ${c.title}, ${c.license}, ${c.url}`)
 }
 return parts.join('\n')
}

async function copyText(text: string): Promise<boolean> {
 try {
 await navigator.clipboard.writeText(text)
 return true
 } catch {
 // clipboard API can be unavailable (permissions / insecure context), honest fallback
 try {
 const ta = document.createElement('textarea')
 ta.value = text
 ta.style.position = 'fixed'
 ta.style.opacity = '0'
 document.body.appendChild(ta)
 ta.select()
 const ok = document.execCommand('copy')
 document.body.removeChild(ta)
 return ok
 } catch {
 return false
 }
 }
}

export function IntelligenceView() {
 const { data: session, status } = useSession()
 const requestFlyTo = useUI((s) => s.requestFlyTo)
 const [messages, setMessages] = useState<ChatMessage[]>([])
 const [input, setInput] = useState('')
 const [busy, setBusy] = useState(false)
 const [convoId, setConvoId] = useState<string | null>(null)
 const [conversations, setConversations] = useState<ConversationMeta[]>([])
 const [error, setError] = useState<string | null>(null)
 const bottomRef = useRef<HTMLDivElement | null>(null)

 // Voice input (speech-to-text)
 const [voiceInputSupported, setVoiceInputSupported] = useState(false)
 const [listening, setListening] = useState(false)
 const [voiceError, setVoiceError] = useState<string | null>(null)
 const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
 const silenceTimerRef = useRef<number | null>(null)

 // Read aloud (text-to-speech)
 const [speechOutSupported, setSpeechOutSupported] = useState(false)
 const [speakReplies, setSpeakReplies] = useState(false)

 const refreshConversations = useCallback(async () => {
 if (!session?.user) return
 try {
 const res = await fetch('/api/intelligence/conversations')
 if (res.ok) {
 const data = await res.json()
 setConversations(data.conversations ?? [])
 }
 } catch {
 // non-fatal
 }
 }, [session?.user])

 useEffect(() => {
 refreshConversations()
 }, [refreshConversations])

 useEffect(() => {
 bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
 }, [messages, busy])

 // Browser capability detection, computed after mount to avoid hydration mismatch.
 useEffect(() => {
 setVoiceInputSupported(
 typeof window !== 'undefined' &&
 ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)
 )
 setSpeechOutSupported(typeof window !== 'undefined' && 'speechSynthesis' in window)
 try {
 if (window.localStorage.getItem(SPEAK_STORAGE_KEY) === '1') setSpeakReplies(true)
 } catch {
 // storage unavailable (private mode etc.), read-aloud just stays off
 }
 return () => {
 // stop any mic session / speech when the view unmounts
 if (silenceTimerRef.current !== null) window.clearTimeout(silenceTimerRef.current)
 try {
 recognitionRef.current?.stop()
 } catch {
 // already stopped
 }
 try {
 window.speechSynthesis?.cancel()
 } catch {
 // no speechSynthesis, nothing to cancel
 }
 }
 }, [])

 function stopListening() {
 if (silenceTimerRef.current !== null) {
 window.clearTimeout(silenceTimerRef.current)
 silenceTimerRef.current = null
 }
 try {
 recognitionRef.current?.stop()
 } catch {
 // already stopped
 }
 setListening(false)
 }

 function toggleListening() {
 if (listening) {
 stopListening()
 return
 }
 setVoiceError(null)
 const w = window as unknown as Record<string, unknown>
 const Ctor = (w['SpeechRecognition'] ?? w['webkitSpeechRecognition']) as
 | SpeechRecognitionCtor
 | undefined
 if (!Ctor) {
 setVoiceError('Voice input is not supported in this browser, type instead.')
 return
 }
 let rec: SpeechRecognitionLike
 try {
 rec = new Ctor()
 } catch {
 setVoiceError('Voice input is not available right now, type instead.')
 return
 }
 const locale = typeof navigator !== 'undefined' ? navigator.language : ''
 // en-US by default; gracefully honour the user's English locale variant (en-GB, en-AU…).
 rec.lang = locale && locale.startsWith('en') ? locale : 'en-US'
 rec.interimResults = true
 rec.continuous = true

 const baseInput = input
 const armSilenceTimer = () => {
 if (silenceTimerRef.current !== null) window.clearTimeout(silenceTimerRef.current)
 silenceTimerRef.current = window.setTimeout(() => {
 // auto-stop after a stretch of silence
 try {
 recognitionRef.current?.stop()
 } catch {
 // ignore, recognition already ended
 }
 }, MIC_SILENCE_TIMEOUT_MS)
 }

 rec.onresult = (e) => {
 // Rebuild the full transcript each event: finalized results stay put, the
 // trailing interim result keeps updating until it is finalized.
 let finalText = ''
 let interimText = ''
 for (let i = 0; i < e.results.length; i++) {
 const r = e.results[i]
 if (r.isFinal) finalText += r[0]?.transcript ?? ''
 else interimText += r[0]?.transcript ?? ''
 }
 const spoken = (finalText + interimText).replace(/\s+/g, ' ').trim()
 const combined = baseInput ? `${baseInput} ${spoken}` : spoken
 setInput(combined.slice(0, INPUT_MAX_LENGTH))
 armSilenceTimer()
 }
 rec.onerror = (e) => {
 const code = e.error ?? ''
 // 'aborted' / 'no-speech' end the session quietly, onend handles cleanup.
 if (code === 'aborted' || code === 'no-speech') return
 setVoiceError(
 code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture'
 ? 'Microphone unavailable or permission denied, type instead'
 : `Voice input error${code ? ` (${code})` : ''}, type instead`
 )
 setListening(false)
 }
 rec.onend = () => {
 if (silenceTimerRef.current !== null) {
 window.clearTimeout(silenceTimerRef.current)
 silenceTimerRef.current = null
 }
 recognitionRef.current = null
 setListening(false)
 }

 try {
 rec.start()
 } catch {
 setVoiceError('Could not start voice input, type instead.')
 return
 }
 recognitionRef.current = rec
 setListening(true)
 armSilenceTimer()
 }

 function toggleSpeakReplies() {
 const next = !speakReplies
 setSpeakReplies(next)
 try {
 window.localStorage.setItem(SPEAK_STORAGE_KEY, next ? '1' : '0')
 } catch {
 // storage unavailable, the preference just won't persist
 }
 if (!next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
 window.speechSynthesis.cancel()
 }
 }

 function speakText(raw: string, force = false) {
 // Guard everything, speakText never throws, even in browsers without TTS.
 if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
 if (!force && !speakReplies) return
 try {
 const text = stripForSpeech(raw)
 if (!text) return
 window.speechSynthesis.cancel() // stop any ongoing speech before starting
 const utterance = new SpeechSynthesisUtterance(text)
 utterance.lang = 'en-US'
 utterance.rate = 1
 const voices = window.speechSynthesis.getVoices()
 const preferred =
 voices.find((v) => v.default && v.lang.startsWith('en')) ??
 voices.find((v) => v.lang === 'en-US') ??
 voices.find((v) => v.lang.startsWith('en')) ??
 voices[0]
 if (preferred) utterance.voice = preferred
 window.speechSynthesis.speak(utterance)
 } catch {
 // speech is a best-effort enhancement, never surface an error here
 }
 }

 async function send(text: string) {
 const content = text.trim()
 if (!content || busy) return
 if (listening) stopListening()
 setError(null)
 setInput('')
 setMessages((m) => [...m, { id: `u-${Date.now()}`, role: 'user', content }])
 setBusy(true)
 try {
 const res = await fetch('/api/intelligence/chat', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({ content, conversationId: convoId ?? undefined }),
 })
 const data = await res.json()
 if (!res.ok) {
 setError(data.error ?? 'Request failed')
 } else {
 setConvoId(data.conversationId ?? null)
 setMessages((m) => [
 ...m,
 {
 id: `a-${Date.now()}`,
 role: 'assistant',
 content: data.answer,
 toolCalls: data.toolCalls ?? [],
 citations: data.citations ?? [],
 grounded: data.grounded,
 model: data.model,
 mapTarget: data.mapTarget ?? null,
 },
 ])
 if (data.persisted) refreshConversations()
 if (data.answer) speakText(data.answer)
 }
 } catch {
 setError('Network error, please try again.')
 } finally {
 setBusy(false)
 }
 }

 async function openConversation(id: string) {
 setError(null)
 try {
 const res = await fetch(`/api/intelligence/conversations/${id}`)
 if (!res.ok) return
 const data = await res.json()
 setConvoId(id)
 setMessages(
 (data.messages ?? []).map((m: { id: string; role: string; content: string; toolCalls: ToolCall[]; citations: Citation[] }) => ({
 id: m.id,
 role: m.role === 'assistant' ? 'assistant' : 'user',
 content: m.content,
 toolCalls: m.toolCalls ?? [],
 citations: m.citations ?? [],
 }))
 )
 } catch {
 // non-fatal
 }
 }

 async function deleteConversation(id: string) {
 try {
 await fetch(`/api/intelligence/conversations/${id}`, { method: 'DELETE' })
 if (convoId === id) {
 setConvoId(null)
 setMessages([])
 }
 refreshConversations()
 } catch {
 // non-fatal
 }
 }

 function newChat() {
 setConvoId(null)
 setMessages([])
 setError(null)
 }

 function flyTo(p: { lng: number; lat: number; zoom?: number; label?: string }) {
 requestFlyTo(p)
 }

 // copy an assistant reply verbatim, with its [n] markers and the Sources list
 async function copyAnswer(m: ChatMessage) {
 const ok = await copyText(answerToText(m))
 if (ok) toast({ title: 'Answer copied' })
 else toast({ title: 'Copy failed', description: 'Clipboard unavailable in this browser context.' })
 }

 return (
 <div className="flex-1 flex min-h-0 px-2 sm:px-4 pb-4 gap-3">
 {/* Conversation sidebar (signed-in only, honest about it) */}
 <aside className="hidden md:flex w-56 shrink-0 flex-col border rounded-lg bg-card">
 <div className="p-2">
 <Button variant="outline" size="sm" className="w-full" onClick={newChat}>
 <Plus className="h-4 w-4 mr-1" /> New chat
 </Button>
 </div>
 {session?.user ? (
 <ScrollArea className="flex-1 px-2 pb-2">
 {conversations.length === 0 && (
 <p className="text-xs text-muted-foreground p-2">No saved conversations yet.</p>
 )}
 {conversations.map((c) => (
 <div
 key={c.id}
 className={`group flex items-center gap-1 rounded-md px-2 py-1.5 text-xs cursor-pointer hover:bg-accent ${convoId === c.id ? 'bg-accent' : ''}`}
 onClick={() => openConversation(c.id)}
 >
 <MessageSquare className="h-3 w-3 shrink-0 text-muted-foreground" />
 <span className="flex-1 truncate">{c.title ?? 'Untitled'}</span>
 <button
 aria-label={`Delete conversation ${c.title ?? ''}`}
 className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive"
 onClick={(e) => {
 e.stopPropagation()
 deleteConversation(c.id)
 }}
 >
 <Trash2 className="h-3 w-3" />
 </button>
 </div>
 ))}
 </ScrollArea>
 ) : (
 <div className="p-2 text-xs text-muted-foreground">
 {status === 'loading' ? 'Checking sign-in…' : 'Sign in to keep conversation history across visits. Chats without sign-in work but are not saved.'}
 </div>
 )}
 </aside>

 {/* Chat column */}
 <div className="flex-1 flex flex-col min-h-0 border rounded-lg bg-card">
 <div className="flex items-center gap-2 px-3 py-2 border-b">
 <Sparkles className="h-4 w-4 text-primary" />
 <div className="flex-1 min-w-0">
 <p className="text-sm font-medium leading-none">Earth Intelligence</p>
 <p className="text-[11px] text-muted-foreground mt-1">
 Grounded geo assistant, answers come only from whitelisted read-only tools over real open data
 </p>
 </div>
 {speechOutSupported && (
 <Button
 type="button"
 variant="ghost"
 size="icon"
 aria-label={speakReplies ? 'Turn off read-aloud of replies' : 'Read replies aloud'}
 aria-pressed={speakReplies}
 title={speakReplies ? 'Read replies aloud: on' : 'Read replies aloud: off'}
 onClick={toggleSpeakReplies}
 className={speakReplies ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'}
 >
 {speakReplies ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
 </Button>
 )}
 <Badge variant="outline" className="text-[10px]">AxForge → xAI (Grok) → OpenRouter → Gemini → Cohere → local fallback (auto-failover)</Badge>
 </div>

 <ScrollArea className="flex-1 min-h-0">
 <div className="px-3 py-3 space-y-3">
 {messages.length === 0 && (
 <div className="max-w-md mx-auto py-6 text-center space-y-4">
 <Sparkles className="h-8 w-8 text-primary mx-auto" />
 <p className="text-sm text-muted-foreground">
 Ask geography questions. Every factual answer is executed through real tools:
 Nominatim geocoding, Natural Earth country lookup, Turf.js measurement, and the
 in-app Data Library catalogue, with citations.
 </p>
 <div className="grid gap-2">
 {SUGGESTIONS.map((s) => (
 <button
 key={s}
 className="text-left text-xs border rounded-md px-3 py-2 hover:bg-accent transition-colors"
 onClick={() => send(s)}
 >
 {s}
 </button>
 ))}
 </div>
 </div>
 )}

 {messages.map((m) =>
 m.role === 'user' ? (
 <div key={m.id} className="flex justify-end">
 <div className="max-w-[85%] rounded-lg bg-primary text-primary-foreground px-3 py-2 text-sm whitespace-pre-wrap">
 {m.content}
 </div>
 </div>
 ) : (
 <div key={m.id} className="space-y-1.5">
 <div className="group relative max-w-[92%]">
 <div className="rounded-lg bg-accent/60 border px-3 py-2 text-sm whitespace-pre-wrap">
 {m.content}
 </div>
 {speechOutSupported && (
 <button
 type="button"
 aria-label="Read this reply aloud"
 title="Read this reply aloud"
 className="absolute right-1.5 top-1.5 rounded-md p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-background/60 hover:text-emerald-600 dark:hover:text-emerald-400 focus-visible:opacity-100 group-hover:opacity-100"
 onClick={() => speakText(m.content, true)}
 >
 <Volume2 className="h-3.5 w-3.5" />
 </button>
 )}
 </div>
 {/* map hand-off */}
 {m.mapTarget && (
 <div className="max-w-[92%]">
 <Button
 variant="outline"
 size="sm"
 className="h-7 text-xs"
 onClick={() => flyTo(m.mapTarget!)}
 >
 <MapPin className="h-3 w-3 mr-1" />
 View on map{m.mapTarget.label ? `: ${m.mapTarget.label}` : ''}
 </Button>
 </div>
 )}
 {/* tool trace */}
 {m.toolCalls && m.toolCalls.length > 0 && (
 <div className="flex flex-wrap gap-1.5 max-w-[92%]">
 {m.toolCalls.map((t, i) => (
 <span
 key={i}
 className="inline-flex items-center gap-1 text-[10px] border rounded-md px-1.5 py-0.5 bg-background text-muted-foreground"
 title={t.summary}
 >
 <Wrench className="h-2.5 w-2.5" />
 {TOOL_LABELS[t.name] ?? t.name}
 <span className={t.ok ? 'text-primary' : 'text-destructive'}>
 {t.ok ? 'ok' : 'failed'}
 </span>
 </span>
 ))}
 </div>
 )}
 {/* grounding badge */}
 {typeof m.grounded === 'boolean' && (
 <div className="max-w-[92%]">
 {m.grounded ? (
 <span className="inline-flex items-center gap-1 text-[10px] text-primary">
 <ShieldCheck className="h-3 w-3" /> grounded in {m.toolCalls?.length ?? 0} tool result(s)
 </span>
 ) : (
 <span className="inline-flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400">
 <ShieldAlert className="h-3 w-3" /> ungrounded text, no tool results back this answer
 </span>
 )}
 </div>
 )}
 {/* citations */}
 {m.citations && m.citations.length > 0 && (
 <div className="max-w-[92%] space-y-1">
 <p className="text-[10px] font-medium text-muted-foreground">Sources</p>
 {m.citations.map((c) => (
 <a
 key={c.n}
 href={c.url}
 target="_blank"
 rel="noreferrer"
 className="flex items-start gap-1.5 text-[11px] text-muted-foreground hover:text-foreground"
 >
 <Link2 className="h-3 w-3 mt-0.5 shrink-0" />
 <span>
 [{c.n}] {c.title}, <span className="italic">{c.license}</span>
 </span>
 </a>
 ))}
 </div>
 )}
 {/* reply footer: copy the cited answer into notes */}
 <div className="max-w-[92%]">
 <Button
 type="button"
 variant="ghost"
 size="sm"
 className="h-7 px-2 text-xs text-muted-foreground"
 aria-label="Copy answer with citations"
 title="Copy answer with citations"
 onClick={() => void copyAnswer(m)}
 >
 <Copy className="h-3 w-3 mr-1" />
 Copy answer
 </Button>
 </div>
 </div>
 )
 )}

 {busy && (
 <div className="flex items-center gap-2 text-xs text-muted-foreground">
 <Loader2 className="h-3 w-3 animate-spin" /> Thinking and executing tools…
 </div>
 )}
 {error && (
 <div className="text-xs text-destructive border border-destructive/30 rounded-md px-3 py-2 bg-destructive/5">
 {error}
 </div>
 )}
 <div ref={bottomRef} />
 </div>
 </ScrollArea>

 {/* composer */}
 <div className="border-t p-2">
 {/* stable live region so screen readers announce mic state changes */}
 <p aria-live="polite" className="sr-only">
 {listening ? 'Listening, speak now' : ''}
 </p>
 <form
 className="flex gap-2"
 onSubmit={(e) => {
 e.preventDefault()
 send(input)
 }}
 >
 <Input
 value={input}
 onChange={(e) => setInput(e.target.value)}
 placeholder="Ask about places, distances, datasets…"
 maxLength={2000}
 disabled={busy}
 />
 {voiceInputSupported && (
 <Button
 type="button"
 variant="outline"
 size="icon"
 aria-label={listening ? 'Stop voice input' : 'Start voice input'}
 aria-pressed={listening}
 title={listening ? 'Stop voice input' : 'Voice input'}
 onClick={toggleListening}
 className={
 listening
 ? 'animate-pulse border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700 hover:text-white'
 : voiceError
 ? 'text-amber-600 dark:text-amber-400'
 : 'text-emerald-700 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-400'
 }
 >
 {listening || !voiceError ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
 </Button>
 )}
 <Button type="submit" size="icon" disabled={busy || !input.trim()} aria-label="Send">
 <Send className="h-4 w-4" />
 </Button>
 </form>
 {listening && (
 <p className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-1.5">
 Listening… speak now, click the mic again, or stay silent, to stop.
 </p>
 )}
 {voiceError && (
 <p className="text-[10px] text-amber-600 dark:text-amber-400 mt-1.5">{voiceError}</p>
 )}
 <p className="text-[10px] text-muted-foreground mt-1.5">
 AI can make mistakes, every claim should carry a numbered citation; verify critical facts
 at the linked sources. Tools are read-only.
 </p>
 </div>
 </div>

 {/* Map hand-off hint */}
 <Separator orientation="vertical" className="hidden" />
 <button
 className="hidden xl:flex flex-col items-center justify-center w-12 border rounded-lg bg-card text-muted-foreground hover:text-foreground"
 title="Open Earth Atlas"
 onClick={() => flyTo({ lng: 67, lat: 25.5, zoom: 2.4 })}
 >
 <MapPin className="h-4 w-4" />
 <span className="text-[9px] mt-1 [writing-mode:vertical-rl]">Atlas</span>
 </button>
 </div>
 )
}
