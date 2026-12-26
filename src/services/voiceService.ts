import type { NovaVoiceName } from '../lib/voiceCharacters';
import type { AssistantTone } from '../types/nova';
import { apiPostJson, getAuthHeaders, parseApiError } from './apiClient';

/**
 * Modular frontend Voice Service handling server-side speech synthesis and transcription.
 */

export async function synthesizeSpeechBlob(params: {
  text: string;
  tone: AssistantTone;
  voice: NovaVoiceName;
  signal?: AbortSignal;
}): Promise<Blob> {
  const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
  const response = await fetch('/api/voice/speak', {
    method: 'POST',
    headers,
    signal: params.signal,
    body: JSON.stringify({
      text: params.text,
      tone: params.tone,
      voice: params.voice,
    }),
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Could not generate spoken audio right now.'));
  }
  return response.blob();
}

export async function transcribeAudioBase64(params: {
  audioBase64: string;
  mimeType: string;
  signal?: AbortSignal;
}): Promise<string> {
  const data = await apiPostJson<{ transcript?: string }>(
    '/api/voice/transcribe',
    {
      audioBase64: params.audioBase64,
      mimeType: params.mimeType,
    },
    {
      signal: params.signal,
      fallbackError: 'Could not transcribe your voice right now. Please try again.',
    }
  );
  return (data.transcript ?? '').trim();
}
