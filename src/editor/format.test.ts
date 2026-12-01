import { describe, expect, it } from 'vitest';
import { formatTime, rulerStep } from './format';

describe('formatTime', () => {
  it('shows minutes and seconds', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(75.9)).toBe('1:15');
    expect(formatTime(-3)).toBe('0:00');
  });

  it('shows tenths without rounding up to the next second', () => {
    expect(formatTime(75.34, true)).toBe('1:15.3');
    expect(formatTime(59.99, true)).toBe('0:59.9');
    expect(formatTime(5, true)).toBe('0:05.0');
  });
});

describe('rulerStep', () => {
  it('labels every few seconds when zoomed in and every minute or so when zoomed out', () => {
    expect(rulerStep(100)).toEqual({ major: 1, minor: 0.25 });
    expect(rulerStep(10)).toEqual({ major: 10, minor: 2 });
    expect(rulerStep(1)).toEqual({ major: 120, minor: 24 });
  });
});
