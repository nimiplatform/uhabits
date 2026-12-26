import type { NimiAppSessionSnapshot } from '@nimiplatform/app-shell';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { getTodayIso } from '../../uhabits/dates';
import { UHABITS_STORAGE_KEY } from '../../uhabits/storage';
import {
  getActiveNimiOperationCount,
  getNimiAccountEpoch,
  registerActiveNimiOperation,
  resetNimiLifecycleStateForTests,
  setRequireRuntimeOverride,
} from '../runtime';

const aiConfig = {
  get: async () => ({
    revision: '1',
    effectiveSelections: [{ capabilityContract: 'text.generate', state: 'ready', resource: { oneofKind: 'local' } }],
  }),
};

function makeSnapshot(overrides: Partial<NimiAppSessionSnapshot> = {}): NimiAppSessionSnapshot {
  const ac = new AbortController();
  return {
    identity: {
      status: 'signed-in',
      user: { displayName: 'Alice', accountId: 'acc-alice' },
      viewKey: 'view-alice',
      signal: ac.signal,
    },
    runtime: { status: 'disconnected' },
    busy: 'none',
    issue: null,
    pendingRevocation: false,
    revoked: false,
    view: { viewKey: 'view-alice', scope: null },
    webView: { viewKey: 'view-alice', scope: null },
    ...overrides,
  };
}

describe('Loop Habit Tracker UI, zero intrusive chrome, and App Shell 0.28.0 lifecycle', () => {
  beforeEach(() => {
    resetNimiLifecycleStateForTests();
  });

  it('renders 6 starter habits with zero intrusive Nimi chrome and mounts <nimi-model-pill> only in AI Coach drawer', () => {
    render(<App />);

    expect(screen.getByTestId('uhabits-dashboard')).toBeInTheDocument();
    expect(screen.getByTestId('uhabits-habit-row-habit-meditate')).toBeInTheDocument();
    expect(screen.getByTestId('uhabits-habit-row-habit-water')).toBeInTheDocument();
    expect(screen.getByTestId('uhabits-habit-row-habit-read')).toBeInTheDocument();
    expect(screen.getByTestId('uhabits-habit-row-habit-strength')).toBeInTheDocument();
    expect(screen.getByTestId('uhabits-habit-row-habit-deepwork')).toBeInTheDocument();
    expect(screen.getByTestId('uhabits-habit-row-habit-caffeine')).toBeInTheDocument();

    // ZERO permanent <nimi-model-pill> on dashboard cold start
    expect(document.querySelector('nimi-model-pill')).toBeNull();

    // Opening AI Habit Coach mounts <nimi-model-pill slot-id="coach"> and sharing notice
    fireEvent.click(screen.getByTestId('uhabits-open-coach-btn'));
    expect(screen.getByTestId('uhabits-coach-drawer')).toBeInTheDocument();
    expect(screen.getByTestId('uhabits-coach-privacy-notice')).toHaveTextContent('before each request');
    const pill = document.querySelector('nimi-model-pill');
    expect(pill).not.toBeNull();
    expect(pill?.getAttribute('slot-id')).toBe('coach');
  });

  it('never treats view === null or same-view transient disconnect as revocation and preserves habits & coach drafts', async () => {
    const shell = document.createElement('nimi-shell');
    document.body.appendChild(shell);

    try {
      render(<App />);
      const today = getTodayIso();

      // Establish initial signed-in viewKey
      shell.dispatchEvent(
        new CustomEvent('nimi:state-change', {
          detail: { snapshot: makeSnapshot() },
        }),
      );
      const epochBefore = getNimiAccountEpoch();

      // Toggle Deep Work Block today from pending -> yes
      const cell = screen.getByTestId(`uhabits-cell-habit-deepwork-${today}`);
      fireEvent.click(cell);
      expect(cell).toHaveAttribute('data-status', 'yes_manual');

      // Create a custom habit locally
      fireEvent.click(screen.getByTestId('uhabits-new-habit-btn'));
      fireEvent.change(screen.getByTestId('uhabits-form-name'), {
        target: { value: 'Evening Stretch' },
      });
      fireEvent.click(screen.getByTestId('uhabits-form-submit-btn'));
      expect(screen.getByText('Evening Stretch')).toBeInTheDocument();

      // Open AI Coach and type a goal draft
      fireEvent.click(screen.getByTestId('uhabits-open-coach-btn'));
      fireEvent.click(screen.getByTestId('uhabits-coach-tab-goal'));
      fireEvent.change(screen.getByTestId('uhabits-coach-goal-input'), {
        target: { value: 'Keep my draft across transient disconnects' },
      });

      // 1) snapshot.view === null while identity is checking / revoked === false MUST NOT revoke!
      shell.dispatchEvent(
        new CustomEvent('nimi:state-change', {
          detail: {
            snapshot: makeSnapshot({
              identity: { status: 'checking' },
              revoked: false,
              view: null,
              webView: null,
            }),
          },
        }),
      );
      expect(getNimiAccountEpoch()).toBe(epochBefore);

      // 2) Same-view transient disconnect aborts in-flight stream but preserves habits, draft, and epoch
      const cancelMock = vi.fn();
      registerActiveNimiOperation(cancelMock);
      expect(getActiveNimiOperationCount()).toBe(1);

      shell.dispatchEvent(
        new CustomEvent('nimi:scope-change', {
          detail: { scope: null, viewKey: 'view-alice', retained: true, reason: 'transient-disconnect' },
        }),
      );

      expect(cancelMock).toHaveBeenCalledTimes(1);
      expect(getActiveNimiOperationCount()).toBe(0);
      expect(getNimiAccountEpoch()).toBe(epochBefore);
      expect(screen.getByTestId('uhabits-coach-goal-input')).toHaveValue(
        'Keep my draft across transient disconnects',
      );

      // Local habits and checkmarks remain completely intact in DOM and localStorage!
      expect(screen.getByText('Evening Stretch')).toBeInTheDocument();
      expect(screen.getByTestId(`uhabits-cell-habit-deepwork-${today}`)).toHaveAttribute(
        'data-status',
        'yes_manual',
      );
      const persisted = JSON.parse(window.localStorage.getItem(UHABITS_STORAGE_KEY) ?? '{}');
      expect(persisted.habits).toHaveLength(7);
    } finally {
      shell.remove();
    }
  });

  it('increments accountEpoch, aborts active ops, and clears AI Coach session output on snapshot.revoked and account switch while preserving local habits', async () => {
    const shell = document.createElement('nimi-shell');
    document.body.appendChild(shell);

    try {
      render(<App />);

      // Sign in as Alice
      shell.dispatchEvent(
        new CustomEvent('nimi:state-change', {
          detail: { snapshot: makeSnapshot() },
        }),
      );
      const epoch0 = getNimiAccountEpoch();

      // Run a quick goal plan so ephemeral coach output exists
      const ac = new AbortController();
      setRequireRuntimeOverride(async () => ({
        ok: true,
        scope: {
          signal: ac.signal,
          viewKey: 'view-alice',
          client: {
            aiConfig,
            ai: {
              text: {
                streamTurn: async () => ({
                  cancel: async () => undefined,
                  async *[Symbol.asyncIterator]() {
                    yield {
                      type: 'delta',
                      text: 'STRATEGY: Stay steady.\nHABIT:\nNAME: Morning Walk\nTYPE: boolean\nFREQUENCY: 1/1\nCOLOR: 8',
                    };
                    yield { type: 'completed', finishReason: 'stop' };
                  },
                }),
              },
            },
          },
        } as never,
      }));

      fireEvent.click(screen.getByTestId('uhabits-open-coach-btn'));
      fireEvent.click(screen.getByTestId('uhabits-coach-tab-goal'));
      fireEvent.change(screen.getByTestId('uhabits-coach-goal-input'), {
        target: { value: 'Daily walk' },
      });
      fireEvent.click(screen.getByTestId('uhabits-coach-run-goal-btn'));
      await waitFor(() => {
        expect(screen.getByTestId('uhabits-coach-habit-card-0')).toBeInTheDocument();
      });

      // 1) Revocation (`snapshot.revoked === true`) increments epoch, cancels ops, clears coach result, preserves habits
      const cancelOnRevoke = vi.fn();
      registerActiveNimiOperation(cancelOnRevoke);
      shell.dispatchEvent(
        new CustomEvent('nimi:state-change', {
          detail: {
            snapshot: makeSnapshot({
              revoked: true,
              view: null,
              webView: null,
              identity: { status: 'signed-out' },
            }),
          },
        }),
      );

      expect(cancelOnRevoke).toHaveBeenCalledTimes(1);
      expect(getNimiAccountEpoch()).toBe(epoch0 + 1);
      await waitFor(() => {
        expect(screen.queryByTestId('uhabits-coach-habit-card-0')).toBeNull();
      });
      // Persisted local habits must NEVER be deleted on revocation!
      expect(screen.getByTestId('uhabits-habit-row-habit-meditate')).toBeInTheDocument();

      // 2) Account switch (`view-alice` -> `view-bob`) increments epoch and aborts old active ops
      shell.dispatchEvent(
        new CustomEvent('nimi:state-change', {
          detail: { snapshot: makeSnapshot() },
        }),
      );
      const epochBeforeSwitch = getNimiAccountEpoch();
      const cancelOnSwitch = vi.fn();
      registerActiveNimiOperation(cancelOnSwitch);
      const bobAc = new AbortController();
      shell.dispatchEvent(
        new CustomEvent('nimi:state-change', {
          detail: {
            snapshot: makeSnapshot({
              identity: {
                status: 'signed-in',
                user: { displayName: 'Bob', accountId: 'acc-bob' },
                viewKey: 'view-bob',
                signal: bobAc.signal,
              },
              view: { viewKey: 'view-bob', scope: null },
              webView: { viewKey: 'view-bob', scope: null },
            }),
          },
        }),
      );
      expect(cancelOnSwitch).toHaveBeenCalledTimes(1);
      expect(getNimiAccountEpoch()).toBe(epochBeforeSwitch + 1);
      expect(screen.getByTestId('uhabits-habit-row-habit-meditate')).toBeInTheDocument();
    } finally {
      shell.remove();
    }
  });

  it('supports measurable numeric logging, Detail Analytics view, and 1-click AI Goal habit creation', async () => {
    render(<App />);
    const today = getTodayIso();

    // Log measurable value on Drink Water
    fireEvent.click(screen.getByTestId(`uhabits-cell-habit-water-${today}`));
    expect(screen.getByTestId('uhabits-numeric-dialog')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('uhabits-numeric-input'), { target: { value: '2.6' } });
    fireEvent.click(screen.getByTestId('uhabits-numeric-save-btn'));
    expect(screen.getByTestId(`uhabits-cell-habit-water-${today}`)).toHaveTextContent('2.6');

    // Open Habit Detail Analytics view and verify all 4 analytics cards render
    fireEvent.click(screen.getByTestId('uhabits-open-detail-habit-meditate'));
    expect(screen.getByTestId('uhabits-detail-view')).toBeInTheDocument();
    expect(screen.getByTestId('uhabits-score-chart')).toBeInTheDocument();
    expect(screen.getByTestId('uhabits-calendar-heatmap')).toBeInTheDocument();
    expect(screen.getByTestId('uhabits-weekday-chart')).toBeInTheDocument();
    expect(screen.getByTestId('uhabits-streaks-chart')).toBeInTheDocument();

    // Return to Dashboard
    fireEvent.click(screen.getByTestId('uhabits-detail-back-btn'));
    expect(screen.getByTestId('uhabits-dashboard')).toBeInTheDocument();

    // Run Goal -> Habits in AI Coach drawer and 1-click Add to Habits
    const ac = new AbortController();
    setRequireRuntimeOverride(async () => ({
      ok: true,
      scope: {
        signal: ac.signal,
        viewKey: 'view-test',
        client: {
          aiConfig,
          ai: {
            text: {
              streamTurn: async () => ({
                cancel: async () => undefined,
                async *[Symbol.asyncIterator]() {
                  yield {
                    type: 'delta',
                    text: [
                      'STRATEGY: Start tiny every morning.',
                      'HABIT:',
                      'NAME: Spine Mobility Drill',
                      'TYPE: boolean',
                      'QUESTION: Did you do 5 minutes of spine mobility?',
                      'CATEGORY: Fitness',
                      'FREQUENCY: 1/1',
                      'COLOR: 8',
                      'RATIONALE: Keeps joints loose before desk work.',
                    ].join('\n'),
                  };
                  yield { type: 'completed', finishReason: 'stop' };
                },
              }),
            },
          },
        },
      } as never,
    }));

    fireEvent.click(screen.getByTestId('uhabits-open-coach-btn'));
    fireEvent.click(screen.getByTestId('uhabits-coach-tab-goal'));
    fireEvent.change(screen.getByTestId('uhabits-coach-goal-input'), {
      target: { value: 'Build a realistic morning mobility & reading routine' },
    });
    fireEvent.click(screen.getByTestId('uhabits-coach-run-goal-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('uhabits-coach-habit-card-0')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('uhabits-coach-add-habit-0'));
    expect(screen.getByTestId('uhabits-coach-add-habit-0')).toHaveTextContent('Added to Habits');
    expect(
      within(screen.getByTestId('uhabits-dashboard')).getByText('Spine Mobility Drill'),
    ).toBeInTheDocument();
  });
});
