import {
  Archive,
  Database,
  Download,
  FileSpreadsheet,
  Monitor,
  Moon,
  MoreVertical,
  Plus,
  RotateCcw,
  Sparkles,
  Sun,
  Upload,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AiCoachDrawer,
  type CoachDraftState,
  type CoachDrawerTab,
} from './components/AiCoachDrawer';
import { HabitDashboard } from './components/HabitDashboard';
import { HabitDetailView } from './components/HabitDetailView';
import { HabitFormModal, type HabitFormValues } from './components/HabitFormModal';
import { NumericEntryPopover } from './components/NumericEntryPopover';
import type { SuggestedHabitDraft } from './nimi/coach';
import { startPassiveNimiLifecycleObserver } from './nimi/runtime';
import { addDays, daysBetween, getTodayIso } from './uhabits/dates';
import { computeHabitAnalytics, nextBooleanEntryStatus } from './uhabits/entries';
import { exportLoopCsvZip, importLoopCsvZip, isZipArchiveBytes } from './uhabits/loopCsvZip';
import {
  exportLoopSqliteDb,
  importLoopSqliteDb,
  isSqliteDatabaseBytes,
} from './uhabits/loopSqlite';
import { createHabitRecord, createInitialState } from './uhabits/starterData';
import {
  exportHabitsToCsv,
  loadUhabitsState,
  parseUhabitsStateJson,
  saveUhabitsState,
} from './uhabits/storage';
import type {
  Habit,
  HabitAnalytics,
  IsoDate,
  RawHabitEntry,
  ThemeMode,
  UhabitsState,
} from './uhabits/types';

function resolveSystemDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function downloadBlobFile(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function downloadTextFile(filename: string, content: string, mimeType: string): void {
  downloadBlobFile(filename, new Blob([content], { type: mimeType }));
}

function downloadBinaryFile(filename: string, bytes: Uint8Array, mimeType: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  downloadBlobFile(filename, new Blob([copy.buffer], { type: mimeType }));
}

export function App() {
  const todayIso = useMemo(() => getTodayIso(), []);
  const [state, setState] = useState<UhabitsState>(() => loadUhabitsState(todayIso));
  const [systemDark, setSystemDark] = useState<boolean>(resolveSystemDark);

  const [selectedHabitId, setSelectedHabitId] = useState<string | null>(null);
  const [stripEndDate, setStripEndDate] = useState<IsoDate>(todayIso);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [showArchived, setShowArchived] = useState(false);

  const [habitModalOpen, setHabitModalOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [numericTarget, setNumericTarget] = useState<{ habitId: string; date: IsoDate } | null>(
    null,
  );

  const [coachOpen, setCoachOpen] = useState(false);
  const [coachTab, setCoachTab] = useState<CoachDrawerTab>('weekly');
  const [coachDraft, setCoachDraft] = useState<CoachDraftState>({
    focusHabitId: '',
    weeklyNote: '',
    weeklyRawText: '',
    weeklyResult: null,
    goalPrompt: '',
    goalRawText: '',
    goalResult: null,
  });

  const [dataMenuOpen, setDataMenuOpen] = useState(false);
  const [statusNotice, setStatusNotice] = useState('');
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const isDark = state.theme === 'dark' || (state.theme === 'auto' && systemDark);

  // Persist local habits whenever state updates
  useEffect(() => {
    saveUhabitsState(state);
  }, [state]);

  // Apply adaptive light/dark surface class
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDark]);

  // Watch OS color-scheme changes for `surface_tone: auto`
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Passive Nimi lifecycle observer (App Shell 0.28.0):
  // - Transient disconnect aborts active AI streams while preserving local habits & coach drafts.
  // - True sign-out, revocation (`snapshot.revoked`), or account switch (`viewKey` changed)
  //   clears ephemeral account-session AI coaching outputs while NEVER deleting device-local habits.
  useEffect(() => {
    return startPassiveNimiLifecycleObserver({
      onAccountCleared: () => {
        setCoachDraft((prev) => ({
          ...prev,
          weeklyRawText: '',
          weeklyResult: null,
          goalRawText: '',
          goalResult: null,
        }));
      },
    });
  }, []);

  // Dismiss data menu on outside click
  useEffect(() => {
    if (!dataMenuOpen) return;
    const onClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setDataMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [dataMenuOpen]);

  // Auto-dismiss transient toast notice
  useEffect(() => {
    if (!statusNotice) return;
    const timer = window.setTimeout(() => setStatusNotice(''), 3000);
    return () => window.clearTimeout(timer);
  }, [statusNotice]);

  // Compute live Loop Habit Strength analytics for every habit
  const analyticsById = useMemo(() => {
    const map: Record<string, HabitAnalytics> = {};
    for (const habit of state.habits) {
      map[habit.id] = computeHabitAnalytics(habit, todayIso);
    }
    return map;
  }, [state.habits, todayIso]);

  const activeHabits = useMemo(() => state.habits.filter((h) => !h.archived), [state.habits]);
  const completedTodayCount = useMemo(
    () =>
      activeHabits.filter((h) => {
        const status = analyticsById[h.id]?.todayStatus;
        return status === 'completed' || status === 'auto';
      }).length,
    [activeHabits, analyticsById],
  );
  const averageStrengthPct = useMemo(() => {
    if (activeHabits.length === 0) return 0;
    const sum = activeHabits.reduce(
      (acc, h) => acc + (analyticsById[h.id]?.currentStrengthPct ?? 0),
      0,
    );
    return Math.round(sum / activeHabits.length);
  }, [activeHabits, analyticsById]);

  const selectedHabit = useMemo(
    () => (selectedHabitId ? state.habits.find((h) => h.id === selectedHabitId) ?? null : null),
    [selectedHabitId, state.habits],
  );

  const numericHabit = useMemo(
    () => (numericTarget ? state.habits.find((h) => h.id === numericTarget.habitId) ?? null : null),
    [numericTarget, state.habits],
  );

  const updateHabitEntry = (habitId: string, date: IsoDate, entry: RawHabitEntry | null) => {
    setState((prev) => ({
      ...prev,
      habits: prev.habits.map((h) => {
        if (h.id !== habitId) return h;
        const nextEntries = { ...h.entries };
        if (entry === null) {
          delete nextEntries[date];
        } else {
          nextEntries[date] = entry;
        }
        return { ...h, entries: nextEntries };
      }),
    }));
  };

  const handleToggleBooleanCell = (habitId: string, date: IsoDate) => {
    const habit = state.habits.find((h) => h.id === habitId);
    if (!habit || habit.type !== 'boolean') return;
    const computed = analyticsById[habitId]?.computedEntries[date];
    const currentStatus =
      habit.entries[date]?.status ??
      (computed?.status === 'yes_auto' ? 'yes_auto' : 'unknown');
    const nextStatus = nextBooleanEntryStatus(currentStatus, { isSkipEnabled: true });
    updateHabitEntry(habitId, date, {
      status: nextStatus,
      ...(habit.entries[date]?.notes ? { notes: habit.entries[date].notes } : {}),
    });
  };

  const handleShiftStrip = (deltaDays: number) => {
    setStripEndDate((prev) => {
      const candidate = addDays(prev, deltaDays);
      return daysBetween(candidate, todayIso) < 0 ? todayIso : candidate;
    });
  };

  const handleSaveHabitForm = (values: HabitFormValues) => {
    if (editingHabit) {
      setState((prev) => ({
        ...prev,
        habits: prev.habits.map((h) =>
          h.id === editingHabit.id
            ? {
                ...h,
                name: values.name,
                question: values.question,
                description: values.description,
                category: values.category,
                type: values.type,
                colorIndex: values.colorIndex,
                frequency: values.frequency,
                targetValue: values.targetValue,
                targetType: values.targetType,
                unit: values.unit,
                reminderTime: values.reminderTime,
                reminderNote: values.reminderNote,
              }
            : h,
        ),
      }));
      setStatusNotice(`Updated "${values.name}"`);
    } else {
      const newHabit = createHabitRecord(
        {
          ...values,
          position: state.habits.length,
        },
        todayIso,
      );
      setState((prev) => ({
        ...prev,
        habits: [...prev.habits, newHabit],
      }));
      setStatusNotice(`Added "${newHabit.name}"`);
    }
    setHabitModalOpen(false);
    setEditingHabit(null);
  };

  const handleAddSuggestedHabit = (suggestion: SuggestedHabitDraft) => {
    const newHabit = createHabitRecord(
      {
        name: suggestion.name,
        question: suggestion.question,
        category: suggestion.category,
        type: suggestion.type,
        colorIndex: suggestion.colorIndex,
        frequency: suggestion.frequency,
        targetValue: suggestion.targetValue,
        targetType: suggestion.targetType,
        unit: suggestion.unit,
        reminderTime: suggestion.reminderTime,
        reminderNote: suggestion.reminderNote,
        position: state.habits.length,
      },
      todayIso,
    );
    setState((prev) => ({
      ...prev,
      habits: [...prev.habits, newHabit],
    }));
    setStatusNotice(`Added "${newHabit.name}" to your habits`);
  };

  const handleToggleArchive = (habitId: string) => {
    setState((prev) => ({
      ...prev,
      habits: prev.habits.map((h) => (h.id === habitId ? { ...h, archived: !h.archived } : h)),
    }));
    setSelectedHabitId(null);
  };

  const handleDeleteHabit = (habitId: string) => {
    setState((prev) => ({
      ...prev,
      habits: prev.habits.filter((h) => h.id !== habitId),
    }));
    setSelectedHabitId(null);
    setStatusNotice('Habit deleted');
  };

  const handleCycleTheme = () => {
    const order: ThemeMode[] = ['auto', 'light', 'dark'];
    setState((prev) => {
      const next = order[(order.indexOf(prev.theme) + 1) % order.length];
      return { ...prev, theme: next };
    });
  };

  const handleExportLoopSqlite = async () => {
    setDataMenuOpen(false);
    try {
      const bytes = await exportLoopSqliteDb(state.habits);
      downloadBinaryFile(
        `Loop Habits Backup ${todayIso}.db`,
        bytes,
        'application/vnd.sqlite3',
      );
      setStatusNotice(`Exported Loop SQLite .db (${state.habits.length} habits)`);
    } catch {
      setStatusNotice('Failed to export Loop SQLite .db');
    }
  };

  const handleExportLoopCsvZip = () => {
    setDataMenuOpen(false);
    try {
      const bytes = exportLoopCsvZip(state.habits, todayIso);
      downloadBinaryFile(
        `Loop Habits CSV ${todayIso}.zip`,
        bytes,
        'application/zip',
      );
      setStatusNotice(`Exported Loop CSV .zip (${state.habits.length} habits)`);
    } catch {
      setStatusNotice('Failed to export Loop CSV .zip');
    }
  };

  const handleExportJson = () => {
    downloadTextFile(
      `loop-habits-${todayIso}.json`,
      JSON.stringify(state, null, 2),
      'application/json',
    );
    setDataMenuOpen(false);
    setStatusNotice('Exported JSON backup');
  };

  const handleExportCsv = () => {
    downloadTextFile(`loop-habits-${todayIso}.csv`, exportHabitsToCsv(state.habits), 'text/csv');
    setDataMenuOpen(false);
    setStatusNotice('Exported flat CSV spreadsheet');
  };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);

      if (isSqliteDatabaseBytes(bytes)) {
        const result = await importLoopSqliteDb(bytes, todayIso);
        setState((prev) => ({ ...prev, habits: result.habits }));
        setSelectedHabitId(null);
        setStatusNotice(
          `Imported ${result.habits.length} habits (${result.totalRepetitions} checkmarks) from Loop SQLite .db (v${result.sourceVersion})`,
        );
        return;
      }

      if (isZipArchiveBytes(bytes)) {
        const result = importLoopCsvZip(bytes, todayIso);
        setState((prev) => ({ ...prev, habits: result.habits }));
        setSelectedHabitId(null);
        setStatusNotice(
          `Imported ${result.habits.length} habits (${result.totalImportedEntries} entries) from Loop CSV .zip`,
        );
        return;
      }

      const text = new TextDecoder().decode(bytes);
      const parsed = parseUhabitsStateJson(text, todayIso);
      if (!parsed) {
        setStatusNotice('Unsupported or invalid backup file (.db, .zip, or .json expected)');
        return;
      }
      setState(parsed);
      setSelectedHabitId(null);
      setStatusNotice(`Imported ${parsed.habits.length} habits from JSON backup`);
    } catch (error) {
      setStatusNotice(
        error instanceof Error ? error.message : 'Could not read backup file',
      );
    }
  };

  const handleResetStarter = () => {
    setState(createInitialState(todayIso));
    setSelectedHabitId(null);
    setStripEndDate(todayIso);
    setDataMenuOpen(false);
    setStatusNotice('Restored starter habits');
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Clean Minimal Loop Top Bar — ZERO permanent Nimi chrome */}
      <header
        className="sticky top-0 z-30 border-b"
        style={{
          backgroundColor: 'var(--loop-topbar-bg)',
          borderColor: 'var(--loop-border)',
        }}
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <button
            type="button"
            data-testid="uhabits-brand-home"
            onClick={() => setSelectedHabitId(null)}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer text-left"
          >
            <img
              src="./icon.png"
              alt="Loop Habit Tracker"
              className="w-7 h-7 rounded-full shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold tracking-tight truncate">
                Loop Habit Tracker
              </h1>
              <p
                data-testid="uhabits-summary-subtitle"
                className="text-[11px] tabular-nums hidden sm:block"
                style={{ color: 'var(--loop-text-muted)' }}
              >
                {completedTodayCount}/{activeHabits.length} today · {averageStrengthPct}% avg
                strength
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              data-testid="uhabits-open-coach-btn"
              onClick={() => {
                setCoachOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors hover:border-[#1976D2] cursor-pointer"
              style={{
                borderColor: 'var(--loop-border-strong)',
                backgroundColor: 'var(--loop-surface-subtle)',
                color: 'var(--loop-text-primary)',
              }}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#1976D2] dark:text-[#64B5F6]" />
              <span>AI Coach</span>
            </button>

            <button
              type="button"
              data-testid="uhabits-new-habit-btn"
              onClick={() => {
                setEditingHabit(null);
                setHabitModalOpen(true);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1976D2] hover:bg-[#1565C0] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden xs:inline sm:inline">New Habit</span>
            </button>

            <button
              type="button"
              data-testid="uhabits-theme-toggle-btn"
              onClick={handleCycleTheme}
              title={`Theme: ${state.theme} (click to cycle)`}
              aria-label={`Switch theme (current: ${state.theme})`}
              className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
              style={{ color: 'var(--loop-text-secondary)' }}
            >
              {state.theme === 'dark' ? (
                <Moon className="w-4 h-4" />
              ) : state.theme === 'light' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Monitor className="w-4 h-4" />
              )}
            </button>

            {/* Overflow Data Menu (Export JSON / CSV / Import / Reset) */}
            <div ref={menuRef} className="relative">
              <button
                type="button"
                data-testid="uhabits-data-menu-btn"
                onClick={() => setDataMenuOpen((prev) => !prev)}
                aria-label="Data options"
                className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                style={{ color: 'var(--loop-text-secondary)' }}
              >
                <MoreVertical className="w-4 h-4" />
              </button>
              {dataMenuOpen && (
                <div
                  data-testid="uhabits-data-menu"
                  className="loop-card absolute right-0 mt-1.5 w-60 rounded-xl py-1.5 z-40"
                >
                  <button
                    type="button"
                    data-testid="uhabits-export-db-btn"
                    onClick={() => void handleExportLoopSqlite()}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium flex items-center gap-2 hover:bg-[var(--loop-surface-hover)] cursor-pointer"
                  >
                    <Database className="w-3.5 h-3.5 text-[#1976D2] dark:text-[#64B5F6]" />
                    <span>Export Loop .db (SQLite)</span>
                  </button>
                  <button
                    type="button"
                    data-testid="uhabits-export-zip-btn"
                    onClick={handleExportLoopCsvZip}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium flex items-center gap-2 hover:bg-[var(--loop-surface-hover)] cursor-pointer"
                  >
                    <Archive className="w-3.5 h-3.5 text-[#1976D2] dark:text-[#64B5F6]" />
                    <span>Export Loop CSV (.zip)</span>
                  </button>
                  <button
                    type="button"
                    data-testid="uhabits-import-file-btn"
                    onClick={() => {
                      setDataMenuOpen(false);
                      importInputRef.current?.click();
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium flex items-center gap-2 hover:bg-[var(--loop-surface-hover)] cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import Loop .db / .zip / .json</span>
                  </button>
                  <div className="my-1 border-t" style={{ borderColor: 'var(--loop-border)' }} />
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium flex items-center gap-2 hover:bg-[var(--loop-surface-hover)] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export JSON Backup</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium flex items-center gap-2 hover:bg-[var(--loop-surface-hover)] cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Export Flat CSV</span>
                  </button>
                  <div className="my-1 border-t" style={{ borderColor: 'var(--loop-border)' }} />
                  <button
                    type="button"
                    onClick={handleResetStarter}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium flex items-center gap-2 hover:bg-[var(--loop-surface-hover)] cursor-pointer"
                    style={{ color: 'var(--loop-text-secondary)' }}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Starter Habits</span>
                  </button>
                </div>
              )}
              <input
                ref={importInputRef}
                data-testid="uhabits-import-input"
                type="file"
                accept=".db,.sqlite,.sqlite3,.zip,.json,application/vnd.sqlite3,application/zip,application/json"
                onChange={(e) => void handleImportFile(e)}
                className="hidden"
              />
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6">
        {selectedHabit && analyticsById[selectedHabit.id] ? (
          <HabitDetailView
            habit={selectedHabit}
            analytics={analyticsById[selectedHabit.id]}
            todayIso={todayIso}
            isDark={isDark}
            onBack={() => setSelectedHabitId(null)}
            onEdit={() => {
              setEditingHabit(selectedHabit);
              setHabitModalOpen(true);
            }}
            onToggleArchive={() => handleToggleArchive(selectedHabit.id)}
            onDelete={() => handleDeleteHabit(selectedHabit.id)}
            onToggleBooleanDate={(date) => handleToggleBooleanCell(selectedHabit.id, date)}
            onOpenNumericDate={(date) => setNumericTarget({ habitId: selectedHabit.id, date })}
            onOpenCoachForHabit={() => {
              setCoachDraft((prev) => ({ ...prev, focusHabitId: selectedHabit.id }));
              setCoachTab('weekly');
              setCoachOpen(true);
            }}
          />
        ) : (
          <HabitDashboard
            habits={state.habits}
            analyticsById={analyticsById}
            todayIso={todayIso}
            stripEndDate={stripEndDate}
            isDark={isDark}
            searchQuery={searchQuery}
            selectedCategory={selectedCategory}
            showArchived={showArchived}
            onSearchChange={setSearchQuery}
            onCategoryChange={setSelectedCategory}
            onToggleShowArchived={() => setShowArchived((prev) => !prev)}
            onShiftStrip={handleShiftStrip}
            onResetStripToToday={() => setStripEndDate(todayIso)}
            onToggleBooleanCell={handleToggleBooleanCell}
            onOpenNumericCell={(habit, date) => setNumericTarget({ habitId: habit.id, date })}
            onSelectHabit={(habitId) => setSelectedHabitId(habitId)}
            onOpenCreateHabit={() => {
              setEditingHabit(null);
              setHabitModalOpen(true);
            }}
          />
        )}
      </main>

      {/* Subtle Transient Toast */}
      {statusNotice && (
        <div
          role="status"
          data-testid="uhabits-toast"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full bg-[#222428] text-white text-xs font-medium shadow-lg"
        >
          {statusNotice}
        </div>
      )}

      {/* Add / Edit Habit Modal */}
      <HabitFormModal
        open={habitModalOpen}
        editingHabit={editingHabit}
        isDark={isDark}
        onSave={handleSaveHabitForm}
        onClose={() => {
          setHabitModalOpen(false);
          setEditingHabit(null);
        }}
      />

      {/* Measurable Numeric Entry Dialog */}
      {numericHabit && numericTarget && (
        <NumericEntryPopover
          habit={numericHabit}
          date={numericTarget.date}
          isDark={isDark}
          onSave={(entry) => {
            updateHabitEntry(numericHabit.id, numericTarget.date, entry);
            setNumericTarget(null);
          }}
          onClose={() => setNumericTarget(null)}
        />
      )}

      {/* On-Demand AI Habit Coach Drawer (contains <nimi-model-pill slot-id="coach" />) */}
      <AiCoachDrawer
        open={coachOpen}
        tab={coachTab}
        habits={state.habits}
        analyticsById={analyticsById}
        isDark={isDark}
        draft={coachDraft}
        onChangeTab={setCoachTab}
        onUpdateDraft={setCoachDraft}
        onAddSuggestedHabit={handleAddSuggestedHabit}
        onClose={() => setCoachOpen(false)}
      />
    </div>
  );
}
