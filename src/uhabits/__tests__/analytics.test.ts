import { describe, expect, it } from 'vitest';
import { addDays, getDayOfWeek } from '../dates';
import { computeHabitAnalytics, nextBooleanEntryStatus } from '../entries';
import { buildStarterHabits, createHabitRecord, createInitialState } from '../starterData';
import { exportHabitsToCsv, parseUhabitsStateJson } from '../storage';
import type { IsoDate, RawHabitEntry } from '../types';

const TODAY: IsoDate = '2026-10-18'; // Sunday

describe('Boolean toggle cycle & non-daily YES_AUTO streaks', () => {
  it('cycles unknown -> yes -> skip -> no -> yes cleanly', () => {
    expect(nextBooleanEntryStatus('unknown')).toBe('yes');
    expect(nextBooleanEntryStatus('yes')).toBe('skip');
    expect(nextBooleanEntryStatus('skip')).toBe('no');
    expect(nextBooleanEntryStatus('no')).toBe('yes');
    expect(nextBooleanEntryStatus('yes_auto')).toBe('yes');
  });

  it('computes YES_AUTO rest days and uninterrupted streaks for 3x/week habits', () => {
    const entries: Record<IsoDate, RawHabitEntry> = {};
    // Complete every Mon, Wed, Fri across 3 weeks
    for (let offset = 20; offset >= 0; offset -= 1) {
      const date = addDays(TODAY, -offset);
      const dow = getDayOfWeek(date);
      if (dow === 1 || dow === 3 || dow === 5) {
        entries[date] = { status: 'yes' };
      }
    }

    const habit = createHabitRecord(
      { name: 'Strength Training', frequency: { numerator: 3, denominator: 7 }, entries },
      TODAY,
    );
    const analytics = computeHabitAnalytics(habit, TODAY);

    // Rest days between Mon/Wed/Fri should receive YES_AUTO
    const tuesday = addDays(TODAY, -5); // Tue Oct 13
    expect(analytics.computedEntries[tuesday]?.status).toBe('yes_auto');
    expect(analytics.computedEntries[tuesday]?.completed).toBe(true);
    expect(analytics.bestStreak).toBeGreaterThanOrEqual(14);
    expect(analytics.currentStreak).toBeGreaterThanOrEqual(14);
  });

  it('preserves in-progress streak when today is still pending (not marked missed)', () => {
    const entries: Record<IsoDate, RawHabitEntry> = {};
    for (let offset = 5; offset >= 1; offset -= 1) {
      entries[addDays(TODAY, -offset)] = { status: 'yes' };
    }
    const habit = createHabitRecord({ name: 'Journal', entries }, TODAY);
    const analyticsPending = computeHabitAnalytics(habit, TODAY);
    expect(analyticsPending.todayStatus).toBe('pending');
    expect(analyticsPending.currentStreak).toBe(5);

    // Explicitly marking today missed breaks the current streak
    const analyticsMissed = computeHabitAnalytics(
      { ...habit, entries: { ...entries, [TODAY]: { status: 'no' } } },
      TODAY,
    );
    expect(analyticsMissed.todayStatus).toBe('missed');
    expect(analyticsMissed.currentStreak).toBe(0);
    expect(analyticsMissed.bestStreak).toBe(5);
  });
});

describe('Day-of-week analytics & starter data realism', () => {
  it('identifies day-of-week drop-offs accurately', () => {
    const entries: Record<IsoDate, RawHabitEntry> = {};
    for (let offset = 27; offset >= 0; offset -= 1) {
      const date = addDays(TODAY, -offset);
      const dow = getDayOfWeek(date);
      // Skip/miss Saturdays & Sundays, complete Mon-Fri
      entries[date] = dow === 0 || dow === 6 ? { status: 'no' } : { status: 'yes' };
    }
    const habit = createHabitRecord({ name: 'Weekday Focus', entries }, TODAY);
    const analytics = computeHabitAnalytics(habit, TODAY);

    const mon = analytics.weekdayStats.find((w) => w.shortLabel === 'MON');
    const sat = analytics.weekdayStats.find((w) => w.shortLabel === 'SAT');
    expect(mon?.rate).toBe(1);
    expect(sat?.rate).toBe(0);
    expect(analytics.strongestDay?.rate).toBe(1);
    expect(analytics.weakestDay?.rate).toBe(0);
  });

  it('ships 6 realistic starter habits with 30 days of history and live strength rings', () => {
    const habits = buildStarterHabits(TODAY);
    expect(habits).toHaveLength(6);

    for (const habit of habits) {
      const analytics = computeHabitAnalytics(habit, TODAY);
      expect(analytics.currentStrengthPct).toBeGreaterThanOrEqual(45);
      expect(analytics.currentStrengthPct).toBeLessThanOrEqual(100);
      expect(analytics.bestStreak).toBeGreaterThanOrEqual(3);
      expect(analytics.scoreHistory30d).toHaveLength(30);
    }

    // Read Books deliberately models a Fri/Sat dip
    const reading = habits.find((h) => h.id === 'habit-read')!;
    const readingStats = computeHabitAnalytics(reading, TODAY);
    expect(readingStats.weakestDay?.shortLabel).toMatch(/FRI|SAT/);
  });

  it('round-trips JSON backup and exports valid CSV', () => {
    const initial = createInitialState(TODAY);
    const serialized = JSON.stringify(initial);
    const parsed = parseUhabitsStateJson(serialized, TODAY);
    expect(parsed?.habits).toHaveLength(6);
    expect(parsed?.habits[0].name).toBe('Morning Meditation');

    const csv = exportHabitsToCsv(initial.habits);
    expect(csv.split('\n')[0]).toBe(
      'Habit,Category,Type,Frequency,Target,Unit,Date,Status,Amount,Notes',
    );
    expect(csv).toContain('Morning Meditation');
    expect(csv).toContain('Drink Water');
  });
});
