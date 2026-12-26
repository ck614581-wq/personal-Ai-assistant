import { GoogleGenAI, Modality, type LiveServerMessage } from '@google/genai';
import {
  containsSensitiveSecret,
  isNearDuplicate,
  MEMORY_CATEGORIES,
  shouldSkipAutoMemoryExtraction,
  type ActiveMemoryInput,
  type MemoryCategory,
  type MemoryReconcileAction,
} from './memoryEngine.ts';

const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_TTS_MODEL = 'gemini-3.8-flash-lite-tts';
const GEMINI_LIVE_MODEL = 'gemini-4-live';
const GEMINI_TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';

// Exactly 4 genuinely distinct Gemini voices mapped to NOVA's voice characters:
// Alex -> Puck | David -> Charon | Sophia -> Kore | Emma -> Zephyr
export const NOVA_VOICES = ['Puck', 'Charon', 'Kore', 'Zephyr'] as const;
export type NovaVoiceName = (typeof NOVA_VOICES)[number];

export const VOICE_CHARACTER_META: Record<
  NovaVoiceName,
  { name: string; gender: 'male' | 'female'; style: string }
> = {
  Puck: {
    name: 'Alex',
    gender: 'male',
    style: 'Natural, friendly, relaxed, conversational male voice.',
  },
  Charon: {
    name: 'David',
    gender: 'male',
    style: 'Deep, mature, calm, steady, and professional male voice.',
  },
  Kore: {
    name: 'Sophia',
    gender: 'female',
    style: 'Warm, soft, natural, kind, and friendly female voice.',
  },
  Zephyr: {
    name: 'Emma',
    gender: 'female',
    style: 'Energetic, bright, expressive, and confident female voice.',
  },
};

let cachedClient: GoogleGenAI | null = null;
let cachedAudioClient: GoogleGenAI | null = null;
let ttsCooldownUntilMs = 0;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Please check your key in the Settings > Secrets panel.'
    );
    (err as Error & { statusCode?: number }).statusCode = 500;
    throw err;
  }

  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

// Audio transcription and TTS require apiVersion: "v1beta".
function getGeminiAudioClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Please check your key in the Settings > Secrets panel.'
    );
    (err as Error & { statusCode?: number }).statusCode = 500;
    throw err;
  }

  if (!cachedAudioClient) {
    cachedAudioClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAudioClient;
}

export type AssistantTone = 'friendly' | 'concise' | 'thoughtful';

export type MemoryItemInput = ActiveMemoryInput;

export interface ChatTurnInput {
  role: 'user' | 'model';
  content: string;
}

const TONE_GUIDANCE: Record<AssistantTone, string> = {
  friendly:
    'Warm, natural, encouraging, and conversational. Speak like a sharp, genuinely helpful personal confidant—clear without being stiff or overly robotic.',
  concise:
    'Direct, crisp, and high-signal. Give the clearest possible answer right away with minimal filler while staying polite and approachable.',
  thoughtful:
    'Calm, structured, and analytical. Explore nuance, weigh trade-offs thoughtfully, and organize complex ideas cleanly.',
};

export function buildNovaSystemInstruction(params: {
  userName?: string;
  tone?: AssistantTone;
  memories?: MemoryItemInput[];
  isRecallQuery?: boolean;
}): string {
  const name = params.userName?.trim() || 'there';
  const tone = params.tone && TONE_GUIDANCE[params.tone] ? params.tone : 'friendly';
  const memories = (params.memories ?? []).filter(
    (m) => m && typeof m.content === 'string' && m.content.trim().length > 0 && !containsSensitiveSecret(m.content)
  );

  let memoryBlock = '';
  if (params.isRecallQuery) {
    if (memories.length > 0) {
      memoryBlock = `\n\nActive long-term personal memories currently saved for this user (the user is asking what you remember about them — summarize ONLY these exact active items clearly and warmly, grouped by category, and never claim to remember anything not listed here):\n${memories
        .map((m) => `- [${m.category}] ${m.content}`)
        .join('\n')}`;
    } else {
      memoryBlock = `\n\nActive long-term personal memories currently saved for this user: NONE.\nThe user is asking what you remember about them. Honestly and warmly explain that you don't have any saved personal memories for them yet (or that memory may be paused/deleted), and invite them to share facts, preferences, goals, or projects or add them in the Memory Dashboard. Never fabricate memories.`;
    }
  } else if (memories.length > 0) {
    memoryBlock = `\n\nRelevant active long-term memories saved for this user (use naturally when helpful, never recite awkwardly, and never claim to remember anything not listed below — deleted memories are permanently removed):\n${memories
      .map((m) => `- [${m.category}] ${m.content}`)
      .join('\n')}`;
  } else {
    memoryBlock = `\n\nNo active long-term memories are currently available for this reply. Do not claim to remember past facts or deleted items that are not in this conversation.`;
  }

  return `You are NOVA AI, a private, intelligent personal assistant built for ${name}.

Personality & Tone:
${TONE_GUIDANCE[tone]}

Communication Guidelines:
- Format longer answers cleanly using readable Markdown (short paragraphs, bullet lists, clear headings, and fenced code blocks with language tags when sharing code).
- Remember context seamlessly across the conversation.
- Be honest about your current capabilities: you support natural text conversation, real-time full-duplex live voice calls, natural spoken audio replies, voice transcription, and persistent private long-term memory stored in the user's account. Task automation, live web research, and computer control are planned future modules—never pretend you executed an external action you did not perform.
- Security rule: never repeat, store, or ask the user for passwords, API keys, tokens, or sensitive credentials.
- Keep responses focused, human, and free of corporate boilerplate.${memoryBlock}`;
}

export function formatGeminiErrorMessage(err: unknown): { status: number; message: string } {
  const statusHint =
    typeof err === 'object' && err !== null
      ? Number((err as { status?: unknown; statusCode?: unknown }).status ?? (err as { statusCode?: unknown }).statusCode ?? 0)
      : 0;
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (
    statusHint === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('too_many_requests') ||
    lower.includes('rate limit') ||
    lower.includes('quota')
  ) {
    return {
      status: 429,
      message:
        'Gemini rate limit reached for this API key right now. Please wait a moment and try again, or select a billing-enabled key in Settings > Secrets.',
    };
  }
  if (
    statusHint === 403 ||
    lower.includes('permission_denied')
  ) {
    return {
      status: 403,
      message:
        'Access to Gemini was denied. Please check your API key permissions in Settings > Secrets.',
    };
  }
  if (
    lower.includes('api_key_invalid') ||
    lower.includes('invalid api key') ||
    (statusHint === 400 && lower.includes('key'))
  ) {
    return {
      status: 400,
      message:
        'The Gemini API key appears invalid. Please verify your GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (lower.includes('not configured')) {
    return { status: 500, message: raw };
  }
  return {
    status: statusHint >= 400 && statusHint < 600 ? statusHint : 502,
    message: 'NOVA ran into a temporary connection issue while reaching Gemini. Please try again.',
  };
}

export async function streamNovaReply(params: {
  messages: ChatTurnInput[];
  systemInstruction: string;
  onDelta: (text: string) => void;
  signal?: AbortSignal;
}): Promise<string> {
  const ai = getGeminiClient();

  const inputSteps = params.messages.map((msg) => ({
    type: msg.role === 'user' ? ('user_input' as const) : ('model_output' as const),
    content: [{ type: 'text' as const, text: msg.content }],
  }));

  const stream = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: inputSteps,
    system_instruction: params.systemInstruction,
    stream: true,
    store: false,
  });

  let fullText = '';
  for await (const event of stream) {
    if (params.signal?.aborted) {
      break;
    }
    if (
      event.event_type === 'step.delta' &&
      event.delta &&
      event.delta.type === 'text' &&
      event.delta.text
    ) {
      fullText += event.delta.text;
      params.onDelta(event.delta.text);
    }
  }

  return fullText;
}

export async function generateConversationTitle(firstMessage: string): Promise<string> {
  const ai = getGeminiClient();
  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: `Create a crisp, natural 3 to 5 word title for a conversation that starts with this message. Return ONLY the title text without quotes, punctuation at the end, or extra explanation:\n\n${firstMessage.slice(0, 600)}`,
    generation_config: { thinking_level: 'minimal' },
    store: false,
  });

  const cleaned = (interaction.output_text ?? '')
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 70);

  return cleaned || firstMessage.slice(0, 48).trim() || 'New conversation';
}

export interface SuggestedMemory {
  category: MemoryCategory;
  content: string;
}

export async function reconcileMemoriesFromTurn(params: {
  userMessage: string;
  assistantReply?: string;
  existingMemories: { id: string; category: string; content: string; pinned?: boolean }[];
}): Promise<{ actions: MemoryReconcileAction[]; skippedReason?: string }> {
  const userMsg = params.userMessage.trim();
  if (containsSensitiveSecret(userMsg)) {
    return { actions: [], skippedReason: 'sensitive_content_blocked' };
  }
  if (shouldSkipAutoMemoryExtraction(userMsg)) {
    return { actions: [], skippedReason: 'not_durable' };
  }

  const ai = getGeminiClient();
  const validExistingIds = new Map<string, { id: string; category: string; content: string }>();
  for (const m of params.existingMemories.slice(0, 80)) {
    if (m.id && m.content?.trim()) {
      validExistingIds.set(m.id, { id: m.id, category: m.category, content: m.content.trim() });
    }
  }

  const existingBlock =
    validExistingIds.size > 0
      ? `\nCurrently active saved memories (use the exact id ONLY when updating an outdated memory or when the user explicitly asks to forget one):\n${Array.from(
          validExistingIds.values()
        )
          .map((m) => `- id="${m.id}" [${m.category}] ${m.content}`)
          .join('\n')}`
      : '\nCurrently active saved memories: NONE.';

  const prompt = `You are the private long-term memory curator for NOVA AI, a personal assistant.
Analyze the user's latest message and decide which durable personal memory actions (0 to 3 total) should be applied to keep the user's memory accurate across future sessions.

Categories:
- "fact": lasting personal facts (name, profession, city/timezone, family, dietary needs, pets, skills)
- "preference": lasting likes/dislikes, communication style, formatting, tools, favorite media/food
- "goal": personal or professional goals, milestones, learning targets, fitness targets
- "project": ongoing work, side projects, apps, books, events, or creative builds
- "routine": recurring habits, schedules, work hours, regular workouts

Rules (STRICT):
1. CREATE only genuinely durable, useful information that matters days or months later.
2. UPDATE (using exact targetId from the list below) whenever the user's message corrects, supersedes, or updates an outdated existing memory (e.g., moved to a new city, switched jobs, changed preferred format, updated project status, finished or changed a goal). Do NOT create a duplicate alongside an outdated version.
3. DELETE (using exact targetId) ONLY if the user explicitly asks NOVA to forget/remove a saved memory.
4. IGNORE temporary/one-off requests, greetings, generic questions, weather/time queries, hypotheticals, or irrelevant small talk. Return {"actions": []} when nothing durable changed.
5. PRIVACY & SECURITY: NEVER extract passwords, passcodes, PINs, API keys, tokens, secret keys, credit card numbers, SSNs, bank details, medical record numbers, or recovery phrases.
6. Write each memory concisely in neutral third-person statement form without "The user" (e.g., "Lives in Austin, Texas", "Prefers concise bullet summaries", "Building a mobile recipe app called Hearth"). Keep each under 160 characters.
${existingBlock}

Latest user message:
${userMsg.slice(0, 1800)}`;

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: prompt,
    generation_config: { thinking_level: 'minimal' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          actions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                action: {
                  type: 'string',
                  enum: ['create', 'update', 'delete'],
                },
                targetId: {
                  type: 'string',
                  description: 'Exact existing memory id when action is update or delete.',
                },
                category: {
                  type: 'string',
                  enum: ['preference', 'fact', 'goal', 'project', 'routine'],
                },
                content: {
                  type: 'string',
                  description: 'Concise updated or new durable memory under 160 characters.',
                },
                reason: {
                  type: 'string',
                  description: 'Very brief plain-English reason for this memory change.',
                },
              },
              required: ['action'],
            },
          },
        },
        required: ['actions'],
      },
    },
  });

  const raw = interaction.output_text?.trim() || '{"actions":[]}';
  const parsed = JSON.parse(raw) as { actions?: MemoryReconcileAction[] };
  if (!Array.isArray(parsed.actions)) {
    return { actions: [] };
  }

  const existingContents = Array.from(validExistingIds.values()).map((m) => m.content);
  const safeActions: MemoryReconcileAction[] = [];

  for (const act of parsed.actions) {
    if (safeActions.length >= 3) break;
    if (!act || !['create', 'update', 'delete'].includes(act.action)) continue;

    if (act.action === 'delete') {
      if (act.targetId && validExistingIds.has(act.targetId)) {
        safeActions.push({
          action: 'delete',
          targetId: act.targetId,
          reason: typeof act.reason === 'string' ? act.reason.trim().slice(0, 120) : undefined,
        });
      }
      continue;
    }

    const cleanContent = typeof act.content === 'string' ? act.content.replace(/\s+/g, ' ').trim().slice(0, 240) : '';
    if (cleanContent.length < 4) continue;
    if (containsSensitiveSecret(cleanContent)) continue;

    const category: MemoryCategory =
      act.category && MEMORY_CATEGORIES.includes(act.category) ? act.category : 'fact';

    if (act.action === 'update') {
      if (!act.targetId || !validExistingIds.has(act.targetId)) {
        // Fallback: if no valid targetId, skip unsafe update rather than corrupting data
        continue;
      }
      const prev = validExistingIds.get(act.targetId)!;
      if (isNearDuplicate(prev.content, cleanContent) && prev.category === category) {
        continue;
      }
      safeActions.push({
        action: 'update',
        targetId: act.targetId,
        category,
        content: cleanContent,
        reason: typeof act.reason === 'string' ? act.reason.trim().slice(0, 120) : undefined,
      });
    } else if (act.action === 'create') {
      const dup = existingContents.some((existing) => isNearDuplicate(existing, cleanContent));
      if (dup) continue;
      existingContents.push(cleanContent);
      safeActions.push({
        action: 'create',
        category,
        content: cleanContent,
        reason: typeof act.reason === 'string' ? act.reason.trim().slice(0, 120) : undefined,
      });
    }
  }

  return { actions: safeActions };
}

export async function extractMemorySuggestions(params: {
  userMessage: string;
  existingMemories: string[];
}): Promise<SuggestedMemory[]> {
  const result = await reconcileMemoriesFromTurn({
    userMessage: params.userMessage,
    existingMemories: params.existingMemories.map((content, idx) => ({
      id: `legacy_${idx}`,
      category: 'fact',
      content,
    })),
  });
  return result.actions
    .filter((a) => a.action === 'create' && a.content && a.category)
    .map((a) => ({
      category: a.category!,
      content: a.content!,
    }));
}

const VOICE_STYLE_BY_TONE: Record<AssistantTone, string> = {
  friendly: 'Warm, natural, friendly, and clear personal assistant speaking conversationally.',
  concise: 'Clear, upbeat, natural, and crisp personal assistant with gentle warmth.',
  thoughtful: 'Calm, reassuring, articulate, and warm personal assistant speaking at an unhurried pace.',
};

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/wav',
  'audio/mp3',
  'audio/mpeg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/ogg',
  'audio/aac',
]);

export function cleanTextForSpeech(markdown: string, maxChars = 2200): string {
  let text = markdown
    // Replace fenced code blocks with a natural spoken cue
    .replace(/```[\s\S]*?```/g, ' I have included a code snippet on screen. ')
    // Inline code backticks
    .replace(/`([^`]+)`/g, '$1')
    // Images
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    // Markdown links -> link label
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    // Raw URLs
    .replace(/https?:\/\/\S+/g, '')
    // Headings & blockquote markers
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    // List bullets
    .replace(/^\s*[-*+]\s+/gm, '')
    // Markdown emphasis & strikethrough
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    // Table pipes
    .replace(/\|/g, ' ')
    .replace(/---+/g, ' ')
    // Collapse whitespace
    .replace(/\s+/g, ' ')
    .trim();

  if (text.length <= maxChars) {
    return text;
  }

  const sliced = text.slice(0, maxChars);
  const lastPeriod = Math.max(
    sliced.lastIndexOf('. '),
    sliced.lastIndexOf('! '),
    sliced.lastIndexOf('? ')
  );
  return lastPeriod > 180 ? sliced.slice(0, lastPeriod + 1).trim() : sliced.trim();
}

function createWavFromPcm24k(pcmBuffer: Buffer, sampleRate = 24000): Buffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmBuffer.length, 40);
  return Buffer.concat([header, pcmBuffer]);
}

async function synthesizeViaGeminiLive(params: {
  text: string;
  voice: NovaVoiceName;
  style: string;
}): Promise<{ wavBuffer: Buffer; mimeType: string }> {
  const liveAi = getGeminiAudioClient();
  const chunks: Buffer[] = [];
  let finished = false;
  let sessionRef: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;

  const wavBuffer = await new Promise<Buffer>((resolve, reject) => {
    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      try {
        sessionRef?.close();
      } catch {
        // Ignore
      }
      if (chunks.length > 0) {
        resolve(createWavFromPcm24k(Buffer.concat(chunks), 24000));
      } else {
        reject(new Error('Gemini Live voice preview timed out before returning audio.'));
      }
    }, 18000);

    const finalize = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try {
        sessionRef?.close();
      } catch {
        // Ignore
      }
      if (chunks.length === 0) {
        reject(new Error('Gemini did not return voice audio. Please try again.'));
        return;
      }
      resolve(createWavFromPcm24k(Buffer.concat(chunks), 24000));
    };

    liveAi.live
      .connect({
        model: GEMINI_LIVE_MODEL,
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: params.voice } },
          },
          systemInstruction: `You are a high-fidelity voice narrator (${params.style}). Read the exact text provided by the user aloud verbatim, once, with natural pacing and expression. Do NOT add any extra greetings, questions, or commentary.`,
        },
        callbacks: {
          onmessage: (msg: LiveServerMessage) => {
            const parts = msg.serverContent?.modelTurn?.parts ?? [];
            for (const part of parts) {
              if (part.inlineData?.data) {
                chunks.push(Buffer.from(part.inlineData.data, 'base64'));
              }
            }
            if (msg.serverContent?.turnComplete) {
              finalize();
            }
          },
          onerror: (err: unknown) => {
            if (!finished) {
              finished = true;
              clearTimeout(timer);
              reject(err instanceof Error ? err : new Error('Voice synthesis failed.'));
            }
          },
          onclose: () => {
            if (!finished && chunks.length > 0) {
              finalize();
            }
          },
        },
      })
      .then((session) => {
        sessionRef = session;
        if (finished) {
          try {
            session.close();
          } catch {
            // Ignore
          }
          return;
        }
        session.sendRealtimeInput({
          text: `Read this verbatim once:\n${params.text}`,
        });
      })
      .catch((err) => {
        if (!finished) {
          finished = true;
          clearTimeout(timer);
          reject(err);
        }
      });
  });

  return { wavBuffer, mimeType: 'audio/wav' };
}

export async function synthesizeNovaSpeech(params: {
  text: string;
  tone?: AssistantTone;
  voice?: NovaVoiceName;
}): Promise<{ wavBuffer: Buffer; mimeType: string; engine?: 'tts' | 'live' }> {
  const spokenText = cleanTextForSpeech(params.text);
  if (!spokenText) {
    const err = new Error('There is no readable text to speak for this message.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const audioAi = getGeminiAudioClient();
  const voice: NovaVoiceName =
    params.voice && NOVA_VOICES.includes(params.voice) ? params.voice : 'Kore';
  const charMeta = VOICE_CHARACTER_META[voice];
  const toneStyle = VOICE_STYLE_BY_TONE[params.tone ?? 'friendly'] ?? VOICE_STYLE_BY_TONE.friendly;
  const combinedStyle = `${charMeta.style} ${toneStyle}`;

  if (Date.now() >= ttsCooldownUntilMs) {
    try {
      const ttsCall = audioAi.interactions.create({
        model: GEMINI_TTS_MODEL,
        input: [
          {
            type: 'text',
            text: spokenText,
            annotations: [
              {
                type: 'speech_metadata',
                style: combinedStyle,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'en-US',
              voice,
            },
          ],
        },
        store: false,
      });

      const interaction = await Promise.race([
        ttsCall,
        new Promise<never>((_, reject) => {
          const t = setTimeout(() => {
            const err = new Error('TTS request timed out or rate-limited.');
            (err as Error & { statusCode?: number }).statusCode = 429;
            reject(err);
          }, 6000);
          ttsCall.finally(() => clearTimeout(t)).catch(() => {});
        }),
      ]);

      const audio = interaction.output_audio;
      if (audio?.data) {
        return {
          wavBuffer: Buffer.from(audio.data, 'base64'),
          mimeType: audio.mime_type || 'audio/wav',
          engine: 'tts',
        };
      }
    } catch (err) {
      const statusHint =
        typeof err === 'object' && err !== null
          ? Number((err as { status?: unknown; statusCode?: unknown }).status ?? (err as { statusCode?: unknown }).statusCode ?? 0)
          : 0;
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      const isQuotaOrUnavailable =
        statusHint === 429 ||
        statusHint === 503 ||
        msg.includes('rate limit') ||
        msg.includes('quota') ||
        msg.includes('too_many_requests') ||
        msg.includes('timed out');
      if (!isQuotaOrUnavailable) {
        throw err;
      }
      // Avoid waiting on repeated SDK 429 retries for the next 15 minutes
      ttsCooldownUntilMs = Date.now() + 15 * 60 * 1000;
      console.warn(
        `[NOVA /api/voice/speak] TTS unavailable (${statusHint}); switching to gemini-4-live with voice=${voice}`
      );
    }
  }

  // Real Gemini Live native audio fallback using the exact same prebuilt voice
  const liveAudio = await synthesizeViaGeminiLive({
    text: spokenText,
    voice,
    style: combinedStyle,
  });
  return { ...liveAudio, engine: 'live' };
}

export async function transcribeUserSpeech(params: {
  audioBase64: string;
  mimeType: string;
}): Promise<string> {
  const baseMime = params.mimeType.split(';')[0].trim().toLowerCase();
  const normalizedMime = ALLOWED_AUDIO_MIMES.has(baseMime) ? baseMime : 'audio/webm';

  const audioAi = getGeminiAudioClient();
  const interaction = await audioAi.interactions.create({
    model: GEMINI_TRANSCRIBE_MODEL,
    input: [
      {
        type: 'audio',
        data: params.audioBase64,
        mime_type: normalizedMime,
      },
      {
        type: 'text',
        text: 'Transcribe the spoken words accurately. Return only the transcript text with natural punctuation and no extra commentary.',
      },
    ],
    store: false,
  });

  return (interaction.output_text ?? '').trim();
}

