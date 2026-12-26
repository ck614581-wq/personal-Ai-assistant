import { useCallback, useEffect, useRef, useState } from 'react';
import type { AssistantTone } from '../types/nova';

import {
  DEFAULT_VOICE_NAME,
  isValidVoiceName,
  VOICE_CHARACTERS,
  type NovaVoiceName,
} from '../lib/voiceCharacters';

export type { NovaVoiceName };
export const VOICE_OPTIONS = VOICE_CHARACTERS.map((c) => ({
  name: c.geminiVoice,
  label: c.name,
  description: c.description,
  gender: c.gender,
  avatar: c.avatar,
}));

export type PlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

const VOICE_STORAGE_KEY = 'nova_preferred_voice';
const AUTOSPEAK_STORAGE_KEY = 'nova_auto_speak';

function loadStoredVoice(): NovaVoiceName {
  if (typeof window === 'undefined') return DEFAULT_VOICE_NAME;
  const saved = window.localStorage.getItem(VOICE_STORAGE_KEY);
  if (isValidVoiceName(saved)) return saved;
  return DEFAULT_VOICE_NAME;
}

function loadStoredAutoSpeak(): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(AUTOSPEAK_STORAGE_KEY) === 'true';
}

export function useVoicePlayer(tone: AssistantTone) {
  const [voice, setVoiceState] = useState<NovaVoiceName>(loadStoredVoice);
  const [autoSpeak, setAutoSpeakState] = useState<boolean>(loadStoredAutoSpeak);
  const [status, setStatus] = useState<PlaybackStatus>('idle');
  const [activeMessageId, setActiveMessageId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const cacheRef = useRef<Map<string, string>>(new Map());
  const abortRef = useRef<AbortController | null>(null);

  const setVoice = useCallback((next: NovaVoiceName) => {
    setVoiceState(next);
    try {
      window.localStorage.setItem(VOICE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const setAutoSpeak = useCallback((enabled: boolean) => {
    setAutoSpeakState(enabled);
    try {
      window.localStorage.setItem(AUTOSPEAK_STORAGE_KEY, String(enabled));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const cleanupAudioElement = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audioRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    cleanupAudioElement();
    setStatus('idle');
    setActiveMessageId(null);
    setCurrentTime(0);
    setDuration(0);
    setError(null);
  }, [cleanupAudioElement]);

  const pause = useCallback(() => {
    const audio = audioRef.current;
    if (audio && !audio.paused) {
      audio.pause();
      setStatus('paused');
    }
  }, []);

  const resume = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    try {
      setError(null);
      await audio.play();
      setStatus('playing');
    } catch {
      setError('Audio playback was blocked by the browser. Click Play to listen.');
      setStatus('paused');
    }
  }, []);

  const play = useCallback(
    async (messageId: string, text: string, overrideVoice?: NovaVoiceName) => {
      const targetVoice = overrideVoice ?? voice;
      const cacheKey = `${messageId}::${targetVoice}::${tone}`;

      // If resuming the currently paused message with the same voice
      if (
        activeMessageId === messageId &&
        status === 'paused' &&
        audioRef.current &&
        !overrideVoice
      ) {
        await resume();
        return;
      }

      // Stop any previous audio or pending request
      abortRef.current?.abort();
      cleanupAudioElement();

      setActiveMessageId(messageId);
      setError(null);
      setCurrentTime(0);
      setDuration(0);

      let audioUrl = cacheRef.current.get(cacheKey);
      if (!audioUrl) {
        setStatus('loading');
        const controller = new AbortController();
        abortRef.current = controller;

        try {
          const response = await fetch('/api/voice/speak', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({ text, tone, voice: targetVoice }),
          });

          if (!response.ok) {
            let msg = 'Could not generate spoken audio right now.';
            try {
              const json = (await response.json()) as { error?: string };
              if (json.error) msg = json.error;
            } catch {
              // Keep fallback message
            }
            throw new Error(msg);
          }

          const blob = await response.blob();
          if (controller.signal.aborted) return;
          audioUrl = URL.createObjectURL(blob);
          cacheRef.current.set(cacheKey, audioUrl);
        } catch (err) {
          if (controller.signal.aborted) return;
          setStatus('error');
          setError(
            err instanceof Error ? err.message : 'Unable to generate spoken audio right now.'
          );
          return;
        } finally {
          if (abortRef.current === controller) {
            abortRef.current = null;
          }
        }
      }

      const audio = new Audio(audioUrl);
      audioRef.current = audio;

      audio.onloadedmetadata = () => {
        if (audioRef.current === audio && Number.isFinite(audio.duration)) {
          setDuration(audio.duration);
        }
      };

      audio.ontimeupdate = () => {
        if (audioRef.current === audio) {
          setCurrentTime(audio.currentTime);
        }
      };

      audio.onended = () => {
        if (audioRef.current === audio) {
          setStatus('idle');
          setActiveMessageId(null);
          setCurrentTime(0);
        }
      };

      audio.onerror = () => {
        if (audioRef.current === audio) {
          setStatus('error');
          setError('Playback failed for this audio clip. Please try again.');
        }
      };

      try {
        await audio.play();
        setStatus('playing');
      } catch {
        setStatus('paused');
        setError('Auto-play was blocked by your browser. Tap Play to hear NOVA.');
      }
    },
    [voice, tone, activeMessageId, status, resume, cleanupAudioElement]
  );

  // Clean up object URLs & active audio on unmount
  useEffect(() => {
    const cache = cacheRef.current;
    return () => {
      abortRef.current?.abort();
      cleanupAudioElement();
      cache.forEach((url) => URL.revokeObjectURL(url));
      cache.clear();
    };
  }, [cleanupAudioElement]);

  return {
    voice,
    setVoice,
    autoSpeak,
    setAutoSpeak,
    status,
    activeMessageId,
    error,
    clearError,
    currentTime,
    duration,
    play,
    pause,
    resume,
    stop,
  };
}
