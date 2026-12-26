import { PanelLeft, Phone, Volume2, VolumeX } from 'lucide-react';
import type { LiveConnectionState } from '../../hooks/useGeminiLive';
import type { AppView } from '../../types/nova';

interface AppHeaderProps {
  activeView: AppView;
  conversationTitle?: string;
  messageCount: number;
  hasActiveConversation: boolean;
  autoSpeak: boolean;
  isLiveActive: boolean;
  liveState: LiveConnectionState;
  liveMuted: boolean;
  onToggleSidebar: () => void;
  onToggleAutoSpeak: () => void;
  onOpenLive: () => void;
}

export function AppHeader({
  activeView,
  conversationTitle,
  messageCount,
  hasActiveConversation,
  autoSpeak,
  isLiveActive,
  liveState,
  liveMuted,
  onToggleSidebar,
  onToggleAutoSpeak,
  onOpenLive,
}: AppHeaderProps) {
  const title =
    activeView === 'memory'
      ? 'Memory dashboard'
      : activeView === 'settings'
      ? 'Assistant & roadmap'
      : conversationTitle || 'NOVA AI';

  const liveStatusLabel =
    liveState === 'speaking'
      ? 'Speaking'
      : liveState === 'thinking'
      ? 'Thinking'
      : liveMuted
      ? 'Muted'
      : 'Listening';

  return (
    <header className="h-16 px-4 sm:px-6 border-b border-white/8 flex items-center justify-between gap-4 shrink-0 bg-[#050508]/95 backdrop-blur-sm">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Toggle sidebar"
          className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/6 transition-colors cursor-pointer shrink-0"
        >
          <PanelLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0 flex items-center gap-2">
          <span className="font-display text-sm sm:text-base font-semibold text-white truncate">
            {title}
          </span>
          {activeView === 'chat' && hasActiveConversation && (
            <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap shrink-0 tabular-nums">
              · {messageCount} {messageCount === 1 ? 'message' : 'messages'}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleAutoSpeak}
          aria-pressed={autoSpeak}
          aria-label={autoSpeak ? 'Disable automatic spoken replies' : 'Enable automatic spoken replies'}
          title={autoSpeak ? 'Auto-speak on' : 'Auto-speak off'}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            autoSpeak
              ? 'bg-blue-500/18 border-blue-400/35 text-blue-200'
              : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/8 text-slate-300'
          }`}
        >
          {autoSpeak ? (
            <Volume2 className="w-3.5 h-3.5 text-blue-300 shrink-0" />
          ) : (
            <VolumeX className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          )}
          <span className="hidden sm:inline">{autoSpeak ? 'Voice on' : 'Voice off'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenLive}
          aria-label={isLiveActive ? 'Return to live conversation' : 'Start Conversation'}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            isLiveActive
              ? 'bg-gradient-to-r from-blue-600/25 to-violet-600/25 border-violet-400/45 text-white hover:from-blue-600/35 hover:to-violet-600/35'
              : 'bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 border-blue-400/25 text-white shadow-[0_4px_20px_rgba(59,130,246,0.22)]'
          }`}
        >
          <Phone className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">
            {isLiveActive ? `Live · ${liveStatusLabel}` : 'Start Conversation'}
          </span>
        </button>
      </div>
    </header>
  );
}
