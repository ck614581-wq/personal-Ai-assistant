import { GoogleGenAI } from '@google/genai';
import { readGeminiApiKey } from '../config/env.ts';

let cachedClient: GoogleGenAI | null = null;
let cachedAudioClient: GoogleGenAI | null = null;

/** Standard server-side Gemini client for text chat, titling, and memory curation. */
export function getGeminiClient(): GoogleGenAI {
  const apiKey = readGeminiApiKey();
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

/** v1beta client required for TTS, Speech Transcription, and Live API WebSockets. */
export function getGeminiAudioClient(): GoogleGenAI {
  const apiKey = readGeminiApiKey();
  if (!cachedAudioClient) {
    cachedAudioClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAudioClient;
}

export function formatGeminiErrorMessage(err: unknown): { status: number; message: string } {
  const statusHint =
    typeof err === 'object' && err !== null
      ? Number(
          (err as { status?: unknown; statusCode?: unknown }).status ??
            (err as { statusCode?: unknown }).statusCode ??
            0
        )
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
  if (statusHint === 403 || lower.includes('permission_denied')) {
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
