/**
 * Faithful port of Loop Habit Tracker's `EntryList.kt`, `StreakList.kt`,
 * and habit analytics calculations (`iSoron/uhabits`, GPLv3).
 */

import {
  addDays,
  daysBetween,
  getDayOfWeek,
  getMonthLength,
  getWeekdayFull,
  getWeekdayShort,
  parseIsoDate,
  startOfMonth,
  startOfWeek,
} from './dates';
import { getScoreSeries, recomputeHabitScores } from './score';
import {
  EntryValue,
  normalizeFrequency,
  type ComputedHabitEntry,
  type Frequency,
  type Habit,
  type HabitAnalytics,
  type HabitStreak,
  type IsoDate,
  type RawEntryStatus,
  type RawHabitEntry,
  type WeekdayStat,
} from './types';

interface Interval {
  begin: IsoDate;
  center: IsoDate;
  end: IsoDate;
}

/**
 * Matches `Entry.nextToggleValue(value, isSkipEnabled = true, areQuestionMarksEnabled = false)`:
 *   UNKNOWN / NO / YES_AUTO -> YES_MANUAL ('yes')
 *   YES_MANUAL ('yes')      -> SKIP ('skip')
 *   SKIP ('skip')           -> NO ('no')
 */
export function nextBooleanEntryStatus(
  currentStatus: RawEntryStatus | 'yes_auto' | undefined,
  options: { readonly isSkipEnabled?: boolean } = {},
): RawEntryStatus {
  const skipEnabled = options.isSkipEnabled ?? true;
  switch (currentStatus) {
    case 'yes':
      return skipEnabled ? 'skip' : 'no';
    case 'skip':
      return 'no';
    case 'no':
    case 'yes_auto':
    case 'unknown':
    default:
      return 'yes';
  }
}

function buildIntervals(
  freq: Frequency,
  sortedManualDatesNewestFirst: readonly IsoDate[],
): Interval[] {
  const num = freq.numerator;
  const den = freq.denominator;
  const intervals: Interval[] = [];

  for (let i = num - 1; i < sortedManualDatesNewestFirst.length; i += 1) {
    const begin = sortedManualDatesNewestFirst[i];
    const center = sortedManualDatesNewestFirst[i - num + 1];
    let size = den;
    if (den === 30 || den === 31) {
      const { year, month, day } = parseIsoDate(begin);
      const len = getMonthLength(year, month);
      if (day === len) {
        const nextDate = parseIsoDate(addDays(begin, 1));
        size = getMonthLength(nextDate.year, nextDate.month);
      } else {
        size = len;
      }
    }
    if (daysBetween(begin, center) < size) {
      const end = addDays(begin, size - 1);
      intervals.push({ begin, center, end });
    }
  }

  return intervals;
}

function snapIntervalsTogether(intervals: Interval[]): void {
  for (let i = 1; i < intervals.length; i += 1) {
    const curr = intervals[i];
    const next = intervals[i - 1];
    const gapNextToCurrent = daysBetween(next.begin, curr.end);
    const gapCenterToEnd = daysBetween(curr.center, curr.end);
    if (gapNextToCurrent >= 0) {
      const shift = Math.min(gapCenterToEnd, gapNextToCurrent + 1);
      intervals[i] = {
        begin: addDays(curr.begin, -shift),
        center: curr.center,
        end: addDays(curr.end, -shift),
      };
    }
  }
}

function periodStartForNumerical(date: IsoDate, frequency: Frequency): IsoDate {
  if (frequency.denominator <= 1) return date;
  if (frequency.denominator <= 7) return startOfWeek(date, 0);
  return startOfMonth(date);
}

/**
 * Recomputes `computedEntries` (with `YES_AUTO` for non-daily boolean habits and
 * period-level `completed` flags for measurable habits) matching `EntryList.kt`.
 */
export function recomputeHabitEntries(
  habit: Habit,
  todayIso: IsoDate,
): Readonly<Record<IsoDate, ComputedHabitEntry>> {
  const freq = normalizeFrequency(habit.frequency);
  const rawDates = Object.keys(habit.entries).sort((a, b) => daysBetween(a, b)); // newest-first
  const result: Record<IsoDate, ComputedHabitEntry> = {};

  if (habit.type === 'measurable') {
    if (rawDates.length > 0) {
      const oldest = rawDates[rawDates.length - 1];
      const newest = daysBetween(todayIso, rawDates[0]) > 0 ? rawDates[0] : todayIso;
      const span = daysBetween(oldest, newest);
      for (let i = 0; i <= span; i += 1) {
        const date = addDays(oldest, i);
        const raw = habit.entries[date];
        if (!raw || raw.status === 'unknown') {
          result[date] = {
            date,
            rawValue: EntryValue.UNKNOWN,
            status: 'unknown',
            amount: 0,
            completed: false,
            notes: raw?.notes ?? '',
          };
        } else if (raw.status === 'skip') {
          result[date] = {
            date,
            rawValue: EntryValue.SKIP,
            status: 'skip',
            amount: 0,
            completed: false,
            notes: raw.notes ?? '',
          };
        } else {
          const amount = Math.max(0, Number.isFinite(raw.amount) ? Number(raw.amount) : 0);
          result[date] = {
            date,
            rawValue: Math.round(amount * 1000),
            status: 'value',
            amount,
            completed: false,
            notes: raw.notes ?? '',
          };
        }
      }
    }

    // Period completion evaluation (EntryList.kt recomputeCompletion)
    const denominator = freq.denominator;
    const periodLength = denominator <= 1 ? 1 : denominator <= 7 ? 7 : 30;
    const dailyTarget = habit.targetValue / denominator;
    const baseTarget = denominator === periodLength ? habit.targetValue : dailyTarget * periodLength;

    const periods = new Map<IsoDate, ComputedHabitEntry[]>();
    for (const entry of Object.values(result)) {
      const pStart = periodStartForNumerical(entry.date, freq);
      const bucket = periods.get(pStart) ?? [];
      bucket.push(entry);
      periods.set(pStart, bucket);
    }

    const todayPeriodStart = periodStartForNumerical(todayIso, freq);
    if (!periods.has(todayPeriodStart)) {
      periods.set(todayPeriodStart, []);
    }

    for (const entries of periods.values()) {
      let periodSumMillis = 0;
      let skippedDays = 0;
      for (const e of entries) {
        if (e.status === 'skip') {
          skippedDays += 1;
        } else if (e.status === 'value') {
          periodSumMillis += Math.max(0, e.rawValue);
        }
      }
      const target = Math.max(0, baseTarget - dailyTarget * skippedDays);
      const met =
        habit.targetType === 'at_least'
          ? periodSumMillis / 1000 >= target
          : periodSumMillis / 1000 <= target;

      if (entries.length === 0 && met) {
        result[todayIso] = {
          date: todayIso,
          rawValue: EntryValue.UNKNOWN,
          status: 'unknown',
          amount: 0,
          completed: true,
          notes: '',
        };
      } else {
        for (const e of entries) {
          if (e.completed !== met) {
            result[e.date] = { ...e, completed: met };
          }
        }
      }
    }

    return result;
  }

  // Boolean habit path: interval building & snapping for non-daily schedules
  if (rawDates.length === 0) {
    return result;
  }

  const manualDatesNewestFirst = rawDates.filter((d) => habit.entries[d]?.status === 'yes');
  const intervals = buildIntervals(freq, manualDatesNewestFirst);
  snapIntervalsTogether(intervals);

  let minDate = rawDates[rawDates.length - 1];
  let maxDate = rawDates[0];
  for (const iv of intervals) {
    if (daysBetween(iv.begin, minDate) > 0) minDate = iv.begin;
    if (daysBetween(maxDate, iv.end) > 0) maxDate = iv.end;
  }

  // Mark YES_AUTO across intervals
  const autoDates = new Set<IsoDate>();
  for (const iv of intervals) {
    const len = daysBetween(iv.begin, iv.end);
    for (let i = 0; i <= len; i += 1) {
      autoDates.add(addDays(iv.begin, i));
    }
  }

  const span = daysBetween(minDate, maxDate);
  for (let i = 0; i <= span; i += 1) {
    const date = addDays(minDate, i);
    const raw: RawHabitEntry | undefined = habit.entries[date];
    const inInterval = autoDates.has(date);

    let status: ComputedHabitEntry['status'] = 'unknown';
    let rawValue: number = EntryValue.UNKNOWN;

    if (raw?.status === 'yes') {
      status = 'yes_manual';
      rawValue = EntryValue.YES_MANUAL;
    } else if (raw?.status === 'skip') {
      status = 'skip';
      rawValue = EntryValue.SKIP;
    } else if (inInterval) {
      status = 'yes_auto';
      rawValue = EntryValue.YES_AUTO;
    } else if (raw?.status === 'no') {
      status = 'no';
      rawValue = EntryValue.NO;
    }

    if (status !== 'unknown' || (raw?.notes && raw.notes.length > 0)) {
      const completed = status !== 'no' && status !== 'unknown';
      result[date] = {
        date,
        rawValue,
        status,
        amount: status === 'yes_manual' ? 1 : 0,
        completed,
        notes: raw?.notes ?? '',
      };
    }
  }

  return result;
}

/**
 * Computes all contiguous streaks up to `todayIso` matching `StreakList.kt`.
 */
export function computeHabitStreaks(
  computedEntries: Readonly<Record<IsoDate, ComputedHabitEntry>>,
  todayIso: IsoDate,
): HabitStreak[] {
  const completedDates = Object.values(computedEntries)
    .filter((entry) => entry.completed && daysBetween(entry.date, todayIso) >= 0)
    .map((entry) => entry.date)
    .sort((a, b) => daysBetween(a, b)); // newest-first

  if (completedDates.length === 0) return [];

  const streaks: HabitStreak[] = [];
  let begin = completedDates[0];
  let end = completedDates[0];

  for (let i = 1; i < completedDates.length; i += 1) {
    const current = completedDates[i];
    if (daysBetween(current, begin) === 1) {
      begin = current;
    } else {
      streaks.push({ start: begin, end, length: daysBetween(begin, end) + 1 });
      begin = current;
      end = current;
    }
  }
  streaks.push({ start: begin, end, length: daysBetween(begin, end) + 1 });
  return streaks;
}

export function getBestStreaks(streaks: readonly HabitStreak[], limit = 6): HabitStreak[] {
  return [...streaks]
    .sort((a, b) => {
      if (b.length !== a.length) return b.length - a.length;
      return daysBetween(a.end, b.end);
    })
    .slice(0, limit);
}

/**
 * Active streak length as of `todayIso`:
 * - If today is completed, returns the streak ending on today.
 * - If today has not been marked missed yet (pending/unknown) and yesterday ended a streak,
 *   returns that in-progress streak so the user sees their live streak before evening check-in.
 */
export function getCurrentStreakLength(
  streaks: readonly HabitStreak[],
  computedEntries: Readonly<Record<IsoDate, ComputedHabitEntry>>,
  todayIso: IsoDate,
): number {
  if (streaks.length === 0) return 0;
  const newest = streaks[0]; // streaks are produced newest-first
  if (newest.end === todayIso) {
    return newest.length;
  }
  const todayEntry = computedEntries[todayIso];
  const yesterdayIso = addDays(todayIso, -1);
  if (newest.end === yesterdayIso && todayEntry?.status !== 'no') {
    return newest.length;
  }
  return 0;
}

/**
 * Day-of-week breakdown (Mon..Sun display order) over the active lookback window (default 84 days / 12 weeks).
 */
export function computeWeekdayStats(
  habit: Habit,
  computedEntries: Readonly<Record<IsoDate, ComputedHabitEntry>>,
  todayIso: IsoDate,
  lookbackDays = 84,
): WeekdayStat[] {
  const knownDates = Object.keys(habit.entries);
  const earliestEntry =
    knownDates.length > 0
      ? knownDates.reduce((min, d) => (daysBetween(d, min) > 0 ? d : min), knownDates[0])
      : todayIso;
  const windowStartCandidate = addDays(todayIso, -(lookbackDays - 1));
  const from =
    daysBetween(earliestEntry, windowStartCandidate) > 0 ? windowStartCandidate : earliestEntry;

  const totalDays = Math.max(0, daysBetween(from, todayIso));
  const buckets = Array.from({ length: 7 }, (_, dow) => ({
    dayOfWeek: dow,
    completedCount: 0,
    trackedDays: 0,
    amountSum: 0,
  }));

  for (let i = 0; i <= totalDays; i += 1) {
    const date = addDays(from, i);
    const entry = computedEntries[date];
    if (entry?.status === 'skip') continue;

    const dow = getDayOfWeek(date);
    const bucket = buckets[dow];
    bucket.trackedDays += 1;

    if (habit.type === 'measurable') {
      if (entry?.status === 'value') {
        bucket.amountSum += entry.amount;
      }
      if (entry?.completed) {
        bucket.completedCount += 1;
      }
    } else if (entry?.status === 'yes_manual') {
      bucket.completedCount += 1;
    }
  }

  // Mon (1), Tue (2), Wed (3), Thu (4), Fri (5), Sat (6), Sun (0)
  const displayOrder = [1, 2, 3, 4, 5, 6, 0];
  return displayOrder.map((dow, orderIndex) => {
    const b = buckets[dow];
    return {
      orderIndex,
      dayOfWeek: dow,
      shortLabel: getWeekdayShort(dow),
      fullLabel: getWeekdayFull(dow),
      completedCount: b.completedCount,
      trackedDays: b.trackedDays,
      rate: b.trackedDays > 0 ? b.completedCount / b.trackedDays : 0,
      averageAmount: b.trackedDays > 0 ? b.amountSum / b.trackedDays : 0,
    };
  });
}

export function computeHabitAnalytics(habit: Habit, todayIso: IsoDate): HabitAnalytics {
  const computedEntries = recomputeHabitEntries(habit, todayIso);
  const knownDates = Object.keys(computedEntries);

  let from = todayIso;
  for (const d of knownDates) {
    if (daysBetween(d, from) > 0) from = d;
  }
  const to = todayIso;

  const scoresByDate = recomputeHabitScores({
    frequency: habit.frequency,
    isNumerical: habit.type === 'measurable',
    targetType: habit.targetType,
    targetValue: habit.targetValue,
    computedEntries,
    from,
    to,
  });

  const currentScore = scoresByDate[todayIso] ?? 0;
  const currentStrengthPct = Math.round(currentScore * 100);
  const thirtyDaysAgo = addDays(todayIso, -30);
  const score30dAgo = scoresByDate[thirtyDaysAgo] ?? 0;
  const monthDeltaPct = currentStrengthPct - Math.round(score30dAgo * 100);

  const streaks = computeHabitStreaks(computedEntries, todayIso);
  const bestStreaks = getBestStreaks(streaks, 6);
  const currentStreak = getCurrentStreakLength(streaks, computedEntries, todayIso);
  const bestStreak = bestStreaks[0]?.length ?? 0;

  let totalCompletions = 0;
  for (const entry of Object.values(computedEntries)) {
    if (daysBetween(entry.date, todayIso) < 0) continue;
    if (habit.type === 'measurable') {
      if (entry.completed) totalCompletions += 1;
    } else if (entry.status === 'yes_manual') {
      totalCompletions += 1;
    }
  }

  const weekdayStats = computeWeekdayStats(habit, computedEntries, todayIso, 84);
  const trackedWeekdays = weekdayStats.filter((w) => w.trackedDays > 0);
  const strongestDay =
    trackedWeekdays.length > 0
      ? trackedWeekdays.reduce((best, cur) => (cur.rate > best.rate ? cur : best), trackedWeekdays[0])
      : null;
  const weakestDay =
    trackedWeekdays.length > 0
      ? trackedWeekdays.reduce((worst, cur) => (cur.rate < worst.rate ? cur : worst), trackedWeekdays[0])
      : null;

  const todayEntry = computedEntries[todayIso];
  let todayStatus: HabitAnalytics['todayStatus'] = 'pending';
  if (todayEntry) {
    if (todayEntry.status === 'skip') {
      todayStatus = 'skipped';
    } else if (habit.type === 'measurable') {
      if (todayEntry.status === 'value') {
        todayStatus = todayEntry.completed ? 'completed' : 'missed';
      } else {
        todayStatus = 'pending';
      }
    } else if (todayEntry.status === 'yes_manual') {
      todayStatus = 'completed';
    } else if (todayEntry.status === 'yes_auto') {
      todayStatus = 'auto';
    } else if (todayEntry.status === 'no') {
      todayStatus = 'missed';
    }
  }

  const todayAmount =
    habit.type === 'measurable' && todayEntry?.status === 'value' ? todayEntry.amount : null;

  return {
    habitId: habit.id,
    today: todayIso,
    currentScore,
    currentStrengthPct,
    monthDeltaPct,
    totalCompletions,
    currentStreak,
    bestStreak,
    bestStreaks,
    scoresByDate,
    scoreHistory30d: getScoreSeries(scoresByDate, addDays(todayIso, -29), todayIso),
    scoreHistory84d: getScoreSeries(scoresByDate, addDays(todayIso, -83), todayIso),
    computedEntries,
    weekdayStats,
    strongestDay,
    weakestDay,
    todayStatus,
    todayAmount,
  };
}
