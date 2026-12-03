// Zooming the timeline (decided 2026-12-02, docs/design/editor.md "Zoom"). Pure math, so it can be
// tested; Timeline.tsx applies it to the scroll position.
//
// - In time (pixels per second): the mouse wheel and the Zoom in / Zoom out buttons. The playhead
//   stays where it is on screen; if it's off screen, the middle of the view stays put.
// - Row height (Ctrl + wheel): all song rows together, from the normal height up to the view's height.
// - Fit selection: the selected time fills the width, the songs with audio in it fill the height.

/** Pixels per second of the mix. */
export const MIN_ZOOM = 1;
/** 300: a step closer than the first 200 (the user, 2026-12-02). */
export const MAX_ZOOM = 300;
/** The normal row height, and the smallest: the song header's four lines need it. */
export const MIN_ROW_HEIGHT = 110;
/** A button press zooms by this much. */
export const ZOOM_STEP = 1.5;
/** Fit selection leaves this share of the width empty on each side. */
const FIT_MARGIN = 0.03;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * How much one wheel movement zooms: about 20% per notch of a Windows mouse wheel (100 pixels),
 * and smoothly for a trackpad's small steps. Wheel up (negative) zooms in.
 */
export function wheelFactor(deltaY: number, deltaMode: number): number {
  const pixels = deltaMode === 1 ? deltaY * 33 : deltaMode === 2 ? deltaY * 800 : deltaY;
  return Math.pow(1.0018, -pixels);
}

/** What part of the timeline is on screen (the waveform area only, not the song headers or ruler). */
export interface View {
  pps: number;
  scrollLeft: number;
  /** Width of the waveform area, in pixels. */
  width: number;
}

/** Zoom in time by `factor`, keeping the playhead (or the middle, if the playhead is off screen) still. */
export function zoomTime(view: View, factor: number, playhead: number): { pps: number; scrollLeft: number } {
  const pps = clamp(view.pps * factor, MIN_ZOOM, MAX_ZOOM);
  const x = playhead * view.pps - view.scrollLeft;
  const keep = x >= 0 && x <= view.width ? x : view.width / 2;
  const t = (view.scrollLeft + keep) / view.pps;
  return { pps, scrollLeft: Math.max(0, t * pps - keep) };
}

/** The tallest a row may be: the height of the view below the ruler. */
export function maxRowHeight(viewHeight: number): number {
  return Math.max(MIN_ROW_HEIGHT, Math.floor(viewHeight) - 1);
}

/**
 * Make all rows taller or shorter by `factor`, keeping the spot `mouseY` pixels below the ruler still.
 * Each row is `rowHeight` plus a 1 px line under it.
 */
export function zoomRows(
  rowHeight: number,
  factor: number,
  scrollTop: number,
  mouseY: number,
  viewHeight: number,
): { rowHeight: number; scrollTop: number } {
  const next = Math.round(clamp(rowHeight * factor, MIN_ROW_HEIGHT, maxRowHeight(viewHeight)));
  const y = clamp(mouseY, 0, viewHeight);
  const scrolled = ((scrollTop + y) * (next + 1)) / (rowHeight + 1) - y;
  return { rowHeight: next, scrollTop: Math.max(0, scrolled) };
}

/**
 * Zoom to a time selection: it fills the width, and the rows of the songs with audio in it
 * (`rowsIn`: their row numbers, top first) fill the height.
 */
export function fitSelection(
  selection: { start: number; end: number },
  rowsIn: number[],
  width: number,
  viewHeight: number,
): { pps: number; scrollLeft: number; rowHeight: number; scrollTop: number } {
  const length = Math.max(selection.end - selection.start, 0.001);
  const pps = clamp((width * (1 - 2 * FIT_MARGIN)) / length, MIN_ZOOM, MAX_ZOOM);
  const count = Math.max(1, rowsIn.length);
  const rowHeight = Math.floor(clamp(viewHeight / count - 1, MIN_ROW_HEIGHT, maxRowHeight(viewHeight)));
  return {
    pps,
    scrollLeft: Math.max(0, selection.start * pps - width * FIT_MARGIN),
    rowHeight,
    scrollTop: (rowsIn[0] ?? 0) * (rowHeight + 1),
  };
}
