/**
 * Backwards-compatible barrel re-export.
 * Core implementation now lives under /server/services/memoryService.ts
 */
export {
  containsSensitiveSecret,
  isMemoryRecallQuery,
  isNearDuplicate,
  MEMORY_CATEGORIES,
  retrieveRelevantMemories,
  shouldSkipAutoMemoryExtraction,
  type ActiveMemoryInput,
  type MemoryCategory,
  type MemoryReconcileAction,
} from './services/memoryService.ts';
