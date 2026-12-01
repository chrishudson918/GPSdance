/** Time as m:ss, or m:ss.s with tenths: 75.3 → "1:15" or "1:15.3". */
export function formatTime(seconds: number, tenths = false): string {
  const t = Math.max(0, seconds);
  if (tenths) {
    const rounded = Math.floor(t * 10) / 10;
    const m = Math.floor(rounded / 60);
    return `${m}:${(rounded - m * 60).toFixed(1).padStart(4, '0')}`;
  }
  const m = Math.floor(t / 60);
  return `${m}:${String(Math.floor(t - m * 60)).padStart(2, '0')}`;
}

/** Ruler spacing: seconds between labeled ticks, so labels sit at least ~70 px apart. */
export function rulerStep(pixelsPerSecond: number): { major: number; minor: number } {
  const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300];
  const major = steps.find((s) => s * pixelsPerSecond >= 70) ?? 300;
  return { major, minor: major / (major >= 10 ? 5 : major === 1 ? 4 : 2) };
}
