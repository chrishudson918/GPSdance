import { describe, expect, it } from 'vitest';
import { computePeaks, FRAMES_PER_PEAK, peakBetween } from './peaks';

describe('computePeaks', () => {
  it('keeps the loudest level per slice across channels', () => {
    const left = new Float32Array(FRAMES_PER_PEAK * 2 + 10);
    const right = new Float32Array(left.length);
    left[5] = 0.5;
    right[7] = -0.8; // negative counts by its size
    left[FRAMES_PER_PEAK + 1] = 0.25;
    right[FRAMES_PER_PEAK * 2 + 3] = 2; // clipped audio is capped at 1
    const peaks = computePeaks([left, right], 44100);
    expect(peaks.perSecond).toBeCloseTo(44100 / FRAMES_PER_PEAK);
    expect(Array.from(peaks.values)).toEqual([0.800000011920929, 0.25, 1]);
  });
});

describe('peakBetween', () => {
  const peaks = { perSecond: 10, values: Float32Array.from([0.1, 0.9, 0.2, 0.3]) };

  it('finds the loudest point in a time range', () => {
    expect(peakBetween(peaks, 0, 0.25)).toBeCloseTo(0.9);
    expect(peakBetween(peaks, 0.2, 0.4)).toBeCloseTo(0.3);
  });

  it('reads at least one point when zoomed far in', () => {
    expect(peakBetween(peaks, 0.11, 0.111)).toBeCloseTo(0.9);
  });

  it('is silent past the end', () => {
    expect(peakBetween(peaks, 5, 6)).toBe(0);
  });
});
