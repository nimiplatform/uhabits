/**
 * Exact TypeScript port of Loop Habit Tracker's scientific exponential moving average
 * Habit Strength algorithm (`Score.kt` and `ScoreList.kt` from `iSoron/uhabits`, GPLv3).
 */

import { addDays, daysBetween } from './dates';
import {
  EntryValue,
  normalizeFrequency,
  type ComputedHabitEntry,
  type Frequency,
  type HabitScore,
  type IsoDate,
  type NumericalTargetType,
} from './types';

/**
 * Exact port of `Score.compute(frequency, previousScore, checkmarkValue)` from `Score.kt`:
 *
 *   multiplier = 0.5 ^ (sqrt(frequency) / 13.0)
 *   score = previousScore * multiplier + checkmarkValue * (1 - multiplier)
 *
 * Occasional missed days decay strength gradually rather than resetting progress to 0.
 */
export function computeHabitScore(
  frequency: number,
  previousScore: number,
  checkmarkValue: number,
): number {
  const multiplier = Math.pow(0.5, Math.sqrt(frequency) / 13.0);
  let score = previousScore * multiplier;
  score += checkmarkValue * (1.0 - multiplier);
  return score;
}

function clamp01(value: number): number {
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

export interface RecomputeScoresInput {
  readonly frequency: Frequency;
  readonly isNumerical: boolean;
  readonly targetType: NumericalTargetType;
  readonly targetValue: number;
  readonly computedEntries: Readonly<Record<IsoDate, ComputedHabitEntry>>;
  readonly from: IsoDate;
  readonly to: IsoDate;
}

/**
 * Exact port of `ScoreList.recompute(...)` from `ScoreList.kt`.
 *
 * Uses integer millis for measurable rolling sums (identical to upstream `rollingSum / 1000`)
 * to prevent floating-point drift across sliding windows, doubles `(numerator, denominator)`
 * for non-daily boolean habits to smooth irregular schedules, and freezes scores on `SKIP` days.
 */
export function recomputeHabitScores(
  input: RecomputeScoresInput,
): Readonly<Record<IsoDate, number>> {
  const totalDays = daysBetween(input.from, input.to);
  if (totalDays < 0) {
    return {};
  }

  const normalized = normalizeFrequency(input.frequency);
  let numerator = normalized.numerator;
  let denominator = normalized.denominator;
  const freq = numerator / denominator;
  const isAtMost = input.targetType === 'at_most';

  // Upstream ScoreList.kt lines 86-89:
  // For non-daily boolean habits, double numerator and denominator to smooth out
  // irregular repetition schedules (e.g. weekly habits done on different weekdays).
  if (!input.isNumerical && freq < 1.0) {
    numerator *= 2;
    denominator *= 2;
  }

  const window: number[] = [];
  let rollingSum = 0;
  let previousValue = input.isNumerical && isAtMost ? 1.0 : 0.0;
  const scores: Record<IsoDate, number> = {};

  for (let i = 0; i <= totalDays; i += 1) {
    const date = addDays(input.from, i);
    const entry = input.computedEntries[date];
    const isSkip = entry?.status === 'skip';

    if (!isSkip) {
      if (input.isNumerical) {
        const millis =
          entry && entry.status === 'value' ? Math.max(0, Math.round(entry.amount * 1000)) : 0;
        window.push(millis);
        if (window.length > denominator) {
          const oldest = window.shift() ?? 0;
          rollingSum -= Math.max(0, oldest);
        }
        rollingSum += millis;
        const normalizedRollingSum = rollingSum / 1000;

        let percentageCompleted: number;
        if (!isAtMost) {
          percentageCompleted =
            input.targetValue > 0 ? Math.min(1.0, normalizedRollingSum / input.targetValue) : 1.0;
        } else {
          percentageCompleted =
            input.targetValue > 0
              ? clamp01(1 - (normalizedRollingSum - input.targetValue) / input.targetValue)
              : normalizedRollingSum > 0
                ? 0.0
                : 1.0;
        }

        previousValue = computeHabitScore(freq, previousValue, percentageCompleted);
      } else {
        const boolVal = entry ? entry.rawValue : EntryValue.UNKNOWN;
        window.push(boolVal);
        if (window.length > denominator) {
          const oldest = window.shift() ?? EntryValue.UNKNOWN;
          if (oldest === EntryValue.YES_MANUAL) {
            rollingSum -= 1.0;
          }
        }
        if (boolVal === EntryValue.YES_MANUAL) {
          rollingSum += 1.0;
        }
        const percentageCompleted = Math.min(1.0, rollingSum / numerator);
        previousValue = computeHabitScore(freq, previousValue, percentageCompleted);
      }
    }

    scores[date] = previousValue;
  }

  return scores;
}

/**
 * Returns scores in chronological order (oldest -> newest) for chart plotting.
 */
export function getScoreSeries(
  scoresByDate: Readonly<Record<IsoDate, number>>,
  from: IsoDate,
  to: IsoDate,
): HabitScore[] {
  const totalDays = daysBetween(from, to);
  if (totalDays < 0) return [];
  const series: HabitScore[] = [];
  for (let i = 0; i <= totalDays; i += 1) {
    const date = addDays(from, i);
    series.push({
      date,
      value: scoresByDate[date] ?? 0,
    });
  }
  return series;
}
