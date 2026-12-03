import { describe, expect, it } from 'vitest';
import { readMaterial } from './material';

// 10 samples a second keeps the numbers readable; the dip is then far under one sample wide.
const RATE = 10;
const ramp = () => [Float32Array.from({ length: 100 }, (_, i) => i)]; // a 10 s "song": sample i = i

describe('readMaterial', () => {
  it('copies forward audio as it is', () => {
    expect([...readMaterial(ramp(), RATE, 2, 3, [], [0, 10])[0]]).toEqual([20, 21, 22, 23, 24, 25, 26, 27, 28, 29]);
  });

  it('reads a censored stretch backward', () => {
    const censors = [{ id: 'x', start: 3, end: 4 }];
    const out = readMaterial(ramp(), RATE, 2.5, 4.5, censors, [0, 10])[0];
    // 2.5-3 forward, 3-4 backward (39..30), 4-4.5 forward. Sample 30 and 40 sit on the edges: dipped to 0.
    expect([...out]).toEqual([25, 26, 27, 28, 29, 0, 38, 37, 36, 35, 34, 33, 32, 31, 30, 0, 41, 42, 43, 44]);
  });

  it('reads part of a censor from where it is asked, still backward', () => {
    const censors = [{ id: 'x', start: 3, end: 4 }];
    expect([...readMaterial(ramp(), RATE, 3.5, 4, censors, [3.5, 10])[0]]).toEqual([34, 33, 32, 31, 30]);
  });

  it('puts no dip at an edge that is where the play begins', () => {
    const censors = [{ id: 'x', start: 3, end: 4 }];
    expect(readMaterial(ramp(), RATE, 3, 3.2, censors, [3, 10])[0][0]).toBe(39);
  });

  it('dips both channels', () => {
    const two = [Float32Array.from({ length: 100 }, () => 1), Float32Array.from({ length: 100 }, () => -1)];
    const out = readMaterial(two, 44100 / 4410, 0, 10, [{ id: 'x', start: 5, end: 6 }], [0, 10]);
    expect(out[0][50]).toBe(0);
    expect(out[1][50]).toBe(-0);
  });

  it('never reads past the end of the song', () => {
    expect(readMaterial(ramp(), RATE, 9.5, 12, [], [0, 12])[0]).toHaveLength(5);
  });
});
