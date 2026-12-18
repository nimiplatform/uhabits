import { describe, expect, it } from 'vitest';
import { addDays } from '../dates';
import { computeHabitAnalytics } from '../entries';
import { computeHabitScore } from '../score';
import { createHabitRecord } from '../starterData';
import type { Habit, IsoDate, RawHabitEntry } from '../types';

const TODAY: IsoDate = '2026-10-18';
const EPSILON = 1e-5;

function expectClose(actual: number, expected: number, eps = EPSILON): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(eps);
}

describe('Loop Habit Tracker exact exponential Habit Strength formula (Score.kt)', () => {
  it('matches upstream ScoreTest.test_compute_withDailyHabit verbatim', () => {
    const freq = 1.0;
    expectClose(computeHabitScore(freq, 0.0, 1.0), 0.051922);
    expectClose(computeHabitScore(freq, 0.5, 1.0), 0.525961);
    expectClose(computeHabitScore(freq, 0.75, 1.0), 0.762981);

    expectClose(computeHabitScore(freq, 0.0, 0.0), 0.0);
    expectClose(computeHabitScore(freq, 0.5, 0.0), 0.474039);
    expectClose(computeHabitScore(freq, 0.75, 0.0), 0.711058);
  });

  it('matches upstream ScoreTest.test_compute_withNonDailyHabit verbatim', () => {
    const freq = 1 / 3.0;
    expectClose(computeHabitScore(freq, 0.0, 1.0), 0.030314);
    expectClose(computeHabitScore(freq, 0.5, 1.0), 0.515157);
    expectClose(computeHabitScore(freq, 0.75, 1.0), 0.757578);

    expectClose(computeHabitScore(freq, 0.0, 0.0), 0.0);
    expectClose(computeHabitScore(freq, 0.5, 0.0), 0.484842);
    expectClose(computeHabitScore(freq, 0.75, 0.0), 0.727263);
  });

  it('decays gradually on an occasional missed day instead of resetting to 0', () => {
    const entries: Record<IsoDate, RawHabitEntry> = {};
    for (let offset = 19; offset >= 1; offset -= 1) {
      entries[addDays(TODAY, -offset)] = { status: 'yes' };
    }
    entries[TODAY] = { status: 'no' };

    const habit = createHabitRecord({ name: 'Daily Read', entries }, TODAY);
    const analytics = computeHabitAnalytics(habit, TODAY);
    // Yesterday's score after 19 days is 0.636894; 1 missed day decays it gradually to ~0.6038
    expect(analytics.currentScore).toBeGreaterThan(0.6);
    expect(analytics.currentScore).toBeLessThan(0.64);
  });
});

describe('Loop ScoreList exact parity (ScoreListTest.kt)', () => {
  it('matches upstream YesNoScoreListTest.test_getValue for 20 consecutive days', () => {
    const entries: Record<IsoDate, RawHabitEntry> = {};
    for (let i = 0; i < 20; i += 1) {
      entries[addDays(TODAY, -i)] = { status: 'yes' };
    }
    const habit = createHabitRecord({ name: 'Meditate', entries }, TODAY);
    const analytics = computeHabitAnalytics(habit, TODAY);

    const expected = [
      0.655747, 0.636894, 0.617008, 0.596033, 0.57391, 0.550574, 0.525961, 0.5, 0.472617,
      0.443734, 0.41327, 0.381137, 0.347244, 0.311495, 0.273788, 0.234017, 0.192067, 0.14782,
      0.101149, 0.051922, 0.0,
    ];
    expected.forEach((expVal, offset) => {
      const date = addDays(TODAY, -offset);
      expectClose(analytics.scoresByDate[date] ?? 0, expVal);
    });
  });

  it('freezes score cleanly on SKIP days (YesNoScoreListTest.test_getValueWithSkip)', () => {
    const entries: Record<IsoDate, RawHabitEntry> = {};
    for (let i = 0; i < 20; i += 1) {
      entries[addDays(TODAY, -i)] = { status: 'yes' };
    }
    entries[addDays(TODAY, -5)] = { status: 'skip' };
    entries[addDays(TODAY, -10)] = { status: 'skip' };
    entries[addDays(TODAY, -11)] = { status: 'skip' };

    const habit = createHabitRecord({ name: 'Meditate', entries }, TODAY);
    const analytics = computeHabitAnalytics(habit, TODAY);

    expectClose(analytics.scoresByDate[TODAY], 0.596033);
    // Skipped days hold the exact previous day's score
    expectClose(analytics.scoresByDate[addDays(TODAY, -5)], 0.472617);
    expectClose(analytics.scoresByDate[addDays(TODAY, -6)], 0.472617);
    expectClose(analytics.scoresByDate[addDays(TODAY, -10)], 0.347244);
    expectClose(analytics.scoresByDate[addDays(TODAY, -11)], 0.347244);
    expectClose(analytics.scoresByDate[addDays(TODAY, -12)], 0.347244);
  });

  it('converges imperfect and irregular non-daily schedules accurately', () => {
    // 2 of 3 times per week -> converges to 2/3
    const imperfectEntries: Record<IsoDate, RawHabitEntry> = {};
    let cursor = 0;
    for (let week = 0; week < 80; week += 1) {
      imperfectEntries[addDays(TODAY, -cursor)] = { status: 'yes' };
      imperfectEntries[addDays(TODAY, -(cursor + 1))] = { status: 'yes' };
      cursor += 7;
    }
    const habit3x = createHabitRecord(
      { name: 'Gym', frequency: { numerator: 3, denominator: 7 }, entries: imperfectEntries },
      TODAY,
    );
    expectClose(computeHabitAnalytics(habit3x, TODAY).currentScore, 2 / 3, 1e-3);

    // 1x/week performed on alternating ends of the week -> converges to 1.0 due to 2x smoothing
    const irregularEntries: Record<IsoDate, RawHabitEntry> = {};
    let idx = 0;
    for (let pair = 0; pair < 50; pair += 1) {
      irregularEntries[addDays(TODAY, -idx)] = { status: 'yes' };
      irregularEntries[addDays(TODAY, -(idx + 13))] = { status: 'yes' };
      idx += 14;
    }
    const habitWeekly = createHabitRecord(
      { name: 'Weekly Review', frequency: { numerator: 1, denominator: 7 }, entries: irregularEntries },
      TODAY,
    );
    expectClose(computeHabitAnalytics(habitWeekly, TODAY).currentScore, 1.0, 2e-3);
  });

  it('matches upstream NumericalAtLeastScoreListTest & SKIP semantics', () => {
    const entries: Record<IsoDate, RawHabitEntry> = {};
    for (let i = 0; i < 20; i += 1) {
      entries[addDays(TODAY, -i)] = { status: 'value', amount: 2.0 };
    }
    const habit: Habit = createHabitRecord(
      {
        name: 'Drink Water',
        type: 'measurable',
        targetValue: 2.0,
        targetType: 'at_least',
        unit: 'L',
        entries,
      },
      TODAY,
    );
    const analytics = computeHabitAnalytics(habit, TODAY);
    expectClose(analytics.currentScore, 0.655747);

    // Add skips at offsets 10 and 15 -> matches upstream 0.617008
    const entriesWithSkips: Record<IsoDate, RawHabitEntry> = {
      ...entries,
      [addDays(TODAY, -10)]: { status: 'skip' },
      [addDays(TODAY, -15)]: { status: 'skip' },
    };
    const skippedAnalytics = computeHabitAnalytics({ ...habit, entries: entriesWithSkips }, TODAY);
    expectClose(skippedAnalytics.currentScore, 0.617008);
    expectClose(skippedAnalytics.scoresByDate[addDays(TODAY, -10)], 0.347244);
    expectClose(skippedAnalytics.scoresByDate[addDays(TODAY, -11)], 0.347244);
  });

  it('matches upstream NumericalAtMostScoreListTest (starts at 1.0 and decays when exceeding limit)', () => {
    const entries: Record<IsoDate, RawHabitEntry> = {
      [addDays(TODAY, -20)]: { status: 'value', amount: 1.0 },
    };
    for (let i = 0; i < 20; i += 1) {
      entries[addDays(TODAY, -i)] = { status: 'value', amount: 5.0 };
    }
    const habit = createHabitRecord(
      {
        name: 'Limit Sugar',
        type: 'measurable',
        targetValue: 2.0,
        targetType: 'at_most',
        unit: 'servings',
        entries,
      },
      TODAY,
    );
    const analytics = computeHabitAnalytics(habit, TODAY);
    expectClose(analytics.scoresByDate[addDays(TODAY, -20)], 1.0);
    expectClose(analytics.currentScore, 0.344253);
  });
});
