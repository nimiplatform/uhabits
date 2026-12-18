interface HabitStrengthRingProps {
  readonly strengthPct: number;
  readonly color: string;
  readonly size?: number;
  readonly strokeWidth?: number;
  readonly showLabel?: boolean;
  readonly testId?: string;
}

export function HabitStrengthRing({
  strengthPct,
  color,
  size = 34,
  strokeWidth = 4,
  showLabel = false,
  testId,
}: HabitStrengthRingProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(strengthPct)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <div
      data-testid={testId}
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      aria-label={`Habit strength ${clamped}%`}
      title={`Habit Strength: ${clamped}%`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--loop-ring-track)"
          strokeWidth={strokeWidth}
        />
        {clamped > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
            className="transition-[stroke-dashoffset] duration-300"
          />
        )}
      </svg>
      {showLabel && (
        <span
          className="absolute inset-0 flex items-center justify-center font-bold tabular-nums"
          style={{
            color,
            fontSize: size >= 64 ? '0.95rem' : '0.68rem',
          }}
        >
          {clamped}%
        </span>
      )}
    </div>
  );
}
