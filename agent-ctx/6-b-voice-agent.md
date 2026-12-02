# Task 6-b — Voice Input & Read-Aloud for Earth Intelligence Chat

Agent: voice agent (6-b)
File touched: `src/components/earth/intelligence-view.tsx` (single file, as scoped)
Dependencies added: none. Backend changes: none.

## What was added

### 1. Voice input (speech-to-text, Web Speech API)
- Mic `Button` (shadcn, `variant="outline"`, `size="icon"`) inserted between the input and the Send button in the composer. Earth-green accent (`text-emerald-700 dark:text-emerald-400` idle; filled `bg-emerald-600` + `animate-pulse` while listening; `MicOff` + amber tint when a mic error is active).
- Support detection: `voiceInputSupported` state set once in a `useEffect` via `typeof window !== 'undefined' && ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)` — never during first render, so no hydration mismatch (button renders nothing when unsupported).
- Minimal local TS types declared at module scope (`SpeechRecognitionLike`, `SpeechRecognitionEventLike`, `SpeechRecognitionResultLike`, `SpeechRecognitionResultListLike`, `SpeechRecognitionAlternativeLike`, `SpeechRecognitionCtor`); ctor obtained by casting from `(window as unknown as Record<string, unknown>)['SpeechRecognition'] ?? ['webkitSpeechRecognition']`.
- Recognition config: `interimResults: true`, `continuous: true`, lang = user's `navigator.language` when it is an English variant (en-GB etc.), otherwise `'en-US'`.
- On `onresult`: rebuilds final + interim transcript each event (avoids double-counting interim results) and writes it into the existing `input` state, preserving whatever text was in the box when recording started (`baseInput`), capped at 2000 chars to match the input's maxLength.
- Stop paths: click mic again; `stopListening()` is also called when a message is sent; auto-stop after 8s of silence (silence timer re-armed on every result); browser `onend` always resets state.
- Errors never throw: `onerror` maps `not-allowed` / `service-not-allowed` / `audio-capture` (incl. the runtime failure expected from the current `Permissions-Policy: microphone=()` header) to the inline amber message "Microphone unavailable or permission denied — type instead"; `aborted` / `no-speech` end quietly via `onend`; `new Ctor()` and `rec.start()` are individually try/caught with inline fallback messages.
- A11y: `aria-label` + `aria-pressed` on the mic button, a persistent `sr-only` `aria-live="polite"` region announcing "Listening — speak now", plus a visible emerald "Listening…" hint line under the composer.

### 2. Read aloud (text-to-speech, `window.speechSynthesis`)
- Speaker toggle in the chat header toolbar (left of the model-chain Badge): `Volume2` when on / `VolumeX` when off, emerald tint when on, `aria-pressed` + descriptive `aria-label`/`title`. Persisted to `localStorage` key `ec.intelligence.speak` (`'1'`/`'0'`), loaded on mount, both reads and writes in try/catch.
- Toggled off → `speechSynthesis.cancel()`; component unmount cleanup also cancels speech and stops any mic session.
- `speakText(raw, force)`: guarded everywhere (`typeof window` + `'speechSynthesis' in window`, outer try/catch — never throws). Cancels ongoing speech before starting. Utterance: `lang 'en-US'`, `rate 1`, default voice picked as default-en → en-US → any en → first voice (getVoices may return [] early; falls back to browser default).
- Speech text is cleaned by `stripForSpeech()` (module-scope): drops lines starting with `MAP:` (the JSON hand-off line), removes fenced code blocks, unwraps inline code, strips citation markers like `[1] [2]`, strips markdown symbols (`#*_>~`), collapses whitespace.
- Auto-speak: `send()` calls `speakText(data.answer)` after an assistant reply lands — only when the toggle is on (`force` defaults false). Loading a saved conversation does NOT auto-speak.
- Per-message speak button: small `Volume2` icon button in the top-right of assistant bubbles, visible on hover (`group-hover:opacity-100`) and keyboard focus (`focus-visible:opacity-100`), with `aria-label="Read this reply aloud"`; speaks that message regardless of the toggle (`force=true`).
- All TTS UI (header toggle + per-message buttons) renders nothing when `speechSynthesis` is unsupported.

### Preserved
- All existing props/state/behavior, interfaces, TOOL_LABELS, SUGGESTIONS, layout, conversation sidebar, map hand-off, grounding badges, citations unchanged. Palette stayed emerald/amber; no new packages; no backend edits; no next.config changes.

## Verification (honest)
- `bun run lint`: clean (no errors/warnings).
- `bunx tsc --noEmit`: clean — the local SpeechRecognition interfaces type-check.
- Dev log: `GET / 200` compiled fine. The `EARTH_DATABASE_URL` / `/api/health` 503 error in dev.log is pre-existing and unrelated to this file (backend env var; not touched).
- NOT browser-verified per task instructions ( Permissions-Policy `microphone=()` will make the mic fail at runtime until the header is adjusted — the inline amber error message is the designed failure path).
