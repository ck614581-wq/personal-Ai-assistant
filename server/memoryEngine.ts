export type MemoryCategory = 'preference' | 'fact' | 'goal' | 'project' | 'routine';

export const MEMORY_CATEGORIES: readonly MemoryCategory[] = [
  'preference',
  'fact',
  'goal',
  'project',
  'routine',
] as const;

export interface ActiveMemoryInput {
  id?: string;
  category: MemoryCategory | string;
  content: string;
  pinned?: boolean;
  updatedAtMs?: number;
}

export interface MemoryReconcileAction {
  action: 'create' | 'update' | 'delete';
  targetId?: string;
  category?: MemoryCategory;
  content?: string;
  reason?: string;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was',
  'one', 'our', 'out', 'day', 'get', 'has', 'him', 'his', 'how', 'man', 'new', 'now',
  'old', 'see', 'two', 'way', 'who', 'did', 'its', 'let', 'put', 'say', 'she', 'too',
  'use', 'what', 'when', 'where', 'which', 'while', 'with', 'about', 'after', 'again',
  'been', 'before', 'could', 'does', 'from', 'have', 'here', 'into', 'just', 'like',
  'make', 'many', 'more', 'most', 'much', 'need', 'only', 'over', 'said', 'some',
  'such', 'take', 'than', 'that', 'them', 'then', 'there', 'they', 'this', 'very',
  'want', 'well', 'were', 'will', 'would', 'your', 'please', 'tell', 'know', 'help',
  'could', 'should', 'think', 'really', 'also', 'going', 'give', 'something', 'anything',
]);

// High-confidence sensitive credential / secret detection patterns
const SECRET_PATTERNS: RegExp[] = [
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
  /\b\d{3}-\d{2}-\d{4}\b/, // SSN
  /\b(?:\d[ -]*?){13,19}\b/, // Credit card-like digit runs
];

export function containsSensitiveSecret(text: string): boolean {
  const sample = text.trim();
  if (!sample) return false;
  return SECRET_PATTERNS.some((pattern) => pattern.test(sample));
}

const RECALL_PATTERNS: RegExp[] = [
  /\bwhat\s+(?:do|can)\s+you\s+(?:remember|know|recall)\s+(?:about\s+me|from\s+(?:before|our\s+chats|earlier|past\s+conversations))/i,
  /\bwhat\s+(?:have\s+i|did\s+i)\s+(?:told|shared\s+with)\s+you(?:\s+about\s+me)?/i,
  /\b(?:list|show|summarize|tell\s+me|recap)\s+(?:all\s+)?(?:my\s+)?(?:saved\s+)?memories\b/i,
  /\bwhat(?:'s|\s+is)\s+in\s+my\s+memory(?:\s+vault|\s+dashboard)?\b/i,
  /\bdo\s+you\s+remember\s+(?:anything\s+about\s+me|me\b|my\s+name|my\s+preferences|my\s+goals|my\s+projects)/i,
  /\bwho\s+am\s+i\b/i,
];

export function isMemoryRecallQuery(text: string): boolean {
  const cleaned = text.trim();
  if (!cleaned) return false;
  return RECALL_PATTERNS.some((re) => re.test(cleaned));
}

const TRIVIAL_CHAT_PATTERNS: RegExp[] = [
  /^(?:hi|hey|hello|yo|sup|hiya|good\s+(?:morning|afternoon|evening|night)|howdy)[\s!.?]*$/i,
  /^(?:thanks|thank\s+you|thx|ok|okay|cool|nice|great|awesome|got\s+it|sounds\s+good|yes|no|yep|nope|sure|bye|goodbye)[\s!.?]*$/i,
  /^what\s+time\s+is\s+it[\s?.]*$/i,
  /^what(?:'s|\s+is)\s+the\s+(?:weather|date)[\s?.]*$/i,
];

export function shouldSkipAutoMemoryExtraction(userMessage: string): boolean {
  const trimmed = userMessage.trim();
  if (trimmed.length < 12) return true;
  if (containsSensitiveSecret(trimmed)) return true;
  if (isMemoryRecallQuery(trimmed) && !/\b(?:remember\s+that|update|actually|forget)\b/i.test(trimmed)) {
    return true;
  }
  return TRIVIAL_CHAT_PATTERNS.some((re) => re.test(trimmed));
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^'+|'+$/g, ''))
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function stemLight(word: string): string {
  if (word.length <= 4) return word;
  return word.replace(/(?:ing|ers|ies|ion|ment|ness|ed|es|s)$/, '');
}

function normalizeForDupCheck(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isNearDuplicate(a: string, b: string): boolean {
  const na = normalizeForDupCheck(a);
  const nb = normalizeForDupCheck(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.includes(nb) || nb.includes(na)) {
    const shorter = Math.min(na.length, nb.length);
    const longer = Math.max(na.length, nb.length);
    if (shorter / longer >= 0.82) return true;
  }

  const ta = new Set(tokenize(na).map(stemLight));
  const tb = new Set(tokenize(nb).map(stemLight));
  if (ta.size === 0 || tb.size === 0) return false;
  let overlap = 0;
  ta.forEach((tok) => {
    if (tb.has(tok)) overlap += 1;
  });
  const jaccard = overlap / (ta.size + tb.size - overlap);
  return jaccard >= 0.84;
}

export function retrieveRelevantMemories(
  memories: ActiveMemoryInput[],
  queryText: string,
  maxItems = 24
): { selected: ActiveMemoryInput[]; isRecallQuery: boolean } {
  const cleanMemories = memories
    .filter((m) => m && typeof m.content === 'string' && m.content.trim().length > 0)
    .filter((m) => !containsSensitiveSecret(m.content));

  if (cleanMemories.length === 0) {
    return { selected: [], isRecallQuery: isMemoryRecallQuery(queryText) };
  }

  const recall = isMemoryRecallQuery(queryText);
  if (recall) {
    // Include ALL active memories (up to 100) so NOVA gives a complete, accurate summary
    const sorted = [...cleanMemories]
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0))
      .slice(0, 100);
    return { selected: sorted, isRecallQuery: true };
  }

  const queryLower = queryText.toLowerCase();
  const queryTokens = tokenize(queryText);
  const queryStems = new Set(queryTokens.map(stemLight));
  const queryBigrams = new Set<string>();
  for (let i = 0; i < queryTokens.length - 1; i += 1) {
    queryBigrams.add(`${queryTokens[i]} ${queryTokens[i + 1]}`);
  }

  const categoryHints: Partial<Record<MemoryCategory, RegExp>> = {
    project: /\b(project|app|build|building|website|startup|code|design|launch|feature|work on|working on)\b/i,
    goal: /\b(goal|plan|target|achieve|learn|learning|train|marathon|budget|save|career|milestone)\b/i,
    preference: /\b(prefer|style|tone|format|like|dislike|favorite|favourite|recommend|suggest|short|concise|bullet|write|email)\b/i,
    routine: /\b(schedule|morning|evening|night|daily|weekly|routine|workout|sleep|calendar|habit|timezone|time)\b/i,
    fact: /\b(name|live|city|home|job|role|work|family|allergy|diet|age|birthday|where|who)\b/i,
  };

  const now = Date.now();
  const scored = cleanMemories.map((mem, idx) => {
    let score = 0;
    if (mem.pinned) score += 3.5;

    // Slight recency boost (max +1.2 within 30 days)
    if (mem.updatedAtMs && mem.updatedAtMs > 0) {
      const daysOld = Math.max(0, (now - mem.updatedAtMs) / (1000 * 60 * 60 * 24));
      score += Math.max(0, 1.2 - daysOld / 30);
    } else {
      score += Math.max(0, 0.5 - idx * 0.01);
    }

    const memTokens = tokenize(mem.content);
    const memStems = memTokens.map(stemLight);
    let tokenHits = 0;
    const seenHit = new Set<string>();
    for (const s of memStems) {
      if (queryStems.has(s) && !seenHit.has(s)) {
        seenHit.add(s);
        tokenHits += 1;
      }
    }
    score += tokenHits * 2.6;

    // Bigram match bonus
    for (let i = 0; i < memTokens.length - 1; i += 1) {
      const bg = `${memTokens[i]} ${memTokens[i + 1]}`;
      if (queryBigrams.has(bg)) score += 3.2;
    }

    // Category relevance boost
    const cat = mem.category as MemoryCategory;
    if (categoryHints[cat]?.test(queryLower)) {
      score += 1.4;
    }

    // Always surface concise core identity facts lightly
    if (cat === 'fact' || cat === 'preference') {
      score += 0.4;
    }

    return { mem, score, tokenHits };
  });

  scored.sort((a, b) => b.score - a.score);

  const selected = scored.slice(0, Math.min(maxItems, scored.length)).map((item) => item.mem);
  return { selected, isRecallQuery: false };
}
