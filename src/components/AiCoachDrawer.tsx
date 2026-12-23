import { Check, Compass, Plus, Sparkles, Square, TrendingUp, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  streamGoalHabitPlan,
  streamWeeklyHabitCoaching,
  type ParsedGoalHabits,
  type ParsedWeeklyCoaching,
  type SuggestedHabitDraft,
} from '../nimi/coach';
import { getLoopColor } from '../uhabits/palette';
import {
  formatFrequencyLabel,
  type Habit,
  type HabitAnalytics,
} from '../uhabits/types';

export type CoachDrawerTab = 'weekly' | 'goal';

export interface CoachDraftState {
  readonly focusHabitId: string;
  readonly weeklyNote: string;
  readonly weeklyRawText: string;
  readonly weeklyResult: ParsedWeeklyCoaching | null;
  readonly goalPrompt: string;
  readonly goalRawText: string;
  readonly goalResult: ParsedGoalHabits | null;
}

export interface AiCoachDrawerProps {
  readonly open: boolean;
  readonly tab: CoachDrawerTab;
  readonly habits: readonly Habit[];
  readonly analyticsById: Readonly<Record<string, HabitAnalytics>>;
  readonly isDark: boolean;
  readonly draft: CoachDraftState;
  readonly onChangeTab: (tab: CoachDrawerTab) => void;
  readonly onUpdateDraft: (updater: (prev: CoachDraftState) => CoachDraftState) => void;
  readonly onAddSuggestedHabit: (suggestion: SuggestedHabitDraft) => void;
  readonly onClose: () => void;
}

const GOAL_QUICK_PROMPTS = [
  'Build a realistic morning mobility & reading routine',
  'Improve sleep quality and cut evening screen fatigue',
  'Prepare for a 10K run without burning out on weekdays',
] as const;

export function AiCoachDrawer({
  open,
  tab,
  habits,
  analyticsById,
  isDark,
  draft,
  onChangeTab,
  onUpdateDraft,
  onAddSuggestedHabit,
  onClose,
}: AiCoachDrawerProps) {
  const [weeklyBusy, setWeeklyBusy] = useState(false);
  const [weeklyError, setWeeklyError] = useState('');
  const weeklyAbortRef = useRef<AbortController | null>(null);

  const [goalBusy, setGoalBusy] = useState(false);
  const [goalError, setGoalError] = useState('');
  const goalAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (document.activeElement?.tagName.toUpperCase() === 'NIMI-SHELL') return;
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const activeHabits = habits.filter((h) => !h.archived);
  const existingNames = new Set(activeHabits.map((h) => h.name.trim().toLowerCase()));

  const handleRunWeeklyAnalysis = async () => {
    weeklyAbortRef.current?.abort();
    const controller = new AbortController();
    weeklyAbortRef.current = controller;
    setWeeklyBusy(true);
    setWeeklyError('');
    onUpdateDraft((prev) => ({
      ...prev,
      weeklyRawText: '',
      weeklyResult: null,
    }));

    const outcome = await streamWeeklyHabitCoaching({
      habits: activeHabits,
      analyticsById,
      focusHabitId: draft.focusHabitId || null,
      note: draft.weeklyNote,
      signal: controller.signal,
      onDelta: (_delta, accumulated) => {
        onUpdateDraft((prev) => ({ ...prev, weeklyRawText: accumulated }));
      },
    });

    if (weeklyAbortRef.current === controller) {
      weeklyAbortRef.current = null;
    }
    setWeeklyBusy(false);

    if (outcome.status === 'connection-required') {
      // Nimi Center handles connection / slot setup cleanly.
      return;
    }
    if (outcome.status === 'cancelled') {
      if (outcome.partialText) {
        onUpdateDraft((prev) => ({ ...prev, weeklyRawText: outcome.partialText }));
      }
      return;
    }
    if (outcome.status === 'failed') {
      setWeeklyError(outcome.message);
      return;
    }

    onUpdateDraft((prev) => ({
      ...prev,
      weeklyRawText: outcome.coaching.rawText,
      weeklyResult: outcome.coaching,
    }));
  };

  const handleStopWeekly = () => {
    weeklyAbortRef.current?.abort();
    weeklyAbortRef.current = null;
    setWeeklyBusy(false);
  };

  const handleRunGoalDesigner = async () => {
    if (!draft.goalPrompt.trim()) return;
    goalAbortRef.current?.abort();
    const controller = new AbortController();
    goalAbortRef.current = controller;
    setGoalBusy(true);
    setGoalError('');
    onUpdateDraft((prev) => ({
      ...prev,
      goalRawText: '',
      goalResult: null,
    }));

    const outcome = await streamGoalHabitPlan({
      goalPrompt: draft.goalPrompt,
      existingHabits: activeHabits,
      signal: controller.signal,
      onDelta: (_delta, accumulated) => {
        onUpdateDraft((prev) => ({ ...prev, goalRawText: accumulated }));
      },
    });

    if (goalAbortRef.current === controller) {
      goalAbortRef.current = null;
    }
    setGoalBusy(false);

    if (outcome.status === 'connection-required') {
      return;
    }
    if (outcome.status === 'cancelled') {
      if (outcome.partialText) {
        onUpdateDraft((prev) => ({ ...prev, goalRawText: outcome.partialText }));
      }
      return;
    }
    if (outcome.status === 'failed') {
      setGoalError(outcome.message);
      return;
    }

    onUpdateDraft((prev) => ({
      ...prev,
      goalRawText: outcome.plan.rawText,
      goalResult: outcome.plan,
    }));
  };

  const handleStopGoal = () => {
    goalAbortRef.current?.abort();
    goalAbortRef.current = null;
    setGoalBusy(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex justify-end"
      onClick={onClose}
    >
      <aside
        role="complementary"
        aria-label="AI Habit Coach"
        data-testid="uhabits-coach-drawer"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg h-full flex flex-col shadow-2xl border-l"
        style={{
          backgroundColor: 'var(--loop-surface)',
          borderColor: 'var(--loop-border)',
        }}
      >
        {/* Header */}
        <div
          className="px-5 py-4 border-b flex items-center justify-between"
          style={{ borderColor: 'var(--loop-border)' }}
        >
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#1976D2] dark:text-[#64B5F6]" />
            <h2 className="text-base font-bold">AI Habit Coach</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Habit Coach"
            className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            style={{ color: 'var(--loop-text-secondary)' }}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Dedicated slot pill ONLY mounted inside this on-demand AI Coach drawer */}
        <div
          className="px-5 py-2.5 border-b space-y-1.5 text-xs"
          style={{
            backgroundColor: 'var(--loop-surface-subtle)',
            borderColor: 'var(--loop-border)',
            color: 'var(--loop-text-secondary)',
          }}
        >
          <div className="flex items-center justify-between">
            <span>Coach model (local-only)</span>
            <nimi-model-pill slot-id="coach" />
          </div>
          <p
            data-testid="uhabits-coach-privacy-notice"
            className="text-[11px] leading-snug"
            style={{ color: 'var(--loop-text-muted)' }}
          >
            Wellness &amp; habit coaching is informational only (not medical advice) and restricted
            to local-only Nimi models (`local_only`) so personal health routines stay on your PC.
          </p>
        </div>

        {/* Mode Tabs */}
        <div
          className="grid grid-cols-2 gap-1.5 p-3 border-b"
          style={{
            backgroundColor: 'var(--loop-surface-subtle)',
            borderColor: 'var(--loop-border)',
          }}
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'weekly'}
            data-testid="uhabits-coach-tab-weekly"
            onClick={() => onChangeTab('weekly')}
            className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
            style={{
              backgroundColor: tab === 'weekly' ? '#1976D2' : 'var(--loop-surface)',
              color: tab === 'weekly' ? '#ffffff' : 'var(--loop-text-secondary)',
              border: `1px solid ${tab === 'weekly' ? '#1976D2' : 'var(--loop-border)'}`,
            }}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Weekly Coaching</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'goal'}
            data-testid="uhabits-coach-tab-goal"
            onClick={() => onChangeTab('goal')}
            className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
            style={{
              backgroundColor: tab === 'goal' ? '#1976D2' : 'var(--loop-surface)',
              color: tab === 'goal' ? '#ffffff' : 'var(--loop-text-secondary)',
              border: `1px solid ${tab === 'goal' ? '#1976D2' : 'var(--loop-border)'}`,
            }}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Goal → Habits</span>
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === 'weekly' ? (
            <>
              <div className="loop-subtle rounded-xl p-4 space-y-3.5">
                <p className="text-xs leading-relaxed" style={{ color: 'var(--loop-text-secondary)' }}>
                  Analyzes your live Loop Habit Strength curves, 30-day deltas, streaks, and
                  day-of-week drop-offs to suggest realistic weekly adjustments.
                </p>

                <div>
                  <label
                    htmlFor="uhabits-coach-focus"
                    className="block text-xs font-semibold mb-1"
                    style={{ color: 'var(--loop-text-secondary)' }}
                  >
                    Focus Scope
                  </label>
                  <select
                    id="uhabits-coach-focus"
                    data-testid="uhabits-coach-focus-select"
                    value={draft.focusHabitId}
                    onChange={(e) =>
                      onUpdateDraft((prev) => ({ ...prev, focusHabitId: e.target.value }))
                    }
                    className="loop-input w-full px-2.5 py-2 rounded-lg text-xs"
                  >
                    <option value="">All Active Habits ({activeHabits.length})</option>
                    {activeHabits.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name} ({analyticsById[h.id]?.currentStrengthPct ?? 0}% strength)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="uhabits-coach-note"
                    className="block text-xs font-semibold mb-1"
                    style={{ color: 'var(--loop-text-secondary)' }}
                  >
                    Context or Friction Note (optional)
                  </label>
                  <input
                    id="uhabits-coach-note"
                    data-testid="uhabits-coach-note-input"
                    type="text"
                    value={draft.weeklyNote}
                    onChange={(e) =>
                      onUpdateDraft((prev) => ({ ...prev, weeklyNote: e.target.value }))
                    }
                    placeholder="e.g. Weekends have been busy lately..."
                    className="loop-input w-full px-3 py-2 rounded-lg text-xs"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="uhabits-coach-run-weekly-btn"
                    disabled={weeklyBusy}
                    onClick={() => void handleRunWeeklyAnalysis()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1976D2] hover:bg-[#1565C0] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{weeklyBusy ? 'Analyzing curves...' : 'Analyze Habit Strength'}</span>
                  </button>
                  {weeklyBusy && (
                    <button
                      type="button"
                      data-testid="uhabits-coach-stop-btn"
                      onClick={handleStopWeekly}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer"
                      style={{
                        borderColor: 'var(--loop-border-strong)',
                        color: 'var(--loop-text-secondary)',
                      }}
                    >
                      <Square className="w-3 h-3" />
                      <span>Stop</span>
                    </button>
                  )}
                </div>
              </div>

              {weeklyError && (
                <div
                  data-testid="uhabits-coach-error"
                  className="px-3.5 py-2.5 rounded-lg bg-red-500/12 border border-red-500/40 text-red-600 dark:text-red-300 text-xs"
                >
                  {weeklyError}
                </div>
              )}

              {draft.weeklyResult ? (
                <div
                  data-testid="uhabits-coach-weekly-result"
                  className="loop-subtle rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold">{draft.weeklyResult.headline}</h3>
                    <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-[#1976D2]/12 text-[#1976D2] dark:text-[#64B5F6]">
                      AI Coach
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--loop-text-secondary)' }}>
                    {draft.weeklyResult.summary}
                  </p>
                  {draft.weeklyResult.dropOffInsight && (
                    <div
                      className="rounded-lg p-3 text-xs leading-relaxed"
                      style={{ backgroundColor: 'var(--loop-surface)' }}
                    >
                      <span className="font-bold block mb-0.5">Pattern & Drop-Off Diagnosis</span>
                      <span style={{ color: 'var(--loop-text-secondary)' }}>
                        {draft.weeklyResult.dropOffInsight}
                      </span>
                    </div>
                  )}
                  {draft.weeklyResult.actions.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <span
                        className="text-[11px] font-bold uppercase tracking-wider block"
                        style={{ color: 'var(--loop-text-muted)' }}
                      >
                        This Week&apos;s Focus
                      </span>
                      <ul className="space-y-1.5">
                        {draft.weeklyResult.actions.map((action, idx) => (
                          <li
                            key={idx}
                            className="text-xs flex items-start gap-2 leading-relaxed"
                            style={{ color: 'var(--loop-text-primary)' }}
                          >
                            <span className="text-[#1976D2] dark:text-[#64B5F6] font-bold">•</span>
                            <span>{action}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : draft.weeklyRawText ? (
                <div
                  data-testid="uhabits-coach-stream-preview"
                  className="loop-subtle rounded-xl p-4 text-xs whitespace-pre-wrap leading-relaxed"
                >
                  {draft.weeklyRawText}
                </div>
              ) : null}
            </>
          ) : (
            <>
              <div className="loop-subtle rounded-xl p-4 space-y-3">
                <p className="text-xs leading-relaxed" style={{ color: 'var(--loop-text-secondary)' }}>
                  Describe a personal goal and AI Habit Coach will turn it into realistic,
                  structured Loop habits you can add in one click.
                </p>

                <div>
                  <label
                    htmlFor="uhabits-coach-goal"
                    className="block text-xs font-semibold mb-1"
                    style={{ color: 'var(--loop-text-secondary)' }}
                  >
                    Personal Goal
                  </label>
                  <textarea
                    id="uhabits-coach-goal"
                    data-testid="uhabits-coach-goal-input"
                    rows={3}
                    value={draft.goalPrompt}
                    onChange={(e) =>
                      onUpdateDraft((prev) => ({ ...prev, goalPrompt: e.target.value }))
                    }
                    placeholder="e.g. Build a realistic morning mobility & reading routine"
                    className="loop-input w-full px-3 py-2 rounded-lg text-xs resize-none"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {GOAL_QUICK_PROMPTS.map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => onUpdateDraft((prev) => ({ ...prev, goalPrompt: sample }))}
                      className="px-2.5 py-1 rounded-full text-[11px] border transition-colors hover:border-[#1976D2] cursor-pointer"
                      style={{
                        borderColor: 'var(--loop-border-strong)',
                        color: 'var(--loop-text-secondary)',
                      }}
                    >
                      {sample}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="uhabits-coach-run-goal-btn"
                    disabled={goalBusy || !draft.goalPrompt.trim()}
                    onClick={() => void handleRunGoalDesigner()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1976D2] hover:bg-[#1565C0] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{goalBusy ? 'Designing habits...' : 'Generate Habit Plan'}</span>
                  </button>
                  {goalBusy && (
                    <button
                      type="button"
                      onClick={handleStopGoal}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer"
                      style={{
                        borderColor: 'var(--loop-border-strong)',
                        color: 'var(--loop-text-secondary)',
                      }}
                    >
                      <Square className="w-3 h-3" />
                      <span>Stop</span>
                    </button>
                  )}
                </div>
              </div>

              {goalError && (
                <div
                  data-testid="uhabits-coach-error"
                  className="px-3.5 py-2.5 rounded-lg bg-red-500/12 border border-red-500/40 text-red-600 dark:text-red-300 text-xs"
                >
                  {goalError}
                </div>
              )}

              {draft.goalResult ? (
                <div className="space-y-3">
                  <div className="loop-subtle rounded-xl p-3.5 text-xs leading-relaxed">
                    <span className="font-bold block mb-0.5">Habit Strategy</span>
                    <span style={{ color: 'var(--loop-text-secondary)' }}>
                      {draft.goalResult.strategySummary}
                    </span>
                  </div>

                  {draft.goalResult.habits.map((suggestion, idx) => {
                    const accent = getLoopColor(suggestion.colorIndex, isDark);
                    const alreadyAdded = existingNames.has(suggestion.name.trim().toLowerCase());
                    return (
                      <div
                        key={`${suggestion.name}-${idx}`}
                        data-testid={`uhabits-coach-habit-card-${idx}`}
                        className="loop-subtle rounded-xl p-4 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: accent }}
                              />
                              <h4 className="text-sm font-bold truncate" style={{ color: accent }}>
                                {suggestion.name}
                              </h4>
                            </div>
                            <p
                              className="text-xs mt-0.5"
                              style={{ color: 'var(--loop-text-secondary)' }}
                            >
                              {suggestion.question}
                            </p>
                          </div>
                          <span
                            className="shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full border"
                            style={{
                              borderColor: 'var(--loop-border-strong)',
                              color: 'var(--loop-text-secondary)',
                            }}
                          >
                            {suggestion.type === 'measurable'
                              ? `${suggestion.targetType === 'at_most' ? '≤' : '≥'} ${suggestion.targetValue} ${suggestion.unit}`
                              : 'Yes / No'}
                          </span>
                        </div>

                        <div
                          className="flex items-center gap-2 flex-wrap text-[11px]"
                          style={{ color: 'var(--loop-text-muted)' }}
                        >
                          <span>{formatFrequencyLabel(suggestion.frequency)}</span>
                          <span>·</span>
                          <span>{suggestion.category}</span>
                          {suggestion.reminderNote && (
                            <>
                              <span>·</span>
                              <span>
                                {suggestion.reminderTime ? `${suggestion.reminderTime} ` : ''}
                                {suggestion.reminderNote}
                              </span>
                            </>
                          )}
                        </div>

                        {suggestion.rationale && (
                          <p
                            className="text-xs leading-relaxed"
                            style={{ color: 'var(--loop-text-secondary)' }}
                          >
                            {suggestion.rationale}
                          </p>
                        )}

                        <div className="pt-0.5">
                          <button
                            type="button"
                            data-testid={`uhabits-coach-add-habit-${idx}`}
                            disabled={alreadyAdded}
                            onClick={() => onAddSuggestedHabit(suggestion)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:cursor-default"
                            style={{
                              backgroundColor: alreadyAdded ? 'transparent' : '#1976D2',
                              color: alreadyAdded ? '#388E3C' : '#ffffff',
                              border: alreadyAdded ? '1px solid #388E3C' : '1px solid #1976D2',
                            }}
                          >
                            {alreadyAdded ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>Added to Habits</span>
                              </>
                            ) : (
                              <>
                                <Plus className="w-3.5 h-3.5" />
                                <span>Add to Habits</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : draft.goalRawText ? (
                <div
                  data-testid="uhabits-coach-stream-preview"
                  className="loop-subtle rounded-xl p-4 text-xs whitespace-pre-wrap leading-relaxed"
                >
                  {draft.goalRawText}
                </div>
              ) : null}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
