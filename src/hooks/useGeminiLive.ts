import { useCallback, useEffect, useRef, useState } from 'react';
import type { AssistantTone } from '../types/nova';
import type { NovaVoiceName } from './useVoicePlayer';

export type LiveConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'error';

export interface LiveTranscriptEntry {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestampMs: number;
  interrupted?: boolean;
}

interface StartLiveParams {
  voice: NovaVoiceName;
  tone: AssistantTone;
  userName?: string;
  memories?: { id?: string; category: string; content: string; pinned?: boolean; updatedAtMs?: number }[];
  recentHistory?: { role: 'user' | 'model'; content: string }[];
}

interface UseGeminiLiveOptions {
  onTurnComplete?: (turn: { userText: string; assistantText: string }) => void | Promise<void>;
}

const TARGET_INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;

function downsampleToInt16Pcm(input: Float32Array, inputRate: number): Int16Array {
  if (inputRate === TARGET_INPUT_SAMPLE_RATE) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i += 1) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = inputRate / TARGET_INPUT_SAMPLE_RATE;
  const newLength = Math.floor(input.length / ratio);
  const out = new Int16Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < newLength) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < input.length; i += 1) {
      accum += input[i];
      count += 1;
    }
    const sample = count > 0 ? accum / count : 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[offsetResult] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }
  return out;
}

function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToFloat32Pcm(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i += 1) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

function makeEntryId(): string {
  return `live_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function useGeminiLive(options?: UseGeminiLiveOptions) {
  const [state, setState] = useState<LiveConnectionState>('disconnected');
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [entries, setEntries] = useState<LiveTranscriptEntry[]>([]);
  const [draftUserText, setDraftUserText] = useState('');
  const [draftAssistantText, setDraftAssistantText] = useState('');
  const [inputLevel, setInputLevel] = useState(0);
  const [outputLevel, setOutputLevel] = useState(0);
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [reconnecting, setReconnecting] = useState(false);
  const [switchingVoice, setSwitchingVoice] = useState(false);
  const [activeVoice, setActiveVoice] = useState<NovaVoiceName | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef(0);
  const outputRafRef = useRef<number | null>(null);
  const sessionTimerRef = useRef<number | null>(null);

  const mutedRef = useRef(false);
  const stateRef = useRef<LiveConnectionState>('disconnected');
  const userClosedRef = useRef(false);
  const reconnectAttemptedRef = useRef(false);
  const lastStartParamsRef = useRef<StartLiveParams | null>(null);

  const sessionSecondsRef = useRef(0);
  const switchingVoiceRef = useRef(false);
  const entriesRef = useRef<LiveTranscriptEntry[]>([]);
  const draftUserRef = useRef('');
  const draftAssistantRef = useRef('');
  const onTurnCompleteRef = useRef(options?.onTurnComplete);

  useEffect(() => {
    onTurnCompleteRef.current = options?.onTurnComplete;
  }, [options?.onTurnComplete]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    sessionSecondsRef.current = sessionSeconds;
  }, [sessionSeconds]);

  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);

  const setLiveState = useCallback((next: LiveConnectionState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const clearPlaybackQueue = useCallback(() => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // Already stopped
      }
    });
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
    setOutputLevel(0);
  }, []);

  const stopAudioHardware = useCallback(() => {
    if (outputRafRef.current !== null) {
      cancelAnimationFrame(outputRafRef.current);
      outputRafRef.current = null;
    }
    if (sessionTimerRef.current !== null) {
      window.clearInterval(sessionTimerRef.current);
      sessionTimerRef.current = null;
    }
    clearPlaybackQueue();

    if (processorRef.current) {
      try {
        processorRef.current.onaudioprocess = null;
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close();
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      void outputCtxRef.current.close();
      outputCtxRef.current = null;
    }
    outputAnalyserRef.current = null;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setInputLevel(0);
    setOutputLevel(0);
  }, [clearPlaybackQueue]);

  const flushDraftTurn = useCallback((interrupted = false) => {
    const userText = draftUserRef.current.trim();
    const assistantText = draftAssistantRef.current.trim();
    draftUserRef.current = '';
    draftAssistantRef.current = '';
    setDraftUserText('');
    setDraftAssistantText('');

    if (!userText && !assistantText) return;

    const now = Date.now();
    setEntries((prev) => {
      const next = [...prev];
      if (userText) {
        next.push({ id: makeEntryId(), role: 'user', text: userText, timestampMs: now });
      }
      if (assistantText) {
        next.push({
          id: makeEntryId(),
          role: 'model',
          text: assistantText,
          timestampMs: now + 1,
          interrupted,
        });
      }
      return next.slice(-60);
    });

    if (userText || assistantText) {
      void onTurnCompleteRef.current?.({ userText, assistantText });
    }
  }, []);

  const scheduleAudioChunk = useCallback(
    (base64Pcm24k: string) => {
      const ctx = outputCtxRef.current;
      const analyser = outputAnalyserRef.current;
      if (!ctx || !analyser) return;

      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      const samples = base64ToFloat32Pcm(base64Pcm24k);
      if (samples.length === 0) return;

      const audioBuffer = ctx.createBuffer(1, samples.length, OUTPUT_SAMPLE_RATE);
      audioBuffer.getChannelData(0).set(samples);

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(analyser);

      const now = ctx.currentTime;
      const startAt = Math.max(now + 0.025, nextStartTimeRef.current);
      nextStartTimeRef.current = startAt + audioBuffer.duration;

      activeSourcesRef.current.add(source);
      if (stateRef.current !== 'speaking') {
        setLiveState('speaking');
      }

      source.onended = () => {
        activeSourcesRef.current.delete(source);
        if (activeSourcesRef.current.size === 0 && stateRef.current === 'speaking') {
          nextStartTimeRef.current = 0;
          setOutputLevel(0);
          setLiveState('listening');
        }
      };

      source.start(startAt);
    },
    [setLiveState]
  );

  const endConversation = useCallback(() => {
    userClosedRef.current = true;
    reconnectAttemptedRef.current = false;
    setReconnecting(false);

    flushDraftTurn(false);

    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'stop' }));
        }
        ws.close(1000, 'User ended live conversation');
      } catch {
        // Ignore
      }
    }

    switchingVoiceRef.current = false;
    setSwitchingVoice(false);
    setActiveVoice(null);
    stopAudioHardware();
    setMuted(false);
    setSessionSeconds(0);
    setLiveState('disconnected');
  }, [flushDraftTurn, stopAudioHardware, setLiveState]);

  const startConversation = useCallback(
    async (params: StartLiveParams, isRetry = false) => {
      if (stateRef.current === 'connecting') return;

      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Your browser does not support live microphone access. Try Chrome, Edge, or Safari.');
        setLiveState('error');
        return;
      }

      userClosedRef.current = false;
      lastStartParamsRef.current = params;
      if (!isRetry) {
        reconnectAttemptedRef.current = false;
        setEntries([]);
        setSessionSeconds(0);
        setMuted(false);
      }
      switchingVoiceRef.current = false;
      setSwitchingVoice(false);
      setActiveVoice(params.voice);
      setError(null);
      setLiveState('connecting');
      draftUserRef.current = '';
      draftAssistantRef.current = '';
      setDraftUserText('');
      setDraftAssistantText('');

      // Request microphone first so permission dialog fires directly from user click
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
        });
        streamRef.current = stream;
      } catch (err: unknown) {
        const name =
          typeof err === 'object' && err !== null && 'name' in err
            ? String((err as { name?: unknown }).name)
            : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setError(
            'Microphone permission was denied. Allow microphone access in your browser bar and click Start Conversation again.'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setError('No microphone detected on this device. Connect a microphone to start talking.');
        } else {
          setError('Could not open your microphone. Please check your device audio settings.');
        }
        setLiveState('error');
        return;
      }

      // Prepare separate 24kHz playback AudioContext + analyser for real output waveform
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

      const outputCtx = new AudioCtx({ sampleRate: OUTPUT_SAMPLE_RATE });
      const outputAnalyser = outputCtx.createAnalyser();
      outputAnalyser.fftSize = 128;
      outputAnalyser.smoothingTimeConstant = 0.72;
      outputAnalyser.connect(outputCtx.destination);
      outputCtxRef.current = outputCtx;
      outputAnalyserRef.current = outputAnalyser;
      if (outputCtx.state === 'suspended') {
        void outputCtx.resume();
      }

      const outputData = new Uint8Array(outputAnalyser.frequencyBinCount);
      const trackOutputLevel = () => {
        if (activeSourcesRef.current.size > 0 && outputAnalyserRef.current) {
          outputAnalyserRef.current.getByteFrequencyData(outputData);
          let sum = 0;
          for (let i = 0; i < outputData.length; i += 1) {
            sum += outputData[i];
          }
          setOutputLevel(Math.min(1, sum / outputData.length / 75));
        } else {
          setOutputLevel(0);
        }
        outputRafRef.current = requestAnimationFrame(trackOutputLevel);
      };
      outputRafRef.current = requestAnimationFrame(trackOutputLevel);

      // Prepare input AudioContext & continuous 16kHz PCM streaming
      const inputCtx = new AudioCtx({ sampleRate: TARGET_INPUT_SAMPLE_RATE });
      inputCtxRef.current = inputCtx;
      if (inputCtx.state === 'suspended') {
        void inputCtx.resume();
      }

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/api/live`);
      wsRef.current = ws;

      let sessionIsReady = false;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'start',
            voice: params.voice,
            tone: params.tone,
            userName: params.userName,
            memories: params.memories,
            recentHistory: params.recentHistory,
          })
        );
      };

      ws.onmessage = (event) => {
        let msg: {
          type: string;
          data?: string;
          text?: string;
          message?: string;
          status?: string;
          fatal?: boolean;
          reason?: string;
        };
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }

        if (msg.type === 'voice_switched') {
          sessionIsReady = true;
          switchingVoiceRef.current = false;
          setSwitchingVoice(false);
          const switchedVoice = (msg as { voice?: NovaVoiceName }).voice;
          if (switchedVoice) {
            setActiveVoice(switchedVoice);
            if (lastStartParamsRef.current) {
              lastStartParamsRef.current = { ...lastStartParamsRef.current, voice: switchedVoice };
            }
          }
          setLiveState('listening');
        } else if (msg.type === 'ready') {
          sessionIsReady = true;
          switchingVoiceRef.current = false;
          setSwitchingVoice(false);
          setReconnecting(false);
          setLiveState('listening');

          // Start session duration timer
          const startedAt = Date.now() - sessionSecondsRef.current * 1000;
          if (sessionTimerRef.current !== null) window.clearInterval(sessionTimerRef.current);
          sessionTimerRef.current = window.setInterval(() => {
            setSessionSeconds(Math.floor((Date.now() - startedAt) / 1000));
          }, 1000);

          // Begin continuous real-time microphone streaming
          const source = inputCtx.createMediaStreamSource(stream);
          const processor = inputCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;

          // Connect through zero-gain node so mic audio never echoes locally
          const silentGain = inputCtx.createGain();
          silentGain.gain.value = 0;

          processor.onaudioprocess = (audioEvent) => {
            if (!sessionIsReady || ws.readyState !== WebSocket.OPEN) return;
            const channel = audioEvent.inputBuffer.getChannelData(0);

            if (mutedRef.current || switchingVoiceRef.current) {
              setInputLevel(0);
              return;
            }

            // RMS level for live waveform feedback
            let sqSum = 0;
            for (let i = 0; i < channel.length; i += 1) {
              sqSum += channel[i] * channel[i];
            }
            const rms = Math.sqrt(sqSum / channel.length);
            setInputLevel(Math.min(1, rms * 5.2));

            const pcm16 = downsampleToInt16Pcm(channel, inputCtx.sampleRate);
            const base64 = int16ToBase64(pcm16);
            ws.send(JSON.stringify({ type: 'audio', data: base64 }));
          };

          source.connect(processor);
          processor.connect(silentGain);
          silentGain.connect(inputCtx.destination);
        } else if (msg.type === 'input_transcript' && msg.text) {
          draftUserRef.current = `${draftUserRef.current} ${msg.text}`.replace(/\s+/g, ' ').trim();
          setDraftUserText(draftUserRef.current);
        } else if (msg.type === 'output_transcript' && msg.text) {
          draftAssistantRef.current = `${draftAssistantRef.current}${msg.text}`;
          setDraftAssistantText(draftAssistantRef.current.trim());
        } else if (msg.type === 'audio' && msg.data) {
          scheduleAudioChunk(msg.data);
        } else if (msg.type === 'interrupted') {
          // User interrupted NOVA mid-sentence — stop playback instantly!
          clearPlaybackQueue();
          flushDraftTurn(true);
          setLiveState('listening');
        } else if (msg.type === 'interaction_status') {
          if (msg.status === 'IN_PROGRESS' && activeSourcesRef.current.size === 0) {
            setLiveState('thinking');
          } else if (msg.status === 'IDLE' && activeSourcesRef.current.size === 0) {
            setLiveState('listening');
          }
        } else if (msg.type === 'turn_complete') {
          flushDraftTurn(false);
          if (activeSourcesRef.current.size === 0) {
            setLiveState('listening');
          }
        } else if (msg.type === 'error') {
          setError(msg.message || 'Live voice connection encountered an issue.');
          if (msg.fatal) {
            stopAudioHardware();
            setLiveState('error');
          }
        } else if (msg.type === 'closed') {
          if (!userClosedRef.current) {
            if (!reconnectAttemptedRef.current && lastStartParamsRef.current) {
              reconnectAttemptedRef.current = true;
              setReconnecting(true);
              stopAudioHardware();
              void startConversation(lastStartParamsRef.current, true);
            } else {
              stopAudioHardware();
              setError(msg.reason || 'Your live session ended. Click Start Conversation to reconnect.');
              setLiveState('disconnected');
            }
          }
        }
      };

      ws.onerror = () => {
        if (!userClosedRef.current) {
          setError('Could not connect to the live voice server. Please try again.');
          stopAudioHardware();
          setLiveState('error');
        }
      };

      ws.onclose = () => {
        if (!userClosedRef.current && wsRef.current === ws) {
          wsRef.current = null;
          if (stateRef.current !== 'error' && stateRef.current !== 'disconnected') {
            if (!reconnectAttemptedRef.current && lastStartParamsRef.current) {
              reconnectAttemptedRef.current = true;
              setReconnecting(true);
              stopAudioHardware();
              void startConversation(lastStartParamsRef.current, true);
            } else {
              stopAudioHardware();
              setLiveState('disconnected');
            }
          }
        }
      };
    },
    [
      clearPlaybackQueue,
      flushDraftTurn,
      scheduleAudioChunk,
      setLiveState,
      stopAudioHardware,
    ]
  );

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      mutedRef.current = next;
      if (next) setInputLevel(0);
      return next;
    });
  }, []);

  const sendTextDuringCall = useCallback((text: string) => {
    const clean = text.trim();
    if (!clean || wsRef.current?.readyState !== WebSocket.OPEN) return;
    draftUserRef.current = clean;
    setDraftUserText(clean);
    wsRef.current.send(JSON.stringify({ type: 'text', text: clean }));
  }, []);

  const switchVoice = useCallback(
    (
      nextVoice: NovaVoiceName,
      ctx?: {
        tone?: AssistantTone;
        userName?: string;
        memories?: { id?: string; category: string; content: string; pinned?: boolean; updatedAtMs?: number }[];
      }
    ) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      if (stateRef.current === 'disconnected' || stateRef.current === 'error') return;

      clearPlaybackQueue();
      flushDraftTurn(true);
      switchingVoiceRef.current = true;
      setSwitchingVoice(true);
      setActiveVoice(nextVoice);
      setError(null);
      setLiveState('listening');

      const baseParams = lastStartParamsRef.current;
      const mergedTone = ctx?.tone ?? baseParams?.tone ?? 'friendly';
      const mergedUserName = ctx?.userName ?? baseParams?.userName;
      const mergedMemories = ctx?.memories ?? baseParams?.memories ?? [];

      const liveHistory = entriesRef.current
        .slice(-12)
        .map((e) => ({ role: e.role, content: e.text }));
      const recentHistory =
        liveHistory.length > 0 ? liveHistory : (baseParams?.recentHistory ?? []).slice(-12);

      lastStartParamsRef.current = {
        voice: nextVoice,
        tone: mergedTone,
        userName: mergedUserName,
        memories: mergedMemories,
        recentHistory,
      };

      ws.send(
        JSON.stringify({
          type: 'switch_voice',
          voice: nextVoice,
          tone: mergedTone,
          userName: mergedUserName,
          memories: mergedMemories,
          recentHistory,
        })
      );
    },
    [clearPlaybackQueue, flushDraftTurn, setLiveState]
  );

  const updateLiveContext = useCallback(
    (ctx: {
      tone?: AssistantTone;
      userName?: string;
      memories?: { id?: string; category: string; content: string; pinned?: boolean; updatedAtMs?: number }[];
    }) => {
      if (wsRef.current?.readyState !== WebSocket.OPEN) return;
      wsRef.current.send(JSON.stringify({ type: 'update_context', ...ctx }));
    },
    []
  );

  const clearError = useCallback(() => setError(null), []);

  useEffect(() => {
    return () => {
      userClosedRef.current = true;
      const ws = wsRef.current;
      wsRef.current = null;
      if (ws) {
        try {
          ws.close(1000, 'Component unmounted');
        } catch {
          // Ignore
        }
      }
      stopAudioHardware();
    };
  }, [stopAudioHardware]);

  return {
    state,
    muted,
    error,
    clearError,
    entries,
    draftUserText,
    draftAssistantText,
    inputLevel,
    outputLevel,
    sessionSeconds,
    reconnecting,
    switchingVoice,
    activeVoice,
    startConversation,
    endConversation,
    toggleMute,
    switchVoice,
    sendTextDuringCall,
    updateLiveContext,
  };
}
