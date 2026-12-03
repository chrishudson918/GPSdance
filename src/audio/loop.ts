// The loop rule (docs/design/editor.md, "Transport"): play always starts at the playhead.
// If the playhead is before the end of the time selection, play runs on into the selection and then
// repeats it. If the playhead is after the selection, the loop is never heard.

export interface TimeRange {
  start: number;
  end: number;
}

/** The shortest loop that's played as a loop, in seconds (shorter selections just play through). */
export const MIN_LOOP = 0.1;

/**
 * What to play from `from` in a mix `end` seconds long, with an optional loop:
 * first `from` → `firstTo`, then (if `loop` is set) `loop.start` → `loop.end` over and over.
 */
export function loopPlan(from: number, end: number, loop: TimeRange | null): { firstTo: number; loop: TimeRange | null } {
  if (loop) {
    const loopEnd = Math.min(loop.end, end);
    if (from < loopEnd && loopEnd - loop.start >= MIN_LOOP) return { firstTo: loopEnd, loop: { start: loop.start, end: loopEnd } };
  }
  return { firstTo: end, loop: null };
}

/** One stretch of the mix on the audio clock: audio time `at` plays mix time `from`, up to `to`. */
export interface Segment {
  at: number;
  from: number;
  to: number;
}

/** The mix time heard at audio-clock time `now`, from the scheduled stretches (in order). */
export function mixTimeAt(segments: Segment[], now: number): number {
  let current = segments[0];
  if (!current) return 0;
  for (const s of segments) if (s.at <= now) current = s;
  return Math.min(current.to, Math.max(current.from, current.from + (now - current.at)));
}

/** Rewind / fast forward while held: how many seconds of the mix pass per second held. */
export function glideSpeed(heldSeconds: number): number {
  return 4 + 4 * Math.min(2, heldSeconds); // 4× at first, up to 12× after two seconds
}
