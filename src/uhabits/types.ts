/**
 * Core domain types faithfully adapted from Loop Habit Tracker (iSoron/uhabits, GPLv3).
 */

export type IsoDate = string; // YYYY-MM-DD in local calendar

export type HabitType = 'boolean' | 'measurable';

export type NumericalTargetType = 'at_least' | 'at_most';

export type ThemeMode = 'auto' | 'light' | 'dark';

export interface Frequency {
  readonly numerator: number;
  readonly denominator: number;
}

/**
 * Matches upstream `org.isoron.uhabits.core.models.Entry` constants.
 */
export const EntryValue = {
  UNKNOWN: -1,
  NO: 0,
  YES_AUTO: 1,
  YES_MANUAL: 2,
  SKIP: 3,
} as const;

export type BooleanEntryValue =
  | typeof EntryValue.UNKNOWN
  | typeof EntryValue.NO
  | typeof EntryValue.YES_AUTO
  | typeof EntryValue.YES_MANUAL
  | typeof EntryValue.SKIP;

/**
 * Stored raw entry for a single date.
 * - For boolean habits: `status` is 'yes' | 'no' | 'skip' | 'unknown'.
 * - For measurable habits: `status` is 'value' (with numeric `amount >= 0`) | 'skip' | 'unknown'.
 */
export type RawEntryStatus = 'yes' | 'no' | 'skip' | 'unknown' | 'value';

export interface RawHabitEntry {
  readonly status: RawEntryStatus;
  readonly amount?: number;
  readonly notes?: string;
}

export interface ComputedHabitEntry {
  readonly date: IsoDate;
  /** For boolean habits: EntryValue constant. For measurable: amount in millis, or SKIP/UNKNOWN. */
  readonly rawValue: number;
  readonly status: 'yes_manual' | 'yes_auto' | 'no' | 'skip' | 'unknown' | 'value';
  readonly amount: number;
  readonly completed: boolean;
  readonly notes: string;
}

export interface HabitScore {
  readonly date: IsoDate;
  /** Habit strength in [0.0, 1.0]. */
  readonly value: number;
}

export interface HabitStreak {
  readonly start: IsoDate;
  readonly end: IsoDate;
  readonly length: number;
}

export interface WeekdayStat {
  /** 0 = Mon, 1 = Tue, ..., 6 = Sun (display order) */
  readonly orderIndex: number;
  /** JS/Loop dayOfWeek: 0 = Sun, 1 = Mon, ..., 6 = Sat */
  readonly dayOfWeek: number;
  readonly shortLabel: string;
  readonly fullLabel: string;
  readonly completedCount: number;
  readonly trackedDays: number;
  readonly rate: number; // 0..1
  readonly averageAmount: number;
}

export interface Habit {
  readonly id: string;
  readonly name: string;
  readonly question: string;
  readonly description: string;
  readonly category: string;
  readonly type: HabitType;
  readonly colorIndex: number; // 0..19 matching Loop PaletteColor
  readonly frequency: Frequency;
  readonly targetValue: number;
  readonly targetType: NumericalTargetType;
  readonly unit: string;
  readonly reminderTime: string; // e.g. "07:30" or ""
  readonly reminderNote: string; // e.g. "Right after pouring morning coffee"
  readonly archived: boolean;
  readonly position: number;
  readonly createdAt: IsoDate;
  readonly entries: Readonly<Record<IsoDate, RawHabitEntry>>;
}

export interface HabitAnalytics {
  readonly habitId: string;
  readonly today: IsoDate;
  readonly currentScore: number; // 0..1
  readonly currentStrengthPct: number; // 0..100 integer
  readonly monthDeltaPct: number; // delta vs 30 days ago in percentage points
  readonly totalCompletions: number;
  readonly currentStreak: number;
  readonly bestStreak: number;
  readonly bestStreaks: readonly HabitStreak[];
  readonly scoresByDate: Readonly<Record<IsoDate, number>>;
  readonly scoreHistory30d: readonly HabitScore[];
  readonly scoreHistory84d: readonly HabitScore[];
  readonly computedEntries: Readonly<Record<IsoDate, ComputedHabitEntry>>;
  readonly weekdayStats: readonly WeekdayStat[];
  readonly strongestDay: WeekdayStat | null;
  readonly weakestDay: WeekdayStat | null;
  readonly todayStatus: 'completed' | 'auto' | 'skipped' | 'missed' | 'pending';
  readonly todayAmount: number | null;
}

export interface UhabitsState {
  readonly version: 1;
  readonly theme: ThemeMode;
  readonly habits: readonly Habit[];
}

export function normalizeFrequency(freq: Frequency): Frequency {
  const num = Math.max(1, Math.trunc(freq.numerator));
  const den = Math.max(1, Math.trunc(freq.denominator));
  if (num >= den) {
    return { numerator: 1, denominator: 1 };
  }
  return { numerator: num, denominator: den };
}

export function formatFrequencyLabel(freq: Frequency): string {
  const n = normalizeFrequency(freq);
  if (n.numerator === 1 && n.denominator === 1) return 'Every day';
  if (n.numerator === 1 && n.denominator === 2) return 'Every other day';
  if (n.numerator === 1 && n.denominator === 7) return 'Once a week';
  if (n.denominator === 7) return `${n.numerator}× / week`;
  if (n.numerator === 1 && n.denominator === 30) return 'Once a month';
  if (n.denominator === 30) return `${n.numerator}× / month`;
  if (n.numerator === 1) return `Every ${n.denominator} days`;
  return `${n.numerator}× in ${n.denominator} days`;
}
