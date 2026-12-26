import { Modality, type GoogleGenAI, type LiveServerMessage } from '@google/genai';
import { GEMINI_MODELS, SERVER_CONFIG } from '../config/env.ts';
import type { AssistantTone } from './aiService.ts';
import { getGeminiAudioClient } from './geminiClient.ts';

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

const VOICE_STYLE_BY_TONE: Record<AssistantTone, string> = {
  friendly: 'Warm, natural, friendly, and clear personal assistant speaking conversationally.',
  concise: 'Clear, upbeat, natural, and crisp personal assistant with gentle warmth.',
  thoughtful:
    'Calm, reassuring, articulate, and warm personal assistant speaking at an unhurried pace.',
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

let ttsCooldownUntilMs = 0;

export function cleanTextForSpeech(markdown: string, maxChars = 2200): string {
  const text = markdown
    .replace(/```[\s\S]*?```/g, ' I have included a code snippet on screen. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/\|/g, ' ')
    .replace(/---+/g, ' ')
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
  header.writeUInt16LE(1, 20);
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
    }, SERVER_CONFIG.tts.livePreviewTimeoutMs);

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
        model: GEMINI_MODELS.live,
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
        model: GEMINI_MODELS.tts,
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
          }, SERVER_CONFIG.tts.timeoutMs);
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
          ? Number(
              (err as { status?: unknown; statusCode?: unknown }).status ??
                (err as { statusCode?: unknown }).statusCode ??
                0
            )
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
      ttsCooldownUntilMs = Date.now() + SERVER_CONFIG.tts.cooldownAfter429Ms;
      console.warn(
        `[NOVA VoiceService] TTS unavailable (${statusHint}); switching to ${GEMINI_MODELS.live} with voice=${voice}`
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
    model: GEMINI_MODELS.transcribe,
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
