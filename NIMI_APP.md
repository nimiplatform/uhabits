# Loop Habit Tracker

Loop Habit Tracker (`uhabits`) is an independent TypeScript/React implementation (`independent_capability_impl`) modeled on [iSoron/uhabits](https://github.com/iSoron/uhabits) (GPL-3.0-or-later) that delivers **authentic Loop `.db` SQLite and Loop CSV `.zip` format compatibility** alongside Loop's exact **scientific exponential moving average Habit Strength algorithm**.

Every repetition strengthens your habit, skipped days freeze your score cleanly, and an occasional missed day decays strength gradually instead of resetting progress to zero.

## First Steps

1. **Check in immediately on the 5-day strip** — Loop opens locally with six starter habits and 30 days of sample history so Habit Strength rings and analytics work immediately without sign-in.
2. **Import your existing Android Loop backup (`.db` or `.zip`)** — Open the overflow menu (`⋮`) and choose **Import Loop `.db` / `.zip` / `.json`** to load a real Android Loop Habit Tracker SQLite `.db` backup (supports legacy schema v12 through current v26) or Loop CSV `.zip` archive directly in your browser using embedded SQLite WebAssembly (`sql.js`).
3. **Toggle Boolean habits or log Measurable targets** — Click any checkmark cell on a Yes/No habit to cycle **Done (`✓`) → Skip (`—`) → Missed (`×`)**. Click any cell on a measurable habit to enter today's numeric amount, mark a skip, or attach a daily note.
4. **Inspect Habit Detail Analytics** — Click any habit row to inspect its **Habit Strength history curve**, **12-week Calendar Heatmap**, **Day-of-Week consistency breakdown**, and **Best Streaks**.
5. **Export back to Android Loop** — Open the overflow menu (`⋮`) and export a valid Loop schema v26 SQLite **`.db`** backup or an official Loop **CSV `.zip`** (`Habits.csv`, `Scores.csv`, `Checkmarks.csv`, and per-habit folders) at any time.

## Optional Local-Only AI Habit Coach (Nimi Runtime)

Click **AI Coach** in the top bar (or inside any habit's analytics view) whenever you want on-demand coaching powered by a **local-only** Nimi PC model (`coach` slot, `local_only: true`):

- **Weekly Strength Analysis** — Reviews your live Habit Strength curves, 30-day score deltas, day-of-week drop-offs, and streaks to suggest realistic weekly schedule adjustments.
- **Goal to Habit Designer** — Converts a personal goal into structured Yes/No or Measurable habits you can add in one click.

AI Habit Coach provides general habit-building suggestions only and is **not** medical advice or clinical health guidance. If Nimi is not connected or no local model is bound to the `coach` slot, invoking AI opens Nimi Center to guide setup while keeping all local habits intact.

## Cross-App Habit Integration

When connected to Nimi Runtime, Loop Habit Tracker passively provides a read-only local integration (`io.github.nimiplatform.uhabits.habits.v1`, operation `habits.list_summary`) so approved companion Nimi Apps can read active habits, current Habit Strength percentage, today's completion status, and streak lengths.

## Data Ownership & Health Privacy

- Habit logs often track personal wellness and health routines (`sensitive_data_categories: [health]`). All habits, checkmarks, numeric logs, notes, and preferences stay strictly local in your device's browser storage (`localStorage`).
- SQLite `.db` and CSV `.zip` parsing/export run 100% locally in the browser with zero publisher network calls and zero telemetry.
- Signing out, revoking Nimi access, or disconnecting from Nimi Runtime aborts in-flight AI coaching streams and clears ephemeral coaching outputs, while **never deleting** your persisted local habits.
- The `coach` AI slot is constrained to `local_only: true` so habit metrics you explicitly submit are routed only to local models on your Nimi PC.

## Differences from Upstream Android Loop

- This Nimi App is a standalone TypeScript/React web implementation rather than the upstream Android Kotlin/Java APK.
- Core score computation (`Score.kt` / `ScoreList.kt`), interval auto-checkmarks (`EntryList.kt`), SQLite `.db` backups (`Habits` & `Repetitions` tables, schema v12–v26), and CSV `.zip` exports (`HabitsCSVExporter.kt`) are engineered for bidirectional format and score parity with upstream Loop.
- Native Android OS alarm notifications and home-screen widgets are not available in the browser; reminder times and cues are stored cleanly in the habit record and preserved in `.db` exports.

## Help & Upstream Project

- [Nimi fork](https://github.com/nimiplatform/uhabits) · [Report an issue](https://github.com/nimiplatform/nimi/issues)
- Upstream Loop Habit Tracker (GPL-3.0-or-later): https://github.com/iSoron/uhabits
