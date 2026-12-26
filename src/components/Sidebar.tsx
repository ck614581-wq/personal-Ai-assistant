import { useMemo, useState } from 'react';
import {
  Brain,
  Check,
  LogOut,
  MessageSquarePlus,
  Pencil,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { NovaAvatar } from './NovaAvatar';
import type { AppView, Conversation, UserProfile } from '../types/nova';

interface SidebarProps {
  open: boolean;
  onCloseMobile: () => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  activeView: AppView;
  memoryCount: number;
  profile: UserProfile | null;
  userEmail?: string | null;
  userPhoto?: string | null;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => Promise<void>;
  onRequestDeleteConversation: (conversation: Conversation) => void;
  onSelectView: (view: AppView) => void;
  onSignOut: () => void;
}

function getDateGroup(timestampMs: number): string {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const startOfWeek = startOfToday - 7 * 24 * 60 * 60 * 1000;

  if (timestampMs >= startOfToday) return 'Today';
  if (timestampMs >= startOfYesterday) return 'Yesterday';
  if (timestampMs >= startOfWeek) return 'Previous 7 days';
  return 'Older';
}

const GROUP_ORDER = ['Today', 'Yesterday', 'Previous 7 days', 'Older'];

export function Sidebar({
  open,
  onCloseMobile,
  conversations,
  activeConversationId,
  activeView,
  memoryCount,
  profile,
  userEmail,
  userPhoto,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onRequestDeleteConversation,
  onSelectView,
  onSignOut,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [savingRename, setSavingRename] = useState(false);

  const grouped = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? conversations.filter(
          (c) =>
            c.title.toLowerCase().includes(q) ||
            (c.summary && c.summary.toLowerCase().includes(q))
        )
      : conversations;

    const buckets: Record<string, Conversation[]> = {};
    for (const conv of filtered) {
      const group = getDateGroup(conv.updatedAtMs);
      if (!buckets[group]) buckets[group] = [];
      buckets[group].push(conv);
    }
    return GROUP_ORDER.filter((g) => buckets[g]?.length).map((label) => ({
      label,
      items: buckets[label],
    }));
  }, [conversations, searchQuery]);

  const startRename = (conv: Conversation) => {
    setEditingId(conv.id);
    setEditingTitle(conv.title);
  };

  const cancelRename = () => {
    setEditingId(null);
    setEditingTitle('');
  };

  const commitRename = async () => {
    if (!editingId) return;
    const trimmed = editingTitle.trim();
    if (!trimmed) {
      cancelRename();
      return;
    }
    setSavingRename(true);
    try {
      await onRenameConversation(editingId, trimmed);
      setEditingId(null);
      setEditingTitle('');
    } finally {
      setSavingRename(false);
    }
  };

  const displayName = profile?.displayName || userEmail?.split('@')[0] || 'Personal Account';
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <>
      {/* Mobile backdrop */}
      {open && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-30 bg-black/70 backdrop-blur-xs lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-[280px] shrink-0 bg-[#0b0d14] border-r border-white/8 flex flex-col transition-transform duration-200 ease-out ${
          open ? 'translate-x-0' : '-translate-x-full lg:hidden'
        }`}
      >
        {/* Brand header */}
        <div className="flex items-center justify-between px-4 h-16 shrink-0">
          <button
            type="button"
            onClick={() => {
              onSelectView('chat');
              onCloseMobile();
            }}
            className="flex items-center gap-2.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 rounded-lg pr-2"
          >
            <NovaAvatar size="sm" />
            <span className="font-display text-base font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
              NOVA AI
            </span>
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close sidebar"
            className="lg:hidden p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/6 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* New chat + search */}
        <div className="px-3 pb-3 space-y-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onCloseMobile();
            }}
            className="w-full h-10 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600/90 to-violet-600/90 hover:from-blue-500 hover:to-violet-500 text-sm font-medium text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <MessageSquarePlus className="w-4 h-4 shrink-0" />
            <span>New chat</span>
          </button>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search chats"
              aria-label="Search conversations"
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-white/[0.04] border border-white/8 text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-blue-500/50 transition-colors"
            />
          </div>
        </div>

        {/* Conversation history list */}
        <nav aria-label="Conversation history" className="flex-1 overflow-y-auto px-2.5 pb-4">
          {grouped.length === 0 ? (
            <div className="px-3 py-8 text-center">
              <p className="text-xs text-slate-500 leading-relaxed">
                {searchQuery.trim()
                  ? 'No conversations match your search.'
                  : 'Your conversations will appear here automatically.'}
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {grouped.map((group) => (
                <div key={group.label}>
                  <div className="px-2.5 pb-1.5 text-xs font-medium text-slate-500">
                    {group.label}
                  </div>
                  <div className="space-y-0.5">
                    {group.items.map((conv) => {
                      const isActive = activeView === 'chat' && conv.id === activeConversationId;
                      const isEditing = editingId === conv.id;

                      if (isEditing) {
                        return (
                          <div
                            key={conv.id}
                            className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-white/[0.07] border border-blue-500/40"
                          >
                            <input
                              type="text"
                              value={editingTitle}
                              onChange={(e) => setEditingTitle(e.target.value)}
                              autoFocus
                              maxLength={120}
                              disabled={savingRename}
                              aria-label="Rename conversation"
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void commitRename();
                                } else if (e.key === 'Escape') {
                                  cancelRename();
                                }
                              }}
                              className="flex-1 min-w-0 bg-transparent text-sm text-white focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => void commitRename()}
                              disabled={savingRename}
                              aria-label="Save name"
                              className="p-1 rounded text-blue-300 hover:bg-white/10 cursor-pointer shrink-0"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={cancelRename}
                              disabled={savingRename}
                              aria-label="Cancel rename"
                              className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={conv.id}
                          className={`group flex items-center gap-1 rounded-lg px-2.5 py-2 transition-colors ${
                            isActive
                              ? 'bg-gradient-to-r from-blue-500/18 to-violet-500/14 text-white ring-1 ring-blue-400/25'
                              : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSelectConversation(conv.id);
                              onCloseMobile();
                            }}
                            className="flex-1 min-w-0 text-left text-sm truncate cursor-pointer focus-visible:outline-none"
                          >
                            {conv.title}
                          </button>
                          <div
                            className={`flex items-center gap-0.5 shrink-0 transition-opacity ${
                              isActive ? 'opacity-100' : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                startRename(conv);
                              }}
                              aria-label={`Rename ${conv.title}`}
                              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onRequestDeleteConversation(conv);
                              }}
                              aria-label={`Delete ${conv.title}`}
                              className="p-1.5 rounded-md text-slate-400 hover:text-red-300 hover:bg-red-500/15 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </nav>

        {/* Secondary navigation: Memory & Capabilities */}
        <div className="px-2.5 py-2.5 border-t border-white/8 space-y-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              onSelectView('memory');
              onCloseMobile();
            }}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeView === 'memory'
                ? 'bg-violet-500/18 text-white ring-1 ring-violet-400/30'
                : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Brain className="w-4 h-4 text-violet-400 shrink-0" />
              <span>Memory</span>
            </span>
            <span className="text-xs text-slate-400 tabular-nums">{memoryCount}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectView('settings');
              onCloseMobile();
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeView === 'settings'
                ? 'bg-blue-500/18 text-white ring-1 ring-blue-400/30'
                : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
            }`}
          >
            <Settings2 className="w-4 h-4 text-blue-400 shrink-0" />
            <span>Assistant & roadmap</span>
          </button>
        </div>

        {/* Account footer */}
        <div className="p-3 border-t border-white/8 flex items-center gap-2.5 shrink-0">
          {userPhoto ? (
            <img
              src={userPhoto}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover ring-1 ring-white/15 shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-600/80 to-violet-600/80 flex items-center justify-center text-xs font-semibold text-white shrink-0">
              {initials || 'N'}
            </div>
          )}
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium text-slate-100 truncate">{displayName}</div>
            <div className="text-xs text-slate-500 truncate">{userEmail || 'Private account'}</div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            title="Sign out"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/6 transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>
    </>
  );
}
