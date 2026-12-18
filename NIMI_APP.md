# Loop Habit Tracker

Loop Habit Tracker helps you build and maintain lasting routines locally using Loop's **scientific exponential moving average Habit Strength score**. Every repetition strengthens your habit, skipped days freeze your score cleanly, and an occasional missed day decays strength gradually instead of resetting your progress to zero.

## First Steps

1. **Check in immediately on the 5-day strip** — Loop opens locally with six starter habits and 30 days of realistic history so Habit Strength rings and analytics are ready right away. No sign-in is required to track, edit, or analyze habits.
2. **Toggle Boolean habits or log Measurable targets** — Click any checkmark cell on a Yes/No habit to cycle **Done (`✓`) → Skip (`—`) → Missed (`×`)**. Click any cell on a measurable habit (such as *Drink Water* or *Read Books*) to enter today's numeric amount, mark a skip, or attach a short daily note. Use the `<` and `>` controls to scroll back through earlier dates.
3. **Inspect Habit Detail Analytics** — Click any habit row to open its full analytics view: the **Habit Strength history line chart**, **12-week interactive Calendar Heatmap**, **Day-of-Week frequency bar chart**, and **Best Streaks** breakdown.
4. **Create custom habits** — Click **New Habit** to add a Yes/No or Measurable (*At least* / *At most*) habit with flexible schedules (**Every day**, **X times per week**, **Every X days**, or custom intervals), a personal question prompt, a reminder cue note, and Loop's 20-color palette.

## Optional AI Habit Coach (Nimi Runtime)

Click **AI Coach** in the top bar (or inside any habit's analytics view) whenever you want on-demand AI coaching powered by your connected Nimi PC (`coach` text generation slot):

- **Weekly Strength Analysis** — Reviews your live Habit Strength curves, 30-day score deltas, day-of-week drop-offs, and streaks to deliver tailored weekly coaching and specific schedule adjustments.
- **Goal to Habit Designer** — Turns a plain-language goal (such as *"Build a realistic morning mobility & reading routine"*) into structured Yes/No or Measurable habits that you can add to your dashboard in one click.

If Nimi is not connected or the `coach` slot is not configured yet, starting an AI coaching run opens Nimi Center to guide setup while keeping all local habits intact.

## Cross-App Habit Integration

When connected to Nimi Runtime, Loop Habit Tracker passively exposes a read-only local integration (`io.github.nimiplatform.uhabits.habits.v1`, operation `habits.list_summary`) so approved companion Nimi Apps can read your active habits, current Habit Strength percentage, today's completion status, and streak lengths.

## Data & Privacy

- All habits, checkmarks, numeric logs, notes, and theme preferences are stored locally in your browser's `localStorage` on this device.
- Use **Export JSON**, **Export CSV**, or **Import JSON** in the data menu at any time to back up or transfer your habit records.
- Only the habit summaries or personal goal prompt you explicitly submit inside **AI Habit Coach** are sent to your configured Nimi Runtime model.

## Limitations

- This standalone local-first web edition runs entirely in the browser without native mobile push notifications or home-screen OS widgets; reminder times and cues are stored as habit notes inside the app.
- Habit data stays local to the current browser profile unless you export and import a JSON backup.

## Help & Upstream Project

- Loop Habit Tracker Nimi adaptation & issue tracker: https://github.com/nimiplatform/uhabits/issues
- Upstream Loop Habit Tracker (GPLv3): https://github.com/iSoron/uhabits
