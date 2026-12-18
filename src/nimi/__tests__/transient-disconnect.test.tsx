import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { getTodayIso } from '../../uhabits/dates';
import { UHABITS_STORAGE_KEY } from '../../uhabits/storage';
import {
  getActiveNimiOperationCount,
  registerActiveNimiOperation,
  setRequireRuntimeOverride,
} from '../runtime';

describe('Loop Habit Tracker UI, zero intrusive chrome, and transient disconnect safety', () => {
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

    // Opening AI Habit Coach mounts <nimi-model-pill slot-id="coach">
    fireEvent.click(screen.getByTestId('uhabits-open-coach-btn'));
    expect(screen.getByTestId('uhabits-coach-drawer')).toBeInTheDocument();
    const pill = document.querySelector('nimi-model-pill');
    expect(pill).not.toBeNull();
    expect(pill?.getAttribute('slot-id')).toBe('coach');
  });

  it('never clears local habits or checkmarks on transient disconnect (retained: true)', async () => {
    // Attach a mock <nimi-shell> element as sibling in document.body
    const shell = document.createElement('nimi-shell');
    document.body.appendChild(shell);

    try {
      render(<App />);
      const today = getTodayIso();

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

      // Simulate an active streaming op and dispatch transient disconnect
      const cancelMock = vi.fn();
      registerActiveNimiOperation(cancelMock);
      expect(getActiveNimiOperationCount()).toBe(1);

      shell.dispatchEvent(
        new CustomEvent('nimi:scope-change', {
          detail: { scope: null, retained: true, reason: 'transient-disconnect' },
        }),
      );

      // Active AI op is aborted cleanly
      expect(cancelMock).toHaveBeenCalledTimes(1);
      expect(getActiveNimiOperationCount()).toBe(0);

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
        client: {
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
