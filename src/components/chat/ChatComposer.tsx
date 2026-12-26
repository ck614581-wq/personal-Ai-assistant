import { useEffect, type KeyboardEvent, type RefObject } from 'react';
import { ArrowUp, Loader2, Mic, Square } from 'lucide-react';
import type { RecordingStatus } from '../../hooks/useVoiceRecorder';
import { getVoiceCharacter, type NovaVoiceName } from '../../lib/voiceCharacters';
import { VoiceWaveform } from '../VoiceWaveform';

interface ChatComposerProps {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  text: string;
  isStreaming: boolean;
  recordingStatus: RecordingStatus;
  recordingLevel: number;
  recordingSeconds: number;
  activeVoice: NovaVoiceName;
  memoryEnabled: boolean;
  memoryCount: number;
  onTextChange: (value: string) => void;
  onSend: () => void;
  onStopStreaming: () => void;
  onStartMic: () => void;
  onCancelRecording: () => void;
  onFinishRecording: (mode: 'send' | 'insert') => void;
}

export function ChatComposer({
  textareaRef,
  text,
  isStreaming,
  recordingStatus,
  recordingLevel,
  recordingSeconds,
  activeVoice,
  memoryEnabled,
  memoryCount,
  onTextChange,
  onSend,
  onStopStreaming,
  onStartMic,
  onCancelRecording,
  onFinishRecording,
}: ChatComposerProps) {
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [text, textareaRef]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onSend();
    }
  };

  return (
    <div className="space-y-2">
      {recordingStatus === 'recording' ? (
        <div className="flex items-center gap-3 rounded-2xl bg-[#10131c] border border-blue-400/45 shadow-[0_0_24px_rgba(59,130,246,0.14)] px-3.5 py-2.5">
          <VoiceWaveform mode="listening" level={recordingLevel} bars={9} size="md" />
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium text-white">Listening...</div>
            <div className="text-xs text-slate-400 tabular-nums">
              {Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, '0')} ·
              Speak naturally
            </div>
          </div>
          <button
            type="button"
            onClick={onCancelRecording}
            className="px-3 py-2 rounded-xl text-xs font-medium text-slate-300 hover:text-white hover:bg-white/8 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onFinishRecording('insert')}
            className="hidden sm:inline-flex px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            To text
          </button>
          <button
            type="button"
            onClick={() => onFinishRecording('send')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-xs font-medium text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowUp className="w-3.5 h-3.5" />
            <span>Send</span>
          </button>
        </div>
      ) : recordingStatus === 'transcribing' || recordingStatus === 'requesting' ? (
        <div className="flex items-center gap-3 rounded-2xl bg-[#10131c] border border-violet-400/35 px-4 py-3">
          <Loader2 className="w-4 h-4 text-violet-300 animate-spin shrink-0" />
          <span className="text-sm text-slate-200 flex-1">
            {recordingStatus === 'requesting'
              ? 'Opening your microphone...'
              : 'Converting speech to text...'}
          </span>
          <button
            type="button"
            onClick={onCancelRecording}
            className="text-xs text-slate-400 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
        </div>
      ) : (
        <div className="flex items-end gap-2 rounded-2xl bg-[#10131c] border border-white/10 focus-within:border-blue-500/45 p-2 transition-colors">
          <button
            type="button"
            onClick={onStartMic}
            disabled={isStreaming}
            aria-label="Speak message"
            title="Speak instead of typing"
            className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-300 hover:text-blue-300 hover:bg-blue-500/12 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
          >
            <Mic className="w-5 h-5" />
          </button>

          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => onTextChange(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            maxLength={16000}
            placeholder="Message NOVA or tap the mic to speak..."
            aria-label="Message NOVA"
            className="flex-1 min-w-0 bg-transparent py-2.5 px-1 text-[0.95rem] text-slate-100 placeholder:text-slate-500 focus:outline-none resize-none max-h-44 leading-snug"
          />

          {isStreaming ? (
            <button
              type="button"
              onClick={onStopStreaming}
              aria-label="Stop generating"
              className="w-10 h-10 rounded-xl flex items-center justify-center bg-white/10 hover:bg-white/18 text-white transition-colors cursor-pointer shrink-0"
            >
              <Square className="w-4 h-4 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onSend}
              disabled={!text.trim()}
              aria-label="Send message"
              className="w-10 h-10 rounded-xl flex items-center justify-center bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-white transition-colors cursor-pointer shrink-0"
            >
              <ArrowUp className="w-5 h-5" />
            </button>
          )}
        </div>
      )}

      <div className="px-1 flex items-center justify-between text-[11px] text-slate-500">
        <span>Enter to send · Tap mic to speak</span>
        <span className="hidden sm:inline">
          {memoryEnabled && memoryCount > 0
            ? `${memoryCount} ${memoryCount === 1 ? 'memory' : 'memories'} active`
            : `Voice: ${getVoiceCharacter(activeVoice).name}`}
        </span>
      </div>
    </div>
  );
}
