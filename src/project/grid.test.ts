import { describe, expect, it } from 'vitest';
import { addTap, formatBpm, formatPlace, gridDensity, gridPlace, gridStep, snapToGrid, tapBpm, tidyBpm, typedBpm } from './grid';

describe('the grid', () => {
  it('spaces lines by the grid size: 1/4 is a beat', () => {
    expect(gridStep(120, '1/4')).toBeCloseTo(0.5);
    expect(gridStep(120, '1/2')).toBeCloseTo(1);
    expect(gridStep(120, '1/8')).toBeCloseTo(0.25);
    expect(gridStep(120, '1/16')).toBeCloseTo(0.125);
    // 120 BPM at Speed 80% is heard at 96: a beat is 0.625 s.
    expect(gridStep(120 * 0.8, '1/4')).toBeCloseTo(0.625);
  });

  it('snaps to the nearest line, never before 0:00', () => {
    expect(snapToGrid(1.24, 0.5)).toBeCloseTo(1);
    expect(snapToGrid(1.26, 0.5)).toBeCloseTo(1.5);
    expect(snapToGrid(-0.3, 0.5)).toBe(0);
  });

  it('finds the measure and beat, from 1, like REAPER', () => {
    expect(formatPlace(gridPlace(0, 120))).toBe('1.1.00');
    expect(formatPlace(gridPlace(0.25, 120))).toBe('1.1.50');
    expect(formatPlace(gridPlace(1.5, 120))).toBe('1.4.00');
    expect(formatPlace(gridPlace(2, 120))).toBe('2.1.00');
    // measure 4, beat 3 at 120 BPM: (3 * 4 + 2) beats = 7 s
    expect(formatPlace(gridPlace(7, 120))).toBe('4.3.00');
  });

  it('tidies a found BPM: near a whole number becomes it, otherwise one decimal', () => {
    expect(tidyBpm(119.93)).toBe(120);
    expect(tidyBpm(128.1)).toBe(128);
    expect(tidyBpm(127.62)).toBe(127.6);
  });

  it('takes a typed BPM from 40 to 250, else nothing', () => {
    expect(typedBpm('128')).toBe(128);
    expect(typedBpm(' 97.25 bpm')).toBe(97.3);
    expect(typedBpm('30')).toBeNull();
    expect(typedBpm('300')).toBeNull();
    expect(typedBpm('fast')).toBeNull();
    expect(typedBpm('')).toBeNull();
  });

  it('shows a BPM without a needless decimal', () => {
    expect(formatBpm(120)).toBe('120');
    expect(formatBpm(97.3)).toBe('97.3');
  });

  it('leaves out lines that would crowd together when zoomed out', () => {
    // 10 px a second at 120 BPM: beats 5 px apart (hidden), measures 20 px (labeled every 2nd).
    expect(gridDensity(120, '1/4', 10)).toEqual({ step: null, beat: false, labelEvery: 2 });
    // 100 px a second: 1/16 lines 12.5 px apart are drawn, every measure labeled.
    expect(gridDensity(120, '1/16', 100)).toEqual({ step: 0.125, beat: true, labelEvery: 1 });
  });
});

describe('tap tempo', () => {
  const tapsEvery = (ms: number, count: number, from = 0) => {
    let taps: number[] = [];
    for (let i = 0; i < count; i++) taps = addTap(taps, from + i * ms);
    return taps;
  };

  it('needs 4 taps, then gives a whole-number BPM', () => {
    expect(tapBpm(tapsEvery(500, 3))).toBeNull();
    expect(tapBpm(tapsEvery(500, 4))).toBe(120);
    expect(tapBpm([0, 480, 990, 1452])).toBe(124); // uneven taps average out
  });

  it('starts a new count after a 2-second pause', () => {
    const taps = addTap(tapsEvery(500, 6), 2500 + 2100);
    expect(taps).toEqual([4600]);
  });

  it('keeps only the latest 16 taps', () => {
    const taps = [...tapsEvery(600, 20)];
    expect(taps).toHaveLength(16);
    expect(tapBpm(taps)).toBe(100);
  });

  it('gives nothing outside 40-250 BPM', () => {
    expect(tapBpm(tapsEvery(200, 5))).toBeNull(); // 300 BPM
  });
});
