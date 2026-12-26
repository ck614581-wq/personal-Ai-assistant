import { useEffect, useRef } from 'react';
import {
  AlertCircle,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  X,
} from 'lucide-react';
import {
  FEMALE_VOICE_CHARACTERS,
  getVoiceCharacter,
  MALE_VOICE_CHARACTERS,
  type NovaVoiceName,
  type VoiceCharacter,
} from '../lib/voiceCharacters';
import type {
  LiveConnectionState,
  LiveTranscriptEntry,
} from '../hooks/useGeminiLive';

interface LiveVoiceOverlayProps {
  open: boolean;
  state: LiveConnectionState;
  muted: boolean;
  error: string | null;
  reconnecting: boolean;
  switchingVoice: boolean;
  entries: LiveTranscriptEntry[];
  draftUserText: string;
  draftAssistantText: string;
  inputLevel: number;
  outputLevel: number;
  sessionSeconds: number;
  selectedVoice: NovaVoiceName;
  onSelectVoice: (voice: NovaVoiceName) => void;
  onStart: () => void;
  onEnd: () => void;
  onToggleMute: () => void;
  onMinimize: () => void;
  onClearError: () => void;
}

const STATE_LABEL: Record<LiveConnectionState, string> = {
  disconnected: 'Disconnected',
  connecting: 'Connecting',
  listening: 'Listening',
  thinking: 'Thinking',
  speaking: 'Speaking',
  error: 'Connection issue',
};

const WAVE_WEIGHTS = [
  0.32, 0.56, 0.78, 0.45, 0.92, 1.0, 0.72, 0.96, 0.64, 0.88, 0.5, 0.84, 0.68, 0.95, 0.42, 0.6, 0.34,
];

function formatDuration(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function LiveVoiceOverlay({
  open,
  state,
  muted,
  error,
  reconnecting,
  switchingVoice,
  entries,
  draftUserText,
  draftAssistantText,
  inputLevel,
  outputLevel,
  sessionSeconds,
  selectedVoice,
  onSelectVoice,
  onStart,
  onEnd,
  onToggleMute,
  onMinimize,
  onClearError,
}: LiveVoiceOverlayProps) {
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [open, entries.length, draftUserText, draftAssistantText]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onMinimize();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onMinimize]);

  if (!open) return null;

  const isActive =
    state === 'connecting' || state === 'listening' || state === 'thinking' || state === 'speaking';
  const liveEnergy =
    state === 'speaking' ? outputLevel : state === 'listening' && !muted ? inputLevel : 0;

  const statusColor =
    state === 'speaking'
      ? 'text-violet-300'
      : state === 'listening'
      ? muted
        ? 'text-amber-300'
        : 'text-blue-300'
      : state === 'thinking'
      ? 'text-indigo-300'
      : state === 'error'
      ? 'text-red-300'
      : 'text-slate-400';

  const activeCharacter = getVoiceCharacter(selectedVoice);

  const statusText = reconnecting
    ? 'Reconnecting'
    : switchingVoice
    ? `Switching to ${activeCharacter.name}`
    : state === 'listening' && muted
    ? 'Microphone muted'
    : STATE_LABEL[state];

  const haloScale = 1 + liveEnergy * 0.55;
  const hasTranscript = entries.length > 0 || Boolean(draftUserText) || Boolean(draftAssistantText);

  const renderLiveVoicePill = (char: VoiceCharacter) => {
    const active = selectedVoice === char.geminiVoice;
    return (
      <button
        key={char.id}
        type="button"
        disabled={state === 'connecting'}
        onClick={() => onSelectVoice(char.geminiVoice)}
        title={`${char.name} — ${char.description}`}
        className={`inline-flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-xl border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
          active
            ? 'bg-gradient-to-r from-blue-600/25 to-violet-600/25 border-blue-400/50 text-white'
            : 'bg-white/[0.04] border-white/8 text-slate-300 hover:text-white hover:bg-white/[0.08]'
        }`}
      >
        <img
          src={char.avatar}
          alt=""
          className="w-6 h-6 rounded-lg object-cover shrink-0"
        />
        <span>{char.name}</span>
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050508]/96 backdrop-blur-xl flex flex-col text-slate-100"
      role="dialog"
      aria-modal="true"
      aria-label="NOVA Live Voice Assistant"
    >
      {/* Subtle atmospheric glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div
          className={`absolute left-1/2 top-[34%] -translate-x-1/2 -translate-y-1/2 w-[560px] h-[560px] rounded-full blur-[120px] transition-opacity duration-500 ${
            state === 'speaking'
              ? 'bg-violet-600/22 opacity-100'
              : state === 'listening' && !muted
              ? 'bg-blue-600/20 opacity-100'
              : 'bg-indigo-600/12 opacity-60'
          }`}
        />
      </div>

      {/* Top call bar */}
      <header className="relative z-10 h-16 px-4 sm:px-8 border-b border-white/8 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-display text-sm sm:text-base font-semibold text-white whitespace-nowrap shrink-0">
            NOVA Live
          </span>
          <span aria-hidden="true" className="text-slate-600 text-xs">
            ·
          </span>
          <span className={`text-xs sm:text-sm font-medium whitespace-nowrap ${statusColor}`}>
            {statusText}
          </span>
          {isActive && sessionSeconds > 0 && (
            <>
              <span aria-hidden="true" className="hidden sm:inline text-slate-600 text-xs">
                ·
              </span>
              <span className="hidden sm:inline text-xs text-slate-400 tabular-nums">
                {formatDuration(sessionSeconds)}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onMinimize}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <MessageSquare className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Back to chat</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (isActive) {
                onEnd();
              }
              onMinimize();
            }}
            aria-label="Close voice view"
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/6 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main centered voice stage + live transcript */}
      <main className="relative z-10 flex-1 min-h-0 flex flex-col lg:flex-row max-w-6xl w-full mx-auto px-5 sm:px-8 py-6 gap-8 overflow-hidden">
        {/* Orb & waveform centerpiece */}
        <section className="flex-1 flex flex-col items-center justify-center text-center min-h-[260px]">
          <div className="relative w-40 h-40 sm:w-48 sm:h-48 mb-7 flex items-center justify-center">
            {/* Outer reactive ring */}
            <div
              aria-hidden="true"
              className={`absolute inset-0 rounded-full border transition-transform duration-100 ${
                state === 'speaking'
                  ? 'border-violet-400/45'
                  : state === 'listening' && !muted
                  ? 'border-blue-400/45'
                  : 'border-white/10'
              }`}
              style={{ transform: `scale(${haloScale})` }}
            />
            <div
              aria-hidden="true"
              className={`absolute inset-4 rounded-full blur-2xl transition-transform duration-100 ${
                state === 'speaking'
                  ? 'bg-gradient-to-tr from-blue-500/40 to-violet-500/50'
                  : state === 'listening' && !muted
                  ? 'bg-gradient-to-tr from-blue-500/35 to-indigo-500/35'
                  : state === 'thinking'
                  ? 'bg-indigo-500/30 nova-orb-halo'
                  : 'bg-blue-600/15'
              }`}
              style={{ transform: `scale(${1 + liveEnergy * 0.35})` }}
            />
            <img
              src={activeCharacter.avatar}
              alt={`${activeCharacter.name} avatar`}
              className={`relative z-10 w-28 h-28 sm:w-32 sm:h-32 rounded-full object-cover ring-2 transition-shadow ${
                state === 'speaking'
                  ? 'ring-violet-400/70 shadow-[0_0_60px_rgba(139,92,246,0.45)]'
                  : state === 'listening' && !muted
                  ? 'ring-blue-400/70 shadow-[0_0_60px_rgba(59,130,246,0.4)]'
                  : 'ring-white/20'
              }`}
            />
          </div>

          {/* Real-time animated waveform driven directly by mic input / Gemini output energy */}
          <div className="h-14 flex items-center justify-center gap-1.5 mb-5" aria-hidden="true">
            {WAVE_WEIGHTS.map((weight, idx) => {
              let pct = 18;
              let colorClass = 'bg-white/20';

              if (state === 'speaking') {
                pct = Math.max(18, Math.min(100, Math.round((0.18 + outputLevel * 1.25) * weight * 100)));
                colorClass = 'bg-gradient-to-t from-blue-400 via-indigo-400 to-violet-400';
              } else if (state === 'listening' && !muted) {
                pct = Math.max(16, Math.min(100, Math.round((0.14 + inputLevel * 1.3) * weight * 100)));
                colorClass = 'bg-gradient-to-t from-blue-500 to-violet-400';
              } else if (state === 'thinking' || state === 'connecting') {
                return (
                  <span
                    key={idx}
                    className="w-1 rounded-full bg-indigo-400/70 nova-wave-bar"
                    style={{
                      height: `${Math.round(weight * 48)}%`,
                      animationDelay: `${idx * 65}ms`,
                      animationDuration: '1s',
                    }}
                  />
                );
              } else {
                pct = Math.max(14, Math.round(weight * 26));
              }

              return (
                <span
                  key={idx}
                  className={`w-1 rounded-full transition-[height] duration-75 ${colorClass}`}
                  style={{ height: `${pct}%` }}
                />
              );
            })}
          </div>

          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white mb-1.5">
            {switchingVoice
              ? `Switching to ${activeCharacter.name}...`
              : state === 'disconnected'
              ? `Talk naturally with ${activeCharacter.name}`
              : state === 'connecting'
              ? `Connecting ${activeCharacter.name}...`
              : state === 'listening'
              ? muted
                ? 'Microphone is muted'
                : `${activeCharacter.name} is listening`
              : state === 'thinking'
              ? 'Thinking...'
              : state === 'speaking'
              ? `${activeCharacter.name} is speaking`
              : 'Could not stay connected'}
          </h2>
          <p className="text-xs font-medium text-blue-300/90 mb-2">
            {activeCharacter.name} · {activeCharacter.tagline}
          </p>

          <p className="text-sm text-slate-400 max-w-sm leading-relaxed">
            {state === 'disconnected'
              ? 'Start a continuous hands-free call powered by Gemini Live. No Send button—just speak and interrupt anytime.'
              : state === 'speaking'
              ? 'Speak anytime to interrupt NOVA and steer the conversation naturally.'
              : state === 'listening'
              ? muted
                ? 'Unmute your microphone whenever you want to continue talking.'
                : 'Just talk normally—NOVA responds automatically when you pause.'
              : state === 'connecting'
              ? 'Requesting microphone permission and connecting a secure live audio stream.'
              : state === 'thinking'
              ? 'Preparing a natural spoken response.'
              : 'Check the message below and tap Start Conversation to reconnect.'}
          </p>

          {error && (
            <div
              role="alert"
              className="mt-5 max-w-md flex items-start gap-2.5 rounded-xl bg-red-500/10 border border-red-400/25 px-4 py-3 text-left text-xs text-red-200"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-300" />
              <span className="flex-1">{error}</span>
              <button
                type="button"
                onClick={onClearError}
                aria-label="Dismiss error"
                className="text-red-300 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </section>

        {/* Live conversation transcript panel */}
        <aside className="lg:w-[380px] shrink-0 flex flex-col rounded-2xl bg-[#0b0d14]/90 border border-white/8 overflow-hidden max-h-[38vh] lg:max-h-full">
          <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between shrink-0">
            <span className="text-xs font-medium text-slate-300">Live transcript</span>
            <span className="text-xs text-slate-500 tabular-nums">
              {entries.length} {entries.length === 1 ? 'turn' : 'turns'}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
            {!hasTranscript ? (
              <p className="text-xs text-slate-500 leading-relaxed text-center py-8">
                As you and NOVA speak, your live conversation transcript appears here and saves
                automatically to your chat history.
              </p>
            ) : (
              <>
                {entries.map((entry) => (
                  <div key={entry.id} className="space-y-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span
                        className={
                          entry.role === 'user'
                            ? 'font-medium text-blue-300'
                            : 'font-medium text-violet-300'
                        }
                      >
                        {entry.role === 'user' ? 'You' : activeCharacter.name}
                      </span>
                      {entry.interrupted && (
                        <span className="text-slate-500">· interrupted</span>
                      )}
                    </div>
                    <p className="text-sm text-slate-200 leading-relaxed">{entry.text}</p>
                  </div>
                ))}

                {draftUserText && (
                  <div className="space-y-1">
                    <span className="text-xs font-medium text-blue-300">You</span>
                    <p className="text-sm text-slate-300 italic leading-relaxed">{draftUserText}</p>
                  </div>
                )}

                {draftAssistantText && (
                  <div className="space-y-1">
                    <span className="text-xs font-medium text-violet-300">
                      {activeCharacter.name}
                    </span>
                    <p className="text-sm text-slate-200 leading-relaxed">{draftAssistantText}</p>
                  </div>
                )}
              </>
            )}
            <div ref={transcriptEndRef} />
          </div>
        </aside>
      </main>

      {/* Bottom full-duplex call controls */}
      <footer className="relative z-10 px-5 sm:px-8 py-5 border-t border-white/8 shrink-0">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          {/* Grouped Male & Female character voice selector (switchable anytime, including mid-call) */}
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 max-w-full">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] uppercase tracking-wider text-slate-500 mr-0.5">
                Male
              </span>
              {MALE_VOICE_CHARACTERS.map(renderLiveVoicePill)}
            </div>
            <div className="hidden sm:block h-5 w-px bg-white/10" aria-hidden="true" />
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] uppercase tracking-wider text-slate-500 mr-0.5">
                Female
              </span>
              {FEMALE_VOICE_CHARACTERS.map(renderLiveVoicePill)}
            </div>
          </div>

          {/* Primary call action buttons */}
          <div className="flex items-center gap-3">
            {!isActive ? (
              <button
                type="button"
                onClick={onStart}
                className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-2xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-sm font-semibold text-white shadow-[0_8px_32px_rgba(59,130,246,0.32)] transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                <Phone className="w-4 h-4 shrink-0" />
                <span>Start Conversation</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onToggleMute}
                  disabled={state === 'connecting'}
                  aria-pressed={muted}
                  className={`inline-flex items-center gap-2 px-5 py-3 rounded-2xl border text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
                    muted
                      ? 'bg-amber-500/18 border-amber-400/40 text-amber-200 hover:bg-amber-500/25'
                      : 'bg-white/[0.06] border-white/12 text-white hover:bg-white/[0.12]'
                  }`}
                >
                  {muted ? <MicOff className="w-4 h-4 shrink-0" /> : <Mic className="w-4 h-4 shrink-0" />}
                  <span>{muted ? 'Unmute Mic' : 'Mute Microphone'}</span>
                </button>

                <button
                  type="button"
                  onClick={onEnd}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-red-600 hover:bg-red-500 text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {state === 'connecting' ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <PhoneOff className="w-4 h-4 shrink-0" />
                  )}
                  <span>End Conversation</span>
                </button>
              </>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
