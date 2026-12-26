/**
 * Extensible architecture registry for NOVA AI modules and phased rollout.
 */

export type CapabilityStatus = 'active' | 'ready' | 'planned';

export interface CapabilityDescriptor {
  id: string;
  name: string;
  phase: string;
  status: CapabilityStatus;
  summary: string;
  architectureNote: string;
}

export const NOVA_CAPABILITIES: CapabilityDescriptor[] = [
  {
    id: 'modular-foundation',
    name: 'Modular full-stack architecture',
    phase: 'Phase 1',
    status: 'active',
    summary:
      'Separated frontend components, workspace hooks, and dedicated AI, Voice, Memory, Auth, and Tool backend services with Zod validation, security headers, and rate limiting.',
    architectureNote:
      'Express domain routers (/api/chat, /api/voice, /api/memory, /api/tools) + frontend services layer and useNovaWorkspace hook.',
  },
  {
    id: 'gemini-text',
    name: 'Multi-turn Gemini conversation',
    phase: 'Phase 1',
    status: 'active',
    summary:
      'Natural streaming conversations routed safely through the server-side Google Gen AI SDK.',
    architectureNote:
      'POST /api/chat/stream via server/services/aiService.ts using gemini-3.5-flash-lite with stateless replay.',
  },
  {
    id: 'memory-vault',
    name: 'Persistent long-term personal memory',
    phase: 'Phase 1',
    status: 'active',
    summary:
      'Automatically captures facts, preferences, goals, projects, and routines across sessions, updates outdated items, blocks secrets, and retrieves relevant context before replying.',
    architectureNote:
      'Firestore /memories with owner-only rules, server/services/memoryService.ts curation, and relevance-ranked retrieval.',
  },
  {
    id: 'voice-input',
    name: 'Natural voice input & transcription',
    phase: 'Phase 1',
    status: 'active',
    summary:
      'Speak naturally straight from the chat composer with live waveform feedback and accurate transcription.',
    architectureNote:
      'MediaRecorder audio capture sent to server/routes/voiceRoutes.ts (gemini-3.5-transcribe).',
  },
  {
    id: 'spoken-tts',
    name: 'Spoken AI responses & 4 voice characters',
    phase: 'Phase 1',
    status: 'active',
    summary:
      'Hear NOVA reply in Alex, David, Sophia, or Emma with Play, Pause, Stop controls, previews, and cross-session persistence.',
    architectureNote:
      'server/services/voiceService.ts using gemini-3.8-flash-lite-tts with automatic gemini-4-live WAV fallback.',
  },
  {
    id: 'voice-live',
    name: 'Full-duplex Gemini Live streaming',
    phase: 'Phase 1',
    status: 'active',
    summary:
      'Continuous hands-free voice conversations with real-time streaming, automatic turn detection, instant interruption, and mid-call voice switching.',
    architectureNote:
      'Bidirectional WebSocket bridge server/websocket/liveBridge.ts (/api/live) using gemini-4-live (v1beta).',
  },
  {
    id: 'tool-foundation',
    name: 'Tool execution service & auth hardening',
    phase: 'Phase 2',
    status: 'ready',
    summary:
      'Typed tool registry with confirmation gates and read-only diagnostics ready for server-verified tokens and live voice function calling.',
    architectureNote:
      'server/services/toolService.ts (/api/tools) and authService.ts Bearer token contract ready for JWKS/Admin verification.',
  },
  {
    id: 'personal-tasks',
    name: 'Personal task management',
    phase: 'Phase 3',
    status: 'planned',
    summary:
      'Capture reminders, daily checklists, and recurring routines directly from text or voice conversation.',
    architectureNote: 'Extends /tasks/{taskId} collection following the same owner-gated blueprint.',
  },
  {
    id: 'internet-research',
    name: 'Internet research & citations',
    phase: 'Phase 4',
    status: 'planned',
    summary:
      'Ground answers in live web sources with inline citations for up-to-date questions.',
    architectureNote: 'Reserved for server-side Google Search grounding tools in Interactions API.',
  },
  {
    id: 'computer-automation',
    name: 'Computer automation hooks',
    phase: 'Phase 4',
    status: 'planned',
    summary:
      'Permission-based tool execution for calendars, files, and everyday workflow automations.',
    architectureNote: 'Designed around explicit user confirmation gates in toolService.ts.',
  },
];
