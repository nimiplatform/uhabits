import { getTodayIso, isValidIsoDate } from './dates';
import { clampColorIndex } from './palette';
import { createInitialState } from './starterData';
import {
  normalizeFrequency,
  type Habit,
  type IsoDate,
  type RawHabitEntry,
  type ThemeMode,
  type UhabitsState,
} from './types';

export const UHABITS_STORAGE_KEY = 'uhabits:nimi:state:v1';

function sanitizeEntries(raw: unknown): Record<IsoDate, RawHabitEntry> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<IsoDate, RawHabitEntry> = {};
  for (const [date, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!isValidIsoDate(date)) continue;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const status = obj.status;
    if (
      status !== 'yes' &&
      status !== 'no' &&
      status !== 'skip' &&
      status !== 'unknown' &&
      status !== 'value'
    ) {
      continue;
    }
    const amount =
      typeof obj.amount === 'number' && Number.isFinite(obj.amount)
        ? Math.max(0, obj.amount)
        : undefined;
    const notes = typeof obj.notes === 'string' ? obj.notes : undefined;
    out[date] = {
      status,
      ...(amount !== undefined ? { amount } : {}),
      ...(notes ? { notes } : {}),
    };
  }
  return out;
}

function sanitizeHabit(raw: unknown, index: number, fallbackDate: IsoDate): Habit | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name) return null;

  const type = obj.type === 'measurable' ? 'measurable' : 'boolean';
  const freqObj =
    obj.frequency && typeof obj.frequency === 'object' && !Array.isArray(obj.frequency)
      ? (obj.frequency as Record<string, unknown>)
      : {};
  const frequency = normalizeFrequency({
    numerator: typeof freqObj.numerator === 'number' ? freqObj.numerator : 1,
    denominator: typeof freqObj.denominator === 'number' ? freqObj.denominator : 1,
  });

  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `habit-imported-${index}`,
    name,
    question: typeof obj.question === 'string' ? obj.question : '',
    description: typeof obj.description === 'string' ? obj.description : '',
    category: typeof obj.category === 'string' && obj.category.trim() ? obj.category.trim() : 'General',
    type,
    colorIndex: clampColorIndex(typeof obj.colorIndex === 'number' ? obj.colorIndex : 8),
    frequency,
    targetValue:
      type === 'measurable' && typeof obj.targetValue === 'number' && Number.isFinite(obj.targetValue)
        ? Math.max(0.1, obj.targetValue)
        : type === 'measurable'
          ? 1
          : 0,
    targetType: obj.targetType === 'at_most' ? 'at_most' : 'at_least',
    unit: type === 'measurable' && typeof obj.unit === 'string' ? obj.unit.trim() : '',
    reminderTime: typeof obj.reminderTime === 'string' ? obj.reminderTime : '',
    reminderNote: typeof obj.reminderNote === 'string' ? obj.reminderNote : '',
    archived: Boolean(obj.archived),
    position: typeof obj.position === 'number' && Number.isFinite(obj.position) ? obj.position : index,
    createdAt:
      typeof obj.createdAt === 'string' && isValidIsoDate(obj.createdAt)
        ? obj.createdAt
        : fallbackDate,
    entries: sanitizeEntries(obj.entries),
  };
}

export function parseUhabitsStateJson(rawJson: string, todayIso: IsoDate = getTodayIso()): UhabitsState | null {
  try {
    const parsed = JSON.parse(rawJson) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    if (!Array.isArray(obj.habits)) return null;

    const theme: ThemeMode =
      obj.theme === 'light' || obj.theme === 'dark' || obj.theme === 'auto' ? obj.theme : 'auto';
    const habits: Habit[] = [];
    for (let i = 0; i < obj.habits.length; i += 1) {
      const h = sanitizeHabit(obj.habits[i], i, todayIso);
      if (h) habits.push(h);
    }

    return {
      version: 1,
      theme,
      habits,
    };
  } catch {
    return null;
  }
}

export function loadUhabitsState(todayIso: IsoDate = getTodayIso()): UhabitsState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createInitialState(todayIso);
  }
  try {
    const stored = window.localStorage.getItem(UHABITS_STORAGE_KEY);
    if (!stored) {
      const initial = createInitialState(todayIso);
      saveUhabitsState(initial);
      return initial;
    }
    const parsed = parseUhabitsStateJson(stored, todayIso);
    if (parsed) {
      return parsed;
    }
  } catch {
    // Fall back to fresh starter state if storage is unavailable or corrupted.
  }
  return createInitialState(todayIso);
}

export function saveUhabitsState(state: UhabitsState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(UHABITS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota / private browsing write errors gracefully.
  }
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function exportHabitsToCsv(habits: readonly Habit[]): string {
  const rows: string[] = [
    ['Habit', 'Category', 'Type', 'Frequency', 'Target', 'Unit', 'Date', 'Status', 'Amount', 'Notes'].join(','),
  ];

  for (const habit of habits) {
    const dates = Object.keys(habit.entries).sort();
    const freq = `${habit.frequency.numerator}/${habit.frequency.denominator}`;
    if (dates.length === 0) {
      rows.push(
        [
          habit.name,
          habit.category,
          habit.type,
          freq,
          habit.type === 'measurable' ? String(habit.targetValue) : '',
          habit.unit,
          '',
          '',
          '',
          '',
        ]
          .map(escapeCsvCell)
          .join(','),
      );
      continue;
    }
    for (const date of dates) {
      const entry = habit.entries[date];
      rows.push(
        [
          habit.name,
          habit.category,
          habit.type,
          freq,
          habit.type === 'measurable' ? String(habit.targetValue) : '',
          habit.unit,
          date,
          entry.status,
          entry.amount !== undefined ? String(entry.amount) : '',
          entry.notes ?? '',
        ]
          .map(escapeCsvCell)
          .join(','),
      );
    }
  }

  return rows.join('\n');
}
