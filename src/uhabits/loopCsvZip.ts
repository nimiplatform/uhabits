/**
 * Authentic bidirectional Loop Habit Tracker CSV ZIP archive codec matching upstream
 * `HabitsCSVExporter.kt` and `HabitList.writeCSV()` (`iSoron/uhabits`, GPL-3.0-or-later).
 *
 * Archive structure:
 *   - `Habits.csv`
 *   - `Scores.csv`
 *   - `Checkmarks.csv`
 *   - `001 <Habit Name>/Scores.csv`
 *   - `001 <Habit Name>/Checkmarks.csv`
 */

import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { addDays, daysBetween, getTodayIso, isValidIsoDate } from './dates';
import { computeHabitAnalytics } from './entries';
import { clampColorIndex, LOOP_PALETTE } from './palette';
import {
  EntryValue,
  normalizeFrequency,
  type ComputedHabitEntry,
  type Habit,
  type IsoDate,
  type RawHabitEntry,
} from './types';

/** Exact upstream `PaletteColor.toCsvColor()` hex table (0..19). */
const LOOP_CSV_COLORS: readonly string[] = Object.freeze([
  '#D32F2F',
  '#E64A19',
  '#F57C00',
  '#FF8F00',
  '#F9A825',
  '#AFB42B',
  '#7CB342',
  '#388E3C',
  '#00897B',
  '#00ACC1',
  '#039BE5',
  '#1976D2',
  '#303F9F',
  '#5E35B1',
  '#8E24AA',
  '#D81B60',
  '#5D4037',
  '#303030',
  '#757575',
  '#aaaaaa',
]);

export function isZipArchiveBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

function csvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function csvRow(cells: readonly string[]): string {
  return `${cells.map(csvCell).join(',')}\n`;
}

/** RFC-4180 CSV parser supporting quoted commas, doubled quotes, and CRLF/LF newlines. */
export function parseCsvTable(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const clean = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim().length > 0));
}

function sanitizeHabitDirName(positionOneBased: number, name: string): string {
  const sane = name.replace(/[^ a-zA-Z0-9._-]+/g, '').slice(0, 100).trim();
  return `${String(positionOneBased).padStart(3, '0')} ${sane}/`;
}

function colorIndexFromCsvHex(rawHex: string): number {
  const normalized = rawHex.trim().toLowerCase();
  const exactIdx = LOOP_CSV_COLORS.findIndex((c) => c.toLowerCase() === normalized);
  if (exactIdx >= 0) return exactIdx;
  const paletteIdx = LOOP_PALETTE.findIndex(
    (entry) => entry.light.toLowerCase() === normalized || entry.dark.toLowerCase() === normalized,
  );
  return paletteIdx >= 0 ? paletteIdx : 8;
}

function formatComputedEntryValue(habit: Habit, entry: ComputedHabitEntry | undefined): string {
  if (!entry) return 'UNKNOWN';
  if (habit.type === 'measurable') {
    if (entry.status === 'skip') return 'SKIP';
    if (entry.status === 'value') return String(entry.rawValue);
    return 'UNKNOWN';
  }
  switch (entry.rawValue) {
    case EntryValue.YES_MANUAL:
      return 'YES_MANUAL';
    case EntryValue.YES_AUTO:
      return 'YES_AUTO';
    case EntryValue.NO:
      return 'NO';
    case EntryValue.SKIP:
      return 'SKIP';
    default:
      return 'UNKNOWN';
  }
}

export function formatLoopHabitsCsv(habits: readonly Habit[]): string {
  const ordered = [...habits].sort((a, b) => a.position - b.position);
  let out = csvRow([
    'Position',
    'Name',
    'Type',
    'Question',
    'Description',
    'FrequencyNumerator',
    'FrequencyDenominator',
    'Color',
    'Unit',
    'Target Type',
    'Target Value',
    'Archived?',
    'Category',
  ]);

  ordered.forEach((habit, idx) => {
    const freq = normalizeFrequency(habit.frequency);
    const isNum = habit.type === 'measurable';
    out += csvRow([
      String(idx + 1).padStart(3, '0'),
      habit.name,
      isNum ? 'NUMERICAL' : 'YES_NO',
      habit.question,
      habit.description,
      String(freq.numerator),
      String(freq.denominator),
      LOOP_CSV_COLORS[clampColorIndex(habit.colorIndex)] ?? '#00897B',
      isNum ? habit.unit : '',
      isNum ? (habit.targetType === 'at_most' ? 'AT_MOST' : 'AT_LEAST') : '',
      isNum ? String(habit.targetValue) : '',
      habit.archived ? 'true' : 'false',
      habit.category === 'General' ? '' : habit.category,
    ]);
  });

  return out;
}

/**
 * Exports habits to an authentic Loop Habit Tracker CSV ZIP archive matching `HabitsCSVExporter.kt`.
 */
export function exportLoopCsvZip(
  habits: readonly Habit[],
  todayIso: IsoDate = getTodayIso(),
): Uint8Array {
  const ordered = [...habits].sort((a, b) => a.position - b.position);
  const analyticsList = ordered.map((h) => computeHabitAnalytics(h, todayIso));
  const files: Record<string, Uint8Array> = {};

  files['Habits.csv'] = strToU8(formatLoopHabitsCsv(ordered));

  let globalOldest: IsoDate = todayIso;

  ordered.forEach((habit, idx) => {
    const analytics = analyticsList[idx]!;
    const dir = sanitizeHabitDirName(idx + 1, habit.name);

    const knownDates = Object.keys(analytics.computedEntries).sort((a, b) => daysBetween(a, b)); // newest-first
    const habitOldest = knownDates.length > 0 ? knownDates[knownDates.length - 1]! : todayIso;
    if (habitOldest < globalOldest) globalOldest = habitOldest;

    // Per-habit Scores.csv (newest-first, matching Loop)
    let scoreCsv = csvRow(['Date', 'Score']);
    const span = Math.max(0, daysBetween(habitOldest, todayIso));
    for (let i = 0; i <= span; i += 1) {
      const date = addDays(todayIso, -i);
      const score = analytics.scoresByDate[date] ?? 0;
      scoreCsv += csvRow([date, score.toFixed(4)]);
    }
    files[`${dir}Scores.csv`] = strToU8(scoreCsv);

    // Per-habit Checkmarks.csv (newest-first, matching Loop)
    let checkmarksCsv = csvRow(['Date', 'Value', 'Notes']);
    for (const date of knownDates) {
      const entry = analytics.computedEntries[date]!;
      checkmarksCsv += csvRow([date, formatComputedEntryValue(habit, entry), entry.notes]);
    }
    files[`${dir}Checkmarks.csv`] = strToU8(checkmarksCsv);
  });

  // Multi-habit root Scores.csv and Checkmarks.csv
  const multiHeader = csvRow(['Date', ...ordered.map((h) => h.name), '']);
  let multiScores = multiHeader;
  let multiCheckmarks = multiHeader;

  const globalSpan = Math.max(0, daysBetween(globalOldest, todayIso));
  for (let i = 0; i <= globalSpan; i += 1) {
    const date = addDays(todayIso, -i);
    const scoreCols = [
      date,
      ...ordered.map((_, idx) => (analyticsList[idx]!.scoresByDate[date] ?? 0).toFixed(4)),
      '',
    ];
    const checkCols = [
      date,
      ...ordered.map((habit, idx) =>
        formatComputedEntryValue(habit, analyticsList[idx]!.computedEntries[date]),
      ),
      '',
    ];
    multiScores += csvRow(scoreCols);
    multiCheckmarks += csvRow(checkCols);
  }

  files['Scores.csv'] = strToU8(multiScores);
  files['Checkmarks.csv'] = strToU8(multiCheckmarks);

  return zipSync(files, { level: 6 });
}

function parseRawEntryValue(
  habitType: 'boolean' | 'measurable',
  rawValue: string,
  notes: string,
): RawHabitEntry | null {
  const token = rawValue.trim().toUpperCase();
  const trimmedNotes = notes.trim();

  if (habitType === 'measurable') {
    if (token === 'SKIP' || token === '3') {
      return { status: 'skip', ...(trimmedNotes ? { notes } : {}) };
    }
    if (token === 'UNKNOWN' || token === '' || token === '-1') {
      return trimmedNotes ? { status: 'unknown', notes } : null;
    }
    const parsedNum = Number(rawValue.trim());
    if (Number.isFinite(parsedNum) && parsedNum >= 0) {
      // Loop exports numerical entries in thousandths (e.g. 2500 -> 2.5).
      return {
        status: 'value',
        amount: Number((parsedNum / 1000).toFixed(4)),
        ...(trimmedNotes ? { notes } : {}),
      };
    }
    return null;
  }

  if (token === 'YES_MANUAL' || token === '2') {
    return { status: 'yes', ...(trimmedNotes ? { notes } : {}) };
  }
  if (token === 'SKIP' || token === '3') {
    return { status: 'skip', ...(trimmedNotes ? { notes } : {}) };
  }
  if (token === 'NO' || token === '0') {
    return { status: 'no', ...(trimmedNotes ? { notes } : {}) };
  }
  if (token === 'UNKNOWN' || token === '-1') {
    return trimmedNotes ? { status: 'unknown', notes } : null;
  }
  // Ignore YES_AUTO ('1' / 'YES_AUTO') since Loop recomputes YES_AUTO dynamically from manual entries.
  return null;
}

export interface LoopCsvZipImportResult {
  readonly habits: readonly Habit[];
  readonly totalImportedEntries: number;
}

/**
 * Imports a Loop Habit Tracker CSV ZIP archive (`Habits.csv` + per-habit or root `Checkmarks.csv`).
 */
export function importLoopCsvZip(
  zipBytes: Uint8Array,
  todayIso: IsoDate = getTodayIso(),
): LoopCsvZipImportResult {
  if (!isZipArchiveBytes(zipBytes)) {
    throw new Error('File is not a valid Loop CSV ZIP archive.');
  }

  const unzipped = unzipSync(zipBytes);
  const entryNames = Object.keys(unzipped);
  const habitsEntryName = entryNames.find((name) => name.toLowerCase().endsWith('habits.csv'));
  if (!habitsEntryName) {
    throw new Error('ZIP archive is missing Loop Habits.csv.');
  }

  const habitsTable = parseCsvTable(strFromU8(unzipped[habitsEntryName]!));
  if (habitsTable.length < 2) {
    return { habits: [], totalImportedEntries: 0 };
  }

  const headers = habitsTable[0]!.map((h) => h.trim().toLowerCase());
  const colIdx = (name: string): number => headers.indexOf(name.toLowerCase());

  const idxPosition = colIdx('position');
  const idxName = colIdx('name');
  const idxType = colIdx('type');
  const idxQuestion = colIdx('question');
  const idxDescription = colIdx('description');
  const idxFreqNum = colIdx('frequencynumerator');
  const idxFreqDen = colIdx('frequencydenominator');
  const idxColor = colIdx('color');
  const idxUnit = colIdx('unit');
  const idxTargetType = colIdx('target type');
  const idxTargetValue = colIdx('target value');
  const idxArchived = colIdx('archived?');
  const idxCategory = colIdx('category');

  if (idxName < 0) {
    throw new Error('Habits.csv is missing the required Name column.');
  }

  // Optional root Checkmarks.csv fallback
  const rootCheckmarksName = entryNames.find(
    (name) => name.toLowerCase() === 'checkmarks.csv' || /^[^/]+\/checkmarks\.csv$/i.test(name) === false && name.toLowerCase().endsWith('/checkmarks.csv') === false && name.toLowerCase().endsWith('checkmarks.csv'),
  );
  const rootCheckmarksTable = rootCheckmarksName
    ? parseCsvTable(strFromU8(unzipped[rootCheckmarksName]!))
    : null;

  const habits: Habit[] = [];
  let totalImportedEntries = 0;

  for (let rowIdx = 1; rowIdx < habitsTable.length; rowIdx += 1) {
    const row = habitsTable[rowIdx]!;
    const cell = (index: number): string => (index >= 0 && index < row.length ? row[index] ?? '' : '');

    const name = cell(idxName).trim();
    if (!name) continue;

    const rawPosition = Number.parseInt(cell(idxPosition).trim(), 10);
    const posOneBased = Number.isFinite(rawPosition) && rawPosition > 0 ? rawPosition : rowIdx;
    const type = cell(idxType).trim().toUpperCase() === 'NUMERICAL' ? 'measurable' : 'boolean';
    const frequency = normalizeFrequency({
      numerator: Number.parseInt(cell(idxFreqNum), 10) || 1,
      denominator: Number.parseInt(cell(idxFreqDen), 10) || 1,
    });
    const colorIndex = colorIndexFromCsvHex(cell(idxColor));
    const targetValue = type === 'measurable' ? Math.max(0, Number.parseFloat(cell(idxTargetValue)) || 0) : 0;
    const targetType =
      cell(idxTargetType).trim().toUpperCase() === 'AT_MOST' ? 'at_most' : 'at_least';
    const unit = type === 'measurable' ? cell(idxUnit).trim() : '';
    const archived = cell(idxArchived).trim().toLowerCase() === 'true';
    const category = cell(idxCategory).trim() || 'General';

    const entries: Record<IsoDate, RawHabitEntry> = {};
    let earliestDate: IsoDate = todayIso;

    // Locate per-habit Checkmarks.csv (exact folder prefix match first)
    const expectedDir = sanitizeHabitDirName(posOneBased, name).toLowerCase();
    const posPrefix = `${String(posOneBased).padStart(3, '0')} `;
    const perHabitFile =
      entryNames.find((n) => n.toLowerCase().endsWith(`${expectedDir}checkmarks.csv`)) ??
      entryNames.find((n) => {
        const lower = n.toLowerCase();
        const baseFolder = lower.split('/').slice(-2, -1)[0] ?? '';
        return lower.endsWith('/checkmarks.csv') && baseFolder.startsWith(posPrefix);
      });

    if (perHabitFile) {
      const table = parseCsvTable(strFromU8(unzipped[perHabitFile]!));
      for (let r = 1; r < table.length; r += 1) {
        const cRow = table[r]!;
        const date = (cRow[0] ?? '').trim();
        if (!isValidIsoDate(date)) continue;
        const parsed = parseRawEntryValue(type, cRow[1] ?? '', cRow[2] ?? '');
        if (!parsed) continue;
        entries[date] = parsed;
        totalImportedEntries += 1;
        if (date < earliestDate) earliestDate = date;
      }
    } else if (rootCheckmarksTable && rootCheckmarksTable.length > 1) {
      const col = rootCheckmarksTable[0]!.findIndex((h) => h.trim() === name);
      if (col > 0) {
        for (let r = 1; r < rootCheckmarksTable.length; r += 1) {
          const cRow = rootCheckmarksTable[r]!;
          const date = (cRow[0] ?? '').trim();
          if (!isValidIsoDate(date)) continue;
          const parsed = parseRawEntryValue(type, cRow[col] ?? '', '');
          if (!parsed) continue;
          entries[date] = parsed;
          totalImportedEntries += 1;
          if (date < earliestDate) earliestDate = date;
        }
      }
    }

    habits.push({
      id: `loop-csv-${posOneBased}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}`,
      name,
      question: cell(idxQuestion),
      description: cell(idxDescription),
      category,
      type,
      colorIndex,
      frequency,
      targetValue,
      targetType,
      unit,
      reminderTime: '',
      reminderNote: '',
      archived,
      position: posOneBased - 1,
      createdAt: earliestDate,
      entries,
    });
  }

  return { habits, totalImportedEntries };
}
