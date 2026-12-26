import { AlertCircle, Brain, Mic, MicOff, Pause, PhoneOff, Play, Square, X } from 'lucide-react';
import type { LiveConnectionState } from '../../hooks/useGeminiLive';
import type { PlaybackStatus } from '../../hooks/useVoicePlayer';
import { getVoiceCharacter, type NovaVoiceName } from '../../lib/voiceCharacters';
import type { MemoryActivityNotice } from '../../types/nova';
import { VoiceWaveform } from '../VoiceWaveform';

interface MemoryNoticeListProps {
  notices: MemoryActivityNotice[];
  onManage: () => void;
  onDismiss: (id: string) => void;
}

export function MemoryNoticeList({ notices, onManage, onDismiss }: MemoryNoticeListProps) {
  if (notices.length === 0) return null;
  return (
    <div className="space-y-2">
      {notices.map((notice) => (
        <div
          key={notice.id}
          className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
            notice.kind === 'blocked'
              ? 'bg-amber-500/10 border-amber-400/25 text-amber-200'
              : 'bg-[#10131c] border-violet-400/25 text-slate-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Brain className="w-3.5 h-3.5 text-violet-300 shrink-0" />
            <span className="font-medium shrink-0">{notice.label}</span>
            {notice.content && (
              <span className="text-slate-400 truncate">· {notice.content}</span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {notice.kind !== 'blocked' && (
              <button
                type="button"
                onClick={onManage}
                className="text-blue-300 hover:text-white font-medium cursor-pointer whitespace-nowrap"
              >
                Manage
              </button>
            )}
            <button
              type="button"
              onClick={() => onDismiss(notice.id)}
              aria-label="Dismiss memory notice"
              className="text-slate-500 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

interface InlineErrorBannerProps {
  message: string;
  label?: string;
  onDismiss: () => void;
}

export function InlineErrorBanner({ message, label = 'Dismiss error', onDismiss }: InlineErrorBannerProps) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-xl bg-red-500/10 border border-red-400/25 px-3.5 py-2.5 text-xs text-red-200"
    >
      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-300" />
      <span className="flex-1">{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={label}
        className="text-red-300 hover:text-white cursor-pointer shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

interface MiniLiveCallBarProps {
  state: LiveConnectionState;
  muted: boolean;
  reconnecting: boolean;
  inputLevel: number;
  outputLevel: number;
  onOpen: () => void;
  onToggleMute: () => void;
  onEnd: () => void;
}

export function MiniLiveCallBar({
  state,
  muted,
  reconnecting,
  inputLevel,
  outputLevel,
  onOpen,
  onToggleMute,
  onEnd,
}: MiniLiveCallBarProps) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-gradient-to-r from-blue-950/60 to-violet-950/60 border border-violet-400/35 px-3.5 py-2.5">
      <button
        type="button"
        onClick={onOpen}
        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
      >
        <VoiceWaveform
          mode={
            state === 'speaking'
              ? 'speaking'
              : state === 'listening' && !muted
              ? 'listening'
              : state === 'thinking' || state === 'connecting'
              ? 'loading'
              : 'idle'
          }
          level={state === 'speaking' ? outputLevel : inputLevel}
          bars={7}
          size="sm"
        />
        <span className="text-xs sm:text-sm font-medium text-white truncate">
          {reconnecting
            ? 'Reconnecting live call...'
            : state === 'connecting'
            ? 'Connecting to NOVA Live...'
            : state === 'speaking'
            ? 'NOVA is speaking · Tap to open'
            : state === 'thinking'
            ? 'NOVA is thinking...'
            : muted
            ? 'Live call muted'
            : 'Live call listening · Tap to open'}
        </span>
      </button>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            muted
              ? 'text-amber-300 bg-amber-500/15 hover:bg-amber-500/25'
              : 'text-slate-300 hover:text-white hover:bg-white/10'
          }`}
        >
          {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={onEnd}
          aria-label="End Conversation"
          className="p-1.5 rounded-lg text-red-300 hover:text-white hover:bg-red-500/25 transition-colors cursor-pointer"
        >
          <PhoneOff className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

interface SpeakingPlaybackBarProps {
  status: PlaybackStatus;
  voice: NovaVoiceName;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
}

export function SpeakingPlaybackBar({
  status,
  voice,
  onPause,
  onResume,
  onStop,
}: SpeakingPlaybackBarProps) {
  const charName = getVoiceCharacter(voice).name;
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-[#10131c] border border-blue-400/25 px-3.5 py-2">
      <div className="flex items-center gap-2.5 min-w-0">
        <VoiceWaveform
          mode={status === 'playing' ? 'speaking' : status === 'loading' ? 'loading' : 'idle'}
          bars={7}
          size="sm"
        />
        <span className="text-xs text-slate-200 truncate">
          {status === 'loading'
            ? `Preparing ${charName}'s voice...`
            : status === 'playing'
            ? `${charName} is speaking`
            : 'Spoken reply paused'}
        </span>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {status === 'playing' ? (
          <button
            type="button"
            onClick={onPause}
            aria-label="Pause speaking"
            className="p-1.5 rounded-lg text-blue-300 hover:text-white hover:bg-white/8 transition-colors cursor-pointer"
          >
            <Pause className="w-3.5 h-3.5" />
          </button>
        ) : status === 'paused' ? (
          <button
            type="button"
            onClick={onResume}
            aria-label="Resume speaking"
            className="p-1.5 rounded-lg text-violet-300 hover:text-white hover:bg-white/8 transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
          </button>
        ) : null}
        <button
          type="button"
          onClick={onStop}
          aria-label="Stop speaking"
          className="p-1.5 rounded-lg text-slate-400 hover:text-red-300 hover:bg-red-500/12 transition-colors cursor-pointer"
        >
          <Square className="w-3.5 h-3.5 fill-current" />
        </button>
      </div>
    </div>
  );
}
