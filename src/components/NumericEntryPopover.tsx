import { Check, Minus, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatFullDate } from '../uhabits/dates';
import { getLoopColor } from '../uhabits/palette';
import type { Habit, IsoDate, RawHabitEntry } from '../uhabits/types';

export interface NumericEntryPopoverProps {
  readonly habit: Habit;
  readonly date: IsoDate;
  readonly isDark: boolean;
  readonly onSave: (entry: RawHabitEntry | null) => void;
  readonly onClose: () => void;
}

export function NumericEntryPopover({
  habit,
  date,
  isDark,
  onSave,
  onClose,
}: NumericEntryPopoverProps) {
  const existing = habit.entries[date];
  const [amountInput, setAmountInput] = useState<string>(() => {
    if (existing?.status === 'value' && existing.amount !== undefined) {
      return String(existing.amount);
    }
    return '';
  });
  const [notes, setNotes] = useState<string>(existing?.notes ?? '');
  const accent = getLoopColor(habit.colorIndex, isDark);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (document.activeElement?.tagName.toUpperCase() === 'NIMI-SHELL') return;
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = Number.parseFloat(amountInput);
    if (!Number.isFinite(parsed) || parsed < 0) {
      onSave(null);
      return;
    }
    const rounded = Math.round(parsed * 100) / 100;
    onSave({
      status: 'value',
      amount: rounded,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    });
  };

  const halfTarget = Math.round((habit.targetValue / 2) * 100) / 100;
  const presets =
    habit.targetType === 'at_most'
      ? [
          { label: `0 ${habit.unit}`, value: 0 },
          { label: `${habit.targetValue} ${habit.unit} (limit)`, value: habit.targetValue },
          { label: `${Math.round((habit.targetValue + 1) * 10) / 10} ${habit.unit}`, value: Math.round((habit.targetValue + 1) * 10) / 10 },
        ]
      : [
          { label: `${halfTarget} ${habit.unit}`, value: halfTarget },
          { label: `${habit.targetValue} ${habit.unit} (target)`, value: habit.targetValue },
          { label: `${Math.round(habit.targetValue * 1.25 * 10) / 10} ${habit.unit}`, value: Math.round(habit.targetValue * 1.25 * 10) / 10 },
        ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Log ${habit.name} for ${formatFullDate(date)}`}
        data-testid="uhabits-numeric-dialog"
        onClick={(e) => e.stopPropagation()}
        className="loop-card w-full max-w-sm rounded-2xl overflow-hidden"
      >
        <div
          className="px-5 py-3.5 flex items-center justify-between text-white"
          style={{ backgroundColor: accent }}
        >
          <div className="min-w-0">
            <h3 className="text-sm font-bold truncate">{habit.name}</h3>
            <p className="text-xs opacity-90">{formatFullDate(date)}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close numeric entry"
            className="p-1 rounded-md hover:bg-black/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label
              htmlFor="uhabits-numeric-amount"
              className="block text-xs font-semibold mb-1.5"
              style={{ color: 'var(--loop-text-secondary)' }}
            >
              Value ({habit.targetType === 'at_most' ? 'at most' : 'target'} {habit.targetValue}{' '}
              {habit.unit})
            </label>
            <div className="flex items-center gap-2">
              <input
                id="uhabits-numeric-amount"
                data-testid="uhabits-numeric-input"
                type="number"
                step="any"
                min="0"
                autoFocus
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder={String(habit.targetValue)}
                className="loop-input flex-1 px-3 py-2 rounded-lg text-base font-semibold tabular-nums"
              />
              <span
                className="text-sm font-medium shrink-0"
                style={{ color: 'var(--loop-text-secondary)' }}
              >
                {habit.unit}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {presets.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setAmountInput(String(preset.value))}
                className="px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer"
                style={{
                  borderColor: 'var(--loop-border-strong)',
                  backgroundColor: 'var(--loop-surface-subtle)',
                  color: 'var(--loop-text-primary)',
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div>
            <label
              htmlFor="uhabits-numeric-note"
              className="block text-xs font-medium mb-1"
              style={{ color: 'var(--loop-text-secondary)' }}
            >
              Day note (optional)
            </label>
            <input
              id="uhabits-numeric-note"
              data-testid="uhabits-numeric-note"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Context or quick note..."
              className="loop-input w-full px-3 py-1.5 rounded-lg text-xs"
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="uhabits-numeric-skip-btn"
                onClick={() =>
                  onSave({
                    status: 'skip',
                    ...(notes.trim() ? { notes: notes.trim() } : {}),
                  })
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer"
                style={{
                  borderColor: 'var(--loop-border-strong)',
                  color: 'var(--loop-text-secondary)',
                }}
                title="Skip day (freezes Habit Strength without decay)"
              >
                <Minus className="w-3.5 h-3.5" />
                <span>Skip</span>
              </button>
              {existing && (
                <button
                  type="button"
                  data-testid="uhabits-numeric-clear-btn"
                  onClick={() => onSave(null)}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-red-500 hover:bg-red-500/10 cursor-pointer"
                  title="Clear entry"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="submit"
              data-testid="uhabits-numeric-save-btn"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer"
              style={{ backgroundColor: accent }}
            >
              <Check className="w-3.5 h-3.5" />
              <span>Save</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
