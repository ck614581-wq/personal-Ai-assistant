# NOVA AI – Professional Modular Architecture Plan

## 1. Existing Application Inspection

Before rebuilding Phase 1, the existing working application was audited across frontend, backend, real-time voice, authentication, and Firestore security:

- **What works well and is preserved 100% intact:**
  - Multi-turn streaming Gemini chat (`/api/chat/stream`, `gemini-3.5-flash-lite`) with Markdown rendering and auto-titling (`/api/chat/title`).
  - Real-time, hands-free full-duplex voice calls (`/api/live` WebSocket bridge, `gemini-4-live`) with automatic VAD turn detection, live transcripts, and barge-in interruption.
  - Four distinct selectable voice characters (**Male**: Alex / `Puck`, David / `Charon`; **Female**: Sophia / `Kore`, Emma / `Zephyr`) with unique avatars, previews, cross-session persistence, and mid-call live switching.
  - Spoken reply synthesis (`/api/voice/speak` with `gemini-3.8-flash-lite-tts` + fast 429 cooldown fallback to `gemini-4-live` PCM→WAV) and voice transcription (`/api/voice/transcribe`, `gemini-3.5-transcribe`).
  - Firebase Google Authentication and owner-isolated Cloud Firestore schema (`/users`, `/conversations`, `/conversations/{id}/messages`, `/memories`) enforced by deployed `firestore.rules`.
  - Persistent long-term personal memory with secret blocking, automatic reconciliation (`/api/memory/reconcile`), recall queries, and Memory Dashboard CRUD.
- **Architectural bottlenecks identified:**
  - `server.ts` (304 lines) combined Express setup, Zod schemas, route handlers, and server boot in a single file.
  - `server/gemini.ts` (740+ lines) mixed Gemini client creation, text chat, system prompts, TTS/STT voice synthesis, and memory reconciliation.
  - No dedicated **Tool Execution Service** or **Backend Auth/Security Middleware** existed.
  - `src/App.tsx` (1,356 lines) concentrated SSE parsing, Firestore writes, memory curation, live call context sync, voice orchestration, and full JSX layout.
  - `src/components/VoiceModal.tsx` is an unused legacy component superseded by `LiveVoiceOverlay.tsx` (retained untouched pending explicit cleanup approval).

---

## 2. Target Modular Architecture (All 7 Service Domains)

```text
Backend (Node.js + Express + TypeScript)
├── server.ts                          # Thin server bootstrap & lifecycle
└── server/
    ├── config/
    │   └── env.ts                     # Centralized env vars, model aliases, limits
    ├── middleware/
    │   ├── security.ts                # Security headers, request ID, rate limiter, Zod helper
    │   └── authMiddleware.ts          # Request auth-context attachment middleware
    ├── services/
    │   ├── geminiClient.ts            # Shared lazy @google/genai clients & error formatter
    │   ├── authService.ts             # Backend auth-context contract & ID token extraction
    │   ├── aiService.ts               # System prompt builder, streaming chat, auto-titling
    │   ├── voiceService.ts            # 4-character voice registry, TTS (+ live fallback), STT
    │   ├── memoryService.ts           # Secret filtering, dedup, relevance retrieval, LLM reconcile
    │   └── toolService.ts             # Typed tool registry, confirmation gate, safe execution
    ├── routes/
    │   ├── healthRoutes.ts            # GET  /api/health
    │   ├── chatRoutes.ts              # POST /api/chat/stream, /api/chat/title
    │   ├── voiceRoutes.ts             # POST /api/voice/speak, /api/voice/transcribe
    │   ├── memoryRoutes.ts            # POST /api/memory/reconcile, /api/memory/extract
    │   └── toolRoutes.ts              # GET  /api/tools, POST /api/tools/execute
    └── websocket/
        └── liveBridge.ts              # Bidirectional /api/live Gemini Live bridge

Frontend (React + TypeScript)
└── src/
    ├── services/
    │   ├── apiClient.ts               # Typed HTTP + SSE client with optional Bearer header
    │   ├── authService.ts             # Firebase Auth actions, token helper, profile sync
    │   ├── aiService.ts               # Streaming chat & title client
    │   ├── voiceService.ts            # Speech synthesis & transcription client
    │   ├── memoryService.ts           # Memory Firestore CRUD + reconciliation orchestration
    │   ├── conversationService.ts     # Conversation & message Firestore CRUD + subscriptions
    │   ├── toolService.ts             # Tool catalog & safe execution client
    │   ├── firestoreService.ts        # Backwards-compatible barrel re-export
    │   └── capabilities.ts            # Phase 1–4 architecture registry
    ├── hooks/
    │   ├── useNovaWorkspace.ts        # Workspace orchestration logic (extracted from App.tsx)
    │   ├── useGeminiLive.ts           # Full-duplex Gemini Live WebSocket hook
    │   ├── useVoicePlayer.ts          # Spoken reply player (delegates to voiceService)
    │   └── useVoiceRecorder.ts        # Mic recorder (delegates to voiceService)
    ├── components/
    │   ├── layout/
    │   │   ├── AppHeader.tsx          # Clean desktop-first 3-zone header
    │   │   └── StatusBanners.tsx      # Errors, memory notices, live/speaking strips
    │   ├── chat/
    │   │   ├── ChatWelcome.tsx        # Empty-state desktop-first welcome surface
    │   │   └── ChatComposer.tsx       # Typing, recording, transcribing & streaming composer
    │   └── (existing views)           # AuthScreen, Sidebar, MessageBubble, MemoryVault,
    │                                  # LiveVoiceOverlay, RoadmapSettingsView, etc.
    ├── context/
    │   └── AuthContext.tsx            # Thin React context backed by authService
    └── App.tsx                        # Clean UI composition shell
```

---

## 3. Security Model

- `GEMINI_API_KEY` stays strictly server-side inside `server/config/env.ts` and `server/services/geminiClient.ts`. It is never bundled into `dist/` or returned in API responses.
- Cloud Firestore remains protected by deployed owner-only rules (`firestore.rules`) requiring `request.auth.uid == ownerId` and verified emails on all writes.
- All backend HTTP routes validate payloads with Zod, apply security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`), attach `X-Request-Id`, and run a sliding-window rate limiter.
- Backend `authService` provides a clear typed seam for attaching and verifying Firebase ID tokens before any future server-side database or mutating tool endpoints are added; client requests attach Firebase ID tokens when signed in via `apiClient.ts`.
- Sensitive credentials (API keys, passwords, tokens, SSNs, card numbers) are blocked from entering long-term memory on both frontend and backend.
- Tool execution requires explicit confirmation metadata (`requiresConfirmation`) for any future side-effecting tool.

---

## 4. Phased Implementation Roadmap

- **Phase 1 (Implemented Now — Foundation):** Modular backend services & route routers, security/auth/rate-limit middleware, typed Tool Execution Service foundation, modular frontend services & `useNovaWorkspace` hook, extracted layout/chat components, thin `App.tsx`, while preserving all existing working chat, live voice, 4-character voice, auth, and memory features without regressions.
- **Phase 2 (Next):** Server-side Firebase ID token verification (JWKS/Admin) for `/api/*` and `/api/live`, plus real-time voice function calling wired to `toolService`.
- **Phase 3:** Persistent personal tasks & reminders module (`/tasks/{taskId}` in Firestore + owner-only rules + conversational task capture).
- **Phase 4:** Live web research grounding with citations and confirmation-gated workflow/computer automation tools.
