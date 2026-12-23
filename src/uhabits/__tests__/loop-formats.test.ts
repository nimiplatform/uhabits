import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import initSqlJs from 'sql.js';
import { describe, expect, it } from 'vitest';
import { computeHabitAnalytics } from '../entries';
import {
  exportLoopCsvZip,
  importLoopCsvZip,
  isZipArchiveBytes,
  parseCsvTable,
} from '../loopCsvZip';
import {
  exportLoopSqliteDb,
  importLoopSqliteDb,
  isSqliteDatabaseBytes,
  isoDateToLoopTimestamp,
  LOOP_SQLITE_SCHEMA_VERSION,
} from '../loopSqlite';
import type { Habit } from '../types';

const SAMPLE_HABITS: readonly Habit[] = [
  {
    id: 'uuid-meditate-0001',
    name: 'Meditate',
    question: 'Did you meditate this morning?',
    description: '10 minutes silent focus',
    category: 'Mindfulness',
    type: 'boolean',
    colorIndex: 3, // Amber #FF8F00
    frequency: { numerator: 1, denominator: 1 },
    targetValue: 0,
    targetType: 'at_least',
    unit: '',
    reminderTime: '07:15',
    reminderNote: '',
    archived: false,
    position: 0,
    createdAt: '2026-03-01',
    entries: {
      '2026-03-01': { status: 'yes', notes: 'Calm start' },
      '2026-03-02': { status: 'yes' },
      '2026-03-03': { status: 'skip', notes: 'Early flight' },
      '2026-03-04': { status: 'no' },
      '2026-03-05': { status: 'yes' },
    },
  },
  {
    id: 'uuid-water-0002',
    name: 'Drink Water',
    question: 'How many liters of water did you drink?',
    description: 'Hydration log',
    category: 'Health, Wellness',
    type: 'measurable',
    colorIndex: 10, // Light Blue #039BE5
    frequency: { numerator: 1, denominator: 1 },
    targetValue: 2.5,
    targetType: 'at_least',
    unit: 'L',
    reminderTime: '14:00',
    reminderNote: '',
    archived: false,
    position: 1,
    createdAt: '2026-03-01',
    entries: {
      '2026-03-01': { status: 'value', amount: 2.5, notes: 'Hit target' },
      '2026-03-02': { status: 'value', amount: 1.75 },
      '2026-03-03': { status: 'skip' },
      '2026-03-05': { status: 'value', amount: 3.0 },
    },
  },
  {
    id: 'uuid-caffeine-0003',
    name: 'Limit, Caffeine',
    question: 'Did you stay under 2 cups of coffee?',
    description: '',
    category: 'Health',
    type: 'measurable',
    colorIndex: 16, // Brown #5D4037
    frequency: { numerator: 1, denominator: 1 },
    targetValue: 2,
    targetType: 'at_most',
    unit: 'cups',
    reminderTime: '',
    reminderNote: '',
    archived: true,
    position: 2,
    createdAt: '2026-03-02',
    entries: {
      '2026-03-02': { status: 'value', amount: 1 },
      '2026-03-04': { status: 'value', amount: 2.5 },
    },
  },
];

describe('Loop Habit Tracker .db SQLite & CSV ZIP authentic format compatibility', () => {
  it('round-trips boolean and measurable habits losslessly through Loop SQLite .db (schema v26)', async () => {
    const dbBytes = await exportLoopSqliteDb(SAMPLE_HABITS);
    expect(isSqliteDatabaseBytes(dbBytes)).toBe(true);

    // Inspect raw SQLite schema & rows directly via sql.js to verify upstream Loop table parity
    const SQL = await initSqlJs();
    const rawDb = new SQL.Database(dbBytes);
    try {
      const userVersion = Number(rawDb.exec('PRAGMA user_version')[0]?.values[0]?.[0]);
      expect(userVersion).toBe(LOOP_SQLITE_SCHEMA_VERSION);

      const habitRows = rawDb.exec(
        'SELECT name, type, freq_num, freq_den, color, target_type, target_value, unit, archived, category, reminder_hour, reminder_min FROM Habits ORDER BY position',
      )[0]!.values;
      expect(habitRows).toHaveLength(3);
      expect(habitRows[0]).toEqual([
        'Meditate',
        0,
        1,
        1,
        3,
        0,
        0,
        '',
        0,
        'Mindfulness',
        7,
        15,
      ]);
      expect(habitRows[1]).toEqual([
        'Drink Water',
        1,
        1,
        1,
        10,
        0,
        2.5,
        'L',
        0,
        'Health, Wellness',
        14,
        0,
      ]);
      expect(habitRows[2]).toEqual([
        'Limit, Caffeine',
        1,
        1,
        1,
        16,
        1,
        2,
        'cups',
        1,
        'Health',
        null,
        null,
      ]);

      // Verify numerical thousandths encoding in Repetitions (2.5 L -> 2500, SKIP -> 3)
      const waterReps = rawDb.exec(
        'SELECT timestamp, value, notes FROM Repetitions WHERE habit = 2 ORDER BY timestamp',
      )[0]!.values;
      expect(waterReps).toEqual([
        [isoDateToLoopTimestamp('2026-03-01'), 2500, 'Hit target'],
        [isoDateToLoopTimestamp('2026-03-02'), 1750, ''],
        [isoDateToLoopTimestamp('2026-03-03'), 3, ''],
        [isoDateToLoopTimestamp('2026-03-05'), 3000, ''],
      ]);
    } finally {
      rawDb.close();
    }

    // Re-import the exported .db and assert identical habits, entries, and Loop Habit Strength scores
    const imported = await importLoopSqliteDb(dbBytes, '2026-03-05');
    expect(imported.sourceVersion).toBe(26);
    expect(imported.migratedLegacyColors).toBe(false);
    expect(imported.habits).toHaveLength(3);

    for (let i = 0; i < SAMPLE_HABITS.length; i += 1) {
      const orig = SAMPLE_HABITS[i]!;
      const back = imported.habits[i]!;
      expect(back.name).toBe(orig.name);
      expect(back.question).toBe(orig.question);
      expect(back.description).toBe(orig.description);
      expect(back.category).toBe(orig.category);
      expect(back.type).toBe(orig.type);
      expect(back.colorIndex).toBe(orig.colorIndex);
      expect(back.frequency).toEqual(orig.frequency);
      expect(back.targetValue).toBe(orig.targetValue);
      expect(back.targetType).toBe(orig.targetType);
      expect(back.unit).toBe(orig.unit);
      expect(back.reminderTime).toBe(orig.reminderTime);
      expect(back.archived).toBe(orig.archived);
      expect(back.entries).toEqual(orig.entries);

      const origScore = computeHabitAnalytics(orig, '2026-03-05').currentScore;
      const backScore = computeHabitAnalytics(back, '2026-03-05').currentScore;
      expect(backScore).toBeCloseTo(origScore, 8);
    }
  });

  it('imports legacy Android Loop v12 SQLite .db (signed ARGB colors & pre-v16 Repetitions)', async () => {
    const SQL = await initSqlJs();
    const legacyDb = new SQL.Database();
    let legacyBytes: Uint8Array;
    try {
      // Exact schema from upstream `uhabits-core/assets/test/loop.db` (user_version = 12)
      legacyDb.run(`
        PRAGMA user_version = 12;
        CREATE TABLE Habits (
          Id INTEGER PRIMARY KEY AUTOINCREMENT,
          archived INTEGER,
          color INTEGER,
          description TEXT,
          freq_den INTEGER,
          freq_num INTEGER,
          highlight INTEGER,
          name TEXT,
          position INTEGER,
          reminder_days INTEGER,
          reminder_hour INTEGER,
          reminder_min INTEGER
        );
        CREATE TABLE Repetitions (
          Id INTEGER PRIMARY KEY AUTOINCREMENT,
          habit INTEGER REFERENCES Habits(Id),
          timestamp INTEGER
        );
        INSERT INTO Habits (Id, archived, color, description, freq_den, freq_num, highlight, name, position, reminder_days, reminder_hour, reminder_min)
        VALUES (15, 0, -16742021, 'Did you wake up early?', 7, 3, 0, 'Wake up early', 0, 127, 6, 30);
        INSERT INTO Repetitions (habit, timestamp) VALUES
          (15, 1451606400000),
          (15, 1451692800000),
          (15, 1451779200000);
      `);
      legacyBytes = legacyDb.export();
    } finally {
      legacyDb.close();
    }

    const imported = await importLoopSqliteDb(legacyBytes, '2016-01-05');
    expect(imported.sourceVersion).toBe(12);
    expect(imported.migratedLegacyColors).toBe(true);
    expect(imported.habits).toHaveLength(1);

    const habit = imported.habits[0]!;
    expect(habit.name).toBe('Wake up early');
    // Pre-v23 description mapped to question per migration 23
    expect(habit.question).toBe('Did you wake up early?');
    // -16742021 -> migration 14 (5) -> migration 21 (8 = Teal)
    expect(habit.colorIndex).toBe(8);
    expect(habit.frequency).toEqual({ numerator: 3, denominator: 7 });
    expect(habit.reminderTime).toBe('06:30');
    expect(habit.entries).toEqual({
      '2016-01-01': { status: 'yes' },
      '2016-01-02': { status: 'yes' },
      '2016-01-03': { status: 'yes' },
    });
  });

  it('matches upstream Loop 004 Night run Scores.csv to 4 decimal places and round-trips Loop CSV ZIP', () => {
    // Exact upstream fixture from `uhabits-core/assets/test/csv_export/004 Night run/`
    const upstreamHabitsCsv = [
      'Position,Name,Type,Question,Description,FrequencyNumerator,FrequencyDenominator,Color,Unit,Target Type,Target Value,Archived?,Category',
      '001,"Foo, Bar",YES_NO,Did you do foo bar?,,1,1,#303F9F,,,,false,"Health, Wellness"',
      '002,Night run,YES_NO,Did you run at night?,,1,3,#8E24AA,,,,false,',
    ].join('\n');

    const upstreamNightRunCheckmarks = [
      'Date,Value,Notes',
      '2015-01-23,YES_AUTO,',
      '2015-01-22,YES_AUTO,',
      '2015-01-21,YES_MANUAL,',
      '2015-01-18,YES_AUTO,',
      '2015-01-17,YES_AUTO,',
      '2015-01-16,YES_MANUAL,',
      '2015-01-15,YES_MANUAL,',
      '2015-01-14,YES_AUTO,',
      '2015-01-13,YES_AUTO,',
    ].join('\n');

    const upstreamZip = zipSync({
      'Habits.csv': strToU8(upstreamHabitsCsv),
      '001 Foo Bar/Checkmarks.csv': strToU8('Date,Value,Notes\n'),
      '002 Night run/Checkmarks.csv': strToU8(upstreamNightRunCheckmarks),
    });

    const imported = importLoopCsvZip(upstreamZip, '2015-01-25');
    expect(imported.habits).toHaveLength(2);
    expect(imported.habits[0]!.name).toBe('Foo, Bar');
    expect(imported.habits[0]!.category).toBe('Health, Wellness');
    expect(imported.habits[0]!.colorIndex).toBe(12); // #303F9F Indigo

    const nightRun = imported.habits[1]!;
    expect(nightRun.name).toBe('Night run');
    expect(nightRun.colorIndex).toBe(14); // #8E24AA Purple
    expect(nightRun.frequency).toEqual({ numerator: 1, denominator: 3 });
    // YES_AUTO rows must NOT be stored as manual entries
    expect(Object.keys(nightRun.entries).sort()).toEqual([
      '2015-01-15',
      '2015-01-16',
      '2015-01-21',
    ]);

    // Verify exact 4-decimal parity with upstream `004 Night run/Scores.csv`
    const analytics = computeHabitAnalytics(nightRun, '2015-01-25');
    const expectedScores: Record<string, string> = {
      '2015-01-25': '0.2182',
      '2015-01-24': '0.2094',
      '2015-01-23': '0.2003',
      '2015-01-22': '0.1909',
      '2015-01-21': '0.1812',
      '2015-01-20': '0.1557',
      '2015-01-19': '0.1293',
      '2015-01-18': '0.1020',
      '2015-01-17': '0.0740',
      '2015-01-16': '0.0450',
      '2015-01-15': '0.0152',
      '2015-01-14': '0.0000',
      '2015-01-13': '0.0000',
    };
    for (const [date, expected] of Object.entries(expectedScores)) {
      expect((analytics.scoresByDate[date] ?? 0).toFixed(4)).toBe(expected);
    }

    // Now export our full sample habits (boolean + measurable + quoted commas) to Loop CSV ZIP and re-import
    const exportedZip = exportLoopCsvZip(SAMPLE_HABITS, '2026-03-05');
    expect(isZipArchiveBytes(exportedZip)).toBe(true);

    const files = unzipSync(exportedZip);
    expect(files['Habits.csv']).toBeDefined();
    expect(files['Scores.csv']).toBeDefined();
    expect(files['Checkmarks.csv']).toBeDefined();
    expect(files['001 Meditate/Scores.csv']).toBeDefined();
    expect(files['001 Meditate/Checkmarks.csv']).toBeDefined();
    expect(files['002 Drink Water/Checkmarks.csv']).toBeDefined();
    expect(files['003 Limit Caffeine/Checkmarks.csv']).toBeDefined();

    const parsedHabitsCsv = parseCsvTable(strFromU8(files['Habits.csv']!));
    expect(parsedHabitsCsv[0]).toEqual([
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

    const roundTripped = importLoopCsvZip(exportedZip, '2026-03-05');
    expect(roundTripped.habits).toHaveLength(3);
    expect(roundTripped.habits[0]!.entries).toEqual(SAMPLE_HABITS[0]!.entries);
    expect(roundTripped.habits[1]!.entries).toEqual(SAMPLE_HABITS[1]!.entries);
    expect(roundTripped.habits[2]!.name).toBe('Limit, Caffeine');
    expect(roundTripped.habits[2]!.archived).toBe(true);
    expect(roundTripped.habits[2]!.targetType).toBe('at_most');
  });
});
