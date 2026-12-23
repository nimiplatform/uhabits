import {
  getNimiShell,
  waitForNimiShell,
  type NimiAppScope,
  type NimiAppSessionSnapshot,
  type NimiShellElement,
} from '@nimiplatform/app-shell';
import type {
  NimiAppIntegrationProvider,
  NimiIntegrationProviderOperation,
} from '@nimiplatform/sdk/app';
import { getTodayIso } from '../uhabits/dates';
import { computeHabitAnalytics } from '../uhabits/entries';
import { loadUhabitsState } from '../uhabits/storage';
import {
  formatFrequencyLabel,
  type HabitAnalytics,
  type HabitType,
  type IsoDate,
  type UhabitsState,
} from '../uhabits/types';

export const UHABITS_INTEGRATION_ID = 'io.github.nimiplatform.uhabits.habits.v1';
export const UHABITS_INTEGRATION_DISPLAY_NAME = 'Loop Habit Tracker · Habit Strength';
export const UHABITS_LIST_SUMMARY_OP = 'habits.list_summary';

export interface ExportedHabitSummary {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly type: HabitType;
  readonly frequencyLabel: string;
  readonly strengthPct: number;
  readonly strengthScore: number;
  readonly monthDeltaPct: number;
  readonly todayStatus: HabitAnalytics['todayStatus'];
  readonly todayAmount: number | null;
  readonly targetValue: number | null;
  readonly unit: string;
  readonly currentStreak: number;
  readonly bestStreak: number;
  readonly totalCompletions: number;
}

export interface ListHabitsSummaryInput {
  readonly category?: string;
  readonly includeArchived?: boolean;
  readonly limit?: number;
}

export interface ListHabitsSummaryOutput {
  readonly asOfDate: IsoDate;
  readonly totalActive: number;
  readonly completedToday: number;
  readonly averageStrengthPct: number;
  readonly habits: readonly ExportedHabitSummary[];
}

const LIST_SUMMARY_INPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    category: { type: 'string' },
    includeArchived: { type: 'boolean' },
    limit: { type: 'integer', minimum: 1, maximum: 200 },
  },
});

const LIST_SUMMARY_OUTPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    asOfDate: { type: 'string' },
    totalActive: { type: 'integer' },
    completedToday: { type: 'integer' },
    averageStrengthPct: { type: 'integer' },
    habits: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          category: { type: 'string' },
          type: { type: 'string', enum: ['boolean', 'measurable'] },
          frequencyLabel: { type: 'string' },
          strengthPct: { type: 'integer' },
          strengthScore: { type: 'number' },
          monthDeltaPct: { type: 'integer' },
          todayStatus: {
            type: 'string',
            enum: ['completed', 'auto', 'skipped', 'missed', 'pending'],
          },
          todayAmount: { type: ['number', 'null'] },
          targetValue: { type: ['number', 'null'] },
          unit: { type: 'string' },
          currentStreak: { type: 'integer' },
          bestStreak: { type: 'integer' },
          totalCompletions: { type: 'integer' },
        },
        required: [
          'id',
          'name',
          'category',
          'type',
          'frequencyLabel',
          'strengthPct',
          'strengthScore',
          'monthDeltaPct',
          'todayStatus',
          'todayAmount',
          'targetValue',
          'unit',
          'currentStreak',
          'bestStreak',
          'totalCompletions',
        ],
      },
    },
  },
  required: ['asOfDate', 'totalActive', 'completedToday', 'averageStrengthPct', 'habits'],
});

export const UHABITS_INTEGRATION_OPERATIONS: readonly NimiIntegrationProviderOperation[] = Object.freeze([
  {
    name: UHABITS_LIST_SUMMARY_OP,
    displayName: 'List active habits summary',
    description:
      'Read active Loop Habit Tracker habits with current exponential Habit Strength %, today completion status, and current/best streak lengths.',
    inputSchemaJson: LIST_SUMMARY_INPUT_SCHEMA,
    outputSchemaJson: LIST_SUMMARY_OUTPUT_SCHEMA,
    effect: 'read',
    supportsCancel: false,
    retryPolicy: 'none',
  },
]);

export function selectHabitsSummary(
  state: UhabitsState,
  input: ListHabitsSummaryInput = {},
  todayIso: IsoDate = getTodayIso(),
): ListHabitsSummaryOutput {
  const includeArchived = Boolean(input.includeArchived);
  const categoryFilter = input.category?.trim().toLowerCase() ?? '';
  const rawLimit =
    typeof input.limit === 'number' && Number.isFinite(input.limit) ? Math.trunc(input.limit) : 100;
  const limit = Math.max(1, Math.min(200, rawLimit));

  const filtered = state.habits
    .filter((habit) => {
      if (!includeArchived && habit.archived) return false;
      if (categoryFilter && habit.category.trim().toLowerCase() !== categoryFilter) return false;
      return true;
    })
    .sort((a, b) => a.position - b.position);

  const summaries: ExportedHabitSummary[] = filtered.slice(0, limit).map((habit) => {
    const analytics = computeHabitAnalytics(habit, todayIso);
    return {
      id: habit.id,
      name: habit.name,
      category: habit.category,
      type: habit.type,
      frequencyLabel: formatFrequencyLabel(habit.frequency),
      strengthPct: analytics.currentStrengthPct,
      strengthScore: Number(analytics.currentScore.toFixed(4)),
      monthDeltaPct: analytics.monthDeltaPct,
      todayStatus: analytics.todayStatus,
      todayAmount: analytics.todayAmount,
      targetValue: habit.type === 'measurable' ? habit.targetValue : null,
      unit: habit.unit,
      currentStreak: analytics.currentStreak,
      bestStreak: analytics.bestStreak,
      totalCompletions: analytics.totalCompletions,
    };
  });

  const completedToday = summaries.filter(
    (h) => h.todayStatus === 'completed' || h.todayStatus === 'auto',
  ).length;
  const averageStrengthPct =
    summaries.length > 0
      ? Math.round(summaries.reduce((acc, h) => acc + h.strengthPct, 0) / summaries.length)
      : 0;

  return {
    asOfDate: todayIso,
    totalActive: filtered.length,
    completedToday,
    averageStrengthPct,
    habits: summaries,
  };
}

export function dispatchUhabitsIntegrationOperation(
  readState: () => UhabitsState,
  operation: string,
  inputJson: string,
  todayIso: IsoDate = getTodayIso(),
): unknown {
  if (operation !== UHABITS_LIST_SUMMARY_OP) {
    throw new Error('UHABITS_UNSUPPORTED_OPERATION');
  }

  let parsed: unknown = {};
  if (inputJson && inputJson.trim().length > 0) {
    try {
      parsed = JSON.parse(inputJson) as unknown;
    } catch {
      throw new Error('UHABITS_INVALID_INPUT');
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('UHABITS_INVALID_INPUT');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.category !== undefined && typeof obj.category !== 'string') {
    throw new Error('UHABITS_INVALID_INPUT');
  }
  if (obj.includeArchived !== undefined && typeof obj.includeArchived !== 'boolean') {
    throw new Error('UHABITS_INVALID_INPUT');
  }
  if (obj.limit !== undefined && (typeof obj.limit !== 'number' || !Number.isFinite(obj.limit))) {
    throw new Error('UHABITS_INVALID_INPUT');
  }

  return selectHabitsSummary(
    readState(),
    {
      category: typeof obj.category === 'string' ? obj.category : undefined,
      includeArchived: typeof obj.includeArchived === 'boolean' ? obj.includeArchived : undefined,
      limit: typeof obj.limit === 'number' ? obj.limit : undefined,
    },
    todayIso,
  );
}

export async function serveUhabitsIntegrationScope(
  provider: NimiAppIntegrationProvider,
  readState: () => UhabitsState,
  signal: AbortSignal,
  getToday: () => IsoDate = getTodayIso,
): Promise<void> {
  const target = await provider.registerProvider({
    integrationId: UHABITS_INTEGRATION_ID,
    displayName: UHABITS_INTEGRATION_DISPLAY_NAME,
    skill:
      'Read active Loop Habit Tracker habits with current exponential Habit Strength percentages, today completion status, and streak lengths.',
    operations: [...UHABITS_INTEGRATION_OPERATIONS],
  });

  try {
    while (!signal.aborted) {
      let batch;
      try {
        batch = await provider.pollProvider({ waitMs: 25000 });
      } catch {
        if (signal.aborted) break;
        await new Promise((resolve) => setTimeout(resolve, 1500));
        continue;
      }

      for (const call of batch.calls) {
        if (signal.aborted) return;
        let resultJson = '';
        let errorCode = '';
        try {
          if (call.targetRef !== target.targetRef) {
            throw new Error('UHABITS_TARGET_MISMATCH');
          }
          const payload = dispatchUhabitsIntegrationOperation(
            readState,
            call.operation,
            call.inputJson,
            getToday(),
          );
          resultJson = JSON.stringify(payload);
        } catch (cause) {
          resultJson = '';
          errorCode =
            cause instanceof Error && /^UHABITS_[A-Z_]+$/.test(cause.message)
              ? cause.message
              : 'UHABITS_OPERATION_FAILED';
        }
        if (!signal.aborted) {
          await provider
            .completeProvider({
              callId: call.callId,
              resultJson,
              errorCode,
            })
            .catch(() => undefined);
        }
      }
    }
  } finally {
    await provider.unregisterProvider({ targetRef: target.targetRef }).catch(() => undefined);
  }
}

/**
 * Passively attaches to `<nimi-shell>` and registers `io.github.nimiplatform.uhabits.habits.v1`
 * whenever a Nimi Runtime scope is connected. Never opens Nimi Center or disrupts guest use.
 */
export function attachUhabitsIntegrationProvider(
  options: {
    readonly shell?: NimiShellElement | null;
    readonly readState?: () => UhabitsState;
    readonly getToday?: () => IsoDate;
  } = {},
): () => void {
  const readState = options.readState ?? loadUhabitsState;
  const getToday = options.getToday ?? getTodayIso;
  let disposed = false;
  let activeController: AbortController | null = null;
  let activeScopeRef: NimiAppScope | null = null;
  let boundShell: NimiShellElement | null = null;

  const stopCurrent = (): void => {
    activeController?.abort();
    activeController = null;
    activeScopeRef = null;
  };

  const startForScope = (scope: NimiAppScope | null | undefined): void => {
    if (disposed) return;
    if (!scope || scope.signal.aborted) {
      stopCurrent();
      return;
    }
    if (activeScopeRef === scope) return;
    stopCurrent();

    const candidate = (scope.client as { integration?: Partial<NimiAppIntegrationProvider> })
      .integration;
    if (
      !candidate ||
      typeof candidate.registerProvider !== 'function' ||
      typeof candidate.pollProvider !== 'function' ||
      typeof candidate.completeProvider !== 'function' ||
      typeof candidate.unregisterProvider !== 'function'
    ) {
      return;
    }
    const provider = candidate as NimiAppIntegrationProvider;

    const controller = new AbortController();
    activeController = controller;
    activeScopeRef = scope;

    const onScopeAbort = () => controller.abort();
    scope.signal.addEventListener('abort', onScopeAbort, { once: true });

    void serveUhabitsIntegrationScope(provider, readState, controller.signal, getToday)
      .catch(() => {
        // Provider unavailable or integration.provide not active on this session.
      })
      .finally(() => {
        scope.signal.removeEventListener('abort', onScopeAbort);
        if (activeController === controller) {
          activeController = null;
          activeScopeRef = null;
        }
      });
  };

  const onStateChange = (event: Event): void => {
    const detail = (event as CustomEvent<{ readonly snapshot?: NimiAppSessionSnapshot }>).detail;
    const snapshot = detail?.snapshot ?? boundShell?.snapshot;
    if (!snapshot) return;
    if (snapshot.revoked || snapshot.identity.status === 'signed-out') {
      stopCurrent();
      return;
    }
    if (snapshot.view?.scope) {
      startForScope(snapshot.view.scope);
    } else if (snapshot.runtime.status !== 'connected') {
      stopCurrent();
    }
  };

  const onScopeChange = (event: Event): void => {
    const detail = (event as CustomEvent<{ scope?: NimiAppScope | null }>).detail;
    if (boundShell?.snapshot?.revoked) {
      stopCurrent();
      return;
    }
    startForScope(detail?.scope ?? null);
  };

  const onRevoked = (): void => {
    stopCurrent();
  };

  const bind = (shell: NimiShellElement): void => {
    if (disposed || boundShell === shell) return;
    boundShell = shell;
    shell.addEventListener('nimi:state-change', onStateChange);
    shell.addEventListener('nimi:scope-change', onScopeChange);
    shell.addEventListener('nimi:revoked', onRevoked);
    if (!shell.snapshot?.revoked) {
      startForScope(shell.snapshot?.view?.scope ?? shell.scope);
    }
  };

  const immediate = options.shell ?? getNimiShell();
  if (immediate) {
    bind(immediate);
  } else if (typeof document !== 'undefined') {
    void waitForNimiShell({ timeoutMs: 15_000 })
      .then((shell) => bind(shell))
      .catch(() => undefined);
  }

  return () => {
    disposed = true;
    stopCurrent();
    if (boundShell) {
      boundShell.removeEventListener('nimi:state-change', onStateChange);
      boundShell.removeEventListener('nimi:scope-change', onScopeChange);
      boundShell.removeEventListener('nimi:revoked', onRevoked);
      boundShell = null;
    }
  };
}
