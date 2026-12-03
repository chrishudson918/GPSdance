// The project's grid (piece 4, decided 2026-12-02, docs/design/editor.md "BPM, measures and the
// grid"): one grid for the whole project, like REAPER. Measure 1 starts at 0:00, 4/4, at the
// project's BPM played at the song's Speed. The user lines the song up with it by trimming its start
// to the song's "1"; the app doesn't guess where the "1" is.
//
// All times here are timeline seconds (what's heard).

/** 4/4 only for now (3/4 and 6/8 were set aside, 2026-12-02). */
export const BEATS_PER_MEASURE = 4;

/** The grid sizes offered in the toolbar, as fractions of a whole note: 1/4 = one beat. */
export const GRID_SIZES = ['1/2', '1/4', '1/8', '1/16'] as const;
export type GridSize = (typeof GRID_SIZES)[number];

/** BPMs that can be typed as a fix (anything else changes nothing). */
export const MIN_BPM = 40;
export const MAX_BPM = 250;

/** Seconds per beat at a BPM as heard. */
export const beatLength = (bpm: number): number => 60 / bpm;

/** Seconds between grid lines for a grid size (1/4 = one beat, 1/8 = half a beat…). */
export function gridStep(bpm: number, size: GridSize): number {
  const quarters = { '1/2': 2, '1/4': 1, '1/8': 0.5, '1/16': 0.25 }[size];
  return beatLength(bpm) * quarters;
}

/** The nearest grid line to `t` (never before 0:00). */
export function snapToGrid(t: number, step: number): number {
  return Math.max(0, Math.round(t / step) * step);
}

/** Where a time falls on the grid: measure and beat (both from 1) and hundredths of a beat, like REAPER's 4.3.00. */
export interface GridPlace {
  measure: number;
  beat: number;
  hundredths: number;
}

export function gridPlace(t: number, bpm: number): GridPlace {
  // A hair added so a time exactly on a beat (after rounding) counts as that beat, not just before it.
  const beats = Math.max(0, t) / beatLength(bpm) + 1e-6;
  const whole = Math.floor(beats);
  return {
    measure: Math.floor(whole / BEATS_PER_MEASURE) + 1,
    beat: (whole % BEATS_PER_MEASURE) + 1,
    hundredths: Math.min(99, Math.floor((beats - whole) * 100)),
  };
}

/** "4.3.00" for the clock. */
export const formatPlace = ({ measure, beat, hundredths }: GridPlace): string =>
  `${measure}.${beat}.${String(hundredths).padStart(2, '0')}`;

/**
 * A BPM the beat finder gave, tidied for showing and storing: most studio songs are a whole BPM, so
 * one within 0.15 of a whole number becomes that number; anything else keeps one decimal.
 */
export function tidyBpm(found: number): number {
  const whole = Math.round(found);
  return Math.abs(found - whole) <= 0.15 ? whole : Math.round(found * 10) / 10;
}

/** A BPM typed by hand: a number from 40 to 250 (one decimal kept), or null (nothing changes). */
export function typedBpm(text: string): number | null {
  const value = Number(text.replace(/bpm/i, '').trim());
  if (text.trim() === '' || !Number.isFinite(value) || value < MIN_BPM || value > MAX_BPM) return null;
  return Math.round(value * 10) / 10;
}

/** A BPM for showing: "120" or "128.5". */
export const formatBpm = (bpm: number): string => (Number.isInteger(bpm) ? String(bpm) : bpm.toFixed(1));

/**
 * Which lines to draw at a zoom: grid lines closer than about 6 px are left out, and measure numbers
 * are labeled every 1, 2, 4, 8… measures so labels stay at least about 28 px apart.
 */
export function gridDensity(bpm: number, size: GridSize, pixelsPerSecond: number): { step: number | null; beat: boolean; labelEvery: number } {
  const step = gridStep(bpm, size);
  const beatPx = beatLength(bpm) * pixelsPerSecond;
  const measurePx = beatPx * BEATS_PER_MEASURE;
  let labelEvery = 1;
  while (labelEvery * measurePx < 28 && labelEvery < 1024) labelEvery *= 2;
  return { step: step * pixelsPerSecond >= 6 ? step : null, beat: beatPx >= 6, labelEvery };
}

// ---------- Tap tempo (the BPM window, mockup /mockups/bpm-tap/ option A, picked 2026-12-02) ----------

/** A pause longer than this starts a new count. */
export const TAP_RESET_MS = 2000;
/** Taps needed before a BPM shows. */
export const TAPS_NEEDED = 4;
/** Only the latest taps count, so a correction mid-tapping shows up quickly. */
const TAPS_KEPT = 16;

/** Adds a tap at `now` (milliseconds) to the taps so far, starting over after a long pause. */
export function addTap(taps: number[], now: number): number[] {
  const last = taps[taps.length - 1];
  const fresh = last === undefined || now - last > TAP_RESET_MS ? [] : taps;
  return [...fresh, now].slice(-TAPS_KEPT);
}

/**
 * The BPM the taps give: the average gap between them, as a whole number (the user's pick,
 * 2026-12-02). Null with too few taps, or outside 40-250.
 */
export function tapBpm(taps: number[]): number | null {
  if (taps.length < TAPS_NEEDED) return null;
  const gap = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
  if (gap <= 0) return null;
  const bpm = Math.round(60000 / gap);
  return bpm >= MIN_BPM && bpm <= MAX_BPM ? bpm : null;
}
