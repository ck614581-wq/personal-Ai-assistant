import { useEffect } from 'react';
import { Keyboard, Loader2, Mic, Pause, Play, Square, X } from 'lucide-react';
import { NovaAvatar } from './NovaAvatar';
import { VoiceWaveform } from './VoiceWaveform';
import {
  VOICE_OPTIONS,
  type NovaVoiceName,
  type PlaybackStatus,
} from '../hooks/useVoicePlayer';
import type { RecordingStatus } from '../hooks/useVoiceRecorder';

interface VoiceModalProps {
  open: boolean;
  onClose: () => void;
  recordingStatus: RecordingStatus;
  audioLevel: number;
  elapsedSeconds: number;
  recordingError: string | null;
  onStartSpeaking: () => void;
  onStopAndSend: () => void;
  onCancelRecording: () => void;
  isGeneratingReply: boolean;
  playbackStatus: PlaybackStatus;
  playbackError: string | null;
  onPausePlayback: () => void;
  onResumePlayback: () => void;
  onStopPlayback: () => void;
  lastUserTranscript: string | null;
  lastAssistantPreview: string | null;
  selectedVoice: NovaVoiceName;
  onSelectVoice: (voice: NovaVoiceName) => void;
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function VoiceModal({
  open,
  onClose,
  recordingStatus,
  audioLevel,
  elapsedSeconds,
  recordingError,
  onStartSpeaking,
  onStopAndSend,
  onCancelRecording,
  isGeneratingReply,
  playbackStatus,
  playbackError,
  onPausePlayback,
  onResumePlayback,
  onStopPlayback,
  lastUserTranscript,
  lastAssistantPreview,
  selectedVoice,
  onSelectVoice,
}: VoiceModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isRecording = recordingStatus === 'recording';
  const isRequestingMic = recordingStatus === 'requesting';
  const isTranscribing = recordingStatus === 'transcribing';
  const isSpeaking = playbackStatus === 'playing';
  const isPaused = playbackStatus === 'paused';
  const isLoadingAudio = playbackStatus === 'loading';

  const statusHeadline = isRecording
    ? 'Listening to you'
    : isRequestingMic
    ? 'Opening microphone'
    : isTranscribing
    ? 'Transcribing your voice'
    : isGeneratingReply
    ? 'NOVA is thinking'
    : isLoadingAudio
    ? 'Preparing natural voice'
    : isSpeaking
    ? 'NOVA is speaking'
    : isPaused
    ? 'Playback paused'
    : 'Voice conversation';

  const statusSub = isRecording
    ? `Tap Stop & send when you finish speaking · ${formatTimer(elapsedSeconds)}`
    : isTranscribing
    ? 'Converting your speech into accurate text...'
    : isGeneratingReply
    ? 'Generating a reply with your full conversation context...'
    : isLoadingAudio
    ? `Synthesizing audio with ${selectedVoice}...`
    : isSpeaking
    ? 'Pause or stop anytime, or switch back to typing.'
    : 'Speak naturally—your words stay inside your active chat history.';

  const haloScale = isRecording ? 1 + audioLevel * 0.5 : isSpeaking ? 1.16 : 1;
  const waveMode = isRecording
    ? 'listening'
    : isSpeaking
    ? 'speaking'
    : isTranscribing || isGeneratingReply || isLoadingAudio
    ? 'loading'
    : 'idle';

  const displayError = recordingError || playbackError;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-3xl bg-[#0b0d14] border border-white/10 p-6 sm:p-8 text-center shadow-2xl relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Switch back to typing"
          className="absolute right-5 top-5 p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/6 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Animated central orb */}
        <div className="relative w-32 h-32 mx-auto mt-2 mb-5 flex items-center justify-center">
          <div
            aria-hidden="true"
            className={`absolute inset-0 rounded-full blur-2xl transition-transform duration-100 ${
              isRecording
                ? 'bg-gradient-to-tr from-blue-500/45 via-indigo-500/35 to-violet-500/50'
                : isSpeaking
                ? 'bg-gradient-to-tr from-blue-500/40 via-indigo-500/35 to-violet-500/45 nova-orb-halo'
                : 'bg-gradient-to-tr from-blue-600/20 via-indigo-500/15 to-violet-600/25'
            }`}
            style={{ transform: `scale(${haloScale})` }}
          />
          <NovaAvatar
            size="xl"
            className={`relative z-10 transition-shadow ${
              isRecording || isSpeaking
                ? 'ring-blue-400/50 shadow-[0_0_50px_rgba(99,102,241,0.38)]'
                : 'ring-white/15'
            }`}
          />
        </div>

        {/* Dynamic waveform */}
        <div className="mb-4 flex justify-center">
          <VoiceWaveform mode={waveMode} level={audioLevel} bars={11} size="lg" />
        </div>

        <h2 id="voice-modal-title" className="font-display text-xl font-semibold text-white mb-1.5">
          {statusHeadline}
        </h2>
        <p className="text-sm text-slate-400 leading-relaxed mb-5 tabular-nums">{statusSub}</p>

        {/* Live transcript & response preview */}
        {(lastUserTranscript || lastAssistantPreview) && (
          <div className="mb-6 rounded-2xl bg-[#10131c] border border-white/8 p-4 text-left space-y-2.5 max-h-40 overflow-y-auto">
            {lastUserTranscript && (
              <div>
                <div className="text-[11px] font-medium text-blue-300 mb-0.5">You said</div>
                <p className="text-sm text-slate-200 leading-snug">{lastUserTranscript}</p>
              </div>
            )}
            {lastAssistantPreview && (
              <div className={lastUserTranscript ? 'pt-2.5 border-t border-white/8' : ''}>
                <div className="text-[11px] font-medium text-violet-300 mb-0.5">NOVA</div>
                <p className="text-sm text-slate-300 leading-snug line-clamp-4">
                  {lastAssistantPreview}
                </p>
              </div>
            )}
          </div>
        )}

        {displayError && (
          <p
            role="alert"
            className="mb-5 text-xs text-red-200 bg-red-500/10 border border-red-400/25 rounded-xl px-3.5 py-2.5"
          >
            {displayError}
          </p>
        )}

        {/* Primary interactive controls */}
        <div className="flex flex-wrap items-center justify-center gap-3 mb-6">
          {isRecording ? (
            <>
              <button
                type="button"
                onClick={onStopAndSend}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-sm font-medium text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop & send</span>
              </button>
              <button
                type="button"
                onClick={onCancelRecording}
                className="px-4 py-3 rounded-xl text-sm text-slate-300 hover:text-white hover:bg-white/6 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
            </>
          ) : isRequestingMic || isTranscribing || isGeneratingReply || isLoadingAudio ? (
            <button
              type="button"
              disabled
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/8 text-sm font-medium text-slate-300 whitespace-nowrap shrink-0"
            >
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>
                {isTranscribing
                  ? 'Transcribing...'
                  : isGeneratingReply
                  ? 'Thinking...'
                  : isLoadingAudio
                  ? 'Preparing audio...'
                  : 'Opening mic...'}
              </span>
            </button>
          ) : isSpeaking ? (
            <>
              <button
                type="button"
                onClick={onPausePlayback}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-white/16 text-sm font-medium text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Pause className="w-4 h-4" />
                <span>Pause</span>
              </button>
              <button
                type="button"
                onClick={onStopPlayback}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl text-sm text-slate-300 hover:text-red-300 hover:bg-red-500/12 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop</span>
              </button>
            </>
          ) : isPaused ? (
            <>
              <button
                type="button"
                onClick={onResumePlayback}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-sm font-medium text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4" />
                <span>Resume</span>
              </button>
              <button
                type="button"
                onClick={onStopPlayback}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl text-sm text-slate-300 hover:text-red-300 hover:bg-red-500/12 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop</span>
              </button>
              <button
                type="button"
                onClick={onStartSpeaking}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-white/8 hover:bg-white/14 text-sm text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Mic className="w-4 h-4" />
                <span>Speak again</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onStartSpeaking}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-sm font-semibold text-white transition-colors shadow-[0_8px_28px_rgba(59,130,246,0.28)] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Mic className="w-4 h-4" />
              <span>Tap to speak</span>
            </button>
          )}
        </div>

        {/* Voice selector & switch to typing */}
        <div className="pt-5 border-t border-white/8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-white/[0.04] overflow-x-auto max-w-full">
            {VOICE_OPTIONS.map((v) => (
              <button
                key={v.name}
                type="button"
                onClick={() => onSelectVoice(v.name)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  selectedVoice === v.name
                    ? 'bg-white/12 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Keyboard className="w-3.5 h-3.5" />
            <span>Switch to typing</span>
          </button>
        </div>
      </div>
    </div>
  );
}
