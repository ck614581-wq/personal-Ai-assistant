import type { Server as HttpServer } from 'http';
import { GoogleGenAI, Modality, type LiveServerMessage } from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import {
  buildNovaSystemInstruction,
  formatGeminiErrorMessage,
  NOVA_VOICES,
  VOICE_CHARACTER_META,
  type AssistantTone,
  type ChatTurnInput,
  type MemoryItemInput,
  type NovaVoiceName,
} from './gemini.ts';
import { retrieveRelevantMemories } from './memoryEngine.ts';

const GEMINI_LIVE_MODEL = 'gemini-4-live';

let cachedLiveClient: GoogleGenAI | null = null;

// Live API (BidiGenerateContent) requires apiVersion: "v1beta".
function getLiveClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Please check your key in the Settings > Secrets panel.'
    );
    (err as Error & { statusCode?: number }).statusCode = 500;
    throw err;
  }

  if (!cachedLiveClient) {
    cachedLiveClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedLiveClient;
}

interface ClientStartPayload {
  type: 'start';
  voice?: string;
  tone?: AssistantTone;
  userName?: string;
  memories?: MemoryItemInput[];
  recentHistory?: ChatTurnInput[];
}

interface ClientAudioPayload {
  type: 'audio';
  data: string;
}

interface ClientTextPayload {
  type: 'text';
  text: string;
}

interface ClientContextUpdatePayload {
  type: 'update_context';
  tone?: AssistantTone;
  userName?: string;
  memories?: MemoryItemInput[];
}

interface ClientSwitchVoicePayload {
  type: 'switch_voice';
  voice: string;
  tone?: AssistantTone;
  userName?: string;
  memories?: MemoryItemInput[];
  recentHistory?: ChatTurnInput[];
}

interface ClientStopPayload {
  type: 'stop';
}

type ClientLiveMessage =
  | ClientStartPayload
  | ClientAudioPayload
  | ClientTextPayload
  | ClientContextUpdatePayload
  | ClientSwitchVoicePayload
  | ClientStopPayload;

function buildLiveSystemInstruction(params: {
  voiceName?: NovaVoiceName;
  userName?: string;
  tone?: AssistantTone;
  memories?: MemoryItemInput[];
  recentHistory?: ChatTurnInput[];
}): string {
  const latestQuery = (params.recentHistory ?? [])
    .slice()
    .reverse()
    .find((m) => m.role === 'user')?.content ?? '';
  // Pass all active memories when live call starts so recall questions work naturally during voice calls too
  const { selected } = retrieveRelevantMemories(params.memories ?? [], latestQuery || 'what do you remember', 60);

  const base = buildNovaSystemInstruction({
    userName: params.userName,
    tone: params.tone,
    memories: selected,
    isRecallQuery: false,
  });

  const charMeta = params.voiceName ? VOICE_CHARACTER_META[params.voiceName] : undefined;
  const personaLine = charMeta
    ? `\n- Active voice character: ${charMeta.name} (${charMeta.style}). Stay naturally aligned with this warm vocal demeanor while remaining NOVA AI.`
    : '';

  const historySnippet = (params.recentHistory ?? [])
    .slice(-12)
    .filter((m) => m && typeof m.content === 'string' && m.content.trim().length > 0)
    .map((m) => `${m.role === 'user' ? 'User' : 'NOVA'}: ${m.content.trim().slice(0, 400)}`)
    .join('\n');

  const historyBlock = historySnippet
    ? `\n\nRecent conversation context (continue naturally without repeating it verbatim):\n${historySnippet}`
    : '';

  return `${base}

Live Voice Conversation Style:
- You are on a real-time spoken voice call with the user. Speak naturally, warmly, and concisely—like a smart friend on the phone, never like reading an essay or markdown document.
- Do not speak markdown characters, URLs, asterisks, bullet symbols, or code syntax aloud.
- Keep typical spoken replies to 1 to 4 natural sentences unless the user asks for more detail.
- Stop gracefully if interrupted and respond naturally to what the user says next.${personaLine}${historyBlock}`;
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function attachLiveWebSocketBridge(httpServer: HttpServer): void {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const host = request.headers.host || 'localhost';
      const url = new URL(request.url || '/', `http://${host}`);
      if (url.pathname !== '/api/live') {
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (clientWs: WebSocket) => {
    let liveSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let sessionReady = false;
    let closedByClient = false;
    let connecting = false;

    let activeVoiceName: NovaVoiceName = 'Kore';
    let sessionGeneration = 0;

    const closeLiveSession = () => {
      sessionReady = false;
      const session = liveSession;
      liveSession = null;
      if (session) {
        try {
          session.close();
        } catch {
          // Ignore close race
        }
      }
    };

    const startGeminiLive = async (
      payload: ClientStartPayload | ClientSwitchVoicePayload,
      isVoiceSwitch = false
    ) => {
      const myGen = ++sessionGeneration;
      connecting = true;
      closeLiveSession();

      try {
        const liveAi = getLiveClient();
        const voiceName: NovaVoiceName =
          payload.voice && (NOVA_VOICES as readonly string[]).includes(payload.voice)
            ? (payload.voice as NovaVoiceName)
            : 'Kore';
        activeVoiceName = voiceName;

        const systemInstruction = buildLiveSystemInstruction({
          voiceName,
          userName: payload.userName,
          tone: payload.tone,
          memories: payload.memories,
          recentHistory: payload.recentHistory,
        });

        const session = await liveAi.live.connect({
          model: GEMINI_LIVE_MODEL,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName } },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction,
          },
          callbacks: {
            onopen: () => {
              // Wait until liveAi.live.connect resolves and liveSession is assigned
              // before notifying the client with ready / voice_switched.
            },
            onmessage: (message: LiveServerMessage) => {
              if (myGen !== sessionGeneration) return;
              const content = message.serverContent;
              if (!content) return;

              // User speech transcription (live)
              if (content.inputTranscription?.text) {
                sendJson(clientWs, {
                  type: 'input_transcript',
                  text: content.inputTranscription.text,
                });
              }

              // Assistant spoken transcription (live)
              if (content.outputTranscription?.text) {
                sendJson(clientWs, {
                  type: 'output_transcript',
                  text: content.outputTranscription.text,
                });
              }

              // Native 24kHz PCM audio chunks
              const parts = content.modelTurn?.parts ?? [];
              for (const part of parts) {
                if (part.inlineData?.data) {
                  sendJson(clientWs, {
                    type: 'audio',
                    data: part.inlineData.data,
                  });
                }
              }

              // Barge-in / interruption detected by Gemini Live VAD
              if (content.interrupted) {
                sendJson(clientWs, { type: 'interrupted' });
              }

              if (content.interactionStatus) {
                sendJson(clientWs, {
                  type: 'interaction_status',
                  status: content.interactionStatus,
                });
              }

              if (content.turnComplete) {
                sendJson(clientWs, { type: 'turn_complete' });
              }
            },
            onerror: (err: unknown) => {
              if (myGen !== sessionGeneration) return;
              const formatted = formatGeminiErrorMessage(err);
              console.error(`[NOVA /api/live] upstream error status=${formatted.status}`);
              sendJson(clientWs, {
                type: 'error',
                message: formatted.message,
                fatal: false,
              });
            },
            onclose: (ev: { code?: number; reason?: string } | undefined) => {
              // Ignore close events caused intentionally by a mid-call voice switch
              if (myGen !== sessionGeneration) return;
              sessionReady = false;
              liveSession = null;
              if (!closedByClient) {
                sendJson(clientWs, {
                  type: 'closed',
                  code: ev?.code ?? 1000,
                  reason: ev?.reason || 'Live session ended.',
                });
              }
            },
          },
        });

        // Client may have disconnected or switched voice again while awaiting connection
        if (closedByClient || clientWs.readyState !== WebSocket.OPEN || myGen !== sessionGeneration) {
          try {
            session.close();
          } catch {
            // Ignore
          }
          return;
        }

        liveSession = session;
        sessionReady = true;
        sendJson(clientWs, {
          type: isVoiceSwitch ? 'voice_switched' : 'ready',
          voice: voiceName,
        });
      } catch (err) {
        if (myGen !== sessionGeneration) return;
        const formatted = formatGeminiErrorMessage(err);
        console.error(`[NOVA /api/live] connect failed status=${formatted.status} ${formatted.message}`);
        sendJson(clientWs, {
          type: 'error',
          message: formatted.message,
          fatal: true,
        });
      } finally {
        if (myGen === sessionGeneration) {
          connecting = false;
        }
      }
    };

    clientWs.on('message', (rawData) => {
      let msg: ClientLiveMessage;
      try {
        msg = JSON.parse(rawData.toString()) as ClientLiveMessage;
      } catch {
        return;
      }

      if (msg.type === 'start') {
        void startGeminiLive(msg, false);
      } else if (msg.type === 'switch_voice') {
        void startGeminiLive(msg, true);
      } else if (msg.type === 'audio' && typeof msg.data === 'string' && sessionReady && liveSession) {
        try {
          liveSession.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } catch {
          // Ignore send race if closing
        }
      } else if (msg.type === 'text' && typeof msg.text === 'string' && sessionReady && liveSession) {
        const clean = msg.text.trim().slice(0, 4000);
        if (clean) {
          try {
            liveSession.sendRealtimeInput({ text: clean });
          } catch {
            // Ignore
          }
        }
      } else if (msg.type === 'update_context' && sessionReady && liveSession) {
        try {
          liveSession.sendContextUpdate({
            systemInstruction: buildLiveSystemInstruction({
              voiceName: activeVoiceName,
              userName: msg.userName,
              tone: msg.tone,
              memories: msg.memories,
            }),
          });
        } catch {
          // Ignore unsupported mid-session update race
        }
      } else if (msg.type === 'stop') {
        closedByClient = true;
        sessionGeneration += 1;
        closeLiveSession();
        if (clientWs.readyState === WebSocket.OPEN) {
          clientWs.close(1000, 'Client ended conversation');
        }
      }
    });

    clientWs.on('close', () => {
      closedByClient = true;
      closeLiveSession();
    });

    clientWs.on('error', () => {
      closedByClient = true;
      closeLiveSession();
    });
  });
}
