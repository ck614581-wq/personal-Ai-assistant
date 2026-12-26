/**
 * Backwards-compatible barrel re-export.
 * Core implementation now lives under /server/services/*.ts
 */
export {
  buildNovaSystemInstruction,
  generateConversationTitle,
  streamNovaReply,
  type AssistantTone,
  type ChatTurnInput,
  type MemoryItemInput,
} from './services/aiService.ts';
export { formatGeminiErrorMessage } from './services/geminiClient.ts';
export {
  extractMemorySuggestions,
  reconcileMemoriesFromTurn,
  type SuggestedMemory,
} from './services/memoryService.ts';
export {
  cleanTextForSpeech,
  NOVA_VOICES,
  synthesizeNovaSpeech,
  transcribeUserSpeech,
  VOICE_CHARACTER_META,
  type NovaVoiceName,
} from './services/voiceService.ts';
