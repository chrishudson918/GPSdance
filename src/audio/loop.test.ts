import { describe, expect, it } from 'vitest';
import { glideSpeed, loopPlan, mixTimeAt } from './loop';

describe('loopPlan', () => {
  const sel = { start: 20, end: 30 };
  it('plays to the end with no loop', () => {
    expect(loopPlan(5, 100, null)).toEqual({ firstTo: 100, loop: null });
  });
  it('playhead before the selection: plays into it, then loops it', () => {
    expect(loopPlan(5, 100, sel)).toEqual({ firstTo: 30, loop: sel });
  });
  it('playhead inside the selection: plays to its end, then loops', () => {
    expect(loopPlan(25, 100, sel)).toEqual({ firstTo: 30, loop: sel });
  });
  it('playhead after the selection: the loop is never heard', () => {
    expect(loopPlan(40, 100, sel)).toEqual({ firstTo: 100, loop: null });
  });
  it('a selection past the end of the mix loops only up to the end', () => {
    expect(loopPlan(5, 26, sel)).toEqual({ firstTo: 26, loop: { start: 20, end: 26 } });
  });
  it('a selection wholly after the mix is ignored', () => {
    expect(loopPlan(5, 15, sel)).toEqual({ firstTo: 15, loop: null });
  });
});

describe('mixTimeAt', () => {
  const segs = [
    { at: 100, from: 5, to: 30 },
    { at: 125, from: 20, to: 30 },
    { at: 135, from: 20, to: 30 },
  ];
  it('follows the first stretch', () => expect(mixTimeAt(segs, 110)).toBe(15));
  it('jumps back at each loop', () => {
    expect(mixTimeAt(segs, 126)).toBe(21);
    expect(mixTimeAt(segs, 137)).toBe(22);
  });
  it('holds at the start before playback begins', () => expect(mixTimeAt(segs, 99)).toBe(5));
});

describe('glideSpeed', () => {
  it('starts at 4× and tops out at 12×', () => {
    expect(glideSpeed(0)).toBe(4);
    expect(glideSpeed(10)).toBe(12);
  });
});
