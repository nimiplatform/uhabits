> **Independent Nimi adaptation** of [iSoron/uhabits](https://github.com/iSoron/uhabits)
>
> Nimi maintains this unofficial fork. No upstream endorsement is implied. [Report issues with this version to Nimi](https://github.com/nimiplatform/nimi/issues).
>
> Upstream maintainers are welcome to take over the integration. We honor requests to remove it even when the license allows continued use. [Adaptation policy](https://github.com/nimiplatform/nimi/blob/main/OPEN_SOURCE_ADAPTATIONS.md) · [ecosystem@nimi.ai](mailto:ecosystem@nimi.ai)

# Loop Habit Tracker (`uhabits`) — Nimi Edition

A clean, local-first Nimi App adaptation of **[Loop Habit Tracker (`iSoron/uhabits`)](https://github.com/iSoron/uhabits)**, faithfully porting Loop's scientific exponential moving average **Habit Strength** algorithm, non-daily interval smoothing, measurable habits (*At least* / *At most*), 12-week calendar heatmap, day-of-week analytics, and calm minimal design into a standalone React + TypeScript + Vite + Tailwind v4 app.

## Upstream Attribution

- **Upstream repository:** https://github.com/iSoron/uhabits
- **Baseline upstream commit:** `82c1ff2` (`Implement habit categories`, following `v2.3.2`)
- **License:** GNU General Public License v3.0 or later (`GPL-3.0-or-later`) — preserved verbatim in `LICENSE` and `LICENSE.txt`.

## Core Product Fidelity

- **Exact Loop Habit Strength Formula** (`src/uhabits/score.ts`):
  - `multiplier = 0.5 ^ (sqrt(frequency) / 13.0)`
  - `score = previousScore * multiplier + checkmarkValue * (1 - multiplier)`
  - Rolling window evaluation with 2× smoothing for non-daily boolean habits (`frequency < 1.0`), `SKIP` freeze semantics (skipped days neither decay nor inflate strength), `YES_AUTO` interval snapping (`src/uhabits/entries.ts`), and `AT_LEAST` / `AT_MOST` measurable habit targets.
- **Core Views**:
  - **Habits Dashboard**: Color-coded rows with circular Habit Strength rings (0–100%), current & best streak badges, and a scrollable 5-day checkmark/numeric strip.
  - **Habit Detail Analytics**: Habit Strength history line chart, interactive 12-week Calendar Heatmap, Day-of-Week frequency bar chart, and Best Streaks horizontal bar chart.
  - **Add / Edit Habit Modal**: Boolean or Measurable (`AT_LEAST` / `AT_MOST`), flexible frequency schedule, question prompt, reminder cue note, category, and Loop's 20-color light & dark palette.
- **On-Demand Nimi Integration**:
  - `ai_slots`: `coach` (`text.generate`, required) mounted exclusively inside the on-demand **AI Habit Coach** drawer (`<nimi-model-pill slot-id="coach" />`).
  - `integration.provide`: Passively registers `io.github.nimiplatform.uhabits.habits.v1` exposing read-only `habits.list_summary`.

## Local Development

```bash
pnpm install
pnpm run sync
pnpm run test:app
pnpm run build
pnpm run build:web
pnpm run check
pnpm run pack
```
