import { useCallback, useEffect, useRef, useState } from 'react';

export type RecordingStatus = 'idle' | 'requesting' | 'recording' | 'transcribing' | 'error';

interface UseVoiceRecorderOptions {
  onTranscript?: (text: string) => void;
}

function getSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

export function useVoiceRecorder(options?: UseVoiceRecorderOptions) {
  const [status, setStatus] = useState<RecordingStatus>('idle');
  const [audioLevel, setAudioLevel] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const isSupported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const canceledRef = useRef(false);
  const resolveStopRef = useRef<((text: string | null) => void) | null>(null);
  const onTranscriptRef = useRef(options?.onTranscript);

  useEffect(() => {
    onTranscriptRef.current = options?.onTranscript;
  }, [options?.onTranscript]);

  const stopTracksAndMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const cancelRecording = useCallback(() => {
    canceledRef.current = true;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      stopTracksAndMeter();
      setStatus('idle');
      setElapsedSeconds(0);
    }
    resolveStopRef.current?.(null);
    resolveStopRef.current = null;
  }, [stopTracksAndMeter]);

  const startRecording = useCallback(async () => {
    if (!isSupported) {
      setError(
        'Voice recording is not supported in this browser. Try Chrome, Edge, or Safari, or type your message below.'
      );
      setStatus('error');
      return false;
    }

    setError(null);
    canceledRef.current = false;
    chunksRef.current = [];
    setElapsedSeconds(0);
    setStatus('requesting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      // Live audio amplitude meter
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
      const freqData = new Uint8Array(analyser.frequencyBinCount);

      const updateLevel = () => {
        analyser.getByteFrequencyData(freqData);
        let sum = 0;
        for (let i = 0; i < freqData.length; i += 1) {
          sum += freqData[i];
        }
        const avg = sum / freqData.length;
        setAudioLevel(Math.min(1, avg / 65));
        rafRef.current = requestAnimationFrame(updateLevel);
      };
      rafRef.current = requestAnimationFrame(updateLevel);

      const preferredMime = getSupportedMimeType();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const mimeType = recorder.mimeType || preferredMime || 'audio/webm';
        const recordedChunks = [...chunksRef.current];
        chunksRef.current = [];
        mediaRecorderRef.current = null;
        stopTracksAndMeter();

        if (canceledRef.current) {
          canceledRef.current = false;
          setStatus('idle');
          setElapsedSeconds(0);
          return;
        }

        const audioBlob = new Blob(recordedChunks, { type: mimeType });
        if (audioBlob.size < 800) {
          const msg = 'No speech detected. Hold on for a moment while speaking and try again.';
          setError(msg);
          setStatus('error');
          setElapsedSeconds(0);
          resolveStopRef.current?.(null);
          resolveStopRef.current = null;
          return;
        }

        setStatus('transcribing');
        try {
          const audioBase64 = await blobToBase64(audioBlob);
          const response = await fetch('/api/voice/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64, mimeType }),
          });

          if (!response.ok) {
            let errMsg = 'Could not transcribe your voice right now. Please try again.';
            try {
              const json = (await response.json()) as { error?: string };
              if (json.error) errMsg = json.error;
            } catch {
              // Keep fallback message
            }
            throw new Error(errMsg);
          }

          const data = (await response.json()) as { transcript?: string };
          const transcript = (data.transcript ?? '').trim();

          if (!transcript) {
            setError('I could not catch any words. Please try speaking a little closer to the mic.');
            setStatus('error');
            setElapsedSeconds(0);
            resolveStopRef.current?.(null);
            resolveStopRef.current = null;
            return;
          }

          setStatus('idle');
          setElapsedSeconds(0);
          onTranscriptRef.current?.(transcript);
          resolveStopRef.current?.(transcript);
          resolveStopRef.current = null;
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : 'Could not transcribe your speech. Please try again.'
          );
          setStatus('error');
          setElapsedSeconds(0);
          resolveStopRef.current?.(null);
          resolveStopRef.current = null;
        }
      };

      recorder.start(200);
      setStatus('recording');

      const startedAt = Date.now();
      timerRef.current = window.setInterval(() => {
        const secs = Math.floor((Date.now() - startedAt) / 1000);
        setElapsedSeconds(secs);
        // Auto-stop at 2 minutes so payloads stay fast and within limits
        if (secs >= 120 && mediaRecorderRef.current?.state === 'recording') {
          mediaRecorderRef.current.stop();
        }
      }, 500);

      return true;
    } catch (err: unknown) {
      stopTracksAndMeter();
      const name =
        typeof err === 'object' && err !== null && 'name' in err
          ? String((err as { name?: unknown }).name)
          : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setError(
          'Microphone permission was denied. Please allow microphone access in your browser address bar and try again.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setError('No microphone was found on this device. Connect a microphone or type your message.');
      } else {
        setError('Could not access your microphone. Please check your device settings.');
      }
      setStatus('error');
      return false;
    }
  }, [isSupported, stopTracksAndMeter]);

  const stopAndTranscribe = useCallback((): Promise<string | null> => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      resolveStopRef.current = resolve;
      recorder.stop();
    });
  }, []);

  useEffect(() => {
    return () => {
      canceledRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      stopTracksAndMeter();
    };
  }, [stopTracksAndMeter]);

  return {
    isSupported,
    status,
    audioLevel,
    elapsedSeconds,
    error,
    clearError,
    startRecording,
    stopAndTranscribe,
    cancelRecording,
  };
}
