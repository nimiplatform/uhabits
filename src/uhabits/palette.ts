/**
 * Loop Habit Tracker's exact 20-color palette for Light & Dark themes,
 * ported verbatim from `PaletteColor.kt` and `Themes.kt` (iSoron/uhabits).
 */

export interface LoopColorEntry {
  readonly index: number;
  readonly name: string;
  readonly light: string;
  readonly dark: string;
}

export const LOOP_PALETTE: readonly LoopColorEntry[] = Object.freeze([
  { index: 0, name: 'Red', light: '#D32F2F', dark: '#EF9A9A' },
  { index: 1, name: 'Deep Orange', light: '#E64A19', dark: '#FFAB91' },
  { index: 2, name: 'Orange', light: '#F57C00', dark: '#FFCC80' },
  { index: 3, name: 'Amber', light: '#FF8F00', dark: '#FFECB3' },
  { index: 4, name: 'Yellow', light: '#F9A825', dark: '#FFF59D' },
  { index: 5, name: 'Lime', light: '#AFB42B', dark: '#E6EE9C' },
  { index: 6, name: 'Light Green', light: '#7CB342', dark: '#C5E1A5' },
  { index: 7, name: 'Green', light: '#388E3C', dark: '#69F0AE' },
  { index: 8, name: 'Teal', light: '#00897B', dark: '#80CBC4' },
  { index: 9, name: 'Cyan', light: '#00ACC1', dark: '#80DEEA' },
  { index: 10, name: 'Light Blue', light: '#039BE5', dark: '#81D4FA' },
  { index: 11, name: 'Blue', light: '#1976D2', dark: '#64B5F6' },
  { index: 12, name: 'Indigo', light: '#303F9F', dark: '#9FA8DA' },
  { index: 13, name: 'Deep Purple', light: '#5E35B1', dark: '#B39DDB' },
  { index: 14, name: 'Purple', light: '#8E24AA', dark: '#CE93D8' },
  { index: 15, name: 'Pink', light: '#D81B60', dark: '#F48FB1' },
  { index: 16, name: 'Brown', light: '#5D4037', dark: '#BCAAA4' },
  { index: 17, name: 'Charcoal', light: '#424242', dark: '#F5F5F5' },
  { index: 18, name: 'Grey', light: '#757575', dark: '#E0E0E0' },
  { index: 19, name: 'Silver', light: '#9E9E9E', dark: '#9E9E9E' },
]);

export function clampColorIndex(index: number): number {
  if (!Number.isFinite(index)) return 8;
  const rounded = Math.trunc(index);
  return Math.max(0, Math.min(LOOP_PALETTE.length - 1, rounded));
}

export function getLoopColor(colorIndex: number, isDark: boolean): string {
  const entry = LOOP_PALETTE[clampColorIndex(colorIndex)];
  return isDark ? entry.dark : entry.light;
}

export function getLoopHeaderColor(colorIndex: number): string {
  // Richer Material 700 shade for solid header backgrounds with white foreground text
  return LOOP_PALETTE[clampColorIndex(colorIndex)].light;
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
