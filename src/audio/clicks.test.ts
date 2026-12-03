import { describe, expect, it } from 'vitest';
import { clicksIn } from './clicks';

describe('clicksIn', () => {
  // Audio time 10 plays mix time 0; 120 BPM = a beat every 0.5 s.
  const seg = { at: 10, from: 0, to: 4 };

  it('clicks on every beat, higher on each measure\'s first', () => {
    expect(clicksIn(seg, 10, 12.1, 0.5)).toEqual([
      { at: 10, accent: true },
      { at: 10.5, accent: false },
      { at: 11, accent: false },
      { at: 11.5, accent: false },
      { at: 12, accent: true },
    ]);
  });

  it('keeps the grid when play starts between beats', () => {
    // Playing from mix 0.7: the next beat is at mix 1.0, 0.3 s after audio time 20.
    const clicks = clicksIn({ at: 20, from: 0.7, to: 4 }, 0, 21, 0.5);
    expect(clicks.map((c) => c.at)).toEqual([20.3, 20.8]);
    expect(clicks[0].accent).toBe(false);
  });

  it('never clicks twice: windows share no edge, and a stretch ends before its last instant', () => {
    const a = clicksIn(seg, 10, 11, 0.5);
    const b = clicksIn(seg, 11, 12, 0.5);
    expect([...a, ...b].map((c) => c.at)).toEqual([10, 10.5, 11, 11.5]);
    expect(clicksIn({ at: 0, from: 0, to: 2 }, 0, 5, 0.5).map((c) => c.at)).toEqual([0, 0.5, 1, 1.5]);
  });

  it('follows a loop pass: mix time 2-4 repeated from audio time 30', () => {
    expect(clicksIn({ at: 30, from: 2, to: 4 }, 30, 32, 0.5).map((c) => [c.at, c.accent])).toEqual([
      [30, true],
      [30.5, false],
      [31, false],
      [31.5, false],
    ]);
  });
});
