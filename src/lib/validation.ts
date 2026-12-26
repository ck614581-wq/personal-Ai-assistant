// Verbatim validation constraints synchronized with firebase-blueprint.json

export const VALIDATION_LIMITS = {
  idRegex: /^[a-zA-Z0-9_\-]+$/,
  idMaxLength: 128,
  displayNameMaxLength: 100,
  emailMaxLength: 254,
  photoUrlMaxLength: 512,
  conversationTitleMaxLength: 120,
  conversationSummaryMaxLength: 300,
  messageContentMaxLength: 32000,
  memoryContentMaxLength: 600,
  assistantTones: ['friendly', 'concise', 'thoughtful'] as const,
  memoryCategories: ['preference', 'fact', 'goal', 'project', 'routine'] as const,
  memorySources: ['manual', 'auto'] as const,
  messageRoles: ['user', 'model'] as const,
};

export function isValidFirestoreId(id: string): boolean {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= VALIDATION_LIMITS.idMaxLength &&
    VALIDATION_LIMITS.idRegex.test(id)
  );
}

export function sanitizeDisplayName(name: string | null | undefined, email?: string | null): string {
  const candidate = (name || email?.split('@')[0] || 'NOVA User').trim();
  const sliced = candidate.slice(0, VALIDATION_LIMITS.displayNameMaxLength);
  return sliced.length > 0 ? sliced : 'NOVA User';
}

export function sanitizeTitle(title: string): string {
  const cleaned = title.replace(/\s+/g, ' ').trim();
  return (cleaned || 'New conversation').slice(0, VALIDATION_LIMITS.conversationTitleMaxLength);
}

export function sanitizeSummary(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, VALIDATION_LIMITS.conversationSummaryMaxLength);
}

export function sanitizeMessageContent(content: string): string {
  return content.trim().slice(0, VALIDATION_LIMITS.messageContentMaxLength);
}

export function sanitizeMemoryContent(content: string): string {
  return content.replace(/\s+/g, ' ').trim().slice(0, VALIDATION_LIMITS.memoryContentMaxLength);
}

const CLIENT_SECRET_PATTERNS: RegExp[] = [
  /\bAIza[0-9A-Za-z\-_]{20,}\b/,
  /\bsk-(?:proj-|live-|test-)?[0-9A-Za-z\-_]{18,}\b/,
  /\bpk_(?:live|test)_[0-9A-Za-z]{16,}\b/,
  /\bgh[pousr]_[0-9A-Za-z]{20,}\b/,
  /\bgithub_pat_[0-9A-Za-z_]{20,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bxox[baprs]-[0-9A-Za-z\-]{10,}\b/,
  /\bya29\.[0-9A-Za-z\-_]{20,}\b/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/i,
  /\bBearer\s+[0-9A-Za-z\-._~+/]+=*/i,
  /\b(?:my|the|our)?\s*(?:password|passcode|passphrase|pin\s+code|api[\s_-]?key|secret[\s_-]?key|access[\s_-]?token|auth[\s_-]?token|private[\s_-]?key|cvv|cvc|ssn|social\s+security(?:\s+number)?|seed\s+phrase|recovery\s+phrase)\s*(?:is|=|:)\s*\S+/i,
  /\b\d{3}-\d{2}-\d{4}\b/,
  /\b(?:\d[ -]*?){13,19}\b/,
];

export function hasLikelySensitiveSecret(text: string): boolean {
  const sample = text.trim();
  if (!sample) return false;
  return CLIENT_SECRET_PATTERNS.some((pattern) => pattern.test(sample));
}

export function generateDocId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  const raw = `${prefix}_${rand}`;
  return raw.slice(0, VALIDATION_LIMITS.idMaxLength);
}
