/**
 * Authentic bidirectional Loop Habit Tracker SQLite (`.db`) backup codec using sql.js (SQLite WASM).
 *
 * Compatible with Loop Habit Tracker Android SQLite backups from schema v12 through v26
 * (`iSoron/uhabits`, GPL-3.0-or-later):
 *   - Reads `Habits` and `Repetitions` across legacy (v12–v25) and current (v26) schemas,
 *     applying Loop's migration 14 & 21 palette color mappings automatically.
 *   - Exports valid Loop schema v26 SQLite 3 `.db` databases (`PRAGMA user_version = 26`)
 *     that reopen cleanly in upstream Loop Habit Tracker.
 */

import initSqlJs, { type SqlJsStatic } from 'sql.js';
import sqlWasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { getTodayIso, parseIsoDate } from './dates';
import { clampColorIndex } from './palette';
import {
  EntryValue,
  normalizeFrequency,
  type Habit,
  type IsoDate,
  type RawHabitEntry,
} from './types';

export const LOOP_SQLITE_SCHEMA_VERSION = 26;

const SQLITE_HEADER_MAGIC = 'SQLite format 3\0';

/** Loop migration 14: legacy Android signed ARGB integer -> 0..12 palette index. */
const LEGACY_ARGB_TO_V14_COLOR: Readonly<Record<number, number>> = {
  [-2937041]: 0,
  [-1684967]: 1,
  [-415707]: 2,
  [-5262293]: 3,
  [-13070788]: 4,
  [-16742021]: 5,
  [-16732991]: 6,
  [-16540699]: 7,
  [-10603087]: 8,
  [-7461718]: 9,
  [-2614432]: 10,
  [-13619152]: 11,
  [-5592406]: 12,
};

/** Loop migration 21: 0..12 palette index -> 0..19 palette index. */
const V14_TO_V21_COLOR: Readonly<Record<number, number>> = {
  0: 0,
  1: 1,
  2: 4,
  3: 5,
  4: 7,
  5: 8,
  6: 9,
  7: 10,
  8: 13,
  9: 14,
  10: 15,
  11: 17,
  12: 19,
};

let sqlJsPromise: Promise<SqlJsStatic> | null = null;

async function getSqlJs(): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    const isTestEnv = Boolean(
      (import.meta as { env?: { VITEST?: unknown } }).env?.VITEST ||
        (typeof process !== 'undefined' && process.env?.VITEST),
    );
    sqlJsPromise = initSqlJs(
      isTestEnv
        ? undefined
        : {
            locateFile: () => sqlWasmUrl,
          },
    );
  }
  return sqlJsPromise;
}

export function isSqliteDatabaseBytes(bytes: Uint8Array): boolean {
  if (bytes.length < SQLITE_HEADER_MAGIC.length) return false;
  for (let i = 0; i < SQLITE_HEADER_MAGIC.length; i += 1) {
    if (bytes[i] !== SQLITE_HEADER_MAGIC.charCodeAt(i)) return false;
  }
  return true;
}

export function isoDateToLoopTimestamp(isoDate: IsoDate): number {
  const { year, month, day } = parseIsoDate(isoDate);
  return Date.UTC(year, month - 1, day);
}

export function loopTimestampToIsoDate(timestampMs: number): IsoDate {
  const dt = new Date(timestampMs);
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function mapLoopDbColor(rawColor: number, userVersion: number): { colorIndex: number; migrated: boolean } {
  let color = Number.isFinite(rawColor) ? Math.trunc(rawColor) : 8;
  let migrated = false;

  if (userVersion < 14 || color < 0) {
    color = LEGACY_ARGB_TO_V14_COLOR[color] ?? 0;
    migrated = true;
  }
  if (userVersion < 21 || migrated) {
    color = V14_TO_V21_COLOR[color] ?? (color >= 0 && color <= 19 ? color : 0);
    migrated = true;
  }

  return { colorIndex: clampColorIndex(color), migrated };
}

function parseReminderTime(reminderTime: string): { hour: number | null; min: number | null; days: number } {
  const match = reminderTime.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return { hour: null, min: null, days: 0 };
  const hour = Number.parseInt(match[1], 10);
  const min = Number.parseInt(match[2], 10);
  if (hour < 0 || hour > 23 || min < 0 || min > 59) {
    return { hour: null, min: null, days: 0 };
  }
  return { hour, min, days: 127 };
}

function formatReminderTime(hour: unknown, min: unknown): string {
  if (typeof hour !== 'number' || typeof min !== 'number') return '';
  if (!Number.isFinite(hour) || !Number.isFinite(min)) return '';
  const h = Math.trunc(hour);
  const m = Math.trunc(min);
  if (h < 0 || h > 23 || m < 0 || m > 59) return '';
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function normalizeLoopUuid(id: string): string {
  const clean = id.trim();
  if (clean.length >= 16) return clean;
  return `${clean}-${Math.random().toString(16).slice(2, 10)}`;
}

export interface LoopSqliteImportResult {
  readonly habits: readonly Habit[];
  readonly sourceVersion: number;
  readonly migratedLegacyColors: boolean;
  readonly totalRepetitions: number;
}

/**
 * Imports habits and historical repetitions from a Loop Habit Tracker `.db` SQLite backup.
 * Supports legacy v12–v25 and current v26 schemas transparently.
 */
export async function importLoopSqliteDb(
  bytes: Uint8Array,
  todayIso: IsoDate = getTodayIso(),
): Promise<LoopSqliteImportResult> {
  if (!isSqliteDatabaseBytes(bytes)) {
    throw new Error('File is not a valid SQLite 3 Loop Habit Tracker (.db) database.');
  }

  const SQL = await getSqlJs();
  const db = new SQL.Database(bytes);

  try {
    const versionRes = db.exec('PRAGMA user_version');
    const sourceVersion = Number(versionRes[0]?.values[0]?.[0] ?? 0);

    const tablesRes = db.exec("SELECT name FROM sqlite_master WHERE type='table'");
    const tableNames = new Set(
      (tablesRes[0]?.values ?? []).map((row) => String(row[0] ?? '').toLowerCase()),
    );
    if (!tableNames.has('habits') || !tableNames.has('repetitions')) {
      throw new Error('SQLite database is missing required Loop tables (Habits, Repetitions).');
    }

    const habitColInfo = db.exec('PRAGMA table_info(Habits)');
    const habitCols = new Set(
      (habitColInfo[0]?.values ?? []).map((row) => String(row[1] ?? '').toLowerCase()),
    );

    const repColInfo = db.exec('PRAGMA table_info(Repetitions)');
    const repCols = new Set(
      (repColInfo[0]?.values ?? []).map((row) => String(row[1] ?? '').toLowerCase()),
    );

    const colOrDefault = (cols: Set<string>, col: string, fallbackSql: string): string =>
      cols.has(col.toLowerCase()) ? col : `${fallbackSql} AS ${col}`;

    const habitQuery = `
      SELECT
        ${colOrDefault(habitCols, 'id', 'rowid')},
        ${colOrDefault(habitCols, 'name', "''")},
        ${colOrDefault(habitCols, 'description', "''")},
        ${colOrDefault(habitCols, 'question', 'NULL')},
        ${colOrDefault(habitCols, 'freq_num', '1')},
        ${colOrDefault(habitCols, 'freq_den', '1')},
        ${colOrDefault(habitCols, 'color', '8')},
        ${colOrDefault(habitCols, 'position', '0')},
        ${colOrDefault(habitCols, 'reminder_hour', 'NULL')},
        ${colOrDefault(habitCols, 'reminder_min', 'NULL')},
        ${colOrDefault(habitCols, 'archived', '0')},
        ${colOrDefault(habitCols, 'type', '0')},
        ${colOrDefault(habitCols, 'target_value', '0')},
        ${colOrDefault(habitCols, 'target_type', '0')},
        ${colOrDefault(habitCols, 'unit', "''")},
        ${colOrDefault(habitCols, 'uuid', 'NULL')},
        ${colOrDefault(habitCols, 'category', "''")}
      FROM Habits
      ORDER BY position ASC, id ASC
    `;

    const repQuery = `
      SELECT
        habit,
        timestamp,
        ${colOrDefault(repCols, 'value', String(EntryValue.YES_MANUAL))},
        ${colOrDefault(repCols, 'notes', "''")}
      FROM Repetitions
      ORDER BY timestamp ASC
    `;

    const repsByHabitDbId = new Map<number, Array<{ timestamp: number; value: number; notes: string }>>();
    const repRes = db.exec(repQuery);
    let totalRepetitions = 0;
    for (const row of repRes[0]?.values ?? []) {
      const habitDbId = Number(row[0]);
      const timestamp = Number(row[1]);
      const value = Number(row[2]);
      const notes = typeof row[3] === 'string' ? row[3] : '';
      if (!Number.isFinite(habitDbId) || !Number.isFinite(timestamp)) continue;
      const list = repsByHabitDbId.get(habitDbId) ?? [];
      list.push({ timestamp, value, notes });
      repsByHabitDbId.set(habitDbId, list);
      totalRepetitions += 1;
    }

    const habitRes = db.exec(habitQuery);
    const habits: Habit[] = [];
    let migratedLegacyColors = false;

    for (let idx = 0; idx < (habitRes[0]?.values.length ?? 0); idx += 1) {
      const row = habitRes[0]!.values[idx]!;
      const dbId = Number(row[0]);
      const name = String(row[1] ?? '').trim();
      if (!name) continue;

      const rawDescription = typeof row[2] === 'string' ? row[2] : '';
      const rawQuestion = typeof row[3] === 'string' ? row[3] : null;
      // Pre-v23 Loop stored the question in `description` (migration 23 moved it to `question`).
      const question = rawQuestion !== null ? rawQuestion : rawDescription;
      const description = rawQuestion !== null ? rawDescription : '';

      const frequency = normalizeFrequency({
        numerator: Number(row[4] ?? 1),
        denominator: Number(row[5] ?? 1),
      });

      const colorMapped = mapLoopDbColor(Number(row[6] ?? 8), sourceVersion);
      if (colorMapped.migrated) migratedLegacyColors = true;

      const position = Number.isFinite(Number(row[7])) ? Number(row[7]) : idx;
      const reminderTime = formatReminderTime(row[8], row[9]);
      const archived = Number(row[10] ?? 0) !== 0;
      const isNumerical = Number(row[11] ?? 0) === 1;
      const targetValue = isNumerical ? Math.max(0, Number(row[12] ?? 0)) : 0;
      const targetType = Number(row[13] ?? 0) === 1 ? 'at_most' : 'at_least';
      const unit = isNumerical && typeof row[14] === 'string' ? row[14] : '';
      const rawUuid = typeof row[15] === 'string' && row[15].trim() ? row[15].trim() : `loop-${dbId}`;
      const category = typeof row[16] === 'string' && row[16].trim() ? row[16].trim() : 'General';

      const entries: Record<IsoDate, RawHabitEntry> = {};
      let earliestDate: IsoDate = todayIso;

      for (const rep of repsByHabitDbId.get(dbId) ?? []) {
        const isoDate = loopTimestampToIsoDate(rep.timestamp);
        if (isoDate < earliestDate) earliestDate = isoDate;
        const trimmedNotes = rep.notes.trim();

        if (isNumerical) {
          if (rep.value === EntryValue.SKIP) {
            entries[isoDate] = {
              status: 'skip',
              ...(trimmedNotes ? { notes: rep.notes } : {}),
            };
          } else if (rep.value < 0) {
            if (trimmedNotes) {
              entries[isoDate] = { status: 'unknown', notes: rep.notes };
            }
          } else {
            entries[isoDate] = {
              status: 'value',
              amount: Number((rep.value / 1000).toFixed(4)),
              ...(trimmedNotes ? { notes: rep.notes } : {}),
            };
          }
        } else {
          if (rep.value === EntryValue.YES_MANUAL) {
            entries[isoDate] = {
              status: 'yes',
              ...(trimmedNotes ? { notes: rep.notes } : {}),
            };
          } else if (rep.value === EntryValue.SKIP) {
            entries[isoDate] = {
              status: 'skip',
              ...(trimmedNotes ? { notes: rep.notes } : {}),
            };
          } else if (rep.value === EntryValue.NO) {
            entries[isoDate] = {
              status: 'no',
              ...(trimmedNotes ? { notes: rep.notes } : {}),
            };
          } else if (rep.value === EntryValue.UNKNOWN && trimmedNotes) {
            entries[isoDate] = { status: 'unknown', notes: rep.notes };
          }
          // Ignore stored YES_AUTO (1) if present in legacy backups; EntryList recomputes it.
        }
      }

      habits.push({
        id: rawUuid,
        name,
        question,
        description,
        category,
        type: isNumerical ? 'measurable' : 'boolean',
        colorIndex: colorMapped.colorIndex,
        frequency,
        targetValue,
        targetType,
        unit,
        reminderTime,
        reminderNote: '',
        archived,
        position,
        createdAt: earliestDate,
        entries,
      });
    }

    return {
      habits,
      sourceVersion,
      migratedLegacyColors,
      totalRepetitions,
    };
  } finally {
    db.close();
  }
}

/**
 * Exports all habits and entries to an authentic Loop Habit Tracker SQLite `.db` database
 * conforming to upstream schema v26 (`Habits`, `Repetitions`, `idx_repetitions_habit_timestamp`).
 */
export async function exportLoopSqliteDb(habits: readonly Habit[]): Promise<Uint8Array> {
  const SQL = await getSqlJs();
  const db = new SQL.Database();

  try {
    db.run(`
      PRAGMA foreign_keys = ON;
      PRAGMA user_version = ${LOOP_SQLITE_SCHEMA_VERSION};

      CREATE TABLE android_metadata (locale TEXT);
      INSERT INTO android_metadata (locale) VALUES ('en_US');

      CREATE TABLE Habits (
        id integer primary key autoincrement,
        archived integer,
        color integer,
        description text,
        freq_den integer,
        freq_num integer,
        highlight integer,
        name text,
        position integer,
        reminder_hour integer,
        reminder_min integer,
        reminder_days integer not null default 127,
        type integer not null default 0,
        target_type integer not null default 0,
        target_value real not null default 0,
        unit text not null default "",
        question text,
        uuid text,
        category text not null default ""
      );

      CREATE TABLE Repetitions (
        id integer primary key autoincrement,
        habit integer not null references Habits(id),
        timestamp integer not null,
        value integer not null,
        notes text
      );

      CREATE UNIQUE INDEX idx_repetitions_habit_timestamp on Repetitions(habit, timestamp);
    `);

    const insertHabit = db.prepare(`
      INSERT INTO Habits (
        name, description, question, freq_num, freq_den, color, position,
        reminder_hour, reminder_min, reminder_days, highlight, archived,
        type, target_value, target_type, unit, uuid, category
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertRepetition = db.prepare(`
      INSERT INTO Repetitions (habit, timestamp, value, notes)
      VALUES (?, ?, ?, ?)
    `);

    const ordered = [...habits].sort((a, b) => a.position - b.position);

    for (let idx = 0; idx < ordered.length; idx += 1) {
      const habit = ordered[idx]!;
      const freq = normalizeFrequency(habit.frequency);
      const reminder = parseReminderTime(habit.reminderTime);
      const isNumerical = habit.type === 'measurable';

      insertHabit.run([
        habit.name,
        habit.description,
        habit.question,
        freq.numerator,
        freq.denominator,
        clampColorIndex(habit.colorIndex),
        idx,
        reminder.hour,
        reminder.min,
        reminder.days,
        0,
        habit.archived ? 1 : 0,
        isNumerical ? 1 : 0,
        isNumerical ? habit.targetValue : 0,
        isNumerical && habit.targetType === 'at_most' ? 1 : 0,
        isNumerical ? habit.unit : '',
        normalizeLoopUuid(habit.id),
        habit.category === 'General' ? '' : habit.category,
      ]);

      const idRes = db.exec('SELECT last_insert_rowid()');
      const habitDbId = Number(idRes[0]!.values[0]![0]);

      const sortedDates = Object.keys(habit.entries).sort();
      for (const isoDate of sortedDates) {
        const entry = habit.entries[isoDate]!;
        let value: number;
        if (isNumerical) {
          if (entry.status === 'skip') {
            value = EntryValue.SKIP;
          } else if (entry.status === 'value') {
            value = Math.max(0, Math.round((entry.amount ?? 0) * 1000));
          } else {
            if (!entry.notes?.trim()) continue;
            value = EntryValue.UNKNOWN;
          }
        } else {
          if (entry.status === 'yes') {
            value = EntryValue.YES_MANUAL;
          } else if (entry.status === 'skip') {
            value = EntryValue.SKIP;
          } else if (entry.status === 'no') {
            value = EntryValue.NO;
          } else {
            if (!entry.notes?.trim()) continue;
            value = EntryValue.UNKNOWN;
          }
        }

        insertRepetition.run([
          habitDbId,
          isoDateToLoopTimestamp(isoDate),
          value,
          entry.notes ?? '',
        ]);
      }
    }

    insertHabit.free();
    insertRepetition.free();

    return db.export();
  } finally {
    db.close();
  }
}
