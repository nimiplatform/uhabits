import {
  Archive,
  Check,
  ChevronLeft,
  ChevronRight,
  Flame,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Trophy,
  X,
} from 'lucide-react';
import { formatShortHeader, getStripDates } from '../uhabits/dates';
import { getLoopColor, hexToRgba } from '../uhabits/palette';
import {
  formatFrequencyLabel,
  type Habit,
  type HabitAnalytics,
  type IsoDate,
} from '../uhabits/types';
import { HabitStrengthRing } from './HabitStrengthRing';

export interface HabitDashboardProps {
  readonly habits: readonly Habit[];
  readonly analyticsById: Readonly<Record<string, HabitAnalytics>>;
  readonly todayIso: IsoDate;
  readonly stripEndDate: IsoDate;
  readonly isDark: boolean;
  readonly searchQuery: string;
  readonly selectedCategory: string;
  readonly showArchived: boolean;
  readonly onSearchChange: (value: string) => void;
  readonly onCategoryChange: (category: string) => void;
  readonly onToggleShowArchived: () => void;
  readonly onShiftStrip: (deltaDays: number) => void;
  readonly onResetStripToToday: () => void;
  readonly onToggleBooleanCell: (habitId: string, date: IsoDate) => void;
  readonly onOpenNumericCell: (habit: Habit, date: IsoDate) => void;
  readonly onSelectHabit: (habitId: string) => void;
  readonly onOpenCreateHabit: () => void;
}

function formatNumericAmount(amount: number): string {
  if (Number.isInteger(amount)) return String(amount);
  return amount.toFixed(1).replace(/\.0$/, '');
}

export function HabitDashboard({
  habits,
  analyticsById,
  todayIso,
  stripEndDate,
  isDark,
  searchQuery,
  selectedCategory,
  showArchived,
  onSearchChange,
  onCategoryChange,
  onToggleShowArchived,
  onShiftStrip,
  onResetStripToToday,
  onToggleBooleanCell,
  onOpenNumericCell,
  onSelectHabit,
  onOpenCreateHabit,
}: HabitDashboardProps) {
  const stripDates = getStripDates(stripEndDate, 5);
  const isAtToday = stripEndDate === todayIso;

  const categories = Array.from(
    new Set(habits.filter((h) => !h.archived).map((h) => h.category || 'General')),
  ).sort();
  const archivedCount = habits.filter((h) => h.archived).length;

  const query = searchQuery.trim().toLowerCase();
  const visibleHabits = habits
    .filter((habit) => {
      if (showArchived ? !habit.archived : habit.archived) return false;
      if (selectedCategory !== 'ALL' && (habit.category || 'General') !== selectedCategory) {
        return false;
      }
      if (query) {
        const hay = `${habit.name} ${habit.question} ${habit.category} ${habit.reminderNote}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    })
    .sort((a, b) => a.position - b.position);

  return (
    <section data-testid="uhabits-dashboard" className="space-y-4">
      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap" role="tablist" aria-label="Filter by category">
          <button
            type="button"
            data-testid="uhabits-category-ALL"
            onClick={() => onCategoryChange('ALL')}
            className="px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer"
            style={{
              backgroundColor:
                selectedCategory === 'ALL' ? '#1976D2' : 'var(--loop-surface)',
              color: selectedCategory === 'ALL' ? '#ffffff' : 'var(--loop-text-secondary)',
              border: `1px solid ${selectedCategory === 'ALL' ? '#1976D2' : 'var(--loop-border)'}`,
            }}
          >
            All ({habits.filter((h) => !h.archived).length})
          </button>
          {categories.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                data-testid={`uhabits-category-${cat}`}
                onClick={() => onCategoryChange(cat)}
                className="px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? '#1976D2' : 'var(--loop-surface)',
                  color: active ? '#ffffff' : 'var(--loop-text-secondary)',
                  border: `1px solid ${active ? '#1976D2' : 'var(--loop-border)'}`,
                }}
              >
                {cat}
              </button>
            );
          })}
          {archivedCount > 0 && (
            <button
              type="button"
              data-testid="uhabits-toggle-archived"
              onClick={onToggleShowArchived}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer"
              style={{
                backgroundColor: showArchived ? '#424242' : 'var(--loop-surface)',
                color: showArchived ? '#ffffff' : 'var(--loop-text-secondary)',
                border: `1px solid ${showArchived ? '#424242' : 'var(--loop-border)'}`,
              }}
            >
              <Archive className="w-3 h-3" />
              <span>Archived ({archivedCount})</span>
            </button>
          )}
        </div>

        <div className="relative w-full sm:w-60">
          <Search
            className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--loop-text-muted)' }}
          />
          <input
            type="search"
            data-testid="uhabits-search-input"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter habits..."
            aria-label="Filter habits"
            className="loop-input w-full pl-8 pr-3 py-1.5 rounded-full text-xs"
          />
        </div>
      </div>

      {/* Main Loop Habit Table Card */}
      <div className="loop-card rounded-2xl overflow-hidden">
        {/* Sticky 5-Day Date Strip Header */}
        <div
          className="px-4 py-2.5 border-b flex items-center justify-between gap-2"
          style={{
            backgroundColor: 'var(--loop-surface-subtle)',
            borderColor: 'var(--loop-border)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="text-[11px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--loop-text-muted)' }}
            >
              {showArchived ? 'Archived Habits' : 'Habit Strength & Check-ins'}
            </span>
            {!isAtToday && (
              <button
                type="button"
                data-testid="uhabits-strip-today-btn"
                onClick={onResetStripToToday}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#1976D2]/12 text-[#1976D2] dark:text-[#64B5F6] hover:bg-[#1976D2]/20 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Today</span>
              </button>
            )}
          </div>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              data-testid="uhabits-strip-newer-btn"
              disabled={isAtToday}
              onClick={() => onShiftStrip(5)}
              aria-label="Show newer 5 days"
              title="Newer 5 days"
              className="p-1.5 rounded-lg disabled:opacity-30 hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer disabled:cursor-not-allowed"
              style={{ color: 'var(--loop-text-secondary)' }}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="grid grid-cols-5 w-[270px] sm:w-[330px] text-center">
              {stripDates.map((date) => {
                const { weekday, day } = formatShortHeader(date);
                const isToday = date === todayIso;
                return (
                  <div
                    key={date}
                    data-testid={`uhabits-date-header-${date}`}
                    className="flex flex-col items-center leading-tight py-0.5"
                  >
                    <span
                      className="text-[10px] font-bold tracking-wider"
                      style={{
                        color: isToday ? (isDark ? '#64B5F6' : '#1976D2') : 'var(--loop-text-muted)',
                      }}
                    >
                      {weekday}
                    </span>
                    <span
                      className="text-xs font-bold tabular-nums mt-0.5"
                      style={{
                        color: isToday
                          ? isDark
                            ? '#64B5F6'
                            : '#1976D2'
                          : 'var(--loop-text-secondary)',
                      }}
                    >
                      {day}
                    </span>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              data-testid="uhabits-strip-older-btn"
              onClick={() => onShiftStrip(-5)}
              aria-label="Show earlier 5 days"
              title="Earlier 5 days"
              className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
              style={{ color: 'var(--loop-text-secondary)' }}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Habit Rows */}
        {visibleHabits.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-3">
            <p className="text-sm font-medium" style={{ color: 'var(--loop-text-secondary)' }}>
              {showArchived
                ? 'No archived habits.'
                : 'No habits match your current filter.'}
            </p>
            {!showArchived && (
              <button
                type="button"
                onClick={onOpenCreateHabit}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1976D2] hover:bg-[#1565C0] text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Create Habit</span>
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--loop-border)' }}>
            {visibleHabits.map((habit) => {
              const analytics = analyticsById[habit.id];
              const color = getLoopColor(habit.colorIndex, isDark);
              const strengthPct = analytics?.currentStrengthPct ?? 0;
              const currentStreak = analytics?.currentStreak ?? 0;
              const bestStreak = analytics?.bestStreak ?? 0;

              return (
                <div
                  key={habit.id}
                  data-testid={`uhabits-habit-row-${habit.id}`}
                  className="px-4 py-3 flex items-center justify-between gap-2 transition-colors hover:bg-[var(--loop-surface-hover)]"
                >
                  {/* Left: Ring + Habit Name + Frequency + Streaks (Click for Analytics) */}
                  <button
                    type="button"
                    data-testid={`uhabits-open-detail-${habit.id}`}
                    onClick={() => onSelectHabit(habit.id)}
                    className="flex items-center gap-3.5 min-w-0 flex-1 text-left group cursor-pointer focus:outline-none"
                  >
                    <HabitStrengthRing
                      strengthPct={strengthPct}
                      color={color}
                      size={40}
                      strokeWidth={4}
                      showLabel
                      testId={`uhabits-strength-ring-${habit.id}`}
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="text-[15px] font-semibold truncate group-hover:underline"
                          style={{ color }}
                        >
                          {habit.name}
                        </span>
                        <span
                          className="hidden md:inline-block shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded"
                          style={{
                            backgroundColor: hexToRgba(color, isDark ? 0.16 : 0.1),
                            color,
                          }}
                        >
                          {formatFrequencyLabel(habit.frequency)}
                        </span>
                      </div>

                      <div
                        className="flex items-center gap-2.5 mt-0.5 text-[11px] flex-wrap"
                        style={{ color: 'var(--loop-text-muted)' }}
                      >
                        {habit.type === 'measurable' && (
                          <span className="tabular-nums">
                            {habit.targetType === 'at_most' ? '≤' : '≥'} {habit.targetValue}{' '}
                            {habit.unit}
                          </span>
                        )}
                        <span
                          data-testid={`uhabits-current-streak-${habit.id}`}
                          className="inline-flex items-center gap-0.5 tabular-nums font-medium"
                          style={{
                            color: currentStreak > 0 ? color : 'var(--loop-text-muted)',
                          }}
                          title="Current streak"
                        >
                          <Flame className="w-3 h-3" />
                          <span>{currentStreak}d</span>
                        </span>
                        <span
                          data-testid={`uhabits-best-streak-${habit.id}`}
                          className="inline-flex items-center gap-0.5 tabular-nums"
                          title="Best streak"
                        >
                          <Trophy className="w-3 h-3" />
                          <span>Best {bestStreak}d</span>
                        </span>
                      </div>
                    </div>
                  </button>

                  {/* Right: 5-Day Scrolling Checkmark / Numeric Strip */}
                  <div className="flex items-center shrink-0 pr-7">
                    <div className="grid grid-cols-5 w-[270px] sm:w-[330px]">
                      {stripDates.map((date) => {
                        const computed = analytics?.computedEntries[date];
                        const raw = habit.entries[date];

                        if (habit.type === 'measurable') {
                          const isSkip = raw?.status === 'skip' || computed?.status === 'skip';
                          const hasVal = raw?.status === 'value' && raw.amount !== undefined;
                          const met = Boolean(computed?.completed && hasVal);
                          return (
                            <button
                              key={date}
                              type="button"
                              data-testid={`uhabits-cell-${habit.id}-${date}`}
                              onClick={() => onOpenNumericCell(habit, date)}
                              aria-label={`${habit.name} on ${date}: ${
                                isSkip
                                  ? 'skipped'
                                  : hasVal
                                    ? `${raw.amount} ${habit.unit}`
                                    : 'not logged'
                              }`}
                              className="h-11 mx-0.5 rounded-lg flex flex-col items-center justify-center leading-tight transition-colors hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                            >
                              {isSkip ? (
                                <Minus
                                  className="w-4 h-4"
                                  style={{ color: 'var(--loop-text-muted)' }}
                                />
                              ) : hasVal ? (
                                <>
                                  <span
                                    className="text-xs font-bold tabular-nums"
                                    style={{
                                      color: met ? color : 'var(--loop-text-secondary)',
                                    }}
                                  >
                                    {formatNumericAmount(raw.amount!)}
                                  </span>
                                  <span
                                    className="text-[10px] truncate max-w-[56px]"
                                    style={{
                                      color: met ? color : 'var(--loop-text-muted)',
                                    }}
                                  >
                                    {habit.unit}
                                  </span>
                                </>
                              ) : (
                                <span
                                  className="text-xs font-medium"
                                  style={{ color: 'var(--loop-text-muted)' }}
                                >
                                  ·
                                </span>
                              )}
                            </button>
                          );
                        }

                        // Boolean checkmark cell (Loop style: ✓ / soft ✓ for YES_AUTO / — for SKIP / × for NO)
                        const status: string = computed?.status ?? raw?.status ?? 'unknown';
                        const isManualYes = status === 'yes_manual' || status === 'yes';
                        const isAutoYes = status === 'yes_auto';
                        const isSkip = status === 'skip';
                        const isNo = status === 'no';

                        return (
                          <button
                            key={date}
                            type="button"
                            data-testid={`uhabits-cell-${habit.id}-${date}`}
                            data-status={status}
                            onClick={() => onToggleBooleanCell(habit.id, date)}
                            aria-label={`Toggle ${habit.name} on ${date} (currently ${status})`}
                            title="Click to cycle: Done → Skip → Missed"
                            className="h-11 mx-0.5 rounded-lg flex items-center justify-center transition-transform active:scale-90 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                          >
                            {isManualYes ? (
                              <Check className="w-5 h-5" style={{ color }} strokeWidth={2.75} />
                            ) : isAutoYes ? (
                              <Check
                                className="w-4 h-4"
                                style={{ color: hexToRgba(color, 0.42) }}
                                strokeWidth={2.5}
                              />
                            ) : isSkip ? (
                              <span
                                className="inline-flex items-center justify-center w-6 h-6 rounded-full"
                                style={{ backgroundColor: 'var(--loop-cell-empty)' }}
                                title="Skipped (strength preserved)"
                              >
                                <Minus
                                  className="w-3.5 h-3.5"
                                  style={{ color: 'var(--loop-text-secondary)' }}
                                  strokeWidth={2.5}
                                />
                              </span>
                            ) : isNo ? (
                              <X
                                className="w-4 h-4"
                                style={{ color: 'var(--loop-text-muted)', opacity: 0.65 }}
                                strokeWidth={2.25}
                              />
                            ) : (
                              <span
                                className="w-1.5 h-1.5 rounded-full"
                                style={{ backgroundColor: 'var(--loop-border-strong)' }}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Subtle Checkmark Legend */}
      <div
        className="flex items-center justify-between flex-wrap gap-2 px-1 text-[11px]"
        style={{ color: 'var(--loop-text-muted)' }}
      >
        <div className="flex items-center gap-4 flex-wrap">
          <span className="inline-flex items-center gap-1">
            <Check className="w-3.5 h-3.5 text-[#1976D2] dark:text-[#64B5F6]" strokeWidth={2.5} />
            <span>Done</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <Minus className="w-3.5 h-3.5" strokeWidth={2.5} />
            <span>Skip (freezes score)</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <X className="w-3.5 h-3.5" strokeWidth={2.25} />
            <span>Missed (gradual decay)</span>
          </span>
        </div>
        <span>Click any habit row for strength charts & 12-week heatmap</span>
      </div>
    </section>
  );
}
