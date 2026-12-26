/**
 * Extensible architecture registry for NOVA AI capabilities and expansion phases.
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
    id: 'gemini-text',
    name: 'Multi-turn Gemini conversation',
    phase: 'Phase 1',
    status: 'active',
    summary:
      'Natural streaming conversations routed safely through the server-side Google Gen AI SDK.',
    architectureNote:
      'Express SSE route /api/chat/stream using gemini-3.5-flash-lite with stateless replay.',
  },
  {
    id: 'memory-vault',
    name: 'Persistent long-term personal memory',
    phase: 'Phase 1',
    status: 'active',
    summary:
      'Automatically captures facts, preferences, goals, projects, and routines across sessions, updates outdated items, blocks secrets, and retrieves relevant context before replying.',
    architectureNote:
      'Firestore /memories with owner-only rules, /api/memory/reconcile curation, and relevance-ranked retrieval.',
  },
  {
    id: 'voice-input',
    name: 'Natural voice input & transcription',
    phase: 'Phase 2',
    status: 'active',
    summary:
      'Speak naturally straight from the chat composer or voice mode with live waveform feedback and accurate transcription.',
    architectureNote:
      'MediaRecorder audio capture sent to server-side /api/voice/transcribe (gemini-3.5-transcribe).',
  },
  {
    id: 'spoken-tts',
    name: 'Spoken AI responses',
    phase: 'Phase 2',
    status: 'active',
    summary:
      'Hear NOVA reply in a warm, natural voice with Play, Pause, Stop controls, voice selection, and optional auto-speak.',
    architectureNote:
      'Server-side /api/voice/speak using gemini-3.8-flash-lite-tts returning 24kHz WAV audio.',
  },
  {
    id: 'voice-live',
    name: 'Full-duplex Gemini Live streaming',
    phase: 'Phase 2',
    status: 'active',
    summary:
      'Continuous hands-free voice conversations with real-time streaming, automatic turn detection, native audio output, and instant interruption.',
    architectureNote:
      'Bidirectional WebSocket bridge /api/live using gemini-4-live (v1beta) streaming 16kHz PCM mic input and gapless 24kHz PCM playback.',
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
    architectureNote: 'Designed around explicit user confirmation gates and typed function calls.',
  },
];
