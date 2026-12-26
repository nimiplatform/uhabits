import type { NimiLocalAppTextTurnEvent } from '@nimiplatform/sdk/app';
import { describe, expect, it, vi } from 'vitest';
import {
  parseFrequencySpec,
  parseGoalHabitsOutput,
  parseWeeklyCoachingOutput,
  streamGoalHabitPlan,
  streamWeeklyHabitCoaching,
} from '../coach';
import { NIMI_CONNECTION_REQUIRED_REASON_CODE, setRequireRuntimeOverride } from '../runtime';
import { computeHabitAnalytics } from '../../uhabits/entries';
import { buildStarterHabits } from '../../uhabits/starterData';

function createMockTextStream(events: NimiLocalAppTextTurnEvent[]) {
  const cancel = vi.fn(async () => undefined);
  return {
    cancel,
    async *[Symbol.asyncIterator]() {
      for (const evt of events) {
        yield evt;
      }
    },
  };
}

describe('AI Habit Coach parsers', () => {
  it('parses structured HABIT: blocks for boolean and measurable habits', () => {
    const raw = `
STRATEGY: Pair a quick mobility primer with an evening reading wind-down so neither habit competes for willpower.

HABIT:
NAME: Morning Mobility Flow
TYPE: boolean
QUESTION: Did you do 10 minutes of hip and shoulder mobility?
CATEGORY: Fitness
FREQUENCY: 1/1
TARGET: 0
TARGET_TYPE: at_least
UNIT:
REMINDER_TIME: 07:10
REMINDER_NOTE: Right after getting out of bed
COLOR: 8
RATIONALE: A short daily primer builds fast strength momentum with low friction.

HABIT:
NAME: Evening Non-Fiction Reading
TYPE: measurable
QUESTION: How many pages did you read before bed?
CATEGORY: Learning
FREQUENCY: 5/7
TARGET: 20
TARGET_TYPE: at_least
UNIT: pages
REMINDER_TIME: 21:45
REMINDER_NOTE: Keep book on pillow
COLOR: 2
RATIONALE: Five nights per week leaves room for social weekends without guilt.
`;

    const parsed = parseGoalHabitsOutput(raw);
    expect(parsed.strategySummary).toContain('mobility primer');
    expect(parsed.habits).toHaveLength(2);

    expect(parsed.habits[0]).toMatchObject({
      name: 'Morning Mobility Flow',
      type: 'boolean',
      category: 'Fitness',
      frequency: { numerator: 1, denominator: 1 },
      colorIndex: 8,
      reminderTime: '07:10',
    });

    expect(parsed.habits[1]).toMatchObject({
      name: 'Evening Non-Fiction Reading',
      type: 'measurable',
      targetValue: 20,
      targetType: 'at_least',
      unit: 'pages',
      frequency: { numerator: 5, denominator: 7 },
      colorIndex: 2,
    });
  });

  it('parses JSON-fenced habit plans cleanly', () => {
    const jsonOutput = [
      '```json',
      JSON.stringify({
        strategy: 'Start with two low-friction anchors.',
        habits: [
          {
            name: 'Evening Screen Curfew',
            type: 'measurable',
            question: 'How many minutes on screens after 10 PM?',
            category: 'Health',
            frequency: 'every day',
            targetValue: 15,
            targetType: 'at_most',
            unit: 'min',
            colorIndex: 13,
            rationale: 'Protects melatonin onset.',
          },
          {
            name: 'Trail Run',
            type: 'boolean',
            frequency: '3 times per week',
            category: 'Fitness',
            colorIndex: 7,
          },
        ],
      }),
      '```',
    ].join('\n');

    const parsed = parseGoalHabitsOutput(jsonOutput);
    expect(parsed.habits).toHaveLength(2);
    expect(parsed.habits[0].targetType).toBe('at_most');
    expect(parsed.habits[0].targetValue).toBe(15);
    expect(parsed.habits[1].frequency).toEqual({ numerator: 3, denominator: 7 });
  });

  it('parses natural-language frequency specs reliably', () => {
    expect(parseFrequencySpec('1/1')).toEqual({ numerator: 1, denominator: 1 });
    expect(parseFrequencySpec('3 times per week')).toEqual({ numerator: 3, denominator: 7 });
    expect(parseFrequencySpec('Every other day')).toEqual({ numerator: 1, denominator: 2 });
    expect(parseFrequencySpec('Every 3 days')).toEqual({ numerator: 1, denominator: 3 });
    expect(parseFrequencySpec('weekdays')).toEqual({ numerator: 5, denominator: 7 });
  });

  it('parses Weekly Coaching structured output', () => {
    const raw = `
HEADLINE: Strong Weekday Anchors, Soft Weekend Reading
SUMMARY: Your Morning Meditation (76%) and Drink Water (74%) curves show resilient compounding strength.
DROPOFF: Read Books dips on Friday and Saturday nights compared to Monday–Thursday.
ACTIONS:
- Lower weekend reading friction to 10 pages with an audiobook fallback.
- Use Skip cleanly on travel mornings to preserve strength momentum.
- Lock Deep Work Block right after coffee on Monday mornings.
`;
    const parsed = parseWeeklyCoachingOutput(raw);
    expect(parsed.headline).toBe('Strong Weekday Anchors, Soft Weekend Reading');
    expect(parsed.summary).toContain('Morning Meditation');
    expect(parsed.dropOffInsight).toContain('Friday and Saturday');
    expect(parsed.actions).toHaveLength(3);
  });
});

describe('AI Habit Coach Nimi runtime streaming', () => {
  it('returns connection-required without throwing when Nimi runtime is disconnected', async () => {
    setRequireRuntimeOverride(async () => ({
      ok: false,
      reason: 'disconnected',
      reasonCode: NIMI_CONNECTION_REQUIRED_REASON_CODE,
      prompted: true,
    }));

    const outcome = await streamGoalHabitPlan({
      goalPrompt: 'Build a realistic morning mobility & reading routine',
      existingHabits: [],
    });

    expect(outcome.status).toBe('connection-required');
  });

  it('streams weekly coaching using the declared `coach` slot', async () => {
    const today = '2026-10-18';
    const habits = buildStarterHabits(today);
    const analyticsById = Object.fromEntries(
      habits.map((h) => [h.id, computeHabitAnalytics(h, today)]),
    );

    const streamTurn = vi.fn(async () =>
      createMockTextStream([
        {
          type: 'delta',
          sequence: '1',
          traceId: 'trace-1',
          itemIndex: 0,
          text: 'HEADLINE: Steady Momentum\nSUMMARY: Great consistency.\n',
        },
        {
          type: 'delta',
          sequence: '2',
          traceId: 'trace-1',
          itemIndex: 0,
          text: 'DROPOFF: Weekend dips on Read Books.\nACTIONS:\n- Keep paperback visible.\n',
        },
        { type: 'completed', finishReason: 'stop' } as NimiLocalAppTextTurnEvent,
      ]),
    );

    const ac = new AbortController();
    setRequireRuntimeOverride(async (opts) => {
      expect(opts?.slotId).toBe('coach');
      return {
        ok: true,
        scope: {
          signal: ac.signal,
          client: {
            aiConfig: {
              get: async () => ({
                revision: '3',
                effectiveSelections: [{ capabilityContract: 'text.generate', state: 'ready', resource: { oneofKind: 'local' } }],
              }),
            },
            ai: { text: { streamTurn } },
          },
        } as never,
      };
    });

    const deltas: string[] = [];
    const outcome = await streamWeeklyHabitCoaching({
      habits,
      analyticsById,
      onDelta: (d) => deltas.push(d),
    });

    expect(outcome.status).toBe('completed');
    if (outcome.status === 'completed') {
      expect(outcome.coaching.headline).toBe('Steady Momentum');
      expect(outcome.coaching.actions).toEqual(['Keep paperback visible.']);
    }
    expect(deltas.length).toBe(2);
    expect(streamTurn).toHaveBeenCalledWith(
      expect.objectContaining({ selection: { slotId: 'coach', expectedRevision: '3' }, routePolicy: 'local-only' }),
    );
  });
  it('asks on every cloud turn and sends only the approved revision', async () => {
    const streamTurn = vi.fn(async (_input: unknown) => createMockTextStream([
      { type: 'completed', finishReason: 'stop' } as NimiLocalAppTextTurnEvent,
    ]));
    const resource = {
      oneofKind: 'cloud',
      cloud: { connector: { provider: 'Example AI', label: 'Personal' }, target: { target: { modelId: 'coach-v1' } } },
    };
    const get = vi.fn(async () => ({
      revision: '17',
      effectiveSelections: [{ capabilityContract: 'text.generate', state: 'ready', resource }],
    }));
    setRequireRuntimeOverride(async () => ({
      ok: true,
      scope: {
        signal: new AbortController().signal,
        client: { aiConfig: { get }, ai: { text: { streamTurn } } },
      } as never,
    }));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    try {
      const goal = { goalPrompt: 'Read more', existingHabits: [] };
      expect((await streamGoalHabitPlan(goal)).status).toBe('cancelled');
      expect(streamTurn).not.toHaveBeenCalled();
      expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/goal and all active habit names.*Example AI.*Personal.*coach-v1/s));
      await streamGoalHabitPlan(goal);
      expect(get).toHaveBeenCalledWith({ slotId: 'coach' });
      expect(confirm).toHaveBeenCalledTimes(2);
      expect(streamTurn).toHaveBeenCalledTimes(1);
      expect(streamTurn).toHaveBeenCalledWith(expect.objectContaining({
        selection: { slotId: 'coach', expectedRevision: '17' },
      }));
      expect(streamTurn.mock.calls[0]![0]).not.toHaveProperty('routePolicy');
    } finally {
      confirm.mockRestore();
    }
  });
});
