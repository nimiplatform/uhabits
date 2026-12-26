import type {
  NimiLocalAppTextMessage,
  NimiLocalAppTextTurnEvent,
  NimiLocalAppTextTurnInput,
} from '@nimiplatform/sdk/app';
import { clampColorIndex } from '../uhabits/palette';
import {
  formatFrequencyLabel,
  normalizeFrequency,
  type Frequency,
  type Habit,
  type HabitAnalytics,
  type HabitType,
  type NumericalTargetType,
} from '../uhabits/types';
import {
  getNimiAccountEpoch,
  guardNimiRuntime,
  isNimiConnectionRequiredResult,
  registerActiveNimiOperation,
  type NimiRequireRuntimeBlockedResult,
} from './runtime';

export interface ParsedWeeklyCoaching {
  readonly headline: string;
  readonly summary: string;
  readonly dropOffInsight: string;
  readonly actions: readonly string[];
  readonly rawText: string;
}

export type WeeklyCoachingOutcome =
  | { readonly status: 'completed'; readonly coaching: ParsedWeeklyCoaching }
  | { readonly status: 'cancelled'; readonly partialText: string }
  | { readonly status: 'connection-required'; readonly blocked: NimiRequireRuntimeBlockedResult }
  | { readonly status: 'failed'; readonly message: string; readonly partialText: string };

export interface SuggestedHabitDraft {
  readonly name: string;
  readonly question: string;
  readonly category: string;
  readonly type: HabitType;
  readonly frequency: Frequency;
  readonly targetValue: number;
  readonly targetType: NumericalTargetType;
  readonly unit: string;
  readonly reminderTime: string;
  readonly reminderNote: string;
  readonly colorIndex: number;
  readonly rationale: string;
}

export interface ParsedGoalHabits {
  readonly strategySummary: string;
  readonly habits: readonly SuggestedHabitDraft[];
  readonly rawText: string;
}

export type GoalDesignOutcome =
  | { readonly status: 'completed'; readonly plan: ParsedGoalHabits }
  | { readonly status: 'cancelled'; readonly partialText: string }
  | { readonly status: 'connection-required'; readonly blocked: NimiRequireRuntimeBlockedResult }
  | { readonly status: 'failed'; readonly message: string; readonly partialText: string };

type RawStreamOutcome =
  | { readonly status: 'completed'; readonly text: string }
  | { readonly status: 'cancelled'; readonly partialText: string }
  | { readonly status: 'connection-required'; readonly blocked: NimiRequireRuntimeBlockedResult }
  | { readonly status: 'failed'; readonly message: string; readonly partialText: string };

async function runCoachTextStream(input: {
  readonly feature: string;
  readonly sharedData: string;
  readonly messages: NimiLocalAppTextMessage[];
  readonly temperature?: number;
  readonly maxTokens?: number;
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string, accumulated: string) => void;
}): Promise<RawStreamOutcome> {
  const startEpoch = getNimiAccountEpoch();
  const guard = await guardNimiRuntime({
    feature: input.feature,
    action: 'ai',
    slotId: 'coach',
  });
  if (!guard.ok) {
    return { status: 'connection-required', blocked: guard };
  }

  const scope = guard.scope;
  if (scope.signal.aborted || input.signal?.aborted || getNimiAccountEpoch() !== startEpoch) {
    return { status: 'cancelled', partialText: '' };
  }

  let cancelled = false;
  let streamCancel: (() => Promise<void>) | null = null;
  const triggerCancel = () => {
    if (cancelled) return;
    cancelled = true;
    void streamCancel?.().catch(() => undefined);
  };

  const unregister = registerActiveNimiOperation(triggerCancel);
  const onCallerAbort = () => triggerCancel();
  const onScopeAbort = () => triggerCancel();
  input.signal?.addEventListener('abort', onCallerAbort, { once: true });
  scope.signal.addEventListener('abort', onScopeAbort, { once: true });

  let accumulated = '';
  let sawTerminal = false;

  try {
    const { revision, effectiveSelections } = await scope.client.aiConfig.get({ slotId: 'coach' });
    if (cancelled || getNimiAccountEpoch() !== startEpoch) {
      return { status: 'cancelled', partialText: '' };
    }
    const model = effectiveSelections.find((item) => item.capabilityContract === 'text.generate');
    const resource = model?.resource;
    if (model?.state !== 'ready' || (resource?.oneofKind !== 'local' && resource?.oneofKind !== 'cloud')) {
      throw new Error('Choose an available local or cloud coach model in Nimi Center.');
    }
    if (resource.oneofKind === 'cloud') {
      const { connector, target } = resource.cloud;
      const approved = window.confirm(
        `Send ${input.sharedData} to ${connector.provider} (${connector.label}) for this request?\n` +
        `Cloud model: ${target.target.modelId}\n\nCancel to keep this information on your PC.`,
      );
      if (!approved || cancelled || getNimiAccountEpoch() !== startEpoch) {
        return { status: 'cancelled', partialText: '' };
      }
    }
    const turnInput: NimiLocalAppTextTurnInput = {
      selection: { slotId: 'coach', expectedRevision: revision },
      ...(resource.oneofKind === 'local' && { routePolicy: 'local-only' }),
      messages: input.messages,
      ...(input.temperature !== undefined ? { temperature: input.temperature } : {}),
      ...(input.maxTokens !== undefined ? { maxTokens: input.maxTokens } : {}),
    };

    const stream = await scope.client.ai.text.streamTurn(turnInput);
    streamCancel = () => stream.cancel();

    if (cancelled || scope.signal.aborted || input.signal?.aborted || getNimiAccountEpoch() !== startEpoch) {
      await stream.cancel().catch(() => undefined);
      return { status: 'cancelled', partialText: '' };
    }

    for await (const event of stream as AsyncIterable<NimiLocalAppTextTurnEvent>) {
      if (cancelled || scope.signal.aborted || input.signal?.aborted || getNimiAccountEpoch() !== startEpoch) {
        await stream.cancel().catch(() => undefined);
        return {
          status: 'cancelled',
          partialText: getNimiAccountEpoch() === startEpoch ? accumulated : '',
        };
      }

      if (event.type === 'delta') {
        accumulated += event.text;
        input.onDelta?.(event.text, accumulated);
      } else if (event.type === 'completed') {
        sawTerminal = true;
        if (getNimiAccountEpoch() !== startEpoch) {
          return { status: 'cancelled', partialText: '' };
        }
        return { status: 'completed', text: accumulated };
      } else if (event.type === 'failed') {
        sawTerminal = true;
        const message = event.actionHint
          ? `${event.reasonCode}: ${event.actionHint}`
          : `AI coaching failed (${event.reasonCode})`;
        return { status: 'failed', message, partialText: accumulated };
      }
    }

    if (!sawTerminal) {
      if (cancelled || getNimiAccountEpoch() !== startEpoch) {
        return {
          status: 'cancelled',
          partialText: getNimiAccountEpoch() === startEpoch ? accumulated : '',
        };
      }
      if (accumulated.trim().length > 0) {
        return { status: 'completed', text: accumulated };
      }
      return {
        status: 'failed',
        message: 'Stream ended before returning coaching output.',
        partialText: accumulated,
      };
    }

    return { status: 'completed', text: accumulated };
  } catch (error) {
    if (cancelled || scope.signal.aborted || input.signal?.aborted || getNimiAccountEpoch() !== startEpoch) {
      return {
        status: 'cancelled',
        partialText: getNimiAccountEpoch() === startEpoch ? accumulated : '',
      };
    }
    if (isNimiConnectionRequiredResult(error)) {
      return { status: 'connection-required', blocked: error };
    }
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : String(error),
      partialText: accumulated,
    };
  } finally {
    unregister();
    input.signal?.removeEventListener('abort', onCallerAbort);
    scope.signal.removeEventListener('abort', onScopeAbort);
  }
}

function cleanText(value: string): string {
  return value
    .replace(/^\*\*|\*\*$/g, '')
    .replace(/^["“]|["”]$/g, '')
    .trim();
}

export function buildWeeklyCoachingMessages(
  habits: readonly Habit[],
  analyticsById: Readonly<Record<string, HabitAnalytics>>,
  options: { readonly focusHabitId?: string | null; readonly note?: string } = {},
): NimiLocalAppTextMessage[] {
  const activeHabits = habits.filter((h) => !h.archived);
  const focusHabit = options.focusHabitId
    ? activeHabits.find((h) => h.id === options.focusHabitId) ?? null
    : null;

  const lines = activeHabits.map((h) => {
    const a = analyticsById[h.id];
    if (!a) return `- ${h.name} (${formatFrequencyLabel(h.frequency)})`;
    const dowSummary = a.weekdayStats
      .map((w) => `${w.shortLabel}:${Math.round(w.rate * 100)}%`)
      .join(' ');
    const targetInfo =
      h.type === 'measurable'
        ? ` | Target ${h.targetType === 'at_most' ? '≤' : '≥'} ${h.targetValue} ${h.unit}`
        : '';
    const deltaSign = a.monthDeltaPct >= 0 ? '+' : '';
    return `- ${h.name} [${h.category}] (${formatFrequencyLabel(h.frequency)}${targetInfo}): Strength ${a.currentStrengthPct}% (30d ${deltaSign}${a.monthDeltaPct}%), Streak ${a.currentStreak}d (Best ${a.bestStreak}d), Today=${a.todayStatus} | Weekdays: ${dowSummary}`;
  });

  const systemPrompt = [
    'You are Loop Habit Tracker\'s scientific AI Habit Coach.',
    'You understand Loop\'s exponential moving average Habit Strength score (occasional misses decay gradually; consistency over time compounds).',
    'Give calm, specific, non-judgmental weekly habit coaching grounded directly in the user\'s actual strength curves, 30-day deltas, streaks, and day-of-week drop-offs.',
    'Respond using this exact format:',
    'HEADLINE: <Short encouraging weekly coaching headline>',
    'SUMMARY: <2-3 concise sentences synthesizing overall habit momentum and standout strength>',
    'DROPOFF: <1-2 sentences diagnosing the clearest day-of-week or schedule friction pattern>',
    'ACTIONS:',
    '- <Specific, small behavioral adjustment for this week>',
    '- <Second concrete adjustment>',
    '- <Third concrete adjustment>',
  ].join('\n');

  const userLines = [
    'Active habits & 12-week strength analytics:',
    ...(lines.length > 0 ? lines : ['- (No active habits yet)']),
    focusHabit ? `\nPay special attention to habit: ${focusHabit.name}` : '',
    options.note?.trim() ? `\nUser reflection / question: ${options.note.trim()}` : '',
  ].filter(Boolean);

  return [
    { role: 'system', text: systemPrompt },
    { role: 'user', text: userLines.join('\n') },
  ];
}

export function parseWeeklyCoachingOutput(rawText: string): ParsedWeeklyCoaching {
  const trimmed = rawText.trim();
  const extract = (pattern: RegExp): string => {
    const m = trimmed.match(pattern);
    return m ? cleanText(m[1]) : '';
  };

  const headline =
    extract(/^(?:\*\*)?HEADLINE(?:\*\*)?\s*:\s*(.+)$/im) || 'Weekly Habit Strength Check-In';
  const summary =
    extract(/^(?:\*\*)?SUMMARY(?:\*\*)?\s*:\s*([\s\S]*?)(?=^(?:\*\*)?(?:DROPOFF|ACTIONS)(?:\*\*)?\s*:|$)/im) ||
    trimmed
      .split(/\r?\n/)
      .filter((line) => line.trim() && !/^(HEADLINE|DROPOFF|ACTIONS)\s*:/i.test(line.trim()))
      .slice(0, 3)
      .join(' ')
      .trim();
  const dropOffInsight = extract(
    /^(?:\*\*)?(?:DROPOFF|DROP-OFF|PATTERN)(?:\*\*)?\s*:\s*([\s\S]*?)(?=^(?:\*\*)?ACTIONS(?:\*\*)?\s*:|$)/im,
  );

  const actionsMatch = trimmed.match(/^(?:\*\*)?ACTIONS(?:\*\*)?\s*:\s*([\s\S]+)$/im);
  const actions = (actionsMatch ? actionsMatch[1] : '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+\.)\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 5);

  return {
    headline,
    summary: summary || trimmed,
    dropOffInsight,
    actions,
    rawText: trimmed,
  };
}

export async function streamWeeklyHabitCoaching(input: {
  readonly habits: readonly Habit[];
  readonly analyticsById: Readonly<Record<string, HabitAnalytics>>;
  readonly focusHabitId?: string | null;
  readonly note?: string;
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string, accumulated: string) => void;
}): Promise<WeeklyCoachingOutcome> {
  const messages = buildWeeklyCoachingMessages(input.habits, input.analyticsById, {
    focusHabitId: input.focusHabitId,
    note: input.note,
  });

  const result = await runCoachTextStream({
    feature: 'AI Habit Coach · Weekly Analysis',
    sharedData: 'all active habit names, categories, schedules, targets, progress, streaks and your weekly question',
    messages,
    temperature: 0.55,
    maxTokens: 1100,
    signal: input.signal,
    onDelta: input.onDelta,
  });

  if (result.status !== 'completed') return result;

  return {
    status: 'completed',
    coaching: parseWeeklyCoachingOutput(result.text),
  };
}

export function buildGoalHabitMessages(
  goalPrompt: string,
  existingHabits: readonly Habit[],
): NimiLocalAppTextMessage[] {
  const existingNames = existingHabits.filter((h) => !h.archived).map((h) => h.name);
  const systemPrompt = [
    'You are Loop Habit Tracker\'s AI Habit Designer.',
    'Turn a user\'s personal goal into 3–4 realistic, small, sustainable habits that fit Loop Habit Tracker (either Boolean yes/no or Measurable numeric targets).',
    'Avoid suggesting habits that duplicate what the user already tracks.',
    'Respond ONLY using this exact structured format so each habit can be added in one click:',
    'STRATEGY: <1-2 sentences explaining how these habits work together sustainably>',
    '',
    'HABIT:',
    'NAME: <Short 2-4 word habit title>',
    'TYPE: <boolean | measurable>',
    'QUESTION: <Daily prompt question, e.g. Did you stretch for 10 minutes today?>',
    'CATEGORY: <Mindfulness | Health | Fitness | Learning | Focus | Lifestyle>',
    'FREQUENCY: <numerator/denominator, e.g. 1/1 for every day, 3/7 for 3x per week, 1/2 for every other day>',
    'TARGET: <Positive number for measurable habits, or 0 for boolean>',
    'TARGET_TYPE: <at_least | at_most>',
    'UNIT: <Unit for measurable habits like min, pages, L, km, or empty for boolean>',
    'REMINDER_TIME: <HH:MM 24h cue time, e.g. 07:30>',
    'REMINDER_NOTE: <Short implementation-intention cue, e.g. Right after morning coffee>',
    'COLOR: <Integer 0-15 from Loop palette>',
    'RATIONALE: <1 crisp sentence on why this habit builds momentum>',
    '',
    'Repeat the HABIT: block for 3 to 4 complementary habits.',
  ].join('\n');

  const userLines = [
    `Personal goal: ${goalPrompt.trim()}`,
    existingNames.length > 0 ? `Already tracked habits (do not duplicate): ${existingNames.join(', ')}` : '',
  ].filter(Boolean);

  return [
    { role: 'system', text: systemPrompt },
    { role: 'user', text: userLines.join('\n') },
  ];
}

export function parseFrequencySpec(raw: unknown): Frequency {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if (typeof obj.numerator === 'number' && typeof obj.denominator === 'number') {
      return normalizeFrequency({ numerator: obj.numerator, denominator: obj.denominator });
    }
  }
  if (typeof raw !== 'string') return { numerator: 1, denominator: 1 };
  const s = raw.trim().toLowerCase();
  const slashMatch = s.match(/(\d+)\s*\/\s*(\d+)/);
  if (slashMatch) {
    return normalizeFrequency({
      numerator: Number.parseInt(slashMatch[1], 10),
      denominator: Number.parseInt(slashMatch[2], 10),
    });
  }
  const perWeekMatch = s.match(/(\d+)\s*(?:x|×|times)?\s*(?:per|a|\/)\s*week/);
  if (perWeekMatch) {
    return normalizeFrequency({
      numerator: Number.parseInt(perWeekMatch[1], 10),
      denominator: 7,
    });
  }
  const everyXDays = s.match(/every\s+(\d+)\s+days?/);
  if (everyXDays) {
    return normalizeFrequency({
      numerator: 1,
      denominator: Number.parseInt(everyXDays[1], 10),
    });
  }
  if (s.includes('other day')) return { numerator: 1, denominator: 2 };
  if (s.includes('weekly') || s.includes('once a week')) return { numerator: 1, denominator: 7 };
  if (s.includes('weekday')) return { numerator: 5, denominator: 7 };
  return { numerator: 1, denominator: 1 };
}

function normalizeHabitType(raw: unknown, hasTarget: boolean): HabitType {
  if (typeof raw === 'string') {
    const c = raw.trim().toLowerCase();
    if (c === 'measurable' || c === 'numeric' || c === 'numerical' || c === 'number' || c === 'quantity') {
      return 'measurable';
    }
    if (c === 'boolean' || c === 'yes_no' || c === 'yes/no' || c === 'checkbox') {
      return 'boolean';
    }
  }
  return hasTarget ? 'measurable' : 'boolean';
}

function normalizeTargetType(raw: unknown): NumericalTargetType {
  if (typeof raw === 'string') {
    const c = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (c === 'at_most' || c === 'max' || c === 'maximum' || c === 'limit' || c === 'under') {
      return 'at_most';
    }
  }
  return 'at_least';
}

function parsePositiveNumber(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  if (typeof raw === 'string') {
    const m = raw.match(/\d+(?:\.\d+)?/);
    if (m) {
      const val = Number.parseFloat(m[0]);
      if (Number.isFinite(val) && val > 0) return val;
    }
  }
  return 0;
}

const DEFAULT_SUGGESTION_COLORS = [8, 11, 2, 15, 7, 13] as const;

function tryParseJsonGoalHabits(trimmed: string): ParsedGoalHabits | null {
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fence ? fence[1].trim() : trimmed;
  if (!candidate.startsWith('{') && !candidate.startsWith('[')) return null;

  try {
    const parsed = JSON.parse(candidate) as unknown;
    const rawList = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).habits)
        ? ((parsed as Record<string, unknown>).habits as unknown[])
        : null;
    if (!rawList) return null;

    const strategySummary =
      !Array.isArray(parsed) &&
      parsed &&
      typeof parsed === 'object' &&
      typeof (parsed as Record<string, unknown>).strategy === 'string'
        ? cleanText((parsed as Record<string, unknown>).strategy as string)
        : !Array.isArray(parsed) &&
            parsed &&
            typeof parsed === 'object' &&
            typeof (parsed as Record<string, unknown>).strategySummary === 'string'
          ? cleanText((parsed as Record<string, unknown>).strategySummary as string)
          : 'Structured habits designed to build steady Habit Strength.';

    const seen = new Set<string>();
    const habits: SuggestedHabitDraft[] = [];

    for (let i = 0; i < rawList.length; i += 1) {
      const item = rawList[i];
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const obj = item as Record<string, unknown>;
      const name = typeof obj.name === 'string' ? cleanText(obj.name) : '';
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      const targetNum = parsePositiveNumber(obj.targetValue ?? obj.target);
      const unit = typeof obj.unit === 'string' ? cleanText(obj.unit) : '';
      const type = normalizeHabitType(obj.type, targetNum > 0 && unit.length > 0);
      const colorRaw = typeof obj.colorIndex === 'number' ? obj.colorIndex : obj.color;
      const colorIndex =
        typeof colorRaw === 'number' && Number.isFinite(colorRaw)
          ? clampColorIndex(colorRaw)
          : DEFAULT_SUGGESTION_COLORS[habits.length % DEFAULT_SUGGESTION_COLORS.length];

      habits.push({
        name,
        question:
          typeof obj.question === 'string' && obj.question.trim()
            ? cleanText(obj.question)
            : `Did you complete ${name.toLowerCase()} today?`,
        category:
          typeof obj.category === 'string' && obj.category.trim() ? cleanText(obj.category) : 'General',
        type,
        frequency: parseFrequencySpec(obj.frequency),
        targetValue: type === 'measurable' ? Math.max(1, targetNum) : 0,
        targetType: normalizeTargetType(obj.targetType ?? obj.target_type),
        unit: type === 'measurable' ? unit || 'min' : '',
        reminderTime: typeof obj.reminderTime === 'string' ? cleanText(obj.reminderTime) : '',
        reminderNote: typeof obj.reminderNote === 'string' ? cleanText(obj.reminderNote) : '',
        colorIndex,
        rationale: typeof obj.rationale === 'string' ? cleanText(obj.rationale) : '',
      });
    }

    if (habits.length === 0) return null;
    return { strategySummary, habits, rawText: trimmed };
  } catch {
    return null;
  }
}

export function parseGoalHabitsOutput(rawText: string): ParsedGoalHabits {
  const trimmed = rawText.trim();
  const jsonParsed = tryParseJsonGoalHabits(trimmed);
  if (jsonParsed) return jsonParsed;

  const strategyMatch = trimmed.match(/^(?:\*\*)?STRATEGY(?:\*\*)?\s*:\s*(.+)$/im);
  const strategySummary = strategyMatch
    ? cleanText(strategyMatch[1])
    : 'Structured habits tailored to build gradual, resilient Habit Strength.';

  const segments = trimmed.split(/(?=^(?:#+\s*)?(?:\*\*)?HABIT(?:\s*\d+)?(?:\*\*)?\s*:?)/im);
  const habits: SuggestedHabitDraft[] = [];
  const seen = new Set<string>();

  const parseBlock = (block: string) => {
    const field = (pattern: string): string => {
      const rx = new RegExp(`^(?:[-*]\\s*)?(?:\\*\\*)?(?:${pattern})(?:\\*\\*)?\\s*:\\s*(.+)$`, 'im');
      const m = block.match(rx);
      return m ? cleanText(m[1]) : '';
    };

    const name = field('NAME|TITLE|HABIT_NAME');
    if (!name) return;
    const key = name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);

    const targetNum = parsePositiveNumber(field('TARGET|TARGET_VALUE|GOAL'));
    const unit = field('UNIT');
    const type = normalizeHabitType(field('TYPE|HABIT_TYPE'), targetNum > 0 && unit.length > 0);
    const freqRaw = field('FREQUENCY|SCHEDULE');
    const colorStr = field('COLOR|COLOR_INDEX');
    const parsedColor = /^\d+$/.test(colorStr)
      ? clampColorIndex(Number.parseInt(colorStr, 10))
      : DEFAULT_SUGGESTION_COLORS[habits.length % DEFAULT_SUGGESTION_COLORS.length];

    habits.push({
      name,
      question: field('QUESTION|PROMPT') || `Did you complete ${name.toLowerCase()} today?`,
      category: field('CATEGORY') || 'General',
      type,
      frequency: parseFrequencySpec(freqRaw),
      targetValue: type === 'measurable' ? Math.max(1, targetNum) : 0,
      targetType: normalizeTargetType(field('TARGET_TYPE')),
      unit: type === 'measurable' ? unit || 'min' : '',
      reminderTime: field('REMINDER_TIME|TIME'),
      reminderNote: field('REMINDER_NOTE|CUE|REMINDER'),
      colorIndex: parsedColor,
      rationale: field('RATIONALE|WHY|REASON'),
    });
  };

  if (segments.length > 1) {
    for (const seg of segments.slice(1)) {
      parseBlock(seg);
    }
  } else {
    const nameBlocks = trimmed.split(/(?=^(?:[-*]\s*)?(?:\d+\.\s*)?(?:\*\*)?NAME(?:\*\*)?\s*:)/im);
    for (const seg of nameBlocks) {
      parseBlock(seg);
    }
  }

  return {
    strategySummary,
    habits,
    rawText: trimmed,
  };
}

export async function streamGoalHabitPlan(input: {
  readonly goalPrompt: string;
  readonly existingHabits: readonly Habit[];
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string, accumulated: string) => void;
}): Promise<GoalDesignOutcome> {
  const messages = buildGoalHabitMessages(input.goalPrompt, input.existingHabits);
  const result = await runCoachTextStream({
    feature: 'AI Habit Coach · Habit Designer',
    sharedData: 'your goal and all active habit names',
    messages,
    temperature: 0.65,
    maxTokens: 1400,
    signal: input.signal,
    onDelta: input.onDelta,
  });

  if (result.status !== 'completed') return result;

  return {
    status: 'completed',
    plan: parseGoalHabitsOutput(result.text),
  };
}
