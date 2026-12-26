interface VoiceWaveformProps {
  mode: 'speaking' | 'listening' | 'loading' | 'idle';
  /** Normalized microphone amplitude 0..1 when listening */
  level?: number;
  bars?: number;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const HEIGHT_SCALE: Record<NonNullable<VoiceWaveformProps['size']>, number> = {
  sm: 14,
  md: 24,
  lg: 40,
};

const BAR_WIDTH: Record<NonNullable<VoiceWaveformProps['size']>, string> = {
  sm: 'w-[2px]',
  md: 'w-[3px]',
  lg: 'w-[4px]',
};

const BAR_WEIGHTS = [0.45, 0.72, 1, 0.85, 0.62, 0.94, 0.68, 0.42, 0.78, 0.54, 0.88, 0.5];

export function VoiceWaveform({
  mode,
  level = 0,
  bars = 7,
  size = 'sm',
  className = '',
}: VoiceWaveformProps) {
  const maxPx = HEIGHT_SCALE[size];
  const barWidth = BAR_WIDTH[size];
  const items = Array.from({ length: bars }, (_, idx) => BAR_WEIGHTS[idx % BAR_WEIGHTS.length]);

  return (
    <div
      className={`inline-flex items-center justify-center gap-[3px] ${className}`}
      style={{ height: `${maxPx}px` }}
      aria-hidden="true"
    >
      {items.map((weight, idx) => {
        if (mode === 'listening') {
          const dynamicPct = Math.max(22, Math.min(100, Math.round((0.18 + level * 1.15) * weight * 100)));
          return (
            <span
              key={idx}
              className={`${barWidth} rounded-full bg-gradient-to-t from-blue-500 to-violet-400 transition-[height] duration-75`}
              style={{ height: `${dynamicPct}%` }}
            />
          );
        }

        if (mode === 'speaking') {
          return (
            <span
              key={idx}
              className={`${barWidth} rounded-full bg-gradient-to-t from-blue-400 via-indigo-400 to-violet-400 nova-wave-bar`}
              style={{
                height: `${Math.round(weight * 100)}%`,
                animationDelay: `${idx * 90}ms`,
                animationDuration: `${0.75 + (idx % 3) * 0.18}s`,
              }}
            />
          );
        }

        if (mode === 'loading') {
          return (
            <span
              key={idx}
              className={`${barWidth} rounded-full bg-blue-400/60 nova-wave-bar`}
              style={{
                height: '45%',
                animationDelay: `${idx * 120}ms`,
                animationDuration: '1.15s',
              }}
            />
          );
        }

        return (
          <span
            key={idx}
            className={`${barWidth} rounded-full bg-white/25`}
            style={{ height: `${Math.max(24, Math.round(weight * 48))}%` }}
          />
        );
      })}
    </div>
  );
}
