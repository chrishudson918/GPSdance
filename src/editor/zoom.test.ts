import { describe, expect, it } from 'vitest';
import { fitSelection, MAX_ZOOM, MIN_ROW_HEIGHT, MIN_ZOOM, wheelFactor, zoomRows, zoomTime } from './zoom';

describe('wheelFactor', () => {
  it('zooms in on wheel up and out on wheel down, about 20% a notch', () => {
    expect(wheelFactor(-100, 0)).toBeCloseTo(1.197, 2);
    expect(wheelFactor(100, 0)).toBeCloseTo(1 / 1.197, 2);
  });
  it('treats line steps like pixels (33 each)', () => {
    expect(wheelFactor(-3, 1)).toBeCloseTo(wheelFactor(-99, 0));
  });
});

describe('zoomTime', () => {
  it('keeps the playhead at the same spot on screen', () => {
    const view = { pps: 10, scrollLeft: 100, width: 800 };
    const next = zoomTime(view, 2, 30); // playhead at 300 px, 200 px into the view
    expect(next.pps).toBe(20);
    expect(30 * next.pps - next.scrollLeft).toBeCloseTo(200);
  });
  it('keeps the middle still when the playhead is off screen', () => {
    const view = { pps: 10, scrollLeft: 1000, width: 800 };
    const next = zoomTime(view, 2, 5);
    const middleBefore = (1000 + 400) / 10;
    expect((next.scrollLeft + 400) / next.pps).toBeCloseTo(middleBefore);
  });
  it('stays within the zoom limits and never scrolls before 0:00', () => {
    expect(zoomTime({ pps: 150, scrollLeft: 0, width: 800 }, 10, 0).pps).toBe(MAX_ZOOM);
    const out = zoomTime({ pps: 2, scrollLeft: 0, width: 800 }, 0.1, 100);
    expect(out.pps).toBe(MIN_ZOOM);
    expect(out.scrollLeft).toBeGreaterThanOrEqual(0);
  });
});

describe('zoomRows', () => {
  it('grows the rows and keeps the spot under the mouse still', () => {
    const next = zoomRows(110, 2, 0, 150, 500); // mouse on the second row, 39 px into it
    expect(next.rowHeight).toBe(220);
    expect((next.scrollTop + 150) / 221).toBeCloseTo(150 / 111);
  });
  it('stays between the normal height and the height of the view', () => {
    expect(zoomRows(110, 0.5, 0, 0, 500).rowHeight).toBe(MIN_ROW_HEIGHT);
    expect(zoomRows(300, 5, 0, 0, 500).rowHeight).toBe(499);
  });
});

describe('fitSelection', () => {
  it('fills the width with the selection, with a small margin', () => {
    const fit = fitSelection({ start: 20, end: 30 }, [0], 1000, 500);
    expect(fit.pps).toBeCloseTo(94);
    expect(fit.scrollLeft).toBeCloseTo(20 * 94 - 30);
  });
  it('makes the songs in it fill the height and scrolls to the first one', () => {
    const fit = fitSelection({ start: 0, end: 10 }, [1, 2], 1000, 500);
    expect(fit.rowHeight).toBe(249);
    expect(fit.scrollTop).toBe(250);
  });
  it('never makes rows smaller than normal', () => {
    expect(fitSelection({ start: 0, end: 10 }, [0, 1, 2, 3, 4, 5], 1000, 500).rowHeight).toBe(MIN_ROW_HEIGHT);
  });
});
