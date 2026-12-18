import { Check, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getLoopColor, getLoopHeaderColor, LOOP_PALETTE } from '../uhabits/palette';
import {
  formatFrequencyLabel,
  normalizeFrequency,
  type Frequency,
  type Habit,
  type HabitType,
  type NumericalTargetType,
} from '../uhabits/types';

export interface HabitFormValues {
  readonly name: string;
  readonly question: string;
  readonly description: string;
  readonly category: string;
  readonly type: HabitType;
  readonly colorIndex: number;
  readonly frequency: Frequency;
  readonly targetValue: number;
  readonly targetType: NumericalTargetType;
  readonly unit: string;
  readonly reminderTime: string;
  readonly reminderNote: string;
}

export interface HabitFormModalProps {
  readonly open: boolean;
  readonly editingHabit: Habit | null;
  readonly isDark: boolean;
  readonly onSave: (values: HabitFormValues) => void;
  readonly onClose: () => void;
}

type SchedulePreset = 'daily' | 'times_per_week' | 'every_x_days' | 'custom';

function detectSchedulePreset(freq: Frequency): SchedulePreset {
  const n = normalizeFrequency(freq);
  if (n.numerator === 1 && n.denominator === 1) return 'daily';
  if (n.denominator === 7 && n.numerator >= 1 && n.numerator <= 6) return 'times_per_week';
  if (n.numerator === 1 && n.denominator >= 2 && n.denominator <= 30) return 'every_x_days';
  return 'custom';
}

const CATEGORY_SUGGESTIONS = ['Mindfulness', 'Health', 'Fitness', 'Learning', 'Focus', 'Lifestyle'] as const;

export function HabitFormModal({
  open,
  editingHabit,
  isDark,
  onSave,
  onClose,
}: HabitFormModalProps) {
  const [name, setName] = useState('');
  const [question, setQuestion] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Health');
  const [type, setType] = useState<HabitType>('boolean');
  const [colorIndex, setColorIndex] = useState(8);
  const [preset, setPreset] = useState<SchedulePreset>('daily');
  const [timesPerWeek, setTimesPerWeek] = useState(3);
  const [everyXDays, setEveryXDays] = useState(2);
  const [customNum, setCustomNum] = useState(3);
  const [customDen, setCustomDen] = useState(10);
  const [targetValue, setTargetValue] = useState('2');
  const [targetType, setTargetType] = useState<NumericalTargetType>('at_least');
  const [unit, setUnit] = useState('L');
  const [reminderTime, setReminderTime] = useState('');
  const [reminderNote, setReminderNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingHabit) {
      setName(editingHabit.name);
      setQuestion(editingHabit.question);
      setDescription(editingHabit.description);
      setCategory(editingHabit.category || 'General');
      setType(editingHabit.type);
      setColorIndex(editingHabit.colorIndex);
      const detected = detectSchedulePreset(editingHabit.frequency);
      setPreset(detected);
      if (detected === 'times_per_week') {
        setTimesPerWeek(editingHabit.frequency.numerator);
      } else if (detected === 'every_x_days') {
        setEveryXDays(editingHabit.frequency.denominator);
      } else if (detected === 'custom') {
        setCustomNum(editingHabit.frequency.numerator);
        setCustomDen(editingHabit.frequency.denominator);
      }
      setTargetValue(editingHabit.type === 'measurable' ? String(editingHabit.targetValue) : '2');
      setTargetType(editingHabit.targetType);
      setUnit(editingHabit.unit || 'units');
      setReminderTime(editingHabit.reminderTime);
      setReminderNote(editingHabit.reminderNote);
    } else {
      setName('');
      setQuestion('');
      setDescription('');
      setCategory('Health');
      setType('boolean');
      setColorIndex(8);
      setPreset('daily');
      setTimesPerWeek(3);
      setEveryXDays(2);
      setCustomNum(3);
      setCustomDen(10);
      setTargetValue('2');
      setTargetType('at_least');
      setUnit('L');
      setReminderTime('');
      setReminderNote('');
    }
    setError('');
  }, [open, editingHabit]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (document.activeElement?.tagName.toUpperCase() === 'NIMI-SHELL') return;
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const resolvedFrequency: Frequency = (() => {
    switch (preset) {
      case 'daily':
        return { numerator: 1, denominator: 1 };
      case 'times_per_week':
        return normalizeFrequency({ numerator: timesPerWeek, denominator: 7 });
      case 'every_x_days':
        return normalizeFrequency({ numerator: 1, denominator: everyXDays });
      case 'custom':
        return normalizeFrequency({ numerator: customNum, denominator: customDen });
    }
  })();

  const headerBg = getLoopHeaderColor(colorIndex);
  const swatchPreview = getLoopColor(colorIndex, isDark);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Please enter a habit name.');
      return;
    }

    const parsedTarget = Number.parseFloat(targetValue);
    if (type === 'measurable' && (!Number.isFinite(parsedTarget) || parsedTarget <= 0)) {
      setError('Please enter a positive numeric target.');
      return;
    }

    onSave({
      name: trimmedName,
      question:
        question.trim() ||
        (type === 'measurable'
          ? `How much ${trimmedName.toLowerCase()} did you log today?`
          : `Did you ${trimmedName.toLowerCase()} today?`),
      description: description.trim(),
      category: category.trim() || 'General',
      type,
      colorIndex,
      frequency: resolvedFrequency,
      targetValue: type === 'measurable' ? parsedTarget : 0,
      targetType,
      unit: type === 'measurable' ? unit.trim() || 'units' : '',
      reminderTime: reminderTime.trim(),
      reminderNote: reminderNote.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editingHabit ? 'Edit habit' : 'Create habit'}
        data-testid="uhabits-habit-modal"
        onClick={(e) => e.stopPropagation()}
        className="loop-card w-full max-w-lg max-h-[90vh] rounded-2xl overflow-hidden flex flex-col"
      >
        <div
          className="px-5 py-4 flex items-center justify-between text-white shrink-0 transition-colors"
          style={{ backgroundColor: headerBg }}
        >
          <div>
            <h2 className="text-base font-bold">
              {editingHabit ? `Edit “${editingHabit.name}”` : 'Create New Habit'}
            </h2>
            <p className="text-xs opacity-90">{formatFrequencyLabel(resolvedFrequency)}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close habit modal"
            className="p-1.5 rounded-md hover:bg-black/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="px-3 py-2 rounded-lg bg-red-500/12 border border-red-500/40 text-red-600 dark:text-red-300 text-xs font-medium">
              {error}
            </div>
          )}

          {/* Habit Type Selector */}
          <div>
            <span
              className="block text-xs font-semibold mb-1.5"
              style={{ color: 'var(--loop-text-secondary)' }}
            >
              Habit Type
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="uhabits-type-boolean"
                onClick={() => setType('boolean')}
                className="px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer"
                style={{
                  borderColor: type === 'boolean' ? swatchPreview : 'var(--loop-border-strong)',
                  backgroundColor:
                    type === 'boolean' ? 'var(--loop-surface-hover)' : 'var(--loop-surface-subtle)',
                }}
              >
                <div className="text-xs font-bold">Yes or No</div>
                <div className="text-[11px]" style={{ color: 'var(--loop-text-muted)' }}>
                  e.g. Meditate, Floss, Journal
                </div>
              </button>
              <button
                type="button"
                data-testid="uhabits-type-measurable"
                onClick={() => setType('measurable')}
                className="px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer"
                style={{
                  borderColor: type === 'measurable' ? swatchPreview : 'var(--loop-border-strong)',
                  backgroundColor:
                    type === 'measurable'
                      ? 'var(--loop-surface-hover)'
                      : 'var(--loop-surface-subtle)',
                }}
              >
                <div className="text-xs font-bold">Measurable</div>
                <div className="text-[11px]" style={{ color: 'var(--loop-text-muted)' }}>
                  e.g. Drink 2 L, Read 30 pages
                </div>
              </button>
            </div>
          </div>

          {/* Name & Question */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="uhabits-form-name"
                className="block text-xs font-semibold mb-1"
                style={{ color: 'var(--loop-text-secondary)' }}
              >
                Name *
              </label>
              <input
                id="uhabits-form-name"
                data-testid="uhabits-form-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Morning Walk"
                className="loop-input w-full px-3 py-2 rounded-lg text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="uhabits-form-category"
                className="block text-xs font-semibold mb-1"
                style={{ color: 'var(--loop-text-secondary)' }}
              >
                Category
              </label>
              <input
                id="uhabits-form-category"
                data-testid="uhabits-form-category"
                type="text"
                list="uhabits-category-list"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Health, Focus..."
                className="loop-input w-full px-3 py-2 rounded-lg text-sm"
              />
              <datalist id="uhabits-category-list">
                {CATEGORY_SUGGESTIONS.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </div>
          </div>

          <div>
            <label
              htmlFor="uhabits-form-question"
              className="block text-xs font-semibold mb-1"
              style={{ color: 'var(--loop-text-secondary)' }}
            >
              Question Prompt
            </label>
            <input
              id="uhabits-form-question"
              data-testid="uhabits-form-question"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g. Did you meditate for at least 10 minutes today?"
              className="loop-input w-full px-3 py-2 rounded-lg text-sm"
            />
          </div>

          {/* Measurable Target Fields */}
          {type === 'measurable' && (
            <div className="loop-subtle rounded-xl p-3.5 grid grid-cols-3 gap-2.5">
              <div>
                <label
                  htmlFor="uhabits-form-target-type"
                  className="block text-[11px] font-semibold mb-1"
                  style={{ color: 'var(--loop-text-secondary)' }}
                >
                  Target Rule
                </label>
                <select
                  id="uhabits-form-target-type"
                  data-testid="uhabits-form-target-type"
                  value={targetType}
                  onChange={(e) => setTargetType(e.target.value as NumericalTargetType)}
                  className="loop-input w-full px-2.5 py-2 rounded-lg text-xs"
                >
                  <option value="at_least">At least</option>
                  <option value="at_most">At most</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="uhabits-form-target"
                  className="block text-[11px] font-semibold mb-1"
                  style={{ color: 'var(--loop-text-secondary)' }}
                >
                  Target *
                </label>
                <input
                  id="uhabits-form-target"
                  data-testid="uhabits-form-target"
                  type="number"
                  step="any"
                  min="0.1"
                  value={targetValue}
                  onChange={(e) => setTargetValue(e.target.value)}
                  className="loop-input w-full px-2.5 py-2 rounded-lg text-xs tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor="uhabits-form-unit"
                  className="block text-[11px] font-semibold mb-1"
                  style={{ color: 'var(--loop-text-secondary)' }}
                >
                  Unit
                </label>
                <input
                  id="uhabits-form-unit"
                  data-testid="uhabits-form-unit"
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="L, pages, min"
                  className="loop-input w-full px-2.5 py-2 rounded-lg text-xs"
                />
              </div>
            </div>
          )}

          {/* Frequency Schedule */}
          <div className="space-y-2">
            <span
              className="block text-xs font-semibold"
              style={{ color: 'var(--loop-text-secondary)' }}
            >
              Frequency Schedule
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'daily', label: 'Every day' },
                  { id: 'times_per_week', label: 'X / week' },
                  { id: 'every_x_days', label: 'Every X days' },
                  { id: 'custom', label: 'Custom' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`uhabits-freq-${opt.id}`}
                  onClick={() => setPreset(opt.id)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer"
                  style={{
                    borderColor: preset === opt.id ? swatchPreview : 'var(--loop-border-strong)',
                    backgroundColor:
                      preset === opt.id ? 'var(--loop-surface-hover)' : 'var(--loop-surface-subtle)',
                    color: preset === opt.id ? swatchPreview : 'var(--loop-text-primary)',
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {preset === 'times_per_week' && (
              <div className="flex items-center gap-2 text-xs pt-1">
                <input
                  data-testid="uhabits-freq-times-week-input"
                  type="number"
                  min={1}
                  max={6}
                  value={timesPerWeek}
                  onChange={(e) =>
                    setTimesPerWeek(Math.max(1, Math.min(6, Number(e.target.value) || 1)))
                  }
                  className="loop-input w-16 px-2.5 py-1.5 rounded-lg text-center font-semibold tabular-nums"
                />
                <span style={{ color: 'var(--loop-text-secondary)' }}>times per week</span>
              </div>
            )}

            {preset === 'every_x_days' && (
              <div className="flex items-center gap-2 text-xs pt-1">
                <span style={{ color: 'var(--loop-text-secondary)' }}>Every</span>
                <input
                  data-testid="uhabits-freq-every-days-input"
                  type="number"
                  min={2}
                  max={30}
                  value={everyXDays}
                  onChange={(e) =>
                    setEveryXDays(Math.max(2, Math.min(30, Number(e.target.value) || 2)))
                  }
                  className="loop-input w-16 px-2.5 py-1.5 rounded-lg text-center font-semibold tabular-nums"
                />
                <span style={{ color: 'var(--loop-text-secondary)' }}>days</span>
              </div>
            )}

            {preset === 'custom' && (
              <div className="flex items-center gap-2 text-xs pt-1">
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={customNum}
                  onChange={(e) => setCustomNum(Math.max(1, Number(e.target.value) || 1))}
                  className="loop-input w-16 px-2.5 py-1.5 rounded-lg text-center font-semibold tabular-nums"
                />
                <span style={{ color: 'var(--loop-text-secondary)' }}>times in</span>
                <input
                  type="number"
                  min={2}
                  max={60}
                  value={customDen}
                  onChange={(e) => setCustomDen(Math.max(2, Number(e.target.value) || 2))}
                  className="loop-input w-16 px-2.5 py-1.5 rounded-lg text-center font-semibold tabular-nums"
                />
                <span style={{ color: 'var(--loop-text-secondary)' }}>days</span>
              </div>
            )}
          </div>

          {/* Reminder Time & Note */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="uhabits-form-reminder-time"
                className="block text-xs font-semibold mb-1"
                style={{ color: 'var(--loop-text-secondary)' }}
              >
                Reminder Time
              </label>
              <input
                id="uhabits-form-reminder-time"
                data-testid="uhabits-form-reminder-time"
                type="time"
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value)}
                className="loop-input w-full px-2.5 py-2 rounded-lg text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="uhabits-form-reminder-note"
                className="block text-xs font-semibold mb-1"
                style={{ color: 'var(--loop-text-secondary)' }}
              >
                Reminder Cue Note
              </label>
              <input
                id="uhabits-form-reminder-note"
                data-testid="uhabits-form-reminder-note"
                type="text"
                value={reminderNote}
                onChange={(e) => setReminderNote(e.target.value)}
                placeholder="e.g. Right after morning coffee"
                className="loop-input w-full px-3 py-2 rounded-lg text-xs"
              />
            </div>
          </div>

          {/* Loop 20-Color Palette */}
          <div>
            <span
              className="block text-xs font-semibold mb-2"
              style={{ color: 'var(--loop-text-secondary)' }}
            >
              Color ({LOOP_PALETTE[colorIndex]?.name ?? 'Teal'})
            </span>
            <div className="grid grid-cols-10 gap-2">
              {LOOP_PALETTE.map((swatch) => {
                const selected = swatch.index === colorIndex;
                const fill = isDark ? swatch.dark : swatch.light;
                return (
                  <button
                    key={swatch.index}
                    type="button"
                    data-testid={`uhabits-color-swatch-${swatch.index}`}
                    aria-label={swatch.name}
                    aria-pressed={selected}
                    onClick={() => setColorIndex(swatch.index)}
                    className="w-7 h-7 rounded-full flex items-center justify-center transition-transform hover:scale-110 cursor-pointer"
                    style={{
                      backgroundColor: fill,
                      boxShadow: selected ? `0 0 0 2px var(--loop-surface), 0 0 0 4px ${fill}` : undefined,
                    }}
                  >
                    {selected && (
                      <Check
                        className="w-3.5 h-3.5"
                        style={{ color: isDark ? '#1c1d20' : '#ffffff' }}
                        strokeWidth={3}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--loop-border)' }}>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-semibold border cursor-pointer"
              style={{
                borderColor: 'var(--loop-border-strong)',
                color: 'var(--loop-text-secondary)',
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="uhabits-form-submit-btn"
              className="px-5 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer"
              style={{ backgroundColor: headerBg }}
            >
              {editingHabit ? 'Save Changes' : 'Create Habit'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
