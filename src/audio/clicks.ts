// The click track (piece 4, 2026-12-02): a click on every beat of the project's grid while playing,
// a higher one on each measure's first beat. Listening only: never saved, never in the export.
// Which clicks fall in a stretch of audio time is worked out here (pure, tested); playback.ts plays them.

import { BEATS_PER_MEASURE } from '../project/grid';
import type { Segment } from './loop';

export interface Click {
  /** Audio-clock time to play it. */
  at: number;
  /** True on a measure's first beat (the higher click). */
  accent: boolean;
}

/**
 * The clicks of one stretch of the mix (`seg`) that fall between audio times `from` and `to`
 * (`to` not included), for a beat `beat` seconds long on the mix's timeline (grid from 0:00).
 */
export function clicksIn(seg: Segment, from: number, to: number, beat: number): Click[] {
  const a0 = Math.max(from, seg.at);
  const a1 = Math.min(to, seg.at + (seg.to - seg.from));
  if (a1 <= a0 || beat <= 0) return [];
  const m0 = seg.from + (a0 - seg.at);
  const m1 = seg.from + (a1 - seg.at);
  const clicks: Click[] = [];
  for (let k = Math.ceil(m0 / beat - 1e-9); k * beat < m1 - 1e-9; k++) {
    clicks.push({ at: seg.at + (k * beat - seg.from), accent: k % BEATS_PER_MEASURE === 0 });
  }
  return clicks;
}
