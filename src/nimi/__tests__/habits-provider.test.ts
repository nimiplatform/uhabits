import type { NimiShellElement } from '@nimiplatform/app-shell';
import { describe, expect, it, vi } from 'vitest';
import {
  attachUhabitsIntegrationProvider,
  dispatchUhabitsIntegrationOperation,
  UHABITS_INTEGRATION_DISPLAY_NAME,
  UHABITS_INTEGRATION_ID,
  UHABITS_INTEGRATION_OPERATIONS,
  UHABITS_LIST_SUMMARY_OP,
  type ListHabitsSummaryOutput,
} from '../habits-provider';
import { createInitialState } from '../../uhabits/starterData';

const TODAY = '2026-10-18';

describe('uhabits cross-app integration provider (io.github.nimiplatform.uhabits.habits.v1)', () => {
  it('declares exact required integration metadata and operation contract', () => {
    expect(UHABITS_INTEGRATION_ID).toBe('io.github.nimiplatform.uhabits.habits.v1');
    expect(UHABITS_INTEGRATION_DISPLAY_NAME).toBe('Loop Habit Tracker · Habit Strength');
    expect(UHABITS_INTEGRATION_OPERATIONS).toHaveLength(1);
    expect(UHABITS_INTEGRATION_OPERATIONS[0]).toMatchObject({
      name: 'habits.list_summary',
      effect: 'read',
      retryPolicy: 'none',
      supportsCancel: false,
    });
  });

  it('returns active habits with strength %, today completion status, and streaks', () => {
    const state = createInitialState(TODAY);
    const out = dispatchUhabitsIntegrationOperation(
      () => state,
      UHABITS_LIST_SUMMARY_OP,
      '{}',
      TODAY,
    ) as ListHabitsSummaryOutput;

    expect(out.asOfDate).toBe(TODAY);
    expect(out.totalActive).toBe(6);
    expect(out.habits).toHaveLength(6);
    expect(out.averageStrengthPct).toBeGreaterThan(50);

    const med = out.habits.find((h) => h.id === 'habit-meditate')!;
    expect(med.strengthPct).toBeGreaterThan(60);
    expect(med.todayStatus).toBe('completed');
    expect(med.currentStreak).toBeGreaterThanOrEqual(5);

    // Supports category filtering
    const healthOnly = dispatchUhabitsIntegrationOperation(
      () => state,
      UHABITS_LIST_SUMMARY_OP,
      JSON.stringify({ category: 'Health' }),
      TODAY,
    ) as ListHabitsSummaryOutput;
    expect(healthOnly.habits.every((h) => h.category === 'Health')).toBe(true);
    expect(healthOnly.habits).toHaveLength(2);
  });

  it('fails closed on unsupported operations or invalid JSON input', () => {
    const state = createInitialState(TODAY);
    expect(() =>
      dispatchUhabitsIntegrationOperation(() => state, 'habits.delete_all', '{}', TODAY),
    ).toThrow('UHABITS_UNSUPPORTED_OPERATION');
    expect(() =>
      dispatchUhabitsIntegrationOperation(() => state, UHABITS_LIST_SUMMARY_OP, '{bad-json', TODAY),
    ).toThrow('UHABITS_INVALID_INPUT');
    expect(() =>
      dispatchUhabitsIntegrationOperation(
        () => state,
        UHABITS_LIST_SUMMARY_OP,
        JSON.stringify({ limit: 'not-a-number' }),
        TODAY,
      ),
    ).toThrow('UHABITS_INVALID_INPUT');
  });

  it('passively registers, serves a poll call, and unregisters on scope abort', async () => {
    const state = createInitialState(TODAY);
    const shell = document.createElement('div') as unknown as NimiShellElement;
    const scopeAbort = new AbortController();

    let pollCount = 0;
    const registerProvider = vi.fn(async () => ({ targetRef: 'target-uhabits-1' }));
    const completeProvider = vi.fn<
      (input: { callId: string; resultJson: string; errorCode: string }) => Promise<void>
    >(async () => undefined);
    const unregisterProvider = vi.fn(async () => undefined);
    const pollProvider = vi.fn(async () => {
      pollCount += 1;
      if (pollCount === 1) {
        return {
          calls: [
            {
              callId: 'call-1',
              targetRef: 'target-uhabits-1',
              operation: UHABITS_LIST_SUMMARY_OP,
              inputJson: JSON.stringify({ limit: 3 }),
            },
          ],
        };
      }
      // Abort scope after first batch completes so loop exits cleanly
      scopeAbort.abort();
      return { calls: [] };
    });

    Object.defineProperty(shell, 'scope', {
      configurable: true,
      value: {
        signal: scopeAbort.signal,
        client: {
          integration: {
            registerProvider,
            pollProvider,
            completeProvider,
            unregisterProvider,
          },
        },
      },
    });

    const detach = attachUhabitsIntegrationProvider({
      shell,
      readState: () => state,
      getToday: () => TODAY,
    });

    await vi.waitFor(() => {
      expect(registerProvider).toHaveBeenCalledWith(
        expect.objectContaining({
          integrationId: UHABITS_INTEGRATION_ID,
          displayName: UHABITS_INTEGRATION_DISPLAY_NAME,
        }),
      );
      expect(completeProvider).toHaveBeenCalledTimes(1);
      expect(unregisterProvider).toHaveBeenCalledWith({ targetRef: 'target-uhabits-1' });
    });

    const completedArg = completeProvider.mock.calls[0][0];
    expect(completedArg.callId).toBe('call-1');
    expect(completedArg.errorCode).toBe('');
    const parsedResult = JSON.parse(completedArg.resultJson) as ListHabitsSummaryOutput;
    expect(parsedResult.habits).toHaveLength(3);

    detach();
  });
});
