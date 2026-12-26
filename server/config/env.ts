/**
 * Centralized server configuration and model constants.
 * Secrets stay strictly on the server and are never exposed to client bundles.
 */

export const SERVER_CONFIG = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  jsonBodyLimit: '1mb',
  transcribeBodyLimit: '10mb',
  rateLimit: {
    windowMs: 60_000,
    maxRequestsPerWindow: 120,
  },
  tts: {
    timeoutMs: 6_000,
    cooldownAfter429Ms: 15 * 60 * 1_000,
    livePreviewTimeoutMs: 18_000,
  },
} as const;

export const GEMINI_MODELS = {
  chat: 'gemini-3.5-flash-lite',
  tts: 'gemini-3.8-flash-lite-tts',
  live: 'gemini-4-live',
  transcribe: 'gemini-3.5-transcribe',
} as const;

export function readGeminiApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Please check your key in the Settings > Secrets panel.'
    );
    (err as Error & { statusCode?: number }).statusCode = 500;
    throw err;
  }
  return apiKey;
}
