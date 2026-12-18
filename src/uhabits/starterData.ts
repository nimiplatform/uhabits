import { addDays, getDayOfWeek, getTodayIso } from './dates';
import { clampColorIndex } from './palette';
import {
  normalizeFrequency,
  type Frequency,
  type Habit,
  type HabitType,
  type IsoDate,
  type NumericalTargetType,
  type RawHabitEntry,
  type UhabitsState,
} from './types';

export interface CreateHabitInput {
  readonly id?: string;
  readonly name: string;
  readonly question?: string;
  readonly description?: string;
  readonly category?: string;
  readonly type?: HabitType;
  readonly colorIndex?: number;
  readonly frequency?: Frequency;
  readonly targetValue?: number;
  readonly targetType?: NumericalTargetType;
  readonly unit?: string;
  readonly reminderTime?: string;
  readonly reminderNote?: string;
  readonly position?: number;
  readonly createdAt?: IsoDate;
  readonly entries?: Readonly<Record<IsoDate, RawHabitEntry>>;
}

export function createHabitRecord(input: CreateHabitInput, todayIso: IsoDate = getTodayIso()): Habit {
  const type: HabitType = input.type === 'measurable' ? 'measurable' : 'boolean';
  const name = input.name.trim() || 'Untitled Habit';
  const frequency = normalizeFrequency(input.frequency ?? { numerator: 1, denominator: 1 });
  const targetValue =
    type === 'measurable' && Number.isFinite(input.targetValue)
      ? Math.max(0.1, Number(input.targetValue))
      : type === 'measurable'
        ? 1
        : 0;

  return {
    id:
      input.id ??
      `habit-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    question:
      input.question?.trim() ||
      (type === 'measurable'
        ? `How much ${name.toLowerCase()} did you log today?`
        : `Did you complete ${name.toLowerCase()} today?`),
    description: input.description?.trim() ?? '',
    category: input.category?.trim() || 'General',
    type,
    colorIndex: clampColorIndex(input.colorIndex ?? 8),
    frequency,
    targetValue,
    targetType: input.targetType === 'at_most' ? 'at_most' : 'at_least',
    unit: type === 'measurable' ? input.unit?.trim() || 'units' : '',
    reminderTime: input.reminderTime?.trim() ?? '',
    reminderNote: input.reminderNote?.trim() ?? '',
    archived: false,
    position: input.position ?? 0,
    createdAt: input.createdAt ?? todayIso,
    entries: input.entries ? { ...input.entries } : {},
  };
}

/**
 * Generates 30 days of realistic habit history relative to `todayIso`
 * so Habit Strength rings, score curves, 12-week heatmaps, day-of-week charts,
 * and AI Habit Coach analysis look authentic on cold start.
 */
export function buildStarterHabits(todayIso: IsoDate = getTodayIso()): Habit[] {
  const createdAt = addDays(todayIso, -29);

  // 1. Morning Meditation (Daily Boolean, Pink #15) — Strong ~74%, steady routine with 1 skip & 3 misses
  const meditationEntries: Record<IsoDate, RawHabitEntry> = {};
  const medMissOffsets = new Set([26, 17, 11]);
  const medSkipOffsets = new Set([14]);
  for (let offset = 29; offset >= 0; offset -= 1) {
    const date = addDays(todayIso, -offset);
    if (medSkipOffsets.has(offset)) {
      meditationEntries[date] = { status: 'skip', notes: 'Early flight morning' };
    } else if (medMissOffsets.has(offset)) {
      meditationEntries[date] = { status: 'no' };
    } else {
      meditationEntries[date] = { status: 'yes' };
    }
  }

  // 2. Drink Water (Daily Measurable AT_LEAST 2.0 L, Cyan #9) — Realistic variation 1.3..2.5 L
  const waterEntries: Record<IsoDate, RawHabitEntry> = {};
  const waterSeries = [
    2.2, 2.0, 1.8, 2.4, 2.1, 1.6, 2.3, 2.0, 2.2, 1.9,
    2.5, 2.1, 2.0, 1.5, 2.2, 2.3, 2.0, 1.4, 2.1, 2.4,
    2.0, 2.2, 1.7, 2.3, 2.1, 2.0, 1.9, 2.4, 2.2, 2.1,
  ];
  for (let offset = 29; offset >= 0; offset -= 1) {
    const date = addDays(todayIso, -offset);
    const idx = 29 - offset;
    waterEntries[date] = { status: 'value', amount: waterSeries[idx] };
  }

  // 3. Read Books (Daily Measurable AT_LEAST 30 pages, Orange #2) — Noticeable weekend drop-off
  const readingEntries: Record<IsoDate, RawHabitEntry> = {};
  const weekdayPages = [32, 40, 28, 35, 45, 30, 38, 24, 36, 42];
  for (let offset = 29; offset >= 0; offset -= 1) {
    const date = addDays(todayIso, -offset);
    const dow = getDayOfWeek(date);
    if (dow === 5 || dow === 6) {
      // Fri/Sat nights often lighter reading
      const light = offset % 2 === 0 ? 12 : 0;
      readingEntries[date] = { status: 'value', amount: light };
    } else if (offset === 0) {
      readingEntries[date] = { status: 'value', amount: 34 };
    } else {
      const pages = weekdayPages[(29 - offset) % weekdayPages.length];
      readingEntries[date] = { status: 'value', amount: pages };
    }
  }

  // 4. Strength Training (3x/week Boolean, Teal #8) — Mon/Wed/Fri pattern demonstrating YES_AUTO smoothing
  const strengthEntries: Record<IsoDate, RawHabitEntry> = {};
  for (let offset = 29; offset >= 0; offset -= 1) {
    const date = addDays(todayIso, -offset);
    const dow = getDayOfWeek(date);
    if (dow === 1 || dow === 3 || dow === 5) {
      if (offset === 12) {
        strengthEntries[date] = { status: 'skip', notes: 'Recovery day' };
      } else if (offset === 19) {
        strengthEntries[date] = { status: 'no' };
      } else {
        strengthEntries[date] = { status: 'yes' };
      }
    }
  }

  // 5. Deep Work Block (5x/week Boolean, Blue #11) — Weekday focus, natural weekend rest
  const deepWorkEntries: Record<IsoDate, RawHabitEntry> = {};
  for (let offset = 29; offset >= 0; offset -= 1) {
    const date = addDays(todayIso, -offset);
    const dow = getDayOfWeek(date);
    if (dow >= 1 && dow <= 5) {
      if (offset === 22 || offset === 9) {
        deepWorkEntries[date] = { status: 'no' };
      } else if (offset === 0) {
        // Leave today unchecked on one habit so user can enjoy clicking their first check-in!
      } else {
        deepWorkEntries[date] = { status: 'yes' };
      }
    }
  }

  // 6. Limit Late Caffeine (Daily Measurable AT_MOST 1 cup, Deep Purple #13)
  const caffeineEntries: Record<IsoDate, RawHabitEntry> = {};
  const caffeineSeries = [
    0, 1, 0, 0, 2, 1, 0, 0, 1, 0,
    1, 2, 0, 0, 1, 0, 0, 1, 2, 0,
    0, 1, 0, 0, 1, 0, 0, 1, 0, 0,
  ];
  for (let offset = 29; offset >= 0; offset -= 1) {
    const date = addDays(todayIso, -offset);
    const idx = 29 - offset;
    caffeineEntries[date] = { status: 'value', amount: caffeineSeries[idx] };
  }

  return [
    createHabitRecord(
      {
        id: 'habit-meditate',
        name: 'Morning Meditation',
        question: 'Did you meditate for at least 10 minutes today?',
        description: 'Quiet breathing session before checking messages.',
        category: 'Mindfulness',
        type: 'boolean',
        colorIndex: 15, // Pink
        frequency: { numerator: 1, denominator: 1 },
        reminderTime: '07:15',
        reminderNote: 'Right after waking up, before phone',
        position: 0,
        createdAt,
        entries: meditationEntries,
      },
      todayIso,
    ),
    createHabitRecord(
      {
        id: 'habit-water',
        name: 'Drink Water',
        question: 'How many liters of water did you drink today?',
        description: 'Steady hydration across morning and afternoon.',
        category: 'Health',
        type: 'measurable',
        colorIndex: 9, // Cyan
        frequency: { numerator: 1, denominator: 1 },
        targetValue: 2,
        targetType: 'at_least',
        unit: 'L',
        reminderTime: '10:00',
        reminderNote: 'Keep 1L carafe refilled on desk',
        position: 1,
        createdAt,
        entries: waterEntries,
      },
      todayIso,
    ),
    createHabitRecord(
      {
        id: 'habit-read',
        name: 'Read Books',
        question: 'How many pages did you read today?',
        description: 'Non-fiction or fiction before sleep.',
        category: 'Learning',
        type: 'measurable',
        colorIndex: 2, // Orange
        frequency: { numerator: 1, denominator: 1 },
        targetValue: 30,
        targetType: 'at_least',
        unit: 'pages',
        reminderTime: '21:30',
        reminderNote: 'Paperback on nightstand, lights dim',
        position: 2,
        createdAt,
        entries: readingEntries,
      },
      todayIso,
    ),
    createHabitRecord(
      {
        id: 'habit-strength',
        name: 'Strength Training',
        question: 'Did you complete a strength or mobility workout?',
        description: 'Compound lifts or 35-minute kettlebell circuit.',
        category: 'Fitness',
        type: 'boolean',
        colorIndex: 8, // Teal
        frequency: { numerator: 3, denominator: 7 },
        reminderTime: '18:00',
        reminderNote: 'Mon / Wed / Fri after work',
        position: 3,
        createdAt,
        entries: strengthEntries,
      },
      todayIso,
    ),
    createHabitRecord(
      {
        id: 'habit-deepwork',
        name: 'Deep Work Block',
        question: 'Did you finish a 90-minute distraction-free focus block?',
        description: 'Single-task sprint with notifications silenced.',
        category: 'Focus',
        type: 'boolean',
        colorIndex: 11, // Blue
        frequency: { numerator: 5, denominator: 7 },
        reminderTime: '09:00',
        reminderNote: 'Phone in another room until 10:30',
        position: 4,
        createdAt,
        entries: deepWorkEntries,
      },
      todayIso,
    ),
    createHabitRecord(
      {
        id: 'habit-caffeine',
        name: 'Limit Late Caffeine',
        question: 'How many caffeinated drinks did you have after 2 PM?',
        description: 'Protect deep sleep quality by staying at or below 1 cup.',
        category: 'Health',
        type: 'measurable',
        colorIndex: 13, // Deep Purple
        frequency: { numerator: 1, denominator: 1 },
        targetValue: 1,
        targetType: 'at_most',
        unit: 'cups',
        reminderTime: '14:00',
        reminderNote: 'Switch to herbal tea or sparkling water',
        position: 5,
        createdAt,
        entries: caffeineEntries,
      },
      todayIso,
    ),
  ];
}

export function createInitialState(todayIso: IsoDate = getTodayIso()): UhabitsState {
  return {
    version: 1,
    theme: 'auto',
    habits: buildStarterHabits(todayIso),
  };
}
