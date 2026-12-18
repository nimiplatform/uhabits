import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Bell,
  Calendar,
  Edit3,
  Flame,
  Sparkles,
  Trash2,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  buildCalendarWeeks,
  formatCompactDate,
  parseIsoDate,
} from '../uhabits/dates';
import { getLoopColor, getLoopHeaderColor, hexToRgba } from '../uhabits/palette';
import {
  formatFrequencyLabel,
  type Habit,
  type HabitAnalytics,
  type IsoDate,
} from '../uhabits/types';
import { HabitStrengthRing } from './HabitStrengthRing';

export interface HabitDetailViewProps {
  readonly habit: Habit;
  readonly analytics: HabitAnalytics;
  readonly todayIso: IsoDate;
  readonly isDark: boolean;
  readonly onBack: () => void;
  readonly onEdit: () => void;
  readonly onToggleArchive: () => void;
  readonly onDelete: () => void;
  readonly onToggleBooleanDate: (date: IsoDate) => void;
  readonly onOpenNumericDate: (date: IsoDate) => void;
  readonly onOpenCoachForHabit: () => void;
}

const HEATMAP_DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function HabitDetailView({
  habit,
  analytics,
  todayIso,
  isDark,
  onBack,
  onEdit,
  onToggleArchive,
  onDelete,
  onToggleBooleanDate,
  onOpenNumericDate,
  onOpenCoachForHabit,
}: HabitDetailViewProps) {
  const [scoreRange, setScoreRange] = useState<'30d' | '84d'>('30d');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const color = getLoopColor(habit.colorIndex, isDark);
  const headerBg = getLoopHeaderColor(habit.colorIndex);
  const calendarWeeks = useMemo(() => buildCalendarWeeks(todayIso, 12), [todayIso]);

  const series = scoreRange === '30d' ? analytics.scoreHistory30d : analytics.scoreHistory84d;

  // Score chart SVG geometry
  const chartW = 640;
  const chartH = 210;
  const padL = 40;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;

  const points = useMemo(() => {
    if (series.length === 0) return [];
    const denom = Math.max(1, series.length - 1);
    return series.map((pt, idx) => ({
      x: padL + (idx / denom) * innerW,
      y: padT + (1 - Math.max(0, Math.min(1, pt.value))) * innerH,
      date: pt.date,
      pct: Math.round(pt.value * 100),
    }));
  }, [series, innerW, innerH]);

  const linePath = useMemo(() => {
    if (points.length === 0) return '';
    return points
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
  }, [points]);

  const areaPath = useMemo(() => {
    if (points.length === 0) return '';
    const first = points[0];
    const last = points[points.length - 1];
    const baseline = padT + innerH;
    return `${linePath} L ${last.x.toFixed(1)} ${baseline.toFixed(1)} L ${first.x.toFixed(1)} ${baseline.toFixed(1)} Z`;
  }, [linePath, points, innerH]);

  const activePoint = hoveredIdx !== null ? points[hoveredIdx] ?? null : points[points.length - 1] ?? null;
  const maxStreakLen = Math.max(1, ...analytics.bestStreaks.map((s) => s.length));
  const deltaPrefix = analytics.monthDeltaPct > 0 ? '+' : '';

  return (
    <section data-testid="uhabits-detail-view" className="space-y-5">
      {/* Iconic Loop Colored Header Banner */}
      <div
        className="rounded-2xl overflow-hidden shadow-sm text-white"
        style={{ backgroundColor: headerBg }}
      >
        <div className="px-5 py-4 flex items-start justify-between gap-4 flex-wrap">
          <div className="space-y-2 min-w-0 flex-1">
            <button
              type="button"
              data-testid="uhabits-detail-back-btn"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/90 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>All Habits</span>
            </button>

            <div>
              <h2 data-testid="uhabits-detail-title" className="text-2xl font-bold tracking-tight">
                {habit.name}
              </h2>
              {habit.question && (
                <p className="text-sm text-white/90 mt-0.5">{habit.question}</p>
              )}
            </div>

            <div className="flex items-center gap-3 flex-wrap text-xs text-white/90 pt-0.5">
              <span className="inline-flex items-center gap-1 bg-black/15 px-2.5 py-1 rounded-full font-medium">
                <Calendar className="w-3.5 h-3.5" />
                <span>{formatFrequencyLabel(habit.frequency)}</span>
              </span>
              {habit.type === 'measurable' && (
                <span className="bg-black/15 px-2.5 py-1 rounded-full font-medium">
                  Target: {habit.targetType === 'at_most' ? 'At most' : 'At least'}{' '}
                  {habit.targetValue} {habit.unit}
                </span>
              )}
              {(habit.reminderTime || habit.reminderNote) && (
                <span className="inline-flex items-center gap-1 bg-black/15 px-2.5 py-1 rounded-full">
                  <Bell className="w-3.5 h-3.5" />
                  <span>
                    {habit.reminderTime}
                    {habit.reminderTime && habit.reminderNote ? ' · ' : ''}
                    {habit.reminderNote}
                  </span>
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="uhabits-detail-coach-btn"
              onClick={onOpenCoachForHabit}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/18 hover:bg-white/28 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Coach</span>
            </button>
            <button
              type="button"
              data-testid="uhabits-detail-edit-btn"
              onClick={onEdit}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/18 hover:bg-white/28 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              data-testid="uhabits-detail-archive-btn"
              onClick={onToggleArchive}
              title={habit.archived ? 'Restore habit' : 'Archive habit'}
              className="p-2 rounded-lg bg-white/15 hover:bg-white/25 transition-colors cursor-pointer"
              aria-label={habit.archived ? 'Unarchive habit' : 'Archive habit'}
            >
              {habit.archived ? (
                <ArchiveRestore className="w-4 h-4" />
              ) : (
                <Archive className="w-4 h-4" />
              )}
            </button>
            {confirmDelete ? (
              <button
                type="button"
                data-testid="uhabits-detail-confirm-delete-btn"
                onClick={onDelete}
                className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-bold cursor-pointer"
              >
                Confirm Delete
              </button>
            ) : (
              <button
                type="button"
                data-testid="uhabits-detail-delete-btn"
                onClick={() => setConfirmDelete(true)}
                title="Delete habit"
                aria-label="Delete habit"
                className="p-2 rounded-lg bg-white/15 hover:bg-red-600/80 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Overview Metrics Card */}
      <div className="loop-card rounded-2xl p-5">
        <h3 className="text-sm font-bold mb-4" style={{ color }}>
          Overview
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 items-center">
          <div className="flex items-center gap-3">
            <HabitStrengthRing
              strengthPct={analytics.currentStrengthPct}
              color={color}
              size={64}
              strokeWidth={6}
              showLabel
              testId="uhabits-detail-strength-ring"
            />
            <div>
              <div className="text-xs font-medium" style={{ color: 'var(--loop-text-muted)' }}>
                Habit Strength
              </div>
              <div className="text-lg font-bold tabular-nums" style={{ color }}>
                {analytics.currentStrengthPct}%
              </div>
            </div>
          </div>

          <div>
            <div className="text-xs font-medium" style={{ color: 'var(--loop-text-muted)' }}>
              30-Day Change
            </div>
            <div
              className="text-lg font-bold tabular-nums flex items-center gap-1 mt-0.5"
              style={{ color }}
            >
              <TrendingUp className="w-4 h-4" />
              <span>
                {deltaPrefix}
                {analytics.monthDeltaPct}%
              </span>
            </div>
          </div>

          <div>
            <div className="text-xs font-medium" style={{ color: 'var(--loop-text-muted)' }}>
              Current Streak
            </div>
            <div className="text-lg font-bold tabular-nums flex items-center gap-1 mt-0.5">
              <Flame className="w-4 h-4" style={{ color }} />
              <span>{analytics.currentStreak}d</span>
            </div>
          </div>

          <div>
            <div className="text-xs font-medium" style={{ color: 'var(--loop-text-muted)' }}>
              Best Streak
            </div>
            <div className="text-lg font-bold tabular-nums flex items-center gap-1 mt-0.5">
              <Trophy className="w-4 h-4" style={{ color }} />
              <span>{analytics.bestStreak}d</span>
            </div>
          </div>

          <div>
            <div className="text-xs font-medium" style={{ color: 'var(--loop-text-muted)' }}>
              Total Completed
            </div>
            <div className="text-lg font-bold tabular-nums mt-0.5" style={{ color }}>
              {analytics.totalCompletions}
            </div>
          </div>
        </div>
      </div>

      {/* Card 1: Habit Strength History Line Chart */}
      <div data-testid="uhabits-score-chart" className="loop-card rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h3 className="text-sm font-bold" style={{ color }}>
              Habit Strength History
            </h3>
            <p className="text-xs" style={{ color: 'var(--loop-text-muted)' }}>
              {activePoint
                ? `${formatCompactDate(activePoint.date)}: ${activePoint.pct}% strength`
                : 'Exponential moving average score over time'}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {(['30d', '84d'] as const).map((range) => (
              <button
                key={range}
                type="button"
                data-testid={`uhabits-score-range-${range}`}
                onClick={() => {
                  setScoreRange(range);
                  setHoveredIdx(null);
                }}
                className="px-2.5 py-1 rounded-md text-xs font-semibold border cursor-pointer"
                style={{
                  borderColor: scoreRange === range ? color : 'var(--loop-border-strong)',
                  backgroundColor:
                    scoreRange === range ? hexToRgba(color, 0.14) : 'var(--loop-surface-subtle)',
                  color: scoreRange === range ? color : 'var(--loop-text-secondary)',
                }}
              >
                {range === '30d' ? '30 Days' : '12 Weeks'}
              </button>
            ))}
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="w-full h-auto min-w-[460px]"
            role="img"
            aria-label={`Habit strength line chart for ${habit.name}`}
            onMouseLeave={() => setHoveredIdx(null)}
          >
            {[0, 20, 40, 60, 80, 100].map((pct) => {
              const y = padT + (1 - pct / 100) * innerH;
              return (
                <g key={pct}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={chartW - padR}
                    y2={y}
                    stroke="var(--loop-border)"
                    strokeDasharray={pct === 0 ? undefined : '3 3'}
                    strokeWidth={1}
                  />
                  <text
                    x={padL - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    fill="var(--loop-text-muted)"
                    fontSize={10}
                  >
                    {pct}%
                  </text>
                </g>
              );
            })}

            {areaPath && <path d={areaPath} fill={hexToRgba(color, isDark ? 0.16 : 0.12)} />}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke={color}
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}

            {points.map((pt, idx) => {
              const showDot =
                scoreRange === '30d'
                  ? idx % 2 === 0 || idx === points.length - 1 || idx === hoveredIdx
                  : idx % 7 === 0 || idx === points.length - 1 || idx === hoveredIdx;
              const showXLabel =
                scoreRange === '30d'
                  ? idx % 5 === 0 || idx === points.length - 1
                  : idx % 14 === 0 || idx === points.length - 1;
              return (
                <g key={pt.date}>
                  {showDot && (
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={idx === hoveredIdx ? 5 : 3.2}
                      fill={color}
                      stroke="var(--loop-surface)"
                      strokeWidth={1.5}
                    />
                  )}
                  <rect
                    x={pt.x - innerW / Math.max(1, points.length) / 2}
                    y={padT}
                    width={Math.max(6, innerW / Math.max(1, points.length))}
                    height={innerH}
                    fill="transparent"
                    onMouseEnter={() => setHoveredIdx(idx)}
                  />
                  {showXLabel && (
                    <text
                      x={pt.x}
                      y={chartH - 8}
                      textAnchor="middle"
                      fill="var(--loop-text-muted)"
                      fontSize={10}
                    >
                      {formatCompactDate(pt.date)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Card 2: 12-Week Calendar Heatmap (Interactive) */}
      <div data-testid="uhabits-calendar-heatmap" className="loop-card rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h3 className="text-sm font-bold" style={{ color }}>
              12-Week Calendar
            </h3>
            <p className="text-xs" style={{ color: 'var(--loop-text-muted)' }}>
              Click any date cell to toggle or log an entry directly
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <div className="inline-flex flex-col gap-1 min-w-[420px]">
            {/* Month Labels */}
            <div className="flex items-center gap-1 pl-9">
              {calendarWeeks.map((col) => (
                <div
                  key={col.weekStart}
                  className="w-8 text-[10px] font-semibold truncate"
                  style={{ color: 'var(--loop-text-muted)' }}
                >
                  {col.monthLabel}
                </div>
              ))}
            </div>

            {/* 7 Rows (Sun..Sat) x 12 Columns */}
            {HEATMAP_DAY_LABELS.map((dayLabel, rowIdx) => (
              <div key={dayLabel} className="flex items-center gap-1">
                <span
                  className="w-8 text-[10px] font-medium text-right pr-1.5 shrink-0"
                  style={{ color: 'var(--loop-text-muted)' }}
                >
                  {dayLabel}
                </span>
                {calendarWeeks.map((col) => {
                  const iso = col.days[rowIdx];
                  if (!iso) {
                    return <div key={`${col.weekStart}-${rowIdx}`} className="w-8 h-7" />;
                  }
                  const computed = analytics.computedEntries[iso];
                  const raw = habit.entries[iso];
                  const dayNum = parseIsoDate(iso).day;

                  let bg = 'var(--loop-cell-empty)';
                  let textColor = 'var(--loop-text-muted)';
                  let title = `${iso}: not logged`;

                  if (computed?.status === 'skip' || raw?.status === 'skip') {
                    bg = hexToRgba(color, 0.16);
                    textColor = 'var(--loop-text-secondary)';
                    title = `${iso}: Skipped`;
                  } else if (habit.type === 'measurable') {
                    if (raw?.status === 'value' && raw.amount !== undefined) {
                      const ratio =
                        habit.targetType === 'at_most'
                          ? computed?.completed
                            ? 1
                            : 0.3
                          : habit.targetValue > 0
                            ? Math.min(1, raw.amount / habit.targetValue)
                            : 1;
                      if (computed?.completed) {
                        bg = color;
                        textColor = isDark ? '#1a1c20' : '#ffffff';
                      } else if (ratio > 0) {
                        bg = hexToRgba(color, 0.25 + ratio * 0.4);
                        textColor = 'var(--loop-text-primary)';
                      }
                      title = `${iso}: ${raw.amount} ${habit.unit}`;
                    }
                  } else if (computed?.status === 'yes_manual') {
                    bg = color;
                    textColor = isDark ? '#1a1c20' : '#ffffff';
                    title = `${iso}: Done`;
                  } else if (computed?.status === 'yes_auto') {
                    bg = hexToRgba(color, isDark ? 0.38 : 0.35);
                    textColor = 'var(--loop-text-primary)';
                    title = `${iso}: Rest day (frequency satisfied)`;
                  } else if (computed?.status === 'no') {
                    title = `${iso}: Missed`;
                  }

                  return (
                    <button
                      key={iso}
                      type="button"
                      data-testid={`uhabits-heatmap-cell-${iso}`}
                      title={title}
                      onClick={() =>
                        habit.type === 'measurable'
                          ? onOpenNumericDate(iso)
                          : onToggleBooleanDate(iso)
                      }
                      className="w-8 h-7 rounded-md text-[11px] font-semibold tabular-nums flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
                      style={{
                        backgroundColor: bg,
                        color: textColor,
                        outline: iso === todayIso ? `2px solid ${color}` : undefined,
                        outlineOffset: iso === todayIso ? '1px' : undefined,
                      }}
                    >
                      {dayNum}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Grid: Day-of-Week Bar Chart + Best Streaks Bar Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Card 3: Frequency / Day-of-Week Bar Chart */}
        <div data-testid="uhabits-weekday-chart" className="loop-card rounded-2xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold" style={{ color }}>
                Frequency by Day of Week
              </h3>
              <p className="text-xs" style={{ color: 'var(--loop-text-muted)' }}>
                {analytics.strongestDay && analytics.weakestDay
                  ? `Strongest: ${analytics.strongestDay.fullLabel} (${Math.round(
                      analytics.strongestDay.rate * 100,
                    )}%) · Dip: ${analytics.weakestDay.fullLabel} (${Math.round(
                      analytics.weakestDay.rate * 100,
                    )}%)`
                  : 'Completion consistency across weekdays'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2 items-end h-40 pt-4">
            {analytics.weekdayStats.map((stat) => {
              const pct = Math.round(stat.rate * 100);
              const barHeight = Math.max(6, Math.round(stat.rate * 108));
              const isWeakest =
                analytics.weakestDay &&
                stat.dayOfWeek === analytics.weakestDay.dayOfWeek &&
                pct < 100;
              return (
                <div
                  key={stat.shortLabel}
                  data-testid={`uhabits-weekday-bar-${stat.shortLabel}`}
                  className="flex flex-col items-center gap-1.5"
                >
                  <span
                    className="text-[11px] font-bold tabular-nums"
                    style={{ color: isWeakest ? 'var(--loop-text-secondary)' : color }}
                  >
                    {pct}%
                  </span>
                  <div className="w-full max-w-[36px] h-[108px] flex items-end justify-center">
                    <div
                      className="w-full rounded-t-md transition-all duration-300"
                      style={{
                        height: `${barHeight}px`,
                        backgroundColor: isWeakest
                          ? hexToRgba(color, 0.42)
                          : color,
                      }}
                      title={`${stat.fullLabel}: ${stat.completedCount}/${stat.trackedDays} (${pct}%)`}
                    />
                  </div>
                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: 'var(--loop-text-muted)' }}
                  >
                    {stat.shortLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Card 4: Best Streaks Horizontal Bar Chart */}
        <div data-testid="uhabits-streaks-chart" className="loop-card rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold" style={{ color }}>
              Best Streaks
            </h3>
            <p className="text-xs" style={{ color: 'var(--loop-text-muted)' }}>
              Longest uninterrupted runs of satisfied days
            </p>
          </div>

          {analytics.bestStreaks.length === 0 ? (
            <p className="text-xs py-8 text-center" style={{ color: 'var(--loop-text-muted)' }}>
              No streaks recorded yet. Check in today to start your first streak.
            </p>
          ) : (
            <div className="space-y-2.5">
              {analytics.bestStreaks.map((streak, idx) => {
                const widthPct = Math.max(14, Math.round((streak.length / maxStreakLen) * 100));
                const opacity = Math.max(0.35, 1 - idx * 0.14);
                return (
                  <div
                    key={`${streak.start}-${streak.end}`}
                    data-testid={`uhabits-streak-bar-${idx}`}
                    className="grid grid-cols-[72px_1fr_72px] items-center gap-2 text-xs"
                  >
                    <span
                      className="text-right tabular-nums text-[11px]"
                      style={{ color: 'var(--loop-text-muted)' }}
                    >
                      {formatCompactDate(streak.start)}
                    </span>
                    <div className="flex justify-center">
                      <div
                        className="h-7 rounded-md flex items-center justify-center font-bold tabular-nums text-xs transition-all"
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: hexToRgba(color, opacity),
                          color: isDark ? '#1a1c20' : '#ffffff',
                        }}
                      >
                        {streak.length}d
                      </div>
                    </div>
                    <span
                      className="text-left tabular-nums text-[11px]"
                      style={{ color: 'var(--loop-text-muted)' }}
                    >
                      {formatCompactDate(streak.end)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
