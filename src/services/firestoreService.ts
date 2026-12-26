/**
 * Backwards-compatible barrel re-export.
 * Individual domain services live under authService, conversationService, and memoryService.
 */
export { ensureUserProfile, updateUserPreferences } from './authService';
export {
  addMessage,
  createConversation,
  deleteConversationWithMessages,
  renameConversation,
  subscribeConversations,
  subscribeMessages,
  updateConversationMeta,
} from './conversationService';
export {
  createMemory,
  deleteMemory,
  subscribeMemories,
  updateMemory,
} from './memoryService';
