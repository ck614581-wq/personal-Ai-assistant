import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  MessageSquare,
  Pencil,
  Pin,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { hasLikelySensitiveSecret } from '../lib/validation';
import type { MemoryCategory, PersonalMemory } from '../types/nova';

interface MemoryVaultProps {
  memories: PersonalMemory[];
  memoryEnabled: boolean;
  autoMemoryEnabled: boolean;
  onToggleMemoryEnabled: (enabled: boolean) => Promise<void>;
  onToggleAutoMemoryEnabled: (enabled: boolean) => Promise<void>;
  onCreateMemory: (input: { category: MemoryCategory; content: string; pinned?: boolean }) => Promise<void>;
  onUpdateMemory: (
    id: string,
    updates: { category?: MemoryCategory; content?: string; pinned?: boolean }
  ) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  onAskNovaMemories: () => void;
}

const CATEGORIES: { value: MemoryCategory; label: string }[] = [
  { value: 'fact', label: 'Fact' },
  { value: 'preference', label: 'Preference' },
  { value: 'goal', label: 'Goal' },
  { value: 'project', label: 'Project' },
  { value: 'routine', label: 'Routine' },
];

const CATEGORY_LABELS: Record<MemoryCategory, string> = {
  fact: 'Fact',
  preference: 'Preference',
  goal: 'Goal',
  project: 'Project',
  routine: 'Routine',
};

export function MemoryVault({
  memories,
  memoryEnabled,
  autoMemoryEnabled,
  onToggleMemoryEnabled,
  onToggleAutoMemoryEnabled,
  onCreateMemory,
  onUpdateMemory,
  onDeleteMemory,
  onAskNovaMemories,
}: MemoryVaultProps) {
  const [filter, setFilter] = useState<'all' | MemoryCategory>('all');
  const [search, setSearch] = useState('');
  const [newCategory, setNewCategory] = useState<MemoryCategory>('fact');
  const [newContent, setNewContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState('');
  const [editingCategory, setEditingCategory] = useState<MemoryCategory>('fact');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingUse, setTogglingUse] = useState(false);
  const [togglingAuto, setTogglingAuto] = useState(false);

  const stats = useMemo(() => {
    const pinned = memories.filter((m) => m.pinned).length;
    const autoSaved = memories.filter((m) => m.source === 'auto').length;
    const projects = memories.filter((m) => m.category === 'project').length;
    return { total: memories.length, pinned, autoSaved, projects };
  }, [memories]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const m of memories) {
      counts[m.category] = (counts[m.category] ?? 0) + 1;
    }
    return counts;
  }, [memories]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...memories]
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAtMs - a.updatedAtMs)
      .filter((m) => (filter === 'all' ? true : m.category === filter))
      .filter(
        (m) =>
          !q ||
          m.content.toLowerCase().includes(q) ||
          CATEGORY_LABELS[m.category]?.toLowerCase().includes(q)
      );
  }, [memories, filter, search]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newContent.trim();
    if (!trimmed) return;
    if (hasLikelySensitiveSecret(trimmed)) {
      setError(
        'For your security, API keys, passwords, tokens, and sensitive numbers cannot be stored as memories.'
      );
      return;
    }
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      await onCreateMemory({ category: newCategory, content: trimmed });
      setNewContent('');
      setFeedback('Saved privately to your account.');
      window.setTimeout(() => setFeedback(null), 3000);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not save this memory right now. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleMemoryEnabled = async () => {
    setTogglingUse(true);
    try {
      await onToggleMemoryEnabled(!memoryEnabled);
    } finally {
      setTogglingUse(false);
    }
  };

  const handleToggleAutoMemory = async () => {
    setTogglingAuto(true);
    try {
      await onToggleAutoMemoryEnabled(!autoMemoryEnabled);
    } finally {
      setTogglingAuto(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editingId) return;
    const trimmed = editingContent.trim();
    if (!trimmed) return;
    if (hasLikelySensitiveSecret(trimmed)) {
      setEditError(
        'For your security, API keys, passwords, tokens, and sensitive numbers cannot be stored as memories.'
      );
      return;
    }
    setSavingEdit(true);
    setEditError(null);
    try {
      await onUpdateMemory(editingId, { content: trimmed, category: editingCategory });
      setEditingId(null);
      setEditingContent('');
      setFeedback('Memory updated.');
      window.setTimeout(() => setFeedback(null), 3000);
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : 'Could not update this memory right now.'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    setFeedback(null);
    try {
      await onDeleteMemory(id);
      setFeedback('Memory deleted and removed from NOVA context.');
      window.setTimeout(() => setFeedback(null), 3500);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-5 sm:px-8 py-8">
      <div className="max-w-3xl mx-auto space-y-8">
        {/* Heading + ask NOVA shortcut */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-white/8">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight">
              Memory dashboard
            </h1>
            <p className="text-sm text-slate-400 mt-1.5 max-w-lg leading-relaxed">
              Your private long-term memory across conversations and voice calls. Edit or remove
              anything anytime—deleted memories are never used again.
            </p>
          </div>
          <button
            type="button"
            onClick={onAskNovaMemories}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs sm:text-sm font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <MessageSquare className="w-4 h-4 text-blue-300 shrink-0" />
            <span>Ask what NOVA remembers</span>
          </button>
        </div>

        {/* Clean typographic summary strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-6 border-b border-white/8">
          <div>
            <div className="font-display text-2xl font-semibold text-white tabular-nums">
              {stats.total}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">Active memories</div>
          </div>
          <div>
            <div className="font-display text-2xl font-semibold text-blue-300 tabular-nums">
              {stats.pinned}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">Pinned</div>
          </div>
          <div>
            <div className="font-display text-2xl font-semibold text-violet-300 tabular-nums">
              {stats.autoSaved}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">Auto-captured</div>
          </div>
          <div>
            <div className="font-display text-2xl font-semibold text-slate-200 tabular-nums">
              {stats.projects}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">Ongoing projects</div>
          </div>
        </div>

        {/* Independent memory controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => void handleToggleMemoryEnabled()}
            disabled={togglingUse}
            aria-pressed={memoryEnabled}
            className="flex items-start justify-between gap-4 text-left rounded-2xl bg-[#10131c] border border-white/10 hover:border-white/18 p-4 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <div className="text-sm font-medium text-white">Use memories in replies</div>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Retrieve relevant facts, preferences, and goals before NOVA responds.
              </p>
            </div>
            <span
              className={`w-9 h-5 rounded-full relative transition-colors shrink-0 mt-0.5 ${
                memoryEnabled ? 'bg-gradient-to-r from-blue-500 to-violet-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                  memoryEnabled ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleToggleAutoMemory()}
            disabled={togglingAuto}
            aria-pressed={autoMemoryEnabled}
            className="flex items-start justify-between gap-4 text-left rounded-2xl bg-[#10131c] border border-white/10 hover:border-white/18 p-4 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <div className="text-sm font-medium text-white">Automatic memory</div>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Save durable details and update outdated ones automatically as you talk.
              </p>
            </div>
            <span
              className={`w-9 h-5 rounded-full relative transition-colors shrink-0 mt-0.5 ${
                autoMemoryEnabled ? 'bg-gradient-to-r from-blue-500 to-violet-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                  autoMemoryEnabled ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </span>
          </button>
        </div>

        {/* Add memory form */}
        <form
          onSubmit={handleCreate}
          className="rounded-2xl bg-[#10131c] border border-white/10 p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label htmlFor="new-memory-input" className="text-sm font-medium text-slate-200">
              Add a personal memory
            </label>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-white/[0.04] overflow-x-auto max-w-full">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.value}
                  type="button"
                  onClick={() => setNewCategory(cat.value)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    newCategory === cat.value
                      ? 'bg-gradient-to-r from-blue-600/85 to-violet-600/85 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <textarea
            id="new-memory-input"
            value={newContent}
            onChange={(e) => {
              setNewContent(e.target.value);
              if (error) setError(null);
            }}
            maxLength={600}
            rows={2}
            placeholder="For example: Building a personal finance app this spring, and I prefer concise bullet summaries."
            className="w-full rounded-xl bg-[#07090f] border border-white/10 px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500/50 resize-none"
          />

          {error && <p className="text-xs text-red-300">{error}</p>}
          {feedback && !error && <p className="text-xs text-blue-300">{feedback}</p>}

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500 tabular-nums">{newContent.length} / 600</span>
            <button
              type="submit"
              disabled={submitting || !newContent.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-sm font-medium text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>{submitting ? 'Saving...' : 'Save memory'}</span>
            </button>
          </div>
        </form>

        {/* Filter & search row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-white/[0.04] overflow-x-auto">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                filter === 'all' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              All ({memories.length})
            </button>
            {CATEGORIES.map((cat) => (
              <button
                key={cat.value}
                type="button"
                onClick={() => setFilter(cat.value)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                  filter === cat.value
                    ? 'bg-white/10 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {cat.label}
                {categoryCounts[cat.value] ? ` (${categoryCounts[cat.value]})` : ''}
              </button>
            ))}
          </div>

          <div className="relative sm:w-56 shrink-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search memories"
              aria-label="Search saved memories"
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#10131c] border border-white/8 text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-blue-500/50"
            />
          </div>
        </div>

        {/* Memory list */}
        {filtered.length === 0 ? (
          <div className="rounded-2xl bg-[#10131c]/60 border border-dashed border-white/10 px-6 py-12 text-center">
            <p className="text-sm text-slate-300 font-medium mb-1">
              {search.trim() || filter !== 'all'
                ? 'No matching memories found'
                : 'No saved memories yet'}
            </p>
            <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
              {search.trim() || filter !== 'all'
                ? 'Try clearing your search or switching category filters.'
                : 'Add a note above or simply mention your preferences, goals, or ongoing projects during chat or live voice—NOVA saves durable context automatically.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/8 border-y border-white/8">
            {filtered.map((mem) => {
              const isEditing = editingId === mem.id;
              return (
                <div key={mem.id} className="py-4 flex items-start gap-4">
                  <div className="flex-1 min-w-0">
                    {isEditing ? (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {CATEGORIES.map((cat) => (
                            <button
                              key={cat.value}
                              type="button"
                              onClick={() => setEditingCategory(cat.value)}
                              className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                                editingCategory === cat.value
                                  ? 'bg-blue-600/85 text-white'
                                  : 'bg-white/[0.04] text-slate-400 hover:text-white'
                              }`}
                            >
                              {cat.label}
                            </button>
                          ))}
                        </div>
                        <textarea
                          value={editingContent}
                          onChange={(e) => {
                            setEditingContent(e.target.value);
                            if (editError) setEditError(null);
                          }}
                          maxLength={600}
                          rows={2}
                          className="w-full rounded-xl bg-[#07090f] border border-blue-500/40 px-3 py-2 text-sm text-white focus:outline-none resize-none"
                        />
                        {editError && <p className="text-xs text-red-300">{editError}</p>}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={savingEdit || !editingContent.trim()}
                            onClick={() => void handleSaveEdit()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-medium text-white cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{savingEdit ? 'Saving...' : 'Save'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setEditError(null);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Cancel</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className="text-sm text-slate-100 leading-relaxed break-words">
                          {mem.content}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                          <span>{CATEGORY_LABELS[mem.category] ?? mem.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{mem.source === 'auto' ? 'Auto-saved' : 'Added by you'}</span>
                          {mem.pinned && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-blue-300">Pinned</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {new Date(mem.updatedAtMs).toLocaleDateString([], {
                              month: 'short',
                              day: 'numeric',
                            })}
                          </span>
                        </div>
                      </>
                    )}
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void onUpdateMemory(mem.id, { pinned: !mem.pinned })}
                        aria-label={mem.pinned ? 'Unpin memory' : 'Pin memory'}
                        title={mem.pinned ? 'Unpin memory' : 'Pin memory'}
                        className={`p-2 rounded-lg transition-colors cursor-pointer ${
                          mem.pinned
                            ? 'text-blue-300 bg-blue-500/15 hover:bg-blue-500/25'
                            : 'text-slate-400 hover:text-white hover:bg-white/6'
                        }`}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(mem.id);
                          setEditingContent(mem.content);
                          setEditingCategory(mem.category);
                          setEditError(null);
                        }}
                        aria-label="Edit memory"
                        title="Edit memory"
                        className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/6 transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === mem.id}
                        onClick={() => void handleDelete(mem.id)}
                        aria-label="Delete memory"
                        title="Delete permanently"
                        className="p-2 rounded-lg text-slate-400 hover:text-red-300 hover:bg-red-500/15 disabled:opacity-40 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Privacy assurance note */}
        <div className="flex items-start gap-3 text-xs text-slate-500 leading-relaxed pt-2">
          <ShieldCheck className="w-4 h-4 text-blue-400/80 shrink-0 mt-0.5" />
          <p>
            Memories are strictly private to your authenticated account in Firestore. Passwords,
            API keys, access tokens, and sensitive numbers are automatically blocked and never saved
            as memories. Deleting a memory permanently removes it from storage and future replies.
          </p>
        </div>
      </div>
    </div>
  );
}
