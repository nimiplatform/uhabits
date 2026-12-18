import type { IsoDate } from './types';

const MS_PER_DAY = 86_400_000;

const SHORT_WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;
const FULL_WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function parseIsoDate(iso: IsoDate): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) {
    throw new Error(`Invalid ISO date: ${iso}`);
  }
  return {
    year: Number.parseInt(match[1], 10),
    month: Number.parseInt(match[2], 10),
    day: Number.parseInt(match[3], 10),
  };
}

export function isValidIsoDate(value: string): value is IsoDate {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const { year, month, day } = parseIsoDate(value);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

export function toIsoDateParts(year: number, month: number, day: number): IsoDate {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayIso(now: Date = new Date()): IsoDate {
  return toIsoDateParts(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function isoToEpochDay(iso: IsoDate): number {
  const { year, month, day } = parseIsoDate(iso);
  return Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
}

export function epochDayToIso(epochDay: number): IsoDate {
  const d = new Date(epochDay * MS_PER_DAY);
  return toIsoDateParts(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function addDays(iso: IsoDate, delta: number): IsoDate {
  return epochDayToIso(isoToEpochDay(iso) + delta);
}

/**
 * Signed days from `from` to `to`: positive if `to` is newer than `from`.
 */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  return isoToEpochDay(to) - isoToEpochDay(from);
}

/**
 * 0 = Sunday, 1 = Monday, ..., 6 = Saturday.
 */
export function getDayOfWeek(iso: IsoDate): number {
  const { year, month, day } = parseIsoDate(iso);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function getWeekdayShort(dayOfWeek: number): string {
  return SHORT_WEEKDAYS[((dayOfWeek % 7) + 7) % 7];
}

export function getWeekdayFull(dayOfWeek: number): string {
  return FULL_WEEKDAYS[((dayOfWeek % 7) + 7) % 7];
}

export function getMonthLength(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function startOfWeek(iso: IsoDate, firstWeekday = 0): IsoDate {
  const dow = getDayOfWeek(iso);
  const offset = (dow - firstWeekday + 7) % 7;
  return addDays(iso, -offset);
}

export function startOfMonth(iso: IsoDate): IsoDate {
  const { year, month } = parseIsoDate(iso);
  return toIsoDateParts(year, month, 1);
}

export function formatShortHeader(iso: IsoDate): { weekday: string; day: string; month: string } {
  const { month, day } = parseIsoDate(iso);
  return {
    weekday: getWeekdayShort(getDayOfWeek(iso)),
    day: String(day),
    month: SHORT_MONTHS[month - 1],
  };
}

export function formatCompactDate(iso: IsoDate): string {
  const { month, day } = parseIsoDate(iso);
  return `${SHORT_MONTHS[month - 1]} ${day}`;
}

export function formatFullDate(iso: IsoDate): string {
  const { year, month, day } = parseIsoDate(iso);
  return `${SHORT_MONTHS[month - 1]} ${day}, ${year}`;
}

/**
 * Returns `count` consecutive dates ending at `endIso` (newest-first, matching Loop's dashboard header).
 */
export function getStripDates(endIso: IsoDate, count = 5): IsoDate[] {
  const dates: IsoDate[] = [];
  for (let i = 0; i < count; i += 1) {
    dates.push(addDays(endIso, -i));
  }
  return dates;
}

export interface CalendarWeekColumn {
  readonly weekStart: IsoDate;
  readonly monthLabel: string;
  readonly days: readonly (IsoDate | null)[]; // length 7: Sun..Sat
}

/**
 * Builds a 12-week calendar matrix (Sun..Sat rows x N week columns, oldest left -> newest right)
 * matching Loop Habit Tracker's History Calendar.
 */
export function buildCalendarWeeks(todayIso: IsoDate, weekCount = 12): CalendarWeekColumn[] {
  const currentWeekStart = startOfWeek(todayIso, 0); // Sunday
  const columns: CalendarWeekColumn[] = [];
  let prevMonth = -1;

  for (let w = weekCount - 1; w >= 0; w -= 1) {
    const weekStart = addDays(currentWeekStart, -w * 7);
    const { month } = parseIsoDate(weekStart);
    const monthLabel = month !== prevMonth ? SHORT_MONTHS[month - 1] : '';
    prevMonth = month;

    const days: (IsoDate | null)[] = [];
    for (let d = 0; d < 7; d += 1) {
      const candidate = addDays(weekStart, d);
      days.push(daysBetween(candidate, todayIso) < 0 ? null : candidate);
    }
    columns.push({ weekStart, monthLabel, days });
  }

  return columns;
}
